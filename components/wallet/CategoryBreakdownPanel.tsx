import React, { useState } from 'react';
import { MarqueeText } from '../ui/MarqueeText';
import { PrivateMoney, useFinancialPrivacy } from '../../contexts/FinancialPrivacyContext';
import { formatMoney } from '../../utils/formatters';
import type { CategoryBreakdown } from '../../features/wallet/domain/walletCategoryBreakdown';
import { CategoryGaugeIcon } from './CategoryGaugeIcon';
import { CategoryEntriesTrail, TrailChevron } from './CategoryEntriesTrail';
import { SmartReveal } from '../ui/SmartReveal';

type Props = {
  title: string;
  breakdown: CategoryBreakdown;
  /** Dias corridos do período; quando informado, mostra o gasto médio por dia. */
  elapsedDays?: number;
  layout?: 'strip' | 'list';
  showTotal?: boolean;
  emptyText?: string;
  note?: string;
};

/**
 * Gastos por categoria com ícone e anel medidor. O anel é a fatia da categoria
 * no total do período (não é orçamento). Somente leitura.
 */
export const CategoryBreakdownPanel: React.FC<Props> = ({
  title, breakdown, elapsedDays, layout = 'strip', showTotal = true, emptyText = 'Nenhum gasto com categoria neste período.', note,
}) => {
  const hidden = useFinancialPrivacy();
  const [openName, setOpenName] = useState<string | null>(null);
  const openSlice = breakdown.slices.find(slice => slice.name === openName);
  const perDay = (amount: number) => elapsedDays && elapsedDays > 0 ? Math.round(amount * 100 / elapsedDays) / 100 : null;
  return (
    <section aria-label={title} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
      {note ? <div className="mb-2"><SmartReveal title={title} level={4} className="text-xs font-bold text-slate-200"
          trailing={showTotal && breakdown.total > 0 ? <span className="shrink-0 text-[11px] tabular-nums text-slate-400"><PrivateMoney value={formatMoney(breakdown.total)} /></span> : undefined}>{note}</SmartReveal></div>
        : (
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h4 className="text-xs font-bold text-slate-200">{title}</h4>
        {showTotal && breakdown.total > 0 && <span className="text-[11px] tabular-nums text-slate-400"><PrivateMoney value={formatMoney(breakdown.total)} /></span>}
      </div>
        )}
      {breakdown.slices.length === 0 ? (
        <p className="text-xs text-slate-400">{emptyText}</p>
      ) : layout === 'strip' ? (
        <ul className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:thin]" aria-label="Categorias">
          {breakdown.slices.map(slice => (
            <li key={slice.name} className="w-[72px] shrink-0"
              aria-label={hidden ? slice.name : `${slice.name}: ${slice.percentage}% do total`}>
              <button type="button" aria-expanded={openName === slice.name} onClick={() => setOpenName(openName === slice.name ? null : slice.name)}
                className="flex w-full flex-col items-center gap-1 rounded-lg text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
                <CategoryGaugeIcon category={slice.name} percentage={hidden ? null : slice.percentage} />
                <MarqueeText text={slice.name} className="w-full text-[11px] font-semibold text-slate-200" />
                <span className="text-[10px] tabular-nums text-slate-400">{!hidden && <>{slice.percentage}% · </>}<PrivateMoney value={formatMoney(slice.amount)} /></span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="space-y-2.5" aria-label="Categorias">
          {breakdown.slices.map(slice => {
            const daily = perDay(slice.amount);
            return (
              <li key={slice.name} className="min-w-0" aria-label={hidden ? slice.name : `${slice.name}: ${slice.percentage}% do total`}>
                <button type="button" aria-expanded={openName === slice.name} onClick={() => setOpenName(openName === slice.name ? null : slice.name)}
                  className="flex w-full min-w-0 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
                <CategoryGaugeIcon category={slice.name} percentage={hidden ? null : slice.percentage} size={42} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-100">{slice.name}</span>
                  <span className="block text-[11px] tabular-nums text-slate-400">
                    {daily !== null ? <><PrivateMoney value={formatMoney(daily)} />/dia · </> : null}
                    {slice.count} {slice.count === 1 ? 'lançamento' : 'lançamentos'}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-sm font-bold tabular-nums text-white"><PrivateMoney value={formatMoney(slice.amount)} /></span>
                  {!hidden && <span className="block text-[11px] tabular-nums text-slate-400">{slice.percentage}%</span>}
                </span>
                <TrailChevron open={openName === slice.name} />
                </button>
                {openName === slice.name && <CategoryEntriesTrail category={slice.name} entries={slice.entries} />}
              </li>
            );
          })}
        </ul>
      )}
      {layout === 'strip' && openSlice && <CategoryEntriesTrail category={openSlice.name} entries={openSlice.entries} />}
    </section>
  );
};
