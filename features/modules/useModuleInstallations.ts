import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { type ModuleKey, type ModulePreferenceKey, type WalletAvailability } from './moduleRegistry';
import { moduleInstallationsService } from './moduleInstallations.service';

export function useModuleInstallations() {
  const [installed, setInstalled] = useState<Set<ModulePreferenceKey>>(new Set());
  const [loading, setLoading] = useState(true);
  const [pendingKeys, setPendingKeys] = useState<Set<ModuleKey>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [ownerUserId, setOwnerUserId] = useState<string | null>(null);
  const [walletAvailability, setWalletAvailability] = useState<WalletAvailability>('unknown');
  const requestId = useRef(0);
  const authGeneration = useRef(0);
  const sessionOwner = useRef<string | null | undefined>(undefined);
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
        setWalletAvailability(previous => value.walletAvailability === 'unknown' && sessionOwner.current === value.userId ? previous : value.walletAvailability);
      }
    } catch (cause) {
      if (current === requestId.current) {
        // Keep the last verified preferences during transient refresh failures.
        // Identity changes clear them in the auth listener below.
        setError(cause instanceof Error ? cause.message : 'Não foi possível carregar os módulos.');
      }
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextOwner = session?.user.id ?? null;
      if (sessionOwner.current === nextOwner) return;
      sessionOwner.current = nextOwner;
      authGeneration.current += 1;
      requestId.current += 1;
      setOwnerUserId(null);
      setWalletAvailability('unknown');
      setInstalled(new Set());
      setPendingKeys(new Set());
      setError(null);
      setLoading(true);
      if (initialRefreshTimer.current !== undefined) window.clearTimeout(initialRefreshTimer.current);
      initialRefreshTimer.current = window.setTimeout(() => { initialRefreshTimer.current = undefined; void refresh(); }, 0);
    });
    void refresh();
    const onFocus = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      alive.current = false;
      requestId.current += 1;
      if (initialRefreshTimer.current !== undefined) window.clearTimeout(initialRefreshTimer.current);
      initialRefreshTimer.current = undefined;
      subscription.unsubscribe();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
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
          return next;
        });
      }
    } catch (cause) {
      if (generation === authGeneration.current) setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar o módulo.');
      throw cause;
    } finally {
      if (generation === authGeneration.current) setPendingKeys(current => { const next = new Set(current); next.delete(key); return next; });
    }
  }, [ownerUserId]);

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
