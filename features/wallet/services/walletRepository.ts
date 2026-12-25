import { supabase } from '../../../lib/supabase';
import { personalWalletService, type WalletCardInvoiceFacts } from '../../../services/personalWallet.service';

import {
  deriveOverviewFromSnapshot,
  loadWalletOfflineAccess,
  loadWalletOfflineFull,
  loadWalletOfflineOverview,
  normalizeOverviewSnapshot,
  saveWalletOfflineAccess,
  saveWalletOfflineFull,
  saveWalletOfflineOverview,
} from './walletOfflineStore';
import { WalletSnapshotCache } from './walletSnapshotCache';
import { nowMs, recordWalletLoadSample } from './walletLoadingMetrics';
import {
  applyOptimisticOverlayToOverview,
  applyOptimisticOverlayToSnapshot,
  clearOptimisticWalletOverlay,
  confirmOptimisticWalletMutation,
  failOptimisticWalletMutation,
  listPendingWalletMutations,
  reconcileOptimisticWalletMutations,
  registerOptimisticWalletMutation,
  subscribeWalletOptimisticOverlay,
} from './walletOptimisticOverlay';

export type WalletSnapshot = Awaited<ReturnType<typeof personalWalletService.load>>;
export type WalletOverviewSnapshot = Awaited<ReturnType<typeof personalWalletService.loadOverview>>;

const snapshotCache = new WalletSnapshotCache<WalletSnapshot>(25_000);
const overviewCache = new WalletSnapshotCache<WalletOverviewSnapshot>(25_000);
const accessCache = new Map<string, { active: boolean; settings: Record<string, unknown>; expiresAt: number }>();
let initializedUser: string | null = null;
let initialization: Promise<void> | null = null;
let prefetchInFlight: { promise: Promise<boolean>; revision: number; force: boolean } | null = null;
let walletRevision = 0;
let overviewReadSequence = 0;
let overviewReadsInFlight = 0;
let prefetchTimer: ReturnType<typeof setTimeout> | undefined;
let lastResolvedUserId: string | null = null;
let sessionGeneration = 0;
let lastVerifiedAccess: { userId: string; active: boolean; settings: Record<string, unknown> } | null = null;

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function isNetworkFailure(error: unknown): boolean {
  if (isBrowserOffline()) return true;
  if (error instanceof TypeError) return true;
  const text = String((error as { message?: unknown } | null)?.message || error || '');
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|internet|offline|connection/i.test(text);
}

function scheduleFullPrefetch(userId: string) {
  if (typeof window === 'undefined' || isBrowserOffline()) return;
  if (snapshotCache.peek(userId) || prefetchInFlight?.revision === walletRevision || prefetchTimer !== undefined) return;
  const revision = walletRevision;
  prefetchTimer = setTimeout(() => {
    prefetchTimer = undefined;
    if (revision !== walletRevision || lastResolvedUserId !== userId || snapshotCache.peek(userId)) return;
    void walletRepository.prefetchFull().catch(() => undefined);
  }, 150);
}

function ensureWalletInitialized(userId: string): Promise<void> {
  if (initializedUser !== userId) {
    initializedUser = userId;
    initialization = null;
  }
  if (!initialization) {
    initialization = personalWalletService.ensureDefaultCashAccount().catch(error => {
      initialization = null; // Retry if the RPC fails.
      throw error;
    });
  }
  return initialization;
}

function resetSessionCache() {
  ++sessionGeneration;
  ++walletRevision;
  clearOptimisticWalletOverlay();
  snapshotCache.invalidate();
  overviewCache.invalidate();
  accessCache.clear();
  initializedUser = null;
  initialization = null;
  lastResolvedUserId = null;
  lastVerifiedAccess = null;
  prefetchInFlight = null;
  if (prefetchTimer !== undefined) { clearTimeout(prefetchTimer); prefetchTimer = undefined; }
}

// Every write/realtime event invalidates the cache before mounted pages refresh.
if (typeof window !== 'undefined') {
  window.addEventListener('capitalflow:explicit-logout', () => {
    resetSessionCache();
  });
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') resetSessionCache();
  });
  window.addEventListener('capitalflow:wallet-updated', () => {
    walletRevision += 1;
    snapshotCache.invalidate();
    overviewCache.invalidate();
    if (prefetchTimer !== undefined) { clearTimeout(prefetchTimer); prefetchTimer = undefined; }
  });
}

async function resolveSessionUserId(): Promise<string> {
  const epoch = sessionGeneration;
  const { data, error } = await supabase.auth.getSession();
  if (epoch !== sessionGeneration) throw new Error('Sessão alterada.');
  const userId = data.session?.user?.id;
  if (error || !userId) {
    walletRevision += 1;
    snapshotCache.invalidate();
    overviewCache.invalidate();
    accessCache.clear();
    initializedUser = null;
    initialization = null;
    lastResolvedUserId = null;
    lastVerifiedAccess = null;
    throw new Error('Sessão não encontrada. Entre novamente para abrir a Carteira.');
  }
  if (lastResolvedUserId !== userId) {
    walletRevision += 1;
    snapshotCache.invalidate();
    overviewCache.invalidate();
    if (prefetchTimer !== undefined) { clearTimeout(prefetchTimer); prefetchTimer = undefined; }
  }
  lastResolvedUserId = userId;
  return userId;
}

export const walletRepository = {
  getSessionGeneration(): number {
    return sessionGeneration;
  },
  getLastResolvedUserId(): string | null {
    return lastResolvedUserId;
  },
  subscribeOptimisticOverlay: subscribeWalletOptimisticOverlay,
  getPendingMutationsCount(): number {
    return listPendingWalletMutations(lastResolvedUserId).length;
  },
  beginOptimisticExpense(input: {
    requestId: string;
    kind: 'ACCOUNT_EXPENSE' | 'CARD_EXPENSE';
    amount: number;
    accountId?: string | null;
    cardId?: string | null;
    description: string;
  }): { userId: string; sessionEpoch: number } | null {
    if (!lastResolvedUserId) return null;
    const epoch = sessionGeneration;
    registerOptimisticWalletMutation({
      ...input,
      userId: lastResolvedUserId,
      sessionEpoch: epoch,
    });
    return { userId: lastResolvedUserId, sessionEpoch: epoch };
  },
  confirmOptimisticExpense(requestId: string, sessionEpoch: number): void {
    confirmOptimisticWalletMutation(requestId, sessionEpoch);
  },
  rollbackOptimisticExpense(requestId: string): void {
    failOptimisticWalletMutation(requestId);
  },
  peekSyncAccess(): { userId: string; active: boolean; settings: Record<string, unknown> } | null {
    if (!lastResolvedUserId || !lastVerifiedAccess || lastVerifiedAccess.userId !== lastResolvedUserId) return null;
    return lastVerifiedAccess.active ? lastVerifiedAccess : null;
  },
  peekSyncFull(): WalletSnapshot | null {
    if (!lastResolvedUserId) return null;
    const raw = snapshotCache.peekLast(lastResolvedUserId);
    return raw ? applyOptimisticOverlayToSnapshot(raw, lastResolvedUserId) : null;
  },
  peekSyncOverview(): WalletOverviewSnapshot | null {
    if (!lastResolvedUserId) return null;
    const overview = overviewCache.peekLast(lastResolvedUserId);
    if (overview) return applyOptimisticOverlayToOverview(overview, lastResolvedUserId);
    const full = snapshotCache.peekLast(lastResolvedUserId);
    return full ? applyOptimisticOverlayToOverview(deriveOverviewFromSnapshot(full), lastResolvedUserId) : null;
  },
  async peekCachedFull(): Promise<WalletSnapshot | null> {
    try {
      const userId = await resolveSessionUserId();
      return snapshotCache.peek(userId) || await loadWalletOfflineFull(userId);
    } catch {
      return null;
    }
  },
  async peekCachedOverview(): Promise<WalletOverviewSnapshot | null> {
    try {
      const userId = await resolveSessionUserId();
      const inMemory = overviewCache.peek(userId);
      if (inMemory) return normalizeOverviewSnapshot(inMemory);
      const fullInMemory = snapshotCache.peek(userId);
      if (fullInMemory) return deriveOverviewFromSnapshot(fullInMemory);
      return await loadWalletOfflineOverview(userId);
    } catch {
      return null;
    }
  },
  async prefetchFull(options: { force?: boolean } = {}): Promise<boolean> {
    if (isBrowserOffline()) return false;
    const force = options.force === true;
    const revision = walletRevision;
    if (prefetchInFlight?.revision === revision && (!force || prefetchInFlight.force)) {
      return prefetchInFlight.promise;
    }
    const promise = this.load({ force, requireFresh: force })
      .then(() => true)
      .catch(() => false)
      .finally(() => { if (prefetchInFlight?.promise === promise) prefetchInFlight = null; });
    prefetchInFlight = { promise, revision, force };
    return promise;
  },
  async load(options: { force?: boolean; requireFresh?: boolean } = {}): Promise<WalletSnapshot> {
    const startedAt = nowMs();
    // Session identity is read before handing out cached financial data.
    const userId = await resolveSessionUserId();
    if (isBrowserOffline()) {
      const offlineSnapshot = snapshotCache.peek(userId) || await loadWalletOfflineFull(userId);
      if (offlineSnapshot) {
        snapshotCache.prime(userId, offlineSnapshot);
        recordWalletLoadSample({ target: 'snapshot', source: 'offline', durationMs: nowMs() - startedAt });
        return offlineSnapshot;
      }
      throw new Error('Sem internet e sem dados da Carteira salvos neste aparelho.');
    }
    if (!options.force) {
      const cached = snapshotCache.peek(userId);
      if (cached) {
        recordWalletLoadSample({ target: 'snapshot', source: 'memory', durationMs: nowMs() - startedAt });
        return cached;
      }
    }
    return snapshotCache.load(userId, async isCurrent => {
      const overviewSequence = overviewReadSequence;
      const mayDeriveOverview = overviewReadsInFlight === 0;
      const canCommit = () => isCurrent() && lastResolvedUserId === userId;
      const canWriteOverview = () => canCommit() && mayDeriveOverview
        && overviewReadsInFlight === 0 && overviewReadSequence === overviewSequence;
      try {
        const readStartedAt = Date.now();
        await ensureWalletInitialized(userId);
        const fullSnapshot = await personalWalletService.load();
        if (canCommit()) {
          reconcileOptimisticWalletMutations(userId, readStartedAt);
          if (canWriteOverview()) {
            const existingDates = overviewCache.peekLast(userId)?.cardInvoiceDates;
            overviewCache.prime(userId, deriveOverviewFromSnapshot(fullSnapshot,
              fullSnapshot.cardInvoiceFacts?.length ? undefined : existingDates));
          }
          void saveWalletOfflineFull(userId, fullSnapshot, canCommit, canWriteOverview).catch(() => undefined);
        }
        recordWalletLoadSample({ target: 'snapshot', source: 'network', durationMs: nowMs() - startedAt });
        return applyOptimisticOverlayToSnapshot(fullSnapshot, userId);
      } catch (error) {
        if (!options.requireFresh && !options.force && isNetworkFailure(error)) {
          const offlineSnapshot = await loadWalletOfflineFull(userId);
          if (offlineSnapshot) {
            recordWalletLoadSample({ target: 'snapshot', source: 'offline', durationMs: nowMs() - startedAt });
            return offlineSnapshot;
          }
        }
        throw error;
      }
    }, options.force === true);
  },
  async loadOverview(options: { force?: boolean } = {}): Promise<WalletOverviewSnapshot> {
    const startedAt = nowMs();
    const userId = await resolveSessionUserId();
    if (isBrowserOffline()) {
      const offlineOverview = normalizeOverviewSnapshot(overviewCache.peek(userId))
        || await loadWalletOfflineOverview(userId);
      if (offlineOverview) {
        overviewCache.prime(userId, offlineOverview);
        recordWalletLoadSample({ target: 'overview', source: 'offline', durationMs: nowMs() - startedAt });
        return offlineOverview;
      }
      throw new Error('Sem internet e sem dados da Carteira salvos neste aparelho.');
    }
    if (!options.force) {
      const cachedOverview = overviewCache.peek(userId);
      if (cachedOverview) {
        scheduleFullPrefetch(userId);
        recordWalletLoadSample({ target: 'overview', source: 'memory', durationMs: nowMs() - startedAt });
        return cachedOverview;
      }
      const fullInMemory = snapshotCache.peek(userId);
      if (fullInMemory) {
        const derived = deriveOverviewFromSnapshot(fullInMemory, overviewCache.peekLast(userId)?.cardInvoiceDates);
        overviewCache.prime(userId, derived);
        recordWalletLoadSample({ target: 'overview', source: 'memory', durationMs: nowMs() - startedAt });
        return derived;
      }
    }
    return overviewCache.load(userId, async isCurrent => {
      overviewReadSequence += 1;
      overviewReadsInFlight += 1;
      const canCommit = () => isCurrent() && lastResolvedUserId === userId;
      try {
        await ensureWalletInitialized(userId);
        const overview = await personalWalletService.loadOverview();
        if (canCommit()) {
          void saveWalletOfflineOverview(userId, overview, canCommit).catch(() => undefined);
          scheduleFullPrefetch(userId);
        }
        recordWalletLoadSample({ target: 'overview', source: 'network', durationMs: nowMs() - startedAt });
        return overview;
      } catch (error) {
        if (!options.force && isNetworkFailure(error)) {
          const offlineOverview = await loadWalletOfflineOverview(userId);
          if (offlineOverview) {
            recordWalletLoadSample({ target: 'overview', source: 'offline', durationMs: nowMs() - startedAt });
            return offlineOverview;
          }
        }
        throw error;
      } finally {
        overviewReadsInFlight -= 1;
      }
    }, options.force === true);
  },
  async loadCardInvoiceFacts(cardId: string): Promise<WalletCardInvoiceFacts[]> {
    if (!cardId) return [];
    let userId: string | null = null;
    try {
      userId = await resolveSessionUserId();
    } catch {
      userId = null;
    }

    const readCachedCardFacts = async (): Promise<WalletCardInvoiceFacts[] | null> => {
      if (!userId) return null;
      const fullSnapshot = snapshotCache.peek(userId) || await loadWalletOfflineFull(userId);
      if (fullSnapshot?.cardInvoiceFacts) {
        return fullSnapshot.cardInvoiceFacts
          .filter(fact => fact.card_id === cardId)
          .sort((a, b) => String(b.due_month).localeCompare(String(a.due_month)))
          .slice(0, 24);
      }
      return null;
    };

    if (isBrowserOffline()) {
      return (await readCachedCardFacts()) || [];
    }

    const revision = walletRevision;
    try {
      const facts = await personalWalletService.loadCardInvoiceFacts(cardId);
      if (userId && lastResolvedUserId === userId && revision === walletRevision) {
        // Never rebuild a complete financial snapshot from a stale disk copy.
        const cachedFull = snapshotCache.peek(userId);
        if (cachedFull) {
          const otherCardFacts = (cachedFull.cardInvoiceFacts || []).filter(fact => fact.card_id !== cardId);
          const updatedSnapshot: WalletSnapshot = {
            ...cachedFull,
            cardInvoiceFacts: [...facts, ...otherCardFacts],
          };
          snapshotCache.prime(userId, updatedSnapshot);
          const owner = userId;
          void saveWalletOfflineFull(owner, updatedSnapshot,
            () => lastResolvedUserId === owner && revision === walletRevision && snapshotCache.peekLast(owner) === updatedSnapshot,
            () => false).catch(() => undefined);
        }
      }
      return facts;
    } catch (error) {
      if (isNetworkFailure(error)) {
        const offlineFacts = await readCachedCardFacts();
        if (offlineFacts) return offlineFacts;
      }
      throw error;
    }
  },
  async prefetchAccess(): Promise<void> {
    try {
      const userId = await resolveSessionUserId();
      await this.getAccess(userId);
    } catch {
      /* Pré-aquecimento silencioso para habilitar abertura offline no primeiro acesso */
    }
  },
  async getAccess(userId: string) {
    const epoch = sessionGeneration;
    const cachedMemory = accessCache.get(userId);
    if (cachedMemory && Date.now() < cachedMemory.expiresAt) {
      return { active: cachedMemory.active, settings: cachedMemory.settings };
    }
    if (isBrowserOffline()) {
      const offlineAccess = await loadWalletOfflineAccess(userId);
      if (offlineAccess) return offlineAccess;
    }
    try {
      const { data, error } = await supabase
        .from('user_modulos')
        .select('ativo,configuracoes')
        .eq('user_id', userId)
        .eq('modulo_chave', 'carteira')
        .maybeSingle();
      if (error) throw new Error(error.message);
      const result = data ? { active: Boolean(data.ativo), settings: data.configuracoes ?? {} } : { active: true, settings: {} };
      if (epoch !== sessionGeneration) throw new Error('Sessão alterada.');
      accessCache.set(userId, { ...result, expiresAt: Date.now() + 300_000 });
      if (result.active) {
        lastVerifiedAccess = { userId, ...result };
        await saveWalletOfflineAccess(userId, result, () => epoch === sessionGeneration);
      }
      return result;
    } catch (error) {
      if (isNetworkFailure(error)) {
        const offlineAccess = await loadWalletOfflineAccess(userId);
        if (offlineAccess) {
          if (offlineAccess.active) lastVerifiedAccess = { userId, ...offlineAccess };
          return offlineAccess;
        }
      }
      throw error;
    }
  },
};
