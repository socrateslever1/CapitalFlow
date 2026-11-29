-- A contract issuance is one financial operation: contract, installments and
-- the initial cash/card effect must commit together or not at all.
create table if not exists public.contract_creation_requests (
  owner_id uuid not null references public.perfis(id),
  request_id uuid not null,
  fingerprint text not null,
  contract_id uuid not null references public.contratos(id),
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (owner_id, request_id)
);
alter table public.contract_creation_requests enable row level security;
revoke all on public.contract_creation_requests from public, anon, authenticated;

create or replace function public.create_contract_atomic_v1(
  p_contract jsonb,
  p_installments jsonb,
  p_profile_id uuid,
  p_source_id uuid,
  p_source_amount numeric,
  p_request_id uuid,
  p_card_funded boolean default false,
  p_debit_source boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_contract public.contratos%rowtype;
  v_contract_id uuid := nullif(p_contract ->> 'id', '')::uuid;
  v_amount numeric(14,2) := round(coalesce(p_source_amount, 0), 2);
  v_existing public.contratos%rowtype;
  v_fingerprint text;
  v_stored_fingerprint text;
  v_replay jsonb;
  v_response jsonb;
begin
  if v_user is null then
    raise exception 'Acesso nao autorizado.';
  end if;
  if p_profile_id is null or p_request_id is null or v_contract_id is null then
    raise exception 'Parametros obrigatorios ausentes.';
  end if;
  if v_amount <= 0 or p_source_amount is distinct from v_amount
     or (p_contract ->> 'principal')::numeric is distinct from v_amount then
    raise exception 'O valor da fonte deve ser maior que zero.';
  end if;
  if not exists (select 1 from public.perfis p where p.id = p_profile_id
    and (p.user_id = v_user or p.id = v_user)) then
    raise exception 'Perfil nao autorizado para este titular.';
  end if;
  -- Exclude generated timestamps/tokens from the replay signature: a retry
  -- must be accepted even if the client rebuilds those display fields.
  v_fingerprint := md5(
    (p_contract - 'created_at' - 'portal_token' - 'portal_shortcode')::text || '|' || coalesce(p_installments::text, '') || '|' ||
    p_profile_id::text || '|' || p_source_id::text || '|' || v_amount::text || '|' ||
    lower(coalesce(p_contract ->> 'funding_payment_method', '')) || '|' || p_card_funded::text || '|' ||
    p_debit_source::text
  );

  perform pg_advisory_xact_lock(hashtextextended('contract-create:' || p_request_id::text, 0));

  select fingerprint, response into v_stored_fingerprint, v_replay
  from public.contract_creation_requests
  where owner_id = p_profile_id and request_id = p_request_id
  for update;
  if found then
    if v_stored_fingerprint is distinct from v_fingerprint then
      raise exception 'Chave de requisicao reutilizada com dados diferentes.';
    end if;
    return v_replay || jsonb_build_object('replayed', true);
  end if;

  -- A pre-existing contract is not enough to claim a successful replay: the
  -- receipt above is the proof that this operation committed all its writes.
  select * into v_existing from public.contratos where id = v_contract_id for update;
  if found then
    raise exception 'Contrato ja existe sem recibo de emissao; revise antes de tentar novamente.';
  end if;

  if not exists (
    select 1 from public.perfis p
    where p.id = p_profile_id
      and (p.user_id = v_user or p.id = v_user or p.supervisor_id = v_user or p.owner_profile_id = v_user)
  ) then
    raise exception 'Perfil nao encontrado para este titular.';
  end if;
  if lower(coalesce(p_contract ->> 'funding_payment_method', '')) = 'credit_card' and not p_card_funded then
    raise exception 'Contrato financiado por cartao exige finalizacao do fluxo de cartao.';
  end if;
  if p_card_funded and not public.is_platform_super_admin() then
    raise exception 'Somente o administrador principal pode emitir contrato financiado por cartao.';
  end if;

  perform 1 from public.fontes
  where id = p_source_id and profile_id = p_profile_id and archived_at is null
  for update;
  if not found then raise exception 'Fonte de capital indisponivel.'; end if;

  v_contract := jsonb_populate_record(null::public.contratos, p_contract);
  if v_contract.owner_id is distinct from p_profile_id
     or v_contract.source_id is distinct from p_source_id then
    raise exception 'Contrato e fonte nao pertencem ao mesmo perfil.';
  end if;
  insert into public.contratos select v_contract.*;

  if jsonb_array_length(coalesce(p_installments, '[]'::jsonb)) > 0 then
    insert into public.parcelas (
      id, loan_id, profile_id, numero_parcela, data_vencimento, due_date,
      valor_parcela, amount, scheduled_principal, scheduled_interest,
      principal_remaining, interest_remaining, late_fee_accrued, status, paid_total
    )
    select x.id, v_contract_id, p_profile_id, x.numero_parcela, x.due_date, x.due_date,
      x.amount, x.amount, x.scheduled_principal, x.scheduled_interest,
      x.principal_remaining, x.interest_remaining, x.late_fee_accrued,
      'PENDENTE', 0
    from jsonb_to_recordset(p_installments) as x(
      id uuid, numero_parcela integer, due_date date, amount numeric,
      scheduled_principal numeric, scheduled_interest numeric,
      principal_remaining numeric, interest_remaining numeric, late_fee_accrued numeric
    );
  end if;

  if p_debit_source and p_card_funded then
    perform public.finalize_card_funded_loan_v1(v_contract_id);
  elsif p_debit_source then
    update public.fontes
       set balance = round(balance - v_amount, 2)
     where id = p_source_id;

    insert into public.transacoes
      (id, loan_id, profile_id, source_id, date, type, amount,
       principal_delta, interest_delta, late_fee_delta, category, notes,
       idempotency_key)
    values
      (gen_random_uuid(), v_contract_id, p_profile_id, p_source_id, now(),
       'LOAN_INITIAL', v_amount, 0, 0, 0, 'INVESTIMENTO',
       'Emprestimo inicial', p_request_id);
  end if;

  v_response := jsonb_build_object('loan_id', v_contract_id, 'replayed', false);
  insert into public.contract_creation_requests
    (owner_id, request_id, fingerprint, contract_id, response)
  values
    (p_profile_id, p_request_id, v_fingerprint, v_contract_id, v_response);
  return v_response;
end;
$$;

revoke all on function public.create_contract_atomic_v1(jsonb, jsonb, uuid, uuid, numeric, uuid, boolean, boolean)
  from public, anon;
grant execute on function public.create_contract_atomic_v1(jsonb, jsonb, uuid, uuid, numeric, uuid, boolean, boolean)
  to authenticated;

notify pgrst, 'reload schema';
