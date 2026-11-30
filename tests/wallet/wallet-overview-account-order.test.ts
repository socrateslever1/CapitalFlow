import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';

test('visão geral mostra as 4 contas de maior saldo: ordena antes de cortar', () => {
  const source = fs.readFileSync('features/wallet/components/WalletOverviewSummary.tsx', 'utf8');
  assert.match(source, /const topAccounts = React\.useMemo\(\(\) => \[\.\.\.accounts\]\.sort/);
  assert.match(source, /\.slice\(0, 4\), \[accounts\]\)/);
  assert.match(source, /accounts=\{topAccounts\}/);
  assert.doesNotMatch(source, /accounts=\{accounts\.slice/);
});
