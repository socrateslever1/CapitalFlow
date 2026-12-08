import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import {
  authorizeInstanceRequest,
  generateSecret,
  hashSecret,
  isValidInstanceId,
  normalizeIncomingMessage,
  signWebhookPayload,
  validateSendTextPayload,
  validateWebhookUrl,
  verifyApiKey,
} from './gateway-core.mjs';

const HOST = process.env.WA_GATEWAY_HOST || '127.0.0.1';
const PORT = Number(process.env.WA_GATEWAY_PORT || 3010);
const DATA_DIR = path.resolve(process.env.WA_GATEWAY_DATA_DIR || './data');
const INSTANCES_DIR = path.join(DATA_DIR, 'instances');
const MAX_BODY_BYTES = 64 * 1024;
const BOOTSTRAP_DEFAULT = process.env.WA_GATEWAY_BOOTSTRAP_DEFAULT !== 'false';

const logger = pino({ level: process.env.WA_GATEWAY_LOG_LEVEL || 'warn' });

fs.mkdirSync(INSTANCES_DIR, { recursive: true });

function ensureAdminKeyHash() {
  if (process.env.WA_GATEWAY_ADMIN_KEY_HASH) {
    return process.env.WA_GATEWAY_ADMIN_KEY_HASH.trim();
  }
  if (process.env.WA_GATEWAY_ADMIN_KEY) {
    return hashSecret(process.env.WA_GATEWAY_ADMIN_KEY.trim());
  }
  const hashFile = path.join(DATA_DIR, '.admin-key.sha256');
  const initialFile = path.join(DATA_DIR, '.initial-admin-key');
  if (fs.existsSync(hashFile)) {
    return fs.readFileSync(hashFile, 'utf8').trim();
  }
  const generated = `cfwa_adm_${generateSecret(24)}`;
  const hash = hashSecret(generated);
  fs.writeFileSync(hashFile, `${hash}\n`, { mode: 0o600 });
  fs.writeFileSync(initialFile, `${generated}\n`, { mode: 0o600 });
  console.log(`[gateway] Admin key inicial gerada em ${initialFile}`);
  return hash;
}

const ADMIN_KEY_HASH = ensureAdminKeyHash();

function instanceDir(instanceId) {
  if (!isValidInstanceId(instanceId)) {
    throw new Error('instanceId invalido');
  }
  return path.join(INSTANCES_DIR, instanceId);
}

function instanceConfigPath(instanceId) {
  return path.join(instanceDir(instanceId), 'config.json');
}

function readInstanceConfig(instanceId) {
  if (!isValidInstanceId(instanceId)) return null;
  const cfgPath = instanceConfigPath(instanceId);
  if (!fs.existsSync(cfgPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  } catch {
    return null;
  }
}

function writeInstanceConfig(instanceId, config) {
  const dir = instanceDir(instanceId);
  fs.mkdirSync(dir, { recursive: true });
  const cfgPath = instanceConfigPath(instanceId);
  const tmpPath = `${cfgPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmpPath, cfgPath);
}

function listInstanceIds() {
  if (!fs.existsSync(INSTANCES_DIR)) return [];
  return fs
    .readdirSync(INSTANCES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && isValidInstanceId(entry.name))
    .map((entry) => entry.name)
    .filter((id) => fs.existsSync(instanceConfigPath(id)))
    .sort();
}

// Runtime map: instanceId -> { sock, connected, qr, qrUpdatedAt, lastDisconnectReason, reconnectTimer, connecting }
const runtimes = new Map();

function getOrCreateRuntime(instanceId) {
  if (!runtimes.has(instanceId)) {
    runtimes.set(instanceId, {
      sock: null,
      connected: false,
      qr: null,
      qrUpdatedAt: null,
      lastDisconnectReason: null,
      reconnectTimer: null,
      connecting: false,
    });
  }
  return runtimes.get(instanceId);
}

async function dispatchWebhook(instanceId, eventPayload) {
  const cfg = readInstanceConfig(instanceId);
  if (!cfg || !cfg.enabled || !cfg.webhookUrl) return;

  const bodyStr = JSON.stringify(eventPayload);
  const headers = {
    'Content-Type': 'application/json',
    'X-CF-Gateway-Instance': instanceId,
  };
  if (cfg.webhookSecret) {
    headers['X-CF-Gateway-Signature'] = `sha256=${signWebhookPayload(bodyStr, cfg.webhookSecret)}`;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    const res = await fetch(cfg.webhookUrl, {
      method: 'POST',
      headers,
      body: bodyStr,
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) {
      console.warn(`[gateway:${instanceId}] Webhook retornou HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn(`[gateway:${instanceId}] Falha ao entregar webhook: ${err?.message || 'erro'}`);
  }
}

async function startInstance(instanceId) {
  const cfg = readInstanceConfig(instanceId);
  if (!cfg || cfg.enabled === false) return;

  const rt = getOrCreateRuntime(instanceId);
  if (rt.connecting || rt.connected) return;
  rt.connecting = true;

  if (rt.reconnectTimer) {
    clearTimeout(rt.reconnectTimer);
    rt.reconnectTimer = null;
  }

  try {
    const authDir = path.join(instanceDir(instanceId), 'auth');
    fs.mkdirSync(authDir, { recursive: true });

    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    let version;
    try {
      const latest = await fetchLatestBaileysVersion();
      version = latest.version;
    } catch {
      version = undefined;
    }

    const sock = makeWASocket({
      version,
      auth: state,
      logger,
      printQRInTerminal: false,
      browser: ['ServerDroid', 'Chrome', '1.0.0'],
      syncFullHistory: false,
      markOnlineOnConnect: false,
    });

    rt.sock = sock;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
      const { connection, lastDisconnect, qr } = update;
      if (qr) {
        rt.qr = qr;
        rt.qrUpdatedAt = new Date().toISOString();
      }
      if (connection === 'open') {
        rt.connected = true;
        rt.connecting = false;
        rt.qr = null;
        rt.lastDisconnectReason = null;
        console.log(`[gateway:${instanceId}] Conectado ao WhatsApp.`);
      } else if (connection === 'close') {
        rt.connected = false;
        rt.connecting = false;
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        rt.lastDisconnectReason = statusCode ? String(statusCode) : 'closed';
        const loggedOut = statusCode === DisconnectReason.loggedOut;
        console.log(`[gateway:${instanceId}] Conexao encerrada (codigo=${rt.lastDisconnectReason}).`);

        const freshCfg = readInstanceConfig(instanceId);
        if (!loggedOut && freshCfg && freshCfg.enabled !== false) {
          rt.reconnectTimer = setTimeout(() => {
            void startInstance(instanceId);
          }, 5000);
        }
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify' || !Array.isArray(messages)) return;
      for (const msg of messages) {
        const normalized = normalizeIncomingMessage(instanceId, msg);
        if (normalized) {
          void dispatchWebhook(instanceId, normalized);
        }
      }
    });
  } catch (err) {
    rt.connecting = false;
    rt.lastDisconnectReason = err?.message || 'start_failed';
    console.error(`[gateway:${instanceId}] Erro ao iniciar instancia: ${rt.lastDisconnectReason}`);
    rt.reconnectTimer = setTimeout(() => {
      void startInstance(instanceId);
    }, 10_000);
  }
}

async function stopInstance(instanceId, logout = false) {
  const rt = runtimes.get(instanceId);
  if (!rt) return;
  if (rt.reconnectTimer) {
    clearTimeout(rt.reconnectTimer);
    rt.reconnectTimer = null;
  }
  if (rt.sock) {
    try {
      if (logout && rt.connected) {
        await rt.sock.logout();
      } else {
        rt.sock.end(undefined);
      }
    } catch {}
    rt.sock = null;
  }
  rt.connected = false;
  rt.connecting = false;
  rt.qr = null;
}

function bootstrapInitialInstances() {
  const existing = listInstanceIds();
  if (existing.length === 0 && BOOTSTRAP_DEFAULT) {
    const apiKey = `cfwa_inst_${generateSecret(24)}`;
    const config = {
      instanceId: 'default',
      label: 'Instancia padrao',
      enabled: true,
      apiKeyHash: hashSecret(apiKey),
      webhookUrl: '',
      webhookSecret: '',
      createdAt: new Date().toISOString(),
    };
    writeInstanceConfig('default', config);
    const keyFile = path.join(instanceDir('default'), '.initial-api-key');
    fs.writeFileSync(keyFile, `${apiKey}\n`, { mode: 0o600 });
    console.log(`[gateway] Instancia 'default' criada. API key inicial salva em ${keyFile}`);
  }

  for (const id of listInstanceIds()) {
    const cfg = readInstanceConfig(id);
    if (cfg && cfg.enabled !== false) {
      void startInstance(id);
    }
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function getHeader(req, name) {
  const val = req.headers[name.toLowerCase()];
  return Array.isArray(val) ? val[0] : val || '';
}

function isAdminAuthorized(req) {
  return verifyApiKey(getHeader(req, 'x-admin-key'), ADMIN_KEY_HASH);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  const pathname = url.pathname;
  const method = req.method || 'GET';

  try {
    // 1. Minimal health check (no secrets, no phone numbers, no QR)
    if (method === 'GET' && pathname === '/health') {
      const ids = listInstanceIds();
      const connectedCount = ids.filter((id) => runtimes.get(id)?.connected).length;
      return sendJson(res, 200, {
        ok: true,
        service: 'capitalflow-whatsapp-gateway',
        instances: ids.length,
        connected: connectedCount,
      });
    }

    // 2. Admin routes (per-user instance provisioning, protected by x-admin-key)
    if (pathname === '/admin/instances' && method === 'GET') {
      if (!isAdminAuthorized(req)) return sendJson(res, 401, { error: 'Admin key invalida.' });
      const list = listInstanceIds().map((id) => {
        const cfg = readInstanceConfig(id);
        const rt = runtimes.get(id);
        return {
          instanceId: id,
          label: cfg?.label || id,
          enabled: cfg?.enabled !== false,
          connected: Boolean(rt?.connected),
          hasQr: Boolean(rt?.qr),
          hasWebhook: Boolean(cfg?.webhookUrl),
          createdAt: cfg?.createdAt || null,
        };
      });
      return sendJson(res, 200, { instances: list });
    }

    if (pathname === '/admin/instances' && method === 'POST') {
      if (!isAdminAuthorized(req)) return sendJson(res, 401, { error: 'Admin key invalida.' });
      const body = await readJsonBody(req);
      const instanceId = typeof body.instanceId === 'string' ? body.instanceId.trim().toLowerCase() : '';
      if (!isValidInstanceId(instanceId)) {
        return sendJson(res, 400, { error: 'instanceId invalido. Use apenas a-z, 0-9, _ ou - (max 48).' });
      }
      const webhookCheck = validateWebhookUrl(body.webhookUrl);
      if (!webhookCheck.ok) return sendJson(res, 400, { error: webhookCheck.error });

      const existing = readInstanceConfig(instanceId);
      const apiKey = `cfwa_inst_${generateSecret(24)}`;
      const webhookSecret = typeof body.webhookSecret === 'string' ? body.webhookSecret.trim() : existing?.webhookSecret || '';

      const nextConfig = {
        instanceId,
        label: typeof body.label === 'string' ? body.label.trim().slice(0, 80) : existing?.label || instanceId,
        enabled: body.enabled !== false,
        apiKeyHash: hashSecret(apiKey),
        webhookUrl: webhookCheck.value || existing?.webhookUrl || '',
        webhookSecret,
        createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      writeInstanceConfig(instanceId, nextConfig);
      if (nextConfig.enabled) {
        void startInstance(instanceId);
      }
      return sendJson(res, existing ? 200 : 201, {
        instanceId,
        label: nextConfig.label,
        enabled: nextConfig.enabled,
        apiKey,
        note: 'Guarde esta apiKey agora; apenas o hash fica salvo no servidor.',
      });
    }

    const adminMatch = pathname.match(/^\/admin\/instances\/([a-z0-9][a-z0-9_-]{0,47})$/);
    if (adminMatch) {
      if (!isAdminAuthorized(req)) return sendJson(res, 401, { error: 'Admin key invalida.' });
      const instanceId = adminMatch[1];
      const existing = readInstanceConfig(instanceId);
      if (!existing) return sendJson(res, 404, { error: 'Instancia nao encontrada.' });

      if (method === 'PATCH') {
        const body = await readJsonBody(req);
        const webhookCheck =
          body.webhookUrl !== undefined ? validateWebhookUrl(body.webhookUrl) : { ok: true, value: existing.webhookUrl };
        if (!webhookCheck.ok) return sendJson(res, 400, { error: webhookCheck.error });

        const nextConfig = {
          ...existing,
          label: typeof body.label === 'string' ? body.label.trim().slice(0, 80) : existing.label,
          enabled: typeof body.enabled === 'boolean' ? body.enabled : existing.enabled,
          webhookUrl: webhookCheck.value,
          webhookSecret: typeof body.webhookSecret === 'string' ? body.webhookSecret.trim() : existing.webhookSecret,
          updatedAt: new Date().toISOString(),
        };
        writeInstanceConfig(instanceId, nextConfig);
        if (!nextConfig.enabled) {
          await stopInstance(instanceId, false);
        } else {
          void startInstance(instanceId);
        }
        return sendJson(res, 200, {
          instanceId,
          label: nextConfig.label,
          enabled: nextConfig.enabled,
          hasWebhook: Boolean(nextConfig.webhookUrl),
        });
      }

      if (method === 'DELETE') {
        await stopInstance(instanceId, false);
        writeInstanceConfig(instanceId, { ...existing, enabled: false, updatedAt: new Date().toISOString() });
        return sendJson(res, 200, { ok: true, instanceId, enabled: false });
      }
    }

    // 3. Instance-scoped Evolution-compatible sendText route (used by CapitalFlow whatsapp-send)
    const sendMatch = pathname.match(/^\/message\/sendText\/([a-z0-9][a-z0-9_-]{0,47})$/);
    if (sendMatch && method === 'POST') {
      const instanceId = sendMatch[1];
      const cfg = readInstanceConfig(instanceId);
      const auth = authorizeInstanceRequest(cfg, getHeader(req, 'apikey'));
      if (!auth.ok) return sendJson(res, auth.status, { error: auth.error });

      const body = await readJsonBody(req);
      const parsed = validateSendTextPayload(body);
      if (!parsed.ok) return sendJson(res, 400, { error: parsed.error });

      const rt = runtimes.get(instanceId);
      if (!rt || !rt.connected || !rt.sock) {
        return sendJson(res, 503, { error: 'Instancia WhatsApp desconectada. Leia o QR Code primeiro.' });
      }

      if (parsed.delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, parsed.delayMs));
      }

      const result = await rt.sock.sendMessage(parsed.jid, { text: parsed.text });
      return sendJson(res, 200, {
        key: result?.key || null,
        status: 'SENT',
        instanceId,
      });
    }

    // 4. Instance status, QR code, and logout (strictly authorized by that instance's apikey)
    const instMatch = pathname.match(/^\/instance\/([a-z0-9][a-z0-9_-]{0,47})\/(status|qr|logout)$/);
    if (instMatch) {
      const instanceId = instMatch[1];
      const action = instMatch[2];
      const cfg = readInstanceConfig(instanceId);
      const auth = authorizeInstanceRequest(cfg, getHeader(req, 'apikey'));
      if (!auth.ok) return sendJson(res, auth.status, { error: auth.error });

      const rt = getOrCreateRuntime(instanceId);

      if (action === 'status' && method === 'GET') {
        return sendJson(res, 200, {
          instanceId,
          label: cfg.label || instanceId,
          connected: Boolean(rt.connected),
          hasQr: Boolean(rt.qr),
          qrUpdatedAt: rt.qrUpdatedAt,
          lastDisconnectReason: rt.lastDisconnectReason,
        });
      }

      if (action === 'qr' && method === 'GET') {
        if (!rt.connected && !rt.connecting) {
          void startInstance(instanceId);
        }
        if (rt.connected) {
          return sendJson(res, 200, { instanceId, connected: true, qr: null, qrDataUrl: null });
        }
        if (!rt.qr) {
          return sendJson(res, 202, {
            instanceId,
            connected: false,
            qr: null,
            message: 'Gerando QR Code, tente novamente em alguns segundos.',
          });
        }
        const qrDataUrl = await QRCode.toDataURL(rt.qr);
        return sendJson(res, 200, {
          instanceId,
          connected: false,
          qr: rt.qr,
          qrDataUrl,
          qrUpdatedAt: rt.qrUpdatedAt,
        });
      }

      if (action === 'logout' && method === 'POST') {
        await stopInstance(instanceId, true);
        const authDir = path.join(instanceDir(instanceId), 'auth');
        fs.rmSync(authDir, { recursive: true, force: true });
        return sendJson(res, 200, { ok: true, instanceId, loggedOut: true });
      }
    }

    return sendJson(res, 404, { error: 'Rota nao encontrada.' });
  } catch (err) {
    if (err?.message === 'PAYLOAD_TOO_LARGE') {
      return sendJson(res, 413, { error: 'Payload excede o tamanho maximo permitido.' });
    }
    if (err?.message === 'INVALID_JSON') {
      return sendJson(res, 400, { error: 'JSON invalido.' });
    }
    console.error('[gateway] Erro interno:', err?.message || err);
    return sendJson(res, 500, { error: 'Erro interno no gateway.' });
  }
});

bootstrapInitialInstances();

server.listen(PORT, HOST, () => {
  console.log(`[gateway] CapitalFlow WhatsApp Gateway ouvindo em http://${HOST}:${PORT}`);
});
