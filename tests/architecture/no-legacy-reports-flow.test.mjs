import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

// Enxugamento (21/12/2026): relatórios legados duplicados e FLOW saíram;
// ficam o Extrato real (DOSSIER), o balanço mensal do Painel e o relatório da Carteira.
test('REPORTS e FLOW foram removidos do tipo, i18n e navegação', () => {
  assert.equal(existsSync('features/reports/pages/ReportsPage.tsx'), false);
  assert.equal(existsSync('features/reports/components/OverdueList.tsx'), false);
  assert.equal(existsSync('components/modals/FlowModal.tsx'), false);
  assert.equal(existsSync('features/finance/extrato'), false);
  const types = readFileSync('types.ts', 'utf8');
  assert.doesNotMatch(types.match(/export type AppTab = ([^;]+);/)?.[1] ?? '', /'REPORTS'|'FLOW'/);
  for (const locale of ['pt-BR', 'en', 'es']) {
    assert.doesNotMatch(readFileSync(`i18n/locales/${locale}.ts`, 'utf8'), /'nav\.REPORTS'|'nav\.FLOW'/);
  }
  const app = readFileSync('App.tsx', 'utf8');
  assert.doesNotMatch(app, /ReportsPage|FlowModal|onOpenReports/);
  assert.match(app, /tab === 'REPORTS' \|\| tab === 'FLOW' \? 'DOSSIER'/);
});

test('Extrato, balanço mensal do Painel e relatório da Carteira permanecem', () => {
  const app = readFileSync('App.tsx', 'utf8');
  assert.match(app, /activeTab === 'DOSSIER'/);
  assert.match(app, /FinancialStatementPage/);
  const dashboard = readFileSync('pages/DashboardPage.tsx', 'utf8');
  assert.match(dashboard, /<MonthlyBalanceReport/);
  assert.equal(existsSync('features/wallet/pages/WalletReportPage.tsx'), true);
  const prefs = readFileSync('layout/navigationPreferences.ts', 'utf8');
  assert.match(prefs, /REPORTS: 'DOSSIER'/);
  assert.match(prefs, /FLOW: 'DOSSIER'/);
});
