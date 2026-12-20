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
    className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5">
    <div className="flex min-w-0 items-center justify-between gap-2">
      <h3 className="flex min-w-0 items-center gap-1.5 truncate text-[13px] font-bold text-white">
        <TrendingDown size={15} className="shrink-0 text-rose-300" aria-hidden="true" />
        <span className="truncate">{title || 'Gasto por período'}</span>
      </h3>
      <p className="shrink-0 text-lg font-bold tabular-nums leading-none text-slate-100">
        <PrivateMoney value={formatMoney(result.total)} />
      </p>
    </div>
    <div role="group" aria-label="Período do gasto"
      className="mt-2 flex items-center gap-0.5 rounded-full border border-slate-800 bg-slate-950 p-0.5">
      {SPENDING_PERIODS.map(item => <button key={item.key} type="button" aria-pressed={period === item.key}
        onClick={() => setPeriod(item.key)}
        className={`h-7 min-w-0 flex-1 whitespace-nowrap rounded-full px-1 text-[11px] font-semibold leading-none transition-colors focus-visible:outline-2 focus-visible:outline-blue-400 ${period === item.key ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'}`}>
        {item.label}
      </button>)}
    </div>
    <p className="mt-1.5 truncate text-[11px] text-slate-400"
      title="Transferência entre suas contas e pagamento de fatura não contam como gasto novo.">
      {result.count} {result.count === 1 ? 'despesa efetivada' : 'despesas efetivadas'}
      {period === 'DAY' ? ' hoje' : ` de ${result.from.split('-').reverse().join('/')} a hoje`} (Manaus)
    </p>
    {!hidden && parts.length > 1 && <dl className="mt-1.5 flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 border-t border-slate-800 pt-1.5 text-[11px] text-slate-300">
      {parts.map(part => <div key={part.label} className="flex items-baseline gap-1">
        <dt className="text-slate-400">{part.label}</dt>
        <dd className="font-semibold tabular-nums"><PrivateMoney value={formatMoney(part.value)} /></dd>
      </div>)}
    </dl>}
  </section>;
}
