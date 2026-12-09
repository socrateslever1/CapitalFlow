import React from 'react';
import { FilterType } from '../hooks/useExtrato';
import { formatMoney } from '../../../../utils/formatters';

const VariationDisplay = ({ v }: { v: { diff: number; percent: number; isImprovement: boolean } }) => (
  <p className={`text-[11px] font-medium tabular-nums ${v.isImprovement ? 'text-emerald-400' : 'text-rose-400'}`}>
    {v.percent > 0 ? '+' : ''}
    {v.percent.toFixed(0)}% ({v.diff >= 0 ? '↑' : '↓'} {formatMoney(Math.abs(v.diff))})
  </p>
);

export const ExtratoCards = ({
  dre,
  variations,
  activeFilter,
  onFilterChange,
}: {
  dre: any;
  variations: any;
  activeFilter: FilterType;
  onFilterChange: (f: FilterType) => void;
}) => {
  const getCardStyle = (filter: FilterType) =>
    activeFilter === filter
      ? 'bg-slate-800 border-blue-500 ring-1 ring-blue-500'
      : 'bg-slate-900 border-slate-800 hover:border-slate-700';

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 shrink-0">
      <div
        onClick={() => onFilterChange('RECEITA')}
        className={`cursor-pointer transition-colors p-3.5 rounded-xl border ${getCardStyle('RECEITA')} ${activeFilter !== 'ALL' && activeFilter !== 'RECEITA' ? 'opacity-60' : ''}`}
      >
        <p className="text-xs font-medium text-slate-400 mb-1">Receita bruta</p>
        <p className="text-lg font-bold tabular-nums text-emerald-400">{formatMoney(dre.grossRevenue)}</p>
        <VariationDisplay v={variations.grossRevenue} />
        <p className="text-[11px] text-slate-500 tabular-nums mt-1">
          Juros: {formatMoney(dre.interestReceived)} · Multa: {formatMoney(dre.lateFeeReceived)}
        </p>
      </div>
      <div
        onClick={() => onFilterChange('RECUPERACAO')}
        className={`cursor-pointer transition-colors p-3.5 rounded-xl border ${getCardStyle('RECUPERACAO')} ${activeFilter !== 'ALL' && activeFilter !== 'RECUPERACAO' ? 'opacity-60' : ''}`}
      >
        <p className="text-xs font-medium text-slate-400 mb-1">Recuperação</p>
        <p className="text-lg font-bold tabular-nums text-blue-400">{formatMoney(dre.principalRecovered)}</p>
        <VariationDisplay v={variations.principalRecovered} />
      </div>
      <div
        onClick={() => onFilterChange('APORTE')}
        className={`cursor-pointer transition-colors p-3.5 rounded-xl border ${getCardStyle('APORTE')} ${activeFilter !== 'ALL' && activeFilter !== 'APORTE' ? 'opacity-60' : ''}`}
      >
        <p className="text-xs font-medium text-slate-400 mb-1">Aportes</p>
        <p className="text-lg font-bold tabular-nums text-rose-400">{formatMoney(dre.investment)}</p>
        <VariationDisplay v={variations.investment} />
      </div>
      <div
        onClick={() => onFilterChange('CAIXA')}
        className={`cursor-pointer transition-colors p-3.5 rounded-xl border ${getCardStyle('CAIXA')} ${activeFilter !== 'ALL' && activeFilter !== 'CAIXA' ? 'opacity-60' : ''}`}
      >
        <p className="text-xs font-medium text-slate-400 mb-1">Caixa líquido</p>
        <p className={`text-lg font-bold tabular-nums ${dre.cashFlow >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
          {dre.cashFlow > 0 ? '+' : ''}
          {formatMoney(dre.cashFlow)}
        </p>
        <VariationDisplay v={variations.cashFlow} />
      </div>
    </div>
  );
};
