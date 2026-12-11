import test from 'node:test';
import assert from 'node:assert/strict';
import { donationNotificationId, processSimpleCapitalDonation } from '../../supabase/functions/_shared/simpleCapitalDonation';

const input = { orderNsu: 'sc-doacao-fake-order', transactionNsu: 'fake-transaction', invoiceSlug: 'fake-slug' };

test('doação pendente não grava nem envia notificação', async () => {
  let writes = 0;
  const result = await processSimpleCapitalDonation(input, {
    resolveRecipient: async () => ({ profileId: 'fake-profile', phone: '5592999999999' }),
    verifyPayment: async () => ({ success: true, paid: false, amount: 9000 }),
    saveNotification: async () => { writes += 1; },
    queueWhatsApp: async () => { writes += 1; },
  });
  assert.equal(result, 'pending');
  assert.equal(writes, 0);
});

test('valor confirmado em centavos gera notificação idempotente e mensagem sem dados do webhook', async () => {
  const notifications: unknown[] = [];
  const queued: unknown[] = [];
  const result = await processSimpleCapitalDonation(input, {
    resolveRecipient: async () => ({ profileId: 'fake-profile', phone: '5592999999999' }),
    verifyPayment: async () => ({ success: true, paid: true, amount: 12345 }),
    saveNotification: async (row) => { notifications.push(row); },
    queueWhatsApp: async (row) => { queued.push(row); },
  });
  assert.equal(result, 'processed');
  assert.equal(notifications.length, 1);
  assert.equal(queued.length, 1);
  assert.equal((notifications[0] as any).amount, 123.45);
  assert.equal((queued[0] as any).amount, 123.45);
  assert.match((notifications[0] as any).id, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('falha de verificação ou valor confirmado inválido nunca grava', async () => {
  let writes = 0;
  const dependencies = {
    resolveRecipient: async () => ({ profileId: 'fake-profile', phone: null }),
    verifyPayment: async () => ({ success: true, paid: true, amount: 0 }),
    saveNotification: async () => { writes += 1; },
    queueWhatsApp: async () => { writes += 1; },
  };
  await assert.rejects(() => processSimpleCapitalDonation(input, dependencies), /invalid confirmed amount/);
  await assert.rejects(() => processSimpleCapitalDonation(input, { ...dependencies, verifyPayment: async () => ({ success: false, paid: true, amount: 100 }) }), /verification failed/);
  assert.equal(writes, 0);
});

test('id da notificação é estável por perfil e transação, e isolado entre eles', async () => {
  const first = await donationNotificationId('profile-a', 'transaction-a');
  assert.equal(first, await donationNotificationId('profile-a', 'transaction-a'));
  assert.notEqual(first, await donationNotificationId('profile-b', 'transaction-a'));
  assert.notEqual(first, await donationNotificationId('profile-a', 'transaction-b'));
});
