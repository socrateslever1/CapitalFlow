import type { PersonalWalletExpense } from '../../../services/personalWallet.service';
import {
  shiftDateOnly, spendingEntries, spendingPeriodWindow,
  type SpendingOperationLike, type SpendingPeriodKey, type SpendingPeriodScope,
} from './walletSpendingPeriod';

/**
 * Reflexão de gastos (somente leitura, determinística, sem LLM): compara o
 * período atual com o anterior equivalente, na MESMA definição canônica de
 * gasto do total exibido acima dela — o veredito nunca contradiz o card.
 * Períodos com reflexão: Hoje, 7 dias, 30 dias e Mês (mês até hoje contra
 * os mesmos dias do mês anterior). 15 dias mostra só o total (retorna null).
 * Sem flag de recorrência nos lançamentos, não separamos "fixo/cortável":
 * seria chute; encargos/tarifas seguem visíveis no painel mensal.
 */
export type SpendingCategoryDelta = {
  name: string;
  /** Reais. */
  current: number;
  previous: number;
  delta: number;
  /** null quando a categoria não existia no período anterior. */
  deltaPct: number | null;
};
export type SpendingReflection = {
  period: Exclude<SpendingPeriodKey, 'DAYS_15'>;
  currentWindow: { from: string; to: string };
  previousWindow: { from: string; to: string };
  /** Reais. */
  currentTotal: number;
  previousTotal: number;
  delta: number;
  /** null sem base anterior. */
  deltaPct: number | null;
  /** Frase única do veredito, pronta para exibição. */
  verdict: string;
  /** Até 3 categorias que mais subiram em R$ (não só %). */
  risers: SpendingCategoryDelta[];
  /** Até 3 categorias que mais caíram em R$. */
  fallers: SpendingCategoryDelta[];
};

const brl = (cents: number) => new Intl.NumberFormat('pt-BR', {
  style: 'currency', currency: 'BRL',
}).format(cents / 100).replace(/\u00a0/g, ' ');
const pct = (value: number) => `${Math.abs(value).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`;

const LABELS: Record<SpendingReflection['period'], { current: string; previous: string }> = {
  DAY: { current: 'hoje', previous: 'ontem' },
  WEEK: { current: 'nos últimos 7 dias', previous: 'nos 7 dias anteriores' },
  DAYS_30: { current: 'nos últimos 30 dias', previous: 'nos 30 dias anteriores' },
  MONTH: { current: 'neste mês até hoje', previous: 'nos mesmos dias do mês passado' },
};

export function previousSpendingWindow(
  period: SpendingReflection['period'], today: string,
): { from: string; to: string } {
  if (period === 'MONTH') {
    const [year, month, day] = today.split('-').map(Number);
    const prevLastDay = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
    const prev = new Date(Date.UTC(year, month - 2, 1));
    const prevMonth = prev.toISOString().slice(0, 7);
    const endDay = Math.min(day, prevLastDay);
    return { from: `${prevMonth}-01`, to: `${prevMonth}-${String(endDay).padStart(2, '0')}` };
  }
  const days = period === 'DAY' ? 1 : period === 'WEEK' ? 7 : 30;
  const current = spendingPeriodWindow(period, today);
  return { from: shiftDateOnly(current.from, -days), to: shiftDateOnly(current.to, -days) };
}

export function computeSpendingReflection(input: {
  expenses: readonly PersonalWalletExpense[];
  operations: readonly SpendingOperationLike[];
  scope: SpendingPeriodScope;
  period: SpendingPeriodKey;
  /** Hoje em America/Manaus (businessDateInManaus). */
  today: string;
}): SpendingReflection | null {
  if (input.period === 'DAYS_15') return null;
  const period = input.period;
  const currentWindow = spendingPeriodWindow(period, input.today);
  const previousWindow = previousSpendingWindow(period, input.today);
  const byCategory = new Map<string, { name: string; current: number; previous: number }>();
  let currentCents = 0;
  let previousCents = 0;
  for (const entry of spendingEntries(input)) {
    const bucket = entry.date >= currentWindow.from && entry.date <= currentWindow.to ? 'current'
      : entry.date >= previousWindow.from && entry.date <= previousWindow.to ? 'previous' : null;
    if (!bucket) continue;
    const key = entry.category.toLocaleLowerCase('pt-BR');
    const stored = byCategory.get(key) || { name: entry.category, current: 0, previous: 0 };
    stored[bucket] += entry.cents;
    byCategory.set(key, stored);
    if (bucket === 'current') currentCents += entry.cents; else previousCents += entry.cents;
  }
  const deltas: SpendingCategoryDelta[] = [...byCategory.values()].map(item => ({
    name: item.name,
    current: item.current / 100,
    previous: item.previous / 100,
    delta: (item.current - item.previous) / 100,
    deltaPct: item.previous > 0 ? (item.current - item.previous) / item.previous * 100 : null,
  }));
  const risers = deltas.filter(item => item.delta > 0)
    .sort((a, b) => b.delta - a.delta || a.name.localeCompare(b.name, 'pt-BR')).slice(0, 3);
  const fallers = deltas.filter(item => item.delta < 0)
    .sort((a, b) => a.delta - b.delta || a.name.localeCompare(b.name, 'pt-BR')).slice(0, 3);
  const deltaCents = currentCents - previousCents;
  const deltaPct = previousCents > 0 ? deltaCents / previousCents * 100 : null;
  const label = LABELS[period];
  let verdict: string;
  if (currentCents === 0 && previousCents === 0) {
    verdict = `Sem gastos registrados ${label.current} nem ${label.previous} — nada para comparar ainda.`;
  } else if (previousCents === 0) {
    verdict = `Você gastou ${brl(currentCents)} ${label.current}; ${label.previous} não há gastos registrados para comparar.`;
  } else if (currentCents === 0) {
    verdict = `Você não gastou nada ${label.current} — ${brl(previousCents)} a menos que ${label.previous}.`;
  } else if (Math.abs(deltaCents) <= Math.max(100, previousCents * 0.02)) {
    verdict = `Gasto praticamente estável ${label.current}: ${brl(currentCents)}, contra ${brl(previousCents)} ${label.previous}.`;
  } else if (deltaCents > 0) {
    const top = risers[0];
    verdict = `Você gastou ${brl(currentCents)} ${label.current} — ${brl(deltaCents)} a mais (+${pct(deltaPct!)}) que ${label.previous}`
      + (top ? `, puxado por ${top.name} (+${brl(Math.round(top.delta * 100))}).` : '.');
  } else {
    const top = fallers[0];
    verdict = `Você gastou ${brl(currentCents)} ${label.current} — ${brl(-deltaCents)} a menos (−${pct(deltaPct!)}) que ${label.previous}`
      + (top ? `; a maior queda foi ${top.name} (−${brl(Math.round(-top.delta * 100))}).` : '.');
  }
  return {
    period, currentWindow, previousWindow,
    currentTotal: currentCents / 100,
    previousTotal: previousCents / 100,
    delta: deltaCents / 100,
    deltaPct, verdict, risers, fallers,
  };
}
