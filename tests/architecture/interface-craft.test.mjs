import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const header = readFileSync('layout/HeaderBar.tsx', 'utf8');
const overview = readFileSync('features/wallet/pages/WalletOverviewPage.tsx', 'utf8');

test('chrome compartilhado mantém estados ativos sólidos e metadados legíveis', () => {
  assert.doesNotMatch(header, /from-indigo-600|to-violet-700|linear-gradient\(135deg/);
  assert.doesNotMatch(header, /shadow-\[0_0_20px|0_0_30px_rgba/);
  assert.doesNotMatch(header, /boxShadow:/);
  assert.doesNotMatch(header, /text-\[(?:7|8|9)px\]|animate-pulse|id="user-greeting"/);
  assert.match(header, /text-xs font-medium transition-colors flex items-center/);
  assert.match(header, /backgroundColor: isActive \? primaryColor : 'transparent'/);
  assert.match(header, /alertBadgeCount > 99 \? '99\+' : alertBadgeCount/);
});

test('Visão geral oferece recuperação repetível e respeita movimento reduzido', () => {
  assert.equal((overview.match(/onClick=\{\(\) => void retry\(\)\}/g) || []).length, 2);
  assert.match(overview, /disabled=\{refreshing\}/);
  assert.match(overview, /Atualizando…/);
  assert.match(overview, /motion-reduce:animate-none/);
});
