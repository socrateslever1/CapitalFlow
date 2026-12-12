import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const navHub = readFileSync('layout/NavHub.tsx', 'utf8');
const store = readFileSync('features/modules/ModuleStorePage.tsx', 'utf8');
const app = readFileSync('App.tsx', 'utf8');

test('module menu uses its own title and modular icon instead of the app brand', () => {
  assert.match(navHub, /<Blocks size=\{18\}/);
  assert.match(navHub, /<p className="text-sm font-semibold text-white">Módulos<\/p>/);
  assert.doesNotMatch(navHub, /<p className="text-sm font-semibold text-white">CapitalFlow<\/p>/);
});

test('each module row exposes an install or uninstall action beside navigation', () => {
  assert.match(navHub, /aria-label=\{walletBlocked \?/);
  assert.match(navHub, /'Desinstalar' : 'Instalar'/);
  assert.match(navHub, /Loja de módulos/);
  assert.match(navHub, /onUninstall\(key\)/);
});

test('store actions are explicit, preserve data on uninstall, and keep SimpleCapital unavailable', () => {
  assert.match(store, /isInstalled \? 'Desinstalar' : 'Instalar'/);
  assert.match(store, /Seus dados foram preservados/);
  assert.match(store, /SimpleCapital/);
  assert.match(store, /Em preparação/);
  assert.match(store, /Acesso não liberado/);
  assert.match(store, /Verificar acesso/);
  assert.doesNotMatch(store, /onInstall\('simplecapital'/i);
});

test('store is reachable as an application tab and wired to persisted installation state', () => {
  assert.match(app, /activeTab === 'MODULE_STORE'/);
  assert.match(app, /onInstall=\{moduleInstallations\.install\}/);
  assert.match(app, /onUninstall=\{moduleInstallations\.uninstall\}/);
});

test('wallet requires verified entitlement and unknown access links to its verification action', () => {
  assert.match(app, /walletAvailability === 'available'/);
  assert.match(navHub, /canNavigate = isInstalled && \(key !== 'wallet' \|\| walletAvailability === 'available'\)/);
  assert.match(navHub, /walletNeedsVerification \? onOpenStore\(\)/);
  assert.match(store, /Acesso não liberado pelo administrador/);
});

test('module store keeps compact inline actions on mobile and does not overlay the list', () => {
  const shell = readFileSync('layout/AppShell.tsx', 'utf8');
  assert.match(store, /grid-cols-\[2\.5rem_minmax\(0,1fr\)_auto\]/);
  assert.doesNotMatch(store, /flex-col gap-4 py-4 sm:flex-row/);
  assert.match(store, /min-h-11/);
  assert.match(store, /disabled=\{loading \|\| pending \|\| denied\}/);
  assert.match(shell, /const isModuleStore = activeTab === 'MODULE_STORE'/);
  assert.match(shell, /!walletModuleRoute && !isModuleStore/);
  assert.match(shell, /FLUX_ASSISTANT_ENABLED && !isModuleStore/);
});
