import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { PrivateMoney, useFinancialPrivacy } from '../../contexts/FinancialPrivacyContext';
import { formatMoney } from '../../utils/formatters';
import type { CategoryEntry } from '../../features/wallet/domain/walletCategoryBreakdown';

const shortDate = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
const PREVIEW = 8;

/** Seta que indica que a linha da categoria abre a lista de compras. */
export const TrailChevron: React.FC<{ open: boolean }> = ({ open }) => (
  <ChevronDown size={15} aria-hidden="true" className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
);

/**
 * Trilha do dinheiro: cada compra/lançamento que compõe uma categoria, do mais
 * recente ao mais antigo, com data, por onde saiu e valor. Somente leitura.
 */
export const CategoryEntriesTrail: React.FC<{ category: string; entries: readonly CategoryEntry[] }> = ({ category, entries }) => {
  const hidden = useFinancialPrivacy();
  const [all, setAll] = useState(false);
  if (!entries.length) return null;
  const shown = all ? entries : entries.slice(0, PREVIEW);
  return (
    <div role="region" aria-label={`Compras de ${category}`} className="mt-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
      <ol className="divide-y divide-slate-800/80">
        {shown.map(entry => (
          <li key={entry.id} className="flex min-w-0 items-start justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className="block break-words text-xs font-semibold text-slate-100">{hidden ? 'Lançamento' : entry.description}</span>
              <span className="block break-words text-[11px] text-slate-400">
                {shortDate(entry.date)}{shortDate(entry.date) ? ' · ' : ''}{hidden ? 'Origem oculta' : entry.via}{entry.detail && !hidden ? ` · ${entry.detail}` : ''}
              </span>
            </span>
            <span className="shrink-0 text-xs font-bold tabular-nums text-slate-100"><PrivateMoney value={formatMoney(entry.amount)} /></span>
          </li>
        ))}
      </ol>
      {entries.length > PREVIEW && (
        <button type="button" onClick={() => setAll(value => !value)}
          className="mt-1 min-h-10 text-xs font-semibold text-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
          {all ? 'Mostrar menos' : `Ver todas as ${entries.length} compras`}
        </button>
      )}
    </div>
  );
};
