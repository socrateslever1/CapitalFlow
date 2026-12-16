import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { type ModuleKey, type ModulePreferenceKey, type WalletAvailability } from './moduleRegistry';
import { moduleInstallationsService } from './moduleInstallations.service';
import {
  clearCachedModuleInstallations,
  formatModuleInstallationError,
  readCachedModuleInstallations,
  readStoredAuthUserId,
  writeCachedModuleInstallations,
} from './moduleInstallationsCache';

const moduleLoadError = (cause: unknown): string => formatModuleInstallationError(cause);

export function useModuleInstallations() {
  const initialCache = readCachedModuleInstallations(readStoredAuthUserId());
  const [installed, setInstalled] = useState<Set<ModulePreferenceKey>>(() => initialCache?.installed ?? new Set());
  const [loading, setLoading] = useState(true);
  const [pendingKeys, setPendingKeys] = useState<Set<ModuleKey>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [ownerUserId, setOwnerUserId] = useState<string | null>(() => initialCache?.userId ?? null);
  const [walletAvailability, setWalletAvailability] = useState<WalletAvailability>(() => initialCache?.walletAvailability ?? 'unknown');
  const requestId = useRef(0);
  const authGeneration = useRef(0);
  const sessionOwner = useRef<string | null | undefined>(initialCache?.userId ?? undefined);
  const alive = useRef(false);
  const initialRefreshTimer = useRef<number | undefined>(undefined);

  const refresh = useCallback(async () => {
    if (!alive.current) return;
    const current = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const value = await moduleInstallationsService.listOwnModuleInstallations();
      if (alive.current && current === requestId.current && (sessionOwner.current === undefined || sessionOwner.current === value.userId)) {
        sessionOwner.current = value.userId;
        setOwnerUserId(value.userId);
        setInstalled(value.installed);
        setWalletAvailability(value.walletAvailability);
        writeCachedModuleInstallations(value.userId, {
          installed: value.installed,
          walletAvailability: value.walletAvailability,
        });
      }
    } catch (cause) {
      if (current === requestId.current) {
        // Keep the last verified preferences during transient refresh failures.
        // Identity changes clear them in the auth listener below.
        const cached = readCachedModuleInstallations(readStoredAuthUserId());
        if (cached && (sessionOwner.current === undefined || sessionOwner.current === cached.userId)) {
          sessionOwner.current = cached.userId;
          setOwnerUserId(cached.userId);
          setInstalled(currentInstalled => (currentInstalled.size > 0 ? currentInstalled : cached.installed));
          setWalletAvailability(currentWallet => (currentWallet !== 'unknown' ? currentWallet : cached.walletAvailability));
        }
        setError(moduleLoadError(cause));
      }
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    const clearStateForIdentityChange = (nextOwner: string | null) => {
      sessionOwner.current = nextOwner;
      authGeneration.current += 1;
      requestId.current += 1;
      setOwnerUserId(null);
      setWalletAvailability('unknown');
      setInstalled(new Set());
      setPendingKeys(new Set());
      setError(null);
      if (nextOwner) {
        const cached = readCachedModuleInstallations(nextOwner);
        if (cached) {
          setOwnerUserId(cached.userId);
          setInstalled(cached.installed);
          setWalletAvailability(cached.walletAvailability);
        }
      } else {
        clearCachedModuleInstallations();
      }
      setLoading(true);
      if (initialRefreshTimer.current !== undefined) window.clearTimeout(initialRefreshTimer.current);
      initialRefreshTimer.current = window.setTimeout(() => { initialRefreshTimer.current = undefined; void refresh(); }, 0);
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // Falha transitória de renovação não é troca de identidade.
      if (String(event) === 'TOKEN_REFRESH_FAILED') {
        setError('Não foi possível validar o acesso agora. Seus módulos verificados foram preservados; tente novamente em instantes.');
        setLoading(false);
        return;
      }
      const nextOwner = session?.user.id ?? null;
      // Em abertura sem rede, INITIAL_SESSION pode vir sem sessão ativa mesmo com usuário local salvo.
      if (String(event) === 'INITIAL_SESSION' && !nextOwner && sessionOwner.current && readStoredAuthUserId() === sessionOwner.current) {
        return;
      }
      if (sessionOwner.current === nextOwner) return;
      clearStateForIdentityChange(nextOwner);
    });
    const onExplicitLogout = () => {
      clearStateForIdentityChange(null);
    };
    void refresh();
    const onFocus = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('capitalflow:explicit-logout', onExplicitLogout);
    return () => {
      alive.current = false;
      requestId.current += 1;
      if (initialRefreshTimer.current !== undefined) window.clearTimeout(initialRefreshTimer.current);
      initialRefreshTimer.current = undefined;
      subscription.unsubscribe();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('capitalflow:explicit-logout', onExplicitLogout);
    };
  }, [refresh]);

  const setModuleInstalled = useCallback(async (key: ModuleKey, value: boolean) => {
    const generation = authGeneration.current;
    const owner = ownerUserId;
    setPendingKeys(current => new Set(current).add(key));
    setError(null);
    try {
      const result = await moduleInstallationsService.setOwnModuleInstalled(key, value);
      if (generation === authGeneration.current && owner && owner === result.userId) {
        setInstalled(current => {
          const next = new Set(current);
          if (value) next.add(key); else next.delete(key);
          writeCachedModuleInstallations(result.userId, {
            installed: next,
            walletAvailability,
          });
          return next;
        });
      }
    } catch (cause) {
      const friendlyMessage = moduleLoadError(cause);
      if (generation === authGeneration.current) setError(friendlyMessage);
      throw new Error(friendlyMessage);
    } finally {
      if (generation === authGeneration.current) setPendingKeys(current => { const next = new Set(current); next.delete(key); return next; });
    }
  }, [ownerUserId, walletAvailability]);

  return {
    installed,
    loading,
    pendingKeys,
    walletAvailability,
    error,
    install: (key: ModuleKey) => setModuleInstalled(key, true),
    uninstall: (key: ModuleKey) => setModuleInstalled(key, false),
    refresh,
  };
}
