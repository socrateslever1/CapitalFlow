import React, { useEffect } from 'react';
import { Menu, Settings, X } from 'lucide-react';
import { AppIcon } from '../components/icons/AppIcons';
import type { AppTab } from '../types';

interface AppMenuProps {
  onClose: () => void;
  onNavigate: (tab: AppTab) => void;
  activeTab: AppTab;
}

/**
 * Menu lateral simples (enxugamento 21/12/2026): Jurídico, Simulador,
 * Minha Carteira e Chat são abas normais do app — não existe mais loja
 * de módulos nem "instalar" para liberar uma tela.
 */
const MENU_TABS: Array<{ tab: AppTab; label: string; icon: React.ReactNode }> = [
  { tab: 'LEGAL', label: 'Jurídico', icon: <AppIcon name="legal" size={18} /> },
  { tab: 'SIMULATOR', label: 'Simulador', icon: <AppIcon name="simulator" size={18} /> },
  { tab: 'MY_WALLET', label: 'Minha Carteira', icon: <AppIcon name="wallet" size={18} /> },
  { tab: 'SUPPORT', label: 'Chat', icon: <AppIcon name="assistant" size={18} /> },
];

export const AppMenu: React.FC<AppMenuProps> = ({ onClose, onNavigate, activeTab }) => {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[2000] flex justify-start bg-slate-950/55 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Menu do aplicativo"
        className="flex h-full w-[min(86vw,320px)] flex-col border-r border-slate-800 bg-slate-900 shadow-2xl animate-in slide-in-from-left duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800/80 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-400/30 bg-blue-500/10 text-blue-300">
              <Menu size={18} strokeWidth={1.8} aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-semibold text-white">Menu</p>
              <p className="text-[11px] text-slate-400">Suas telas</p>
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

        <nav aria-label="Telas do aplicativo" className="flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 py-3">
          {MENU_TABS.map(({ tab, label, icon }) => (
            <button
              key={tab}
              type="button"
              aria-current={activeTab === tab ? 'page' : undefined}
              onClick={() => onNavigate(tab)}
              className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                activeTab === tab ? 'bg-blue-600/15 text-blue-100' : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-950/70 text-slate-200">{icon}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{label}</span>
            </button>
          ))}
        </nav>

        <div className="shrink-0 border-t border-slate-800/80 px-3 py-3">
          <button
            type="button"
            onClick={() => onNavigate('PROFILE')}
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
