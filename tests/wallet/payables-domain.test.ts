import test from 'node:test';
import assert from 'node:assert/strict';
import { derivePayableStatus, summarizePayables } from '../../components/wallet/payablesDomain';

import { resolveWalletPayablesTab, walletPayablesTabParams } from '../../features/wallet/domain/walletPayablesNavigation';

test('Compromissos preserva links antigos e permite sair da dívida destacada', () => {
  assert.equal(resolveWalletPayablesTab(new URLSearchParams()), 'vencimentos');
  assert.equal(resolveWalletPayablesTab(new URLSearchParams('mes=2026-02')), 'vencimentos');
  assert.equal(resolveWalletPayablesTab(new URLSearchParams('acao=novo-compromisso')), 'vencimentos');
  assert.equal(resolveWalletPayablesTab(new URLSearchParams('aba=invalida')), 'vencimentos');
  const legacy = new URLSearchParams('divida=ficticia&mes=2026-02&aba=timeline');
  assert.equal(resolveWalletPayablesTab(legacy), 'dividas');
  assert.equal(walletPayablesTabParams(legacy, 'dividas').get('divida'), 'ficticia');
  for (const tab of ['vencimentos', 'recorrentes', 'timeline'] as const) {
    const next = walletPayablesTabParams(legacy, tab);
    assert.equal(resolveWalletPayablesTab(next), tab);
    assert.equal(next.get('mes'), '2026-02');
    assert.equal(next.has('divida'), false);
  }
  assert.equal(legacy.get('divida'), 'ficticia');
});

test('deriva status liquidado, parcial, atrasado e pendente', () => {
  const today = '2026-10-25';
  assert.equal(derivePayableStatus({ total_amount: 100, outstanding_balance: 0, due_date: '2026-10-20' }, today), 'PAID');
  assert.equal(derivePayableStatus({ total_amount: 100, outstanding_balance: 40, due_date: '2026-10-20' }, today), 'PARTIAL');
  assert.equal(derivePayableStatus({ total_amount: 100, outstanding_balance: 100, due_date: '2026-10-20' }, today), 'OVERDUE');
  assert.equal(derivePayableStatus({ total_amount: 100, outstanding_balance: 100, due_date: '2026-11-20' }, today), 'PENDING');
});

test('resume passivo total, vencido e projeção de trinta dias', () => {
  const summary = summarizePayables([
    { status: 'PENDING', outstanding_balance: 100, due_date: '2026-10-20' },
    { status: 'PARTIAL', outstanding_balance: 50, due_date: '2026-11-10' },
    { status: 'PAID', outstanding_balance: 0, due_date: '2026-10-20' },
    { status: 'PENDING', outstanding_balance: 200, due_date: '2026-12-20' },
  ], '2026-10-25');
  assert.deepEqual(summary, { total: 350, overdue: 100, next30Days: 150, openCount: 3 });
});

test('sem data informada, "hoje" é o dia civil de Manaus: vence hoje não fica atrasada às 21h30', (t) => {
  // 12/11/2026 21:30 em Manaus = 13/11/2026 01:30 UTC.
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-13T01:30:00Z') });
  assert.equal(derivePayableStatus({ total_amount: 100, outstanding_balance: 100, due_date: '2026-11-12' }), 'PENDING');
  assert.equal(derivePayableStatus({ total_amount: 100, outstanding_balance: 100, due_date: '2026-11-11' }), 'OVERDUE');
  const summary = summarizePayables([{ outstanding_balance: 100, due_date: '2026-11-12' }]);
  assert.equal(summary.overdue, 0);
  assert.equal(summary.total, 100);
});
