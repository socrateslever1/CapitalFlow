import type { PersonalWalletExpense, WalletAccountOperation } from '../../../services/personalWallet.service';

/**
 * Gasto por período (somente leitura).
 *
 * Regra documentada (20/12/2026):
 * - Janelas corridas terminando hoje (America/Manaus, data de negócio):
 *   Hoje = 1 dia, Semana = últimos 7 dias, 15 dias, 30 dias. Início e fim
 *   inclusivos; lançamentos futuros não entram.
 * - Gasto = despesa efetivada na data do lançamento:
 *   * compra no cartão (personal_wallet_expenses com card_id, não cancelada,
 *     sem fatura consolidada/crédito/abertura) pelo valor total na data da
 *     compra — parcelada entra inteira quando é feita, não por vencimento;
 *   * despesa legada paga direto da conta (expense com account_id e PAID);
 *   * operação de conta EXPENSE, PAYMENT de "Contas a pagar" (dívida paga) e
 *     EXTERNAL_TRANSFER (PIX/TED para terceiro), não anuladas.
 * - Nunca é gasto novo: transferência entre contas próprias (TRANSFER),
 *   pagamento de fatura (PAYMENT fora de "Contas a pagar" — a compra já
 *   contou no cartão), cofrinho (SAVINGS_DEPOSIT/SAVINGS_WITHDRAW),
 *   empréstimo concedido, capital, receita e lançamento pendente/agendado.
 * - Escopo: tudo, uma conta (só saídas dela) ou um cartão (só compras dele).
 */
export type SpendingPeriodKey = 'DAY' | 'WEEK' | 'DAYS_15' | 'DAYS_30';
export const SPENDING_PERIODS: Array<{ key: SpendingPeriodKey; label: string; days: number }> = [
  { key: 'DAY', label: 'Hoje', days: 1 },
  { key: 'WEEK', label: '7 dias', days: 7 },
  { key: 'DAYS_15', label: '15 dias', days: 15 },
  { key: 'DAYS_30', label: '30 dias', days: 30 },
];
export type SpendingPeriodScope =
  | { kind: 'all' }
  | { kind: 'account'; accountId: string }
  | { kind: 'card'; cardId: string };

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

const cents = (value: unknown) => {
  const amount = Math.round(Number(value) * 100);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : 0;
};
const dateOnly = (value: unknown) => {
  const date = String(value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
};
export const shiftDateOnly = (date: string, deltaDays: number) => {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + deltaDays)).toISOString().slice(0, 10);
};

export function spendingPeriodWindow(period: SpendingPeriodKey, today: string) {
  const days = SPENDING_PERIODS.find(item => item.key === period)?.days ?? 1;
  return { from: shiftDateOnly(today, -(days - 1)), to: today };
}

export function computeSpendingPeriod(input: {
  expenses: readonly PersonalWalletExpense[];
  operations: readonly Pick<WalletAccountOperation,
    'id' | 'operation_type' | 'from_account_id' | 'to_account_id' | 'amount' | 'category' |
    'operation_date' | 'voided_at' | 'voids_operation_id'>[];
  scope: SpendingPeriodScope;
  period: SpendingPeriodKey;
  /** Hoje em America/Manaus (businessDateInManaus). */
  today: string;
}): SpendingPeriodResult {
  const { from, to } = spendingPeriodWindow(input.period, input.today);
  const inWindow = (date: string) => date >= from && date <= to;
  let card = 0; let account = 0; let payable = 0; let external = 0; let count = 0;

  for (const expense of input.expenses) {
    if (expense.entry_type === 'INVOICE_OVERRIDE' || expense.is_invoice_credit || expense.is_opening_summary) continue;
    if (['CANCELED', 'CANCELLED', 'DELETED'].includes(String(expense.status || '').toUpperCase())) continue;
    const date = dateOnly(expense.expense_date);
    const amount = cents(expense.amount);
    if (!date || !amount || !inWindow(date)) continue;
    if (expense.card_id) {
      if (input.scope.kind === 'account') continue;
      if (input.scope.kind === 'card' && expense.card_id !== input.scope.cardId) continue;
      card += amount; count += 1;
    } else if (expense.account_id && String(expense.status || '').toUpperCase() === 'PAID') {
      if (input.scope.kind === 'card') continue;
      if (input.scope.kind === 'account' && expense.account_id !== input.scope.accountId) continue;
      account += amount; count += 1;
    }
  }

  const voided = new Set(input.operations.map(op => op.voids_operation_id).filter(Boolean));
  const seen = new Set<string>();
  for (const op of input.operations) {
    if (seen.has(op.id) || op.voided_at || op.voids_operation_id || voided.has(op.id)) continue;
    seen.add(op.id);
    if (!op.from_account_id || input.scope.kind === 'card') continue;
    if (input.scope.kind === 'account' && op.from_account_id !== input.scope.accountId) continue;
    const date = dateOnly(op.operation_date);
    const amount = cents(op.amount);
    if (!date || !amount || !inWindow(date)) continue;
    if (op.operation_type === 'EXPENSE') { account += amount; count += 1; }
    else if (op.operation_type === 'PAYMENT' && op.category === 'Contas a pagar') { payable += amount; count += 1; }
    else if (op.operation_type === 'EXTERNAL_TRANSFER') { external += amount; count += 1; }
    // TRANSFER, PAYMENT de fatura, SAVINGS_*, LOAN_*, CAPITAL_*, INCOME,
    // RECEIPT: nunca gasto novo (ver regra no topo).
  }

  return {
    period: input.period, from, to,
    total: (card + account + payable + external) / 100,
    count,
    cardAmount: card / 100,
    accountAmount: account / 100,
    payableAmount: payable / 100,
    externalAmount: external / 100,
  };
}
