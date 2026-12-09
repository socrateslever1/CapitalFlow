import { AppIcon } from '../components/icons/AppIcons';
import React, { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  TrendingUp,
  Plus,
  Loader2,
  Eye,
  EyeOff,
  Users,
  LayoutDashboard,
  Wallet,
  Calculator,
  ArrowRightLeft,
  User,
  Menu,
  Gavel,
  Bell,
  X,
  Trash2,
  FolderSearch,
  CreditCard,
  ShieldCheck,
  GripVertical,
  Check,
} from 'lucide-react';
import { AppTab, UserProfile } from '../types';
import { moveTabInOrder } from './navigationPreferences';
import { Tooltip } from '../components/ui/Tooltip';
import { InAppNotification } from '../hooks/useAppNotifications';
import { motion, AnimatePresence, useMotionValue, useTransform } from 'framer-motion';
import { resolveNotificationTarget } from '../utils/notificationRouting';
import { notificationService } from '../services/notification.service';
import { AndroidApkNotice } from '../components/system/AndroidApkNotice';
import { NotificationAvatar, notificationTone, toneClasses } from '../components/notifications/NotificationAvatar';
import { AndroidNativeUpdateNotice, useAndroidNativeUpdateAvailable } from '../components/system/AndroidNativeUpdateNotice';
import { AppUpdateBanner } from '../components/system/AppUpdateBanner';
import { pushSubscriptionService } from '../services/pushSubscription.service';
import { registerDialogBack } from '../utils/dialogNavigation';
import { useI18n } from '../i18n/useI18n';

interface HeaderBarProps {
  activeTab: string;
  setActiveTab: (tab: any) => void;
  activeUser: UserProfile | null;
  isLoadingData: boolean;
  onOpenNav: () => void;
  onNewLoan: () => void;
  isStealthMode: boolean;
  toggleStealthMode: () => void;
  navOrder: string[];
  saveNavOrder?: (order: AppTab[]) => Promise<void>;
  notifications?: InAppNotification[];
  removeNotification?: (id: string) => void;
  clearAllNotifications?: () => void;
  onNavigate?: (path: string) => void;
  onOpenSupport?: () => void;
  addNotification?: (notif: Omit<InAppNotification, 'id' | 'createdAt'>) => void;
}

interface NotificationItemProps {
  notif: InAppNotification;
  onOpen: (notif: InAppNotification) => void;
  onRemove?: (id: string) => void;
  getNotificationColor: (type: string) => string;
  getNotificationBg: (type: string) => string;
}

const NotificationItem: React.FC<NotificationItemProps> = ({
  notif,
  onOpen,
  onRemove,
  getNotificationColor,
  getNotificationBg,
}) => {
  const x = useMotionValue(0);
  const deleteOpacity = useTransform(x, [-120, -60, 0], [1, 0.5, 0]);
  const deleteScale = useTransform(x, [-120, -60, 0], [1, 0.9, 0.8]);
  const isDraggingRef = useRef(false);
  const tone = toneClasses[notificationTone(notif)];
  const toneDotClass = tone.dot;

  return (
    <div className="relative overflow-hidden rounded-lg">
      <motion.div
        style={{ opacity: deleteOpacity, scale: deleteScale }}
        className="absolute inset-y-0 right-0 w-20 flex flex-col items-center justify-center rounded-lg bg-rose-500/12 border border-rose-500/20"
      >
        <AppIcon name="trash" size={18} />
        <span className="mt-1 text-[8px] font-black uppercase tracking-[0.18em] text-rose-400">
          Apagar
        </span>
      </motion.div>

      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: -120, right: 0 }}
        dragElastic={0.08}
        style={{ x }}
        onDragStart={() => {
          isDraggingRef.current = true;
        }}
        onDragEnd={(_, info) => {
          const shouldRemove = info.offset.x <= -95 || info.velocity.x <= -500;
          if (shouldRemove) {
            onRemove?.(notif.id);
          }
          setTimeout(() => {
            isDraggingRef.current = false;
          }, 50);
        }}
        whileDrag={{ scale: 0.985, cursor: 'grabbing' }}
        onClick={() => {
          if (!isDraggingRef.current) {
            onOpen(notif);
          }
        }}
        className="relative cursor-pointer rounded-lg border border-white/[0.06] bg-[linear-gradient(180deg,rgba(15,23,42,0.92),rgba(8,15,30,0.98))] px-3 py-2.5 shadow-[0_16px_32px_-24px_rgba(0,0,0,0.9)]"
      >
        <div className={`pointer-events-none absolute inset-y-2.5 left-0 w-[3px] rounded-full ${tone.stripe}`} />
        <div className="flex items-start gap-2.5">
          <NotificationAvatar notif={notif} />

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[12px] sm:text-[13px] font-black text-white tracking-tight leading-tight">
                  {notif.title}
                </p>
                <p className="mt-0.5 line-clamp-2 break-words text-[10px] leading-snug text-slate-400 sm:text-[11px]">
                  {notif.message}
                </p>
              </div>
              <span className="rounded-full border border-white/5 bg-slate-950/70 px-2 py-0.5 text-[9px] text-slate-500 font-bold whitespace-nowrap">
                {new Date(notif.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>

            <div className="mt-1.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`h-1.5 w-1.5 rounded-full ${toneDotClass}`} />
                <span className="text-[9px] font-black uppercase tracking-[0.16em] text-slate-500">
                  {notif.isPersistent ? 'Pendente' : 'Novo'}
                </span>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove?.(notif.id);
                }}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/5 bg-slate-950/70 transition-colors hover:border-rose-500/30 hover:bg-rose-500/15"
                aria-label="Marcar notificação como lida" title="Marcar como lida"
              >
                <AppIcon name="trash" size={15} />
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export const HeaderBar: React.FC<HeaderBarProps> = ({
  activeTab,
  setActiveTab,
  activeUser,
  isLoadingData,
  onOpenNav,
  onNewLoan,
  isStealthMode,
  toggleStealthMode,
  navOrder,
  saveNavOrder,
  notifications = [],
  removeNotification,
  clearAllNotifications,
  onNavigate,
  onOpenSupport,
  addNotification,
}) => {
  const i18n = useI18n();
  const scrollRef = useRef<HTMLElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [hasDragged, setHasDragged] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [editingNav, setEditingNav] = useState(false);
  const [savingNav, setSavingNav] = useState(false);
  const [draftNavOrder, setDraftNavOrder] = useState<AppTab[]>(() => (navOrder || []) as AppTab[]);
  const [navNotice, setNavNotice] = useState('');
  const draggedTabRef = useRef<{ tab: AppTab; pointer: number } | null>(null);
  const hasNativeApkUpdate = useAndroidNativeUpdateAvailable();
  const alertBadgeCount = notifications.length + (hasNativeApkUpdate ? 1 : 0);

  useEffect(() => {
    if (!editingNav) {
      setDraftNavOrder((navOrder || []) as AppTab[]);
    }
  }, [navOrder, editingNav]);

  const enterNavEdit = () => {
    setDraftNavOrder((navOrder || []) as AppTab[]);
    setNavNotice('');
    setEditingNav(true);
    draggedTabRef.current = null;
  };

  const cancelNavEdit = () => {
    if (savingNav) return;
    setDraftNavOrder((navOrder || []) as AppTab[]);
    setEditingNav(false);
    draggedTabRef.current = null;
  };

  const finishNavEdit = async () => {
    if (savingNav || !saveNavOrder) return;
    setSavingNav(true);
    try {
      await saveNavOrder(draftNavOrder);
      setNavNotice('');
    } catch {
      setNavNotice('Ordem salva neste navegador. Sincronização pendente.');
    } finally {
      setSavingNav(false);
      setEditingNav(false);
      draggedTabRef.current = null;
    }
  };

  const onNavTabPointerDown = (event: React.PointerEvent<HTMLButtonElement>, tab: AppTab) => {
    if (!editingNav || savingNav) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    draggedTabRef.current = { tab, pointer: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onNavTabPointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const dragged = draggedTabRef.current;
    if (!editingNav || !dragged || dragged.pointer !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const scroll = scrollRef.current;
    if (scroll) {
      const rect = scroll.getBoundingClientRect();
      if (event.clientX < rect.left + 34) scroll.scrollLeft -= 17;
      if (event.clientX > rect.right - 34) scroll.scrollLeft += 17;
    }
    const target = document.elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-desktop-nav-tab]')
      ?.dataset.desktopNavTab as AppTab | undefined;
    if (target && target !== dragged.tab) {
      setDraftNavOrder((previous) => moveTabInOrder(previous, dragged.tab, target));
    }
  };

  const onNavTabPointerEnd = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (draggedTabRef.current?.pointer !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    draggedTabRef.current = null;
  };

  useEffect(() => {
    setShowNotifications(false);
  }, [activeTab]);

  const handleTestPush = async () => {
    const granted = await notificationService.requestPermission();
    if (granted) {
      if (activeUser?.id && pushSubscriptionService.isSupported()) {
        await pushSubscriptionService.register(activeUser.id, { force: true });
      }
      await notificationService.notify(
        'CapitalFlow Notificações',
        'Notificações push ativas! Você receberá alertas de faturas, pagamentos e cobranças.'
      );
      addNotification?.({
        title: 'Notificações push ativas',
        message: 'O alerta de teste foi emitido com sucesso para este dispositivo.',
        type: 'success',
      });
    } else {
      alert('Permissão de notificações não foi concedida no navegador. Ative as permissões nas configurações do site.');
    }
  };
  const mobileNotificationRef = useRef<HTMLDivElement>(null);
  const mobileNotificationPanelRef = useRef<HTMLDivElement>(null);
  const desktopNotificationRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const isMobileClickOutside =
        mobileNotificationRef.current && !mobileNotificationRef.current.contains(event.target as Node) &&
        !mobileNotificationPanelRef.current?.contains(event.target as Node);
      const isDesktopClickOutside =
        desktopNotificationRef.current && !desktopNotificationRef.current.contains(event.target as Node);

      if (isMobileClickOutside && isDesktopClickOutside) {
        setShowNotifications(false);
      }
    };
    if (showNotifications) {
      document.addEventListener('mousedown', handleClickOutside);
      const backGuard = registerDialogBack(() => setShowNotifications(false));
      const handleAppBack = (event: Event) => {
        event.preventDefault();
        setShowNotifications(false);
      };
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          setShowNotifications(false);
        }
      };
      window.addEventListener('capitalflow:back', handleAppBack);
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        backGuard.dispose();
        window.removeEventListener('capitalflow:back', handleAppBack);
        window.removeEventListener('keydown', handleKeyDown);
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showNotifications]);

  const handleNotificationClick = (notif: InAppNotification) => {
    const target = resolveNotificationTarget(notif);
    if (onNavigate) {
      onNavigate(target);
    }
    removeNotification?.(notif.id);
    setShowNotifications(false);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (editingNav || !scrollRef.current || e.pointerType !== 'mouse') return;
    setIsDragging(true);
    setHasDragged(false);
    setStartX(e.pageX - scrollRef.current.offsetLeft);
    setScrollLeft(scrollRef.current.scrollLeft);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    setIsDragging(false);
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging || !scrollRef.current || e.pointerType !== 'mouse') return;
    e.preventDefault();
    const x = e.pageX - scrollRef.current.offsetLeft;
    const walk = (x - startX) * 2;
    if (Math.abs(walk) > 10) {
      setHasDragged(true);
    }
    scrollRef.current.scrollLeft = scrollLeft - walk;
  };

  const getTabIcon = (tab: string, active = false) => {
    switch (tab) {
      case 'DASHBOARD':
        return <AppIcon name="dashboard" size={18} onColor={active} />;
      case 'DOSSIER':
        return <AppIcon name="statement" size={18} onColor={active} />;
      case 'CLIENTS':
        return <AppIcon name="clients" size={18} onColor={active} />;
      case 'SOURCES':
        return <AppIcon name="capital" size={18} onColor={active} />;
      case 'SIMULATOR':
        return <AppIcon name="simulator" size={18} onColor={active} />;
      case 'FLOW':
        return <AppIcon name="statement" size={18} onColor={active} />;
      case 'LEGAL':
        return <AppIcon name="legal" size={18} onColor={active} />;
      case 'PROFILE':
        return <AppIcon name="profile" size={18} onColor={active} />;
      case 'MY_WALLET':
        return <AppIcon name="wallet" size={18} onColor={active} />;
      case 'PLATFORM_ADMIN':
        return <AppIcon name="admin" size={18} onColor={active} />;
      case 'HUB':
        return <AppIcon name="menu" size={18} onColor={active} />;
      default:
        return null;
    }
  };

  // Nomes das abas vêm do sistema de idiomas; nunca exibe o código interno (ex.: "SUPPORT").
  const getTabLabel = (tab: string) => i18n.tab(tab);

  const primaryColor = activeUser?.brandColor || '#2563eb';

  const getNotificationColor = (type: string) => {
    switch (type) {
      case 'success':
        return 'text-emerald-400';
      case 'warning':
        return 'text-amber-400';
      case 'error':
        return 'text-rose-400';
      case 'info':
        return 'text-blue-400';
      default:
        return 'text-white';
    }
  };

  const getNotificationBg = (type: string) => {
    switch (type) {
      case 'success':
        return 'bg-emerald-500/10';
      case 'warning':
        return 'bg-amber-500/10';
      case 'error':
        return 'bg-rose-500/10';
      case 'info':
        return 'bg-blue-500/10';
      default:
        return 'bg-slate-800/50';
    }
  };

  const renderNotificationList = (isMobile = false) => (
    <motion.div
      ref={isMobile ? mobileNotificationPanelRef : undefined}
      role="dialog"
      aria-label="Central de Alertas"
      data-safe-bottom="bottom-[calc(5.25rem+env(safe-area-inset-bottom))]"
      initial={{ opacity: 0, y: -8, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.97 }}
      transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
      className={`${
        isMobile
          ? 'md:hidden fixed inset-x-3 sm:inset-x-6 top-[calc(3.85rem+env(safe-area-inset-top))] ml-auto w-[min(21rem,calc(100vw-1.5rem))] h-fit max-h-[calc(68dvh-env(safe-area-inset-top))] z-[1600] origin-top-right'
          : 'absolute top-full right-0 mt-2.5 w-[22rem] h-fit max-h-[min(28rem,calc(100dvh-7rem))] z-[1100] origin-top-right'
      } min-h-0 flex flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950/98 backdrop-blur-2xl ring-1 ring-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.85),0_0_30px_rgba(37,99,235,0.2)]`}
      style={{
        boxShadow: `0 20px 50px rgba(0,0,0,0.85), 0 0 30px ${primaryColor}35`,
      }}
    >
      <div className="relative shrink-0 border-b border-slate-800 bg-slate-900/95 px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <AppIcon name="bell" size={26} />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white">
                Alertas
              </h3>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {notifications.length > 0 && (
              <>
                <span className="min-w-7 rounded-full border border-blue-500/30 bg-blue-500/15 px-2 py-0.5 text-center text-[10px] font-black tabular-nums text-blue-300">
                  {notifications.length}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    clearAllNotifications?.();
                  }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-700/70 bg-slate-900 transition-colors hover:border-rose-500/50 hover:bg-rose-500/10"
                  aria-label="Limpar todas as notificações"
                  title="Limpar alertas"
                >
                  <AppIcon name="trash" size={19} />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowNotifications(false)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-700/70 bg-slate-900 text-slate-300 transition-colors hover:text-white"
              aria-label="Fechar notificações"
            >
              <X size={18} strokeWidth={2} />
            </button>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y px-2 py-2 custom-scrollbar"
        style={{ WebkitOverflowScrolling: "touch", overflowWrap: "anywhere" }}>
        <AppUpdateBanner placement="notifications" />
        <AndroidNativeUpdateNotice placement="notifications" />
        <AndroidApkNotice placement="notifications" />
        {notifications.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/80 shadow-inner">
              <AppIcon name="bell" size={26} muted />
            </div>
            <p className="text-sm text-slate-200 font-black tracking-tight">Sem outras notificações</p>
            <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">
              Os avisos de versões permanecem acima, mesmo após você adiá-los.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {notifications.map((notif) => (
              <NotificationItem
                key={notif.id}
                notif={notif}
                onOpen={handleNotificationClick}
                onRemove={removeNotification}
                getNotificationColor={getNotificationColor}
                getNotificationBg={getNotificationBg}
              />
            ))}
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-white/5 bg-slate-900/72 px-4 py-2.5">
        <p className="text-[9px] text-slate-500 font-black uppercase tracking-[0.18em] text-center">
          Deslize para a esquerda para marcar como lida
        </p>
      </div>
    </motion.div>
  );

  return (
    <header id="app-header" className="sticky top-0 z-[1000] shrink-0 bg-slate-950/90 backdrop-blur-md border-b border-slate-800">
      <div id="header-container" className="max-w-[1500px] mx-auto px-3 sm:px-6 min-h-[3.75rem] sm:min-h-[4.25rem] py-2 sm:py-2.5 flex flex-wrap items-center justify-between gap-y-2 sm:gap-y-3">
        <div id="header-main-row" className="flex flex-wrap items-center justify-between w-full gap-2 sm:gap-6">
          <div id="header-left-section" className="flex items-center gap-3 sm:gap-6 order-1">
            <div id="menu-button-container" className="flex items-center">
              <button
                id="btn-open-nav"
                type="button"
                aria-label="Abrir menu principal"
                onClick={onOpenNav}
                className="h-10 w-10 sm:h-11 sm:w-11 flex items-center justify-center bg-slate-900 hover:bg-blue-600 text-slate-300 hover:text-white rounded-lg transition-colors shadow-lg group"
              >
                <Menu size={20} className="group-hover:scale-105 transition-transform" />
              </button>
            </div>

            <div
              id="brand-container"
              className="flex items-center gap-1.5 sm:gap-2 cursor-pointer group"
              onClick={() => setActiveTab('DASHBOARD')}
            >
              <div
                id="logo-wrapper"
                className="w-8 h-8 sm:w-11 sm:h-11 rounded-lg sm:rounded-lg flex items-center justify-center shadow-lg transition-transform flex-shrink-0 group-hover:scale-110"
                style={{ backgroundColor: primaryColor }}
              >
                <img
                  src={activeUser?.logoUrl || '/brand/capitalflow-app-icon.svg'}
                  alt="CapitalFlow"
                  className="h-full w-full rounded-lg object-contain"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div id="title-wrapper">
                <h1 id="app-title" className="text-sm sm:text-2xl font-black tracking-tighter uppercase leading-none text-white">
                  Capital<span style={{ color: primaryColor }}>Flow</span>
                </h1>
                <p id="user-greeting" className="text-[8px] sm:text-xs text-emerald-500 animate-pulse font-extrabold uppercase tracking-widest mt-0.5">
                  Olá, {activeUser?.name?.split(' ')[0] || 'Gestor'}
                </p>
              </div>
            </div>

            <div id="header-left-divider-group" className="hidden md:flex items-center gap-4">
              <div id="header-divider" className="h-8 w-px bg-slate-800" />

              <button
                id="btn-profile-desktop"
                onClick={() => setActiveTab('PROFILE')}
                className="flex items-center gap-3 bg-slate-900/50 hover:bg-slate-800/80 p-2 pr-4 rounded-lg border border-slate-800/50 transition-all hover:border-slate-700 group"
              >
                <div className="w-8 h-8 rounded-lg overflow-hidden border border-slate-700 group-hover:border-blue-500/50 transition-colors">
                  {activeUser?.photo ? (
                    <img src={activeUser.photo} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="w-full h-full bg-slate-800 flex items-center justify-center text-xs font-bold">
                      {activeUser?.name?.[0]}
                    </div>
                  )}
                </div>
                <div className="text-xs text-left">
                  <p className="text-white font-bold group-hover:text-blue-400 transition-colors">
                    {activeUser?.name?.split(' ')[0]}
                  </p>
                  <p className="text-[9px] text-slate-500 uppercase font-black">
                    @{activeUser?.email?.split('@')[0]}
                  </p>
                </div>
              </button>

              <button
                id="btn-stealth-desktop"
                type="button"
                onClick={toggleStealthMode}
                aria-label={isStealthMode ? 'Mostrar valores financeiros' : 'Ocultar valores financeiros'}
                aria-pressed={isStealthMode}
                className={`p-3 rounded-lg transition-all shadow-lg group ${
                  isStealthMode
                    ? 'bg-gradient-to-br from-indigo-600 to-violet-700 text-white shadow-indigo-500/20'
                    : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800'
                }`}
                title="Modo Privacidade"
              >
                {isStealthMode ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>

              <div className="relative" ref={desktopNotificationRef}>
                <button
                  id="btn-notifications-desktop"
                  type="button"
                  aria-label="Abrir ou fechar a Central de Alertas"
                  aria-expanded={showNotifications}
                  onClick={() => setShowNotifications((open) => !open)}
                  className={`p-3 rounded-lg transition-all shadow-lg group relative ${
                    showNotifications
                      ? 'bg-gradient-to-br from-blue-600 to-blue-700 text-white shadow-[0_0_20px_rgba(37,99,235,0.6)] ring-2 ring-blue-400/50 scale-105'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  <AppIcon name="bell" size={20} onColor={showNotifications} className={alertBadgeCount > 0 ? 'animate-bell' : ''} />
                  {alertBadgeCount > 0 && (
                    <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-[10px] font-black w-5 h-5 flex items-center justify-center rounded-full ring-4 ring-slate-950">
                      {alertBadgeCount}
                    </span>
                  )}
                </button>

                <AnimatePresence>{showNotifications && renderNotificationList(false)}</AnimatePresence>
              </div>

              {isLoadingData && <Loader2 id="loader-icon" className="animate-spin text-blue-500" />}
            </div>
          </div>

          <div
            data-editing-nav={editingNav ? 'true' : undefined}
            className="hidden md:flex flex-col w-full lg:w-auto lg:flex-1 order-3 lg:order-2 lg:mx-2 mt-2 lg:mt-0 min-w-0"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <nav
                ref={scrollRef}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerMove={handlePointerMove}
                className={`flex flex-1 bg-slate-900/50 backdrop-blur-md p-1 rounded-lg border gap-1 overflow-x-auto scrollbar-hide min-w-0 ${
                  editingNav
                    ? 'border-blue-500/40 select-none'
                    : isDragging
                      ? 'border-slate-800/50 cursor-grabbing'
                      : 'border-slate-800/50 cursor-grab'
                }`}
                style={{ WebkitOverflowScrolling: 'touch', touchAction: editingNav ? 'none' : 'pan-x' }}
              >
                {(editingNav ? draftNavOrder : ((navOrder || []) as AppTab[])).map((tab) => {
                  const isActive = activeTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      data-desktop-nav-tab={tab}
                      aria-label={editingNav ? `Arrastar ${getTabLabel(tab)}` : getTabLabel(tab)}
                      aria-current={!editingNav && isActive ? 'page' : undefined}
                      onPointerDown={(event) => onNavTabPointerDown(event, tab)}
                      onPointerMove={onNavTabPointerMove}
                      onPointerUp={onNavTabPointerEnd}
                      onPointerCancel={onNavTabPointerEnd}
                      onClick={(event) => {
                        if (editingNav) {
                          event.preventDefault();
                          return;
                        }
                        if (!hasDragged) setActiveTab(tab);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                        editingNav
                          ? 'cursor-grab touch-none border border-dashed border-slate-600 text-slate-200 hover:border-blue-400/70 hover:bg-slate-800/70'
                          : isActive
                            ? 'text-white shadow-xl shadow-blue-500/20'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                      }`}
                      style={
                        editingNav
                          ? { touchAction: 'none' }
                          : {
                              background: isActive
                                ? `linear-gradient(135deg, ${primaryColor}, ${primaryColor}dd)`
                                : 'transparent',
                            }
                      }
                    >
                      {getTabIcon(tab, !editingNav && isActive)} <span>{getTabLabel(tab)}</span>
                    </button>
                  );
                })}
              </nav>

              {saveNavOrder && (
                editingNav ? (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label="Cancelar organização das abas"
                      title="Cancelar"
                      disabled={savingNav}
                      onClick={cancelNavEdit}
                      className="flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 text-[10px] font-bold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors disabled:opacity-50"
                    >
                      <X size={13} />
                      <span className="hidden xl:inline">Cancelar</span>
                    </button>
                    <button
                      type="button"
                      aria-label="Salvar ordem das abas"
                      title="Salvar ordem"
                      disabled={savingNav}
                      onClick={() => void finishNavEdit()}
                      className="flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-[10px] font-bold text-white hover:bg-blue-500 transition-colors disabled:opacity-50"
                    >
                      <Check size={13} />
                      <span>{savingNav ? 'Salvando' : 'Concluir'}</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-label="Organizar ordem das abas"
                    title="Organizar abas"
                    onClick={enterNavEdit}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/90 text-slate-400 hover:border-slate-700 hover:bg-slate-800 hover:text-white transition-colors"
                  >
                    <GripVertical size={14} />
                  </button>
                )
              )}
            </div>
            {editingNav && (
              <p className="mt-1 px-1 text-[10px] font-medium text-blue-300/90">
                Arraste as abas para reorganizar a barra superior e clique em Concluir.
              </p>
            )}
            {navNotice && !editingNav && (
              <p role="status" className="mt-1 px-1 text-[10px] font-medium text-amber-300">
                {navNotice}
              </p>
            )}
          </div>

          <div id="header-right-section" className="flex items-center gap-1.5 sm:gap-3 order-2 lg:order-3 shrink-0">
            <div id="mobile-actions" className="flex items-center gap-1.5 sm:gap-2 md:hidden">
              <div className="relative" ref={mobileNotificationRef}>
                <button
                  id="btn-notifications-mobile"
                  type="button"
                  aria-label="Abrir ou fechar a Central de Alertas"
                  aria-expanded={showNotifications}
                  onClick={() => setShowNotifications((open) => !open)}
                  className={`w-9 h-9 sm:w-10 sm:h-10 rounded-lg sm:rounded-lg flex items-center justify-center border transition-all relative ${
                    showNotifications
                      ? 'bg-gradient-to-br from-blue-600 to-blue-700 border-blue-400 text-white shadow-[0_0_20px_rgba(37,99,235,0.6)] ring-2 ring-blue-400/50 scale-105'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  <AppIcon name="bell" size={19} onColor={showNotifications} className={alertBadgeCount > 0 ? 'animate-bell' : ''} />
                  {alertBadgeCount > 0 && (
                    <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-[7px] sm:text-[8px] font-black w-3.5 h-3.5 sm:w-4 sm:h-4 flex items-center justify-center rounded-full ring-2 ring-slate-950">
                      {alertBadgeCount}
                    </span>
                  )}
                </button>
                {typeof document !== 'undefined' && createPortal(
                  <AnimatePresence>{showNotifications && renderNotificationList(true)}</AnimatePresence>,
                  document.body
                )}
              </div>

              <button
                id="btn-stealth-mobile"
                type="button"
                onClick={toggleStealthMode}
                aria-label={isStealthMode ? 'Mostrar valores financeiros' : 'Ocultar valores financeiros'}
                aria-pressed={isStealthMode}
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-lg sm:rounded-lg flex items-center justify-center border transition-all ${
                  isStealthMode
                    ? 'bg-gradient-to-br from-indigo-600 to-violet-700 border-indigo-500 text-white shadow-lg shadow-indigo-500/20'
                    : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                {isStealthMode ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>

              <button
                id="btn-profile-mobile"
                onClick={() => setActiveTab('PROFILE')}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg sm:rounded-lg bg-slate-800 border border-slate-700 overflow-hidden flex items-center justify-center"
              >
                {activeUser?.photo ? (
                  <img src={activeUser.photo} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <span className="text-white font-bold text-xs">{activeUser?.name?.[0]}</span>
                )}
              </button>
            </div>

            <div id="new-contract-container" className="hidden xl:flex items-center">
              <Tooltip content="Adicionar novo registro" position="bottom">
                <button
                  id="btn-new-contract"
                  onClick={onNewLoan}
                  className="h-11 rounded-lg text-white px-4 py-2.5 font-black text-[10px] uppercase tracking-widest shadow-xl active:scale-95 transition-all flex items-center justify-center gap-2 whitespace-nowrap hover:brightness-110 shrink-0"
                  style={{
                    background: `linear-gradient(135deg, ${primaryColor}, ${primaryColor}dd)`,
                    boxShadow: `0 10px 20px -5px ${primaryColor}66`,
                  }}
                >
                  <Plus className="w-4 h-4" />
                  <span className="inline">Novo Contrato</span>
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
