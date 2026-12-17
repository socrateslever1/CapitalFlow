import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const appShell = readFileSync('layout/AppShell.tsx', 'utf8');
const dashboard = readFileSync('pages/DashboardPage.tsx', 'utf8');

test('AppShell trava rolagem geral no desktop para DASHBOARD preservando mobile', () => {
  assert.match(appShell, /const isDashboard = activeTab === 'DASHBOARD' && !walletModuleRoute/);
  assert.match(appShell, /lg:overflow-hidden lg:pb-0/);
  assert.match(appShell, /lg:\[&>\.cf-page-enter\]:flex lg:\[&>\.cf-page-enter\]:min-h-0 lg:\[&>\.cf-page-enter\]:flex-1 lg:\[&>\.cf-page-enter\]:flex-col/);
  assert.match(appShell, /PullToRefreshIndicator/);
  assert.match(appShell, /overflow-y-auto touch-pan-y/);
});

test('DashboardPage mantém cabeçalhos fixos e dois scrolls independentes no desktop (lg:)', () => {
  assert.match(dashboard, /lg:grid-rows-\[auto_minmax\(0,1fr\)\]/);
  assert.match(dashboard, /data-dashboard-filters[^>]*lg:col-start-1 lg:row-start-1/);
  assert.match(dashboard, /data-dashboard-indicator-heading[^>]*lg:col-start-2 lg:row-start-1/);
  assert.match(dashboard, /data-dashboard-contracts[^>]*lg:col-start-1 lg:row-start-2[^>]*lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain/);
  assert.match(dashboard, /data-dashboard-indicators[^>]*lg:col-start-2 lg:row-start-2[^>]*lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain/);
  assert.match(dashboard, /cf-dashboard-mobile-switch/);
});
