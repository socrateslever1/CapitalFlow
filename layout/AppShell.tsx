
import React, { useRef, useState, useEffect, useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertCircle, AlertTriangle, CheckCircle2, MessageSquare, Plus, ArrowLeft, LayoutDashboard, Users, Briefcase, Wallet, PiggyBank, Calendar, Calculator, ArrowRightLeft, Megaphone, User, Menu, ShieldCheck, FileText, X } from 'lucide-react';
import { HeaderBar } from './HeaderBar';
import { FinancialPrivacyProvider } from '../contexts/FinancialPrivacyContext';
import { PageBackProvider } from '../contexts/PageBackContext';
import { ApplePageBackBar } from './ApplePageBackBar';
import { isAppleMobile } from '../utils/appleMobile';
import { BottomNav } from './BottomNav';
import { MasterMascot } from '../components/ai/MasterMascot';
import { FLUX_ASSISTANT_ENABLED } from '../src/constants/featureFlags';
import { bindBankNotificationsProfile } from '../features/wallet/bankNotificationsBridge';
import { UserProfile, Client, AppTab } from '../types';
import { supabase } from '../lib/supabase';
import { notificationService } from '../services/notification.service';
import { InAppNotification } from '../hooks/useAppNotifications';
import { motion, AnimatePresence } from 'framer-motion';
import { TermsAcceptanceModal } from '../features/auth/TermsAcceptanceModal';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import { PullToRefreshIndicator } from '../components/system/PullToRefreshIndicator';
import { hasUserAcceptedCurrentTerms, recordTermsAcceptance } from '../services/terms.service';
import {
  useReminders,
  ReminderFAB,
  ReminderAlertModal,
  ReminderManagerModal,
  ReminderFormModal
} from '../features/reminders';

interface AppShellProps {
  children: React.ReactNode;
  toast: { msg: string; type: 'success' | 'error' | 'info' | 'warning' } | null;
  clearToast?: () => void;
  activeTab: string;
  setActiveTab: (tab: any) => void;
  activeUser: UserProfile | null;
  isLoadingData: boolean;
  onOpenNav: () => void;
  onNewLoan: () => void;
  isStealthMode: boolean;
  toggleStealthMode: () => void;
  onOpenSupport?: () => void;
  navOrder: string[];
  desktopNavOrder: string[];
  saveDesktopNavOrder?: (order: AppTab[]) => Promise<void>;
  mobileNavOrder: AppTab[];
  availableMobileTabs: AppTab[];
  saveMobileNavOrder: (order: AppTab[]) => Promise<void>;
  onGoBack?: () => void;
  isInHub?: boolean;
  title?: string;
  subtitle?: string;
  notifications?: InAppNotification[];
  removeNotification?: (id: string) => void;
  clearAllNotifications?: () => void;
  onNavigate?: (path: string) => void;
  addNotification?: (notif: Omit<InAppNotification, 'id' | 'createdAt'>) => void;
  activeModal?: any;
  onCloseSupport?: () => void;
  clients?: Client[];
  onRefresh?: () => Promise<void> | void;
}

export const AppShell: React.FC<AppShellProps> = ({
  children, toast, clearToast, activeTab, setActiveTab, activeUser, isLoadingData, onOpenNav, onNewLoan, isStealthMode, toggleStealthMode, onOpenSupport, navOrder, desktopNavOrder, saveDesktopNavOrder, mobileNavOrder, availableMobileTabs, saveMobileNavOrder, onGoBack, isInHub, title, subtitle, notifications, removeNotification, clearAllNotifications, onNavigate, activeModal, addNotification, onCloseSupport, clients, onRefresh
}) => {
  const remindersState = useReminders(activeUser?.id);
  const [termsPending, setTermsPending] = useState(false);
  const [termsSubmitting, setTermsSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!activeUser || activeUser.id === 'DEMO') {
      setTermsPending(false);
      return;
    }
    void hasUserAcceptedCurrentTerms(activeUser).then((accepted) => {
      if (!cancelled) setTermsPending(!accepted);
    });
    return () => {
      cancelled = true;
    };
  }, [activeUser?.id, activeUser?.email]);
  const [unreadSupport, setUnreadSupport] = useState(0);
  const [showWelcome, setShowWelcome] = useState(true);
  const [fabExpanded, setFabExpanded] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);
  const previousViewRef = useRef<{ activeTab: string; pathname: string; search: string } | null>(null);
  const location = useLocation();
  // Keep native notification suggestions bound to the signed-in profile.
  // Logout/replacement disables capture and destroys the previous user's pending queue.
  useEffect(() => {
    void bindBankNotificationsProfile(activeUser?.id || null).catch(() => {});
    return () => { void bindBankNotificationsProfile(null).catch(() => {}); };
  }, [activeUser?.id]);
  const walletModuleRoute = activeTab === 'MY_WALLET' || location.pathname === '/carteira' || location.pathname.startsWith('/carteira/');
  const isModuleStore = activeTab === 'MODULE_STORE';
  const isSimulator = activeTab === 'SIMULATOR';
  const totalUnread = unreadSupport;
  const isSupportOpen = activeModal?.type === 'SUPPORT_CHAT';
  const { pullDistance, isRefreshing, isReady } = usePullToRefresh({
    scrollContainerRef: mainRef,
    onRefresh,
    enabled: Boolean(onRefresh) && !activeModal && !isSupportOpen,
  });

  const addNotificationRef = useRef(addNotification);
  addNotificationRef.current = addNotification;
  const onOpenSupportRef = useRef(onOpenSupport);
  onOpenSupportRef.current = onOpenSupport;

  useEffect(() => {
    if (!activeUser?.id || activeUser.id === 'DEMO') return;
    const userId = activeUser.id;

    const fetchUnread = async () => {
        const { count } = await supabase
            .from('mensagens_suporte')
            .select('*', { count: 'exact', head: true })
            .eq('profile_id', userId)
            .eq('read', false)
            .neq('sender_user_id', userId);
        setUnreadSupport(count || 0);
    };

    fetchUnread();

    // Cada montagem precisa de um tópico próprio: em React Strict Mode o cleanup
    // do canal anterior é assíncrono e o Supabase rejeita callbacks adicionados
    // a um tópico que ainda está inscrito.
    const channelName = `support-notifications-main-${userId}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const channel = supabase.channel(channelName)
        .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'mensagens_suporte',
            filter: `profile_id=eq.${userId}`
        }, (payload) => {
            if (payload.new.sender_user_id !== userId) {
                const supportMessage = payload.new.content || payload.new.text || "Cliente enviou uma midia.";
                notificationService.notify(
                    "Nova Mensagem de Suporte",
                    payload.new.content || payload.new.text || "Cliente enviou uma mídia.",
                    () => {
                        window.focus();
                        onOpenSupportRef.current?.();
                    }
                );
                addNotificationRef.current?.({
                    title: "Nova Mensagem de Suporte",
                    message: supportMessage,
                    type: 'info',
                    item_type: 'suporte',
                    item_id: payload.new.id,
                    metadata: { loan_id: payload.new.loan_id }
                });
                fetchUnread();
            }
        })
        .on('postgres_changes', {
            event: 'UPDATE',
            schema: 'public',
            table: 'mensagens_suporte',
            filter: `profile_id=eq.${userId}`
        }, () => fetchUnread())
        .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [activeUser?.id]);

  // Highlight logic based on URL query parameters
  useEffect(() => {
    const handleHighlight = () => {
      const params = new URLSearchParams(window.location.search);
      const highlightId = params.get('highlight');
      if (highlightId) {
        // Small delay to allow rendering
        setTimeout(() => {
          const el = document.getElementById(highlightId);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.classList.add('ring-4', 'ring-blue-500', 'ring-offset-2', 'ring-offset-slate-900', 'transition-all', 'duration-1000');
            setTimeout(() => {
              el.classList.remove('ring-4', 'ring-blue-500', 'ring-offset-2', 'ring-offset-slate-900');
            }, 3000);
          }
        }, 500);
      }
    };

    handleHighlight(); // Run on mount and tab change
    window.addEventListener('popstate', handleHighlight);
    return () => window.removeEventListener('popstate', handleHighlight);
  }, [activeTab]); // Re-run when tab changes as content might have loaded

  useEffect(() => {
    const previousScrollRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => {
      window.history.scrollRestoration = previousScrollRestoration;
    };
  }, []);

  useLayoutEffect(() => {
    const previousView = previousViewRef.current;
    const currentView = {
      activeTab,
      pathname: location.pathname,
      search: location.search,
    };
    previousViewRef.current = currentView;

    const preservesDashboardPosition = (tab: string) => tab === 'DASHBOARD' || tab === 'CONTRACT_DETAILS';
    const isDashboardContractTransition =
      previousView &&
      preservesDashboardPosition(previousView.activeTab) &&
      preservesDashboardPosition(activeTab);

    if (isDashboardContractTransition) return;

    const scrollTop = () => {
      mainRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.scrollingElement?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    };

    scrollTop();
    const frameId = window.requestAnimationFrame(scrollTop);
    const timeoutId = window.setTimeout(scrollTop, 80);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(timeoutId);
    };
  }, [activeTab, title, location.pathname, location.search]);

  return (
    <FinancialPrivacyProvider hidden={isStealthMode}>
    <PageBackProvider>
    <div className={`${isSupportOpen ? 'fixed inset-0 h-dvh' : 'relative'} cf-app-shell w-full bg-slate-950 text-slate-100 font-sans selection:bg-blue-600/30 flex flex-col overflow-hidden`}>
      <HeaderBar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        activeUser={activeUser}
        isLoadingData={isLoadingData}
        onOpenNav={onOpenNav}
        onNewLoan={onNewLoan}
        isStealthMode={isStealthMode}
        toggleStealthMode={toggleStealthMode}
        navOrder={desktopNavOrder}
        saveNavOrder={saveDesktopNavOrder}
        notifications={notifications}
        removeNotification={removeNotification}
        clearAllNotifications={clearAllNotifications}
        onNavigate={onNavigate}
        onOpenSupport={onOpenSupport}
        addNotification={addNotification}
      />

      {FLUX_ASSISTANT_ENABLED && !isModuleStore && !isSimulator && <MasterMascot activeUser={activeUser} notifications={notifications} />}

      <ApplePageBackBar onBack={onGoBack} isHome={activeTab === 'DASHBOARD'} />
      <main ref={mainRef} className={`flex-1 overflow-y-auto touch-pan-y overflow-x-hidden [-webkit-overflow-scrolling:touch] overscroll-y-contain ${walletModuleRoute || isModuleStore || isSimulator ? 'pb-28 md:pb-12' : 'pb-[19rem] md:pb-60'}`}>
        <PullToRefreshIndicator pullDistance={pullDistance} isRefreshing={isRefreshing} isReady={isReady} />
        <div className="w-full max-w-[1500px] mx-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-5">
          {children}
        </div>
      </main>

      {activeUser && !activeModal && !isSupportOpen && !walletModuleRoute && !isModuleStore && !isSimulator && (
        <div className="fab-action-container fixed bottom-22 md:bottom-8 right-5 z-[var(--z-fab)] flex flex-col items-end gap-2 mb-safe">
          {fabExpanded && (
            <div className="w-52 rounded-xl border border-slate-800 bg-slate-900/95 p-1.5 shadow-2xl backdrop-blur-md">
              <button
                type="button"
                onClick={() => {
                  setFabExpanded(false);
                  onNewLoan();
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-white transition-colors hover:bg-slate-800"
              >
                <Plus size={16} className="text-blue-400" />
                <span>Novo contrato</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFabExpanded(false);
                  remindersState.setIsManagerOpen(true);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800"
              >
                <span className="flex items-center gap-2.5">
                  <Calendar size={16} className="text-amber-400" />
                  <span>Lembretes</span>
                </span>
                {(remindersState.dueCount + remindersState.overdueCount) > 0 && (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-amber-300">
                    {remindersState.dueCount + remindersState.overdueCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFabExpanded(false);
                  onOpenSupport?.();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800"
              >
                <span className="flex items-center gap-2.5">
                  <MessageSquare size={16} className="text-emerald-400" />
                  <span>Atendimento</span>
                </span>
                {totalUnread > 0 && (
                  <span className="rounded bg-rose-500 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white">
                    {totalUnread > 99 ? '99+' : totalUnread}
                  </span>
                )}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setFabExpanded((open) => !open)}
            aria-expanded={fabExpanded}
            aria-label={fabExpanded ? 'Fechar ações rápidas' : 'Abrir ações rápidas'}
            className="cf-motion-press relative flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg transition-colors hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-blue-400"
          >
            {fabExpanded ? <X size={20} /> : <Plus size={22} />}
            {!fabExpanded && (totalUnread + remindersState.overdueCount) > 0 && (
              <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold tabular-nums text-white ring-2 ring-slate-950">
                {totalUnread + remindersState.overdueCount > 99 ? '99+' : totalUnread + remindersState.overdueCount}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Modal de Alerta de Lembrete no Horário Específico */}
      <AnimatePresence>
        {remindersState.activeAlertReminder && (
          <ReminderAlertModal
            reminder={remindersState.activeAlertReminder}
            onComplete={(id) => remindersState.toggleComplete(id)}
            onSnooze={(id, minutes) => remindersState.snooze(id, minutes)}
            onDismiss={() => remindersState.setActiveAlertReminder(null)}
          />
        )}
      </AnimatePresence>

      {/* Central de Lembretes & Tarefas */}
      <AnimatePresence>
        {remindersState.isManagerOpen && (
          <ReminderManagerModal
            reminders={remindersState.reminders}
            clients={clients}
            onToggleComplete={(id) => remindersState.toggleComplete(id)}
            onDelete={(id) => remindersState.deleteReminder(id)}
            onOpenCreate={() => remindersState.openCreate()}
            onOpenEdit={(item) => remindersState.openEdit(item)}
            onTriggerAlertPreview={(item) => remindersState.triggerAlertPreview(item)}
            onClose={() => remindersState.setIsManagerOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Modal de Criação / Edição de Lembrete */}
      <AnimatePresence>
        {remindersState.isFormOpen && (
          <ReminderFormModal
            initialData={remindersState.editingReminder}
            clients={clients}
            onSave={(data) => {
              if (remindersState.editingReminder) {
                remindersState.updateReminder(remindersState.editingReminder.id, data);
              } else {
                remindersState.createReminder(data);
              }
            }}
            onClose={() => remindersState.closeForm()}
          />
        )}
      </AnimatePresence>

      <BottomNav
          activeTab={isSupportOpen ? 'SUPPORT' : activeTab}
          setActiveTab={(tab) => {
            if (isSupportOpen) onCloseSupport?.();
            setActiveTab(tab);
          }}
          onOpenNav={onOpenNav}
          onNewLoan={onNewLoan}
          navOrder={navOrder}
          mobileNavOrder={mobileNavOrder}
          availableTabs={availableMobileTabs}
          saveMobileNavOrder={saveMobileNavOrder}
          primaryColor={activeUser?.brandColor}
          isStaff={!!activeUser?.supervisor_id}
          onGoBack={isInHub ? onGoBack : undefined}
        />

      <TermsAcceptanceModal
        isOpen={termsPending}
        mode="LOGIN_GATE"
        isSubmitting={termsSubmitting}
        onAccept={async () => {
          if (!activeUser || termsSubmitting) return;
          setTermsSubmitting(true);
          try {
            await recordTermsAcceptance({
              profileId: activeUser.id,
              email: activeUser.email,
              origin: 'LOGIN_GATE',
            });
            setTermsPending(false);
          } finally {
            setTermsSubmitting(false);
          }
        }}
      />
    </div>
    </PageBackProvider>
    </FinancialPrivacyProvider>
  );
};
