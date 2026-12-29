import { useCallback, useEffect, useRef, useState } from 'react';
import { walletRepository, type WalletSnapshot } from '../services/walletRepository';
import { serverErrorMessage } from '../../../i18n';

/** A shared data boundary; financial writes remain in the canonical service/RPCs. */
export function useWalletSnapshot() {
  const [data, setData] = useState<WalletSnapshot | null>(() =>
    typeof walletRepository.peekSyncFull === 'function' ? walletRepository.peekSyncFull() : null
  );
  const [loading, setLoading] = useState(() =>
    !(typeof walletRepository.peekSyncFull === 'function' && walletRepository.peekSyncFull())
  );
  const [error, setError] = useState('');
  const mountedRef = useRef(true);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    try {
      const snapshot = await walletRepository.load({ force: true });
      if (mountedRef.current && request === generation.current) {
        setData(snapshot);
        setError('');
        setLoading(false);
      }
      return snapshot;
    } catch (cause) {
      if (mountedRef.current && request === generation.current) {
        setError(serverErrorMessage(cause, 'Falha ao carregar a carteira.'));
        setLoading(false);
      }
      throw cause;
    }
  }, []);
  useEffect(() => {
    mountedRef.current = true;
    let active = true;
    const request = ++generation.current;
    void walletRepository.peekCachedFull().then(cached => {
      if (active && request === generation.current && cached) {
        setData(current => current ?? cached);
        setLoading(false);
      }
    });
    walletRepository.load().then(result => {
      if (active && request === generation.current) { setData(result); setError(''); }
    }).catch(cause => {
      if (active && request === generation.current) {
        setError(serverErrorMessage(cause, 'Falha ao carregar a carteira.'));
      }
    }).finally(() => { if (active && request === generation.current) setLoading(false); });
    const onChange = () => {
      void refresh().catch(() => { /* refresh retains the last confirmed snapshot. */ });
    };
    const unsubscribeOverlay =
      typeof walletRepository.subscribeOptimisticOverlay === 'function'
        ? walletRepository.subscribeOptimisticOverlay(() => {
            if (!mountedRef.current) return;
            const next = walletRepository.peekSyncFull();
            if (next) setData(next);
          })
        : () => undefined;
    window.addEventListener('capitalflow:wallet-updated', onChange);
    window.addEventListener('online', onChange);
    return () => {
      active = false;
      mountedRef.current = false;
      generation.current += 1;
      unsubscribeOverlay();
      window.removeEventListener('capitalflow:wallet-updated', onChange);
      window.removeEventListener('online', onChange);
    };
  }, [refresh]);
  const patchData = useCallback((updater: (current: WalletSnapshot) => WalletSnapshot) => {
    setData(current => (current ? updater(current) : current));
  }, []);
  return { data, loading, error, refresh, patchData };
}
