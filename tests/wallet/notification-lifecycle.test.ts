import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isCurrentInvoiceNotification, notificationEventKey, notificationReadKey, isNotificationRead, pruneNotificationReads } from '../../utils/notificationLifecycle';

test('evento de fatura mantém identidade entre aparelhos e expira texto antigo', () => {
  const item = { item_type: 'fatura', item_id: null, metadata: { notification_rule: 'wallet_invoice_reminder', card_id: 'fixture', kind: 'CLOSE', date: '2026-11-28', days: 2 } };
  assert.equal(notificationEventKey(item), notificationEventKey({...item, item_id: 'other'}));
  assert.equal(isCurrentInvoiceNotification(item, '2026-11-26'), true);
  assert.equal(isCurrentInvoiceNotification(item, '2026-11-28'), false);
  assert.equal(isCurrentInvoiceNotification({...item, metadata: {...item.metadata, days: 0}}, '2026-11-28'), false);
  const closed = {...item, metadata: {...item.metadata, kind: 'CLOSED', days: 0}};
  assert.equal(isCurrentInvoiceNotification(closed, '2026-11-28'), true);
  assert.equal(isCurrentInvoiceNotification(closed, '2026-11-29'), false);
  assert.notEqual(notificationEventKey(closed), notificationEventKey(item));
  assert.equal(isCurrentInvoiceNotification(item, '2026-11-29'), false);
});
test('dispensar um marco não suprime outro do mesmo contrato', () => {
  const item = { item_type: 'parcela', item_id: 'fixture', metadata: { notification_rule: 'billing_milestone', installment_id: 'fixture', milestone: 'd_minus_2', milestone_date: '2026-11-26' } };
  assert.notEqual(notificationEventKey(item), notificationEventKey({...item, metadata:{...item.metadata,milestone:'due_today',milestone_date:'2026-11-28'}}));
  assert.equal(notificationEventKey({item_type:'pagamento',item_id:'fixture'}),'pagamento_fixture');
});


test('leitura de fatura dura todo o ciclo de avisos e não suprime o próximo vencimento', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  const invoice = { item_type: 'fatura', metadata: { notification_rule: 'wallet_invoice_reminder', card_id: 'fixture', kind: 'DUE', date: '2026-12-03' } };
  const key = notificationReadKey(invoice)!;
  const receipts = { [key]: now - 49 * 3600000 };
  assert.equal(isNotificationRead(receipts, { ...invoice, id: 'recreated' }, now), true);
  assert.equal(isNotificationRead(receipts, { ...invoice, metadata: { ...invoice.metadata, date: '2027-01-03' } }, now), false);
  assert.equal(isNotificationRead(receipts, { ...invoice, metadata: { ...invoice.metadata, kind: 'CLOSED' } }, now), false);
  assert.deepEqual(pruneNotificationReads(receipts, now + 8 * 86400000), {});
});
test('leitura da parcela não suprime marcos futuros e recibo local reconhece confirmação tardia', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  const item = { item_type: 'parcela', item_id: 'fixture', metadata: { notification_rule: 'billing_milestone', installment_id: 'fixture', milestone: 'due_today', milestone_date: '2026-12-02' } };
  const receipts = { [notificationReadKey(item)!]: now, 'id:client-local': now, 'id:server-id': now };
  assert.equal(isNotificationRead(receipts, item, now), true);
  assert.equal(isNotificationRead(receipts, { ...item, metadata: { ...item.metadata, milestone: 'overdue', milestone_date: '2026-12-03' } }, now), false);
  assert.equal(isNotificationRead(receipts, { id: 'client-local', dbId: 'server-id' }, now), true);
  assert.equal(isNotificationRead(receipts, { id: 'server-id' }, now), true);
  assert.equal(isNotificationRead({}, item, now), false);
  assert.deepEqual(pruneNotificationReads({ 'id:bad': Infinity, 'id:future': now+1 }, now), {});
});

test('dispensada não volta só porque passaram 48h; volta com fato novo', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  const legacy = { item_type: 'parcela', item_id: 'fixture-legacy' };
  const receipts = { [notificationReadKey(legacy)!]: now - 49 * 3600000 };
  assert.equal(isNotificationRead(receipts, legacy, now), true);
  assert.deepEqual(pruneNotificationReads(receipts, now), receipts);
  // Outro item (fato novo) não é suprimido pelo recibo do anterior.
  assert.equal(isNotificationRead(receipts, { item_type: 'parcela', item_id: 'fixture-other' }, now), false);
});
