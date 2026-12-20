-- Cofrinho com metas e poupança (20/12/2026).
-- Guardar NÃO é gasto e retirar NÃO é receita: o dinheiro sai da conta para a
-- meta (SAVINGS_DEPOSIT) e volta (SAVINGS_WITHDRAW); o total da carteira
-- (contas + cofrinhos) não muda. Conta espelhada em fonte de capital move os
-- dois saldos juntos, exigindo igualdade prévia (mesma regra do recebimento).
-- Aditiva e idempotente. Contrato p/ SimpleCapital: docs/COFRINHO_CONTRATO.md.

create table if not exists public.personal_wallet_savings_goals (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  target_amount numeric(14,2) not null check (target_amount > 0),
  saved_amount numeric(14,2) not null default 0 check (saved_amount >= 0),
  create_request_id uuid not null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id, create_request_id)
);
create table if not exists public.personal_wallet_savings_movements (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  goal_id uuid not null references public.personal_wallet_savings_goals(id) on delete restrict,
  account_id uuid not null references public.personal_wallet_accounts(id) on delete restrict,
  operation_id uuid references public.personal_wallet_account_operations(id) on delete restrict,
  kind text not null check (kind in ('DEPOSIT', 'WITHDRAW')),
  amount numeric(14,2) not null check (amount > 0),
  saved_after numeric(14,2) not null check (saved_after >= 0),
  request_id uuid not null,
  created_at timestamptz not null default now(),
  unique (owner_user_id, request_id)
);
create index if not exists wallet_savings_goals_owner_idx
  on public.personal_wallet_savings_goals (owner_user_id, archived_at, created_at);
create index if not exists wallet_savings_movements_goal_idx
  on public.personal_wallet_savings_movements (goal_id, created_at desc);

alter table public.personal_wallet_savings_goals enable row level security;
alter table public.personal_wallet_savings_movements enable row level security;
revoke all on public.personal_wallet_savings_goals from public, anon, authenticated;
revoke all on public.personal_wallet_savings_movements from public, anon, authenticated;
grant select on public.personal_wallet_savings_goals to authenticated;
grant select on public.personal_wallet_savings_movements to authenticated;
drop policy if exists wallet_savings_goals_owner_read on public.personal_wallet_savings_goals;
create policy wallet_savings_goals_owner_read on public.personal_wallet_savings_goals
  for select to authenticated
  using (owner_user_id = (select auth.uid()) and (select public.can_access_personal_wallet()));
drop policy if exists wallet_savings_movements_owner_read on public.personal_wallet_savings_movements;
create policy wallet_savings_movements_owner_read on public.personal_wallet_savings_movements
  for select to authenticated
  using (owner_user_id = (select auth.uid()) and (select public.can_access_personal_wallet()));

-- Novos tipos de operação do cofrinho (fora de gasto/receita/fluxo).
alter table public.personal_wallet_account_operations
  drop constraint if exists personal_wallet_account_operations_operation_type_check;
alter table public.personal_wallet_account_operations
  add constraint personal_wallet_account_operations_operation_type_check
  check (operation_type = any (array['INCOME','RECEIPT','EXPENSE','PAYMENT','TRANSFER',
    'EXTERNAL_TRANSFER','LOAN_DISBURSEMENT','LOAN_REPAYMENT','CAPITAL_TRANSFER',
    'SAVINGS_DEPOSIT','SAVINGS_WITHDRAW']));
alter table public.personal_wallet_account_operations
  drop constraint if exists personal_wallet_operation_accounts_match;
alter table public.personal_wallet_account_operations
  add constraint personal_wallet_operation_accounts_match check (
    ((operation_type = any (array['INCOME','RECEIPT','LOAN_REPAYMENT','CAPITAL_TRANSFER','SAVINGS_WITHDRAW']))
      and from_account_id is null and to_account_id is not null)
    or ((operation_type = any (array['EXPENSE','PAYMENT','EXTERNAL_TRANSFER','LOAN_DISBURSEMENT','SAVINGS_DEPOSIT']))
      and from_account_id is not null and to_account_id is null)
    or (operation_type = 'TRANSFER' and from_account_id is not null
      and to_account_id is not null and from_account_id <> to_account_id));

create or replace function public.personal_wallet_create_savings_goal(
  p_name text, p_target_amount numeric, p_request_id uuid
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_goal public.personal_wallet_savings_goals%rowtype;
begin
  if v_user is null or not public.can_access_personal_wallet() then
    raise exception 'Acesso nao autorizado.';
  end if;
  if p_request_id is null or char_length(v_name) not between 1 and 120
     or p_target_amount is null or p_target_amount <= 0
     or p_target_amount > 999999999999.99 or p_target_amount <> round(p_target_amount, 2) then
    raise exception 'Meta invalida: nome e alvo positivo com duas casas decimais.';
  end if;
  select * into v_goal from public.personal_wallet_savings_goals
   where owner_user_id = v_user and create_request_id = p_request_id;
  if found then
    if v_goal.name <> v_name or v_goal.target_amount <> p_target_amount then
      raise exception 'Identificador reutilizado para valores diferentes.';
    end if;
    return jsonb_build_object('goal_id', v_goal.id, 'replayed', true);
  end if;
  insert into public.personal_wallet_savings_goals
    (owner_user_id, name, target_amount, create_request_id)
  values (v_user, v_name, p_target_amount, p_request_id)
  returning * into v_goal;
  return jsonb_build_object('goal_id', v_goal.id, 'replayed', false);
end;
$$;

create or replace function public.personal_wallet_move_savings_goal(
  p_goal_id uuid, p_account_id uuid, p_kind text, p_amount numeric, p_request_id uuid
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_kind text := upper(btrim(coalesce(p_kind, '')));
  v_goal public.personal_wallet_savings_goals%rowtype;
  v_account public.personal_wallet_accounts%rowtype;
  v_movement public.personal_wallet_savings_movements%rowtype;
  v_delta numeric;
  v_operation uuid;
  v_today date := (now() at time zone 'America/Manaus')::date;
begin
  if v_user is null or not public.can_access_personal_wallet() then
    raise exception 'Acesso nao autorizado.';
  end if;
  if p_goal_id is null or p_account_id is null or p_request_id is null
     or v_kind not in ('DEPOSIT', 'WITHDRAW')
     or p_amount is null or p_amount <= 0 or p_amount > 999999999999.99
     or p_amount <> round(p_amount, 2) then
    raise exception 'Movimento de cofrinho invalido.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':' || p_request_id::text, 20261220));
  select * into v_movement from public.personal_wallet_savings_movements
   where owner_user_id = v_user and request_id = p_request_id;
  if found then
    if v_movement.goal_id <> p_goal_id or v_movement.account_id <> p_account_id
       or v_movement.kind <> v_kind or v_movement.amount <> p_amount then
      raise exception 'Identificador reutilizado para valores diferentes.';
    end if;
    return jsonb_build_object('goal_id', p_goal_id, 'saved_amount', v_movement.saved_after,
      'operation_id', v_movement.operation_id, 'replayed', true);
  end if;
  select * into v_goal from public.personal_wallet_savings_goals
   where id = p_goal_id and owner_user_id = v_user for update;
  if not found or v_goal.archived_at is not null then
    raise exception 'Meta nao encontrada ou arquivada.';
  end if;
  select * into v_account from public.personal_wallet_accounts
   where id = p_account_id and owner_user_id = v_user for update;
  if not found or v_account.archived_at is not null then
    raise exception 'Conta nao encontrada ou arquivada.';
  end if;
  if v_kind = 'DEPOSIT' and v_account.balance < p_amount then
    raise exception 'Saldo insuficiente na conta para guardar esse valor.';
  end if;
  if v_kind = 'WITHDRAW' and v_goal.saved_amount < p_amount then
    raise exception 'Valor maior que o guardado na meta.';
  end if;
  v_delta := case when v_kind = 'DEPOSIT' then -p_amount else p_amount end;
  if v_account.capital_source_id is not null then
    perform 1 from public.fontes where id = v_account.capital_source_id
      and balance = v_account.balance and archived_at is null for update;
    if not found then
      raise exception 'Saldo da conta e da fonte espelhada divergentes; concilie antes do cofrinho.';
    end if;
    update public.fontes set balance = round(balance + v_delta, 2)
     where id = v_account.capital_source_id;
  end if;
  update public.personal_wallet_accounts
     set balance = round(balance + v_delta, 2), updated_at = now()
   where id = v_account.id;
  update public.personal_wallet_savings_goals
     set saved_amount = round(saved_amount - v_delta, 2), updated_at = now()
   where id = v_goal.id
   returning * into v_goal;
  insert into public.personal_wallet_account_operations
    (owner_user_id, request_id, operation_type, from_account_id, to_account_id,
     amount, description, category, operation_date, occurred_at)
  values (v_user, p_request_id,
    case when v_kind = 'DEPOSIT' then 'SAVINGS_DEPOSIT' else 'SAVINGS_WITHDRAW' end,
    case when v_kind = 'DEPOSIT' then v_account.id end,
    case when v_kind = 'WITHDRAW' then v_account.id end,
    p_amount,
    case when v_kind = 'DEPOSIT' then 'Guardado no cofrinho: ' else 'Retirado do cofrinho: ' end || v_goal.name,
    'Cofrinho', v_today, now())
  returning id into v_operation;
  insert into public.personal_wallet_savings_movements
    (owner_user_id, goal_id, account_id, operation_id, kind, amount, saved_after, request_id)
  values (v_user, v_goal.id, v_account.id, v_operation, v_kind, p_amount, v_goal.saved_amount, p_request_id);
  return jsonb_build_object('goal_id', v_goal.id, 'saved_amount', v_goal.saved_amount,
    'operation_id', v_operation, 'replayed', false);
end;
$$;

create or replace function public.personal_wallet_archive_savings_goal(p_goal_id uuid)
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_user uuid := auth.uid(); v_saved numeric;
begin
  if v_user is null or not public.can_access_personal_wallet() then
    raise exception 'Acesso nao autorizado.';
  end if;
  select saved_amount into v_saved from public.personal_wallet_savings_goals
   where id = p_goal_id and owner_user_id = v_user for update;
  if not found then raise exception 'Meta nao encontrada.'; end if;
  if v_saved > 0 then raise exception 'Retire o valor guardado antes de arquivar a meta.'; end if;
  update public.personal_wallet_savings_goals
     set archived_at = coalesce(archived_at, now()), updated_at = now()
   where id = p_goal_id;
  return true;
end;
$$;

revoke all on function public.personal_wallet_create_savings_goal(text, numeric, uuid) from public, anon;
revoke all on function public.personal_wallet_move_savings_goal(uuid, uuid, text, numeric, uuid) from public, anon;
revoke all on function public.personal_wallet_archive_savings_goal(uuid) from public, anon;
grant execute on function public.personal_wallet_create_savings_goal(text, numeric, uuid) to authenticated;
grant execute on function public.personal_wallet_move_savings_goal(uuid, uuid, text, numeric, uuid) to authenticated;
grant execute on function public.personal_wallet_archive_savings_goal(uuid) to authenticated;
