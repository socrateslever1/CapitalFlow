import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Plus, X } from 'lucide-react';
import { ReminderFAB } from '../features/reminders/components/ReminderFAB';

interface QuickActionsFabProps {
  fabCollapsed: boolean;
  suspended: boolean;
  setFabCollapsed: (collapsed: boolean) => void;
  brandColor?: string;
  onNewLoan: () => void;
  onReminders: () => void;
  onSupport?: () => void;
  remindersCount: number;
  overdueCount: number;
  unreadCount: number;
}

export function QuickActionsFab({ fabCollapsed, suspended, setFabCollapsed, brandColor, onNewLoan, onReminders, onSupport, remindersCount, overdueCount, unreadCount }: QuickActionsFabProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [scrolling, setScrolling] = useState(false);

  useEffect(() => {
    if (fabCollapsed || suspended) return;
    const closeAndFocus = (event: Event) => {
      // Shared Modal owns Escape and restores focus to its trigger on close.
      if (event.defaultPrevented || document.body.hasAttribute('data-hide-fab')
        || document.body.querySelector('[role="dialog"], [data-modal-open="true"]')
        || !trigger.current?.getClientRects().length) return;
      event.preventDefault();
      setFabCollapsed(true);
      trigger.current?.focus();
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeAndFocus(event);
    };
    document.addEventListener('keydown', onEscape);
    window.addEventListener('capitalflow:back', closeAndFocus);
    return () => {
      document.removeEventListener('keydown', onEscape);
      window.removeEventListener('capitalflow:back', closeAndFocus);
    };
  }, [fabCollapsed, suspended, setFabCollapsed]);

  // Rolar recolhe os atalhos e some com o "+" recolhido: nada fica sobre
  // DETALHES/busca em movimento; ele volta ao parar de rolar (reteste 28/12).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      if (!fabCollapsed) setFabCollapsed(true);
      setScrolling(true);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setScrolling(false), 650);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      if (timer) clearTimeout(timer);
    };
  }, [fabCollapsed, setFabCollapsed]);

  return (
    <div className={`fab-action-container fixed bottom-[88px] md:bottom-[32px] right-[6px] md:right-[24px] z-[var(--z-fab)] flex flex-col gap-[10px] items-center mb-safe transition-opacity duration-200 ${scrolling && fabCollapsed ? 'pointer-events-none opacity-0' : 'opacity-100'}`}>
          {/* Botão sutil para recolher/expandir botões flutuantes */}
          <button
            type="button"
            ref={trigger}
            onClick={() => setFabCollapsed(!fabCollapsed)}
            aria-expanded={!fabCollapsed}
            aria-label={fabCollapsed ? 'Expandir atalhos rápidos' : 'Recolher atalhos flutuantes'}
            className="w-[28px] h-[28px] rounded-full bg-slate-900/85 border border-slate-700/80 text-slate-400 hover:text-white flex items-center justify-center text-[10px] shadow-lg transition-all"
            title={fabCollapsed ? 'Expandir atalhos rápidos' : 'Recolher atalhos flutuantes'}
          >
            {fabCollapsed ? <Plus size={14} /> : <X size={12} />}
          </button>

          {!fabCollapsed && (
            <>
              <button
                type="button"
                aria-label="Novo Contrato"
                onClick={onNewLoan}
                className="w-[48px] h-[48px] relative flex items-center justify-center text-white rounded-full shadow-2xl hover:scale-110 transition-all active:scale-95 group"
                style={{
                  background: `linear-gradient(135deg, ${brandColor || '#2563eb'}, ${brandColor || '#2563eb'}dd)`,
                  boxShadow: `0 10px 25px -5px ${brandColor || '#2563eb'}66`
                }}
              >
                <Plus size={24}/>
                <span className="absolute right-full mr-4 bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest text-white opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap shadow-2xl">Novo Contrato</span>
              </button>

              {/* Botão de Lembretes & Tarefas */}
              <ReminderFAB
                dueCount={remindersCount}
                overdueCount={overdueCount}
                brandColor={brandColor}
                onClick={onReminders}
              />

              <button
                type="button"
                aria-label="Atendimento Online"
                onClick={onSupport}
                className="w-[48px] h-[48px] relative flex items-center justify-center text-white rounded-full shadow-2xl hover:scale-110 transition-all active:scale-95 group"
                style={{
                  background: `linear-gradient(135deg, ${brandColor || '#2563eb'}, ${brandColor || '#2563eb'}dd)`,
                  boxShadow: `0 10px 25px -5px ${brandColor || '#2563eb'}66`
                }}
              >
                  <MessageSquare size={20}/>
                  {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-[10px] font-black w-5 h-5 flex items-center justify-center rounded-full ring-4 ring-slate-950 motion-safe:animate-bounce">
                          {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                  )}
                  <span className="absolute right-full mr-4 bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest text-white opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap shadow-2xl">Atendimento Online</span>
              </button>
            </>
          )}
        </div>
  );
}
