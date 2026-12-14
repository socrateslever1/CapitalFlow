import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

/**
 * SQL real da migration do prazo extra sobre schema minimo.
 * As RPCs de condicao sao stubs fieis ao contrato real:
 * set_installment_payment_offer_v4 fotografa base + encargos acumulados
 * como valor da condicao SETTLEMENT com a validade recebida;
 * cancel_installment_payment_offer marca CANCELLED.
 */
test('prazo extra: concessao, congelamento, alteracao, cancelamento e idempotencia', async () => {
  const db = new PGlite();
  const id = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const owner = id(2);
  const loan = id(10);
  const inst1 = id(11);
  const inst2 = id(12);
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema private;
      create table public.test_auth(uid uuid);
      insert into public.test_auth values ('${id(1)}');
      create function auth.uid() returns uuid language sql as $$ select uid from public.test_auth limit 1 $$;
      create table public.perfis(
        id uuid primary key, user_id uuid, supervisor_id uuid, owner_profile_id uuid);
      create table public.contratos(
        id uuid primary key, profile_id uuid, owner_id uuid, status text,
        is_archived boolean not null default false, acordo_ativo_id uuid,
        capital_only_recovery boolean not null default false);
      create table public.parcelas(
        id uuid primary key, loan_id uuid, status text,
        principal_remaining numeric, interest_remaining numeric, late_fee_accrued numeric,
        payment_offer_status text, payment_offer_type text,
        payment_offer_agreed_date date, payment_offer_valid_until date,
        payment_offer_amount numeric, payment_offer_note text, payment_offer_updated_at timestamptz);
      create function private.financial_actor_profile_id() returns uuid
        language sql stable security definer set search_path = '' as $$
          select p.id from public.perfis p where p.user_id = (select auth.uid()) limit 1 $$;
      create function private.financial_actor_can_access(p_profile_id uuid) returns boolean
        language sql stable security definer set search_path = '' as $$
          select exists (select 1 from public.perfis actor
            where actor.user_id = (select auth.uid()) and actor.id = p_profile_id) $$;
      create function public.set_installment_payment_offer_v4(
        p_loan_id uuid, p_installment_id uuid, p_agreed_date date, p_valid_until date,
        p_discount_percent numeric default 0, p_discount_value numeric default 0,
        p_waive_fine boolean default false, p_waive_daily_interest boolean default false,
        p_note text default null, p_offer_type text default 'SETTLEMENT')
      returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
      declare v_amount numeric;
      begin
        select round(greatest(coalesce(principal_remaining,0),0)
          + greatest(coalesce(interest_remaining,0),0)
          + greatest(coalesce(late_fee_accrued,0),0), 2)
        into v_amount from public.parcelas
        where id = p_installment_id and loan_id = p_loan_id;
        update public.parcelas set
          payment_offer_status = 'ACTIVE', payment_offer_type = p_offer_type,
          payment_offer_agreed_date = p_agreed_date,
          payment_offer_valid_until = p_valid_until,
          payment_offer_amount = v_amount, payment_offer_note = p_note,
          payment_offer_updated_at = now()
        where id = p_installment_id and loan_id = p_loan_id;
        return jsonb_build_object('success', true, 'offered_amount', v_amount);
      end $$;
      create function public.cancel_installment_payment_offer(
        p_loan_id uuid, p_installment_id uuid, p_reason text default null)
      returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
      begin
        update public.parcelas set payment_offer_status = 'CANCELLED',
          payment_offer_updated_at = now()
        where id = p_installment_id and loan_id = p_loan_id
          and payment_offer_status = 'ACTIVE';
        return jsonb_build_object('success', true, 'status', 'CANCELLED');
      end $$;
      insert into public.perfis values ('${owner}', '${id(1)}', null, null);
      insert into public.contratos (id, profile_id, status)
        values ('${loan}', '${owner}', 'ATIVO');
      insert into public.parcelas values
        ('${inst1}', '${loan}', 'PENDING', 1000, 100, 50, null, null, null, null, null, null, null),
        ('${inst2}', '${loan}', 'PENDING', 500, 50, 0, null, null, null, null, null, null, null);
      -- Tabela de historico pre-existente com escrita concedida (default
      -- privileges): a migration precisa revogar antes do GRANT SELECT.
      create table public.contract_extra_term_history (
        id uuid primary key default gen_random_uuid(),
        profile_id uuid not null references public.perfis(id) on delete cascade,
        loan_id uuid not null references public.contratos(id) on delete cascade,
        action text not null check (action in ('SET', 'UPDATED', 'CANCELLED')),
        until_date date, freeze_enabled boolean not null default false,
        frozen_amount numeric(14,2), note text,
        actor_profile_id uuid references public.perfis(id) on delete set null,
        request_id uuid, metadata jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now());
      grant insert, update, delete on public.contract_extra_term_history to authenticated, anon;
    `);

    const migration = readFileSync(
      'supabase/migrations/20261214120000_contract_extra_term.sql', 'utf8');
    await db.exec(migration);
    // Idempotente: rodar de novo nao quebra nem duplica.
    await db.exec(migration);

    const grants = (await db.query<any>(
      `select has_table_privilege('authenticated', 'public.contract_extra_term_history', 'insert') as auth_insert,
              has_table_privilege('authenticated', 'public.contract_extra_term_history', 'select') as auth_select,
              has_table_privilege('anon', 'public.contract_extra_term_history', 'select') as anon_select`)).rows[0];
    assert.deepEqual(grants, { auth_insert: false, auth_select: true, anon_select: false });

    const today = (await db.query<{ d: string }>(
      `select (now() at time zone 'America/Manaus')::date::text as d`)).rows[0].d;
    const shift = (days: number) => {
      const date = new Date(`${today}T12:00:00Z`);
      date.setUTCDate(date.getUTCDate() + days);
      return date.toISOString().slice(0, 10);
    };
    const set = (until: string, freeze: boolean, request: string) => db.query<{ r: any }>(
      `select public.set_contract_extra_term_v1($1::uuid, $2::date, $3::boolean, $4::text, $5::uuid) as r`,
      [loan, until, freeze, 'cliente pediu prazo', request]);
    const contract = async () => (await db.query<any>(
      `select prazo_extra_ate::text as ate, prazo_extra_congelar as congelar,
              prazo_extra_valor_congelado::float8 as valor, prazo_extra_nota as nota
       from public.contratos where id = $1`, [loan])).rows[0];
    const offers = async () => (await db.query<any>(
      `select payment_offer_status as status, payment_offer_valid_until::text as valid_until,
              payment_offer_amount::float8 as amount
       from public.parcelas where loan_id = $1 order by principal_remaining desc`, [loan])).rows;

    // 1) Sem congelar: nenhum calculo muda, nenhuma condicao e criada.
    const plain = (await set(shift(20), false, id(100))).rows[0].r;
    assert.equal(plain.prazo_extra_congelar, false);
    assert.equal(plain.prazo_extra_valor_congelado, null);
    assert.deepEqual(await contract(), {
      ate: shift(20), congelar: false, valor: null, nota: 'cliente pediu prazo',
    });
    assert.deepEqual((await offers()).map((o: any) => o.status), [null, null]);

    // Replay idempotente com o mesmo request_id nao grava de novo.
    const replay = (await set(shift(20), false, id(100))).rows[0].r;
    assert.equal(replay.already_processed, true);
    assert.equal(
      (await db.query<{ n: number }>(
        `select count(*)::int as n from public.contract_extra_term_history`)).rows[0].n,
      1,
    );

    // 2) Congelar: fotografa o total devido (1150 + 550) e trava por parcela.
    const frozen = (await set(shift(30), true, id(101))).rows[0].r;
    assert.equal(Number(frozen.prazo_extra_valor_congelado), 1700);
    assert.deepEqual(await offers(), [
      { status: 'ACTIVE', valid_until: shift(30), amount: 1150 },
      { status: 'ACTIVE', valid_until: shift(30), amount: 550 },
    ]);

    // 3) Alterar a data mantendo o congelamento nao recalcula o valor,
    //    mesmo se os encargos acumulados crescerem no banco.
    await db.exec(`update public.parcelas set late_fee_accrued = 999 where id = '${inst1}'`);
    const extended = (await set(shift(45), true, id(102))).rows[0].r;
    assert.equal(Number(extended.prazo_extra_valor_congelado), 1700);
    assert.deepEqual((await offers()).map((o: any) => [o.valid_until, o.amount]), [
      [shift(45), 1150],
      [shift(45), 550],
    ]);

    // 4) Descongelar cancela as condicoes do prazo e limpa o valor.
    const unfrozen = (await set(shift(45), false, id(103))).rows[0].r;
    assert.equal(unfrozen.prazo_extra_valor_congelado, null);
    assert.deepEqual((await offers()).map((o: any) => o.status), ['CANCELLED', 'CANCELLED']);

    // 5) Cancelar limpa os campos e e idempotente.
    const cancelled = (await db.query<{ r: any }>(
      `select public.cancel_contract_extra_term_v1($1::uuid, $2::text, $3::uuid) as r`,
      [loan, 'cliente pagou', id(104)])).rows[0].r;
    assert.equal(cancelled.prazo_extra_ate, null);
    assert.deepEqual(await contract(), { ate: null, congelar: false, valor: null, nota: null });
    const cancelledAgain = (await db.query<{ r: any }>(
      `select public.cancel_contract_extra_term_v1($1::uuid, null, $2::uuid) as r`,
      [loan, id(105)])).rows[0].r;
    assert.equal(cancelledAgain.already_processed, true);

    // Historico completo no banco: SET, UPDATED x3, CANCELLED.
    const actions = (await db.query<{ action: string }>(
      `select action from public.contract_extra_term_history order by created_at, id`))
      .rows.map((row) => row.action).sort();
    assert.deepEqual(actions, ['CANCELLED', 'SET', 'UPDATED', 'UPDATED', 'UPDATED']);

    // 6) Validacoes: data passada, nota longa, arquivado, acordo com congelamento.
    await assert.rejects(set(shift(-1), false, id(106)), /hoje em diante/);
    await assert.rejects(
      db.query(`select public.set_contract_extra_term_v1($1::uuid, $2::date, false, $3::text, $4::uuid)`,
        [loan, shift(10), 'x'.repeat(501), id(107)]),
      /500 caracteres/,
    );
    await db.exec(`update public.contratos set is_archived = true where id = '${loan}'`);
    await assert.rejects(set(shift(10), false, id(108)), /arquivado/);
    await db.exec(`update public.contratos set is_archived = false, acordo_ativo_id = '${id(20)}' where id = '${loan}'`);
    await assert.rejects(set(shift(10), true, id(109)), /acordo/);
    // Sem congelar, contrato em acordo recebe prazo normalmente.
    const agreementPlain = (await set(shift(10), false, id(110))).rows[0].r;
    assert.equal(agreementPlain.success, true);
    await db.exec(`update public.contratos set acordo_ativo_id = null where id = '${loan}'`);
    await db.query(`select public.cancel_contract_extra_term_v1($1::uuid, null, $2::uuid)`, [loan, id(111)]);

    // 7) Condicao manual ativa bloqueia congelamento novo.
    await db.exec(`update public.parcelas set payment_offer_status = 'ACTIVE',
      payment_offer_type = 'SETTLEMENT', payment_offer_valid_until = '${shift(5)}',
      payment_offer_amount = 900 where id = '${inst1}'`);
    await assert.rejects(set(shift(10), true, id(112)), /condicao de recebimento ativa/);
    await db.exec(`update public.parcelas set payment_offer_status = 'CANCELLED' where id = '${inst1}'`);

    // 8) P1: replay exige autorizacao e mesma operacao/parametros.
    const historyCount = async () => (await db.query<{ n: number }>(
      `select count(*)::int as n from public.contract_extra_term_history`)).rows[0].n;
    const base = (await set(shift(15), false, id(200))).rows[0].r;
    assert.equal(base.success, true);
    const countAfterBase = await historyCount();

    // Estranho com o request_id nao recebe data/valor/nota nem cancela.
    await db.exec(`update public.test_auth set uid = '${id(999)}'`);
    await assert.rejects(set(shift(15), false, id(200)), /Acesso negado/);
    await assert.rejects(
      db.query(`select public.cancel_contract_extra_term_v1($1::uuid, $2::text, $3::uuid)`,
        [loan, 'cliente pediu prazo', id(200)]),
      /Acesso negado/,
    );
    await db.exec(`update public.test_auth set uid = '${id(1)}'`);
    assert.equal((await contract()).ate, shift(15));

    // Reuso entre acoes: cancel com request_id do SET erra e nao cancela.
    await assert.rejects(
      db.query(`select public.cancel_contract_extra_term_v1($1::uuid, $2::text, $3::uuid)`,
        [loan, 'cliente pediu prazo', id(200)]),
      /outros parametros/,
    );
    assert.equal((await contract()).ate, shift(15));

    // Mesmos request_id, parametros diferentes: erro, sem efeito.
    await assert.rejects(set(shift(16), false, id(200)), /outros parametros/);
    await assert.rejects(set(shift(15), true, id(200)), /outros parametros/);
    assert.equal((await contract()).ate, shift(15));
    assert.equal(await historyCount(), countAfterBase);

    // Replay identico: already_processed e nenhuma linha nova.
    const identical = (await set(shift(15), false, id(200))).rows[0].r;
    assert.equal(identical.already_processed, true);
    assert.equal(await historyCount(), countAfterBase);

    // Cancel de verdade e reuso do request_id dele num SET: erro.
    await db.query(`select public.cancel_contract_extra_term_v1($1::uuid, $2::text, $3::uuid)`,
      [loan, 'fim', id(201)]);
    await assert.rejects(set(shift(15), false, id(201)), /outros parametros/);
    assert.equal((await contract()).ate, null);

    // Retry tardio: operacao gravada com data ja passada devolve o resultado
    // gravado em vez de erro de data.
    await db.query(
      `insert into public.contract_extra_term_history
         (profile_id, loan_id, action, until_date, freeze_enabled, note, request_id)
       values ($1, $2, 'SET', $3::date, false, 'cliente pediu prazo', $4)`,
      [owner, loan, shift(-2), id(202)]);
    const lateRetry = (await set(shift(-2), false, id(202))).rows[0].r;
    assert.equal(lateRetry.already_processed, true);
    assert.equal(lateRetry.prazo_extra_ate, shift(-2));

    // 9) Marcador de origem: condicao manual com a mesma validade nao e
    // estendida nem cancelada junto com o congelamento.
    const inst3 = id(13);
    await set(shift(20), true, id(203));
    await db.exec(`insert into public.parcelas values
      ('${inst3}', '${loan}', 'PENDING', 10, 0, 0, 'ACTIVE', 'SETTLEMENT',
       '${today}', '${shift(20)}', 10, 'condicao manual', null)`);
    await set(shift(25), true, id(204));
    let manual = (await db.query<any>(
      `select payment_offer_status as status, payment_offer_valid_until::text as valid_until
       from public.parcelas where id = $1`, [inst3])).rows[0];
    assert.deepEqual(manual, { status: 'ACTIVE', valid_until: shift(20) });
    await db.query(`select public.cancel_contract_extra_term_v1($1::uuid, null, $2::uuid)`,
      [loan, id(205)]);
    manual = (await db.query<any>(
      `select payment_offer_status as status, payment_offer_valid_until::text as valid_until
       from public.parcelas where id = $1`, [inst3])).rows[0];
    assert.deepEqual(manual, { status: 'ACTIVE', valid_until: shift(20) });
    await db.exec(`delete from public.parcelas where id = '${inst3}'`);

    // 10) Estender congelamento sem condicao ativa (consumidas) com saldo
    // aberto: erro claro, valor nao fica sem trava em silencio.
    await set(shift(20), true, id(206));
    await db.exec(`update public.parcelas set payment_offer_status = 'USED'
      where loan_id = '${loan}' and payment_offer_note like 'Prazo extra congelado%'`);
    await assert.rejects(set(shift(30), true, id(207)), /nao estao mais ativas/);
  } finally {
    await db.close();
  }
});
