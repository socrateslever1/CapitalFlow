import React, { useEffect, useRef, useState } from 'react';
import { LayoutGrid, X } from 'lucide-react';
import { AppIcon } from '../components/icons/AppIcons';
import { AppTab, UserProfile } from '../types';

interface NavHubProps {
  onClose: () => void;
  onNavigate: (tab: AppTab, modal?: string) => void;
  userLevel: UserProfile['accessLevel'];
  hubOrder: AppTab[];
}

export const NavHub: React.FC<NavHubProps> = ({ onClose, onNavigate, hubOrder }) => {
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

  const getTabMeta = (tab: AppTab) => {
    switch (tab) {
      case 'PROFILE':
        return { icon: <AppIcon name="profile" size={18} />, label: 'Perfil e Ajustes', color: 'text-blue-400' };
      case 'DOSSIER':
        return { icon: <AppIcon name="statement" size={18} />, label: 'Extrato', color: 'text-cyan-400' };
      case 'SOURCES':
        return { icon: <AppIcon name="capital" size={18} />, label: 'Capital', color: 'text-emerald-400' };
      case 'LEGAL':
        return { icon: <AppIcon name="legal" size={18} />, label: 'Jurídico', color: 'text-indigo-400' };
      case 'CLIENTS':
        return { icon: <AppIcon name="clients" size={18} />, label: 'Clientes', color: 'text-amber-400' };
      case 'DASHBOARD':
        return { icon: <AppIcon name="dashboard" size={18} />, label: 'Painel Geral', color: 'text-cyan-400' };
      case 'SETTINGS':
        return { icon: <AppIcon name="settings" size={18} />, label: 'Ajustes', color: 'text-slate-300' };
      case 'REPORTS':
        return { icon: <AppIcon name="reports" size={18} />, label: 'Inteligência', color: 'text-indigo-300' };
      case 'MY_WALLET':
        return { icon: <AppIcon name="wallet" size={18} />, label: 'Minha Carteira', color: 'text-blue-400' };
      case 'PLATFORM_ADMIN':
        return { icon: <AppIcon name="admin" size={18} />, label: 'Administração', color: 'text-amber-400' };
      default:
        return { icon: <LayoutGrid size={18} />, label: tab, color: 'text-slate-400' };
    }
  };

  const normalizedHubOrder = hubOrder.includes('DOSSIER' as AppTab)
    ? hubOrder
    : ['DOSSIER' as AppTab, ...hubOrder];

  const displayOrder = Array.from(
    new Set<AppTab>([
      'DASHBOARD',
      ...normalizedHubOrder.filter((tab) => tab !== 'DASHBOARD' && tab !== 'REPORTS' && tab !== 'SETTINGS' && tab !== 'FLOW'),
      'REPORTS',
    ]),
  );

  return (
    <div
      className="fixed inset-0 z-[2000] flex justify-start bg-slate-950/55 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Menu principal"
        className="flex h-full w-[min(86vw,320px)] flex-col border-r border-slate-800 bg-slate-900 shadow-2xl animate-in slide-in-from-left duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800/80 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold text-white">
              CF
            </div>
            <div className="leading-tight">
              <p className="text-sm font-semibold text-white">CapitalFlow</p>
              <p className="text-[11px] text-slate-400">Menu principal</p>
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
          {displayOrder.map((tab) => {
            const meta = getTabMeta(tab);
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  if (!hasDragged) onNavigate(tab);
                }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
              >
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-950/70 ${meta.color}`}>
                  {meta.icon}
                </span>
                <span className="truncate text-sm font-medium">{meta.label}</span>
              </button>
            );
          })}

          <div className="mt-3 space-y-1 border-t border-slate-800/80 pt-3">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Ferramentas
            </p>
            <button
              type="button"
              onClick={() => {
                if (!hasDragged) onNavigate('SIMULATOR' as AppTab);
              }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-950/70 text-blue-400">
                <AppIcon name="simulator" size={18} />
              </span>
              <span className="truncate text-sm font-medium">Simulador</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!hasDragged) onNavigate('FLOW' as AppTab);
              }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-950/70 text-emerald-400">
                <AppIcon name="statement" size={18} />
              </span>
              <span className="truncate text-sm font-medium">Extrato Financeiro</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
