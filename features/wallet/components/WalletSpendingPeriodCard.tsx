import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, HandCoins, TrendingDown, TrendingUp } from 'lucide-react';
import { PrivateMoney, useFinancialPrivacy } from '../../../contexts/FinancialPrivacyContext';
import { formatMoney } from '../../../utils/formatters';
import { businessDateInManaus } from '../../../utils/businessDate';
import {
  computeSpendingPeriod, SPENDING_PERIODS,
  type SpendingPeriodKey, type SpendingPeriodScope,
} from '../domain/walletSpendingPeriod';
import { computeSpendingReflection } from '../domain/walletSpendingReflection';
import {
  consumptionCapStorageKey, evaluateCap, parseConsumptionCap, sanitizeConsumptionCap,
  type ConsumptionCapSettings,
} from '../domain/walletConsumptionCap';
import type { PersonalWalletExpense, WalletAccountOperation } from '../../../services/personalWallet.service';

type OperationLike = Pick<WalletAccountOperation,
  'id' | 'operation_type' | 'from_account_id' | 'to_account_id' | 'amount' | 'category' |
  'description' | 'operation_date' | 'voided_at' | 'voids_operation_id'> & {
  contract_id?: string | null;
};

const dayMonth = (date: string) => date.slice(8, 10) + '/' + date.slice(5, 7);

/**
 * Gasto efetivado por período: tudo, uma conta ou um cartão, com a reflexão
 * determinística (veredito + categorias que mais subiram em R$) dentro do
 * próprio painel — Hoje/7/30 dias e Mês; 15 dias mostra só o total.
 * Ver walletSpendingPeriod/walletSpendingReflection (regra única de gasto).
 */
export function WalletSpendingPeriodCard({ scope, expenses, operations, title, userId, showCap, cardFundedLoanIds, returnableUnavailable }: {
  scope: SpendingPeriodScope;
  expenses: readonly PersonalWalletExpense[];
  operations: readonly OperationLike[];
  title?: string;
  /** Teto de consumo persistido por usuário (só na visão geral). */
  userId?: string | null;
  showCap?: boolean;
  cardFundedLoanIds?: readonly string[];
  /** Sem vínculo de cartão financiado: linha retornável suprimida e sinalizada. */
  returnableUnavailable?: boolean;
}) {
  const [period, setPeriod] = useState<SpendingPeriodKey>('WEEK');
  const hidden = useFinancialPrivacy();
  const today = businessDateInManaus();
  const result = useMemo(
    () => computeSpendingPeriod({ expenses, operations, scope, period, today, cardFundedLoanIds }),
    [expenses, operations, scope, period, today, cardFundedLoanIds],
  );
  const reflection = useMemo(
    () => computeSpendingReflection({ expenses, operations, scope, period, today }),
    [expenses, operations, scope, period, today],
  );
  // Teto de consumo: hoje e 7 dias corridos, só consumo de fato.
  const [cap, setCap] = useState<ConsumptionCapSettings>(() => parseConsumptionCap(null));
  useEffect(() => {
    try {
      setCap(parseConsumptionCap(window.localStorage.getItem(consumptionCapStorageKey(userId))));
    } catch { /* padrão sensato */ }
  }, [userId]);
  const saveCap = (input: ConsumptionCapSettings) => {
    const next = sanitizeConsumptionCap(input);
    setCap(next);
    try {
      window.localStorage.setItem(consumptionCapStorageKey(userId), JSON.stringify(next));
    } catch { /* continua valendo nesta sessão */ }
  };
  const capToday = useMemo(() => showCap
    ? computeSpendingPeriod({ expenses, operations, scope, period: 'DAY', today, cardFundedLoanIds }).total : 0,
  [showCap, expenses, operations, scope, today, cardFundedLoanIds]);
  const capWeek = useMemo(() => showCap
    ? computeSpendingPeriod({ expenses, operations, scope, period: 'WEEK', today, cardFundedLoanIds }).total : 0,
  [showCap, expenses, operations, scope, today, cardFundedLoanIds]);
  const dailyCap = evaluateCap(capToday, cap.dailyLimit, cap.enabled);
  const weeklyCap = evaluateCap(capWeek, cap.weeklyLimit, cap.enabled);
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
      Consumo de fato · {result.count} {result.count === 1 ? 'despesa' : 'despesas'}
      {period === 'DAY' ? ' hoje' : ` de ${result.from.split('-').reverse().join('/')} a hoje`}
    </p>
    {!hidden && parts.length > 1 && <dl className="mt-1.5 flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 border-t border-slate-800 pt-1.5 text-[11px] text-slate-300">
      {parts.map(part => <div key={part.label} className="flex items-baseline gap-1">
        <dt className="text-slate-400">{part.label}</dt>
        <dd className="font-semibold tabular-nums"><PrivateMoney value={formatMoney(part.value)} /></dd>
      </div>)}
    </dl>}
    {!hidden && (returnableUnavailable || result.returnableAmount > 0 || result.returnedAmount > 0
      || result.transferAmount > 0 || result.ambiguousAmount > 0
      || result.unclassifiedAmount > 0) && (
      <dl aria-label="Retornável, transferências e itens a conferir"
        className="mt-1.5 space-y-0.5 border-t border-slate-800 pt-1.5 text-[11px]">
        {!returnableUnavailable && result.returnableAmount > 0 && <div className="flex items-baseline justify-between gap-2">
          <dt className="flex min-w-0 items-center gap-1 text-violet-300">
            <HandCoins size={12} className="shrink-0" aria-hidden="true" />
            <span className="truncate">Retornável (volta com juros)</span>
          </dt>
          <dd className="shrink-0 font-semibold tabular-nums text-violet-200">
            <PrivateMoney value={formatMoney(result.returnableAmount)} />
          </dd>
        </div>}
        {!returnableUnavailable && result.returnedAmount > 0 && <div className="flex items-baseline justify-between gap-2">
          <dt className="min-w-0 truncate text-emerald-300">Já voltou de clientes (principal + juros)</dt>
          <dd className="shrink-0 font-semibold tabular-nums text-emerald-200">
            <PrivateMoney value={formatMoney(result.returnedAmount)} />
          </dd>
        </div>}
        {returnableUnavailable && <div className="flex items-baseline justify-between gap-2">
          <dt className="min-w-0 truncate text-amber-300">
            Retornável indisponível agora (sem duplicar financiado no cartão)
          </dt>
        </div>}
        {result.transferAmount > 0 && <div className="flex items-baseline justify-between gap-2">
          <dt className="min-w-0 truncate text-slate-400">Transferências e fatura (não é gasto novo)</dt>
          <dd className="shrink-0 tabular-nums text-slate-300">
            <PrivateMoney value={formatMoney(result.transferAmount)} />
          </dd>
        </div>}
        {result.ambiguousAmount > 0 && <div className="flex items-baseline justify-between gap-2">
          <dt className="min-w-0 truncate text-amber-300">
            A conferir: empréstimo genérico no consumo
          </dt>
          <dd className="shrink-0 font-semibold tabular-nums text-amber-200">
            <PrivateMoney value={formatMoney(result.ambiguousAmount)} />
          </dd>
        </div>}
        {result.unclassifiedAmount > 0 && <div className="flex items-baseline justify-between gap-2">
          <dt className="min-w-0 truncate text-amber-300">
            A conferir: pagamento sem categoria (no consumo)
          </dt>
          <dd className="shrink-0 font-semibold tabular-nums text-amber-200">
            <PrivateMoney value={formatMoney(result.unclassifiedAmount)} />
          </dd>
        </div>}
      </dl>
    )}
    {showCap && !hidden && (
      <div aria-label="Teto de consumo" className="mt-2 border-t border-slate-800 pt-2">
        {(dailyCap.status === 'near' || dailyCap.status === 'over'
          || weeklyCap.status === 'near' || weeklyCap.status === 'over') && (
          <p role="alert" className={'flex items-start gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold '
            + ((dailyCap.status === 'over' || weeklyCap.status === 'over')
              ? 'border-rose-500/50 bg-rose-950/40 text-rose-200'
              : 'border-amber-500/50 bg-amber-950/40 text-amber-200')}>
            <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              {dailyCap.status === 'over'
                ? <>Teto de consumo de hoje estourado: <PrivateMoney value={formatMoney(dailyCap.spent)} /> de <PrivateMoney value={formatMoney(dailyCap.limit)} />. Segura o gasto de fato — empréstimo retornável não entra nessa conta.</>
                : weeklyCap.status === 'over'
                  ? <>Teto de consumo da semana estourado: <PrivateMoney value={formatMoney(weeklyCap.spent)} /> de <PrivateMoney value={formatMoney(weeklyCap.limit)} /> nos últimos 7 dias.</>
                  : dailyCap.status === 'near'
                    ? <>Perto do teto de hoje: <PrivateMoney value={formatMoney(dailyCap.spent)} /> de <PrivateMoney value={formatMoney(dailyCap.limit)} /> ({Math.round(dailyCap.pct || 0)}%).</>
                    : <>Perto do teto da semana: <PrivateMoney value={formatMoney(weeklyCap.spent)} /> de <PrivateMoney value={formatMoney(weeklyCap.limit)} /> ({Math.round(weeklyCap.pct || 0)}%).</>}
            </span>
          </p>
        )}
        <details className="mt-1">
          <summary className="cursor-pointer text-[11px] font-semibold text-slate-400">
            Teto de consumo {cap.enabled
              ? `· hoje ${formatMoney(capToday)} / ${cap.dailyLimit > 0 ? formatMoney(cap.dailyLimit) : 'sem teto'} · 7 dias ${formatMoney(capWeek)} / ${cap.weeklyLimit > 0 ? formatMoney(cap.weeklyLimit) : 'sem teto'}`
              : '· desligado'}
          </summary>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-300">
            <label className="min-w-0">Teto por dia (R$)
              <input type="number" min={0} step="10" inputMode="decimal" aria-label="Teto de consumo por dia"
                className="mt-1 h-10 w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-2 text-white"
                value={cap.dailyLimit || ''}
                onChange={event => saveCap({ ...cap, dailyLimit: Math.max(0, Number(event.target.value) || 0) })} />
            </label>
            <label className="min-w-0">Teto por 7 dias (R$)
              <input type="number" min={0} step="10" inputMode="decimal" aria-label="Teto de consumo por 7 dias"
                className="mt-1 h-10 w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-2 text-white"
                value={cap.weeklyLimit || ''}
                onChange={event => saveCap({ ...cap, weeklyLimit: Math.max(0, Number(event.target.value) || 0) })} />
            </label>
          </div>
          <label className="mt-2 flex min-h-10 items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" className="size-4" checked={cap.enabled}
              onChange={event => saveCap({ ...cap, enabled: event.target.checked })} />
            Avisar perto (80%) e ao estourar — só consumo, sem bloquear lançamento
          </label>
        </details>
      </div>
    )}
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
