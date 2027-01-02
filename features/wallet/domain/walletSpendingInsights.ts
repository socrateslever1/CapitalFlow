import type { CategoryEntry } from './walletCategoryBreakdown';
import { sortEntries } from './walletCategoryBreakdown';
import type { PersonalWalletExpense, WalletAccountOperation } from '../../../services/personalWallet.service';
import { previousSpendingWindow } from './walletSpendingReflection';
import { natureEntries, spendingEntries } from './walletSpendingPeriod';
import { classifySpendBucket } from './walletSpendingCanonical.mjs';

/** Despesa paga direto da conta (débito, PIX, boleto), sem passar pelo cartão. */
export type SpendingAccountOperation = Pick<WalletAccountOperation,
  'id' | 'operation_type' | 'from_account_id' | 'amount' | 'category' | 'description' | 'operation_date' | 'voided_at' | 'voids_operation_id'> & { contract_id?: string | null };

export type SpendingCategory = { name: string; amount: number; percentage: number; count: number; entries: CategoryEntry[] };
/** Nomes para mostrar por onde o dinheiro saiu (opcional). */
export type SpendingSourceNames = { cards?: Record<string, string>; accounts?: Record<string, string> };
export type SpendingMethodSummary = {
  cardAmount: number;
  cardPercentage: number;
  accountAmount: number;
  accountPercentage: number;
  singleAmount: number;
  installmentAmount: number;
  installmentCount: number;
};
export type SpendingBucketSummary = {
  dailyAmount: number;
  dailyPercentage: number;
  commitmentAmount: number;
  commitmentPercentage: number;
  transferAmount: number;
};
export type SpendingOverview = {
  total: number;
  count: number;
  previousTotal: number;
  /** Empréstimo/capital que saiu no mês e volta com juros (fora do gasto). */
  returnableAmount: number;
  returnableCount: number;
  /** Consumo ambíguo p/ conferência (categoria genérica de empréstimo). */
  ambiguousAmount: number;
  unclassifiedAmount: number;
  categories: SpendingCategory[];
  byMethod?: SpendingMethodSummary;
  byBucket?: SpendingBucketSummary;
};

const emptyOverview = (): SpendingOverview => ({
  total: 0, previousTotal: 0, count: 0, categories: [],
  returnableAmount: 0, returnableCount: 0, ambiguousAmount: 0, unclassifiedAmount: 0,
  byMethod: {
    cardAmount: 0, cardPercentage: 0, accountAmount: 0, accountPercentage: 0,
    singleAmount: 0, installmentAmount: 0, installmentCount: 0,
  },
  byBucket: {
    dailyAmount: 0, dailyPercentage: 0, commitmentAmount: 0, commitmentPercentage: 0, transferAmount: 0,
  },
});

/**
 * Gastos do mês por categoria, na definição canônica única
 * (walletSpendingCanonical.mjs): compra no cartão pelo valor total na data
 * da compra, despesa paga da conta, dívida paga e PIX/TED — sem crédito de
 * fatura, pendente, transferência interna nem pagamento de fatura.
 * Com `today` no mês corrente, o total vai até hoje e `previousTotal` cobre
 * os mesmos dias do mês anterior (comparação justa, igual à reflexão);
 * sem `today`, meses-calendário completos.
 */
export function getWalletSpendingOverview(
  expenses: PersonalWalletExpense[],
  month: string,
  maxCategories = 4,
  accountOperations: readonly SpendingAccountOperation[] = [],
  names: SpendingSourceNames = {},
  today?: string,
  cardFundedLoanIds: readonly string[] = [],
): SpendingOverview {
  const [year, monthIndex] = month.split('-').map(Number);
  if (!year || !monthIndex || monthIndex < 1 || monthIndex > 12) return emptyOverview();
  const previousMonth = new Date(Date.UTC(year, monthIndex - 2, 1)).toISOString().slice(0, 7);
  const monthToDate = Boolean(today && today.slice(0, 7) === month);
  const currentWindow = monthToDate
    ? { from: `${month}-01`, to: today! }
    : { from: `${month}-01`, to: `${month}-31` };
  const previousWindow = monthToDate
    ? previousSpendingWindow('MONTH', today!)
    : { from: `${previousMonth}-01`, to: `${previousMonth}-31` };
  const current = new Map<string, { name: string; amountCents: number; count: number; entries: CategoryEntry[] }>();
  let totalCents = 0;
  let previousCents = 0;
  let cardCents = 0;
  let accountCents = 0;
  let singleCents = 0;
  let installmentCents = 0;
  let installmentCount = 0;
  let count = 0;
  const entries = spendingEntries({
    expenses,
    operations: accountOperations.map(op => ({ ...op, to_account_id: null })),
    scope: { kind: 'all' },
  });
  let returnableCents = 0; let returnableCount = 0; let ambiguousCents = 0; let unclassifiedCents = 0;
  let dailyCents = 0; let commitmentCents = 0; let transferCents = 0;
  for (const entry of natureEntries({
    expenses,
    operations: accountOperations.map(op => ({ ...op, to_account_id: null })),
    scope: { kind: 'all' },
    cardFundedLoanIds,
  })) {
    if (entry.date < currentWindow.from || entry.date > currentWindow.to) continue;
    if (entry.direction === 'out' && entry.nature === 'returnable') {
      returnableCents += entry.cents; returnableCount += 1;
    } else if (entry.direction === 'out' && entry.nature === 'transfer') {
      transferCents += entry.cents;
    }
    if (entry.direction === 'out' && entry.unclassified) unclassifiedCents += entry.cents;
    else if (entry.direction === 'out' && entry.nature === 'consumption' && entry.ambiguous) {
      ambiguousCents += entry.cents;
    }
  }
  for (const entry of entries) {
    if (entry.date >= previousWindow.from && entry.date <= previousWindow.to) {
      previousCents += entry.cents;
      continue;
    }
    if (entry.date < currentWindow.from || entry.date > currentWindow.to) continue;
    const key = entry.category.toLocaleLowerCase('pt-BR');
    const via = entry.kind === 'card'
      ? (entry.cardId && names.cards?.[entry.cardId]) || 'Cartão'
      : entry.kind === 'payable' ? 'Dívida paga'
      : entry.kind === 'external' ? 'PIX/TED'
      : (entry.accountId && names.accounts?.[entry.accountId]) || 'Conta';
    const categoryEntry: CategoryEntry = {
      id: entry.id, description: entry.description, date: entry.date,
      amount: entry.cents / 100, via,
      detail: entry.installmentCount > 1
        ? `Parcelada em ${entry.installmentCount}x · valor original` : undefined,
    };
    const stored = current.get(key);
    if (stored) {
      stored.amountCents += entry.cents;
      stored.count += 1;
      stored.entries.push(categoryEntry);
    } else {
      current.set(key, { name: entry.category, amountCents: entry.cents, count: 1, entries: [categoryEntry] });
    }
    totalCents += entry.cents;
    if (classifySpendBucket(entry.category, entry.kind) === 'commitment') commitmentCents += entry.cents;
    else dailyCents += entry.cents;
    if (entry.kind === 'card') cardCents += entry.cents; else accountCents += entry.cents;
    if (entry.installmentCount > 1) {
      installmentCents += entry.cents;
      installmentCount += 1;
    } else singleCents += entry.cents;
    count += 1;
  }
  const all = [...current.values()].sort((a, b) =>
    b.amountCents - a.amountCents || a.name.localeCompare(b.name, 'pt-BR'));
  const take = Math.max(1, Math.floor(maxCategories));
  const leading = all.slice(0, take);
  const hidden = all.slice(take);
  if (hidden.length) {
    leading.push({
      name: 'Demais categorias',
      amountCents: hidden.reduce((n, item) => n + item.amountCents, 0),
      count: hidden.reduce((n, item) => n + item.count, 0),
      entries: hidden.flatMap(item => item.entries),
    });
  }
  return {
    total: totalCents / 100,
    count,
    previousTotal: previousCents / 100,
    returnableAmount: returnableCents / 100,
    returnableCount,
    ambiguousAmount: ambiguousCents / 100,
    unclassifiedAmount: unclassifiedCents / 100,
    categories: leading.map(item => ({
      name: item.name,
      amount: item.amountCents / 100,
      count: item.count,
      entries: sortEntries(item.entries),
      percentage: totalCents ? Math.round(item.amountCents / totalCents * 100) : 0,
    })),
    byMethod: {
      cardAmount: cardCents / 100,
      cardPercentage: totalCents ? Math.round((cardCents / totalCents) * 100) : 0,
      accountAmount: accountCents / 100,
      accountPercentage: totalCents ? Math.round((accountCents / totalCents) * 100) : 0,
      singleAmount: singleCents / 100,
      installmentAmount: installmentCents / 100,
      installmentCount,
    },
    byBucket: {
      dailyAmount: dailyCents / 100,
      dailyPercentage: totalCents ? Math.round((dailyCents / totalCents) * 100) : 0,
      commitmentAmount: commitmentCents / 100,
      commitmentPercentage: totalCents ? Math.round((commitmentCents / totalCents) * 100) : 0,
      transferAmount: transferCents / 100,
    },
  };
}
