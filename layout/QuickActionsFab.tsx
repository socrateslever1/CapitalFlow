import { useEffect, useId, useRef, useState } from 'react';
import { Calendar, ChevronRight, MessageSquare, Plus } from 'lucide-react';

interface QuickActionsFabProps {
  onNewLoan: () => void;
  onReminders: () => void;
  onSupport?: () => void;
  remindersCount: number;
  overdueCount: number;
  unreadCount: number;
}

const countLabel = (count: number) => count > 99 ? '99+' : String(count);

export function QuickActionsFab({ onNewLoan, onReminders, onSupport, remindersCount, overdueCount, unreadCount }: QuickActionsFabProps) {
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!expanded) return;
    const onOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setExpanded(false);
    };
    const closeAndFocus = (event: Event) => {
      event.preventDefault();
      setExpanded(false);
      trigger.current?.focus();
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      closeAndFocus(event);
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('keydown', onEscape);
    window.addEventListener('capitalflow:back', closeAndFocus);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('keydown', onEscape);
      window.removeEventListener('capitalflow:back', closeAndFocus);
    };
  }, [expanded]);

  const actions = [
    { label: 'Novo contrato', description: 'Cadastrar um empréstimo', icon: Plus, tone: 'bg-blue-500/15 text-blue-300 ring-blue-400/20', count: 0, run: onNewLoan },
    { label: 'Lembretes', description: 'Agenda e tarefas', icon: Calendar, tone: 'bg-amber-500/15 text-amber-300 ring-amber-400/20', count: remindersCount, run: onReminders },
    ...(onSupport ? [{ label: 'Atendimento', description: 'Conversas e suporte', icon: MessageSquare, tone: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/20', count: unreadCount, run: onSupport }] : []),
  ];
  const total = overdueCount + unreadCount;
  return (
    <div ref={root} className="fab-action-container fixed bottom-22 md:bottom-8 right-5 z-[var(--z-fab)] flex flex-col items-end gap-3 mb-safe">
      {expanded && (
        <section id={panelId} aria-label="Ações rápidas" className="w-[min(17rem,calc(100vw-2.5rem))] max-h-[min(60dvh,22rem)] overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900/95 p-2 shadow-2xl shadow-black/50 backdrop-blur-xl">
          <div className="flex items-center gap-2 px-3 pb-2 pt-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-400" aria-hidden="true" />
            <span className="text-xs font-semibold tracking-wide text-slate-300">Ações rápidas</span>
          </div>
          <div className="space-y-1.5">
            {actions.map(({ label, description, icon: Icon, tone, count, run }) => (
              <button key={label} type="button" onClick={() => { setExpanded(false); run(); }} className="cf-motion-press flex min-h-14 w-full items-center gap-3 rounded-xl border border-slate-700/60 bg-slate-800/55 px-2.5 py-2 text-left hover:border-slate-500 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-blue-400">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${tone}`}><Icon size={20} strokeWidth={2} aria-hidden="true" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-100">{label}</span>
                  <span className="block text-xs leading-tight text-slate-400">{description}</span>
                </span>
                {count > 0 && <span className="shrink-0 rounded-full bg-slate-950 px-2 py-1 text-xs font-semibold tabular-nums text-slate-200">{countLabel(count)}</span>}
                <ChevronRight size={15} className="shrink-0 text-slate-500" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}
      <button ref={trigger} type="button" aria-controls={expanded ? panelId : undefined} aria-expanded={expanded} aria-label={expanded ? 'Fechar ações rápidas' : 'Abrir ações rápidas'} onClick={() => setExpanded(value => !value)}
        className="cf-motion-press relative flex min-h-12 items-center gap-2 rounded-full border border-blue-400/40 bg-blue-600 py-2 pl-3 pr-4 text-sm font-semibold text-white shadow-lg shadow-blue-950/50 hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-blue-300">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15"><Plus size={21} aria-hidden="true" className={`motion-safe:transition-transform motion-safe:duration-200 ${expanded ? 'rotate-45' : ''}`} /></span>
        <span>{expanded ? 'Fechar' : 'Ações'}</span>
        {!expanded && total > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-rose-600 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-white ring-2 ring-slate-950">{countLabel(total)}</span>}
      </button>
    </div>
  );
}
