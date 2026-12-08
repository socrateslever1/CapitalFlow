import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWalletMonthProjection, describeWalletMonthHorizon, expandRecurringIncomeOccurrences,
  listWalletMonthItems, resolveWalletMonthHorizon, shiftWalletMonth, walletMonthEndDate,
  walletMonthLabel, walletMonthRelation, type WalletInvoiceCommitment,
} from '../../features/wallet/domain/walletMonthView';

// Dados fictícios (repositório público).
const today = '2026-11-28';
const account = (id: string, balance: number) => ({ id, nickname: 'Conta ' + id, bank_name: null, account_type: 'CHECKING', balance }) as any;
const income = (id: string, amount: number, accountId: string, created = '2026-01-10') =>
  ({ id, user_id: 'u', description: 'Receita ' + id, category: 'Salário', amount, receipt_day: 5, destination_account_id: accountId, active: true, created_at: created }) as any;
const payable = (id: string, amount: number, due: string, accountId: string | null, status = 'PENDING') =>
  ({ id, creditor_name: 'Credor', creditor_type: 'COMPANY', description: 'Conta ' + id, amount, total_amount: amount, outstanding_balance: status === 'PAID' ? 0 : amount, due_date: due, status, origin_account_id: accountId, interest_rate: 0, fine_percent: 0, created_at: '2026-01-01' }) as any;
const invoice = (id: string, amount: number, dueDate: string, accountId: string | null): WalletInvoiceCommitment =>
  ({ id: 'card:' + id, cardId: 'card', accountId, title: 'Fatura ' + id, institution: 'Banco', dueMonth: dueDate.slice(0, 7) + '-01', dueDate, amount });

test('navegação mensal: troca de ano, fim do mês e rótulos', () => {
  assert.equal(shiftWalletMonth('2026-12', 1), '2027-01');
  assert.equal(shiftWalletMonth('2026-01', -1), '2025-12');
  assert.equal(shiftWalletMonth('2026-11', -13), '2025-10');
  assert.equal(walletMonthEndDate('2028-02'), '2028-02-29');
  assert.equal(walletMonthEndDate('2026-02'), '2026-02-28');
  assert.equal(walletMonthLabel('2026-03'), 'Março de 2026');
  assert.equal(walletMonthRelation('2026-10', today), 'PAST');
  assert.equal(walletMonthRelation('2026-11', today), 'CURRENT');
  assert.equal(walletMonthRelation('2027-02', today), 'FUTURE');
  assert.throws(() => shiftWalletMonth('2026-13', 1));
});

test('horizonte: mês atual mantém 30 dias; futuro vai até o fim do mês; passado não tem previsão', () => {
  assert.equal(resolveWalletMonthHorizon('2026-11', today), '2026-12-28');
  assert.equal(resolveWalletMonthHorizon('2027-02', today), '2027-02-28');
  assert.equal(resolveWalletMonthHorizon('2026-09', today), null);
  assert.match(describeWalletMonthHorizon('2026-09', today), /Mês encerrado/);
  assert.match(describeWalletMonthHorizon('2027-02', today), /28\/02\/2027/);
});

test('receitas fixas: uma vez no mês atual e uma por mês até o mês futuro, sem repetir o já recebido', () => {
  const incomes = [income('a', 1000, 'x'), income('b', 200, 'x', '2027-01-03')];
  const receipts = [{ id: 'r', income_id: 'a', reference_month: '2026-11-01', operation_id: 'o' }] as any;
  const current = expandRecurringIncomeOccurrences({ recurringIncomes: incomes, recurringReceipts: receipts, month: '2026-11', today });
  assert.equal(current.incomes.length, 2);
  assert.deepEqual([...current.receivedIncomeIds], ['a']);
  const future = expandRecurringIncomeOccurrences({ recurringIncomes: incomes, recurringReceipts: receipts, month: '2027-01', today });
  // a: dez e jan (nov já recebida); b: só jan (cadastrada em janeiro).
  assert.deepEqual(future.incomes.map(item => item.id).sort(), ['a:2026-12', 'a:2027-01', 'b:2027-01']);
});

test('previsão por conta em mês futuro é acumulada e separa saldo atual de previsto', () => {
  const projection = buildWalletMonthProjection({
    month: '2027-01', today,
    accounts: [account('x', 500), account('y', 100)],
    invoices: [invoice('dez', 300, '2026-12-10', 'x'), invoice('jan', 250, '2027-01-10', 'x'), invoice('fev', 999, '2027-02-10', 'x')],
    payables: [payable('p1', 80, '2026-12-20', 'y'), payable('p2', 40, '2027-01-15', 'y'), payable('p3', 10, '2027-03-01', 'y')],
    recurringIncomes: [income('a', 1000, 'x')], recurringReceipts: [{ id: 'r', income_id: 'a', reference_month: '2026-11-01', operation_id: 'o' }] as any,
    pendingOperations: [],
  });
  assert.equal(projection.relation, 'FUTURE');
  assert.equal(projection.horizonDate, '2027-01-31');
  const x = projection.accountProjections.find(item => item.accountId === 'x')!;
  const y = projection.accountProjections.find(item => item.accountId === 'y')!;
  assert.equal(x.balance, 500);
  // 500 + 2 × 1000 (dez e jan) − 300 − 250; a fatura de fevereiro fica fora.
  assert.equal(x.projected, 1950);
  // 100 − 80 − 40; a conta de março fica fora.
  assert.equal(y.projected, -20);
  assert.equal(projection.balance!.accountBalance, 600, 'saldo atual não muda com o mês escolhido');
  assert.equal(projection.balance!.projectedBalance, 1930);
});

test('mês atual reproduz a previsão de 30 dias e mês passado não calcula previsão', () => {
  const base = {
    today, accounts: [account('x', 500)],
    invoices: [invoice('dez', 300, '2026-12-10', 'x'), invoice('jan', 250, '2027-01-10', 'x')],
    payables: [], recurringIncomes: [income('a', 1000, 'x')], recurringReceipts: [], pendingOperations: [],
  };
  const current = buildWalletMonthProjection({ ...base, month: '2026-11' });
  assert.equal(current.accountProjections[0].projected, 500 + 1000 - 300);
  const past = buildWalletMonthProjection({ ...base, month: '2026-10' });
  assert.equal(past.balance, null);
  assert.deepEqual(past.accountProjections, []);
});

test('itens do mês passado mostram pago, em aberto, vencido e receita recebida', () => {
  const items = listWalletMonthItems({
    month: '2026-10', today,
    cards: [{ id: 'card', nickname: 'Cartão Teste', closing_day: 3, due_day: 10, status: 'ACTIVE', account_id: 'x' }] as any,
    invoices: [invoice('out', 120, '2026-10-10', 'x')],
    invoicePayments: [{ id: 'pay', request_id: 'q', card_id: 'card', due_month: '2026-09-01', account_id: 'x', amount: 90, source: 'ACCOUNT', created_at: '2026-09-10' }] as any,
    payables: [payable('p1', 50, '2026-10-05', 'x', 'PAID'), payable('p2', 30, '2026-10-20', 'x'), payable('p3', 70, '2026-11-02', 'x')],
    recurringIncomes: [income('a', 1000, 'x'), income('b', 300, 'x', '2026-12-01')],
    recurringReceipts: [{ id: 'r', income_id: 'a', reference_month: '2026-10-01', operation_id: 'o' }] as any,
    pendingOperations: [{ id: 'q', account_id: 'x', direction: 'OUT', description: 'Saída prevista', category: 'Outros', amount: 40, posted_amount: 0, expected_date: '2026-10-25', status: 'PENDING', created_at: '2026-10-01' }] as any,
  });
  const byId = Object.fromEntries(items.map(item => [item.id, item]));
  assert.equal(byId['invoice:card:out'].status, 'OVERDUE');
  assert.equal(byId['payable:p1'].status, 'PAID');
  assert.equal(byId['payable:p1'].amount, 50);
  assert.equal(byId['payable:p2'].status, 'OVERDUE');
  assert.equal(byId['payable:p3'], undefined, 'conta de outro mês não entra');
  assert.equal(byId['income:a'].status, 'RECEIVED');
  assert.equal(byId['income:b'], undefined, 'receita cadastrada depois do mês não entra');
  assert.equal(byId['pending:q'].kind, 'PENDING_OUT');
  // Fatura de setembro paga vence em outubro? Não: vence em 10/09, então fica fora de outubro.
  assert.equal(items.some(item => item.id.startsWith('invoice-paid:')), false);
  assert.deepEqual(items.map(item => item.date), [...items.map(item => item.date)].sort());
});

test('fatura paga aparece no mês do vencimento com o valor pago', () => {
  const items = listWalletMonthItems({
    month: '2026-10', today,
    cards: [{ id: 'card', nickname: 'Cartão Teste', closing_day: 3, due_day: 10, status: 'ACTIVE', account_id: 'x' }] as any,
    invoices: [],
    invoicePayments: [
      { id: 'p1', request_id: 'a', card_id: 'card', due_month: '2026-10-01', account_id: 'x', amount: 60.1, source: 'ACCOUNT', created_at: '2026-10-08' },
      { id: 'p2', request_id: 'b', card_id: 'card', due_month: '2026-10-01', account_id: 'x', amount: 39.9, source: 'ACCOUNT', created_at: '2026-10-09' },
    ] as any,
    payables: [], recurringIncomes: [], recurringReceipts: [], pendingOperations: [],
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].status, 'PAID');
  assert.equal(items[0].amount, 100);
});

test('fatura paga em parte mostra a parte paga separada do saldo em aberto', () => {
  const items = listWalletMonthItems({
    month: '2026-12', today,
    cards: [{ id: 'card', nickname: 'Cartão Teste', closing_day: 3, due_day: 10, status: 'ACTIVE', account_id: 'x' }] as any,
    invoices: [invoice('dez', 70, '2026-12-10', 'x')],
    invoicePayments: [{ id: 'p', request_id: 'a', card_id: 'card', due_month: '2026-12-01', account_id: 'x', amount: 30, source: 'ACCOUNT', created_at: '2026-12-01' }] as any,
    payables: [], recurringIncomes: [], recurringReceipts: [], pendingOperations: [],
    exactDueDates: [{ card_id: 'card', due_month: '2026-12-01', due_date: '2026-12-11' }],
  });
  const open = items.find(item => item.status === 'OPEN')!;
  const paid = items.find(item => item.status === 'PAID')!;
  assert.equal(open.amount, 70);
  assert.equal(paid.amount, 30);
  assert.equal(paid.date, '2026-12-11', 'usa o vencimento informado');
  assert.match(paid.title, /parte paga/);
});
