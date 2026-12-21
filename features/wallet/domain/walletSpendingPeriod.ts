import type { PersonalWalletExpense, WalletAccountOperation } from '../../../services/personalWallet.service';
import { collectSpendingEntries } from './walletSpendingCanonical.mjs';

/**
 * Gasto por período (somente leitura), sobre a definição única de gasto de
 * walletSpendingCanonical.mjs — a mesma do painel mensal por categoria e da
 * reflexão. Janelas corridas terminando hoje (America/Manaus, data de
 * negócio): Hoje = 1 dia, 7/15/30 dias e Mês = do dia 1º até hoje.
 * Início e fim inclusivos; lançamentos futuros não entram.
 */
export type SpendingPeriodKey = 'DAY' | 'WEEK' | 'DAYS_15' | 'DAYS_30' | 'MONTH';
export const SPENDING_PERIODS: Array<{ key: SpendingPeriodKey; label: string; days: number }> = [
  { key: 'DAY', label: 'Hoje', days: 1 },
  { key: 'WEEK', label: '7 dias', days: 7 },
  { key: 'DAYS_15', label: '15 dias', days: 15 },
  { key: 'DAYS_30', label: '30 dias', days: 30 },
  { key: 'MONTH', label: 'Mês', days: 0 },
];
export type SpendingPeriodScope =
  | { kind: 'all' }
  | { kind: 'account'; accountId: string }
  | { kind: 'card'; cardId: string };
export type SpendingEntry = {
  id: string; date: string; month: string; category: string; description: string;
  cents: number; kind: 'card' | 'account' | 'payable' | 'external';
  cardId: string | null; accountId: string | null;
  installmentCount: number; finance: boolean;
};
export type SpendingOperationLike = Pick<WalletAccountOperation,
  'id' | 'operation_type' | 'from_account_id' | 'to_account_id' | 'amount' | 'category' |
  'description' | 'operation_date' | 'voided_at' | 'voids_operation_id'>;
export type SpendingPeriodResult = {
  period: SpendingPeriodKey;
  from: string;
  to: string;
  total: number;
  count: number;
  /** Quebra por origem, em reais. */
  cardAmount: number;
  accountAmount: number;
  payableAmount: number;
  externalAmount: number;
};

export const shiftDateOnly = (date: string, deltaDays: number) => {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + deltaDays)).toISOString().slice(0, 10);
};

export function spendingPeriodWindow(period: SpendingPeriodKey, today: string) {
  if (period === 'MONTH') return { from: today.slice(0, 8) + '01', to: today };
  const days = SPENDING_PERIODS.find(item => item.key === period)?.days ?? 1;
  return { from: shiftDateOnly(today, -(days - 1)), to: today };
}

/** Entradas canônicas de gasto no escopo (sem recorte de janela). */
export function spendingEntries(input: {
  expenses: readonly PersonalWalletExpense[];
  operations: readonly SpendingOperationLike[];
  scope: SpendingPeriodScope | { kind: 'accounts' } | { kind: 'cards' };
}): SpendingEntry[] {
  return collectSpendingEntries(input.expenses, input.operations, input.scope) as SpendingEntry[];
}

export function computeSpendingPeriod(input: {
  expenses: readonly PersonalWalletExpense[];
  operations: readonly SpendingOperationLike[];
  scope: SpendingPeriodScope;
  period: SpendingPeriodKey;
  /** Hoje em America/Manaus (businessDateInManaus). */
  today: string;
}): SpendingPeriodResult {
  const { from, to } = spendingPeriodWindow(input.period, input.today);
  const byKind = { card: 0, account: 0, payable: 0, external: 0 };
  let count = 0;
  for (const entry of spendingEntries(input)) {
    if (entry.date < from || entry.date > to) continue;
    byKind[entry.kind] += entry.cents;
    count += 1;
  }
  return {
    period: input.period, from, to,
    total: (byKind.card + byKind.account + byKind.payable + byKind.external) / 100,
    count,
    cardAmount: byKind.card / 100,
    accountAmount: byKind.account / 100,
    payableAmount: byKind.payable / 100,
    externalAmount: byKind.external / 100,
  };
}
