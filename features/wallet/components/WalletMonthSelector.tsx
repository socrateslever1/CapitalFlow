import React from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { shiftWalletMonth, walletMonthLabel, walletMonthRelation } from '../domain/walletMonthView';

/** Seletor `< Mês de Ano >` com atalho para voltar ao mês atual. Só muda a leitura; não grava nada. */
export const WalletMonthSelector: React.FC<{
  month: string;
  today: string;
  onChange: (month: string) => void;
  className?: string;
}> = ({ month, today, onChange, className = '' }) => {
  const relation = walletMonthRelation(month, today);
  const current = today.slice(0, 7);
  const arrow = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 lg:h-8 lg:w-8';
  return <div role="group" aria-label="Mês da previsão"
    className={`flex min-w-0 items-center gap-1 rounded-xl border border-blue-500/20 bg-slate-900/85 p-1 lg:p-0.5 ${className}`}>
    <button type="button" aria-label="Mês anterior" onClick={() => onChange(shiftWalletMonth(month, -1))} className={arrow}>
      <ChevronLeft size={18} />
    </button>
    <div className="min-w-0 flex-1 text-center" aria-live="polite">
      <p className="flex items-center justify-center gap-1.5 truncate text-sm font-bold text-white"><CalendarDays size={14} className="shrink-0 text-blue-300" />{walletMonthLabel(month)}</p>
      <p className={`truncate text-[11px] ${relation === 'PAST' ? 'text-slate-400' : relation === 'FUTURE' ? 'text-blue-300' : 'text-emerald-300'}`}>
        {relation === 'PAST' ? 'Mês encerrado' : relation === 'FUTURE' ? 'Previsão' : 'Mês atual'}
      </p>
    </div>
    {month !== current && <button type="button" onClick={() => onChange(current)}
      className="min-h-10 shrink-0 rounded-lg px-2.5 text-xs font-semibold text-blue-300 transition-colors hover:bg-slate-800 hover:text-blue-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
      Hoje
    </button>}
    <button type="button" aria-label="Próximo mês" onClick={() => onChange(shiftWalletMonth(month, 1))} className={arrow}>
      <ChevronRight size={18} />
    </button>
  </div>;
};
