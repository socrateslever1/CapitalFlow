import React, { useEffect, useRef, useState } from 'react';
import { Blocks, Layers, Settings, X, Plus, Trash2, LoaderCircle, LockKeyhole, RefreshCw } from 'lucide-react';
import { AppIcon } from '../components/icons/AppIcons';
import { AppTab, UserProfile } from '../types';
import { type ModuleKey, type ModulePreferenceKey, type WalletAvailability } from '../features/modules/moduleRegistry';

interface NavHubProps {
  onClose: () => void;
  onNavigate: (tab: AppTab, modal?: string) => void;
  userLevel: UserProfile['accessLevel'];
  hubOrder: AppTab[];
  installed: Set<ModulePreferenceKey>;
  loadingModules: boolean;
  pendingKeys: Set<ModuleKey>;
  walletAvailability: WalletAvailability;
  moduleError?: string | null;
  onRefreshModules?: () => void;
  onInstall: (key: ModuleKey) => Promise<void>;
  onUninstall: (key: ModuleKey) => Promise<void>;
  onOpenStore: () => void;
}

export const NavHub: React.FC<NavHubProps> = ({ onClose, onNavigate, installed, loadingModules, pendingKeys, walletAvailability, moduleError, onRefreshModules, onInstall, onUninstall, onOpenStore }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [hasDragged, setHasDragged] = useState(false);
  const [startY, setStartY] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!scrollRef.current || e.pointerType !== 'mouse') return;
    setIsDragging(true);
    setHasDragged(false);
    setStartY(e.pageY - scrollRef.current.offsetTop);
    setScrollTop(scrollRef.current.scrollTop);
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
    const y = e.pageY - scrollRef.current.offsetTop;
    const walk = (y - startY) * 2;
    if (Math.abs(walk) > 10) {
      setHasDragged(true);
    }
    scrollRef.current.scrollTop = scrollTop - walk;
  };

  const modules = [
    { tab: 'LEGAL' as AppTab, label: 'Jurídico', icon: <AppIcon name="legal" size={18} /> },
    { tab: 'SIMULATOR' as AppTab, label: 'Simulador', icon: <AppIcon name="simulator" size={18} /> },
    { tab: 'MY_WALLET' as AppTab, label: 'Minha Carteira', icon: <AppIcon name="wallet" size={18} /> },
    { tab: 'SUPPORT' as AppTab, label: 'Chat', icon: <AppIcon name="assistant" size={18} /> },
  ];

  return (
    <div
      className="fixed inset-0 z-[2000] flex justify-start bg-slate-950/55 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Módulos e configurações"
        className="flex h-full w-[min(86vw,320px)] flex-col border-r border-slate-800 bg-slate-900 shadow-2xl animate-in slide-in-from-left duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800/80 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-400/30 bg-blue-500/10 text-blue-300">
              <Blocks size={18} strokeWidth={1.8} aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-semibold text-white">Módulos</p>
              <p className="text-[11px] text-slate-400">Seus recursos</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar menu"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        <div
          ref={scrollRef}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerMove={handlePointerMove}
          className={`flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 py-3 ${
            isDragging ? 'cursor-grabbing' : 'cursor-default'
          }`}
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <section aria-labelledby="nav-hub-modules-title" className="space-y-1">
            <h2 id="nav-hub-modules-title" className="px-3 pb-2 pt-1 text-xs font-semibold text-slate-400">
              Módulos
            </h2>
            {moduleError && installed.size === 0 && (
              <div role="alert" className="mx-2 mb-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
                <p>Sem conexão para verificar seus módulos.</p>
                {onRefreshModules && (
                  <button type="button" disabled={loadingModules} onClick={onRefreshModules} className="mt-1.5 inline-flex items-center gap-1 font-semibold text-amber-300 hover:text-amber-200 disabled:opacity-50">
                    <RefreshCw size={12} aria-hidden="true" />
                    Tentar novamente
                  </button>
                )}
              </div>
            )}
            {modules.map(({ tab, label, icon }) => {
              const key = ({ LEGAL: 'legal', SIMULATOR: 'simulator', MY_WALLET: 'wallet', SUPPORT: 'chat' } as const)[tab as 'LEGAL' | 'SIMULATOR' | 'MY_WALLET' | 'SUPPORT'];
              const isInstalled = installed.has(key);
              const pending = pendingKeys.has(key);
              const unverifiedOffline = Boolean(moduleError) && !isInstalled && installed.size === 0;
              const walletBlocked = key === 'wallet' && !isInstalled && walletAvailability === 'denied';
              const walletNeedsVerification = key === 'wallet' && !isInstalled && walletAvailability === 'unknown';
              const canNavigate = isInstalled && (key !== 'wallet' || walletAvailability === 'available');
              return <div key={tab} className="flex min-h-12 items-center gap-1 rounded-lg pr-1 hover:bg-slate-800/60">
                <button type="button" disabled={!canNavigate || loadingModules} onClick={() => { if (!hasDragged && canNavigate) onNavigate(tab); }} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-left text-slate-300 disabled:cursor-default disabled:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-950/70 text-slate-200">{icon}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{label}</span>
                  {key === 'wallet' && walletAvailability === 'denied' && <span className="text-[10px] text-rose-300">Sem acesso</span>}
                </button>
                <button type="button" disabled={pending || loadingModules || walletBlocked} aria-label={walletBlocked ? `Acesso não liberado: ${label}` : unverifiedOffline ? `Sem conexão: ${label}` : walletNeedsVerification ? `Verificar acesso: ${label}` : `${isInstalled ? 'Desinstalar' : 'Instalar'} ${label}`} onClick={() => unverifiedOffline ? (onRefreshModules ? onRefreshModules() : onOpenStore()) : walletNeedsVerification ? onOpenStore() : void (isInstalled ? onUninstall(key) : onInstall(key))} className={`flex min-h-9 shrink-0 items-center justify-center gap-1 rounded-md px-2 text-xs font-medium disabled:opacity-50 ${unverifiedOffline ? 'text-amber-300 hover:bg-amber-500/10' : isInstalled ? 'text-slate-300 hover:bg-slate-700 hover:text-white' : 'text-blue-300 hover:bg-blue-500/10 hover:text-blue-200'}`}>
                  {pending ? <LoaderCircle size={13} className="animate-spin" /> : unverifiedOffline ? <RefreshCw size={13} /> : walletBlocked || walletNeedsVerification ? <LockKeyhole size={13} /> : isInstalled ? <Trash2 size={13} /> : <Plus size={14} />}
                  <span>{loadingModules ? 'Carregando' : pending ? 'Salvando' : unverifiedOffline ? 'Sem conexão' : walletBlocked ? 'Sem acesso' : walletNeedsVerification ? 'Verificar' : isInstalled ? 'Desinstalar' : 'Instalar'}</span>
                </button>
              </div>;
            })}
            <button
              type="button"
              disabled
              aria-label="SimpleCapital, em preparação"
              className="flex min-h-11 w-full cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2.5 text-left text-slate-500 opacity-70"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-950/70 text-slate-500">
                <Layers size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">SimpleCapital</span>
              <span className="text-xs text-slate-400">Em preparação</span>
            </button>
          </section>
        </div>

          <div className="shrink-0 space-y-1 border-t border-slate-800/80 px-3 py-3">
            <button type="button" onClick={onOpenStore} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-950/70 text-blue-300"><Blocks size={17} /></span>
              <span className="truncate text-sm font-medium">Loja de módulos</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!hasDragged) onNavigate('PROFILE');
              }}
              className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-950/70 text-blue-300">
                <Settings size={18} aria-hidden="true" />
              </span>
              <span className="truncate text-sm font-medium">Configurações</span>
            </button>
          </div>
      </aside>
    </div>
  );
};
