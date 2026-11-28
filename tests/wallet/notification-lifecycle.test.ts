import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isCurrentInvoiceNotification, notificationEventKey } from '../../utils/notificationLifecycle';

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
