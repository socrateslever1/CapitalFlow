-- Emissão sem fonte explícita: cria/usa exatamente um Capital padrão por perfil.
-- Esta migration é aditiva e não atribui contratos históricos ao Capital padrão.
alter table public.fontes add column if not exists is_default boolean not null default false;
create unique index if not exists fontes_one_default_per_profile_uidx
  on public.fontes(profile_id) where is_default = true;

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
  v_source_id uuid := p_source_id;
  v_contract_id uuid := nullif(p_contract ->> 'id', '')::uuid;
  v_amount numeric(14,2) := round(coalesce(p_source_amount, 0), 2);
  v_contract public.contratos%rowtype;
  v_existing public.contratos%rowtype;
  v_replay jsonb;
  v_fingerprint text;
  v_stored_fingerprint text;
  v_response jsonb;
begin
  if v_user is null or p_profile_id is null or p_request_id is null or v_contract_id is null then
    raise exception 'Parâmetros obrigatórios ausentes.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.perfis p
    where p.id = p_profile_id
      and (p.user_id = v_user or p.id = v_user or p.supervisor_id = v_user or p.owner_profile_id = v_user)
  ) then
    raise exception 'Perfil não autorizado para este titular.' using errcode = '42501';
  end if;
  if v_amount <= 0 or p_source_amount is distinct from v_amount then
    raise exception 'O valor da fonte deve ser maior que zero e ter até duas casas decimais.' using errcode = '22023';
  end if;
  if (p_contract ->> 'principal')::numeric is distinct from v_amount then
    raise exception 'O principal do contrato diverge do valor contabilizado.' using errcode = '22023';
  end if;
  if p_card_funded and p_source_id is null then
    raise exception 'Contrato financiado por cartão exige uma origem explícita.' using errcode = '22023';
  end if;

  v_fingerprint := md5(
    (p_contract - 'created_at' - 'portal_token' - 'portal_shortcode')::text || '|' ||
    coalesce(p_installments::text, '') || '|' || p_profile_id::text || '|' ||
    coalesce(p_source_id::text, 'DEFAULT') || '|' || v_amount::text || '|' ||
    lower(coalesce(p_contract ->> 'funding_payment_method', '')) || '|' ||
    p_card_funded::text || '|' || p_debit_source::text
  );
  perform pg_advisory_xact_lock(hashtextextended('contract-create:' || p_request_id::text, 0));

  select fingerprint, response into v_stored_fingerprint, v_replay
  from public.contract_creation_requests
  where owner_id = p_profile_id and request_id = p_request_id
  for update;
  if found then
    if v_stored_fingerprint is distinct from v_fingerprint then
      raise exception 'Chave de requisição reutilizada com dados diferentes.' using errcode = '23505';
    end if;
    return v_replay || jsonb_build_object('replayed', true);
  end if;

  select * into v_existing from public.contratos where id = v_contract_id for update;
  if found then
    raise exception 'Contrato já existe sem recibo de emissão; revise antes de tentar novamente.' using errcode = '23505';
  end if;

  if v_source_id is null then
    insert into public.fontes(profile_id, name, type, balance, is_default)
    values (p_profile_id, 'Capital padrão', 'INDEPENDENT', 0, true)
    on conflict (profile_id) where is_default = true
    do update set profile_id = excluded.profile_id
    returning id into v_source_id;
  end if;
  select * into v_contract from public.contratos where false;
  select * into v_contract from jsonb_populate_record(null::public.contratos, jsonb_build_object(
    'id', v_contract_id,
    'owner_id', p_profile_id,
    'profile_id', p_profile_id,
    'source_id', v_source_id,
    'operador_responsavel_id', nullif(p_contract ->> 'operador_responsavel_id', '')::uuid,
    'client_id', nullif(p_contract ->> 'client_id', '')::uuid,
    'debtor_name', p_contract ->> 'debtor_name',
    'debtor_phone', p_contract ->> 'debtor_phone',
    'debtor_document', p_contract ->> 'debtor_document',
    'debtor_address', p_contract ->> 'debtor_address',
    'principal', v_amount,
    'original_principal', v_amount,
    'interest_rate', (p_contract ->> 'interest_rate')::numeric,
    'fine_percent', (p_contract ->> 'fine_percent')::numeric,
    'daily_interest_percent', (p_contract ->> 'daily_interest_percent')::numeric,
    'start_date', (p_contract ->> 'start_date')::date,
    'total_to_receive', (p_contract ->> 'total_to_receive')::numeric,
    'status', coalesce(p_contract ->> 'status', 'ATIVO'),
    'preferred_payment_method', p_contract ->> 'preferred_payment_method',
    'pix_key', p_contract ->> 'pix_key',
    'billing_cycle', p_contract ->> 'billing_cycle',
    'amortization_type', p_contract ->> 'amortization_type',
    'notes', p_contract ->> 'notes',
    'guarantee_description', p_contract ->> 'guarantee_description',
    'is_archived', coalesce((p_contract ->> 'is_archived')::boolean, false),
    'skip_weekends', coalesce((p_contract ->> 'skip_weekends')::boolean, false),
    'interest_free_installment', coalesce((p_contract ->> 'interest_free_installment')::boolean, false),
    'funding_total_payable', (p_contract ->> 'funding_total_payable')::numeric,
    'funding_cost', (p_contract ->> 'funding_cost')::numeric,
    'funding_provider', p_contract ->> 'funding_provider',
    'funding_fee_percent', (p_contract ->> 'funding_fee_percent')::numeric,
    'funding_calculation_mode', p_contract ->> 'funding_calculation_mode',
    'funding_installments_count', (p_contract ->> 'funding_installments_count')::integer,
    'funding_monthly_rate', (p_contract ->> 'funding_monthly_rate')::numeric,
    'funding_installment_value', (p_contract ->> 'funding_installment_value')::numeric,
    'customer_margin_percent', (p_contract ->> 'customer_margin_percent')::numeric,
    'customer_installment_value', (p_contract ->> 'customer_installment_value')::numeric,
    'customer_total_payable', (p_contract ->> 'customer_total_payable')::numeric,
    'funding_payment_method', p_contract ->> 'funding_payment_method',
    'policies_snapshot', p_contract -> 'policies_snapshot',
    'cliente_foto_url', p_contract ->> 'cliente_foto_url',
    'portal_token', nullif(p_contract ->> 'portal_token', '')::uuid,
    'portal_shortcode', p_contract ->> 'portal_shortcode'
  ));
  if v_contract.owner_id is distinct from p_profile_id or v_contract.source_id is distinct from v_source_id then
    raise exception 'Titularidade do contrato inválida.' using errcode = '42501';
  end if;
  insert into public.contratos select v_contract.*;

  if jsonb_array_length(coalesce(p_installments, '[]'::jsonb)) = 0 then
    raise exception 'O contrato precisa possuir ao menos uma parcela.' using errcode = '22023';
  end if;
  insert into public.parcelas (
    id, loan_id, profile_id, numero_parcela, data_vencimento, due_date,
    valor_parcela, amount, scheduled_principal, scheduled_interest,
    principal_remaining, interest_remaining, late_fee_accrued, status, paid_total
  )
  select x.id, v_contract_id, p_profile_id, x.numero_parcela, x.due_date, x.due_date,
    x.amount, x.amount, x.scheduled_principal, x.scheduled_interest,
    x.principal_remaining, x.interest_remaining, x.late_fee_accrued, 'PENDENTE', 0
  from jsonb_to_recordset(p_installments) as x(
    id uuid, numero_parcela integer, due_date date, amount numeric,
    scheduled_principal numeric, scheduled_interest numeric,
    principal_remaining numeric, interest_remaining numeric, late_fee_accrued numeric
  );

  if p_debit_source then
    if p_card_funded then
      perform public.finalize_card_funded_loan_v1(v_contract_id);
    else
      update public.fontes set balance = round(coalesce(balance, 0) - v_amount, 2)
      where id = v_source_id and profile_id = p_profile_id and archived_at is null;
      if not found then raise exception 'Fonte de capital indisponível.'; end if;
      insert into public.transacoes
        (id, loan_id, profile_id, source_id, date, type, amount, principal_delta, interest_delta, late_fee_delta, category, notes, idempotency_key)
      values
        (gen_random_uuid(), v_contract_id, p_profile_id, v_source_id, now(), 'LOAN_INITIAL', v_amount, 0, 0, 0, 'INVESTIMENTO', 'Empréstimo inicial', p_request_id);
    end if;
  end if;

  v_response := jsonb_build_object('loan_id', v_contract_id, 'source_id', v_source_id, 'replayed', false);
  insert into public.contract_creation_requests(owner_id, request_id, fingerprint, contract_id, response)
  values (p_profile_id, p_request_id, v_fingerprint, v_contract_id, v_response);
  return v_response;
end;
$$;

revoke all on function public.create_contract_atomic_v1(jsonb, jsonb, uuid, uuid, numeric, uuid, boolean, boolean) from public, anon;
grant execute on function public.create_contract_atomic_v1(jsonb, jsonb, uuid, uuid, numeric, uuid, boolean, boolean) to authenticated;
notify pgrst, 'reload schema';
