import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const overview = readFileSync('features/wallet/pages/WalletOverviewPage.tsx','utf8');
const summary = readFileSync('features/wallet/components/WalletOverviewSummary.tsx','utf8');
const shell = readFileSync('layout/AppShell.tsx','utf8');
test('overview uses independent summary and the canonical wallet snapshot',()=>{
  assert.match(overview,/walletRepository\.loadOverview\(\{ force: true \}\)/);
  // O cálculo do saldo do mês fica no domínio por mês, usado pela Visão geral.
  assert.match(overview,/buildWalletMonthProjection/);
  assert.match(readFileSync(new URL('../../features/wallet/domain/walletMonthView.ts', import.meta.url),'utf8'),/calculateWalletBalance/);
  assert.match(overview,/getCreditSummary/);
  assert.match(overview,/Sobra prevista após compromissos/);
  for(const label of ['Contas','Cartões','Balanço de','Compromissos próximos']) assert.ok((overview+summary).includes(label),label);
  for(const route of ["onNavigate('contas')","onNavigate('cartoes')"]) assert.ok(summary.includes(route),route);
  assert.ok(overview.includes("go('dividas')"));
  assert.doesNotMatch(overview,/<BankStack/);
  assert.doesNotMatch(overview,/<PersonalWalletPage/);
  assert.doesNotMatch(overview,/Lembretes de fatura e contas/);
  assert.match(overview,/addEventListener\('capitalflow:wallet-updated'/);
  assert.match(overview,/removeEventListener\('capitalflow:wallet-updated'/);
});
test('wallet navigation does not display global FAB overlay',()=>{
  assert.match(shell,/walletModuleRoute/);
  assert.match(shell,/!isSupportOpen && !walletModuleRoute/);
});
