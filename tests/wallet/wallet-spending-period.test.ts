import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSpendingPeriod, spendingPeriodWindow } from '../../features/wallet/domain/walletSpendingPeriod';

const today = '2026-12-20';
const expense = (over: Record<string, unknown>) => ({
  id: 'e', description: 'x', amount: 100, category: 'Outros', expense_date: today,
  due_date: null, status: 'PENDING', installment_count: 1, ...over,
}) as never;
const op = (over: Record<string, unknown>) => ({
  id: 'o', operation_type: 'EXPENSE', from_account_id: 'a1', to_account_id: null,
  amount: 50, category: 'Outros', operation_date: today, voided_at: null, voids_operation_id: null, ...over,
}) as never;

test('janelas corridas inclusivas terminando hoje', () => {
  assert.deepEqual(spendingPeriodWindow('DAY', today), { from: '2026-12-20', to: today });
  assert.deepEqual(spendingPeriodWindow('WEEK', today), { from: '2026-12-14', to: today });
  assert.deepEqual(spendingPeriodWindow('DAYS_15', today), { from: '2026-12-06', to: today });
  assert.deepEqual(spendingPeriodWindow('DAYS_30', today), { from: '2026-11-21', to: today });
  assert.deepEqual(spendingPeriodWindow('MONTH', today), { from: '2026-12-01', to: today });
});

test('gasto de tudo: cartão, conta, dívida paga e PIX externo; sem fatura nem transferência interna', () => {
  const result = computeSpendingPeriod({
    today, period: 'WEEK', scope: { kind: 'all' },
    expenses: [
      expense({ id: 'c1', card_id: 'card1', amount: 300, expense_date: '2026-12-14' }),
      expense({ id: 'c2', card_id: 'card1', amount: 999, expense_date: '2026-12-13' }), // fora da janela
      expense({ id: 'c3', card_id: 'card1', amount: 999, expense_date: '2026-12-21' }), // futuro
      expense({ id: 'c4', card_id: 'card1', amount: 999, status: 'CANCELED' }),
      expense({ id: 'c5', card_id: 'card1', amount: 999, entry_type: 'INVOICE_OVERRIDE' }),
      expense({ id: 'a9', account_id: 'a1', amount: 40, status: 'PAID' }),
      expense({ id: 'a8', account_id: 'a1', amount: 999, status: 'PENDING' }), // não efetivada
    ],
    operations: [
      op({ id: 'o1', amount: 50 }),
      op({ id: 'o2', operation_type: 'PAYMENT', category: 'Contas a pagar', amount: 70 }),
      op({ id: 'o3', operation_type: 'PAYMENT', category: 'Cartão de crédito', amount: 999 }), // fatura
      op({ id: 'o4', operation_type: 'TRANSFER', to_account_id: 'a2', amount: 999 }),
      op({ id: 'o5', operation_type: 'EXTERNAL_TRANSFER', amount: 20 }),
      op({ id: 'o6', operation_type: 'SAVINGS_DEPOSIT', amount: 999 }),
      op({ id: 'o7', amount: 999, voided_at: '2026-12-20T00:00:00Z' }),
      op({ id: 'o8', amount: 999 }),
      op({ id: 'o9', operation_type: 'INCOME', from_account_id: null, to_account_id: 'a1', amount: 999 }),
      op({ id: 'o10', operation_type: 'EXPENSE', amount: 1, voids_operation_id: 'o8' }), // estorno de o8
    ],
  });
  assert.equal(result.total, 480);
  assert.equal(result.cardAmount, 300);
  assert.equal(result.accountAmount, 90);
  assert.equal(result.payableAmount, 70);
  assert.equal(result.externalAmount, 20);
  assert.equal(result.count, 5);
});

test('escopo conta só saídas dela; escopo cartão só compras dele', () => {
  const base = {
    today, period: 'DAY' as const,
    expenses: [expense({ id: 'c1', card_id: 'card1', amount: 300 }), expense({ id: 'c2', card_id: 'card2', amount: 200 })],
    operations: [op({ id: 'o1', amount: 50 }), op({ id: 'o2', from_account_id: 'a2', amount: 60 })],
  };
  assert.equal(computeSpendingPeriod({ ...base, scope: { kind: 'account', accountId: 'a1' } }).total, 50);
  assert.equal(computeSpendingPeriod({ ...base, scope: { kind: 'card', cardId: 'card2' } }).total, 200);
  assert.equal(computeSpendingPeriod({ ...base, scope: { kind: 'all' } }).total, 610);
});
