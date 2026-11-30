-- Emissão de contrato por origem financeira direta: Capital padrão, fonte independente, conta ou cartão.
-- Conta e cartão são recursos próprios (personal_wallet_accounts / personal_wallet_cards): nenhuma fonte
-- intermediária ou espelho é criada ou debitada. A v1 permanece inalterada para os fluxos legados.

alter table public.contratos
  add column if not exists funding_origin_kind text,
  add column if not exists funding_origin_id uuid;

alter table public.contratos drop constraint if exists contratos_funding_origin_check;
alter table public.contratos add constraint contratos_funding_origin_check check (
  (funding_origin_kind is null and funding_origin_id is null)
  or (funding_origin_kind in ('SOURCE', 'ACCOUNT', 'CARD') and funding_origin_id is not null)
);

create or replace function public.create_contract_atomic_v2(
  p_contract jsonb,
  p_installments jsonb,
  p_profile_id uuid,
  p_request_id uuid,
  p_origin_kind text default 'DEFAULT',
  p_origin_id uuid default null,
  p_card_total numeric default null,
  p_card_installments integer default 1
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $function$
declare
  v_user uuid := auth.uid();
  v_kind text := upper(coalesce(p_origin_kind, 'DEFAULT'));
  v_contract_id uuid := nullif(p_contract ->> 'id', '')::uuid;
  v_raw_amount numeric := (p_contract ->> 'principal')::numeric;
  v_amount numeric(14,2);
  v_total numeric(14,2);
  v_cost numeric(14,2) := 0;
  v_count integer := coalesce(p_card_installments, 1);
  v_owner uuid;
  v_source_id uuid;
  v_source public.fontes%rowtype;
  v_account public.personal_wallet_accounts%rowtype;
  v_card public.personal_wallet_cards%rowtype;
  v_contract public.contratos%rowtype;
  v_fingerprint text;
  v_stored_fingerprint text;
  v_replay jsonb;
  v_response jsonb;
  v_tx uuid := gen_random_uuid();
  v_operation uuid;
  v_expense uuid;
  v_wallet_request uuid;
  v_before numeric;
  v_after numeric;
  v_today date := (now() at time zone 'America/Manaus')::date;
  v_date date;
  v_snapshot jsonb;
  v_method text;
  v_origin_kind text;
  v_origin_id uuid;
  v_effect text;
  v_actor uuid;
  v_name text;
begin
  if v_user is null or p_profile_id is null or p_request_id is null or v_contract_id is null then
    raise exception 'Parâmetros obrigatórios ausentes.' using errcode = '22023';
  end if;
  if v_kind not in ('DEFAULT', 'SOURCE', 'ACCOUNT', 'CARD') then
    raise exception 'Origem financeira inválida.' using errcode = '22023';
  end if;
  if (v_kind = 'DEFAULT') <> (p_origin_id is null) then
    raise exception 'Informe a origem somente quando ela não for o Capital padrão.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.perfis p
    where p.id = p_profile_id
      and (p.user_id = v_user or p.id = v_user or p.supervisor_id = v_user or p.owner_profile_id = v_user)
  ) then
    raise exception 'Perfil não autorizado para este titular.' using errcode = '42501';
  end if;

  if v_raw_amount is null or v_raw_amount::text in ('NaN', 'Infinity', '-Infinity')
     or v_raw_amount <= 0 or v_raw_amount > 999999999999.99 or v_raw_amount <> round(v_raw_amount, 2) then
    raise exception 'O principal deve ser positivo, com até duas casas decimais.' using errcode = '22023';
  end if;
  v_amount := v_raw_amount;

  if v_kind = 'CARD' then
    v_total := coalesce(round(p_card_total, 2), v_amount);
    if p_card_total is not null and (p_card_total::text in ('NaN', 'Infinity', '-Infinity') or p_card_total <> round(p_card_total, 2)) then
      raise exception 'Total cobrado no cartão inválido.' using errcode = '22023';
    end if;
    if v_total < v_amount or v_total > 999999999999.99 then
      raise exception 'O total do cartão não pode ser menor que o principal.' using errcode = '22023';
    end if;
    if v_count < 1 or v_count > 120 then
      raise exception 'Informe entre 1 e 120 parcelas no cartão.' using errcode = '22023';
    end if;
    v_cost := round(v_total - v_amount, 2);
  else
    if p_card_total is not null or v_count <> 1 then
      raise exception 'Total e parcelas do cartão só se aplicam à origem cartão.' using errcode = '22023';
    end if;
    v_total := v_amount;
  end if;

  select p.user_id into v_owner from public.perfis p where p.id = p_profile_id;
  if v_kind in ('ACCOUNT', 'CARD') and (
       v_owner is distinct from v_user
       or not public.can_access_personal_wallet()
       or not public.is_wallet_integration_enabled(v_user)
       or (v_kind = 'CARD' and not public.is_platform_super_admin())
     ) then
    raise exception 'Origem da Carteira não autorizada.' using errcode = '42501';
  end if;
  v_actor := private.financial_actor_profile_id();

  v_date := least(coalesce(nullif(p_contract ->> 'start_date', '')::date, v_today), v_today);
  if v_date < date '2000-01-01' then
    raise exception 'Data do contrato inválida.' using errcode = '22023';
  end if;

  v_fingerprint := md5(
    (p_contract - 'created_at' - 'portal_token' - 'portal_shortcode')::text || '|' ||
    coalesce(p_installments::text, '') || '|' || p_profile_id::text || '|' ||
    v_kind || '|' || coalesce(p_origin_id::text, 'DEFAULT') || '|' ||
    v_amount::text || '|' || v_total::text || '|' || v_count::text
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

  -- Mesma ordem de locks do aporte direto (usuário -> conta -> cartão).
  if v_kind in ('ACCOUNT', 'CARD') then
    perform pg_advisory_xact_lock(hashtextextended(v_user::text, 39247));
    perform pg_advisory_xact_lock(hashtextextended(v_user::text, 19283));
    perform pg_advisory_xact_lock(hashtextextended(v_user::text, 18273));
  end if;

  if exists (select 1 from public.contratos where id = v_contract_id) then
    raise exception 'Contrato já existe sem recibo de emissão; revise antes de tentar novamente.' using errcode = '23505';
  end if;
  if jsonb_array_length(coalesce(p_installments, '[]'::jsonb)) = 0 then
    raise exception 'O contrato precisa possuir ao menos uma parcela.' using errcode = '22023';
  end if;
  if nullif(p_contract ->> 'client_id', '') is not null and not exists (
    select 1 from public.clientes cl where cl.id = (p_contract ->> 'client_id')::uuid and cl.owner_id = p_profile_id
  ) then
    raise exception 'Cliente não pertence a este perfil.' using errcode = '42501';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_installments) as x(amount numeric, scheduled_principal numeric, scheduled_interest numeric,
      principal_remaining numeric, interest_remaining numeric, late_fee_accrued numeric)
    where coalesce(x.amount, -1) < 0 or coalesce(x.principal_remaining, -1) < 0 or coalesce(x.interest_remaining, -1) < 0
       or coalesce(x.late_fee_accrued, -1) < 0 or coalesce(x.scheduled_principal, -1) < 0 or coalesce(x.scheduled_interest, -1) < 0
  ) then
    raise exception 'Parcela com valor inválido ou negativo.' using errcode = '22023';
  end if;

  -- Resolução e bloqueio da origem. Saldos e disponibilidades podem ficar negativos.
  if v_kind = 'DEFAULT' then
    insert into public.fontes(profile_id, name, type, balance, is_default)
    values (p_profile_id, 'Capital padrão', 'INDEPENDENT', 0, true)
    on conflict (profile_id) where is_default = true
    do update set profile_id = excluded.profile_id
    returning id into v_source_id;
    select * into v_source from public.fontes where id = v_source_id for update;
  elsif v_kind = 'SOURCE' then
    select * into v_source from public.fontes
    where id = p_origin_id and profile_id = p_profile_id and archived_at is null
    for update;
    if not found then
      raise exception 'Fonte indisponível ou não autorizada.' using errcode = '42501';
    end if;
    if v_source.type = 'CARD'
       or exists (select 1 from public.capital_source_wallet_references r where r.source_id = v_source.id)
       or exists (select 1 from public.personal_wallet_accounts a where a.capital_source_id = v_source.id and a.archived_at is null) then
      raise exception 'Fonte vinculada à Carteira: escolha diretamente a conta ou o cartão.' using errcode = '22023';
    end if;
    v_source_id := v_source.id;
  elsif v_kind = 'ACCOUNT' then
    select * into v_account from public.personal_wallet_accounts
    where id = p_origin_id and owner_user_id = v_user and archived_at is null
    for update;
    if not found then
      raise exception 'Conta indisponível.' using errcode = '42501';
    end if;
    if v_account.capital_source_id is not null then
      raise exception 'Conta com espelho de capital legado: escolha a fonte vinculada.' using errcode = '22023';
    end if;
  else
    select * into v_card from public.personal_wallet_cards
    where id = p_origin_id and owner_user_id = v_user and status = 'ACTIVE'
    for update;
    if not found then
      raise exception 'Cartão ativo indisponível.' using errcode = '42501';
    end if;
  end if;

  v_method := case v_kind
    when 'ACCOUNT' then 'BANK_ACCOUNT_DEBIT'
    when 'CARD' then 'CREDIT_CARD'
    else nullif(p_contract ->> 'funding_payment_method', '') end;
  v_snapshot := coalesce(p_contract -> 'policies_snapshot', '{}'::jsonb);
  if v_kind = 'CARD' then
    v_snapshot := v_snapshot || jsonb_build_object('cardPurchaseInstallmentsCount', v_count);
  end if;
  v_origin_kind := case when v_kind = 'DEFAULT' then 'SOURCE' else v_kind end;
  v_origin_id := case when v_kind = 'DEFAULT' then v_source_id else p_origin_id end;

  select * into v_contract from jsonb_populate_record(null::public.contratos, jsonb_build_object(
    'id', v_contract_id,
    'owner_id', p_profile_id,
    'profile_id', p_profile_id,
    'source_id', case when v_kind in ('DEFAULT', 'SOURCE') then v_source_id else null end,
    'funding_origin_kind', v_origin_kind,
    'funding_origin_id', v_origin_id,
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
    'funding_total_payable', case when v_kind = 'CARD' then v_total else (p_contract ->> 'funding_total_payable')::numeric end,
    'funding_cost', case when v_kind = 'CARD' then v_cost else (p_contract ->> 'funding_cost')::numeric end,
    'funding_provider', p_contract ->> 'funding_provider',
    'funding_fee_percent', (p_contract ->> 'funding_fee_percent')::numeric,
    'funding_calculation_mode', p_contract ->> 'funding_calculation_mode',
    'funding_installments_count', (p_contract ->> 'funding_installments_count')::integer,
    'funding_monthly_rate', (p_contract ->> 'funding_monthly_rate')::numeric,
    'funding_installment_value', (p_contract ->> 'funding_installment_value')::numeric,
    'customer_margin_percent', (p_contract ->> 'customer_margin_percent')::numeric,
    'customer_installment_value', (p_contract ->> 'customer_installment_value')::numeric,
    'customer_total_payable', (p_contract ->> 'customer_total_payable')::numeric,
    'funding_payment_method', v_method,
    'policies_snapshot', v_snapshot,
    'cliente_foto_url', p_contract ->> 'cliente_foto_url',
    'portal_token', nullif(p_contract ->> 'portal_token', '')::uuid,
    'portal_shortcode', p_contract ->> 'portal_shortcode',
    'portal_view_count', 0,
    'portal_view_limit', 5,
    'capital_only_recovery', false
  ));
  insert into public.contratos select v_contract.*;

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

  v_name := coalesce(nullif(btrim(p_contract ->> 'debtor_name'), ''), 'Cliente');
  if v_kind in ('DEFAULT', 'SOURCE') then
    v_before := coalesce(v_source.balance, 0);
    update public.fontes set balance = round(coalesce(balance, 0) - v_amount, 2) where id = v_source_id;
    v_after := round(v_before - v_amount, 2);
    v_effect := 'DEBITED';
  elsif v_kind = 'ACCOUNT' then
    v_wallet_request := md5('contract-create-account:' || p_request_id::text)::uuid;
    v_before := v_account.balance;
    update public.personal_wallet_accounts
    set balance = round(balance - v_amount, 2), updated_at = now()
    where id = p_origin_id and owner_user_id = v_user;
    v_after := round(v_before - v_amount, 2);
    insert into public.personal_wallet_account_operations(
      owner_user_id, request_id, operation_type, from_account_id, amount, description, category,
      operation_date, contract_id
    ) values (
      v_user, v_wallet_request, 'LOAN_DISBURSEMENT', p_origin_id, v_amount,
      left('Empréstimo · ' || v_name, 240), 'Empréstimo concedido', v_date, v_contract_id
    ) returning id into v_operation;
    v_effect := 'NONE';
  else
    v_before := round(v_card.credit_limit - v_card.used_limit, 2);
    v_expense := public.personal_wallet_create_expense(
      'Empréstimo ' || coalesce(nullif(split_part(v_name, ' ', 1), ''), 'Cliente'),
      v_total, 'Empréstimos', v_date, null, null, p_origin_id, 'PENDING', v_count, null,
      'Custo de captação do contrato ' || v_contract_id::text, v_contract_id
    );
    if not exists (
      select 1 from public.personal_wallet_expenses e
      where e.id = v_expense and e.owner_user_id = v_user and e.card_id = p_origin_id and e.amount = v_total
    ) then
      raise exception 'Compra no cartão não confirmada.';
    end if;
    insert into public.loan_card_wallet_charges(loan_id, owner_user_id, card_id, expense_id, source_balance_effect)
    values (v_contract_id, v_user, p_origin_id, v_expense, 'NONE');
    select round(credit_limit - used_limit, 2) into v_after from public.personal_wallet_cards where id = p_origin_id;
    v_effect := 'NONE';
  end if;

  insert into public.transacoes(
    id, loan_id, profile_id, source_id, date, type, amount,
    principal_delta, interest_delta, late_fee_delta, category, notes,
    idempotency_key, operator_id, meta
  ) values (
    v_tx, v_contract_id, p_profile_id, case when v_kind in ('DEFAULT', 'SOURCE') then v_source_id else null end,
    now(), 'LOAN_INITIAL', v_amount, 0, 0, 0, 'INVESTIMENTO',
    case v_kind when 'CARD' then 'Empréstimo inicial financiado no cartão'
                when 'ACCOUNT' then 'Empréstimo inicial pago pela conta' else 'Empréstimo inicial' end,
    p_request_id::text, v_actor,
    jsonb_build_object(
      'engine', 'CONTRACT_CREATE_V2',
      'origin_kind', v_origin_kind, 'origin_id', v_origin_id,
      'default_capital', v_kind = 'DEFAULT',
      'funding_origin', case when v_kind = 'CARD' then 'CREDIT_CARD' else v_origin_kind end,
      'funding_cost', v_cost, 'wallet_amount', v_total, 'card_installments', v_count,
      'source_balance_effect', v_effect,
      'balance_before', v_before, 'balance_after', v_after,
      'wallet_operation_id', v_operation, 'wallet_expense_id', v_expense
    )
  );

  if v_kind in ('ACCOUNT', 'CARD') then
    insert into private.capital_advance_wallet_routes(
      transaction_id, owner_user_id, origin_kind, origin_id, mirror_source_id, operation_id, expense_id, wallet_amount
    ) values (v_tx, v_user, v_kind, p_origin_id, null, v_operation, v_expense, v_total);
  end if;

  v_response := jsonb_build_object(
    'loan_id', v_contract_id, 'replayed', false,
    'origin_kind', v_origin_kind, 'origin_id', v_origin_id,
    'source_id', case when v_kind in ('DEFAULT', 'SOURCE') then v_source_id else null end,
    'transaction_id', v_tx, 'wallet_operation_id', v_operation, 'wallet_expense_id', v_expense,
    'balance_before', v_before, 'balance_after', v_after
  );
  insert into public.contract_creation_requests(owner_id, request_id, fingerprint, contract_id, response)
  values (p_profile_id, p_request_id, v_fingerprint, v_contract_id, v_response);
  return v_response;
end;
$function$;

revoke all on function public.create_contract_atomic_v2(jsonb, jsonb, uuid, uuid, text, uuid, numeric, integer) from public, anon;
grant execute on function public.create_contract_atomic_v2(jsonb, jsonb, uuid, uuid, text, uuid, numeric, integer) to authenticated;
notify pgrst, 'reload schema';
