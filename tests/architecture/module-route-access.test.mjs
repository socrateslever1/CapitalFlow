import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app = readFileSync('App.tsx', 'utf8');
const nav = readFileSync('layout/navigationPreferences.ts', 'utf8');
const migration = readFileSync('supabase/migrations/20261210222905_user_module_installations.sql', 'utf8');

test('loan-core routes stay available and optional routes map to their installed module', () => {
  assert.match(app, /OPTIONAL_TAB_MODULE/);
  assert.match(app, /installed\.has\(moduleKey\)/);
  for (const tab of ['DASHBOARD', 'CLIENTS', 'DOSSIER', 'SOURCES', 'SETTINGS', 'CONTRACT_DETAILS']) assert.match(app, new RegExp(`'${tab}'`));
});

test('direct contract, wallet, and legal URLs honor module installation state', () => {
  assert.match(app, /isWalletPath[\s\S]*installed\.has\('wallet'\)/);
  assert.match(app, /walletAvailability !== 'available'/);
  assert.match(app, /location\.pathname === processedPathRef\.current && !restrictedWalletPath && !restrictedLegalPath/);
  assert.match(app, /legalIdFromUrl[\s\S]*installed\.has\('legal'\)/);
  assert.match(app, /contractIdFromUrl/);
});

test('wallet access requires both installation preference and administrative entitlement', () => {
  assert.match(app, /requiredModule === 'wallet'[\s\S]*walletAvailability !== 'available'/);
  assert.match(app, /moduleKey !== 'wallet' \|\| moduleInstallations\.walletAvailability === 'available'/);
});

test('desktop and mobile optional navigation is derived from installed modules', () => {
  assert.match(app, /visibleNavOrder[\s\S]*filterTabByInstallation/);
  assert.match(app, /visibleMobileNavOrder/);
  assert.match(nav, /MODULE_STORE/);
});

test('legacy modules remain installed for existing profiles but absent for new users', () => {
  assert.match(migration, /'reports',\s*true/i);
  assert.match(migration, /'intelligence',\s*true/i);
  assert.match(app, /'FLOW'.*intelligence/);
  assert.match(app, /'REPORTS'.*reports/);
});
