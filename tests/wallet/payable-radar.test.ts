import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { daysUntilDue, isOnPayableRadar, radarEntryDate, splitPayablesByRadar } from '../../features/wallet/domain/payableRadar';
import { buildNativeReminderPlan } from '../../features/notifications/domain/nativeReminderPlan';

test('radar: vencida e até 10 dias entram; meses à frente ficam recolhidos', () => {
  const today = '2026-11-30';
  const list = [{ id: 'a', due_date: '2026-11-06' }, { id: 'b', due_date: '2026-12-06' }, { id: 'c', due_date: '2027-01-06' }, { id: 'd', due_date: '2026-12-10' }, { id: 'e', due_date: null }];
  const { radar, upcoming } = splitPayablesByRadar(list, today);
  assert.deepEqual(radar.map(item => item.id), ['a', 'b', 'd', 'e']);   // 06/12 = 6 dias; 10/12 = 10 dias; sem data não some
  assert.deepEqual(upcoming.map(item => item.id), ['c']);
  assert.equal(daysUntilDue('2026-12-06', today), 6);
  assert.equal(isOnPayableRadar({ due_date: '2026-12-11' }, today), false);
  assert.equal(radarEntryDate('2026-12-06'), '2026-11-26');
});

test('aviso nativo: conta entra no radar 10 dias antes e avisa no dia, sem valores', () => {
  const plan = buildNativeReminderPlan({
    today: '2026-11-20', cards: [], invoiceDues: [], loans: [],
    payables: [{ id: 'p1', title: 'Internet', dueDate: '2026-12-06' }],
  });
  const radar = plan.find(item => item.title === 'Conta entrou no radar');
  assert.ok(radar);
  assert.equal(radar!.at, '2026-11-26T08:00');
  assert.equal(radar!.body, 'Internet: vence em 10 dias (06/12).');
  assert.ok(plan.some(item => item.title === 'Conta vence hoje' && item.at === '2026-12-06T08:00'));
  assert.doesNotMatch(JSON.stringify(plan), /R\$/);
});

test('a lista de contas recolhe os próximos vencimentos até a pessoa abrir', () => {
  const panel = fs.readFileSync('components/wallet/WalletPayablesPanel.tsx', 'utf8');
  assert.match(panel, /splitPayablesByRadar\(activePayables/);
  assert.match(panel, /Próximos vencimentos \(\$\{radarSplit\.upcoming\.length\}\)/);
});
