import React, { useMemo, useState } from 'react';
import { TrendingDown } from 'lucide-react';
import { PrivateMoney, useFinancialPrivacy } from '../../../contexts/FinancialPrivacyContext';
import { formatMoney } from '../../../utils/formatters';
import { businessDateInManaus } from '../../../utils/businessDate';
import {
  computeSpendingPeriod, SPENDING_PERIODS,
  type SpendingPeriodKey, type SpendingPeriodScope,
} from '../domain/walletSpendingPeriod';
import type { PersonalWalletExpense, WalletAccountOperation } from '../../../services/personalWallet.service';

type OperationLike = Pick<WalletAccountOperation,
  'id' | 'operation_type' | 'from_account_id' | 'to_account_id' | 'amount' | 'category' |
  'operation_date' | 'voided_at' | 'voids_operation_id'>;

/** Gasto efetivado por período: tudo, uma conta ou um cartão (ver walletSpendingPeriod). */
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
  const parts = [
    { label: 'Cartão', value: result.cardAmount },
    { label: 'Conta', value: result.accountAmount },
    { label: 'Dívidas pagas', value: result.payableAmount },
    { label: 'PIX/TED', value: result.externalAmount },
  ].filter(part => part.value > 0);
  return <section aria-label={title || 'Gasto por período'}
    className="min-w-0 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold text-white">
        <TrendingDown size={17} className="text-rose-300" aria-hidden="true" />
        {title || 'Gasto por período'}
      </h3>
      <div role="group" aria-label="Período do gasto"
        className="flex min-w-0 items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1">
        {SPENDING_PERIODS.map(item => <button key={item.key} type="button" aria-pressed={period === item.key}
          onClick={() => setPeriod(item.key)}
          className={`h-8 min-w-0 flex-1 rounded-md px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-blue-400 sm:flex-none sm:px-2.5 ${period === item.key ? 'bg-blue-600/20 text-blue-200' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'}`}>
          {item.label}
        </button>)}
      </div>
    </div>
    <p className="mt-3 break-words text-2xl font-bold tabular-nums text-slate-100 sm:text-3xl">
      <PrivateMoney value={formatMoney(result.total)} />
    </p>
    <p className="mt-1 text-xs text-slate-400">
      {result.count} {result.count === 1 ? 'despesa efetivada' : 'despesas efetivadas'}
      {period === 'DAY' ? ' hoje' : ` de ${result.from.split('-').reverse().join('/')} a hoje`} (Manaus).
      {' '}Transferência entre suas contas e pagamento de fatura não contam como gasto novo.
    </p>
    {!hidden && parts.length > 1 && <dl className="mt-3 flex min-w-0 flex-wrap gap-x-4 gap-y-1 border-t border-slate-800 pt-2.5 text-xs text-slate-300">
      {parts.map(part => <div key={part.label} className="flex items-baseline gap-1.5">
        <dt className="text-slate-400">{part.label}</dt>
        <dd className="font-semibold tabular-nums"><PrivateMoney value={formatMoney(part.value)} /></dd>
      </div>)}
    </dl>}
  </section>;
}
