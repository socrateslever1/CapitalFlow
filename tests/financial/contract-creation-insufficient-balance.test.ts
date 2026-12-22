import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

// Decisão do proprietário (22/12/2026): emissão barra saldo/limite
// insuficiente — a origem nunca fica negativa ao emitir contrato.
// SQL real (PGlite) sobre as migrations v1 + v2 + a migration da barreira,
// aplicada duas vezes para provar idempotência.
test('SQL real: emissão barra saldo/limite insuficiente em todas as origens', async () => {
  const db = new PGlite();
  const id = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const user = id(1);
  const profile = id(2);
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth; create schema private;
      create function auth.uid() returns uuid language sql as $$ select '${user}'::uuid $$;
      create function public.is_platform_super_admin() returns boolean language sql as $$ select true $$;
      create function public.can_access_personal_wallet() returns boolean language sql as $$ select true $$;
      create function public.is_wallet_integration_enabled(uuid) returns boolean language sql as $$ select true $$;
      create function private.financial_actor_profile_id() returns uuid language sql as $$ select '${profile}'::uuid $$;
      create table public.perfis(id uuid primary key, user_id uuid, supervisor_id uuid, owner_profile_id uuid);
      create table public.clientes(id uuid primary key, owner_id uuid);
      create table public.fontes(id uuid primary key default gen_random_uuid(), profile_id uuid, name text, type text,
        balance numeric, is_default boolean default false, archived_at timestamptz);
      create unique index fontes_default_unica on public.fontes(profile_id) where is_default = true;
      create table public.personal_wallet_accounts(id uuid primary key, owner_user_id uuid, balance numeric,
        archived_at timestamptz, capital_source_id uuid, updated_at timestamptz);
      create table public.personal_wallet_cards(id uuid primary key, owner_user_id uuid, status text,
        credit_limit numeric, used_limit numeric);
      create table public.personal_wallet_expenses(id uuid primary key default gen_random_uuid(),
        owner_user_id uuid, card_id uuid, amount numeric);
      create table public.personal_wallet_account_operations(id uuid primary key default gen_random_uuid(),
        owner_user_id uuid, request_id uuid, operation_type text, from_account_id uuid, amount numeric,
        description text, category text, operation_date date, contract_id uuid);
      create table public.capital_source_wallet_references(source_id uuid);
      create table public.loan_card_wallet_charges(loan_id uuid, owner_user_id uuid, card_id uuid,
        expense_id uuid, source_balance_effect text);
      create table private.capital_advance_wallet_routes(transaction_id uuid, owner_user_id uuid,
        origin_kind text, origin_id uuid, mirror_source_id uuid, operation_id uuid, expense_id uuid,
        wallet_amount numeric);
      create table public.contratos(id uuid primary key, owner_id uuid, profile_id uuid, source_id uuid,
        principal numeric, status text);
      create table public.parcelas(id uuid primary key, loan_id uuid, profile_id uuid,
        numero_parcela integer, data_vencimento date, due_date date, valor_parcela numeric, amount numeric,
        scheduled_principal numeric, scheduled_interest numeric, principal_remaining numeric,
        interest_remaining numeric, late_fee_accrued numeric, status text, paid_total numeric);
      create table public.transacoes(id uuid, loan_id uuid, profile_id uuid, source_id uuid,
        date timestamptz, type text, amount numeric, principal_delta numeric, interest_delta numeric,
        late_fee_delta numeric, category text, notes text, idempotency_key text, operator_id uuid, meta jsonb);
      create function public.personal_wallet_create_expense(text, numeric, text, date, text, text, uuid, text, integer, text, text, uuid)
      returns uuid language plpgsql as $fn$
      declare v_id uuid;
      begin
        insert into public.personal_wallet_expenses(owner_user_id, card_id, amount)
        values ('${user}', $7, $2) returning id into v_id;
        update public.personal_wallet_cards set used_limit = used_limit + $2 where id = $7;
        return v_id;
      end $fn$;
      insert into public.perfis values ('${profile}', '${user}', null, null);
      insert into public.fontes values ('${id(3)}', '${profile}', 'Fonte teste', 'INDEPENDENT', 50, false, null);
      insert into public.fontes values ('${id(6)}', '${profile}', 'Fonte legada', 'INDEPENDENT', 50, false, null);
      insert into public.personal_wallet_accounts values ('${id(4)}', '${user}', 50, null, null, now());
      insert into public.personal_wallet_cards values ('${id(5)}', '${user}', 'ACTIVE', 1000, 910);
    `);
    await db.exec(readFileSync('supabase/migrations/20261129100000_contract_creation_atomic_v1.sql', 'utf8'));
    await db.exec(readFileSync('supabase/migrations/20261129190000_contract_creation_atomic_v1_default_capital.sql', 'utf8'));
    await db.exec(readFileSync('supabase/migrations/20261130000050_fix_contract_creation_v1_not_null_defaults.sql', 'utf8'));
    await db.exec(readFileSync('supabase/migrations/20261130000100_contract_creation_direct_origins_v2.sql', 'utf8'));
    const patch = readFileSync(
      'supabase/migrations/20261222140000_contract_creation_insufficient_balance_block.sql', 'utf8');
    await db.exec(patch);
    await db.exec(patch); // idempotente

    let seq = 100;
    const contract = () => {
      seq += 1;
      return {
        json: JSON.stringify({
          id: id(seq), debtor_name: 'Cliente Teste', principal: 100, interest_rate: 10,
          fine_percent: 0, daily_interest_percent: 0, start_date: '2026-12-22',
          total_to_receive: 110, status: 'ATIVO', billing_cycle: 'MONTHLY', policies_snapshot: {},
        }),
        installments: JSON.stringify([{
          id: id(seq + 500), numero_parcela: 1, due_date: '2027-01-22', amount: 110,
          scheduled_principal: 100, scheduled_interest: 10, principal_remaining: 100,
          interest_remaining: 10, late_fee_accrued: 0,
        }]),
        request: id(seq + 900),
        contractId: id(seq),
      };
    };
    const emitV2 = (kind: string, originId: string | null, cardTotal: number | null = null) => {
      const c = contract();
      return db.query(
        'select create_contract_atomic_v2($1::jsonb,$2::jsonb,$3::uuid,$4::uuid,$5,$6::uuid,$7::numeric,1)',
        [c.json, c.installments, profile, c.request, kind, originId, cardTotal],
      );
    };
    const balance = async (sql: string) =>
      Number((await db.query<{ balance: string }>(sql)).rows[0].balance);
    const contracts = async () =>
      Number((await db.query<{ n: number }>('select count(*)::int as n from contratos')).rows[0].n);

    // Capital padrão nasce zerado: barra até aportar saldo.
    await assert.rejects(emitV2('DEFAULT', null), /Saldo insuficiente na fonte de capital para emitir/);
    assert.equal(await contracts(), 0);
    // A criação da fonte padrão também reverte na recusa; aporta-se o saldo.
    await db.exec(`insert into fontes(profile_id, name, type, balance, is_default)
      values ('${profile}', 'Capital padrão', 'INDEPENDENT', 100, true)`);
    await emitV2('DEFAULT', null); // saldo igual ao principal emite
    assert.equal(await balance('select balance from fontes where is_default'), 0);

    // Fonte independente: 50 < 100 barra; 100 emite e zera.
    await assert.rejects(emitV2('SOURCE', id(3)), /Saldo insuficiente na fonte de capital para emitir/);
    await db.exec(`update fontes set balance = 100 where id = '${id(3)}'`);
    await emitV2('SOURCE', id(3));
    assert.equal(await balance(`select balance from fontes where id = '${id(3)}'`), 0);

    // Conta: 50 < 100 barra sem débito; 150 emite e debita uma vez.
    await assert.rejects(emitV2('ACCOUNT', id(4)), /Saldo insuficiente na conta para emitir/);
    assert.equal(await balance(`select balance from personal_wallet_accounts where id = '${id(4)}'`), 50);
    await db.exec(`update personal_wallet_accounts set balance = 150 where id = '${id(4)}'`);
    await emitV2('ACCOUNT', id(4));
    assert.equal(await balance(`select balance from personal_wallet_accounts where id = '${id(4)}'`), 50);
    assert.equal(Number((await db.query<{ n: number }>(
      'select count(*)::int as n from personal_wallet_account_operations')).rows[0].n), 1);

    // Cartão: disponível 90 < total 110 barra; disponível 200 emite.
    await assert.rejects(emitV2('CARD', id(5), 110), /Limite disponível do cartão insuficiente para emitir/);
    await db.exec(`update personal_wallet_cards set used_limit = 800 where id = '${id(5)}'`);
    await emitV2('CARD', id(5), 110);
    assert.equal(await balance(`select used_limit as balance from personal_wallet_cards where id = '${id(5)}'`), 910);

    // v1 legada: fonte com 50 barra; com 150 emite e debita.
    const emitV1 = () => {
      const c = contract();
      return db.query(
        'select create_contract_atomic_v1($1::jsonb,$2::jsonb,$3::uuid,$4::uuid,100,$5::uuid,false,true)',
        [JSON.stringify({
          id: c.contractId, owner_id: profile, source_id: id(6), principal: 100,
          start_date: '2026-12-22', total_to_receive: 110, status: 'ATIVO', policies_snapshot: {},
        }), c.installments, profile, id(6), c.request],
      );
    };
    await assert.rejects(emitV1(), /Saldo insuficiente na fonte de capital para emitir/);
    await db.exec(`update fontes set balance = 150 where id = '${id(6)}'`);
    await emitV1();
    assert.equal(await balance(`select balance from fontes where id = '${id(6)}'`), 50);

    // Só as 5 emissões aceitas gravaram contrato; recusas não deixam resíduo.
    assert.equal(await contracts(), 5);
  } finally {
    await db.close();
  }
});
