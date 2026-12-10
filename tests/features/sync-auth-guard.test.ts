import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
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
