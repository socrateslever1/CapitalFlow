import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../../lib/supabase';

export type WalletRealtimeStatus = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';

const TABLES = [
  'personal_wallet_accounts', 'personal_wallet_cards', 'personal_wallet_card_invoice_facts', 'personal_wallet_expenses',
  'personal_wallet_expense_installments', 'personal_wallet_invoice_payments',
  'personal_wallet_account_operations', 'personal_wallet_statement_rows',
  'personal_wallet_payables', 'personal_wallet_payable_payments',
  'personal_wallet_recurring_incomes', 'personal_wallet_recurring_receipts',
  'personal_wallet_recurring_obligations', 'personal_wallet_recurring_obligation_issues',
] as const;

/** Tempo em segundo plano antes de fechar o canal (evita abrir/fechar a cada troca rápida de aba). */
const PAUSE_AFTER_HIDDEN_MS = 60_000;

export const useWalletRealtime = (userId: string | null | undefined, onInvalidate: () => void) => {
  const [status, setStatus] = useState<WalletRealtimeStatus>('idle');
  const callbackRef = useRef(onInvalidate);
  callbackRef.current = onInvalidate;

  useEffect(() => {
    if (!userId || userId === 'DEMO') { setStatus('idle'); return; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pauseTimer: ReturnType<typeof setTimeout> | undefined;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let disposed = false;
    let lastResumeAt = 0;
    let subscribed = false;
    const scheduleRefresh = () => {
      if (disposed) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { if (!disposed) callbackRef.current(); }, 180);
    };
    // O canal escuta 14 tabelas: cada abertura grava ~14 linhas em realtime.subscription.
    // Em segundo plano ele é fechado (após uma carência) e reaberto ao voltar, com atualização dos dados.
    const open = () => {
      if (disposed || channel) return;
      setStatus('connecting');
      let next = supabase.channel(`wallet:${userId}:${Date.now()}:${Math.random().toString(36).slice(2)}`);
      for (const table of TABLES) {
        next = next.on('postgres_changes', { event: '*', schema: 'public', table, filter: `${table === 'personal_wallet_recurring_incomes' || table === 'personal_wallet_recurring_receipts' ? 'user_id' : 'owner_user_id'}=eq.${userId}` }, scheduleRefresh);
      }
      channel = next;
      next.subscribe(connection => {
        if (disposed || channel !== next) return;
        if (connection === 'SUBSCRIBED') {
          setStatus('connected');
          if (subscribed) scheduleRefresh();
          subscribed = true;
        }
        else if (connection === 'CHANNEL_ERROR' || connection === 'TIMED_OUT') setStatus('error');
        else if (connection === 'CLOSED') setStatus('disconnected');
      });
    };
    const close = () => {
      const current = channel;
      channel = null;
      if (current) void supabase.removeChannel(current);
    };
    const onVisibility = () => {
      if (disposed) return;
      if (document.visibilityState === 'hidden') {
        if (pauseTimer) clearTimeout(pauseTimer);
        pauseTimer = setTimeout(() => { close(); setStatus('idle'); }, PAUSE_AFTER_HIDDEN_MS);
        return;
      }
      if (pauseTimer) { clearTimeout(pauseTimer); pauseTimer = undefined; }
      const reopened = !channel;
      open();
      // Ao reabrir, o que mudou durante a pausa só chega por uma nova leitura.
      if (reopened && subscribed) scheduleRefresh();
      onResume();
    };
    const onResume = () => {
      const now = Date.now();
      if (disposed || document.visibilityState !== 'visible' || now - lastResumeAt < 5_000) return;
      lastResumeAt = now;
      scheduleRefresh();
    };
    if (document.visibilityState === 'hidden') onVisibility(); else open();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onResume);
    window.addEventListener('online', onResume);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onResume);
      window.removeEventListener('online', onResume);
      if (timer) clearTimeout(timer);
      if (pauseTimer) clearTimeout(pauseTimer);
      close();
    };
  }, [userId]);

  return status;
};
