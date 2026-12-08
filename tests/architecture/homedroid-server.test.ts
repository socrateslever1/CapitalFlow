import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveServerConfig } from '../../lib/serverConfig';

const anon = 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({role:'anon'})).toString('base64url') + '.signature';
const service = 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url') + '.signature';

test('server builds reject missing settings and all public cloud backends', () => {
  for (const url of ['', 'https://project.supabase.co', 'https://public.example.com', 'http://192.168.1.2:54321', 'http://127.0.0.1.evil.test', 'https://user:pass@127.0.0.1']) {
    assert.throws(() => resolveServerConfig(url, anon));
  }
});
test('only explicit public keys are accepted', () => {
  assert.throws(() => resolveServerConfig('http://127.0.0.1:54321', service));
  assert.throws(() => resolveServerConfig('http://127.0.0.1:54321', 'sb_secret_example'));
  assert.throws(() => resolveServerConfig('http://127.0.0.1:54321', ''));
  assert.equal(resolveServerConfig('http://127.0.0.1:54321', anon).key, anon);
  assert.equal(resolveServerConfig('https://server.local', 'sb_publishable_12345678901234567890').url, 'https://server.local');
});
test('server authentication storage is separate for each backend', () => {
  const a = resolveServerConfig('http://127.0.0.1:54321', anon);
  const b = resolveServerConfig('https://server.local', anon);
  assert.notEqual(a.storageKey, b.storageKey);
  assert.notEqual(a.storageKey, 'cm_supabase_auth');
});
