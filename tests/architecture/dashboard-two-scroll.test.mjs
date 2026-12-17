import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const shell = readFileSync('layout/AppShell.tsx', 'utf8');
const dashboard = readFileSync('pages/DashboardPage.tsx', 'utf8');

test('desktop dashboard keeps the frame fixed while mobile/tablet keep the main scroll', () => {
  assert.match(shell, /const isDashboard = activeTab === 'DASHBOARD'/);
  assert.match(shell, /isDashboard \? 'lg:overflow-hidden lg:pb-0'/);
  assert.match(shell, /isDashboard \? 'lg:flex lg:h-full lg:min-h-0 lg:flex-col/);
  assert.match(shell, /<main[^>]*className=\{`flex min-h-0 flex-1 flex-col overflow-y-auto/);
  assert.doesNotMatch(shell, /isDashboard \? 'overflow-hidden'/);
});

test('desktop dashboard has independent contract and balance scroll regions', () => {
  const scrollRegion = 'lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pb-12';
  assert.equal(dashboard.split('data-dashboard-contracts').length - 1, 1);
  assert.equal(dashboard.split('data-dashboard-indicators').length - 1, 1);
  assert.match(dashboard, new RegExp(`data-dashboard-contracts[^\\n]*${scrollRegion}`));
  assert.match(dashboard, new RegExp(`data-dashboard-indicators[^\\n]*${scrollRegion}`));
  assert.match(dashboard, /lg:grid-rows-\[auto_minmax\(0,1fr\)\]/);
  assert.match(dashboard, /md:hidden cf-seg cf-dashboard-mobile-switch/);
});
