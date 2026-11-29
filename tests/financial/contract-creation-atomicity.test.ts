import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const migration = readFileSync(
  'supabase/migrations/20261129100000_contract_creation_atomic_v1.sql',
  'utf8',
);
const service = readFileSync('services/contracts.service.ts', 'utf8');

test('a criação de contrato usa uma RPC idempotente e transacional', () => {
  assert.match(service, /create_contract_atomic_v1/);
  assert.doesNotMatch(service, /from\('contratos'\)\.insert/);
  assert.doesNotMatch(service, /from\('parcelas'\)\.insert/);
});

test('a RPC atômica cobre contrato, parcelas, fonte, transação e cartão', () => {
  assert.match(migration, /create or replace function public\.create_contract_atomic_v1/);
  assert.match(migration, /p_request_id uuid/);
  assert.match(migration, /contract_creation_requests/);
  assert.match(migration, /v_contract\.owner_id is distinct from p_profile_id/);
  assert.match(migration, /v_contract\.source_id is distinct from p_source_id/);
  assert.match(migration, /v_fingerprint/);
  assert.match(migration, /p_card_funded and not public\.is_platform_super_admin/);
  assert.match(migration, /funding_payment_method/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /insert into public\.contratos/);
  assert.match(migration, /insert into public\.parcelas/);
  assert.match(migration, /update public\.fontes/);
  assert.match(migration, /finalize_card_funded_loan_v1/);
  assert.match(migration, /idempotency_key/);
  assert.match(migration, /grant execute on function public\.create_contract_atomic_v1/);
});

test('a emissão sem origem usa Capital padrão por perfil e não aceita JSON sensível arbitrário', () => {
  const migration = readFileSync(
    'supabase/migrations/20261129190000_contract_creation_atomic_v1_default_capital.sql',
    'utf8',
  );
  assert.match(migration, /add column if not exists is_default boolean/);
  assert.match(migration, /unique index if not exists fontes_one_default_per_profile_uidx/);
  assert.match(migration, /on conflict \(profile_id\) where is_default = true/);
  assert.match(migration, /'Capital padrão'/);
  assert.match(migration, /jsonb_populate_record\(null::public\.contratos, jsonb_build_object/);
  assert.match(migration, /'owner_id', p_profile_id/);
  assert.match(migration, /'source_id', v_source_id/);
  assert.match(migration, /Não atribui contratos históricos|não atribui contratos históricos/i);
  assert.doesNotMatch(migration, /insert into public\.contratos select jsonb_populate_record/);
});
