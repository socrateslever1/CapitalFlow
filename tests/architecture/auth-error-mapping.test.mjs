import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const source = fs.readFileSync('features/auth/useAuth.ts', 'utf8');

test('login não enumera e-mails não confirmados', () => {
  assert.match(source, /l2\.includes\('email not confirmed'\)\) return translate\('auth\.err\.invalidCredentials'\)/);
  assert.doesNotMatch(source, /l2\.includes\('email not confirmed'\)\) return translate\('auth\.err\.emailNotConfirmed'\)/);
});

test('falha transitória de sessão não força logout', () => {
  assert.match(source, /const isDefinitiveAuthSessionError = \(error: unknown\)/);
  assert.match(source, /if \(isDefinitiveAuthSessionError\(sessionError\)\)\s*\{[\s\S]*?supabase\.auth\.signOut/);
  assert.match(source, /refresh token not found/);
  assert.match(source, /invalid refresh token/);
});

test('falha transitória no perfil preserva a sessão local', () => {
  assert.match(source, /const isTransientAuthInfrastructureError = \(error: unknown\)/);
  assert.match(source, /if \(error\) throw error;/);
  assert.match(source, /if \(isTransientAuthInfrastructureError\(error\)\)/);
  assert.match(source, /setActiveProfileId\(cachedProfileId\)/);
  assert.match(source, /cm_auth_paused/);
  const transientBlock = source.slice(
    source.indexOf('if (isTransientAuthInfrastructureError(error))'),
    source.indexOf("localStorage.removeItem('cm_session');", source.indexOf('if (isTransientAuthInfrastructureError(error))')),
  );
  assert.doesNotMatch(transientBlock, /removeItem\('cm_session'\)/);
});

test('erro transitório de conexão não bloqueia o login nem o app autenticado', () => {
  const gate = fs.readFileSync('components/AppGate.tsx', 'utf8');
  assert.match(gate, /const isTransientConnectionError = \(error: string \| null\)/);
  assert.match(gate, /loadError !== 'SESSAO_EXPIRADA' && !transientConnectionError/);
  assert.match(gate, /Conexão com o servidor pausada/);
  assert.match(source, /setLoadError\(null\)/);
  assert.match(source, /clearLoadError/);
});
