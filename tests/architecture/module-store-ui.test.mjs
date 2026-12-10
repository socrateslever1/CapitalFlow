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
  assert.match(navHub, /aria-label=\{`\$\{isInstalled \? 'Desinstalar' : 'Instalar'\} \$\{label\}`\}/);
  assert.match(navHub, /Loja de módulos/);
  assert.match(navHub, /onUninstall\(key\)/);
});

test('store actions are explicit, preserve data on uninstall, and keep SimpleCapital unavailable', () => {
  assert.match(store, /isInstalled \? 'Desinstalar' : 'Instalar'/);
  assert.match(store, /Seus dados foram preservados/);
  assert.match(store, /SimpleCapital/);
  assert.match(store, /Em preparação/);
  assert.doesNotMatch(store, /onInstall\('simplecapital'/i);
});

test('store is reachable as an application tab and wired to persisted installation state', () => {
  assert.match(app, /activeTab === 'MODULE_STORE'/);
  assert.match(app, /onInstall=\{moduleInstallations\.install\}/);
  assert.match(app, /onUninstall=\{moduleInstallations\.uninstall\}/);
});
