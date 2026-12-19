import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fetchWithRetry } from '../../utils/fetchWithRetry';
import { hasAuthenticatedSyncSession, verifyAuthenticatedSyncSession } from '../../services/syncAuthGuard';

test('sincronização só usa sessão autenticada e vigente', () => {
  const now = 1_800_000_000_000;
  assert.equal(hasAuthenticatedSyncSession(null, now), false);
  assert.equal(hasAuthenticatedSyncSession({ access_token: '', user: { id: 'user' } }, now), false);
  assert.equal(hasAuthenticatedSyncSession({ access_token: 'token', user: null }, now), false);
  assert.equal(hasAuthenticatedSyncSession({ access_token: 'token', user: { id: 'user' }, expires_at: now / 1000 - 1 }, now), false);
  assert.equal(hasAuthenticatedSyncSession({ access_token: 'token', user: { id: 'user' }, expires_at: now / 1000 + 60 }, now), true);
  assert.equal(hasAuthenticatedSyncSession({ access_token: 'token', user: { id: 'user' } }, now), true);
});

test('sessão só passa quando Auth confirma o mesmo usuário no servidor', async () => {
  const session = { access_token: 'token', user: { id: 'user-1' } };
  assert.equal(await verifyAuthenticatedSyncSession(session, async () => ({ data: { user: { id: 'user-1' } }, error: null })), true);
  assert.equal(await verifyAuthenticatedSyncSession(session, async () => ({ data: { user: { id: 'user-2' } }, error: null })), false);
  assert.equal(await verifyAuthenticatedSyncSession({ access_token: 'new-token', user: { id: 'user-2' } }, async () => ({ data: { user: { id: 'user-2' } }, error: null }), 'user-1'), false);
  assert.equal(await verifyAuthenticatedSyncSession(session, async () => ({ data: { user: { id: 'user-1' } }, error: new Error('expired') })), false);
  let called = false;
  assert.equal(await verifyAuthenticatedSyncSession(null, async () => { called = true; return { data: { user: null } }; }), false);
  assert.equal(called, false);
});

test('falta de sessão interrompe a leitura remota antes da tabela clientes e preserva o cache local', () => {
  const sync = readFileSync('services/sync.service.ts', 'utf8');
  const appState = readFileSync('hooks/useAppState.ts', 'utf8');
  const guardAt = sync.indexOf('if (!sessionIsVerified || !sessionMatchesVerifiedUser)');
  const remoteReadAt = sync.indexOf('fetchRemoteSnapshot(ownerId)', guardAt);

  assert.notEqual(guardAt, -1);
  assert.notEqual(remoteReadAt, -1);
  assert.ok(guardAt < remoteReadAt);
  assert.match(sync.slice(guardAt, remoteReadAt), /return false/);
  const refreshAt = sync.indexOf('ensureFreshAuth(true)');
  const retryValidationAt = sync.indexOf('verifyAuthenticatedSyncSession(refreshedSession', refreshAt);
  const retryReadAt = sync.indexOf('fetchRemoteSnapshot(ownerId)', retryValidationAt);
  assert.notEqual(retryValidationAt, -1);
  assert.notEqual(retryReadAt, -1);
  assert.ok(refreshAt < retryValidationAt && retryValidationAt < retryReadAt);
  assert.ok(sync.indexOf('const expectedAuthUserId = verifiedUserId || session?.user?.id') < refreshAt);
  assert.match(sync.slice(retryValidationAt, retryReadAt), /return false/);
  assert.match(appState, /if \(remoteSyncCompleted\)[\s\S]*?removeItem\(CACHE_KEY\(searchId\)\)[\s\S]*?else\s*\{\s*markSyncPaused\('AUTH_SESSION_UNAVAILABLE'\)/);
  const sessionValidationAt = appState.indexOf('verifyAuthenticatedSyncSession(session');
  const profileReadAt = appState.indexOf(".from('perfis')", sessionValidationAt);
  assert.notEqual(sessionValidationAt, -1);
  assert.notEqual(profileReadAt, -1);
  assert.ok(sessionValidationAt < profileReadAt);
  assert.match(appState, /restoreLocalState\('AUTH_SESSION_UNAVAILABLE'\)/);
  assert.match(appState, /addEventListener\('cm_auth_restored', onAuthRestored\)/);
  assert.match(appState, /void inFlight\.then\(retryAfterCurrent, retryAfterCurrent\)/);
});

test('startup never waits indefinitely and never bypasses the private gate on failure', () => {
  const app = readFileSync('App.tsx', 'utf8');
  const gate = readFileSync('components/AppGate.tsx', 'utf8');
  assert.match(app, /setTimeout\(\(\) => setStartupTimedOut\(true\), 30_000\)/);
  assert.ok(app.includes('window.clearTimeout(timer)'));
  assert.ok(app.includes("(!startupError || startupError === 'SESSAO_EXPIRADA')"));
  assert.ok(app.includes('loadError={startupError}'));
  assert.ok(gate.indexOf("if (loadError && loadError !== 'SESSAO_EXPIRADA')") < gate.indexOf('{children}'));
});

test('stalled read is canceled instead of keeping startup pending', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, options?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    })
  );
  const pending = assert.rejects(fetchWithRetry('https://example.invalid/read', { maxRetries: 0 }), /tempo limite/);
  t.mock.timers.tick(12_000);
  await pending;
});

test('a caller can cancel a read without an additional retry', async t => {
  const controller = new AbortController();
  const call = t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, options?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    })
  );
  const pending = assert.rejects(fetchWithRetry('https://example.invalid/read', { signal: controller.signal }), /Aborted/);
  controller.abort();
  await pending;
  assert.equal(call.mock.callCount(), 1);
});

test('financial write keeps its original cancellation signal without a new read timeout', async t => {
  const controller = new AbortController();
  const call = t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, options?: RequestInit) => {
    assert.equal(options?.signal, controller.signal);
    return new Response('ok');
  });
  const response = await fetchWithRetry('https://example.invalid/write', { method: 'POST', signal: controller.signal });
  assert.equal(response.ok, true);
  assert.equal(call.mock.callCount(), 1);
});

test('explicit password login does not reuse a stale session and defers auth listeners outside the lock', () => {
  const auth = readFileSync('features/auth/useAuth.ts', 'utf8');
  const ensure = auth.slice(auth.indexOf('const ensureAuthSession ='), auth.indexOf('const mountedRef ='));
  assert.ok(ensure.includes('supabase.auth.signInWithPassword('));
  assert.ok(!ensure.includes('getSynchronizedSession('));
  assert.ok(!ensure.includes('signOut('));
  const listener = auth.slice(auth.indexOf('supabase.auth.onAuthStateChange('), auth.indexOf('const handleLoginSuccess ='));
  assert.ok(!listener.includes('onAuthStateChange(async'));
  assert.ok(listener.indexOf('const timer = setTimeout(') < listener.indexOf('void boot()'));
  assert.ok(listener.includes('authEventTimers.forEach(timer => clearTimeout(timer))'));
  assert.ok(auth.includes('supabase.auth.getUser(authenticatedSession.access_token)'));
  assert.ok(auth.includes('if (profileError) throw profileError'));
});

test('stalled auth token exchange times out without replaying the POST', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const call = t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, options?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    })
  );
  const pending = assert.rejects(fetchWithRetry('https://example.invalid/auth/v1/token?grant_type=password', { method: 'POST' }), /Tempo limite da autenticação/);
  t.mock.timers.tick(12_000);
  await pending;
  assert.equal(call.mock.callCount(), 1);
});
