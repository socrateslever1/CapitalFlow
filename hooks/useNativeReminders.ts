import { useEffect, useRef } from 'react';
import type { Loan, UserProfile } from '../types';
import { nativeRemindersService } from '../services/nativeReminders.service';
import { buildNativeReminderPlan } from '../features/notifications/domain/nativeReminderPlan';
import { businessDateInManaus } from '../utils/businessDate';

/**
 * No APK, refaz a agenda de avisos de vencimento quando os contratos ou a Carteira mudam.
 * Somente leitura; fora do Android nativo não faz nada (no navegador continua o push web).
 */
export function useNativeReminders(activeUser: UserProfile | null, loans: Loan[], isPublicView: boolean) {
  const timer = useRef<number | null>(null);
  const profileId = !isPublicView && activeUser && activeUser.id !== 'DEMO' ? String(activeUser.id) : null;
  useEffect(() => { void nativeRemindersService.setProfile(profileId); }, [profileId]);

  useEffect(() => {
    if (!profileId || !nativeRemindersService.isAvailable()) return;
    let cancelled = false;

    const refresh = () => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(async () => {
        try {
          const [{ walletRepository }, { buildWalletInvoiceCommitments }] = await Promise.all([
            import('../features/wallet/services/walletRepository'),
            import('../features/wallet/domain/walletMonthView'),
          ]);
          // Carteira inativa ou sem rede: agenda só os contratos.
          if (!navigator.onLine) return;
          const snapshot = await walletRepository.loadOverview({ force: true });
          if (cancelled || !navigator.onLine) return;
          const cards = snapshot?.cards || [];
          const invoiceDues = snapshot ? buildWalletInvoiceCommitments({
            cards, expenses: snapshot.expenses, installments: snapshot.installments,
            exactDueDates: snapshot.cardInvoiceDates || [],
          }).map(invoice => ({ cardId: invoice.cardId, dueDate: invoice.dueDate })) : [];
          const payables = (snapshot?.payables || [])
            .filter(payable => !['PAID', 'CANCELED'].includes(payable.status) && Number(payable.outstanding_balance) > 0 && payable.due_date)
            .map(payable => ({ id: payable.id, title: payable.description || payable.creditor_name, dueDate: String(payable.due_date) }));
          if (cancelled) return;
          const plan = buildNativeReminderPlan({ today: businessDateInManaus(), cards, invoiceDues, payables, loans });
          let receipts: Record<string, number> = {};
          try { receipts = JSON.parse(localStorage.getItem('cm_notification_reads_v2:' + profileId) || '{}'); } catch { /* optional */ }
          const now = Date.now();
          await nativeRemindersService.sync(plan.filter(item => !item.eventKey || !Number.isFinite(receipts[item.eventKey]) || now - receipts[item.eventKey] >= 7 * 86400000), profileId);
        } catch (error) {
          console.warn('[AVISOS] Não foi possível agendar os avisos de vencimento.', error);
        }
      }, 1500);
    };

    refresh();
    window.addEventListener('capitalflow:wallet-updated', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener('capitalflow:wallet-updated', refresh);
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [profileId, loans]);
}
