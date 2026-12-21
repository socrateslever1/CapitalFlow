import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSpendingReflection, previousSpendingWindow } from '../../features/wallet/domain/walletSpendingReflection';
import { computeSpendingPeriod } from '../../features/wallet/domain/walletSpendingPeriod';

const today = '2026-12-20';
const expense = (over: Record<string, unknown>) => ({
  id: 'e', description: 'x', amount: 100, category: 'Mercado', expense_date: today,
  due_date: null, status: 'PENDING', installment_count: 1, card_id: 'card1', ...over,
}) as never;
const op = (over: Record<string, unknown>) => ({
  id: 'o', operation_type: 'EXPENSE', from_account_id: 'a1', to_account_id: null,
  amount: 50, category: 'Transporte', description: 'y', operation_date: today,
  voided_at: null, voids_operation_id: null, ...over,
}) as never;
const reflect = (period: 'DAY' | 'WEEK' | 'DAYS_15' | 'DAYS_30' | 'MONTH', expenses: never[], operations: never[] = []) =>
  computeSpendingReflection({ expenses, operations, scope: { kind: 'all' }, period, today });

test('categoria subindo: veredito nomeia a maior alta em R$ e top 3 ordena por R$, não %', () => {
  const result = reflect('WEEK', [
    // Semana atual: 14–20/12. Anterior: 07–13/12.
    expense({ id: 'a1', category: 'Mercado', amount: 400, expense_date: '2026-12-15' }),
    expense({ id: 'a2', category: 'Mercado', amount: 100, expense_date: '2026-12-10' }),
    expense({ id: 'b1', category: 'Lazer', amount: 90, expense_date: '2026-12-16' }),
    expense({ id: 'b2', category: 'Lazer', amount: 10, expense_date: '2026-12-09' }), // +800%, mas só +R$ 80
    expense({ id: 'c1', category: 'Saúde', amount: 150, expense_date: '2026-12-17' }),
    expense({ id: 'c2', category: 'Saúde', amount: 50, expense_date: '2026-12-08' }),
    expense({ id: 'd1', category: 'Casa', amount: 60, expense_date: '2026-12-18' }),
    expense({ id: 'd2', category: 'Casa', amount: 50, expense_date: '2026-12-07' }),
  ])!;
  assert.equal(result.currentTotal, 700);
  assert.equal(result.previousTotal, 210);
  assert.deepEqual(result.risers.map(item => item.name), ['Mercado', 'Saúde', 'Lazer']);
  assert.match(result.verdict, /R\$ 490,00 a mais \(\+233%\)/);
  assert.match(result.verdict, /puxado por Mercado \(\+R\$ 300,00\)/);
  // O total da reflexão é o mesmo número do cartão do período.
  assert.equal(result.currentTotal, computeSpendingPeriod({
    expenses: [
      expense({ id: 'a1', amount: 400, expense_date: '2026-12-15' }),
      expense({ id: 'b1', amount: 90, expense_date: '2026-12-16' }),
      expense({ id: 'c1', amount: 150, expense_date: '2026-12-17' }),
      expense({ id: 'd1', amount: 60, expense_date: '2026-12-18' }),
    ] as never[], operations: [], scope: { kind: 'all' }, period: 'WEEK', today,
  }).total);
});

test('categoria caindo: veredito de queda com a maior queda nomeada', () => {
  const result = reflect('DAY', [
    expense({ id: 'a1', category: 'Mercado', amount: 80, expense_date: '2026-12-20' }),
    expense({ id: 'a2', category: 'Mercado', amount: 200, expense_date: '2026-12-19' }),
    expense({ id: 'b1', category: 'Transporte', amount: 20, expense_date: '2026-12-19' }),
  ], [op({ id: 'o1', amount: 10, operation_date: '2026-12-20' })])!;
  assert.equal(result.currentTotal, 90);
  assert.equal(result.previousTotal, 220);
  assert.match(result.verdict, /R\$ 130,00 a menos \(−59%\) que ontem/);
  assert.match(result.verdict, /maior queda foi Mercado \(−R\$ 120,00\)/);
  assert.deepEqual(result.fallers.map(item => item.name), ['Mercado', 'Transporte']);
});

test('sem base anterior: veredito honesto, sem percentual inventado', () => {
  const result = reflect('DAYS_30', [
    expense({ id: 'a1', amount: 300, expense_date: '2026-12-01' }),
    expense({ id: 'a2', category: 'Lazer', amount: 50, expense_date: '2026-11-25' }),
  ])!;
  assert.equal(result.previousTotal, 0);
  assert.equal(result.deltaPct, null);
  assert.match(result.verdict, /não há gastos registrados para comparar/);
  assert.deepEqual(result.risers.map(item => [item.name, item.deltaPct]), [['Mercado', null], ['Lazer', null]]);
});

test('sem gasto nos dois períodos e gasto estável', () => {
  assert.match(reflect('WEEK', [])!.verdict, /nada para comparar ainda/);
  const stable = reflect('WEEK', [
    expense({ id: 'a1', amount: 505, expense_date: '2026-12-15' }),
    expense({ id: 'a2', amount: 500, expense_date: '2026-12-10' }),
  ])!;
  assert.match(stable.verdict, /praticamente estável/);
});

test('mês compara com os mesmos dias do mês anterior, com clamp no fim do mês', () => {
  assert.deepEqual(previousSpendingWindow('MONTH', '2026-12-20'), { from: '2026-11-01', to: '2026-11-20' });
  assert.deepEqual(previousSpendingWindow('MONTH', '2026-03-31'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(previousSpendingWindow('MONTH', '2026-01-15'), { from: '2025-12-01', to: '2025-12-15' });
  const result = reflect('MONTH', [
    expense({ id: 'a1', amount: 200, expense_date: '2026-12-05' }),
    expense({ id: 'a2', amount: 100, expense_date: '2026-11-05' }),
    expense({ id: 'a3', amount: 999, expense_date: '2026-11-25' }), // fora dos mesmos dias
    expense({ id: 'a4', amount: 999, expense_date: '2026-12-25' }), // futuro não entra
  ])!;
  assert.equal(result.currentTotal, 200);
  assert.equal(result.previousTotal, 100);
  assert.match(result.verdict, /neste mês até hoje/);
  assert.match(result.verdict, /mesmos dias do mês passado/);
});

test('15 dias não tem reflexão, só total', () => {
  assert.equal(reflect('DAYS_15', [expense({ id: 'a1' })]), null);
});

test('reflexão usa a regra canônica: sem fatura, transferência interna ou crédito', () => {
  const result = reflect('WEEK', [
    expense({ id: 'a1', amount: 100, expense_date: '2026-12-15' }),
    expense({ id: 'a2', amount: 999, expense_date: '2026-12-15', is_invoice_credit: true }),
    expense({ id: 'a3', amount: 999, expense_date: '2026-12-10', entry_type: 'INVOICE_OVERRIDE' }),
  ], [
    op({ id: 'o1', operation_type: 'PAYMENT', category: 'Cartão de crédito', amount: 999, operation_date: '2026-12-15' }),
    op({ id: 'o2', operation_type: 'TRANSFER', to_account_id: 'a2', amount: 999, operation_date: '2026-12-15' }),
    op({ id: 'o3', operation_type: 'PAYMENT', category: 'Contas a pagar', amount: 70, operation_date: '2026-12-15' }),
    op({ id: 'o4', operation_type: 'EXTERNAL_TRANSFER', amount: 30, operation_date: '2026-12-10' }),
  ])!;
  assert.equal(result.currentTotal, 170);
  assert.equal(result.previousTotal, 30);
});
