import React, { useMemo, useState } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { PrivateMoney, useFinancialPrivacy } from '../../../contexts/FinancialPrivacyContext';
import { formatMoney } from '../../../utils/formatters';
import { businessDateInManaus } from '../../../utils/businessDate';
import {
  computeSpendingPeriod, SPENDING_PERIODS,
  type SpendingPeriodKey, type SpendingPeriodScope,
} from '../domain/walletSpendingPeriod';
import { computeSpendingReflection } from '../domain/walletSpendingReflection';
import type { PersonalWalletExpense, WalletAccountOperation } from '../../../services/personalWallet.service';

type OperationLike = Pick<WalletAccountOperation,
  'id' | 'operation_type' | 'from_account_id' | 'to_account_id' | 'amount' | 'category' |
  'description' | 'operation_date' | 'voided_at' | 'voids_operation_id'>;

const dayMonth = (date: string) => date.slice(8, 10) + '/' + date.slice(5, 7);

/**
 * Gasto efetivado por período: tudo, uma conta ou um cartão, com a reflexão
 * determinística (veredito + categorias que mais subiram em R$) dentro do
 * próprio painel — Hoje/7/30 dias e Mês; 15 dias mostra só o total.
 * Ver walletSpendingPeriod/walletSpendingReflection (regra única de gasto).
 */
export function WalletSpendingPeriodCard({ scope, expenses, operations, title }: {
  scope: SpendingPeriodScope;
  expenses: readonly PersonalWalletExpense[];
  operations: readonly OperationLike[];
  title?: string;
}) {
  const [period, setPeriod] = useState<SpendingPeriodKey>('WEEK');
  const hidden = useFinancialPrivacy();
  const today = businessDateInManaus();
  const result = useMemo(
    () => computeSpendingPeriod({ expenses, operations, scope, period, today }),
    [expenses, operations, scope, period, today],
  );
  const reflection = useMemo(
    () => computeSpendingReflection({ expenses, operations, scope, period, today }),
    [expenses, operations, scope, period, today],
  );
  const parts = [
    { label: 'Cartão', value: result.cardAmount },
    { label: 'Conta', value: result.accountAmount },
    { label: 'Dívidas pagas', value: result.payableAmount },
    { label: 'PIX/TED', value: result.externalAmount },
  ].filter(part => part.value > 0);
  const movers = reflection
    ? (reflection.risers.length ? reflection.risers : reflection.fallers) : [];
  const moversUp = Boolean(reflection?.risers.length);
  return <section aria-label={title || 'Gasto por período'}
    className="min-w-0 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
    <div className="flex min-w-0 items-center justify-between gap-2">
      <h3 className="flex min-w-0 items-center gap-2 truncate text-sm font-bold text-white sm:text-base">
        <TrendingDown size={17} className="shrink-0 text-rose-300" aria-hidden="true" />
        <span className="truncate">{title || 'Gasto por período'}</span>
      </h3>
      <p className="shrink-0 text-xl font-bold tabular-nums leading-none text-white sm:text-2xl">
        <PrivateMoney value={formatMoney(result.total)} />
      </p>
    </div>
    <div role="group" aria-label="Período do gasto"
      className="mt-3 flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1">
      {SPENDING_PERIODS.map(item => <button key={item.key} type="button" aria-pressed={period === item.key}
        onClick={() => setPeriod(item.key)}
        className={`h-8 min-w-0 flex-1 whitespace-nowrap rounded-md px-1 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-blue-400 sm:px-2 sm:text-xs ${period === item.key ? 'bg-blue-600/20 text-blue-200' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'}`}>
        {item.label}
      </button>)}
    </div>
    <p className="mt-2 truncate text-xs text-slate-400"
      title="Transferência entre suas contas e pagamento de fatura não contam como gasto novo.">
      {result.count} {result.count === 1 ? 'despesa efetivada' : 'despesas efetivadas'}
      {period === 'DAY' ? ' hoje' : ` de ${result.from.split('-').reverse().join('/')} a hoje`}
    </p>
    {!hidden && parts.length > 1 && <dl className="mt-1.5 flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 border-t border-slate-800 pt-1.5 text-[11px] text-slate-300">
      {parts.map(part => <div key={part.label} className="flex items-baseline gap-1">
        <dt className="text-slate-400">{part.label}</dt>
        <dd className="font-semibold tabular-nums"><PrivateMoney value={formatMoney(part.value)} /></dd>
      </div>)}
    </dl>}
    {reflection && (hidden
      ? <p className="mt-2 border-t border-slate-800 pt-2 text-xs text-slate-400">
          Reflexão do período oculta pelo modo privacidade.
        </p>
      : <div className="mt-2 border-t border-slate-800 pt-2">
          <p className="text-[13px] leading-relaxed text-slate-200">{reflection.verdict}</p>
          {movers.length > 0 && <>
            <p className="mt-2 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              {moversUp
                ? <TrendingUp size={12} className="text-rose-300" aria-hidden="true" />
                : <TrendingDown size={12} className="text-emerald-300" aria-hidden="true" />}
              {moversUp ? 'O que mais subiu' : 'O que mais caiu'}
            </p>
            <ul className="mt-1 space-y-1">
              {movers.map(item => <li key={item.name}
                className="flex min-w-0 items-baseline justify-between gap-2 text-xs">
                <span className="min-w-0 truncate font-medium text-slate-200">{item.name}</span>
                <span className="shrink-0 tabular-nums text-slate-400">
                  {formatMoney(item.previous)} → {formatMoney(item.current)}{' '}
                  <strong className={item.delta > 0 ? 'text-rose-300' : 'text-emerald-300'}>
                    {item.delta > 0 ? '+' : '−'}{formatMoney(Math.abs(item.delta))}
                  </strong>
                </span>
              </li>)}
            </ul>
          </>}
          <p className="mt-2 text-[11px] text-slate-500">
            Comparando {dayMonth(reflection.currentWindow.from)}–{dayMonth(reflection.currentWindow.to)} com{' '}
            {dayMonth(reflection.previousWindow.from)}–{dayMonth(reflection.previousWindow.to)},
            na mesma regra do total acima.
          </p>
        </div>)}
  </section>;
}
