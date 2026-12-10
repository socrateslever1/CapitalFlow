import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const migrationPath = 'supabase/migrations/20261210222905_user_module_installations.sql';
const migration = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : '';

test('migration creates per-user install preferences with a bounded module key and unique pair', () => {
  assert.match(migration, /create table if not exists public\.user_module_installations/i);
  assert.match(migration, /user_id uuid not null references auth\.users\(id\) on delete cascade/i);
  assert.match(migration, /primary key\s*\(\s*user_id\s*,\s*module_key\s*\)/i);
  assert.match(migration, /module_key\s+text\s+not null[^;]*check/i);
  for (const key of ['legal', 'simulator', 'wallet', 'chat', 'reports', 'intelligence']) assert.match(migration, new RegExp(`'${key}'`));
  assert.doesNotMatch(migration, /'simplecapital'/i);
});

test('RLS and grants limit every preference row to its authenticated owner', () => {
  assert.match(migration, /alter table public\.user_module_installations enable row level security/i);
  assert.match(migration, /for select to authenticated\s+using\s*\(\s*\(select auth\.uid\(\)\)\s*=\s*user_id\s*\)/i);
  assert.match(migration, /for insert to authenticated\s+with check\s*\(\s*\(select auth\.uid\(\)\)\s*=\s*user_id\s*\)/i);
  assert.match(migration, /for update to authenticated\s+using\s*\(\s*\(select auth\.uid\(\)\)\s*=\s*user_id\s*\)\s*with check\s*\(\s*\(select auth\.uid\(\)\)\s*=\s*user_id\s*\)/i);
  assert.match(migration, /for delete to authenticated\s+using\s*\(\s*\(select auth\.uid\(\)\)\s*=\s*user_id\s*\)/i);
  assert.match(migration, /revoke all on table public\.user_module_installations from anon, public/i);
  assert.match(migration, /grant select, insert, update, delete on table public\.user_module_installations to authenticated/i);
});

test('backfill preserves current optional modules and honors an explicit Wallet denial', () => {
  assert.match(migration, /insert into public\.user_module_installations/i);
  assert.match(migration, /from auth\.users/i);
  assert.match(migration, /'legal'::text as module_key,\s*true as installed/i);
  assert.match(migration, /select u\.id,\s*'simulator',\s*true/i);
  assert.match(migration, /select u\.id,\s*'chat',\s*true/i);
  assert.match(migration, /select u\.id,\s*'reports',\s*true/i);
  assert.match(migration, /select u\.id,\s*'intelligence',\s*true/i);
  assert.match(migration, /left join public\.user_modulos/i);
  assert.match(migration, /'wallet'\s*,\s*coalesce\(\s*um\.ativo\s*,\s*true\s*\)/i);
  assert.match(migration, /on conflict\s*\(\s*user_id\s*,\s*module_key\s*\)\s*do nothing/i);
});

test('migration does not change entitlements, financial rows, or existing wallet RPCs', () => {
  assert.doesNotMatch(migration, /\b(update|delete\s+from|insert\s+into)\s+public\.user_modulos\b/i);
  assert.doesNotMatch(migration, /\b(update|delete\s+from|insert\s+into)\s+public\.(?:contratos|parcelas|transacoes|personal_wallet_[a-z_]+)\b/i);
  assert.doesNotMatch(migration, /create\s+or\s+replace\s+function\s+public\./i);
  assert.match(migration, /begin\s*;/i);
  assert.match(migration, /commit\s*;/i);
});
