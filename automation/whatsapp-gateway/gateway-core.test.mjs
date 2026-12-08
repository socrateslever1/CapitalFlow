import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authorizeInstanceRequest,
  generateSecret,
  hashSecret,
  isValidInstanceId,
  normalizeIncomingMessage,
  normalizePhoneToJid,
  signWebhookPayload,
  validateSendTextPayload,
  validateWebhookUrl,
  verifyApiKey,
} from './gateway-core.mjs';

test('isValidInstanceId aceita slugs validos e bloqueia path traversal', () => {
  assert.equal(isValidInstanceId('default'), true);
  assert.equal(isValidInstanceId('operador_2-sp'), true);
  assert.equal(isValidInstanceId('../admin'), false);
  assert.equal(isValidInstanceId('a/b'), false);
  assert.equal(isValidInstanceId('UPPER'), false);
  assert.equal(isValidInstanceId(''), false);
  assert.equal(isValidInstanceId('a'.repeat(49)), false);
});

test('isolamento por instancia: chave da instancia A nunca autoriza instancia B', () => {
  const keyA = `cfwa_inst_${generateSecret(16)}`;
  const keyB = `cfwa_inst_${generateSecret(16)}`;

  const cfgA = { instanceId: 'user-a', enabled: true, apiKeyHash: hashSecret(keyA) };
  const cfgB = { instanceId: 'user-b', enabled: true, apiKeyHash: hashSecret(keyB) };

  assert.equal(authorizeInstanceRequest(cfgA, keyA).ok, true);
  assert.equal(authorizeInstanceRequest(cfgB, keyB).ok, true);

  const crossAttempt = authorizeInstanceRequest(cfgB, keyA);
  assert.equal(crossAttempt.ok, false);
  assert.equal(crossAttempt.status, 401);

  const disabledAttempt = authorizeInstanceRequest({ ...cfgA, enabled: false }, keyA);
  assert.equal(disabledAttempt.ok, false);
  assert.equal(disabledAttempt.status, 404);

  assert.equal(verifyApiKey('', cfgA.apiKeyHash), false);
});

test('normalizePhoneToJid normaliza telefone BR e bloqueia grupos/broadcasts', () => {
  const br = normalizePhoneToJid('(11) 90000-0001');
  assert.equal(br.ok, true);
  assert.equal(br.phone, '5511900000001');
  assert.equal(br.jid, '5511900000001@s.whatsapp.net');

  const alreadyDdi = normalizePhoneToJid('5511900000002');
  assert.equal(alreadyDdi.ok, true);
  assert.equal(alreadyDdi.jid, '5511900000002@s.whatsapp.net');

  assert.equal(normalizePhoneToJid('120363000000000000@g.us').ok, false);
  assert.equal(normalizePhoneToJid('status@broadcast').ok, false);
  assert.equal(normalizePhoneToJid('123').ok, false);
});

test('validateSendTextPayload segue o contrato Evolution do whatsapp-send', () => {
  const valid = validateSendTextPayload({
    number: '5511900000001',
    text: 'Teste de envio',
    delay: 1200,
    linkPreview: true,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.jid, '5511900000001@s.whatsapp.net');
  assert.equal(valid.text, 'Teste de envio');
  assert.equal(valid.delayMs, 1200);

  assert.equal(validateSendTextPayload({ number: '5511900000001', text: '   ' }).ok, false);
  assert.equal(validateSendTextPayload({ number: '5511900000001', text: 'x'.repeat(4097) }).ok, false);
});

test('normalizeIncomingMessage filtra fromMe, grupos e status e preserva mensagem de cliente', () => {
  assert.equal(
    normalizeIncomingMessage('default', {
      key: { id: 'm1', remoteJid: '5511900000001@s.whatsapp.net', fromMe: true },
      message: { conversation: 'oi' },
    }),
    null
  );

  assert.equal(
    normalizeIncomingMessage('default', {
      key: { id: 'm2', remoteJid: '120363000000@g.us', fromMe: false },
      message: { conversation: 'oi grupo' },
    }),
    null
  );

  assert.equal(
    normalizeIncomingMessage('default', {
      key: { id: 'm3', remoteJid: 'status@broadcast', fromMe: false },
      message: { conversation: 'status' },
    }),
    null
  );

  const ok = normalizeIncomingMessage('operador-1', {
    key: { id: 'msg-123', remoteJid: '5511900000009@s.whatsapp.net', fromMe: false },
    pushName: 'Cliente Teste',
    messageTimestamp: 1700000000,
    message: { extendedTextMessage: { text: 'Ola, quero saber meu saldo' } },
  });
  assert.ok(ok);
  assert.equal(ok.instanceId, 'operador-1');
  assert.equal(ok.messageId, 'msg-123');
  assert.equal(ok.from, '5511900000009');
  assert.equal(ok.text, 'Ola, quero saber meu saldo');
});

test('validateWebhookUrl exige HTTPS externo e permite HTTP apenas em loopback', () => {
  assert.equal(validateWebhookUrl('https://exemplo.supabase.co/functions/v1/crm-webhook').ok, true);
  assert.equal(validateWebhookUrl('http://127.0.0.1:54321/functions/v1/crm-webhook').ok, true);
  assert.equal(validateWebhookUrl('http://192.168.1.50:3000/hook').ok, false);
  assert.equal(validateWebhookUrl('ftp://exemplo.com/hook').ok, false);
  assert.equal(validateWebhookUrl('').ok, true);
});

test('signWebhookPayload gera HMAC-SHA256 deterministico e distinto por segredo', () => {
  const sigA = signWebhookPayload('{"ok":true}', 'segredo-usuario-a');
  const sigB = signWebhookPayload('{"ok":true}', 'segredo-usuario-b');
  assert.equal(sigA.length, 64);
  assert.notEqual(sigA, sigB);
});
