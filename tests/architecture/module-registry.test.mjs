import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const registry = readFileSync('features/modules/moduleRegistry.ts', 'utf8');
const service = readFileSync('features/modules/moduleInstallations.service.ts', 'utf8');
const hook = readFileSync('features/modules/useModuleInstallations.ts', 'utf8');
const page = readFileSync('features/modules/ModuleStorePage.tsx', 'utf8');

test('registry contains only the four approved optional modules and maps each to its app tab', () => {
  for (const [key, tab] of [['legal', 'LEGAL'], ['simulator', 'SIMULATOR'], ['wallet', 'MY_WALLET'], ['chat', 'SUPPORT']]) {
    assert.match(registry, new RegExp(`key: '${key}'[^}]*tab: '${tab}'`));
  }
  assert.match(registry, /LEGAL_DOCUMENT_EDITOR:\s*'legal'/);
  assert.doesNotMatch(registry, /simplecapital/i);
  assert.match(registry, /REPORTS:\s*'reports'/);
  assert.match(registry, /FLOW:\s*'intelligence'/);
});

test('preference service uses authenticated identity and does not write entitlements', () => {
  assert.match(service, /supabase\.auth\.getUser\(\)/);
  assert.match(service, /from\('user_module_installations'\)/);
  assert.match(service, /user_id:\s*user\.id/);
  assert.match(service, /walletRepository\.getAccess\(userId\)/);
  assert.doesNotMatch(service, /from\('user_modulos'\)\.upsert|profile_feature_access/);
});

test('hook fails closed, confirms writes before state changes, and refreshes on focus/auth changes', () => {
  assert.match(hook, /setInstalled\(new Set\(\)\)/);
  assert.match(hook, /await moduleInstallationsService\.setOwnModuleInstalled\(key, value\)[\s\S]*?setInstalled\(/);
  assert.match(hook, /onAuthStateChange/);
  assert.match(hook, /authGeneration\.current \+= 1/);
  assert.match(hook, /setOwnerUserId\(null\)/);
  assert.match(hook, /addEventListener\('focus'/);
});

test('falha transitória de refresh preserva módulos já verificados', () => {
  assert.match(hook, /String\(event\) === 'TOKEN_REFRESH_FAILED'/);
  assert.match(hook, /módulos verificados foram preservados/);
  const start = hook.indexOf("String(event) === 'TOKEN_REFRESH_FAILED'");
  const end = hook.indexOf('const nextOwner', start);
  assert.doesNotMatch(hook.slice(start, end), /setInstalled\(new Set\(\)\)/);
});

test('loja não apresenta zero como se o estado desconhecido estivesse confirmado', () => {
  assert.match(page, /Estado não verificado/);
  assert.match(page, /error && installed\.size === 0/);
});
