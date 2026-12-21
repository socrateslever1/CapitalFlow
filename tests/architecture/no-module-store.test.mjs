import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

// Enxugamento (21/12/2026): a loja de módulos virou porteiro; os módulos
// são abas normais. Preferências/dados antigos não são apagados.
test('loja de módulos e NavHub foram removidos', () => {
  assert.equal(existsSync('features/modules'), false);
  assert.equal(existsSync('layout/NavHub.tsx'), false);
  assert.equal(existsSync('layout/NavHubController.tsx'), false);
  const app = readFileSync('App.tsx', 'utf8');
  assert.doesNotMatch(app, /ModuleStore|useModuleInstallations|installed\.has|walletAvailability/);
  const types = readFileSync('types.ts', 'utf8');
  assert.doesNotMatch(types.match(/export type AppTab = ([^;]+);/)?.[1] ?? '', /'MODULE_STORE'/);
});

test('Jurídico, Simulador, Carteira e Chat são abas normais no menu simples', () => {
  const menu = readFileSync('layout/AppMenu.tsx', 'utf8');
  for (const [tab, label] of [['LEGAL', 'Jurídico'], ['SIMULATOR', 'Simulador'], ['MY_WALLET', 'Minha Carteira'], ['SUPPORT', 'Chat']]) {
    assert.match(menu, new RegExp(`tab: '${tab}', label: '${label}'`));
  }
  assert.doesNotMatch(menu, /Instalar|Desinstalar|Loja/);
  const app = readFileSync('App.tsx', 'utf8');
  for (const tab of ['LEGAL', 'SIMULATOR', 'MY_WALLET', 'SUPPORT']) {
    assert.match(app, new RegExp(`activeTab === '${tab}'`));
  }
  // Carteira continua se protegendo pelo acesso do plano, sem a loja.
  const wallet = readFileSync('features/wallet/WalletModule.tsx', 'utf8');
  assert.match(wallet, /useWalletAccess/);
  assert.match(wallet, /Módulo Carteira não está ativo/);
});

test('estado salvo antigo migra e a tabela de preferências é preservada', () => {
  const prefs = readFileSync('layout/navigationPreferences.ts', 'utf8');
  assert.match(prefs, /MODULE_STORE: 'DASHBOARD'/);
  const persisted = readFileSync('hooks/usePersistedTab.ts', 'utf8');
  assert.match(persisted, /MODULE_STORE: 'DASHBOARD'/);
  // Nenhuma migration nova apaga user_module_installations nem dados do usuário.
  assert.equal(existsSync('supabase/migrations/20261210222905_user_module_installations.sql'), true);
});
