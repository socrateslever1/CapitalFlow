import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { advanceOriginKey, chooseAdvanceOrigin, validateAdvanceOrigin, type CapitalAdvanceOrigin } from '../../domain/finance/capitalAdvanceOrigins';

const makeOrigin = (overrides: Partial<CapitalAdvanceOrigin>): CapitalAdvanceOrigin => ({
  kind: 'SOURCE', origin_id: 'source', source_id: 'source', label: 'Fixture', institution: 'Fixture',
  logo_url: null, available: -20, selectable: true, detail: 'Saldo da fonte', ...overrides,
});
const source = makeOrigin({});
const account = makeOrigin({kind: 'ACCOUNT', origin_id: 'account', source_id: 'shared', available: 200});
const card = makeOrigin({kind: 'CARD', origin_id: 'card', source_id: 'shared', available: 50});

test('separates a bank account and card even if they share a legacy source', () => {
  assert.notEqual(advanceOriginKey(account), advanceOriginKey(card));
  assert.equal(chooseAdvanceOrigin([account, card], 'shared', 'CREDIT_CARD'), 'CARD:card');
  assert.equal(chooseAdvanceOrigin([account, card], 'shared', 'BANK_ACCOUNT_DEBIT'), 'ACCOUNT:account');
  assert.equal(chooseAdvanceOrigin([account, card], 'shared'), '');
  assert.equal(chooseAdvanceOrigin([source], 'source'), 'SOURCE:source');
});

test('validates cash, credit with costs and independent negative capital separately', () => {
  assert.equal(validateAdvanceOrigin(source, 100, 100), null);
  assert.equal(validateAdvanceOrigin(account, 200, 200), null);
  assert.ok(validateAdvanceOrigin(account, 200.01, 200.01));
  assert.equal(validateAdvanceOrigin(card, 40, 45), null);
  assert.ok(validateAdvanceOrigin(card, 50, 50.01));
  assert.ok(validateAdvanceOrigin(card, 40, 30));
  assert.ok(validateAdvanceOrigin(card, NaN, 45));
  assert.ok(validateAdvanceOrigin({...card, selectable: false}, 40, 40));
  assert.ok(validateAdvanceOrigin({...card, available: null}, 40, 40));
  assert.ok(validateAdvanceOrigin(source, 1.001, 1.001));
});

test('new advance uses one server mutation and routes reversal through the original origin', () => {
  const service = readFileSync('services/contracts.service.ts', 'utf8');
  const advance = service.slice(service.indexOf('async addAporte'), service.indexOf('async markAsBilled'));
  assert.match(advance, /rpc\('process_wallet_capital_advance_v1'/);
  assert.equal((advance.match(/supabase\.rpc\(/g) || []).length, 1);
  assert.match(advance, /data\?\.success !== true/);
  const modal = readFileSync('components/modals/NewAporteModal.tsx','utf8');
  assert.match(modal, /<BankLogo/);
  assert.match(modal, /listAporteOrigins/);
  assert.match(modal, /validateAdvanceOrigin/);
  const sql = readFileSync('supabase/migrations/20261128223029_wallet_routed_capital_advance_v1.sql','utf8');
  assert.match(sql, /v_kind='SOURCE' then\s+update public\.fontes/);
  assert.match(sql, /personal_wallet_create_expense/);
  assert.match(sql, /private\.capital_advance_wallet_routes/);
  assert.match(sql, /revoke all on function public\.process_wallet_capital_advance_v1\([^)]*\) from public,anon/);
});
