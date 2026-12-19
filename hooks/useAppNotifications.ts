import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Loan, CapitalSource } from '../types';
import { loanEngine, isLegallyActionable } from '../domain/loanEngine';
import { getDaysDiff } from '../utils/dateHelpers';
import { notificationService } from '../services/notification.service';
import { nativeRemindersService } from '../services/nativeReminders.service';
import { notificationCenterService } from '../services/notificationCenter.service';
import { resolveBillingNotificationInstallments, currentManausDateISO, isCurrentBillingNotificationTarget } from '../domain/finance/billingNotificationSchedule';
import { playNotificationSound } from '../utils/notificationSound';
import { formatMoney } from '../utils/formatters';
import { formatBRDate } from '../utils/dateHelpers';
import { repairMojibake } from '../utils/textEncoding';
import { notificationEventKey, isWalletInvoiceNotification, isCurrentInvoiceNotification, notificationReadKey, isNotificationRead, pruneNotificationReads, NOTIFICATION_READ_HISTORY_MS } from '../utils/notificationLifecycle';

export interface InAppNotification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'error' | 'success';
  createdAt: number;
  isPersistent?: boolean;
  onClick?: () => void;
  action_url?: string;
  item_type?: string;
  item_id?: string;
  metadata?: any;
  dbId?: string;
}

interface NotificationProps {
  loans: Loan[];
  sources: CapitalSource[];
  activeUser: any;
  showToast: any;
  setActiveTab: (tab: any) => void;
  setSelectedLoanId: (id: string | null) => void;
  onDataChanged?: () => void;
  disabled?: boolean;
}

const MAX_VISIBLE_NOTIFICATIONS = 40;
const READ_SUPPRESSION_MS = 48 * 60 * 60 * 1000;
const BILLING_NOTIFICATION_RULE = 'billing_milestone';
const BILLING_MILESTONES: Record<number, {
  key: string;
  title: string;
  type: InAppNotification['type'];
  buildMessage: (name: string, dueDate: string, amountText: string) => string;
}> = {
  [-2]: {
    key: 'd_minus_2',
    title: 'Parcela vence em 2 dias',
    type: 'info',
    buildMessage: (name, dueDate, amountText) =>
      `${name} tem parcela vencendo em 2 dias (${formatBRDate(dueDate)}).${amountText}`,
  },
  0: {
    key: 'due_today',
    title: 'Parcela vence hoje',
    type: 'info',
    buildMessage: (name, dueDate, amountText) =>
      `${name} tem parcela vencendo hoje (${formatBRDate(dueDate)}).${amountText}`,
  },
  1: {
    key: 'overdue',
    title: 'Parcela vencida',
    type: 'warning',
    buildMessage: (name, dueDate, amountText) =>
      `${name} tem parcela vencida desde ${formatBRDate(dueDate)}.${amountText}`,
  },
  15: {
    key: 'overdue_15',
    title: 'Parcela vencida ha 15 dias',
    type: 'error',
    buildMessage: (name, dueDate, amountText) =>
      `${name} completou 15 dias de atraso na parcela vencida em ${formatBRDate(dueDate)}.${amountText}`,
  },
};
const LEGACY_RECURRING_TITLES = new Set([
  'Parcela vence hoje',
  'Ação jurídica pendente',
  'Acao juridica pendente',
]);
const typeByItem: Record<string, InAppNotification['type']> = {
  pagamento: 'success',
  documento: 'warning',
  carteira: 'error',
  suporte: 'info',
  lead: 'info',
  parcela: 'info',
  acordo: 'warning',
  cliente: 'info',
  admin_signup: 'info',
};

export const useAppNotifications = ({
  loans,
  sources,
  activeUser,
  showToast,
  setActiveTab,
  setSelectedLoanId,
  onDataChanged,
  disabled,
}: NotificationProps) => {
  const checkTimer = useRef<any>(null);
  const permissionAsked = useRef(false);
  const notifiedDueLoans = useRef<Set<string>>(new Set());
  const notifiedUnsignedLegal = useRef<Set<string>>(new Set());
  const lastUserId = useRef<string | null>(null);
  const notificationsRef = useRef<InAppNotification[]>([]);
  const queueRef = useRef<(Omit<InAppNotification, 'id' | 'createdAt'> & Partial<Pick<InAppNotification, 'id' | 'createdAt' | 'dbId'>>)[]>([]);
  const queueTimer = useRef<any>(null);
  const isQueueRunning = useRef(false);
  // Receipts are scoped to a profile, including while an insert is still in flight.
  const readReceiptsRef = useRef(new Map<string, Record<string, number>>());
  const notificationProfileId = activeUser ? String(activeUser.id) : null;
  const activeNotificationProfile = useRef(notificationProfileId);
  activeNotificationProfile.current = notificationProfileId;
  const readHydrationRef = useRef<{ profileId: string; promise: Promise<void> } | null>(null);
  const getReceipts = (profileId: string | null) => {
    if (!profileId) return {};
    const cached = readReceiptsRef.current.get(profileId);
    if (cached) return cached;
    let entries: Record<string, number> = {};
    try {
      entries = pruneNotificationReads(JSON.parse(localStorage.getItem('cm_notification_reads_v2:' + profileId) || '{}'));
    } catch { /* Local storage is optional. */ }
    readReceiptsRef.current.set(profileId, entries);
    return entries;
  };
  const rememberRead = (profileId: string | null, items: Array<Partial<InAppNotification> & { read_at?: string | null }>) => {
    if (!profileId) return;
    const entries = { ...getReceipts(profileId) };
    for (const item of items) {
      const key = notificationReadKey(item);
      const at = item.read_at ? Date.parse(item.read_at) : Date.now();
      if (key && Number.isFinite(at)) entries[key] = Math.max(entries[key] || 0, at);
      if (item.dbId && Number.isFinite(at)) entries['id:' + item.dbId] = Math.max(entries['id:' + item.dbId] || 0, at);
    }
    const next = pruneNotificationReads(entries);
    readReceiptsRef.current.set(profileId, next);
    try { localStorage.setItem('cm_notification_reads_v2:' + profileId, JSON.stringify(next)); } catch { /* Keep receipt in memory. */ }
  };
  const wasRead = (item: Partial<InAppNotification>, profileId = activeNotificationProfile.current) =>
    isNotificationRead(getReceipts(profileId), item);
  const persistRead = (profileId: string | null, item: Partial<InAppNotification>) => {
    if (!profileId || profileId === 'DEMO') return;
    const id = item.dbId || item.id;
    const eventKey = notificationEventKey(item);
    if (eventKey) {
      void nativeRemindersService.dismissEvent(profileId, eventKey);
      void notificationCenterService.markEventAsRead(profileId, item).catch(() => undefined);
    }
    if (id) void notificationCenterService.markAsRead(id).catch(() => undefined);
  };
  const acceptUnread = (item: InAppNotification, profileId = activeNotificationProfile.current) => {
    if (isStaleLoadedNotification(item)) return false;
    if (!wasRead(item, profileId)) return true;
    // The invoice RPC can recreate an already acknowledged event. Never
    // resurrect it in the bell; acknowledge the recreated row as well.
    if (profileId && profileId !== 'DEMO' && item.dbId) {
      void notificationCenterService.markAsRead(item.dbId).catch(() => undefined);
    }
    return false;
  };
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const onDataChangedRef = useRef(onDataChanged);
  onDataChangedRef.current = onDataChanged;
  const setActiveTabRef = useRef(setActiveTab);
  setActiveTabRef.current = setActiveTab;
  const setSelectedLoanIdRef = useRef(setSelectedLoanId);
  setSelectedLoanIdRef.current = setSelectedLoanId;
  const lastWalletLifecycleSyncAt = useRef<Map<string, number>>(new Map());
  const WALLET_LIFECYCLE_SYNC_COOLDOWN_MS = 5 * 60_000;
  const walletSyncRevision = useRef(0);

  const isDismissed = (type?: string, id?: string, metadata?: InAppNotification['metadata']) =>
    wasRead({ item_type: type, item_id: id, metadata });

  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);
  const scanInFlight = useRef(new Set<string>());
  useEffect(() => {
    setNotifications([]);
    notificationsRef.current = [];
    queueRef.current = [];
    if (queueTimer.current) clearTimeout(queueTimer.current);
    isQueueRunning.current = false;
  }, [notificationProfileId]);

  const todayISO = () => currentManausDateISO();

  const hasCurrentBillingTarget = (item: InAppNotification, currentLoans: readonly Loan[]) =>
    isCurrentBillingNotificationTarget(currentLoans, {
      loanId: item.metadata?.loan_id,
      installmentId: item.metadata?.installment_id || item.item_id,
      dueDate: item.metadata?.due_date,
    });

  const isStaleLoadedNotification = (item: InAppNotification) => {
    if (
      item.item_type === 'carteira' ||
      item.title.toLowerCase().includes('saldo crítico') ||
      item.title.toLowerCase().includes('saldo critico') ||
      item.title === 'Ação jurídica pendente' ||
      item.title === 'Acao juridica pendente'
    ) {
      return true;
    }
    const metadata = item.metadata || {};
    if (isWalletInvoiceNotification(item)) return !isCurrentInvoiceNotification(item, todayISO());
    if (item.item_type === 'parcela' && !hasCurrentBillingTarget(item, loansRef.current)) return true;
    const targetLoanId = metadata.loan_id || (item.item_type === 'documento' ? item.item_id : null);
    if (targetLoanId && (item.item_type === 'parcela' || item.item_type === 'documento')) {
      const loan = loansRef.current.find((candidate) => candidate.id === targetLoanId);
      if (loan) {
        const rawStatus = String(loan.status || '').toUpperCase();
        if (
          (loan as any).isArchived ||
          rawStatus === 'PAID' ||
          rawStatus === 'QUITADO' ||
          rawStatus === 'ENCERRADO' ||
          !isLegallyActionable(loan) ||
          loanEngine.computeLoanStatus(loan) === 'PAID'
        ) {
          return true;
        }
      }
    }
    if (metadata.notification_rule === BILLING_NOTIFICATION_RULE) {
      if (metadata.milestone_date !== todayISO()) return true;
      const loan = loansRef.current.find((candidate) => candidate.id === metadata.loan_id);
      if (!loan) return true; // Não exibir sem confirmação; não apagar o histórico.
      return !resolveBillingNotificationInstallments(loan).some((inst) =>
        inst.id === metadata.installment_id && inst.dueDate === metadata.due_date
      );
    }

    if (!LEGACY_RECURRING_TITLES.has(item.title)) return false;
    const createdDate = item.createdAt ? currentManausDateISO(new Date(item.createdAt)) : null;
    return createdDate !== todayISO();
  };

  const refreshBillingText = (item: InAppNotification): InAppNotification => {
    if (item.metadata?.notification_rule !== BILLING_NOTIFICATION_RULE) return item;
    const loan = loansRef.current.find(candidate => candidate.id === item.metadata.loan_id);
    const inst = resolveBillingNotificationInstallments(loan).find(candidate => candidate.id === item.metadata.installment_id && candidate.dueDate === item.metadata.due_date);
    const milestone = Object.values(BILLING_MILESTONES).find(candidate => candidate.key === item.metadata.milestone);
    if (!loan || !inst || !milestone) return item;
    return { ...item, message: milestone.buildMessage(loan.debtorName || 'Cliente', inst.dueDate, ` Valor em aberto: ${formatMoney(inst.openAmount)}.`), metadata: { ...item.metadata, open_amount: inst.openAmount } };
  };

  const mapDbNotification = useCallback((row: any): InAppNotification => refreshBillingText({
    id: row.id,
    dbId: row.id,
    title: repairMojibake(row.titulo || 'CapitalFlow'),
    message: repairMojibake(row.mensagem || ''),
    type: row.metadata?.notification_rule === 'wallet_invoice_reminder' && row.metadata?.kind === 'DUE' && Number(row.metadata?.days) <= 1 ? 'warning' : row.metadata?.notification_rule === BILLING_NOTIFICATION_RULE && row.metadata?.milestone === 'overdue_15' ? 'error' : row.metadata?.notification_rule === BILLING_NOTIFICATION_RULE && row.metadata?.milestone === 'overdue' ? 'warning' : typeByItem[String(row.item_type || '')] || 'info',
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
    action_url: row.action_url || undefined,
    item_type: row.item_type || undefined,
    item_id: row.item_id || undefined,
    metadata: row.metadata || undefined,
  }), []);

  const buildFingerprint = (notif: Pick<InAppNotification, 'title' | 'message' | 'item_type' | 'item_id' | 'metadata'>) =>
    (isWalletInvoiceNotification(notif) || notif.metadata?.notification_rule === BILLING_NOTIFICATION_RULE ? notificationEventKey(notif) : null) || [notif.item_type || 'none', notif.item_id || 'none', notif.title, notif.message].join('::');

  const flushQueue = useCallback(() => {
    if (isQueueRunning.current) return;
    isQueueRunning.current = true;

    const step = () => {
      const next = queueRef.current.shift();
      if (!next) {
        isQueueRunning.current = false;
        return;
      }

      if (wasRead(next) || isStaleLoadedNotification(next as InAppNotification)) {
        if (next.dbId && wasRead(next)) void notificationCenterService.markAsRead(next.dbId).catch(() => undefined);
        queueTimer.current = setTimeout(step, 0);
        return;
      }
      const fingerprint = buildFingerprint(next);
      const existsInState = notificationsRef.current.some(
        (n) => buildFingerprint(n) === fingerprint
      );

      if (!existsInState) {
        const createdAt = next.createdAt || Date.now();
        const entry = refreshBillingText({ ...next, id: next.id || `${createdAt}-${Math.random().toString(36).slice(2, 9)}`, createdAt });
        notificationsRef.current = [entry, ...notificationsRef.current].slice(0, MAX_VISIBLE_NOTIFICATIONS);
        setNotifications(prev => wasRead(entry) || prev.some(item => buildFingerprint(item) === fingerprint) ? prev : [entry, ...prev].slice(0, MAX_VISIBLE_NOTIFICATIONS));
        playNotificationSound();
      }

      queueTimer.current = setTimeout(step, 650);
    };

    step();
  }, []);

  const addNotification = useCallback((notif: Omit<InAppNotification, 'id' | 'createdAt'>) => {
    if (isDismissed(notif.item_type, notif.item_id, notif.metadata)) return;
    const fingerprint = buildFingerprint(notif);

    const duplicateInState = notificationsRef.current.some((n) => {
      return buildFingerprint(n) === fingerprint && Date.now() - n.createdAt < READ_SUPPRESSION_MS;
    });
    if (duplicateInState) return;

    const duplicateInQueue = queueRef.current.some((n) => buildFingerprint(n) === fingerprint);
    if (duplicateInQueue) return;

    const clientId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    queueRef.current.push({ ...notif, id: clientId, createdAt: Date.now() });
    flushQueue();
    if (notificationProfileId && notificationProfileId !== 'DEMO') {
      void notificationCenterService.create({
        profileId: notificationProfileId,
        title: notif.title,
        message: notif.message,
        actionUrl: notif.action_url || null,
        itemType: notif.item_type || null,
        itemId: notif.item_id || null,
        metadata: notif.metadata || null,
      }).then((dbId) => {
        if (!dbId) return;
        if (wasRead({ ...notif, id: clientId }, notificationProfileId)) {
          void notificationCenterService.markAsRead(dbId).catch(() => undefined);
          return;
        }
        if (activeNotificationProfile.current !== notificationProfileId) return;
        queueRef.current = queueRef.current.map(item => item.id === clientId ? { ...item, dbId } : item);
        setNotifications((prev) => prev.map((item) => (
          item.id === clientId ? { ...item, dbId } : item
        )));
      });
    }
  }, [notificationProfileId, flushQueue]);

  const addNotificationRef = useRef(addNotification);
  addNotificationRef.current = addNotification;

  const clearAllNotifications = useCallback(() => {
    const profile = activeNotificationProfile.current;
    const targets = [...notificationsRef.current, ...queueRef.current];
    rememberRead(profile, targets);
    queueRef.current = [];
    notificationsRef.current = [];
    setNotifications([]);
    for (const target of targets) persistRead(profile, target);
    if (profile && profile !== 'DEMO') void notificationCenterService.markAllAsRead(profile).catch(() => undefined);
  }, []);

  const removeNotification = useCallback((id: string) => {
    const profile = activeNotificationProfile.current;
    const target = notificationsRef.current.find(item => item.id === id) || queueRef.current.find(item => item.id === id);
    if (!target) return;
    const key = notificationReadKey(target);
    const sameEvent = (item: Partial<InAppNotification>) => item.id === id || (key !== null && notificationReadKey(item) === key);
    rememberRead(profile, [target]);
    queueRef.current = queueRef.current.filter(item => !sameEvent(item));
    notificationsRef.current = notificationsRef.current.filter(item => !sameEvent(item));
    setNotifications(prev => prev.filter(item => !sameEvent(item)));
    persistRead(profile, target);
  }, []);

  useEffect(() => {
    const onNativeRead = (event: Event) => {
      const detail = (event as CustomEvent<{ profileId?: string; eventKey?: string }>).detail;
      const profile = activeNotificationProfile.current;
      if (!profile || detail?.profileId !== profile || !detail.eventKey) return;
      const key = detail.eventKey;
      // Persist first, then acknowledge the exact row when it is available.
      const receipts = { ...getReceipts(profile), [key]: Date.now() };
      readReceiptsRef.current.set(profile, pruneNotificationReads(receipts));
      try { localStorage.setItem('cm_notification_reads_v2:' + profile, JSON.stringify(receipts)); } catch { /* optional */ }
      const matches = [...notificationsRef.current, ...queueRef.current].filter(item => notificationEventKey(item) === key);
      for (const target of matches) persistRead(profile, target);
      queueRef.current = queueRef.current.filter(item => notificationEventKey(item) !== key);
      notificationsRef.current = notificationsRef.current.filter(item => notificationEventKey(item) !== key);
      setNotifications(prev => prev.filter(item => notificationEventKey(item) !== key));
      void nativeRemindersService.dismissEvent(profile, key);
    };
    window.addEventListener('capitalflow:notification-read', onNativeRead);
    return () => window.removeEventListener('capitalflow:notification-read', onNativeRead);
  }, []);

  const resetNotifiedCaches = () => {
    notifiedDueLoans.current = new Set();
    notifiedUnsignedLegal.current = new Set();
  };

  const loansRef = useRef<Loan[]>(loans);
  useEffect(() => {
    loansRef.current = loans;
  }, [loans]);

  useEffect(() => {
    if (!notificationProfileId || disabled || notificationProfileId === 'DEMO') return;

    let cancelled = false;
    const since = new Date(Date.now() - NOTIFICATION_READ_HISTORY_MS).toISOString();
    const receipts = notificationCenterService.listRecentlyRead(notificationProfileId, since).then(rows => {
      if (cancelled) return;
      rememberRead(notificationProfileId, rows.filter(row => row.read_at && !row.metadata?.auto_resolved).map(row => ({ ...mapDbNotification(row), read_at: row.read_at })));
      queueRef.current = queueRef.current.filter(item => !wasRead(item, notificationProfileId));
      setNotifications(prev => prev.filter(item => !wasRead(item, notificationProfileId)));
    }).catch(() => undefined);
    const hydration = Promise.all([receipts, notificationCenterService.listUnread(notificationProfileId)]).then(([, rows]) => {
      if (cancelled || activeNotificationProfile.current !== notificationProfileId) return;
      const mapped = rows.map(mapDbNotification).filter(item => acceptUnread(item, notificationProfileId));
      const merge = (prev: InAppNotification[]) => {
        const next = [...mapped, ...prev].filter(item => !wasRead(item, notificationProfileId) && !isStaleLoadedNotification(item));
        const seen = new Set<string>();
        return next.filter(item => {
          const key = buildFingerprint(item);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }).slice(0, MAX_VISIBLE_NOTIFICATIONS);
      };
      notificationsRef.current = merge(notificationsRef.current);
      setNotifications(merge);
    }).catch(() => undefined);
    readHydrationRef.current = { profileId: notificationProfileId, promise: hydration };

    const channel = supabase
      .channel(`notification-center-${notificationProfileId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notificacoes',
          filter: `profile_id=eq.${notificationProfileId}`,
        },
        (payload) => {
          const mapped = mapDbNotification(payload.new);
          if (cancelled || activeNotificationProfile.current !== notificationProfileId) return;
          if (payload.new.read_at || !acceptUnread(mapped, notificationProfileId)) return;
          queueRef.current.push(mapped);
          flushQueue();
          if (mapped.item_type === 'pagamento' && mapped.metadata?.urgent) {
            showToastRef.current('Pagamento recebido pelo portal.', 'success');
            onDataChangedRef.current?.();
          }
          if (mapped.item_type === 'cliente' && mapped.metadata?.registration_status === 'PENDING_REVIEW') {
            showToastRef.current('Novo cadastro aguardando análise.', 'info');
            onDataChangedRef.current?.();
          }
          if (mapped.item_type === 'admin_signup') {
            showToastRef.current(mapped.message || 'Novo usuário acabou de se cadastrar no sistema.', 'info');
            notificationService.notify(mapped.title, mapped.message);
          }
        }
      )
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'notificacoes', filter: `profile_id=eq.${notificationProfileId}` }, (payload) => {
        if (cancelled || activeNotificationProfile.current !== notificationProfileId) return;
        const mapped = mapDbNotification(payload.new);
        const key = buildFingerprint(mapped);
        if (payload.new.read_at || !acceptUnread(mapped, notificationProfileId)) {
          const acknowledged = Boolean(payload.new.read_at && !payload.new.metadata?.auto_resolved);
          if (acknowledged) {
            rememberRead(notificationProfileId, [{ ...mapped, read_at: payload.new.read_at }]);
            const eventKey = notificationEventKey(mapped);
            if (eventKey) void nativeRemindersService.dismissEvent(notificationProfileId, eventKey);
          } else if (payload.new.metadata?.auto_resolved === 'expired_or_settled') {
            const eventKey = notificationEventKey(mapped);
            if (eventKey) void nativeRemindersService.dismissEvent(notificationProfileId, eventKey);
          }
          const same = (item: Partial<InAppNotification>) => item.dbId === mapped.dbId || item.id === mapped.id || (acknowledged && notificationReadKey(item) === notificationReadKey(mapped));
          queueRef.current = queueRef.current.filter(item => !same(item));
          notificationsRef.current = notificationsRef.current.filter(item => !same(item));
          setNotifications(prev => prev.filter(item => !same(item)));
        } else {
          setNotifications(prev => prev.map(item => item.dbId === mapped.dbId || item.id === mapped.id || buildFingerprint(item) === key ? mapped : item));
        }
      })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [notificationProfileId, disabled, flushQueue, mapDbNotification]);

  // Revoga alertas locais quando o contrato é quitado/arquivado ou passa a seguir acordo.
  useEffect(() => {
    const activeLoans = new Map(loans.map((loan) => [loan.id, loan]));
    setNotifications((previous) => {
      const valid = previous.filter((item) => {
        if (item.title === 'Ação jurídica pendente' || item.title === 'Acao juridica pendente') {
          const targetDbId = item.dbId || (item.id && item.id.length === 36 ? item.id : null);
          if (targetDbId) void notificationCenterService.markAsRead(targetDbId);
          return false;
        }
        const targetLoanId = item.metadata?.loan_id || (item.item_type === 'documento' ? item.item_id : null);
        if (targetLoanId) {
          const loan = activeLoans.get(targetLoanId);
          if (loan) {
            const rawStatus = String(loan.status || '').toUpperCase();
            const isSettledOrClosed =
              Boolean((loan as any).isArchived) ||
              rawStatus === 'PAID' ||
              rawStatus === 'QUITADO' ||
              rawStatus === 'ENCERRADO' ||
              !isLegallyActionable(loan) ||
              loanEngine.computeLoanStatus(loan) === 'PAID';
            if (isSettledOrClosed && (item.item_type === 'parcela' || item.item_type === 'documento')) {
              const targetDbId = item.dbId || (item.id && item.id.length === 36 ? item.id : null);
              if (targetDbId) void notificationCenterService.markAsRead(targetDbId);
              return false;
            }
          }
        }
        if (item.item_type === 'parcela' && !hasCurrentBillingTarget(item, loans)) return false;
        if (item.metadata?.notification_rule !== BILLING_NOTIFICATION_RULE) return true;
        const loan = activeLoans.get(item.metadata?.loan_id);
        if (!loan) return false;
        const stillOpen = resolveBillingNotificationInstallments(loan).some((inst) =>
          inst.id === item.metadata?.installment_id && inst.dueDate === item.metadata?.due_date
        );
        if (!stillOpen) {
          const targetDbId = item.dbId || (item.id && item.id.length === 36 ? item.id : null);
          if (targetDbId) void notificationCenterService.markAsRead(targetDbId);
        }
        return stillOpen;
      });
      return valid.map(refreshBillingText);
    });
    queueRef.current = queueRef.current.filter(item => !isStaleLoadedNotification(item as InAppNotification));
  }, [loans]);

  // 1. Monitoramento em Tempo Real (Eventos Críticos de Negócio)
  useEffect(() => {
    if (!notificationProfileId || notificationProfileId === 'DEMO' || disabled) return;

    const channel = supabase
      .channel(`global-urgent-alerts-${notificationProfileId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'payment_intents',
          filter: `profile_id=eq.${notificationProfileId}`,
        },
        (payload) => {
          const status = String(payload.new.status || '').toUpperCase();
          if (status === 'PENDENTE') {
            if (isDismissed('pagamento', payload.new.id)) return;
            const onClick = () => {
                setActiveTabRef.current('CONTRACT_DETAILS');
                setSelectedLoanIdRef.current(payload.new.loan_id);
            };
            const amount = Number(payload.new.amount || payload.new.valor || 0);
            const message = amount > 0
              ? `Cliente informou pagamento de ${formatMoney(amount)}. Revise o comprovante e dê baixa se estiver correto.`
              : 'Cliente informou um pagamento pelo portal. Revise o comprovante e confirme a baixa.';
            notificationService.notify(
              'Pagamento aguardando conferência',
              message,
              onClick,
              `/contrato/${encodeURIComponent(payload.new.loan_id)}?tab=extrato&highlight=${encodeURIComponent(payload.new.id)}`
            );
            addNotificationRef.current({
                title: 'Pagamento aguardando conferência',
                message,
                type: 'success',
                item_type: 'pagamento',
                item_id: payload.new.id,
                metadata: { loan_id: payload.new.loan_id }
            });
            showToastRef.current('Novo pagamento aguardando conferência.', 'success');
            onDataChangedRef.current?.();
          }
        }
      )
      // EVENTO REALTIME: Mudança em parcelas (vencimento/atraso)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'portal_files',
          filter: `profile_id=eq.${notificationProfileId}`,
        },
        (payload) => {
          if (payload.new.direction !== 'CLIENT_TO_OPERATOR') return;
          if (isDismissed('portal_file', payload.new.id)) return;
          const onClick = () => {
              setActiveTabRef.current('CONTRACT_DETAILS');
              setSelectedLoanIdRef.current(payload.new.loan_id);
          };
          const message = payload.new.category === 'PAYMENT_PROOF'
            ? 'Cliente enviou um comprovante pelo portal. Revise antes de dar baixa.'
            : 'Cliente enviou um arquivo pelo portal. Revise no contrato.';
          notificationService.notify('Arquivo recebido pelo portal', message, onClick, `/contrato/${encodeURIComponent(payload.new.loan_id)}?tab=arquivos&highlight=${encodeURIComponent(payload.new.id)}`);
          addNotificationRef.current({
              title: 'Arquivo recebido pelo portal',
              message,
              type: 'warning',
              item_type: 'portal_file',
              item_id: payload.new.id,
              metadata: { loan_id: payload.new.loan_id, portal_file_id: payload.new.id }
          });
          onDataChangedRef.current?.();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'mensagens_suporte',
          filter: `profile_id=eq.${notificationProfileId}`,
        },
        (payload) => {
          if (payload.new.sender_type !== 'CLIENT' && payload.new.sender !== 'CLIENT') return;
          if (isDismissed('suporte', payload.new.id)) return;
          const onClick = () => {
              setActiveTabRef.current('CONTRACT_DETAILS');
              setSelectedLoanIdRef.current(payload.new.loan_id);
          };
          const message = 'Cliente enviou uma mensagem pelo portal. Abra o atendimento para responder.';
          notificationService.notify('Mensagem do cliente', message, onClick, `/contrato/${encodeURIComponent(payload.new.loan_id)}?tab=atendimento&highlight=${encodeURIComponent(payload.new.id)}`);
          addNotificationRef.current({
              title: 'Mensagem do cliente',
              message,
              type: 'info',
              item_type: 'suporte',
              item_id: payload.new.id,
              metadata: { loan_id: payload.new.loan_id }
          });
          onDataChangedRef.current?.();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [notificationProfileId, disabled]);

  // 2. Monitoramento Periódico (Vencimentos e Saldo)
  const runScan = async () => {
    if (disabled || !activeUser || !notificationProfileId || activeNotificationProfile.current !== notificationProfileId) return;
    const scanProfile = String(notificationProfileId);
    if (scanInFlight.current.has(scanProfile)) return;
    scanInFlight.current.add(scanProfile);
    try {
    const hydration = readHydrationRef.current;
    if (hydration?.profileId === scanProfile) await hydration.promise;
    if (activeNotificationProfile.current !== scanProfile) return;
    setNotifications(prev => prev.filter(item => !wasRead(item, scanProfile) && !isStaleLoadedNotification(item)));

    // Permissão de notificação só deve ser solicitada em gesto explícito do usuário (ex.: botão no sino),
    // evitando bloqueios automáticos no iOS Safari PWA e Chrome mobile.
    permissionAsked.current = true;

    // A) Regua de cobranca: D-2, D0, D+1 e D+15.
    // Consultar a referência atual evita usar cronograma obsoleto após renegociação.
    const scannedLoans = loansRef.current;
    if (scannedLoans?.length) {
      scannedLoans.forEach((loan) => {
        if (!loan || (loan as any).isArchived) return;

        // Um acordo ativo substitui a régua das parcelas originais.
        const installments = resolveBillingNotificationInstallments(loan);
        installments.forEach((inst) => {
          const diff = getDaysDiff(inst.dueDate, todayISO());

          // Notifica apenas no dia exato e uma única vez por sessão
          const milestone = BILLING_MILESTONES[diff];

          if (milestone) {
            const milestoneDate = todayISO();
            const notificationItemId = inst.id;
            const runtimeKey = `${inst.id}:${milestone.key}:${milestoneDate}`;
            if (notifiedDueLoans.current.has(runtimeKey)) return;
            if (isDismissed('parcela', notificationItemId, { notification_rule: BILLING_NOTIFICATION_RULE, installment_id: inst.id, milestone: milestone.key, milestone_date: milestoneDate })) return;
            notifiedDueLoans.current.add(runtimeKey);
            const eventKey = notificationEventKey({ item_type: 'parcela', item_id: notificationItemId, metadata: { notification_rule: BILLING_NOTIFICATION_RULE, installment_id: inst.id, milestone: milestone.key, milestone_date: milestoneDate } });
            if ([...notificationsRef.current, ...queueRef.current].some(item => notificationEventKey(item) === eventKey)) return;
            const onClick = () => {
                setActiveTab('CONTRACT_DETAILS');
                setSelectedLoanId(loan.id);
            };
            const openAmount = inst.openAmount;
            const amountText = openAmount > 0 ? ` Valor em aberto: ${formatMoney(openAmount)}.` : '';
            const message = milestone.buildMessage(loan.debtorName || 'Cliente', inst.dueDate, amountText);
            notificationService.notify(
              milestone.title,
              message,
              onClick,
              `/contrato/${encodeURIComponent(loan.id)}?tab=parcelas&highlight=${encodeURIComponent(inst.id)}`,
              { profileId: scanProfile, eventKey: eventKey || undefined }
            );
            addNotification({
                title: milestone.title,
                message,
                type: milestone.type,
                item_type: 'parcela',
                item_id: notificationItemId,
                metadata: {
                  loan_id: loan.id,
                  installment_id: inst.id,
                  agreement_id: inst.agreementId || null,
                  schedule_source: inst.source,
                  open_amount: inst.openAmount,
                  due_date: inst.dueDate,
                  milestone: milestone.key,
                  milestone_date: milestoneDate,
                  notification_rule: BILLING_NOTIFICATION_RULE,
                  client_name: loan.debtorName || null,
                  avatar_url: loan.clientAvatarUrl || null,
                }
            });
          }
        });
      });
    }

    // A central consulta o saldo em aberto e o ciclo no servidor, sem inferir pelo cache local,
    // respeitando cooldown de 5 min para evitar rajadas em troca de aba ou foco.
    if (scanProfile !== 'DEMO') {
      const lastSync = lastWalletLifecycleSyncAt.current.get(scanProfile) || 0;
      if (Date.now() - lastSync >= WALLET_LIFECYCLE_SYNC_COOLDOWN_MS) {
        lastWalletLifecycleSyncAt.current.set(scanProfile, Date.now());
        try {
          const revision = walletSyncRevision.current;
          const rows = await notificationCenterService.syncWalletLifecycle(scanProfile);
          if (activeNotificationProfile.current !== scanProfile || revision !== walletSyncRevision.current) return;
          const mapped = rows.map(mapDbNotification).filter(item => acceptUnread(item, scanProfile));
          queueRef.current = queueRef.current.filter(item => !isWalletInvoiceNotification(item));
          setNotifications(prev => [...mapped, ...prev.filter(item => !isWalletInvoiceNotification(item) && !wasRead(item, scanProfile) && !isStaleLoadedNotification(item))].slice(0, MAX_VISIBLE_NOTIFICATIONS));
        } catch (error) {
          console.warn('[NotificationCenter] Falha ao sincronizar alertas de fatura:', error);
          // Sem confirmação do servidor, não fabricar novos avisos de vencimento.
        }
      }
    }

    // B) Jurídico: Vencidos sem assinatura (Notificação de Cobrança)
    if (scannedLoans?.length) {
      scannedLoans.forEach((loan) => {
        // HARDENING: usa função isolada para evitar erro de HMR
        // Desativado: a regra de cobrança agora roda apenas nos marcos D-2, D0, D+1 e D+15.
        if (
          false &&
          isLegallyActionable(loan) &&
          loanEngine.computeLoanStatus(loan) === 'OVERDUE' &&
          !(loan as any).activeAgreement &&
          !notifiedUnsignedLegal.current.has(loan.id) &&
          !isDismissed('documento', loan.id)
        ) {
          notifiedUnsignedLegal.current.add(loan.id);
          const onClick = () => {
              setActiveTab('LEGAL');
              setSelectedLoanId(loan.id);
          };
          const firstOverdue = (loan.installments || [])
            .filter((inst: any) => getDaysDiff(inst.dueDate) > 0)
            .sort((a: any, b: any) => getDaysDiff(b.dueDate) - getDaysDiff(a.dueDate))[0];
          const dueText = firstOverdue?.dueDate ? ` Vencimento: ${formatBRDate(firstOverdue.dueDate)}.` : '';
          const message = `${loan.debtorName} está vencido e ainda não tem confissão de dívida assinada.${dueText}`;
          notificationService.notify(
            'Ação jurídica pendente',
            message,
            onClick,
            `/contrato/${encodeURIComponent(loan.id)}?tab=juridico`
          );
          addNotification({
              title: 'Ação jurídica pendente',
              message,
              type: 'warning',
              item_type: 'documento',
              item_id: loan.id,
              metadata: { loan_id: loan.id }
          });
        }
      });
    }
    } finally { scanInFlight.current.delete(scanProfile); }
  };

  // Payment mutations already publish this event. Reconcile now, not five minutes later.
  useEffect(() => {
    if (!notificationProfileId || notificationProfileId === 'DEMO' || disabled) return;
    let cancelled = false;
    const onWalletUpdated = () => {
      const profile = notificationProfileId;
      const revision = ++walletSyncRevision.current;
      lastWalletLifecycleSyncAt.current.delete(profile);
      const obsolete = (item: Partial<InAppNotification>) => isWalletInvoiceNotification(item);
      queueRef.current = queueRef.current.filter(item => !obsolete(item));
      notificationsRef.current = notificationsRef.current.filter(item => !obsolete(item));
      setNotifications(previous => previous.filter(item => !obsolete(item)));
      void notificationCenterService.syncWalletLifecycle(profile).then(rows => {
        if (cancelled || activeNotificationProfile.current !== profile || revision !== walletSyncRevision.current) return;
        const mapped = rows.map(mapDbNotification).filter(item => acceptUnread(item, profile));
        lastWalletLifecycleSyncAt.current.set(profile, Date.now());
        queueRef.current = queueRef.current.filter(item => !obsolete(item));
        notificationsRef.current = [...mapped, ...notificationsRef.current.filter(item => !obsolete(item))].slice(0, MAX_VISIBLE_NOTIFICATIONS);
        setNotifications(previous => [...mapped, ...previous.filter(item => !obsolete(item))].slice(0, MAX_VISIBLE_NOTIFICATIONS));
      }).catch(error => console.warn('[NotificationCenter] Falha ao revalidar faturas:', error));
    };
    window.addEventListener('capitalflow:wallet-updated', onWalletUpdated);
    return () => { cancelled = true; window.removeEventListener('capitalflow:wallet-updated', onWalletUpdated); };
  }, [notificationProfileId, disabled, mapDbNotification]);

  const runScanRef = useRef(runScan);
  useEffect(() => { runScanRef.current = runScan; });
  useEffect(() => {
    if (!activeUser || disabled) return;

    const currentId = String(activeUser?.id || '');
    if (lastUserId.current !== currentId) {
      lastUserId.current = currentId;
      resetNotifiedCaches();
      permissionAsked.current = false;
    }

    let lastScanTriggerAt = 0;
    const scan = (force = false) => {
      if (document.hidden) return;
      const now = Date.now();
      if (!force && now - lastScanTriggerAt < 15_000) return;
      lastScanTriggerAt = now;
      void runScanRef.current();
    };
    const onResume = () => scan(false);
    const delay = setTimeout(() => scan(true), 1000);
    checkTimer.current = setInterval(() => scan(true), 5 * 60_000);
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    return () => {
      clearTimeout(delay);
      if (checkTimer.current) clearInterval(checkTimer.current);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, [notificationProfileId, disabled, loans.length]);

  useEffect(() => {
    return () => {
      if (queueTimer.current) {
        clearTimeout(queueTimer.current);
      }
    };
  }, []);

  return { manualCheck: runScan, notifications, removeNotification, addNotification, clearAllNotifications };
};
