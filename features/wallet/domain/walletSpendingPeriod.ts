import type { PersonalWalletExpense, WalletAccountOperation } from '../../../services/personalWallet.service';
import { collectNatureEntries, collectSpendingEntries } from './walletSpendingCanonical.mjs';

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
export type OutflowNature = 'consumption' | 'returnable' | 'transfer';
export type SpendingEntry = {
  id: string; date: string; month: string; category: string; description: string;
  cents: number; kind: 'card' | 'account' | 'payable' | 'external' | 'loan' | 'transfer' | 'return';
  cardId: string | null; accountId: string | null;
  installmentCount: number; finance: boolean;
  nature: OutflowNature; direction: 'out' | 'in'; ambiguous: boolean;
  unclassified?: boolean;
  contractId: string | null;
};
export type SpendingOperationLike = Pick<WalletAccountOperation,
  'id' | 'operation_type' | 'from_account_id' | 'to_account_id' | 'amount' | 'category' |
  'description' | 'operation_date' | 'voided_at' | 'voids_operation_id'> & {
  contract_id?: string | null;
};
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
  /** Empréstimo/capital que saiu no período e volta com juros (fora do gasto). */
  returnableAmount: number;
  returnableCount: number;
  /** Retorno de cliente no período (principal+juros, fora da receita pessoal). */
  returnedAmount: number;
  /** Transferência entre contas/pagamento de fatura no período (fora do gasto). */
  transferAmount: number;
  /** Consumo ambíguo (categoria genérica de empréstimo) p/ conferência. */
  ambiguousAmount: number;
  ambiguousCount: number;
  /** PAYMENT sem categoria: subconjunto sinalizado DENTRO do consumo/teto. */
  unclassifiedAmount: number;
  unclassifiedCount: number;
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

/** Todas as saídas/retornos classificados por natureza (sem recorte). */
export function natureEntries(input: {
  expenses: readonly PersonalWalletExpense[];
  operations: readonly SpendingOperationLike[];
  scope: SpendingPeriodScope | { kind: 'accounts' } | { kind: 'cards' };
  cardFundedLoanIds?: readonly string[];
}): SpendingEntry[] {
  return collectNatureEntries(input.expenses, input.operations,
    { ...input.scope, cardFundedLoanIds: input.cardFundedLoanIds }) as SpendingEntry[];
}

/** Entradas canônicas de gasto (só consumo) no escopo, sem recorte de janela. */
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
  cardFundedLoanIds?: readonly string[];
}): SpendingPeriodResult {
  const { from, to } = spendingPeriodWindow(input.period, input.today);
  const byKind = { card: 0, account: 0, payable: 0, external: 0 };
  let count = 0;
  let returnableCents = 0; let returnableCount = 0; let returnedCents = 0;
  let transferCents = 0; let ambiguousCents = 0; let ambiguousCount = 0;
  let unclassifiedCents = 0; let unclassifiedCount = 0;
  for (const entry of natureEntries(input)) {
    if (entry.date < from || entry.date > to) continue;
    if (entry.direction === 'in') { returnedCents += entry.cents; continue; }
    if (entry.nature === 'returnable') { returnableCents += entry.cents; returnableCount += 1; continue; }
    if (entry.nature === 'transfer') { transferCents += entry.cents; continue; }
    // unclassified conta no total/teto (sinalizado à parte, sem somar no
    // ambíguo genérico p/ não duplicar o aviso).
    if (entry.unclassified) { unclassifiedCents += entry.cents; unclassifiedCount += 1; }
    else if (entry.ambiguous) { ambiguousCents += entry.cents; ambiguousCount += 1; }
    if (entry.kind in byKind) byKind[entry.kind as keyof typeof byKind] += entry.cents;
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
    returnableAmount: returnableCents / 100,
    returnableCount,
    returnedAmount: returnedCents / 100,
    transferAmount: transferCents / 100,
    ambiguousAmount: ambiguousCents / 100,
    ambiguousCount,
    unclassifiedAmount: unclassifiedCents / 100,
    unclassifiedCount,
  };
}

export type ReturnablePosition = {
  /** Total que saiu como empréstimo/capital (a receber na origem). */
  outAmount: number;
  outCount: number;
  /** Total que já voltou de clientes (principal+juros, sem separar o que a
   *  operação da carteira não separa — não inventamos a divisão). */
  returnedAmount: number;
  returnedCount: number;
  /** out − returned; negativo = juros líquidos já recebidos acima do saiu. */
  netAmount: number;
};

/**
 * Posição retornável da carteira (somente leitura) sobre TODAS as operações
 * fornecidas — quem chama passa o histórico completo de empréstimo/retorno
 * (loadOverview.returnableOperations) + despesas (cartão financiado).
 */
export function computeReturnablePosition(input: {
  expenses: readonly PersonalWalletExpense[];
  operations: readonly SpendingOperationLike[];
  cardFundedLoanIds?: readonly string[];
}): ReturnablePosition {
  let outCents = 0; let outCount = 0; let returnedCents = 0; let returnedCount = 0;
  for (const entry of natureEntries({ ...input, scope: { kind: 'all' } })) {
    if (entry.nature !== 'returnable') continue;
    if (entry.direction === 'in') { returnedCents += entry.cents; returnedCount += 1; }
    else { outCents += entry.cents; outCount += 1; }
  }
  return {
    outAmount: outCents / 100, outCount,
    returnedAmount: returnedCents / 100, returnedCount,
    netAmount: (outCents - returnedCents) / 100,
  };
}
