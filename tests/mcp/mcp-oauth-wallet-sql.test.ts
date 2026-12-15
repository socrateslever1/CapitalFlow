import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

/**
 * SQL real da migration 20261214180000 (OAuth/DCR + CRUD da Carteira via MCP)
 * sobre schema mínimo fiel: tabelas da Carteira/integração com as colunas que
 * as funções usam e stubs das RPCs canônicas com o mesmo contrato (saldo,
 * idempotência por request_id, cancelamento preservando histórico).
 * gen_random_bytes é pgcrypto e no Supabase vive no schema extensions
 * (PGlite não traz a extensão): o stub fica em extensions, igual produção,
 * para travar a regressão pós-deploy em que a chamada sem qualificar, sob
 * search_path public,pg_temp, quebrava o DCR. A migration corretiva
 * 20261214182000 qualifica extensions.gen_random_bytes.
 */
const OWNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const CFK_FULL = `cfk_${'a'.repeat(64)}`;
const CFK_READ = `cfk_${'c'.repeat(64)}`;

const schema = `
  create role anon; create role authenticated; create role service_role;
  create schema auth; create schema private; create schema extensions;
  create table auth.users(id uuid primary key);
  insert into auth.users values ('${OWNER}'), ('${OTHER}');
  create table public.test_auth(uid uuid);
  insert into public.test_auth values ('${OWNER}');
  create function auth.uid() returns uuid language sql as $$ select uid from public.test_auth limit 1 $$;
  create function public.can_access_personal_wallet() returns boolean language sql as $$ select true $$;
  create function public.is_platform_super_admin() returns boolean language sql as $$ select true $$;
  create function extensions.gen_random_bytes(n int) returns bytea language sql volatile as $$
    select decode(string_agg(md5(random()::text || clock_timestamp()::text || g::text), ''), 'hex')
      from generate_series(1, ceil(n / 16.0)::int) g $$;

  create table public.integration_tokens(
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null references auth.users(id),
    name text not null, token_hash text not null unique, token_prefix text not null,
    scopes text[] not null, created_at timestamptz not null default now(),
    expires_at timestamptz not null default (now() + interval '365 days'),
    last_used_at timestamptz, revoked_at timestamptz);
  create table public.integration_audit(
    id bigint generated always as identity primary key,
    token_id uuid, owner_user_id uuid not null, tool text not null,
    ok boolean not null, message text, result_id uuid,
    created_at timestamptz not null default now());
  create table public.integration_pending_actions(
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null, token_id uuid, tool text not null,
    args jsonb not null, summary text not null,
    request_id uuid not null default gen_random_uuid(),
    status text not null default 'PENDING', result_message text,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null default (now() + interval '15 minutes'),
    decided_at timestamptz);
  create table public.integration_admin_reports(
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null, token_id uuid, category text not null,
    severity text not null default 'MEDIA', title text not null,
    description text not null, context_json jsonb not null default '{}'::jsonb,
    status text not null default 'OPEN', created_at timestamptz not null default now());

  create function private.integration_request_uuid(p_seed text)
  returns uuid language sql immutable as $$
    select (substr(h,1,8)||'-'||substr(h,9,4)||'-4'||substr(h,14,3)||'-8'||substr(h,18,3)||'-'||substr(h,21,12))::uuid
      from (select md5(p_seed) as h) s $$;
  create function private.integration_manaus_today()
  returns date language sql stable as $$ select (now() at time zone 'America/Manaus')::date $$;
  create function private.integration_uuid_arg(p_args jsonb, p_key text, p_required boolean default true)
  returns uuid language plpgsql immutable as $$
  declare v text := nullif(btrim(coalesce(p_args ->> p_key, '')), '');
  begin
    if v is null then
      if p_required then raise exception 'Informe %.', p_key; end if;
      return null;
    end if;
    begin return v::uuid;
    exception when others then raise exception 'O campo % deve ser um identificador valido.', p_key; end;
  end $$;
  create function private.integration_amount_arg(p_args jsonb, p_key text)
  returns numeric language plpgsql immutable as $$
  declare v numeric;
  begin
    begin v := (p_args ->> p_key)::numeric;
    exception when others then raise exception 'O valor informado e invalido.'; end;
    if v is null or v <= 0 or v <> round(v, 2) or v > 999999999.99 then
      raise exception 'Informe um valor positivo com ate duas casas decimais.';
    end if;
    return v;
  end $$;
  create function private.integration_date_arg(p_args jsonb, p_key text)
  returns date language plpgsql stable as $$
  declare v text := nullif(btrim(coalesce(p_args ->> p_key, '')), ''); d date;
  begin
    if v is null then return private.integration_manaus_today(); end if;
    begin d := v::date;
    exception when others then raise exception 'Data invalida: use AAAA-MM-DD.'; end;
    if d > private.integration_manaus_today() + 1 then
      raise exception 'A data nao pode estar no futuro.';
    end if;
    return d;
  end $$;
  create function private.integration_summarize(p_owner uuid, p_tool text, p_args jsonb)
  returns text language sql stable as $$ select 'resumo ' || p_tool $$;

  create table public.personal_wallet_accounts(
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null, nickname text not null, bank_name text,
    account_type text not null default 'CHECKING',
    balance numeric(14,2) not null default 0, notes text, archived_at timestamptz,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  create table public.personal_wallet_cards(
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null, nickname text not null, issuer text, brand text,
    last_four text, credit_limit numeric(14,2) not null default 0,
    used_limit numeric(14,2) not null default 0,
    available_limit numeric(14,2) generated always as (greatest(0, credit_limit - used_limit)) stored,
    closing_day smallint, due_day smallint,
    current_bill numeric(14,2) not null default 0,
    status text not null default 'ACTIVE', account_id uuid, notes text,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  create table public.personal_wallet_expenses(
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null, description text not null,
    amount numeric(14,2) not null, category text not null, expense_date date not null,
    due_date date, account_id uuid, card_id uuid,
    status text not null default 'PENDING',
    installment_count integer not null default 1, notes text,
    is_opening_summary boolean not null default false,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  create table public.personal_wallet_expense_installments(
    id uuid primary key default gen_random_uuid(),
    expense_id uuid not null, owner_user_id uuid not null,
    installment_number integer not null, due_month date not null,
    amount numeric(14,2) not null, status text not null default 'PENDING');
  create table public.personal_wallet_account_operations(
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null, request_id uuid not null,
    operation_type text not null, from_account_id uuid, to_account_id uuid,
    amount numeric(14,2) not null, description text not null,
    category text not null default 'Outros', operation_date date not null,
    voided_at timestamptz, voids_operation_id uuid,
    contract_id uuid, installment_id uuid, charge_id uuid,
    created_at timestamptz not null default now(),
    unique(owner_user_id, request_id));
  create table public.personal_wallet_payables(
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null, creditor_name text not null,
    creditor_type text not null default 'COMPANY', description text not null,
    category text not null default 'Despesas', origin_type text,
    origin_account_id uuid, origin_card_id uuid,
    amount numeric(14,2) not null, total_amount numeric(14,2) not null,
    outstanding_balance numeric(14,2) not null, due_date date,
    status text not null default 'PENDING',
    created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  create table public.personal_wallet_recurring_obligations(
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null, kind text not null default 'EXPENSE',
    description text not null, creditor_name text not null,
    creditor_type text not null default 'COMPANY', category text not null,
    amount numeric(12,2) not null, due_day int not null,
    origin_type text not null, origin_account_id uuid, origin_card_id uuid,
    start_month date not null, end_month date, archived_at timestamptz,
    active boolean not null default true, created_at timestamptz not null default now());
  create table public.personal_wallet_pending_operations(
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null, account_id uuid not null,
    direction text not null, description text not null,
    category text not null default 'Outros', amount numeric(14,2) not null,
    posted_amount numeric(14,2) not null default 0,
    expected_date date not null, status text not null default 'PENDING',
    request_id uuid not null, mutation_requests jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  create table public.personal_wallet_invoice_payments(
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null, card_id uuid not null, due_month date not null,
    account_id uuid, amount numeric(14,2) not null, request_id uuid not null,
    source text not null default 'ACCOUNT', created_at timestamptz not null default now());
  create table public.clientes(
    id uuid primary key, owner_id uuid not null, name text not null, phone text,
    document text, address text, notes text, access_code text, client_number text,
    created_at timestamptz not null default now());
  create table public.contratos(
    id uuid primary key, owner_id uuid, client_id uuid, debtor_name text,
    principal numeric, interest_rate numeric, total_to_receive numeric,
    start_date date, status text, notes text, is_archived boolean default false);
  create table public.parcelas(
    id uuid primary key, loan_id uuid, profile_id uuid, numero_parcela int,
    data_vencimento date, valor_parcela numeric, principal_remaining numeric,
    interest_remaining numeric, status text);
  create table public.fontes(
    id uuid primary key, profile_id uuid, name text, type text,
    balance numeric, archived_at timestamptz);

  -- Stubs das RPCs canônicas (contrato fiel ao uso do integration_execute)
  create function public.personal_wallet_record_account_operation(
    p_type text, p_from uuid, p_to uuid, p_amount numeric, p_desc text,
    p_cat text, p_date date, p_request uuid)
  returns uuid language plpgsql as $$
  declare v_id uuid; v_owner uuid := auth.uid();
  begin
    select id into v_id from public.personal_wallet_account_operations
     where owner_user_id = v_owner and request_id = p_request;
    if found then return v_id; end if;
    if p_from is not null then
      update public.personal_wallet_accounts set balance = balance - p_amount
       where id = p_from and owner_user_id = v_owner and balance >= p_amount;
      if not found then raise exception 'Saldo insuficiente ou conta nao encontrada.'; end if;
    end if;
    if p_to is not null then
      update public.personal_wallet_accounts set balance = balance + p_amount
       where id = p_to and owner_user_id = v_owner;
      if not found then raise exception 'Conta nao encontrada.'; end if;
    end if;
    insert into public.personal_wallet_account_operations(
      owner_user_id, request_id, operation_type, from_account_id, to_account_id,
      amount, description, category, operation_date)
    values (v_owner, p_request, p_type, p_from, p_to, p_amount, p_desc, p_cat, p_date)
    returning id into v_id;
    return v_id;
  end $$;
  create function public.personal_wallet_create_expense(
    p_desc text, p_amount numeric, p_cat text, p_date date, p_due date,
    p_account uuid, p_card uuid, p_status text, p_inst int, p_recurrence text,
    p_notes text, p_request uuid)
  returns uuid language plpgsql as $$
  declare v_id uuid;
  begin
    insert into public.personal_wallet_expenses(
      owner_user_id, description, amount, category, expense_date, due_date,
      account_id, card_id, status, installment_count, notes)
    values (auth.uid(), p_desc, p_amount, p_cat, p_date, p_due, p_account,
            p_card, p_status, p_inst, p_notes)
    returning id into v_id;
    insert into public.personal_wallet_expense_installments(
      expense_id, owner_user_id, installment_number, due_month, amount)
    select v_id, auth.uid(), g,
           date_trunc('month', p_date)::date + ((g - 1) || ' months')::interval,
           round(p_amount / p_inst, 2)
      from generate_series(1, p_inst) g;
    update public.personal_wallet_cards
       set used_limit = used_limit + p_amount, current_bill = current_bill + round(p_amount / p_inst, 2)
     where id = p_card and owner_user_id = auth.uid();
    return v_id;
  end $$;
  create function public.personal_wallet_update_expense_idempotent(
    p_id uuid, p_desc text, p_amount numeric, p_cat text, p_date date,
    p_due date, p_notes text, p_request uuid)
  returns jsonb language plpgsql as $$
  begin
    update public.personal_wallet_expenses
       set description = p_desc, amount = p_amount, category = p_cat,
           expense_date = p_date, due_date = p_due, updated_at = now()
     where id = p_id and owner_user_id = auth.uid();
    if not found then raise exception 'Lancamento nao encontrado.'; end if;
    return jsonb_build_object('ok', true);
  end $$;
  create function public.personal_wallet_cancel_expense_idempotent(p_id uuid, p_request uuid)
  returns jsonb language plpgsql as $$
  begin
    update public.personal_wallet_expenses set status = 'CANCELED'
     where id = p_id and owner_user_id = auth.uid();
    if not found then raise exception 'Lancamento nao encontrado.'; end if;
    update public.personal_wallet_expense_installments set status = 'CANCELED'
     where expense_id = p_id;
    return jsonb_build_object('ok', true);
  end $$;
  create function public.personal_wallet_void_manual_operation(p_id uuid)
  returns uuid language plpgsql as $$
  declare v_op public.personal_wallet_account_operations%rowtype; v_rev uuid;
  begin
    select * into v_op from public.personal_wallet_account_operations
     where id = p_id and owner_user_id = auth.uid() and voided_at is null for update;
    if not found then raise exception 'Lancamento nao encontrado.'; end if;
    if v_op.operation_type not in ('EXPENSE', 'INCOME', 'RECEIPT') then
      raise exception 'Este registro exige procedimento proprio de estorno.';
    end if;
    v_rev := public.personal_wallet_record_account_operation(
      case when v_op.operation_type = 'EXPENSE' then 'INCOME' else 'EXPENSE' end,
      case when v_op.operation_type = 'EXPENSE' then null else v_op.to_account_id end,
      case when v_op.operation_type = 'EXPENSE' then v_op.from_account_id else null end,
      v_op.amount, 'Estorno: ' || v_op.description, 'Estorno de lançamento',
      private.integration_manaus_today(), gen_random_uuid());
    update public.personal_wallet_account_operations set voided_at = now() where id = p_id;
    update public.personal_wallet_account_operations
       set voided_at = now(), voids_operation_id = p_id where id = v_rev;
    return v_rev;
  end $$;
  create function public.personal_wallet_initialize_account_opening(
    p_account uuid, p_amount numeric, p_at timestamptz, p_request uuid)
  returns jsonb language plpgsql as $$
  begin
    update public.personal_wallet_accounts set balance = p_amount
     where id = p_account and owner_user_id = auth.uid();
    return jsonb_build_object('ok', true);
  end $$;
  create function public.personal_wallet_archive_account(p_id uuid, p_request uuid)
  returns jsonb language plpgsql as $$
  declare v_balance numeric;
  begin
    select balance into v_balance from public.personal_wallet_accounts
     where id = p_id and owner_user_id = auth.uid();
    if not found then raise exception 'Conta nao encontrada.'; end if;
    if v_balance <> 0 then raise exception 'Zere o saldo da conta antes de arquiva-la.'; end if;
    update public.personal_wallet_accounts set archived_at = now() where id = p_id;
    return jsonb_build_object('archived', true);
  end $$;
  create function public.personal_wallet_archive_card(p_id uuid, p_request uuid)
  returns jsonb language plpgsql as $$
  begin
    update public.personal_wallet_cards set status = 'CANCELED'
     where id = p_id and owner_user_id = auth.uid()
       and used_limit = 0 and current_bill = 0;
    if not found then raise exception 'Quite a fatura antes de arquivar o cartao.'; end if;
    return jsonb_build_object('archived', true);
  end $$;
  create function public.personal_wallet_update_card_metadata(
    p_id uuid, p_nick text, p_issuer text, p_brand text, p_account uuid,
    p_limit numeric, p_closing int, p_due int, p_status text)
  returns void language plpgsql as $$
  begin
    update public.personal_wallet_cards
       set nickname = p_nick, issuer = p_issuer, brand = p_brand,
           account_id = p_account, credit_limit = p_limit,
           closing_day = p_closing, due_day = p_due, status = p_status
     where id = p_id and owner_user_id = auth.uid();
    if not found then raise exception 'Cartao nao encontrado.'; end if;
  end $$;
  create function public.personal_wallet_revise_payable(
    p_id uuid, p_action text, p_expected timestamptz, p_request uuid, p_patch jsonb)
  returns jsonb language plpgsql as $$
  begin
    if p_action = 'CANCEL' then
      update public.personal_wallet_payables set status = 'CANCELED', updated_at = now()
       where id = p_id and owner_user_id = auth.uid();
    else
      update public.personal_wallet_payables set
        creditor_name = coalesce(p_patch ->> 'creditor_name', creditor_name),
        description = coalesce(p_patch ->> 'description', description),
        category = coalesce(p_patch ->> 'category', category),
        total_amount = coalesce((p_patch ->> 'total_amount')::numeric, total_amount),
        due_date = coalesce((p_patch ->> 'due_date')::date, due_date),
        updated_at = now()
       where id = p_id and owner_user_id = auth.uid();
    end if;
    if not found then raise exception 'Conta a pagar nao encontrada.'; end if;
    return jsonb_build_object('ok', true);
  end $$;
  create function public.personal_wallet_create_recurring_obligation(
    p_kind text, p_desc text, p_creditor text, p_ctype text, p_cat text,
    p_amount numeric, p_due_day int, p_otype text, p_oid uuid, p_start date)
  returns uuid language plpgsql as $$
  declare v_id uuid;
  begin
    insert into public.personal_wallet_recurring_obligations(
      owner_user_id, kind, description, creditor_name, creditor_type, category,
      amount, due_day, origin_type, origin_account_id, origin_card_id, start_month)
    values (auth.uid(), p_kind, p_desc, p_creditor, p_ctype, p_cat, p_amount,
            p_due_day, p_otype,
            case when p_otype = 'ACCOUNT' then p_oid end,
            case when p_otype = 'CARD' then p_oid end, p_start)
    returning id into v_id;
    return v_id;
  end $$;
  create function public.personal_wallet_update_recurring_obligation(
    p_id uuid, p_desc text, p_creditor text, p_ctype text, p_cat text,
    p_amount numeric, p_due_day int, p_otype text, p_oid uuid, p_from date)
  returns integer language plpgsql as $$
  begin
    update public.personal_wallet_recurring_obligations
       set description = p_desc, creditor_name = p_creditor, category = p_cat,
           amount = p_amount, due_day = p_due_day
     where id = p_id and owner_user_id = auth.uid();
    if not found then raise exception 'Recorrencia inexistente'; end if;
    return 0;
  end $$;
  create function public.personal_wallet_set_recurring_obligation_active(p_id uuid, p_active boolean)
  returns void language plpgsql as $$
  begin
    update public.personal_wallet_recurring_obligations set active = p_active
     where id = p_id and owner_user_id = auth.uid();
    if not found then raise exception 'Recorrencia inexistente'; end if;
  end $$;
  create function public.personal_wallet_generate_recurring_obligations(p_month date, p_months int)
  returns integer language plpgsql as $$ begin return 0; end $$;
  create function public.personal_wallet_create_pending_operation(
    p_account uuid, p_dir text, p_amount numeric, p_desc text, p_cat text,
    p_date date, p_request uuid)
  returns uuid language plpgsql as $$
  declare v_id uuid;
  begin
    insert into public.personal_wallet_pending_operations(
      owner_user_id, account_id, direction, description, category, amount,
      expected_date, request_id)
    values (auth.uid(), p_account, p_dir, p_desc, p_cat, p_amount, p_date, p_request)
    returning id into v_id;
    return v_id;
  end $$;
  create function public.personal_wallet_cancel_pending_operation(p_id uuid)
  returns text language plpgsql as $$
  begin
    update public.personal_wallet_pending_operations set status = 'CANCELED'
     where id = p_id and owner_user_id = auth.uid() and status = 'PENDING';
    if not found then raise exception 'Lancamento ja efetivado nao pode ser cancelado.'; end if;
    return 'CANCELED';
  end $$;
  create function public.personal_wallet_post_pending_operation(
    p_id uuid, p_amount numeric, p_date date, p_request uuid)
  returns jsonb language plpgsql as $$
  declare v_p public.personal_wallet_pending_operations%rowtype;
  begin
    select * into v_p from public.personal_wallet_pending_operations
     where id = p_id and owner_user_id = auth.uid() and status = 'PENDING' for update;
    if not found then raise exception 'Lancamento pendente nao encontrado.'; end if;
    perform public.personal_wallet_record_account_operation(
      case when v_p.direction = 'IN' then 'INCOME' else 'EXPENSE' end,
      case when v_p.direction = 'OUT' then v_p.account_id end,
      case when v_p.direction = 'IN' then v_p.account_id end,
      p_amount, v_p.description, v_p.category, p_date, p_request);
    update public.personal_wallet_pending_operations
       set posted_amount = posted_amount + p_amount,
           status = case when posted_amount + p_amount >= amount then 'POSTED' else 'PENDING' end
     where id = p_id;
    return jsonb_build_object('pending_id', p_id, 'amount', p_amount);
  end $$;
  create function public.personal_wallet_pay_invoice_partial(
    p_card uuid, p_month date, p_account uuid, p_amount numeric, p_request uuid)
  returns jsonb language plpgsql as $$ begin return jsonb_build_object('ok', true); end $$;
  create function public.personal_wallet_pay_payable(
    p_id uuid, p_amount numeric, p_account uuid, p_x uuid, p_request uuid, p_date date)
  returns jsonb language plpgsql as $$ begin return jsonb_build_object('ok', true); end $$;
  create function public.personal_wallet_record_card_purchase_atomic(
    p_card uuid, p_hash text, p_key text, p_date date, p_desc text,
    p_amount numeric, p_cat text, p_month date, p_a boolean, p_b boolean,
    p_atual int, p_total int)
  returns jsonb language plpgsql as $$ begin return jsonb_build_object('ok', true); end $$;
  create function public.personal_wallet_set_receipt_destination(
    p_request uuid, p_loan uuid, p_account uuid, p_x uuid)
  returns void language plpgsql as $$ begin end $$;
  create function public.create_contract_atomic_v2(
    p_contract jsonb, p_inst jsonb, p_owner uuid, p_request uuid,
    p_kind text, p_origin uuid, p_x uuid, p_n int)
  returns jsonb language plpgsql as $$ begin return jsonb_build_object('ok', true); end $$;
  create function public.preview_financial_operation_v4(
    p_loan_id uuid, p_installment_id uuid, p_operation_type text,
    p_amount_received numeric, p_payment_method text, p_payment_date date,
    p_competence_date date, p_forgiveness_mode text,
    p_requested_late_fee_forgiven numeric, p_manual_due_date date)
  returns jsonb language sql as $$ select jsonb_build_object('success', true) $$;
  create function public.process_financial_operation_v4(
    p_idempotency_key uuid, p_loan_id uuid, p_installment_id uuid,
    p_operation_type text, p_amount_received numeric, p_payment_method text,
    p_payment_date date, p_competence_date date, p_forgiveness_mode text,
    p_requested_late_fee_forgiven numeric, p_manual_due_date date,
    p_caixa_livre_id uuid, p_reason text, p_expected_preview jsonb)
  returns jsonb language sql as $$ select jsonb_build_object('ok', true) $$;
`;

const migration = readFileSync(
  new URL('../../supabase/migrations/20261214180000_mcp_oauth_e_acesso_total.sql', import.meta.url),
  'utf8');
const migrationFix = readFileSync(
  new URL('../../supabase/migrations/20261214182000_fix_mcp_oauth_pgcrypto_extensions.sql', import.meta.url),
  'utf8');

async function createDb(withFix = true): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(schema);
  // Sessão que aplica migration no Supabase enxerga extensions; a sessão
  // chamadora em produção (PostgREST/service_role) roda public,pg_temp —
  // foi essa diferença que escondeu o bug até o deploy.
  await db.exec(`set search_path to public, extensions, pg_temp`);
  await db.exec(migration);
  await db.exec(migration); // idempotente: rodar de novo não quebra
  if (withFix) {
    await db.exec(migrationFix);
    await db.exec(migrationFix); // corretiva também idempotente
  }
  await db.exec(`set search_path to public, pg_temp`);
  const hash = (s: string) => createHash('sha256').update(s).digest('hex');
  await db.query(
    `insert into public.integration_tokens(owner_user_id, name, token_hash, token_prefix, scopes)
     values ($1, 'completo', $2, 'cfk_aaaa', array['read','write','money_direct','report_admin']),
            ($1, 'leitura', $3, 'cfk_cccc', array['read'])`,
    [OWNER, hash(CFK_FULL), hash(CFK_READ)]);
  return db;
}

const call = async (db: PGlite, token: string, tool: string, args: unknown = {}) => {
  const { rows } = await db.query<{ r: any }>(
    'select public.integration_call($1, $2, $3::jsonb) as r',
    [token, tool, JSON.stringify(args)]);
  return rows[0].r;
};

test('regressão pós-deploy: gen_random_bytes em extensions quebra DCR sem a corretiva', async () => {
  // Reproduz produção 14/12/2026: pgcrypto em extensions, funções sob
  // search_path public,pg_temp e chamada sem qualificar -> DCR quebra.
  const db = await createDb(false);
  const register = () => db.query<{ r: any }>(
    `select public.integration_oauth_register($1::jsonb) as r`,
    [JSON.stringify({ client_name: 'Gemini', redirect_uris: ['https://oauth-redirect.googleusercontent.com/r/x'] })],
  ).then(({ rows }) => rows[0].r);
  await assert.rejects(register(), /gen_random_bytes/);

  await db.exec(migrationFix);
  await db.exec(migrationFix); // idempotente
  const reg = await register();
  assert.equal(reg.ok, true);
  assert.match(reg.client.client_id, /^cfc_[0-9a-f]{32}$/);

  // integration_oauth_secret (código + access/refresh) também qualificado:
  // authorize e token completam sob o mesmo search_path de produção.
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const auth = (await db.query<{ r: any }>(
    'select public.integration_oauth_authorize($1,$2,$3,$4::text[],$5,$6) as r',
    [reg.client.client_id, CFK_FULL, 'https://oauth-redirect.googleusercontent.com/r/x',
     ['read'], challenge, null])).rows[0].r;
  assert.equal(auth.ok, true);
  assert.match(auth.code, /^cfcode_[0-9a-f]{64}$/);
  const tok = (await db.query<{ r: any }>(
    'select public.integration_oauth_token($1::jsonb) as r',
    [JSON.stringify({ grant_type: 'authorization_code', client_id: reg.client.client_id,
      code: auth.code, redirect_uri: 'https://oauth-redirect.googleusercontent.com/r/x',
      code_verifier: verifier })])).rows[0].r;
  assert.equal(tok.ok, true);
  assert.match(tok.access_token, /^cfo_[0-9a-f]{64}$/);
  assert.match(tok.refresh_token, /^cfr_[0-9a-f]{64}$/);
});

test('OAuth: DCR, consentimento limitado ao link, PKCE, refresh e revogação', async () => {
  const db = await createDb();
  const reg = (await db.query<{ r: any }>(
    `select public.integration_oauth_register($1::jsonb) as r`,
    [JSON.stringify({ client_name: 'Gemini', redirect_uris: ['https://oauth-redirect.googleusercontent.com/r/x'] })],
  )).rows[0].r;
  assert.equal(reg.ok, true);
  const clientId = reg.client.client_id as string;
  assert.match(clientId, /^cfc_[0-9a-f]{32}$/);
  assert.equal(reg.client.token_endpoint_auth_method, 'none');

  const badRedirect = (await db.query<{ r: any }>(
    `select public.integration_oauth_register($1::jsonb) as r`,
    [JSON.stringify({ redirect_uris: ['http://exemplo.com/cb'] })])).rows[0].r;
  assert.equal(badRedirect.error, 'invalid_redirect_uri');

  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const authorize = (link: string, scopes: string[]) => db.query<{ r: any }>(
    'select public.integration_oauth_authorize($1,$2,$3,$4::text[],$5,$6) as r',
    [clientId, link, 'https://oauth-redirect.googleusercontent.com/r/x', scopes, challenge, null],
  ).then(({ rows }) => rows[0].r);

  // Escopo além do link de leitura é negado: token existente não ganha poder.
  const negado = await authorize(CFK_READ, ['read', 'write']);
  assert.equal(negado.ok, false);
  assert.equal(negado.error, 'invalid_scope');

  const ok = await authorize(CFK_FULL, ['read', 'write', 'money_direct', 'report_admin']);
  assert.equal(ok.ok, true);
  const token = (params: unknown) => db.query<{ r: any }>(
    'select public.integration_oauth_token($1::jsonb) as r', [JSON.stringify(params)],
  ).then(({ rows }) => rows[0].r);

  const wrongVerifier = await token({ grant_type: 'authorization_code', client_id: clientId,
    code: ok.code, redirect_uri: 'https://oauth-redirect.googleusercontent.com/r/x',
    code_verifier: randomBytes(32).toString('base64url') });
  assert.equal(wrongVerifier.error, 'invalid_grant');

  const issued = await token({ grant_type: 'authorization_code', client_id: clientId,
    code: ok.code, redirect_uri: 'https://oauth-redirect.googleusercontent.com/r/x',
    code_verifier: verifier });
  assert.equal(issued.ok, true);
  assert.match(issued.access_token, /^cfo_[0-9a-f]{64}$/);
  assert.match(issued.refresh_token, /^cfr_[0-9a-f]{64}$/);
  assert.equal(issued.expires_in, 3600);

  // Código é de uso único.
  const replay = await token({ grant_type: 'authorization_code', client_id: clientId,
    code: ok.code, redirect_uri: 'https://oauth-redirect.googleusercontent.com/r/x',
    code_verifier: verifier });
  assert.equal(replay.error, 'invalid_grant');

  // Access token OAuth opera a conta; link cfk_ segue funcionando igual.
  assert.equal((await call(db, issued.access_token, 'resumo_carteira')).ok, true);
  assert.equal((await call(db, CFK_FULL, 'resumo_carteira')).ok, true);

  // Refresh emite access novo sem rotacionar o refresh (guia do Google).
  const refreshed = await token({ grant_type: 'refresh_token', client_id: clientId,
    refresh_token: issued.refresh_token });
  assert.equal(refreshed.ok, true);
  assert.notEqual(refreshed.access_token, issued.access_token);
  assert.equal(refreshed.refresh_token, undefined);
  assert.equal((await call(db, refreshed.access_token, 'resumo_carteira')).ok, true);

  // Revogar o link pai mata o token OAuth.
  const { rows } = await db.query<{ id: string }>(
    `select id from public.integration_tokens where name = 'completo'`);
  await db.query('select public.revoke_integration_token($1)', [rows[0].id]);
  const morto = await call(db, refreshed.access_token, 'resumo_carteira');
  assert.equal(morto.ok, false);
  const refreshMorto = await token({ grant_type: 'refresh_token', client_id: clientId,
    refresh_token: issued.refresh_token });
  assert.equal(refreshMorto.error, 'invalid_grant');
  await db.close();
});

test('escopo negado, destrutivo sem confirmação e idempotência', async () => {
  const db = await createDb();
  const conta = await call(db, CFK_FULL, 'criar_conta',
    { nome: 'Conta teste', saldo_inicial: 1000 });
  assert.equal(conta.ok, true, JSON.stringify(conta));

  const semEscopo = await call(db, CFK_READ, 'registrar_despesa',
    { descricao: 'Mercado', valor: 50, conta_id: conta.id });
  assert.equal(semEscopo.ok, false);
  assert.match(semEscopo.erro, /permissao/);

  const despesa = await call(db, CFK_FULL, 'registrar_despesa',
    { descricao: 'Mercado', valor: 50, conta_id: conta.id, chave_idempotencia: 'op-1' });
  assert.equal(despesa.ok, true, JSON.stringify(despesa));
  const repetida = await call(db, CFK_FULL, 'registrar_despesa',
    { descricao: 'Mercado', valor: 50, conta_id: conta.id, chave_idempotencia: 'op-1' });
  assert.equal(repetida.id, despesa.id);
  const saldo = await call(db, CFK_FULL, 'listar_contas');
  assert.equal(Number(saldo.contas[0].saldo), 950);

  const semConfirmar = await call(db, CFK_FULL, 'excluir_lancamento', { id: despesa.id });
  assert.equal(semConfirmar.ok, false);
  assert.match(semConfirmar.erro, /confirmar=true/);

  const excluido = await call(db, CFK_FULL, 'excluir_lancamento',
    { id: despesa.id, confirmar: true });
  assert.equal(excluido.ok, true, JSON.stringify(excluido));
  const saldo2 = await call(db, CFK_FULL, 'listar_contas');
  assert.equal(Number(saldo2.contas[0].saldo), 1000);
  await db.close();
});

test('CRUD da Carteira, extrato, documento, fatura e simulação', async () => {
  const db = await createDb();
  const conta = await call(db, CFK_FULL, 'criar_conta',
    { nome: 'Principal', banco: 'Banco X', saldo_inicial: 2000 });
  assert.equal(conta.ok, true, JSON.stringify(conta));
  const editada = await call(db, CFK_FULL, 'editar_conta',
    { conta_id: conta.id, nome: 'Principal editada' });
  assert.equal(editada.ok, true, JSON.stringify(editada));

  const cartao = await call(db, CFK_FULL, 'criar_cartao',
    { nome: 'Cartão teste', emissor: 'Banco X', limite: 5000, fecha_dia: 5, vence_dia: 12,
      conta_id: conta.id, final: '1234' });
  assert.equal(cartao.ok, true, JSON.stringify(cartao));
  const compra = await call(db, CFK_FULL, 'registrar_despesa',
    { descricao: 'Notebook', valor: 1200, cartao_id: cartao.id, parcelas: 3, categoria: 'Compras' });
  assert.equal(compra.ok, true, JSON.stringify(compra));
  const receita = await call(db, CFK_FULL, 'registrar_receita',
    { descricao: 'Salário', valor: 3000, conta_id: conta.id, categoria: 'Receita' });
  assert.equal(receita.ok, true, JSON.stringify(receita));

  const extrato = await call(db, CFK_FULL, 'extrato', {});
  assert.equal(extrato.ok, true, JSON.stringify(extrato));
  assert.equal(Number(extrato.total_entradas), 3000);
  assert.equal(Number(extrato.total_saidas), 1200);
  const categorias = await call(db, CFK_FULL, 'listar_categorias');
  assert.ok(categorias.categorias.some((c: any) => c.categoria === 'Compras'));

  const fatura = await call(db, CFK_FULL, 'detalhar_fatura', { cartao_id: cartao.id });
  assert.equal(fatura.ok, true, JSON.stringify(fatura));
  assert.equal(Number(fatura.total), 400);
  assert.equal(Number(fatura.aberto), 400);
  assert.equal(fatura.itens.length, 1);

  const simulacao = await call(db, CFK_FULL, 'simular_modalidades', { valor: 500 });
  assert.equal(simulacao.ok, true, JSON.stringify(simulacao));
  assert.equal(simulacao.opcoes_conta[0].viavel, true);
  assert.equal(Number(simulacao.opcoes_conta[0].saldo_depois), 4500);
  assert.equal(simulacao.opcoes_cartao[0].viavel, true);
  assert.ok(simulacao.opcoes_cartao[0].dias_ate_vencer >= 1);

  const doc = await call(db, CFK_FULL, 'gerar_documento_carteira', { tipo: 'extrato' });
  assert.equal(doc.ok, true, JSON.stringify(doc));
  assert.match(doc.texto, /Extrato de/);
  assert.match(doc.texto, /Notebook/, JSON.stringify(doc).slice(0, 600));
  assert.match(doc.csv, /^data;descricao;categoria;tipo;valor/m);
  assert.match(doc.csv, /-1200,00/);
  const resumo = await call(db, CFK_FULL, 'gerar_documento_carteira',
    { tipo: 'resumo_mensal', formato: 'texto' });
  assert.match(resumo.texto, /Resumo por categoria/);
  assert.equal(resumo.csv, undefined);

  const recorrencia = await call(db, CFK_FULL, 'criar_recorrencia',
    { credor: 'Imobiliária', descricao: 'Aluguel', valor: 900, dia_vencimento: 10,
      conta_id: conta.id });
  assert.equal(recorrencia.ok, true, JSON.stringify(recorrencia));
  assert.equal((await call(db, CFK_FULL, 'editar_recorrencia',
    { recorrencia_id: recorrencia.id, valor: 950 })).ok, true);
  assert.equal((await call(db, CFK_FULL, 'ativar_pausar_recorrencia',
    { recorrencia_id: recorrencia.id, ativa: false })).ok, true);
  assert.equal((await call(db, CFK_FULL, 'gerar_vencimentos_recorrencias',
    { meses: 3 })).ok, true);

  const agendamento = await call(db, CFK_FULL, 'agendar_pagamento',
    { conta_id: conta.id, valor: 100, descricao: 'Internet',
      data_prevista: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) });
  assert.equal(agendamento.ok, true, JSON.stringify(agendamento));
  const vencimentos = await call(db, CFK_FULL, 'proximos_vencimentos', { dias: 60 });
  assert.equal(vencimentos.ok, true, JSON.stringify(vencimentos));
  assert.ok(vencimentos.vencimentos.some((v: any) => v.tipo === 'agendamento'));
  assert.equal((await call(db, CFK_FULL, 'cancelar_agendamento',
    { agendamento_id: agendamento.id, confirmar: true })).ok, true);

  const ajuste = await call(db, CFK_FULL, 'ajustar_saldo_conta',
    { conta_id: conta.id, saldo_real: 4990, confirmar: true, motivo: 'Conferência' });
  assert.equal(ajuste.ok, true, JSON.stringify(ajuste));
  assert.equal(Number(ajuste.saldo_antes), 5000);
  assert.equal(Number(ajuste.saldo_depois), 4990);

  const pagar = await call(db, CFK_FULL, 'criar_conta_a_pagar',
    { credor: 'Loja', descricao: 'Parcela loja', valor: 200 });
  assert.equal(pagar.ok, true, JSON.stringify(pagar));
  const docPagar = await call(db, CFK_FULL, 'gerar_documento_carteira',
    { tipo: 'contas_a_pagar' });
  assert.equal(Number(docPagar.total_aberto), 200);
  assert.equal((await call(db, CFK_FULL, 'cancelar_conta_a_pagar',
    { conta_a_pagar_id: pagar.id, confirmar: true })).ok, true);

  // Isolamento: outro dono não enxerga nada desta conta.
  const hash = createHash('sha256').update(`cfk_${'d'.repeat(64)}`).digest('hex');
  await db.query(
    `insert into public.integration_tokens(owner_user_id, name, token_hash, token_prefix, scopes)
     values ($1, 'outro', $2, 'cfk_dddd', array['read','write'])`, [OTHER, hash]);
  const alheio = await call(db, `cfk_${'d'.repeat(64)}`, 'listar_contas');
  assert.deepEqual(alheio.contas, []);
  await db.close();
});

const insertToken = async (db: PGlite, secret: string, scopes: string[]) => {
  await db.query(
    `insert into public.integration_tokens(owner_user_id, name, token_hash, token_prefix, scopes)
     values ($1, $2, $3, $4, $5::text[])`,
    [OWNER, secret.slice(4, 12), createHash('sha256').update(secret).digest('hex'),
     secret.slice(0, 8), scopes]);
  return secret;
};
const count = async (db: PGlite, sql: string) =>
  Number((await db.query<{ n: string }>(sql)).rows[0].n);

test('P2-1: chave_idempotencia nas 5 criações devolve o original sem duplicar', async () => {
  const db = await createDb();
  const conta = await call(db, CFK_FULL, 'criar_conta',
    { nome: 'Idempotente', saldo_inicial: 500, chave_idempotencia: 'conta-1' });
  const contaReplay = await call(db, CFK_FULL, 'criar_conta',
    { nome: 'Idempotente', saldo_inicial: 500, chave_idempotencia: 'conta-1' });
  assert.equal(contaReplay.id, conta.id);
  assert.equal(contaReplay.replay_idempotente, true);
  assert.equal(await count(db, 'select count(*) n from public.personal_wallet_accounts'), 1);

  const cartao = await call(db, CFK_FULL, 'criar_cartao',
    { nome: 'Cartão idem', limite: 1000, conta_id: conta.id, chave_idempotencia: 'cartao-1' });
  const cartaoReplay = await call(db, CFK_FULL, 'criar_cartao',
    { nome: 'Cartão idem', limite: 1000, conta_id: conta.id, chave_idempotencia: 'cartao-1' });
  assert.equal(cartaoReplay.id, cartao.id);
  assert.equal(await count(db, 'select count(*) n from public.personal_wallet_cards'), 1);

  const cliente = await call(db, CFK_FULL, 'criar_cliente',
    { nome: 'Cliente Idem', chave_idempotencia: 'cliente-1' });
  const clienteReplay = await call(db, CFK_FULL, 'criar_cliente',
    { nome: 'Cliente Idem', chave_idempotencia: 'cliente-1' });
  assert.equal(clienteReplay.id, cliente.id);
  assert.equal(await count(db, 'select count(*) n from public.clientes'), 1);

  const pagar = await call(db, CFK_FULL, 'criar_conta_a_pagar',
    { credor: 'Loja', descricao: 'Parcela', valor: 200, chave_idempotencia: 'pagar-1' });
  const pagarReplay = await call(db, CFK_FULL, 'criar_conta_a_pagar',
    { credor: 'Loja', descricao: 'Parcela', valor: 200, chave_idempotencia: 'pagar-1' });
  assert.equal(pagarReplay.id, pagar.id);
  assert.equal(await count(db, 'select count(*) n from public.personal_wallet_payables'), 1);

  const recorrencia = await call(db, CFK_FULL, 'criar_recorrencia',
    { credor: 'Imobiliária', descricao: 'Aluguel', valor: 900, dia_vencimento: 10,
      conta_id: conta.id, chave_idempotencia: 'rec-1' });
  const recorrenciaReplay = await call(db, CFK_FULL, 'criar_recorrencia',
    { credor: 'Imobiliária', descricao: 'Aluguel', valor: 900, dia_vencimento: 10,
      conta_id: conta.id, chave_idempotencia: 'rec-1' });
  assert.equal(recorrenciaReplay.id, recorrencia.id);
  assert.equal(await count(db,
    'select count(*) n from public.personal_wallet_recurring_obligations'), 1);

  // Mesma chave com argumentos diferentes é erro, não replay silencioso.
  const divergente = await call(db, CFK_FULL, 'criar_conta',
    { nome: 'Outra', saldo_inicial: 500, chave_idempotencia: 'conta-1' });
  assert.equal(divergente.ok, false);
  assert.match(divergente.erro, /argumentos diferentes/);
  assert.equal(await count(db, 'select count(*) n from public.personal_wallet_accounts'), 1);

  // Escopo é o token: outro link do mesmo dono com a mesma chave cria o seu.
  const outro = await insertToken(db, `cfk_${'e'.repeat(64)}`, ['read', 'write']);
  const contaOutro = await call(db, outro, 'criar_conta',
    { nome: 'Idempotente', saldo_inicial: 500, chave_idempotencia: 'conta-1' });
  assert.equal(contaOutro.ok, true, JSON.stringify(contaOutro));
  assert.notEqual(contaOutro.id, conta.id);
  await db.close();
});

test('P2-2: editar_cartao CANCELED sem confirmar é recusado e nada muda', async () => {
  const db = await createDb();
  const cartao = await call(db, CFK_FULL, 'criar_cartao', { nome: 'Cartão', limite: 1000 });
  const recusado = await call(db, CFK_FULL, 'editar_cartao',
    { cartao_id: cartao.id, nome: 'Nome novo', situacao: 'CANCELED' });
  assert.equal(recusado.ok, false);
  assert.match(recusado.erro, /confirmar=true/);
  const { rows } = await db.query<{ nickname: string; status: string }>(
    'select nickname, status from public.personal_wallet_cards where id = $1', [cartao.id]);
  assert.deepEqual(rows[0], { nickname: 'Cartão', status: 'ACTIVE' });

  const invalida = await call(db, CFK_FULL, 'editar_cartao',
    { cartao_id: cartao.id, situacao: 'APAGADO', confirmar: true });
  assert.equal(invalida.ok, false);
  assert.match(invalida.erro, /Situacao invalida/);

  const confirmado = await call(db, CFK_FULL, 'editar_cartao',
    { cartao_id: cartao.id, situacao: 'CANCELED', confirmar: true });
  assert.equal(confirmado.ok, true, JSON.stringify(confirmado));
  assert.equal(await count(db,
    `select count(*) n from public.personal_wallet_cards where status = 'CANCELED'`), 1);
  await db.close();
});

test('P2-3: DCR com limite por origem, expiração de não usados e despejo sob pressão', async () => {
  const db = await createDb();
  const register = (extra: Record<string, unknown> = {}) => db.query<{ r: any }>(
    'select public.integration_oauth_register($1::jsonb) as r',
    [JSON.stringify({ client_name: 'App', redirect_uris: ['https://exemplo.com/cb'], ...extra })],
  ).then(({ rows }) => rows[0].r);

  for (let i = 0; i < 20; i++) {
    assert.equal((await register({ _origin_hash: 'origem-a' })).ok, true, `registro ${i}`);
  }
  const barrado = await register({ _origin_hash: 'origem-a' });
  assert.equal(barrado.ok, false);
  assert.equal(barrado.error, 'temporarily_unavailable');
  assert.equal((await register({ _origin_hash: 'origem-b' })).ok, true);

  // Cliente que nunca autorizou expira em 7 dias na próxima limpeza.
  await db.query(`insert into public.integration_oauth_clients(client_id, client_name, redirect_uris, created_at)
    values ('cfc_velho_sem_uso', 'Velho', array['https://exemplo.com/cb'], now() - interval '8 days')`);
  assert.equal((await register()).ok, true);
  assert.equal(await count(db,
    `select count(*) n from public.integration_oauth_clients where client_id = 'cfc_velho_sem_uso'`), 0);

  // Sob pressão (>= 1000), saem não usados antigos; quem usou e quem acabou
  // de registrar ficam, e o cadastro novo passa (sem trava permanente).
  const usado = await register();
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const auth = (await db.query<{ r: any }>(
    'select public.integration_oauth_authorize($1,$2,$3,$4::text[],$5,$6) as r',
    [usado.client.client_id, CFK_FULL, 'https://exemplo.com/cb', ['read'], challenge, null],
  )).rows[0].r;
  assert.equal(auth.ok, true, JSON.stringify(auth));
  await db.query(`insert into public.integration_oauth_clients(client_id, client_name, redirect_uris, created_at)
    values ('cfc_recente_sem_uso', 'Recente', array['https://exemplo.com/cb'], now())`);
  await db.query(`insert into public.integration_oauth_clients(client_id, client_name, redirect_uris, created_at)
    select 'cfc_spam_' || g, 'Spam', array['https://exemplo.com/cb'], now() - interval '2 hours'
      from generate_series(1, 1000) g`);
  const antes = await count(db, 'select count(*) n from public.integration_oauth_clients');
  assert.ok(antes >= 1000);
  const novo = await register();
  assert.equal(novo.ok, true, JSON.stringify(novo));
  assert.ok(await count(db, 'select count(*) n from public.integration_oauth_clients') < antes);
  assert.equal(await count(db,
    `select count(*) n from public.integration_oauth_clients where client_id = '${usado.client.client_id}'`), 1);
  assert.equal(await count(db,
    `select count(*) n from public.integration_oauth_clients where client_id = 'cfc_recente_sem_uso'`), 1);
  await db.close();
});

test('P2-4: efetivar_agendamento e ajustar_saldo_conta exigem escopo de dinheiro', async () => {
  const db = await createDb();
  const rw = await insertToken(db, `cfk_${'f'.repeat(64)}`, ['read', 'write']);
  const money = await insertToken(db, `cfk_${'1'.repeat(64)}`, ['read', 'write', 'money']);
  const conta = await call(db, CFK_FULL, 'criar_conta', { nome: 'Principal', saldo_inicial: 1000 });
  const agendamento = await call(db, CFK_FULL, 'agendar_pagamento',
    { conta_id: conta.id, valor: 100, descricao: 'Internet',
      data_prevista: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) });
  assert.equal(agendamento.ok, true, JSON.stringify(agendamento));

  const efetivarRw = await call(db, rw, 'efetivar_agendamento',
    { agendamento_id: agendamento.id });
  assert.equal(efetivarRw.ok, false);
  assert.match(efetivarRw.erro, /permissao para movimentar dinheiro/);
  const ajustarRw = await call(db, rw, 'ajustar_saldo_conta',
    { conta_id: conta.id, saldo_real: 900, confirmar: true });
  assert.equal(ajustarRw.ok, false);
  assert.match(ajustarRw.erro, /permissao para movimentar dinheiro/);
  assert.equal(await count(db,
    `select count(*) n from public.personal_wallet_pending_operations where status = 'PENDING'`), 1);

  // Com money (aprovação): vira pedido no app, com resumo claro.
  const efetivarMoney = await call(db, money, 'efetivar_agendamento',
    { agendamento_id: agendamento.id });
  assert.equal(efetivarMoney.status, 'aguardando_aprovacao', JSON.stringify(efetivarMoney));
  assert.match(efetivarMoney.resumo, /Efetivar agora o agendamento "Internet"/);
  const ajustarMoney = await call(db, money, 'ajustar_saldo_conta',
    { conta_id: conta.id, saldo_real: 900, confirmar: true });
  assert.equal(ajustarMoney.status, 'aguardando_aprovacao', JSON.stringify(ajustarMoney));
  assert.match(ajustarMoney.resumo, /Ajustar o saldo da conta Principal/);

  // Com money_direct: executa na hora.
  const efetivado = await call(db, CFK_FULL, 'efetivar_agendamento',
    { agendamento_id: agendamento.id });
  assert.equal(efetivado.ok, true, JSON.stringify(efetivado));
  const ajuste = await call(db, CFK_FULL, 'ajustar_saldo_conta',
    { conta_id: conta.id, saldo_real: 850, confirmar: true });
  assert.equal(ajuste.ok, true, JSON.stringify(ajuste));
  assert.equal(Number(ajuste.saldo_antes), 900);
  assert.equal(Number(ajuste.saldo_depois), 850);
  await db.close();
});

test('P2-5+P3: totais sem dupla contagem, CSV escapado e truncamento avisado', async () => {
  const db = await createDb();
  const conta = await call(db, CFK_FULL, 'criar_conta', { nome: 'Principal', saldo_inicial: 5000 });
  const cartao = await call(db, CFK_FULL, 'criar_cartao',
    { nome: 'Cartão', limite: 5000, conta_id: conta.id });
  await call(db, CFK_FULL, 'registrar_despesa',
    { descricao: 'Notebook', valor: 1200, cartao_id: cartao.id, categoria: 'Compras' });
  await call(db, CFK_FULL, 'registrar_receita',
    { descricao: 'Salário', valor: 3000, conta_id: conta.id, categoria: 'Receita' });
  await call(db, CFK_FULL, 'registrar_despesa',
    { descricao: '=2+5+cmd', valor: 10, conta_id: conta.id, categoria: '@SUM(A1)' });
  // Pagamento da fatura (liquidação da compra já contada) e pagamento de
  // conta a pagar (saída de verdade), como as RPCs canônicas gravam.
  await db.query(`insert into public.personal_wallet_account_operations(
      owner_user_id, request_id, operation_type, from_account_id, amount, description, category, operation_date)
    values ($1, '33333333-3333-4333-8333-333333333333', 'PAYMENT', $2, 1200,
            'Pagamento de fatura - Cartão - 12/2026', 'Cartao de credito', private.integration_manaus_today()),
           ($1, '44444444-4444-4444-8444-444444444444', 'PAYMENT', $2, 200,
            'Pagamento: Loja', 'Contas a pagar', private.integration_manaus_today())`, [OWNER, conta.id]);
  await db.query(`insert into public.personal_wallet_invoice_payments(
      owner_user_id, card_id, due_month, account_id, amount, request_id)
    values ($1, $2, date_trunc('month', private.integration_manaus_today())::date, $3, 1200,
            '33333333-3333-4333-8333-333333333333')`, [OWNER, cartao.id, conta.id]);

  const extrato = await call(db, CFK_FULL, 'extrato', {});
  assert.equal(Number(extrato.total_entradas), 3000);
  assert.equal(Number(extrato.total_saidas), 1410); // 1200 compra + 10 + 200, sem a fatura de novo
  assert.equal(Number(extrato.total_pagamentos_fatura), 1200);
  const pagamentoFatura = extrato.lancamentos.find((l: any) => l.eh_pagamento_fatura);
  assert.equal(pagamentoFatura.sinal, 0);
  assert.ok(!extrato.por_categoria.some((c: any) => c.categoria === 'Cartao de credito'));
  assert.equal(extrato.truncado, false);

  const doc = await call(db, CFK_FULL, 'gerar_documento_carteira', { tipo: 'extrato' });
  assert.match(doc.texto, /Saidas: R\$ 1[.,]410/);
  assert.match(doc.texto, /Pagamentos de fatura no periodo/);
  assert.match(doc.texto, /sem dupla contagem/);
  assert.ok(doc.csv.includes("'=2+5+cmd"), doc.csv);
  assert.ok(doc.csv.includes("'@SUM(A1)"), doc.csv);
  assert.equal(Number(doc.total_saidas), 1410);
  assert.equal(doc.truncado, false);

  const resumo = await call(db, CFK_FULL, 'gerar_documento_carteira',
    { tipo: 'resumo_mensal', formato: 'texto' });
  assert.match(resumo.texto, /Compras: entradas R\$ 0[.,]00 \| saidas R\$ 1[.,]200/);
  assert.ok(!resumo.texto.includes('Cartao de credito:'));

  // Truncamento: lista parcial, totais completos, aviso explícito.
  await db.query(`insert into public.personal_wallet_expenses(
      owner_user_id, description, amount, category, expense_date)
    select $1, 'Massa ' || g, 1, 'Massa', private.integration_manaus_today() from generate_series(1, 501) g`, [OWNER]);
  const docTruncado = await call(db, CFK_FULL, 'gerar_documento_carteira', { tipo: 'extrato' });
  assert.equal(docTruncado.truncado, true);
  assert.equal(docTruncado.exibidos, 500);
  assert.ok(docTruncado.quantidade > 500);
  assert.match(docTruncado.texto, /AVISO: documento truncado/);
  assert.match(docTruncado.csv, /# AVISO: documento truncado/);
  const extratoCurto = await call(db, CFK_FULL, 'extrato', { limite: 10 });
  assert.equal(extratoCurto.truncado, true);
  assert.equal(extratoCurto.exibidos, 10);
  await db.close();
});

test('P3: nome declarado sanitizado, URL inteira colada e verifier PKCE validado', async () => {
  const db = await createDb();
  const reg = (await db.query<{ r: any }>(
    'select public.integration_oauth_register($1::jsonb) as r',
    [JSON.stringify({ client_name: `Gemini\u0007\u202e ${'x'.repeat(100)}`,
      redirect_uris: ['https://exemplo.com/cb'] })])).rows[0].r;
  assert.equal(reg.ok, true);
  assert.ok(reg.client.client_name.length <= 60, reg.client.client_name);
  assert.ok(!/[\u0007\u202e]/.test(reg.client.client_name));

  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const auth = (await db.query<{ r: any }>(
    'select public.integration_oauth_authorize($1,$2,$3,$4::text[],$5,$6) as r',
    [reg.client.client_id,
     `https://exemplo.supabase.co/functions/v1/capitalflow-mcp/${CFK_FULL}`,
     'https://exemplo.com/cb', ['read'], challenge, null])).rows[0].r;
  assert.equal(auth.ok, true, JSON.stringify(auth));

  const token = (codeVerifier: string) => db.query<{ r: any }>(
    'select public.integration_oauth_token($1::jsonb) as r',
    [JSON.stringify({ grant_type: 'authorization_code', client_id: reg.client.client_id,
      code: auth.code, redirect_uri: 'https://exemplo.com/cb', code_verifier: codeVerifier })],
  ).then(({ rows }) => rows[0].r);
  assert.equal((await token('curto')).error, 'invalid_grant');
  assert.equal((await token('!'.repeat(43))).error, 'invalid_grant');
  assert.equal((await token(verifier)).ok, true);
  await db.close();
});

test('P2-3b: DCR serializado por trava e origem ausente limitada no balde comum', async () => {
  const db = await createDb();
  const register = (extra: Record<string, unknown> = {}) => db.query<{ r: any }>(
    'select public.integration_oauth_register($1::jsonb) as r',
    [JSON.stringify({ client_name: 'App', redirect_uris: ['https://exemplo.com/cb'], ...extra })],
  ).then(({ rows }) => rows[0].r);

  // Serialização determinística: as travas consultivas (global + origem)
  // são tomadas ANTES da contagem — ordem travada no texto da migration e
  // travas de verdade seguradas na transação (pg_locks). O PGlite é uma
  // conexão só e serializa as queries, então ele não reproduz a corrida
  // entre conexões do Postgres real; quem fecha a corrida lá é a trava.
  const lockGlobal = migration.indexOf("pg_advisory_xact_lock(hashtextextended('integration_oauth_register:global'");
  const lockOrigem = migration.indexOf("pg_advisory_xact_lock(hashtextextended('integration_oauth_register:origem:'");
  const contagem = migration.indexOf('where origin_hash = v_origin');
  assert.ok(lockGlobal >= 0 && lockOrigem > lockGlobal && contagem > lockOrigem,
    'travas global e por origem antes da contagem, nessa ordem');
  await db.query('begin');
  assert.equal((await register({ _origin_hash: 'origem-trava' })).ok, true);
  const travas = await count(db,
    `select count(*) n from pg_locks
      where locktype = 'advisory' and pid = pg_backend_pid() and granted`);
  assert.ok(travas >= 2, `esperava >=2 travas consultivas, vi ${travas}`);
  await db.query('commit');

  // Teto por origem vale também com pedidos "paralelos" (Promise.all).
  const resultados = await Promise.all(
    Array.from({ length: 30 }, () => register({ _origin_hash: 'origem-paralela' })));
  assert.equal(resultados.filter((r) => r.ok).length, 20);
  assert.equal(resultados.filter((r) => !r.ok && r.error === 'temporarily_unavailable').length, 10);

  // Origem ausente não é ilimitada: 20 no balde 'sem-origem', 21º recusado,
  // e vazio/nulo caem no mesmo balde. Outra origem segue registrando.
  for (let i = 0; i < 20; i++) {
    assert.equal((await register()).ok, true, `sem origem ${i}`);
  }
  const barrado = await register();
  assert.equal(barrado.ok, false);
  assert.equal(barrado.error, 'temporarily_unavailable');
  assert.equal((await register({ _origin_hash: '' })).ok, false);
  assert.equal((await register({ _origin_hash: null })).ok, false);
  assert.equal((await register({ _origin_hash: 'origem-outra' })).ok, true);
  await db.close();
});

test('P3: teto no resumo/execução, sinal por direção e categoria reservada', async () => {
  const db = await createDb();
  const money = await insertToken(db, `cfk_${'2'.repeat(64)}`, ['read', 'write', 'money']);
  const conta = await call(db, CFK_FULL, 'criar_conta', { nome: 'Principal', saldo_inicial: 5000 });
  assert.equal(conta.ok, true, JSON.stringify(conta));

  // P3-1: saldo_real/valor acima do teto do amount_arg é recusado no
  // resumo (aprovação) e na execução direta — nunca vira 'R$ ########'.
  const ajusteResumo = await call(db, money, 'ajustar_saldo_conta',
    { conta_id: conta.id, saldo_real: 1000000000, confirmar: true });
  assert.equal(ajusteResumo.ok, false, JSON.stringify(ajusteResumo));
  assert.match(ajusteResumo.erro, /999\.999\.999,99/);
  const ajusteDireto = await call(db, CFK_FULL, 'ajustar_saldo_conta',
    { conta_id: conta.id, saldo_real: 1000000000, confirmar: true });
  assert.equal(ajusteDireto.ok, false, JSON.stringify(ajusteDireto));
  assert.equal(await count(db,
    `select count(*) n from public.integration_pending_actions where status = 'PENDING'`), 0);

  const agendamento = await call(db, CFK_FULL, 'agendar_pagamento',
    { conta_id: conta.id, valor: 100, descricao: 'Internet',
      data_prevista: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) });
  assert.equal(agendamento.ok, true, JSON.stringify(agendamento));
  const efetivarResumo = await call(db, money, 'efetivar_agendamento',
    { agendamento_id: agendamento.id, valor: 1000000000 });
  assert.equal(efetivarResumo.ok, false, JSON.stringify(efetivarResumo));
  const efetivarDireto = await call(db, CFK_FULL, 'efetivar_agendamento',
    { agendamento_id: agendamento.id, valor: 1000000000 });
  assert.equal(efetivarDireto.ok, false, JSON.stringify(efetivarDireto));
  // Valor já gravado acima do teto (legado) também não passa sem valor novo.
  const legado = (await db.query<{ id: string }>(
    `insert into public.personal_wallet_pending_operations(
       owner_user_id, account_id, direction, description, amount, expected_date, request_id)
     values ($1, $2, 'OUT', 'Legado gigante', 2000000000, private.integration_manaus_today(),
             '55555555-5555-4555-8555-555555555555') returning id`,
    [OWNER, conta.id])).rows[0].id;
  assert.equal((await call(db, money, 'efetivar_agendamento',
    { agendamento_id: legado })).ok, false);
  assert.equal((await call(db, CFK_FULL, 'efetivar_agendamento',
    { agendamento_id: legado })).ok, false);
  assert.equal(await count(db,
    `select count(*) n from public.personal_wallet_pending_operations where status = 'PENDING'`), 2);

  // P3-2: sinal/tipo pela direção — LOAN_REPAYMENT e CAPITAL_SYNC positivo
  // (só to_account) são entrada; desembolso/sync negativo/externa, saída.
  await db.query(`insert into public.personal_wallet_account_operations(
      owner_user_id, request_id, operation_type, from_account_id, to_account_id,
      amount, description, category, operation_date)
    values
      ($1, '66666666-6666-4666-8666-666666666661', 'LOAN_REPAYMENT', null, $2, 700, 'Recebimento emprestimo', 'Emprestimo', private.integration_manaus_today()),
      ($1, '66666666-6666-4666-8666-666666666662', 'CAPITAL_SYNC', null, $2, 300, 'Sync positivo', 'Capital', private.integration_manaus_today()),
      ($1, '66666666-6666-4666-8666-666666666663', 'CAPITAL_SYNC', $2, null, 50, 'Sync negativo', 'Capital', private.integration_manaus_today()),
      ($1, '66666666-6666-4666-8666-666666666664', 'LOAN_DISBURSEMENT', $2, null, 400, 'Desembolso', 'Emprestimo', private.integration_manaus_today()),
      ($1, '66666666-6666-4666-8666-666666666665', 'EXTERNAL_TRANSFER', $2, null, 60, 'Transferencia externa', 'Outros', private.integration_manaus_today())`,
    [OWNER, conta.id]);
  const extrato = await call(db, CFK_FULL, 'extrato', {});
  assert.equal(Number(extrato.total_entradas), 1000, JSON.stringify(extrato));
  assert.equal(Number(extrato.total_saidas), 510, JSON.stringify(extrato));
  const porDescricao = new Map<string, any>(extrato.lancamentos.map((l: any) => [l.descricao, l]));
  assert.equal(porDescricao.get('Recebimento emprestimo').sinal, 1);
  assert.equal(porDescricao.get('Recebimento emprestimo').tipo, 'receita');
  assert.equal(porDescricao.get('Sync positivo').sinal, 1);
  assert.equal(porDescricao.get('Sync negativo').sinal, -1);
  assert.equal(porDescricao.get('Desembolso').sinal, -1);
  const ultimos = await call(db, CFK_FULL, 'ultimos_lancamentos', { limite: 30 });
  const ultimoPorDescricao = new Map<string, any>(ultimos.lancamentos.map((l: any) => [l.descricao, l]));
  assert.equal(ultimoPorDescricao.get('Recebimento emprestimo').tipo, 'receita');
  assert.equal(ultimoPorDescricao.get('Sync positivo').tipo, 'receita');
  assert.equal(ultimoPorDescricao.get('Desembolso').tipo, 'saida');
  const doc = await call(db, CFK_FULL, 'gerar_documento_carteira', { tipo: 'extrato' });
  assert.match(doc.texto, /\+ R\$ 700/);
  assert.equal(Number(doc.total_entradas), 1000);

  // P3-3: trocar categoria de PAYMENT para a reservada é recusado e a
  // saída continua em total_saidas; edição comum segue funcionando.
  const pagamento = (await db.query<{ id: string }>(
    `insert into public.personal_wallet_account_operations(
       owner_user_id, request_id, operation_type, from_account_id, amount, description, category, operation_date)
     values ($1, '77777777-7777-4777-8777-777777777777', 'PAYMENT', $2, 200,
             'Pagamento: Loja', 'Contas a pagar', private.integration_manaus_today()) returning id`,
    [OWNER, conta.id])).rows[0].id;
  const forjado = await call(db, CFK_FULL, 'editar_lancamento',
    { id: pagamento, categoria: 'Cartao de credito' });
  assert.equal(forjado.ok, false, JSON.stringify(forjado));
  assert.match(forjado.erro, /reservada/);
  assert.equal((await call(db, CFK_FULL, 'editar_lancamento',
    { id: pagamento, categoria: 'cartão de crédito' })).ok, false);
  const extrato2 = await call(db, CFK_FULL, 'extrato', {});
  assert.equal(Number(extrato2.total_saidas), 710);
  assert.equal(Number(extrato2.total_pagamentos_fatura), 0);
  const edicaoComum = await call(db, CFK_FULL, 'editar_lancamento',
    { id: pagamento, categoria: 'Moradia' });
  assert.equal(edicaoComum.ok, true, JSON.stringify(edicaoComum));
  await db.close();
});
