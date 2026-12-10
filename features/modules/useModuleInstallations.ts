import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { type ModuleKey, type ModulePreferenceKey } from './moduleRegistry';
import { moduleInstallationsService } from './moduleInstallations.service';

export function useModuleInstallations() {
  const [installed, setInstalled] = useState<Set<ModulePreferenceKey>>(new Set());
  const [loading, setLoading] = useState(true);
  const [pendingKeys, setPendingKeys] = useState<Set<ModuleKey>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const value = await moduleInstallationsService.listOwnModuleInstallations();
      if (current === requestId.current) setInstalled(value);
    } catch (cause) {
      if (current === requestId.current) {
        setInstalled(new Set());
        setError(cause instanceof Error ? cause.message : 'Não foi possível carregar os módulos.');
      }
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => { window.setTimeout(() => void refresh(), 0); });
    const onFocus = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      requestId.current += 1;
      subscription.unsubscribe();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refresh]);

  const setModuleInstalled = useCallback(async (key: ModuleKey, value: boolean) => {
    setPendingKeys(current => new Set(current).add(key));
    setError(null);
    try {
      await moduleInstallationsService.setOwnModuleInstalled(key, value);
      setInstalled(current => {
        const next = new Set(current);
        if (value) next.add(key); else next.delete(key);
        return next;
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar o módulo.');
      throw cause;
    } finally {
      setPendingKeys(current => { const next = new Set(current); next.delete(key); return next; });
    }
  }, []);

  return {
    installed,
    loading,
    pendingKeys,
    error,
    install: (key: ModuleKey) => setModuleInstalled(key, true),
    uninstall: (key: ModuleKey) => setModuleInstalled(key, false),
    refresh,
  };
}
