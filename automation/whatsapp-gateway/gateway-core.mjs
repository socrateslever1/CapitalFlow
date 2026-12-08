import crypto from 'node:crypto';

const INSTANCE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;

export function isValidInstanceId(value) {
  return typeof value === 'string' && INSTANCE_ID_RE.test(value);
}

export function generateSecret(bytes = 24) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function hashSecret(secret) {
  return crypto.createHash('sha256').update(String(secret), 'utf8').digest('hex');
}

export function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyApiKey(providedKey, expectedHash) {
  if (typeof providedKey !== 'string' || !providedKey.trim()) return false;
  if (typeof expectedHash !== 'string' || expectedHash.length !== 64) return false;
  return constantTimeEqual(hashSecret(providedKey.trim()), expectedHash);
}

/**
 * Normalizes a phone number into digits-only E.164-like form (defaulting to BR 55 for 10-11 digits).
 * Rejects group JIDs, broadcasts, and implausible lengths.
 */
export function normalizePhoneToJid(rawNumber) {
  if (typeof rawNumber !== 'string' && typeof rawNumber !== 'number') {
    return { ok: false, error: 'Numero de telefone obrigatorio.' };
  }
  const raw = String(rawNumber).trim();
  if (!raw) return { ok: false, error: 'Numero de telefone vazio.' };
  if (raw.includes('@g.us') || raw.includes('@broadcast') || raw.includes('@newsletter')) {
    return { ok: false, error: 'Envio direto para grupos ou canais nao e permitido.' };
  }

  const base = raw.includes('@') ? raw.split('@')[0] : raw;
  let digits = base.replace(/\D/g, '');
  if (!digits) return { ok: false, error: 'Numero de telefone sem digitos validos.' };

  if (!digits.startsWith('55') && (digits.length === 10 || digits.length === 11)) {
    digits = `55${digits}`;
  }

  if (digits.length < 10 || digits.length > 15) {
    return { ok: false, error: 'Comprimento do numero de telefone invalido.' };
  }

  return {
    ok: true,
    phone: digits,
    jid: `${digits}@s.whatsapp.net`,
  };
}

/**
 * Validates the Evolution-compatible sendText payload used by CapitalFlow's whatsapp-send function.
 */
export function validateSendTextPayload(body) {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Corpo JSON invalido.' };
  }

  const normalized = normalizePhoneToJid(body.number ?? body.phone);
  if (!normalized.ok) return normalized;

  const text = typeof body.text === 'string' ? body.text : typeof body.message === 'string' ? body.message : '';
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, error: 'Mensagem de texto obrigatoria.' };
  }
  if (trimmed.length > 4096) {
    return { ok: false, error: 'Mensagem excede o limite de 4096 caracteres.' };
  }

  const delayMs = Number.isFinite(Number(body.delay))
    ? Math.max(0, Math.min(5000, Math.floor(Number(body.delay))))
    : 0;

  return {
    ok: true,
    phone: normalized.phone,
    jid: normalized.jid,
    text: trimmed,
    delayMs,
  };
}

/**
 * Extracts plain text from a Baileys WAMessage and filters out groups, own messages, and status updates.
 */
export function normalizeIncomingMessage(instanceId, waMessage) {
  if (!isValidInstanceId(instanceId)) return null;
  if (!waMessage || typeof waMessage !== 'object') return null;

  const key = waMessage.key || {};
  const remoteJid = typeof key.remoteJid === 'string' ? key.remoteJid : '';
  if (!remoteJid) return null;
  if (key.fromMe === true) return null;
  if (remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast' || remoteJid.endsWith('@newsletter')) {
    return null;
  }

  const msg = waMessage.message || {};
  const text =
    msg.conversation ||
    msg.extendedTextMessage?.text ||
    msg.imageMessage?.caption ||
    msg.videoMessage?.caption ||
    msg.documentMessage?.caption ||
    '';

  const trimmedText = typeof text === 'string' ? text.trim() : '';
  if (!trimmedText) return null;

  const phone = remoteJid.split('@')[0].replace(/\D/g, '');
  if (!phone) return null;

  const messageId = typeof key.id === 'string' ? key.id : '';
  if (!messageId) return null;

  const tsSec = Number(waMessage.messageTimestamp || 0);
  const timestamp = tsSec > 0 ? new Date(tsSec * 1000).toISOString() : new Date().toISOString();

  return {
    event: 'message.received',
    instanceId,
    messageId,
    from: phone,
    remoteJid,
    pushName: typeof waMessage.pushName === 'string' ? waMessage.pushName.slice(0, 120) : '',
    text: trimmedText.slice(0, 4096),
    timestamp,
  };
}

export function signWebhookPayload(payloadString, webhookSecret) {
  if (!webhookSecret) return '';
  return crypto.createHmac('sha256', String(webhookSecret)).update(payloadString, 'utf8').digest('hex');
}

export function validateWebhookUrl(url) {
  if (url === undefined || url === null || url === '') return { ok: true, value: '' };
  if (typeof url !== 'string') return { ok: false, error: 'URL de webhook invalida.' };
  let parsed;
  try {
    parsed = new URL(url.trim());
  } catch {
    return { ok: false, error: 'URL de webhook malformada.' };
  }
  const isLoopback = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    return { ok: false, error: 'Webhook externo exige HTTPS (HTTP permitido apenas em loopback).' };
  }
  return { ok: true, value: parsed.toString() };
}

/**
 * Resolves authorization for an instance-scoped request.
 * Only the specific instance's own apiKeyHash is accepted (strict per-user isolation).
 */
export function authorizeInstanceRequest(instanceConfig, providedApiKey) {
  if (!instanceConfig || instanceConfig.enabled === false) {
    return { ok: false, status: 404, error: 'Instancia nao encontrada ou desativada.' };
  }
  if (!verifyApiKey(providedApiKey, instanceConfig.apiKeyHash)) {
    return { ok: false, status: 401, error: 'API key invalida para esta instancia.' };
  }
  return { ok: true };
}
