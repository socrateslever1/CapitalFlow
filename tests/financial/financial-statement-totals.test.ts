import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeFinancialMovements } from '../../domain/finance/financialStatementTotals';
import type { FinancialMovement } from '../../domain/finance/monthlyBalance';

const profileId = '00000000-0000-4000-8000-000000000001';
const movement = (overrides: Partial<FinancialMovement>): FinancialMovement => ({
  id: 'movement',
  profile_id: profileId,
  loan_id: 'loan-1',
  source_id: 'source-1',
  date: '2026-12-12',
  type: 'AGREEMENT_PAYMENT',
  category: 'PAGAMENTO',
  amount: 350,
  principal_delta: 350,
  interest_delta: 0,
  late_fee_delta: 0,
  ...overrides,
});

test('Extrato e Painel reconciliam recebimento, estorno e novo recebimento em centavos', () => {
  const totals = summarizeFinancialMovements([
    movement({ id: 'received-10', date: '2026-12-10' }),
    movement({
      id: 'reversed-12',
      date: '2026-12-12',
      type: 'AGREEMENT_PAYMENT_REVERSED',
      category: 'ESTORNO',
      amount: -350,
      principal_delta: -350,
    }),
    movement({ id: 'received-12', date: '2026-12-12' }),
  ], new Set(), profileId);

  assert.deepEqual(totals, { in: 350, out: 0, principal: 350, profit: 0, reversals: -350 });
});
