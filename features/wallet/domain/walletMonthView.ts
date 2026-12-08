import type {
  PersonalWalletAccount, PersonalWalletCard, PersonalWalletExpense, PersonalWalletExpenseInstallment,
  PersonalWalletInvoicePayment, PersonalWalletPayable, WalletPendingOperation, WalletRecurringIncome,
  WalletRecurringReceipt,
} from '../../../services/personalWallet.service';
import { getEffectiveInvoiceCycles, getInvoiceCycleDates } from '../../../components/wallet/invoiceStatementDomain';
import {
  calculateAccountProjections, calculateWalletBalance,
  type AccountProjection, type WalletBalanceSummary,
} from '../../../components/wallet/walletBalanceDomain';

/**
 * Leitura da Carteira por mês (somente leitura; nada aqui grava dados).
 *
 * - Mês atual: compromissos dos próximos 30 dias, incluindo vencidos (comportamento já existente).
 * - Mês futuro: previsão acumulada de hoje até o último dia do mês escolhido.
 * - Mês passado: sem previsão; só o que venceu naquele mês, com a situação.
 */
export type WalletMonthRelation = 'PAST' | 'CURRENT' | 'FUTURE';

const isMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const pad = (value: number) => String(value).padStart(2, '0');

export const shiftWalletMonth = (month: string, delta: number): string => {
  if (!isMonth(month)) throw new Error('Mês inválido.');
  const [year, monthNumber] = month.split('-').map(Number);
  const total = year * 12 + (monthNumber - 1) + delta;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
};

export const walletMonthEndDate = (month: string): string => {
  const [year, monthNumber] = month.split('-').map(Number);
  return `${month}-${pad(new Date(Date.UTC(year, monthNumber, 0)).getUTCDate())}`;
};

export const walletMonthRelation = (month: string, today: string): WalletMonthRelation => {
  const current = today.slice(0, 7);
  return month < current ? 'PAST' : month === current ? 'CURRENT' : 'FUTURE';
};

const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto',
  'setembro', 'outubro', 'novembro', 'dezembro'];

/** "Dezembro de 2026" (sem depender do idioma do aparelho). */
export const walletMonthLabel = (month: string): string => {
  const [year, monthNumber] = month.split('-').map(Number);
  const name = MONTH_NAMES[monthNumber - 1] || '';
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${year}`;
};

/** Data limite dos compromissos do mês escolhido; `null` em mês passado (sem previsão). */
export const resolveWalletMonthHorizon = (month: string, today: string): string | null => {
  const relation = walletMonthRelation(month, today);
  if (relation === 'PAST') return null;
  if (relation === 'FUTURE') return walletMonthEndDate(month);
  const horizon = new Date(today + 'T12:00:00Z');
  horizon.setUTCDate(horizon.getUTCDate() + 30);
  return horizon.toISOString().slice(0, 10);
};

/** Texto da legenda: de onde vem a previsão e até quando ela vai. */
export const describeWalletMonthHorizon = (month: string, today: string): string => {
  const relation = walletMonthRelation(month, today);
  if (relation === 'PAST') return 'Mês encerrado: a previsão vale só para o mês atual e os próximos.';
  if (relation === 'CURRENT') return 'Próximos 30 dias, incluindo o que já venceu e não foi pago.';
  const end = walletMonthEndDate(month).split('-').reverse().join('/');
  return `Saldo de hoje mais tudo o que entra e sai até ${end}, incluindo o que já venceu.`;
};

/**
 * Receitas fixas que entram na previsão. No mês atual, cada receita entra uma vez
 * (se ainda não foi recebida). Em mês futuro, entra uma vez por mês, do atual até o
 * escolhido, a partir do mês de cadastro e sem repetir mês já recebido.
 */
export const expandRecurringIncomeOccurrences = (input: {
  recurringIncomes: WalletRecurringIncome[];
  recurringReceipts: WalletRecurringReceipt[];
  month: string;
  today: string;
}): { incomes: WalletRecurringIncome[]; receivedIncomeIds: Set<string> } => {
  const current = input.today.slice(0, 7);
  const received = new Set(input.recurringReceipts.map(receipt =>
    receipt.income_id + ':' + String(receipt.reference_month).slice(0, 7)));
  if (walletMonthRelation(input.month, input.today) !== 'FUTURE') {
    return {
      incomes: input.recurringIncomes,
      receivedIncomeIds: new Set(input.recurringIncomes
        .filter(income => received.has(income.id + ':' + current)).map(income => income.id)),
    };
  }
  const incomes: WalletRecurringIncome[] = [];
  for (let month = current; month <= input.month; month = shiftWalletMonth(month, 1)) {
    for (const income of input.recurringIncomes) {
      if (!income.active) continue;
      if (income.created_at && String(income.created_at).slice(0, 7) > month) continue;
      if (received.has(income.id + ':' + month)) continue;
      incomes.push({ ...income, id: income.id + ':' + month });
    }
  }
  return { incomes, receivedIncomeIds: new Set() };
};

export type WalletInvoiceCommitment = {
  id: string;
  cardId: string;
  accountId: string | null;
  title: string;
  institution: string;
  dueMonth: string;
  dueDate: string;
  amount: number;
};

/** Faturas com saldo a pagar, com a data de vencimento real (dia útil e data informada). */
export const buildWalletInvoiceCommitments = (input: {
  cards: PersonalWalletCard[];
  expenses: PersonalWalletExpense[];
  installments: PersonalWalletExpenseInstallment[];
  exactDueDates: Array<{ card_id: string; due_month: string; due_date: string | null }>;
}): WalletInvoiceCommitment[] => {
  const exact = new Map(input.exactDueDates
    .filter(item => item.due_date)
    .map(item => [item.card_id + ':' + item.due_month.slice(0, 7), item.due_date as string] as const));
  return input.cards.filter(card => card.status !== 'CANCELED').flatMap(card =>
    getEffectiveInvoiceCycles(card.id, input.expenses, input.installments)
      .filter(cycle => cycle.amount > 0)
      .flatMap(cycle => {
        const explicitDate = exact.get(card.id + ':' + cycle.dueMonth.slice(0, 7));
        if (!card.due_day && !explicitDate) return [];
        const { closingDate, dueDate } = getInvoiceCycleDates(cycle.dueMonth, card.closing_day, card.due_day, explicitDate, card);
        return [{
          id: card.id + ':' + cycle.dueMonth,
          cardId: card.id,
          accountId: card.account_id || null,
          title: 'Fatura ' + card.nickname + ' · competência ' + closingDate.slice(5, 7) + '/' + closingDate.slice(0, 4),
          institution: card.issuer || card.nickname,
          dueMonth: cycle.dueMonth,
          dueDate,
          amount: cycle.amount,
        }];
      }));
};

export type WalletMonthProjection = {
  month: string;
  relation: WalletMonthRelation;
  horizonDate: string | null;
  /** Faturas que entram na previsão (vencidas e até a data limite). */
  invoicesInHorizon: WalletInvoiceCommitment[];
  balance: WalletBalanceSummary | null;
  accountProjections: AccountProjection[];
};

/** Previsão do mês escolhido, reaproveitando os cálculos de saldo já existentes. */
export const buildWalletMonthProjection = (input: {
  month: string;
  today: string;
  accounts: PersonalWalletAccount[];
  invoices: WalletInvoiceCommitment[];
  payables: PersonalWalletPayable[];
  recurringIncomes: WalletRecurringIncome[];
  recurringReceipts: WalletRecurringReceipt[];
  pendingOperations: WalletPendingOperation[];
}): WalletMonthProjection => {
  const relation = walletMonthRelation(input.month, input.today);
  const horizonDate = resolveWalletMonthHorizon(input.month, input.today);
  if (!horizonDate) {
    return { month: input.month, relation, horizonDate: null, invoicesInHorizon: [], balance: null, accountProjections: [] };
  }
  const invoicesInHorizon = input.invoices.filter(invoice => invoice.dueDate <= horizonDate);
  const { incomes, receivedIncomeIds } = expandRecurringIncomeOccurrences({
    recurringIncomes: input.recurringIncomes, recurringReceipts: input.recurringReceipts,
    month: input.month, today: input.today,
  });
  const month = relation === 'CURRENT' ? input.today.slice(0, 7) : input.month;
  const balance = calculateWalletBalance({
    accounts: input.accounts, recurringIncomes: incomes, receivedIncomeIds,
    openCardInvoices: invoicesInHorizon.reduce((sum, invoice) => sum + invoice.amount, 0),
    payables: input.payables, month, pendingOperations: input.pendingOperations, horizonDate,
  });
  const accountProjections = calculateAccountProjections({
    accounts: input.accounts, recurringIncomes: incomes, receivedIncomeIds,
    payables: input.payables,
    invoices: invoicesInHorizon.map(invoice => ({ accountId: invoice.accountId, amount: invoice.amount })),
    pendingOperations: input.pendingOperations, month, horizonDate,
  });
  return { month: input.month, relation, horizonDate, invoicesInHorizon, balance, accountProjections };
};

export type WalletMonthItemKind = 'INVOICE' | 'PAYABLE' | 'INCOME' | 'PENDING_IN' | 'PENDING_OUT';
export type WalletMonthItemStatus = 'PAID' | 'OPEN' | 'OVERDUE' | 'RECEIVED' | 'NOT_RECEIVED';
export type WalletMonthItem = {
  id: string;
  kind: WalletMonthItemKind;
  title: string;
  date: string;
  amount: number;
  status: WalletMonthItemStatus;
  accountId: string | null;
};

/**
 * O que vence (ou entra) dentro do mês escolhido, com a situação de hoje.
 * Serve para mês passado (o que aconteceu) e para listar o mês na aba Pagar.
 * Faturas pagas aparecem pelo valor pago naquele vencimento.
 */
export const listWalletMonthItems = (input: {
  month: string;
  today: string;
  cards: PersonalWalletCard[];
  invoices: WalletInvoiceCommitment[];
  invoicePayments: PersonalWalletInvoicePayment[];
  payables: PersonalWalletPayable[];
  recurringIncomes: WalletRecurringIncome[];
  recurringReceipts: WalletRecurringReceipt[];
  pendingOperations: WalletPendingOperation[];
  /** Vencimentos informados por fatura (dia útil/data do banco), quando houver. */
  exactDueDates?: Array<{ card_id: string; due_month: string; due_date: string | null }>;
}): WalletMonthItem[] => {
  const inMonth = (date: string | null | undefined) => Boolean(date) && String(date).slice(0, 7) === input.month;
  const openOrOverdue = (date: string): WalletMonthItemStatus => (date < input.today ? 'OVERDUE' : 'OPEN');
  const items: WalletMonthItem[] = [];
  const openInvoiceKeys = new Set<string>();
  for (const invoice of input.invoices.filter(item => inMonth(item.dueDate))) {
    openInvoiceKeys.add(invoice.cardId + ':' + invoice.dueMonth.slice(0, 7));
    items.push({ id: 'invoice:' + invoice.id, kind: 'INVOICE', title: invoice.title, date: invoice.dueDate,
      amount: invoice.amount, status: openOrOverdue(invoice.dueDate), accountId: invoice.accountId });
  }
  const paidByInvoice = new Map<string, number>();
  for (const payment of input.invoicePayments) {
    const key = payment.card_id + ':' + payment.due_month.slice(0, 7);
    paidByInvoice.set(key, (paidByInvoice.get(key) || 0) + Number(payment.amount || 0));
  }
  const exact = new Map((input.exactDueDates || []).filter(item => item.due_date)
    .map(item => [item.card_id + ':' + item.due_month.slice(0, 7), item.due_date as string] as const));
  for (const [key, paid] of paidByInvoice) {
    const [cardId, dueMonth] = key.split(':');
    const card = input.cards.find(item => item.id === cardId);
    if (!card || paid <= 0) continue;
    const dueDate = getInvoiceCycleDates(dueMonth + '-01', card.closing_day, card.due_day, exact.get(key), card).dueDate;
    if (!inMonth(dueDate)) continue;
    // Fatura paga em parte: a parte paga aparece separada do saldo que ainda está em aberto.
    const partial = openInvoiceKeys.has(key);
    items.push({ id: 'invoice-paid:' + key, kind: 'INVOICE', title: 'Fatura ' + card.nickname + (partial ? ' (parte paga)' : ''), date: dueDate,
      amount: Math.round(paid * 100) / 100, status: 'PAID', accountId: card.account_id || null });
  }
  for (const payable of input.payables) {
    if (payable.status === 'CANCELED' || !inMonth(payable.due_date)) continue;
    const paid = payable.status === 'PAID';
    items.push({ id: 'payable:' + payable.id, kind: 'PAYABLE', title: payable.description || payable.creditor_name,
      date: String(payable.due_date).slice(0, 10),
      amount: Number(paid ? payable.total_amount : payable.outstanding_balance) || 0,
      status: paid ? 'PAID' : openOrOverdue(String(payable.due_date).slice(0, 10)),
      accountId: payable.origin_account_id || null });
  }
  const received = new Set(input.recurringReceipts
    .filter(receipt => String(receipt.reference_month).slice(0, 7) === input.month)
    .map(receipt => receipt.income_id));
  for (const income of input.recurringIncomes) {
    const wasReceived = received.has(income.id);
    if (!wasReceived && (!income.active || (income.created_at && String(income.created_at).slice(0, 7) > input.month))) continue;
    const lastDay = Number(walletMonthEndDate(input.month).slice(8, 10));
    const day = Math.min(Math.max(1, Number(income.receipt_day) || 1), lastDay);
    items.push({ id: 'income:' + income.id, kind: 'INCOME', title: income.description, date: `${input.month}-${pad(day)}`,
      amount: Number(income.amount) || 0, status: wasReceived ? 'RECEIVED' : 'NOT_RECEIVED',
      accountId: income.destination_account_id || null });
  }
  for (const row of input.pendingOperations) {
    if (row.status === 'CANCELED' || !inMonth(row.expected_date)) continue;
    const remaining = Math.max(0, Number(row.amount) - Number(row.posted_amount || 0));
    const posted = row.status === 'POSTED';
    items.push({ id: 'pending:' + row.id, kind: row.direction === 'IN' ? 'PENDING_IN' : 'PENDING_OUT',
      title: row.description, date: String(row.expected_date).slice(0, 10),
      amount: posted ? Number(row.amount) || 0 : remaining,
      status: row.direction === 'IN'
        ? (posted ? 'RECEIVED' : 'NOT_RECEIVED')
        : (posted ? 'PAID' : openOrOverdue(String(row.expected_date).slice(0, 10))),
      accountId: row.account_id });
  }
  return items.sort((first, second) => first.date.localeCompare(second.date) || first.title.localeCompare(second.title, 'pt-BR'));
};

export const walletMonthItemStatusLabel: Record<WalletMonthItemStatus, string> = {
  PAID: 'Pago', OPEN: 'Em aberto', OVERDUE: 'Vencido', RECEIVED: 'Recebido', NOT_RECEIVED: 'Não recebido',
};
