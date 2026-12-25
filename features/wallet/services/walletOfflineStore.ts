import type { WalletOverviewSnapshot, WalletSnapshot } from './walletRepository';
import { isReturnableOperation, SPENDING_OPERATION_TYPES } from '../domain/walletSpendingCanonical.mjs';

const DB_NAME = 'capitalflow_wallet_offline';
const DB_VERSION = 1;
const SNAPSHOT_STORE = 'wallet_snapshots';
const ACCESS_STORE = 'wallet_access';
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 30;

type StoredWalletSnapshot = {
  userId: string;
  savedAt: number;
  fullSnapshot: WalletSnapshot | null;
  overviewSnapshot: WalletOverviewSnapshot | null;
};

type StoredWalletAccess = {
  userId: string;
  active: boolean;
  settings: Record<string, unknown>;
  savedAt: number;
};

let dbPromise: Promise<IDBDatabase> | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  if (!hasIndexedDb()) return Promise.reject(new Error('IndexedDB unavailable'));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE, { keyPath: 'userId' });
      }
      if (!db.objectStoreNames.contains(ACCESS_STORE)) {
        db.createObjectStore(ACCESS_STORE, { keyPath: 'userId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txComplete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export function deriveOverviewFromSnapshot(
  full: WalletSnapshot,
  cardInvoiceDates?: WalletOverviewSnapshot['cardInvoiceDates'],
): WalletOverviewSnapshot {
  const resolvedDates = cardInvoiceDates && cardInvoiceDates.length > 0
    ? cardInvoiceDates
    : (full.cardInvoiceFacts || []).map(fact => ({
        card_id: fact.card_id,
        due_month: fact.due_month,
        due_date: fact.due_date ?? null,
      }));
  return {
    accounts: full.accounts,
    cards: full.cards,
    expenses: full.expenses,
    installments: full.installments,
    invoicePayments: full.invoicePayments,
    payables: full.payables,
    recurringIncomes: full.recurringIncomes,
    recurringReceipts: full.recurringReceipts,
    // Mesma regra canônica de gasto do online: dívida paga e PIX/TED também
    // contam; filtrar só EXPENSE fazia o total offline divergir do online.
    spendingOperations: full.accountOperations.filter(op =>
      (SPENDING_OPERATION_TYPES as readonly string[]).includes(op.operation_type)),
    returnableOperations: full.accountOperations.filter(op => isReturnableOperation(op)),
    // Full antigo sem vínculo de cartão financiado: posição indisponível
    // (sem dupla contagem silenciosa), resto da carteira normal.
    returnableUnavailable: !Array.isArray(full.cardFundedLoanIds),
    cardFundedLoanIds: full.cardFundedLoanIds || [],
    // Cópias offline antigas não têm pendentes.
    pendingOperations: full.pendingOperations || [],
    cardInvoiceDates: resolvedDates,
    bankAvailableReferences: (full.cardInvoiceFacts || [])
      .filter(fact => fact.available_limit != null)
      .map(fact => ({
        card_id: fact.card_id, due_month: fact.due_month,
        available_limit: fact.available_limit, updated_at: fact.updated_at,
      })),
  };
}

export async function saveWalletOfflineFull(
  userId: string,
  fullSnapshot: WalletSnapshot,
  canCommit: () => boolean = () => true,
  canWriteOverview: () => boolean = () => true,
): Promise<WalletOverviewSnapshot> {
  let overviewSnapshot = deriveOverviewFromSnapshot(fullSnapshot);
  if (!hasIndexedDb() || !userId || !canCommit()) return overviewSnapshot;
  try {
    const db = await openDb();
    if (!canCommit()) return overviewSnapshot;
    // Read and merge inside one readwrite transaction. Separate read/put
    // transactions can lose the latest overview or full snapshot.
    const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
    const done = txComplete(tx);
    void done.catch(() => undefined);
    const store = tx.objectStore(SNAPSHOT_STORE);
    const existing = await requestToPromise<StoredWalletSnapshot | undefined>(store.get(userId));
    overviewSnapshot = deriveOverviewFromSnapshot(
      fullSnapshot,
      fullSnapshot.cardInvoiceFacts?.length ? undefined : (existing?.overviewSnapshot?.cardInvoiceDates || []),
    );
    if (canCommit()) {
      store.put({
        userId,
        savedAt: Date.now(),
        fullSnapshot,
        overviewSnapshot: canWriteOverview() ? overviewSnapshot : (existing?.overviewSnapshot || null),
      } satisfies StoredWalletSnapshot);
    }
    await done;
  } catch {
    /* Persistência offline é melhor esforço e não bloqueia a operação principal. */
  }
  return overviewSnapshot;
}

export async function saveWalletOfflineOverview(
  userId: string,
  overviewSnapshot: WalletOverviewSnapshot,
  canCommit: () => boolean = () => true,
): Promise<void> {
  if (!hasIndexedDb() || !userId || !canCommit()) return;
  try {
    const db = await openDb();
    if (!canCommit()) return;
    const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
    const done = txComplete(tx);
    void done.catch(() => undefined);
    const store = tx.objectStore(SNAPSHOT_STORE);
    const existing = await requestToPromise<StoredWalletSnapshot | undefined>(store.get(userId));
    if (canCommit()) {
      store.put({
        userId,
        savedAt: Date.now(),
        fullSnapshot: existing?.fullSnapshot || null,
        overviewSnapshot,
      } satisfies StoredWalletSnapshot);
    }
    await done;
  } catch {
    /* Persistência offline opcional */
  }
}

async function readSnapshotRecord(userId: string): Promise<StoredWalletSnapshot | null> {
  if (!hasIndexedDb() || !userId) return null;
  try {
    const db = await openDb();
    const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
    const record = await requestToPromise<StoredWalletSnapshot | undefined>(
      tx.objectStore(SNAPSHOT_STORE).get(userId),
    );
    if (!record) return null;
    if (Date.now() - Number(record.savedAt || 0) > MAX_AGE_MS) return null;
    return record;
  } catch {
    return null;
  }
}

export async function loadWalletOfflineFull(userId: string): Promise<WalletSnapshot | null> {
  const record = await readSnapshotRecord(userId);
  return record?.fullSnapshot || null;
}

/** Cache antigo (sem posição retornável): indisponível, nunca parcial silencioso. */
export function normalizeOverviewSnapshot(
  snapshot: WalletOverviewSnapshot | null | undefined,
): WalletOverviewSnapshot | null {
  if (!snapshot) return null;
  if (Array.isArray(snapshot.returnableOperations)
    && Array.isArray(snapshot.cardFundedLoanIds)) return snapshot;
  return {
    ...snapshot,
    returnableOperations: [],
    cardFundedLoanIds: snapshot.cardFundedLoanIds || [],
    returnableUnavailable: true,
  };
}

export async function loadWalletOfflineOverview(userId: string): Promise<WalletOverviewSnapshot | null> {
  const record = await readSnapshotRecord(userId);
  if (record?.overviewSnapshot) return normalizeOverviewSnapshot(record.overviewSnapshot);
  if (record?.fullSnapshot) return deriveOverviewFromSnapshot(record.fullSnapshot);
  return null;
}

export async function saveWalletOfflineAccess(
  userId: string,
  access: { active: boolean; settings: Record<string, unknown> },
  canCommit: () => boolean = () => true,
): Promise<void> {
  if (!hasIndexedDb() || !userId || !canCommit()) return;
  try {
    const db = await openDb();
    if (!canCommit()) return;
    const tx = db.transaction(ACCESS_STORE, 'readwrite');
    tx.objectStore(ACCESS_STORE).put({
      userId,
      active: access.active,
      settings: access.settings || {},
      savedAt: Date.now(),
    } satisfies StoredWalletAccess);
    await txComplete(tx);
  } catch {
    /* Persistência offline opcional */
  }
}

export async function loadWalletOfflineAccess(
  userId: string,
): Promise<{ active: boolean; settings: Record<string, unknown> } | null> {
  if (!hasIndexedDb() || !userId) return null;
  try {
    const db = await openDb();
    const tx = db.transaction(ACCESS_STORE, 'readonly');
    const record = await requestToPromise<StoredWalletAccess | undefined>(
      tx.objectStore(ACCESS_STORE).get(userId),
    );
    if (!record) return null;
    if (Date.now() - Number(record.savedAt || 0) > MAX_AGE_MS) return null;
    return { active: Boolean(record.active), settings: record.settings || {} };
  } catch {
    return null;
  }
}


/** Explicit logout removes only local wallet snapshots, never server records. */
export async function clearWalletOfflineSnapshots(): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openDb();
  const tx = db.transaction([SNAPSHOT_STORE, ACCESS_STORE], 'readwrite');
  const done = txComplete(tx);
  tx.objectStore(SNAPSHOT_STORE).clear();
  tx.objectStore(ACCESS_STORE).clear();
  await done;
}
