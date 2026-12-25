import type {
  PersonalWalletExpense, PersonalWalletExpenseInstallment, WalletAccountOperation,
} from '../../../services/personalWallet.service';
import { normalizeCategoryKey } from './walletCategoryVisual';
import { natureFromCategory } from './walletSpendingCanonical.mjs';

/**
 * Participação de cada categoria no total gasto de uma fatura ou conta.
 * Somente leitura: não é orçamento, saldo nem previsão. Valores em centavos
 * para não acumular erro; percentuais somam 100 (maior resto).
 */
/** Uma compra/lançamento que compõe a fatia: a "trilha" do dinheiro. */
export type CategoryEntry = {
  id: string;
  description: string;
  /** AAAA-MM-DD */
  date: string;
  amount: number;
  /** Por onde saiu: nome do cartão/conta, ou "Cartão"/"Conta". */
  via: string;
  /** Ex.: "Parcela 2 de 10" ou "Parcelada em 10x". */
  detail?: string;
};

export type CategorySlice = {
  name: string;
  amount: number;
  /** Lançamentos da categoria, do mais recente ao mais antigo. */
  entries: CategoryEntry[];
  /** 0–100, inteiro; a soma das fatias é 100. */
  percentage: number;
  count: number;
};

export type CategoryBreakdown = {
  total: number;
  slices: CategorySlice[];
};

type Item = { category: string | null | undefined; cents: number; entry?: Omit<CategoryEntry, 'amount'> };

export const sortEntries = (entries: CategoryEntry[]): CategoryEntry[] =>
  [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount || a.id.localeCompare(b.id));

export function buildCategoryBreakdown(items: readonly Item[]): CategoryBreakdown {
  const groups = new Map<string, { name: string; cents: number; count: number; entries: CategoryEntry[] }>();
  let totalCents = 0;
  for (const item of items) {
    if (!Number.isSafeInteger(item.cents) || item.cents <= 0) continue;
    const name = String(item.category || '').trim() || 'Sem categoria';
    const key = normalizeCategoryKey(name);
    const group = groups.get(key);
    const entry = item.entry ? [{ ...item.entry, amount: item.cents / 100 }] : [];
    if (group) { group.cents += item.cents; group.count += 1; group.entries.push(...entry); }
    else groups.set(key, { name, cents: item.cents, count: 1, entries: entry });
    totalCents += item.cents;
  }
  const sorted = [...groups.values()].sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name, 'pt-BR'));
  // Maior resto: os inteiros somam exatamente 100.
  const raw = sorted.map(group => totalCents > 0 ? group.cents * 100 / totalCents : 0);
  const floors = raw.map(Math.floor);
  let missing = totalCents > 0 ? 100 - floors.reduce((sum, value) => sum + value, 0) : 0;
  raw.map((value, index) => ({ index, rest: value - floors[index] }))
    .sort((a, b) => b.rest - a.rest)
    .forEach(({ index }) => { if (missing > 0) { floors[index] += 1; missing -= 1; } });
  return {
    total: totalCents / 100,
    slices: sorted.map((group, index) => ({
      name: group.name, amount: group.cents / 100, percentage: floors[index], count: group.count,
      entries: sortEntries(group.entries),
    })),
  };
}

const cents = (value: unknown): number => Math.round(Number(value) * 100);

/**
 * Fatura do cartão: soma das parcelas do ciclo por categoria da compra.
 * Ficam fora: créditos/estornos e o saldo consolidado de abertura, que não
 * têm categoria de consumo.
 */
export function getCardInvoiceCategoryBreakdown(
  cardId: string,
  dueMonth: string | null | undefined,
  expenses: readonly PersonalWalletExpense[],
  installments: readonly PersonalWalletExpenseInstallment[],
): CategoryBreakdown {
  if (!dueMonth) return { total: 0, slices: [] };
  const month = dueMonth.slice(0, 7);
  const byId = new Map(expenses
    .filter(expense => expense.card_id === cardId && expense.status !== 'CANCELED'
      && expense.entry_type !== 'INVOICE_OVERRIDE' && !expense.is_invoice_credit)
    .map(expense => [expense.id, expense]));
  const items: Item[] = [];
  for (const installment of installments) {
    const expense = byId.get(installment.expense_id);
    if (!expense || installment.status === 'CANCELED') continue;
    if (String(expense.invoice_due_month || installment.due_month).slice(0, 7) !== month) continue;
    items.push({
      category: expense.category, cents: cents(installment.amount),
      entry: {
        id: installment.id, description: expense.description, date: String(expense.expense_date || '').slice(0, 10), via: 'Cartão',
        detail: Number(expense.installment_count || 1) > 1 ? `Parcela ${installment.installment_number} de ${expense.installment_count}` : undefined,
      },
    });
  }
  return buildCategoryBreakdown(items);
}

/**
 * Conta: despesas do mês que saíram desta conta. Transferências, pagamentos de
 * fatura, receitas e lançamentos anulados não entram.
 */
export function getAccountCategoryBreakdown(
  accountId: string,
  month: string,
  operations: readonly WalletAccountOperation[],
): CategoryBreakdown {
  const voided = new Set(operations.filter(op => op.voids_operation_id).map(op => op.voids_operation_id));
  return buildCategoryBreakdown(operations
    .filter(op => op.operation_type === 'EXPENSE' && op.from_account_id === accountId
      // Retornável/transferência não é consumo da conta (item 31), pela
      // mesma classificação canônica das demais telas.
      && !op.contract_id
      && natureFromCategory(op.category).nature === 'consumption'
      && !op.voided_at && !op.voids_operation_id && !voided.has(op.id)
      && String(op.operation_date || '').slice(0, 7) === month.slice(0, 7))
    .map(op => ({
      category: op.category, cents: cents(op.amount),
      entry: { id: op.id, description: op.description, date: String(op.operation_date || '').slice(0, 10), via: 'Conta' },
    })));
}

/** Dias corridos do período até hoje (mínimo 1), para o "R$ por dia". */
export function elapsedDaysInPeriod(start: string, end: string, today: string): number {
  const from = Date.parse(start.slice(0, 10) + 'T00:00:00Z');
  const until = Date.parse((today < end ? today : end).slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(from) || !Number.isFinite(until)) return 1;
  return Math.max(1, Math.floor((until - from) / 86_400_000) + 1);
}
