import type { WalletOverviewSnapshot, WalletSnapshot } from './walletRepository';

export type OptimisticMutationStatus = 'OPTIMISTIC_PENDING' | 'CONFIRMED' | 'FAILED';

export interface PendingWalletMutation {
  requestId: string;
  userId: string;
  sessionEpoch: number;
  kind: 'ACCOUNT_EXPENSE' | 'CARD_EXPENSE';
  amountCents: number;
  accountId?: string | null;
  cardId?: string | null;
  description: string;
  status: OptimisticMutationStatus;
  createdAt: number;
  confirmedAt?: number;
}

const pendingMutations = new Map<string, PendingWalletMutation>();
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore subscriber errors.
    }
  });
}

function roundCents(value: number): number {
  return Math.round(Number(value || 0) * 100);
}

function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

export function subscribeWalletOptimisticOverlay(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function listPendingWalletMutations(userId?: string | null): PendingWalletMutation[] {
  const result: PendingWalletMutation[] = [];
  for (const mutation of pendingMutations.values()) {
    if (userId && mutation.userId !== userId) continue;
    if (mutation.status === 'FAILED') continue;
    result.push(mutation);
  }
  return result;
}

export function registerOptimisticWalletMutation(input: {
  requestId: string;
  userId: string;
  sessionEpoch: number;
  kind: 'ACCOUNT_EXPENSE' | 'CARD_EXPENSE';
  amount: number;
  accountId?: string | null;
  cardId?: string | null;
  description: string;
}): PendingWalletMutation {
  const entry: PendingWalletMutation = {
    requestId: input.requestId,
    userId: input.userId,
    sessionEpoch: input.sessionEpoch,
    kind: input.kind,
    amountCents: Math.max(0, roundCents(input.amount)),
    accountId: input.accountId ?? null,
    cardId: input.cardId ?? null,
    description: input.description,
    status: 'OPTIMISTIC_PENDING',
    createdAt: Date.now(),
  };
  pendingMutations.set(entry.requestId, entry);
  notifyListeners();
  return entry;
}

export function confirmOptimisticWalletMutation(requestId: string, currentEpoch: number): void {
  const existing = pendingMutations.get(requestId);
  if (!existing) return;
  if (existing.sessionEpoch !== currentEpoch) {
    pendingMutations.delete(requestId);
    notifyListeners();
    return;
  }
  pendingMutations.set(requestId, {
    ...existing,
    status: 'CONFIRMED',
    confirmedAt: Date.now(),
  });
  notifyListeners();
}

export function failOptimisticWalletMutation(requestId: string): void {
  if (!pendingMutations.has(requestId)) return;
  pendingMutations.delete(requestId);
  notifyListeners();
}

/**
 * Remove mutações já confirmadas cuja leitura autoritativa começou após a confirmação.
 * Mutações ainda OPTIMISTIC_PENDING permanecem aplicadas sobre o snapshot revalidado.
 */
export function reconcileOptimisticWalletMutations(userId: string, readStartedAt: number): void {
  let changed = false;
  for (const [key, mutation] of pendingMutations.entries()) {
    if (mutation.userId !== userId) continue;
    if (mutation.status === 'CONFIRMED' && (mutation.confirmedAt ?? 0) <= readStartedAt) {
      pendingMutations.delete(key);
      changed = true;
    }
  }
  if (changed) notifyListeners();
}

export function clearOptimisticWalletOverlay(): void {
  if (pendingMutations.size === 0) return;
  pendingMutations.clear();
  notifyListeners();
}

export function applyOptimisticOverlayToSnapshot(
  snapshot: WalletSnapshot,
  userId: string,
): WalletSnapshot {
  const active = listPendingWalletMutations(userId);
  if (active.length === 0) return snapshot;

  const accountDeltas = new Map<string, number>();
  const cardDeltas = new Map<string, number>();

  for (const m of active) {
    if (m.kind === 'ACCOUNT_EXPENSE' && m.accountId) {
      accountDeltas.set(m.accountId, (accountDeltas.get(m.accountId) ?? 0) - m.amountCents);
    } else if (m.kind === 'CARD_EXPENSE' && m.cardId) {
      cardDeltas.set(m.cardId, (cardDeltas.get(m.cardId) ?? 0) + m.amountCents);
    }
  }

  const accounts = accountDeltas.size
    ? snapshot.accounts.map((acc) => {
        const delta = accountDeltas.get(acc.id);
        if (!delta) return acc;
        return {
          ...acc,
          balance: fromCents(roundCents(Number(acc.balance || 0)) + delta),
        };
      })
    : snapshot.accounts;

  const cards = cardDeltas.size
    ? snapshot.cards.map((card) => {
        const delta = cardDeltas.get(card.id);
        if (!delta) return card;
        const nextBill = fromCents(roundCents(Number(card.current_bill || 0)) + delta);
        const nextAvailable =
          typeof card.available_limit === 'number'
            ? fromCents(roundCents(card.available_limit) - delta)
            : card.available_limit;
        return {
          ...card,
          current_bill: nextBill,
          available_limit: nextAvailable,
        };
      })
    : snapshot.cards;

  return {
    ...snapshot,
    accounts,
    cards,
  };
}

export function applyOptimisticOverlayToOverview(
  overview: WalletOverviewSnapshot,
  userId: string,
): WalletOverviewSnapshot {
  const active = listPendingWalletMutations(userId);
  if (active.length === 0) return overview;

  const accountDeltas = new Map<string, number>();
  const cardDeltas = new Map<string, number>();

  for (const m of active) {
    if (m.kind === 'ACCOUNT_EXPENSE' && m.accountId) {
      accountDeltas.set(m.accountId, (accountDeltas.get(m.accountId) ?? 0) - m.amountCents);
    } else if (m.kind === 'CARD_EXPENSE' && m.cardId) {
      cardDeltas.set(m.cardId, (cardDeltas.get(m.cardId) ?? 0) + m.amountCents);
    }
  }

  const accounts = accountDeltas.size
    ? overview.accounts.map((acc) => {
        const delta = accountDeltas.get(acc.id);
        if (!delta) return acc;
        return {
          ...acc,
          balance: fromCents(roundCents(Number(acc.balance || 0)) + delta),
        };
      })
    : overview.accounts;

  const cards = cardDeltas.size
    ? overview.cards.map((card) => {
        const delta = cardDeltas.get(card.id);
        if (!delta) return card;
        const nextBill = fromCents(roundCents(Number(card.current_bill || 0)) + delta);
        const nextAvailable =
          typeof card.available_limit === 'number'
            ? fromCents(roundCents(card.available_limit) - delta)
            : card.available_limit;
        return {
          ...card,
          current_bill: nextBill,
          available_limit: nextAvailable,
        };
      })
    : overview.cards;

  return {
    ...overview,
    accounts,
    cards,
  };
}
