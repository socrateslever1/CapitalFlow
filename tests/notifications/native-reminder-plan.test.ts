import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildNativeReminderPlan, reminderId } from '../../features/notifications/domain/nativeReminderPlan';

// Dados fictícios (repositório público).
const card = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, nickname: 'Cartão ' + id, closing_day: 3, due_day: 10, status: 'ACTIVE', push_reminders: true, ...extra }) as any;
const loan = (id: string, dueDate: string, status = 'PENDING', instStatus = 'PENDING') =>
  ({ id, status, installments: [{ id: id + '-1', dueDate, status: instStatus, principalRemaining: 100, interestRemaining: 10, lateFeeAccrued: 0, amount: 110 }] }) as any;

test('agenda fechamento e vencimento na véspera e no dia, às 8h, dentro de 30 dias', () => {
  const plan = buildNativeReminderPlan({
    today: '2026-11-29', cards: [card('a')],
    invoiceDues: [{ cardId: 'a', dueDate: '2026-12-10' }],
    loans: [],
  });
  const titles = plan.map(item => item.at + ' ' + item.title);
  assert.ok(titles.includes('2026-12-02T08:00 Fatura vai fechar'));
  assert.ok(titles.includes('2026-12-03T08:00 Fatura fechada'));
  assert.ok(titles.includes('2026-12-09T08:00 Fatura vai vencer'));
  assert.ok(titles.includes('2026-12-10T08:00 Fatura vence hoje'));
  assert.ok(plan.every(item => item.at >= '2026-11-29' && item.at <= '2026-12-29T08:00'));
  assert.ok(plan.every(item => !/R\$/.test(item.body)), 'sem valores na tela de bloqueio');
});

test('respeita o aviso desligado no cartão e ignora cartão cancelado', () => {
  const plan = buildNativeReminderPlan({
    today: '2026-11-29', cards: [card('off', { push_reminders: false }), card('x', { status: 'CANCELED' })],
    invoiceDues: [{ cardId: 'off', dueDate: '2026-12-10' }, { cardId: 'x', dueDate: '2026-12-10' }], loans: [],
  });
  assert.deepEqual(plan, []);
});

test('contratos usam a mesma régua D-2, D0, D+1 e D+15; sem avisos diários repetidos', () => {
  const plan = buildNativeReminderPlan({
    today: '2026-11-29', cards: [], invoiceDues: [],
    loans: [loan('1','2026-12-05'), loan('4','2026-12-05','PAID'), loan('5','2026-12-05','ARCHIVED'), loan('6','2026-11-20')],
  });
  assert.deepEqual(plan.filter(n => n.url.startsWith('/contrato/1?')).map(n => n.at), [
    '2026-12-03T08:00','2026-12-05T08:00','2026-12-06T08:00','2026-12-20T08:00',
  ]);
  assert.equal(plan.filter(n => n.url.startsWith('/contrato/6?')).length, 1);
  assert.ok(plan.every(n => n.eventKey?.startsWith('billing:') && !n.url.includes('/contrato/4?') && !n.url.includes('/contrato/5?')));
});

test('fatura paga ou zerada não agenda aviso de fechamento nem de vencimento no APK e no servidor', () => {
  const plan = buildNativeReminderPlan({
    today: '2026-11-29',
    cards: [card('paid', { closing_day: 30, due_day: 7 })],
    invoiceDues: [],
    loans: [],
  });
  assert.deepEqual(plan, []);

  const migration = readFileSync('supabase/migrations/20261129191500_skip_paid_invoice_close_reminders.sql', 'utf8');
  const matches = migration.match(/if e\.kind in \('CLOSE','CLOSED','DUE'\) and coalesce\(private\.wallet_effective_cycle_amount\(/g) || [];
  assert.equal(matches.length, 2, 'sync_wallet_notification_lifecycle e wallet_invoice_push_reminders devem filtrar CLOSE, CLOSED e DUE');
});

test('identificador estável, positivo e de 32 bits', () => {
  assert.equal(reminderId('due:a:2026-12-10:0'), reminderId('due:a:2026-12-10:0'));
  assert.notEqual(reminderId('due:a:2026-12-10:0'), reminderId('due:a:2026-12-10:-1'));
  for (const key of ['a', 'b', 'loans:2026-12-05']) {
    const id = reminderId(key);
    assert.ok(Number.isInteger(id) && id > 0 && id <= 2 ** 31 - 1);
  }
});


test('lembretes identificam a conta, o cartão e o contrato sem expor valores', () => {
  const plan = buildNativeReminderPlan({
    today: '2026-11-29', cards: [card('a')],
    invoiceDues: [{ cardId: 'a', dueDate: '2026-12-10' }],
    payables: [{ id: 'p1', title: 'Conta de teste', dueDate: '2026-12-05' }],
    loans: [loan('1', '2026-12-07')],
  });
  assert.equal(plan.find(item => item.title === 'Conta vence hoje')?.url, '/carteira/dividas?divida=p1&mes=2026-12');
  assert.equal(plan.find(item => item.title === 'Fatura vence hoje')?.url, '/carteira/cartoes?card=a&mes=2026-12');
  assert.equal(plan.find(item => item.title === 'Parcela vence hoje')?.url, '/contrato/1?tab=parcelas&highlight=1-1');
  const service = readFileSync('services/nativeReminders.service.ts', 'utf8');
  const main = readFileSync('main.tsx', 'utf8');
  assert.match(service, /extra: \{ source: SOURCE, url: item\.url, profileId, eventKey: item\.eventKey \}/);
  assert.match(main, /localNotificationActionPerformed/);
  assert.match(main, /navigateRef\.current\(extra\.url\)/);
});


test('alerta de parcela carrega o contrato e não é cancelado pela agenda de vencimentos', () => {
  const service = readFileSync('services/notification.service.ts', 'utf8');
  const hook = readFileSync('hooks/useAppNotifications.ts', 'utf8');
  assert.match(service, /source: 'capitalflow-acao', url/);
  assert.match(hook, /tab=parcelas&highlight=/);
});

 test('agenda nativa possui escopo de perfil e serialização', () => {
  const service = readFileSync('services/nativeReminders.service.ts','utf8');
  assert.match(service,/expected !== generation/);
  assert.match(service,/removeDeliveredNotifications/);
  assert.match(service,/activeProfile/);
  assert.match(service,/const result = tail.then/);
});
