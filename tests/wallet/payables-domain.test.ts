import test from 'node:test';
import assert from 'node:assert/strict';
import { derivePayableStatus, summarizePayables } from '../../components/wallet/payablesDomain';

import { resolveWalletPayablesTab, walletPayablesTabParams, walletPayablesEntryParams } from '../../features/wallet/domain/walletPayablesNavigation';

test('Compromissos preserva links antigos e permite sair da dívida destacada', () => {
  assert.equal(resolveWalletPayablesTab(new URLSearchParams()), 'inicio');
  assert.equal(resolveWalletPayablesTab(new URLSearchParams('mes=2026-02')), 'vencimentos');
  assert.equal(resolveWalletPayablesTab(new URLSearchParams('acao=novo-compromisso')), 'inicio');
  assert.equal(resolveWalletPayablesTab(new URLSearchParams('aba=invalida')), 'inicio');
  const legacy = new URLSearchParams('divida=ficticia&mes=2026-02&aba=timeline');
  assert.equal(resolveWalletPayablesTab(legacy), 'dividas');
  assert.equal(walletPayablesTabParams(legacy, 'dividas').get('divida'), 'ficticia');
  for (const tab of ['inicio','vencimentos', 'recorrentes', 'timeline'] as const) {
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

test('hub abre dívidas avulsas, preserva mês e permite voltar ao início',()=>{
 const old=new URLSearchParams('mes=2026-02&divida=ficticia&acao=novo-compromisso');
 const next=walletPayablesEntryParams(old,'dividas');
 assert.equal(next.get('tipo'),'avulsa');assert.equal(next.has('divida'),false);assert.equal(next.has('acao'),false);assert.equal(next.get('mes'),'2026-02');
 const home=walletPayablesEntryParams(next,'inicio');assert.equal(resolveWalletPayablesTab(home),'inicio');assert.equal(home.has('tipo'),false);assert.equal(home.get('mes'),'2026-02');
});
