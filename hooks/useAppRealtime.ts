import { useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import {
  BUSINESS_REALTIME_TABLES,
  WALLET_REALTIME_TABLES,
  realtimeReconnectDelayMs,
  walletRealtimeFilterColumn,
} from './appRealtimePolicy';

/** Tempo em segundo plano antes de fechar o canal (evita abrir/fechar a cada troca rápida de aba). */
const PAUSE_AFTER_HIDDEN_MS = 60_000;

type AppRealtimeOptions = {
  /** Só com sessão real e fora das telas públicas/demonstração. */
  enabled: boolean;
  /** Perfil dono do negócio (supervisor/dono), para o filtro das tabelas de clientes e contratos. */
  ownerProfileId: string | null | undefined;
  onWalletChange: () => void;
  onBusinessChange: () => void;
};

/**
 * Canal único no nível do app inteiro: Carteira e negócio atualizam a tela
 * aberta sem atualização manual, em qualquer tela. Se o canal cair
 * (CHANNEL_ERROR/TIMED_OUT/CLOSED), ele reabre sozinho com espera crescente
 * e, ao reconectar, pede uma nova leitura dos dois lados — o que mudou
 * durante a queda não se perde. As leituras substituem o estado (nunca
 * acrescentam), então evento repetido não duplica lançamento na tela.
 */
export const useAppRealtime = ({ enabled, ownerProfileId, onWalletChange, onBusinessChange }: AppRealtimeOptions) => {
  const walletRef = useRef(onWalletChange);
  walletRef.current = onWalletChange;
  const businessRef = useRef(onBusinessChange);
  businessRef.current = onBusinessChange;

  useEffect(() => {
    if (!enabled || !ownerProfileId || ownerProfileId === 'DEMO') return;
    let disposed = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let walletTimer: ReturnType<typeof setTimeout> | undefined;
    let businessTimer: ReturnType<typeof setTimeout> | undefined;
    let pauseTimer: ReturnType<typeof setTimeout> | undefined;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let subscribedOnce = false;
    let paused = false;
    let lastResumeAt = 0;

    const scheduleWallet = () => {
      if (disposed) return;
      if (walletTimer) clearTimeout(walletTimer);
      walletTimer = setTimeout(() => { if (!disposed) walletRef.current(); }, 180);
    };
    const scheduleBusiness = () => {
      if (disposed) return;
      if (businessTimer) clearTimeout(businessTimer);
      // Leitura do negócio é mais pesada: agrupa a rajada de eventos de uma
      // mesma operação (contrato + parcelas) numa leitura só.
      businessTimer = setTimeout(() => { if (!disposed) businessRef.current(); }, 600);
    };
    const pullBoth = () => { scheduleWallet(); scheduleBusiness(); };

    const close = () => {
      const current = channel;
      channel = null;
      if (current) void supabase.removeChannel(current);
    };

    const scheduleReconnect = () => {
      if (disposed || paused || reconnectTimer) return;
      if (document.visibilityState === 'hidden') return;
      const delay = realtimeReconnectDelayMs(attempt);
      attempt += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = undefined;
        void open();
      }, delay);
    };

    const open = async () => {
      if (disposed || paused || channel) return;
      if (document.visibilityState === 'hidden') return;
      const { data } = await supabase.auth.getSession();
      const authUserId = data.session?.user?.id;
      if (disposed || paused || channel || !authUserId) {
        if (!authUserId && !disposed && !paused) scheduleReconnect();
        return;
      }
      let next = supabase.channel(`app:${authUserId}:${Date.now()}:${Math.random().toString(36).slice(2)}`);
      for (const table of WALLET_REALTIME_TABLES) {
        next = next.on('postgres_changes', { event: '*', schema: 'public', table, filter: `${walletRealtimeFilterColumn(table)}=eq.${authUserId}` }, scheduleWallet);
      }
      for (const { table, filterColumn } of BUSINESS_REALTIME_TABLES) {
        next = next.on('postgres_changes', { event: '*', schema: 'public', table, filter: `${filterColumn}=eq.${ownerProfileId}` }, scheduleBusiness);
      }
      channel = next;
      next.subscribe(connection => {
        if (disposed || channel !== next) return;
        if (connection === 'SUBSCRIBED') {
          attempt = 0;
          // Reconectou: o que mudou durante a queda só chega por nova leitura.
          if (subscribedOnce) pullBoth();
          subscribedOnce = true;
        } else if (connection === 'CHANNEL_ERROR' || connection === 'TIMED_OUT' || connection === 'CLOSED') {
          close();
          scheduleReconnect();
        }
      });
    };

    const onVisibility = () => {
      if (disposed) return;
      if (document.visibilityState === 'hidden') {
        if (pauseTimer) clearTimeout(pauseTimer);
        pauseTimer = setTimeout(() => {
          paused = true;
          if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = undefined; }
          close();
        }, PAUSE_AFTER_HIDDEN_MS);
        return;
      }
      if (pauseTimer) { clearTimeout(pauseTimer); pauseTimer = undefined; }
      const reopened = paused || !channel;
      paused = false;
      void open();
      // Ao reabrir, o que mudou durante a pausa só chega por uma nova leitura.
      if (reopened && subscribedOnce) pullBoth();
      onResume();
    };
    const onResume = () => {
      const now = Date.now();
      if (disposed || document.visibilityState !== 'visible' || now - lastResumeAt < 5_000) return;
      lastResumeAt = now;
      pullBoth();
    };
    const onOnline = () => {
      if (disposed) return;
      attempt = 0;
      if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = undefined; }
      paused = false;
      void open();
      onResume();
    };

    if (document.visibilityState === 'hidden') onVisibility(); else void open();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onResume);
    window.addEventListener('online', onOnline);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onResume);
      window.removeEventListener('online', onOnline);
      if (walletTimer) clearTimeout(walletTimer);
      if (businessTimer) clearTimeout(businessTimer);
      if (pauseTimer) clearTimeout(pauseTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      close();
    };
  }, [enabled, ownerProfileId]);
};
