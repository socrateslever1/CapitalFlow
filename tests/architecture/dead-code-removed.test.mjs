import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

// Enxugamento (21/12/2026): código morto confirmado não volta sem uso real.
test('MasterScreen e SettingsPage estática foram removidos', () => {
  assert.equal(existsSync('features/master/MasterScreen.tsx'), false);
  assert.equal(existsSync('features/master'), false);
  assert.equal(existsSync('pages/SettingsPage.tsx'), false);
  const app = readFileSync('App.tsx', 'utf8');
  assert.doesNotMatch(app, /SettingsPage|MasterScreen/);
});

test('abas mortas SETTINGS e EXTRATO saíram do tipo e do i18n, com migração suave', () => {
  const types = readFileSync('types.ts', 'utf8');
  const appTab = types.match(/export type AppTab = ([^;]+);/)?.[1] ?? '';
  assert.doesNotMatch(appTab, /'SETTINGS'|'EXTRATO'/);
  assert.match(appTab, /'DOSSIER'/);
  for (const locale of ['pt-BR', 'en', 'es']) {
    const dict = readFileSync(`i18n/locales/${locale}.ts`, 'utf8');
    assert.doesNotMatch(dict, /'nav\.SETTINGS'|'nav\.EXTRATO'/);
    assert.match(dict, /'nav\.DOSSIER'/);
  }
  // Estado salvo antigo não quebra: SETTINGS abre Perfil, EXTRATO abre o Extrato real.
  const prefs = readFileSync('layout/navigationPreferences.ts', 'utf8');
  assert.match(prefs, /SETTINGS: 'PROFILE'/);
  assert.match(prefs, /EXTRATO: 'DOSSIER'/);
  const persisted = readFileSync('hooks/usePersistedTab.ts', 'utf8');
  assert.match(persisted, /SETTINGS: 'PROFILE', EXTRATO: 'DOSSIER'/);
  const app = readFileSync('App.tsx', 'utf8');
  assert.match(app, /tab === 'SETTINGS' \? 'PROFILE' : tab === 'EXTRATO' \? 'DOSSIER'/);
});
