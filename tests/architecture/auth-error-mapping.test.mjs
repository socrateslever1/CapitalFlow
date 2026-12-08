import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const source = fs.readFileSync('features/auth/useAuth.ts', 'utf8');

test('login não enumera e-mails não confirmados', () => {
  assert.match(source, /l2\.includes\('email not confirmed'\)\) return translate\('auth\.err\.invalidCredentials'\)/);
  assert.doesNotMatch(source, /l2\.includes\('email not confirmed'\)\) return translate\('auth\.err\.emailNotConfirmed'\)/);
});
