import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import type { Loan } from '../../types';
import { businessDateInManaus } from '../../utils/businessDate';
import { calculateTotalDue } from '../../domain/finance/calculations';
import { calculateExtraTermFreezePreview } from '../../services/extraTerm.service';

/**
 * SQL real da migration do prazo extra sobre schema minimo.
 * As RPCs de condicao sao stubs fieis ao contrato real:
 * set_installment_payment_offer_v4 reproduz a v3 (sincroniza multa/mora
 * dos percentuais do contrato em late_fee_accrued, greatest com o
 * existente) + v2 (condicao = capital + juros + encargos, com split
 * multa/mora e historico CREATED/REPLACED); desconto/dispensa zero, que
 * e o unico uso do congelamento. cancel marca CANCELLED.
 */
const createExtraTermDb = async (id: (n: number) => string): Promise<PGlite> => {
  const db = new PGlite();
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
        capital_only_recovery boolean not null default false,
        billing_cycle text, interest_rate numeric, fine_percent numeric,
        daily_interest_percent numeric, policies_snapshot jsonb);
      create table public.parcelas(
        id uuid primary key, loan_id uuid, status text,
        principal_remaining numeric, interest_remaining numeric, late_fee_accrued numeric,
        due_date date, data_vencimento date,
        payment_offer_status text, payment_offer_type text,
        payment_offer_agreed_date date, payment_offer_valid_until date,
        payment_offer_amount numeric, payment_offer_gross_amount numeric,
        payment_offer_original_amount numeric,
        payment_offer_fine_amount numeric not null default 0,
        payment_offer_daily_interest_amount numeric not null default 0,
        payment_offer_late_fee_forgiven numeric not null default 0,
        payment_offer_fine_forgiven numeric not null default 0,
        payment_offer_daily_interest_forgiven numeric not null default 0,
        payment_offer_discount_applied numeric not null default 0,
        payment_offer_note text, payment_offer_updated_at timestamptz);
      create table public.installment_payment_offer_history(
        id uuid primary key default gen_random_uuid(),
        profile_id uuid, loan_id uuid, installment_id uuid, action text,
        agreed_date date, valid_until date,
        gross_amount numeric, offered_amount numeric, original_amount numeric,
        fine_amount numeric not null default 0,
        daily_interest_amount numeric not null default 0,
        discount_percent numeric not null default 0,
        discount_value numeric not null default 0,
        discount_applied numeric not null default 0,
        late_fee_forgiven numeric not null default 0,
        fine_forgiven numeric not null default 0,
        daily_interest_forgiven numeric not null default 0,
        note text, actor_profile_id uuid, payment_id uuid,
        metadata jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now());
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
      declare
        v_owner uuid; v_actor uuid; v_due date; v_base numeric; v_late numeric;
        v_fine_percent numeric; v_daily_percent numeric;
        v_days integer; v_dynamic numeric; v_amount numeric;
        v_raw_fine numeric; v_raw_daily numeric; v_fine numeric; v_daily numeric;
        v_action text;
      begin
        select coalesce(c.profile_id, c.owner_id) into v_owner
        from public.contratos c where c.id = p_loan_id;
        select caller.id into v_actor from public.perfis caller
        left join public.perfis owner on owner.id = v_owner
        where caller.user_id = auth.uid()
          and (caller.id = v_owner or caller.supervisor_id = v_owner
            or owner.supervisor_id = caller.id)
        limit 1;
        if v_actor is null then
          raise exception 'Acesso negado para criar condicao especial.';
        end if;
        -- v3: sincroniza multa/mora antes de fotografar.
        select coalesce(p.data_vencimento, p.due_date),
               coalesce(
                 case when coalesce(c.policies_snapshot ->> 'finePercent', '')
                     ~ '^-?[0-9]+([.][0-9]+)?$'
                   then (c.policies_snapshot ->> 'finePercent')::numeric end,
                 c.fine_percent, 0),
               coalesce(
                 case when coalesce(c.policies_snapshot ->> 'dailyInterestPercent', '')
                     ~ '^-?[0-9]+([.][0-9]+)?$'
                   then (c.policies_snapshot ->> 'dailyInterestPercent')::numeric end,
                 c.daily_interest_percent, 0),
               round(greatest(coalesce(p.principal_remaining, 0), 0)
                 + greatest(coalesce(p.interest_remaining, 0), 0), 2),
               greatest(coalesce(p.late_fee_accrued, 0), 0)
        into v_due, v_fine_percent, v_daily_percent, v_base, v_late
        from public.parcelas p join public.contratos c on c.id = p.loan_id
        where p.id = p_installment_id and p.loan_id = p_loan_id;
        if v_due is not null and v_base > 0 then
          v_days := greatest((now() at time zone 'America/Manaus')::date - v_due, 0);
          if v_days > 0 then
            v_dynamic := round(
              (v_base * (v_fine_percent / 100) * ceil(v_days / 30.0))
              + (v_base * (v_daily_percent / 100) * v_days), 2);
            v_late := greatest(v_late, v_dynamic);
            update public.parcelas set late_fee_accrued = v_late
            where id = p_installment_id and loan_id = p_loan_id
              and abs(coalesce(late_fee_accrued, 0) - v_late) > 0.005;
          end if;
        end if;
        -- v2: split multa/mora pelos percentuais das colunas do contrato.
        select coalesce(c.fine_percent, 0), coalesce(c.daily_interest_percent, 0)
        into v_fine_percent, v_daily_percent
        from public.contratos c where c.id = p_loan_id;
        v_days := greatest((now() at time zone 'America/Manaus')::date
          - coalesce(v_due, (now() at time zone 'America/Manaus')::date), 0);
        v_raw_fine := round(v_base * (v_fine_percent / 100)
          * case when v_days > 0 then ceil(v_days / 30.0) else 0 end, 2);
        v_raw_daily := round(v_base * (v_daily_percent / 100) * v_days, 2);
        if v_late > 0 and v_raw_fine + v_raw_daily > 0 then
          v_fine := round(v_late * v_raw_fine / (v_raw_fine + v_raw_daily), 2);
          v_daily := round(v_late - v_fine, 2);
        elsif v_late > 0 and v_fine_percent > 0 then
          v_fine := v_late; v_daily := 0;
        else
          v_fine := 0; v_daily := v_late;
        end if;
        v_amount := round(v_base + v_late, 2);
        select case when payment_offer_status = 'ACTIVE'
          then 'REPLACED' else 'CREATED' end into v_action
        from public.parcelas where id = p_installment_id;
        update public.parcelas set
          payment_offer_status = 'ACTIVE', payment_offer_type = p_offer_type,
          payment_offer_agreed_date = p_agreed_date,
          payment_offer_valid_until = p_valid_until,
          payment_offer_amount = v_amount,
          payment_offer_gross_amount = v_amount,
          payment_offer_original_amount = v_amount,
          payment_offer_fine_amount = v_fine,
          payment_offer_daily_interest_amount = v_daily,
          payment_offer_late_fee_forgiven = 0,
          payment_offer_fine_forgiven = 0,
          payment_offer_daily_interest_forgiven = 0,
          payment_offer_discount_applied = 0,
          payment_offer_note = p_note,
          payment_offer_updated_at = now()
        where id = p_installment_id and loan_id = p_loan_id;
        insert into public.installment_payment_offer_history(
          profile_id, loan_id, installment_id, action, agreed_date, valid_until,
          gross_amount, offered_amount, original_amount, fine_amount,
          daily_interest_amount, note, actor_profile_id)
        values (v_owner, p_loan_id, p_installment_id, v_action, p_agreed_date,
          p_valid_until, v_amount, v_amount, v_amount, v_fine, v_daily,
          p_note, v_actor);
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
    `);
  return db;
};

const applyMigration = async (db: PGlite): Promise<void> => {
  await db.exec(readFileSync(
    'supabase/migrations/20261214120000_contract_extra_term.sql', 'utf8'));
};
test('prazo extra: concessao, congelamento, alteracao, cancelamento e idempotencia', async () => {
  const id = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const owner = id(2);
  const loan = id(10);
  const inst1 = id(11);
  const inst2 = id(12);
  const db = await createExtraTermDb(id);
  try {
    await db.exec(`
      insert into public.perfis values ('${owner}', '${id(1)}', null, null);
      insert into public.contratos (id, profile_id, status, billing_cycle)
        values ('${loan}', '${owner}', 'ATIVO', 'MONTHLY');
      insert into public.parcelas
        (id, loan_id, status, principal_remaining, interest_remaining, late_fee_accrued)
      values
        ('${inst1}', '${loan}', 'PENDING', 1000, 100, 50),
        ('${inst2}', '${loan}', 'PENDING', 500, 50, 0);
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

    await applyMigration(db);
    // Idempotente: rodar de novo nao quebra nem duplica.
    await applyMigration(db);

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

    // request_id de outro tenant/contrato: o dono do outro contrato nao
    // recebe o resultado gravado nem produz efeito no contrato dele.
    const otherOwner = id(3);
    const otherLoan = id(30);
    await db.exec(`
      insert into public.perfis values ('${otherOwner}', '${id(4)}', null, null);
      insert into public.contratos (id, profile_id, status, billing_cycle)
        values ('${otherLoan}', '${otherOwner}', 'ATIVO', 'MONTHLY');
      insert into public.parcelas
        (id, loan_id, status, principal_remaining, interest_remaining, late_fee_accrued)
      values ('${id(31)}', '${otherLoan}', 'PENDING', 800, 80, 0);
      update public.test_auth set uid = '${id(4)}'`);
    await assert.rejects(
      db.query(`select public.set_contract_extra_term_v1($1::uuid, $2::date, false, $3::text, $4::uuid)`,
        [otherLoan, shift(15), 'cliente pediu prazo', id(200)]),
      /outros parametros/,
    );
    const otherContract = (await db.query<any>(
      `select prazo_extra_ate from public.contratos where id = $1`, [otherLoan])).rows[0];
    assert.equal(otherContract.prazo_extra_ate, null);
    await db.exec(`update public.test_auth set uid = '${id(1)}'`);

    // 9) Marcador de origem: condicao manual com a mesma validade nao e
    // estendida nem cancelada junto com o congelamento.
    const inst3 = id(13);
    await set(shift(20), true, id(203));
    await db.exec(`insert into public.parcelas
      (id, loan_id, status, principal_remaining, interest_remaining, late_fee_accrued,
       payment_offer_status, payment_offer_type, payment_offer_agreed_date,
       payment_offer_valid_until, payment_offer_amount, payment_offer_note)
      values ('${inst3}', '${loan}', 'PENDING', 10, 0, 0, 'ACTIVE', 'SETTLEMENT',
       '${today}', '${shift(20)}', 10, 'condicao manual')`);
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

test('prazo extra congelado no diario inclui o juro diario acumulado, igual ao motor e a previa', async () => {
  const id = (n: number) => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const owner = id(2);
  const db = await createExtraTermDb(id);
  const today = businessDateInManaus();
  const shift = (days: number) => {
    const date = new Date(`${today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const due = shift(-10);
  try {
    await db.exec(`
      insert into public.perfis values ('${owner}', '${id(1)}', null, null);
      -- DAILY_FREE: capital 1000, taxa 10%/mes no snapshot, multa/mora nos
      -- defaults do formulario (2%/1% ao dia) que o motor ignora no diario.
      -- Juro diario acumulado nao esta em coluna nenhuma.
      insert into public.contratos
        (id, profile_id, status, billing_cycle, interest_rate, fine_percent,
         daily_interest_percent, policies_snapshot)
      values ('${id(10)}', '${owner}', 'ATIVO', 'DAILY_FREE', 10, 2, 1,
        '{"interestRate": 10, "finePercent": 2, "dailyInterestPercent": 1}'::jsonb);
      insert into public.parcelas
        (id, loan_id, status, principal_remaining, interest_remaining,
         late_fee_accrued, data_vencimento)
      values ('${id(11)}', '${id(10)}', 'PENDING', 1000, 0, 0, '${due}');
      -- DAILY_FIXED com parcial ja pago: capital restante 600, juros
      -- gravados 20, taxa 30%/mes so na coluna, sem multa/mora.
      insert into public.contratos
        (id, profile_id, status, billing_cycle, interest_rate, fine_percent,
         daily_interest_percent, policies_snapshot)
      values ('${id(20)}', '${owner}', 'ATIVO', 'DAILY_FIXED', 30, 0, 0, null);
      insert into public.parcelas
        (id, loan_id, status, principal_remaining, interest_remaining,
         late_fee_accrued, due_date)
      values ('${id(21)}', '${id(20)}', 'PARTIAL', 600, 20, 0, '${due}');
    `);
    await applyMigration(db);

    const set = (loan: string, until: string, freeze: boolean, request: string) =>
      db.query<{ r: any }>(
        `select public.set_contract_extra_term_v1($1::uuid, $2::date, $3::boolean, $4::text, $5::uuid) as r`,
        [loan, until, freeze, 'cliente pediu prazo', request]);
    const parcela = async (inst: string) => (await db.query<any>(
      `select late_fee_accrued::float8 as late,
              payment_offer_status as offer_status,
              payment_offer_amount::float8 as offer_amount,
              payment_offer_gross_amount::float8 as offer_gross,
              payment_offer_fine_amount::float8 as offer_fine,
              payment_offer_daily_interest_amount::float8 as offer_daily
       from public.parcelas where id = $1`, [inst])).rows[0];

    const makeLoan = (overrides: Partial<Loan>): Loan => ({
      id: 'loan-daily', clientId: 'c1', profile_id: owner, debtorName: 'Cliente',
      debtorPhone: '', debtorDocument: '', sourceId: 's1',
      preferredPaymentMethod: 'PIX', principal: 1000, interestRate: 10,
      finePercent: 2, dailyInterestPercent: 1, billingCycle: 'DAILY_FREE',
      startDate: shift(-40), totalToReceive: 1000, ledger: [], notes: '',
      status: 'ATIVO', installments: [],
      ...overrides,
    } as Loan);

    // DAILY_FREE sem congelar: nada e materializado nem travado.
    const plain = (await set(id(10), shift(20), false, id(100))).rows[0].r;
    assert.equal(plain.prazo_extra_valor_congelado, null);
    assert.deepEqual(await parcela(id(11)), {
      late: 0, offer_status: null, offer_amount: null, offer_gross: null,
      offer_fine: 0, offer_daily: 0,
    });

    // Congelar: snapshot == total do motor == previa. Diaria do motor
    // round(1000 x ((10/30)/100)) = 3,33; 10 dias = 33,30. A sincronizacao
    // de multa/mora da v3 (2% + 1%/dia sobre 1000) nao pode inflar.
    const freeLoan = makeLoan({
      policiesSnapshot: { interestRate: 10, finePercent: 2, dailyInterestPercent: 1 },
      installments: [{
        id: id(11), number: 1, dueDate: due, amount: 1000,
        scheduledPrincipal: 1000, scheduledInterest: 0,
        principalRemaining: 1000, interestRemaining: 0, lateFeeAccrued: 0,
        status: 'PENDING',
      } as Loan['installments'][number]],
    });
    const freeMotor = calculateTotalDue(freeLoan, freeLoan.installments[0], today).total;
    assert.equal(freeMotor, 1033.3);
    assert.equal(calculateExtraTermFreezePreview(freeLoan), freeMotor);

    const frozenFree = (await set(id(10), shift(30), true, id(101))).rows[0].r;
    assert.equal(Number(frozenFree.prazo_extra_valor_congelado), freeMotor);
    assert.deepEqual(await parcela(id(11)), {
      late: 33.3, offer_status: 'ACTIVE', offer_amount: 1033.3,
      offer_gross: 1033.3, offer_fine: 0, offer_daily: 33.3,
    });
    const freeHistory = (await db.query<any>(
      `select offered_amount::float8 as offered, gross_amount::float8 as gross,
              fine_amount::float8 as fine, daily_interest_amount::float8 as daily,
              metadata ->> 'daily_accrued_interest' as accrued
       from public.installment_payment_offer_history
       where installment_id = $1 order by created_at desc limit 1`, [id(11)])).rows[0];
    assert.deepEqual(freeHistory, {
      offered: 1033.3, gross: 1033.3, fine: 0, daily: 33.3, accrued: '33.3',
    });
    const termHistory = (await db.query<any>(
      `select frozen_amount::float8 as frozen,
              metadata ->> 'daily_accrued_interest_total' as accrued_total
       from public.contract_extra_term_history
       where loan_id = $1 and freeze_enabled order by created_at desc limit 1`,
      [id(10)])).rows[0];
    assert.deepEqual(termHistory, { frozen: 1033.3, accrued_total: '33.30' });

    // DAILY_FIXED com parcial: base e o capital restante (600), diaria
    // round(600 x 1%) = 6,00, 10 dias = 60,00; total 600 + 20 + 60 = 680.
    const fixedLoan = makeLoan({
      billingCycle: 'DAILY_FIXED' as Loan['billingCycle'],
      interestRate: 30, finePercent: 0, dailyInterestPercent: 0,
      installments: [{
        id: id(21), number: 1, dueDate: due, amount: 1000,
        scheduledPrincipal: 1000, scheduledInterest: 0,
        principalRemaining: 600, interestRemaining: 20, lateFeeAccrued: 0,
        paidPrincipal: 400, paidTotal: 400, status: 'PARTIAL',
      } as Loan['installments'][number]],
    });
    const fixedMotor = calculateTotalDue(fixedLoan, fixedLoan.installments[0], today).total;
    assert.equal(fixedMotor, 680);
    assert.equal(calculateExtraTermFreezePreview(fixedLoan), fixedMotor);

    const frozenFixed = (await set(id(20), shift(30), true, id(102))).rows[0].r;
    assert.equal(Number(frozenFixed.prazo_extra_valor_congelado), fixedMotor);
    assert.deepEqual(await parcela(id(21)), {
      late: 60, offer_status: 'ACTIVE', offer_amount: 680,
      offer_gross: 680, offer_fine: 0, offer_daily: 60,
    });

    // Alterar a data mantendo o congelamento nao recalcula nem rematerializa.
    const extended = (await set(id(10), shift(45), true, id(103))).rows[0].r;
    assert.equal(Number(extended.prazo_extra_valor_congelado), 1033.3);
    assert.equal((await parcela(id(11))).offer_amount, 1033.3);
  } finally {
    await db.close();
  }
});
