import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('SQL real: emissão, replay e rollback por falha de parcela', async () => {
  const db = new PGlite();
  const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  try {
    await db.exec(`
      create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql as $$ select '${id(1)}'::uuid $$;
      create function is_platform_super_admin() returns boolean language sql as $$ select true $$;
      create table perfis(id uuid primary key, user_id uuid, supervisor_id uuid, owner_profile_id uuid);
      create table fontes(id uuid primary key, profile_id uuid, balance numeric, archived_at timestamptz);
      create table contratos(id uuid primary key, owner_id uuid, source_id uuid, principal numeric);
      create table parcelas(id uuid primary key, loan_id uuid, profile_id uuid,
        numero_parcela integer not null, data_vencimento date, due_date date,
        valor_parcela numeric, amount numeric check(amount > 0), scheduled_principal numeric,
        scheduled_interest numeric, principal_remaining numeric, interest_remaining numeric,
        late_fee_accrued numeric, status text, paid_total numeric);
      create table transacoes(id uuid, loan_id uuid, profile_id uuid, source_id uuid,
        date timestamptz, type text, amount numeric, principal_delta numeric,
        interest_delta numeric, late_fee_delta numeric, category text, notes text, idempotency_key uuid);
      insert into perfis values ('${id(2)}','${id(1)}',null,null);
      insert into fontes values ('${id(3)}','${id(2)}',500,null);
    `);
    await db.exec(readFileSync('supabase/migrations/20261129100000_contract_creation_atomic_v1.sql', 'utf8'));
    const emit = (n: number, amount = 100) => db.query(`select create_contract_atomic_v1($1::jsonb,$2::jsonb,$3::uuid,$4::uuid,100,$5::uuid,false,true)`, [
      JSON.stringify({id:id(n),owner_id:id(2),source_id:id(3),principal:100}),
      JSON.stringify([{id:id(n+10),numero_parcela:1,amount,due_date:'2026-12-01'}]), id(2),id(3),id(n+20),
    ]);
    await emit(4); await emit(4);
    assert.equal(Number((await db.query<{ balance: string | number }>('select balance from fontes')).rows[0].balance), 400);
    assert.equal((await db.query<{ n: number }>('select count(*)::int as n from transacoes')).rows[0].n, 1);
    await assert.rejects(emit(5, -1));
    assert.equal((await db.query<{ n: number }>('select count(*)::int as n from contratos')).rows[0].n, 1);
    assert.equal(Number((await db.query<{ balance: string | number }>('select balance from fontes')).rows[0].balance), 400);
  } finally { await db.close(); }
});
