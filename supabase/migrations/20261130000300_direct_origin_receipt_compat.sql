-- Compatibilidade dos motores de recebimento com contratos de origem direta (conta/cartão).
-- Cada função recebe apenas uma chamada aditiva a private.ensure_contract_source e, onde o chamador envia
-- p_source_id, o uso do source_id do contrato quando ele vier nulo. Contratos legados seguem o caminho anterior.
-- Contratos de origem direta (conta/cartão) nascem sem fonte. A primeira operação que precise
-- de uma fonte para receber (recebimento, redução de capital) materializa o Capital padrão do
-- perfil e o grava em contratos.source_id. Contratos legados e contratos que já têm fonte não mudam.
create or replace function private.ensure_contract_source(p_loan_id uuid) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, private, pg_temp
as $function$
declare
  v_contract public.contratos%rowtype;
  v_source uuid;
begin
  if p_loan_id is null then return null; end if;
  select * into v_contract from public.contratos where id = p_loan_id;
  if not found or v_contract.source_id is not null
     or coalesce(v_contract.funding_origin_kind, '') not in ('ACCOUNT', 'CARD') then
    return v_contract.source_id;
  end if;
  -- Sem autorização sobre o perfil do contrato, não trava a linha nem cria fonte: o chamador recusa a operação.
  if not private.financial_actor_can_access(coalesce(v_contract.profile_id, v_contract.owner_id)) then
    return v_contract.source_id;
  end if;
  select * into v_contract from public.contratos where id = p_loan_id for update;
  if v_contract.source_id is not null then return v_contract.source_id; end if;
  insert into public.fontes(profile_id, name, type, balance, is_default)
  values (coalesce(v_contract.profile_id, v_contract.owner_id), 'Capital padrão', 'INDEPENDENT', 0, true)
  on conflict (profile_id) where is_default = true
  do update set profile_id = excluded.profile_id
  returning id into v_source;
  update public.contratos set source_id = v_source where id = p_loan_id;
  return v_source;
end;
$function$;
revoke all on function private.ensure_contract_source(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.process_financial_operation_v4(p_idempotency_key uuid, p_loan_id uuid, p_installment_id uuid, p_operation_type text, p_amount_received numeric, p_payment_method text DEFAULT 'OTHER'::text, p_payment_date date DEFAULT CURRENT_DATE, p_competence_date date DEFAULT NULL::date, p_forgiveness_mode text DEFAULT 'NONE'::text, p_requested_late_fee_forgiven numeric DEFAULT 0, p_manual_due_date date DEFAULT NULL::date, p_caixa_livre_id uuid DEFAULT NULL::uuid, p_reason text DEFAULT NULL::text, p_expected_preview jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions', 'pg_temp'
AS $function$
declare
  v_preview jsonb;
  v_existing public.financial_operations%rowtype;
  v_operation_id uuid := gen_random_uuid();
  v_profile_id uuid;
  v_operator_id uuid;
  v_source_id uuid;
  v_profit_source_id uuid;
  v_principal_paid numeric;
  v_interest_paid numeric;
  v_late_fee_paid numeric;
  v_profit_total numeric;
  v_principal_forgiven numeric;
  v_interest_forgiven numeric;
  v_late_fee_forgiven numeric;
  v_capitalized numeric;
  v_amount numeric;
  v_method text;
  v_operation text;
  v_before jsonb;
  v_after jsonb;
  v_source_before numeric;
  v_source_after numeric;
  v_profit_before numeric;
  v_profit_after numeric;
  v_contract_status_after text;
  v_result jsonb;
  v_is_service boolean := coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role';
begin
  if p_idempotency_key is null then
    raise exception 'Chave de idempotencia obrigatoria.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));

  perform private.ensure_contract_source(p_loan_id);

  select coalesce(c.profile_id, c.owner_id), c.source_id
  into v_profile_id, v_source_id
  from public.contratos c
  where c.id = p_loan_id
  for update;

  if not found then
    raise exception 'Contrato nao encontrado.';
  end if;

  if not private.financial_actor_can_access(v_profile_id) then
    raise exception 'Usuario sem permissao para operar este perfil.';
  end if;

  select * into v_existing
  from public.financial_operations
  where profile_id = v_profile_id
    and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.loan_id <> p_loan_id
       or v_existing.installment_id <> p_installment_id
       or v_existing.amount_received <> round(coalesce(p_amount_received, 0)::numeric, 2)
       or v_existing.operation_type <> (case
            when upper(trim(coalesce(p_operation_type, 'KEEP_PENDING'))) in ('FULL', 'CUSTOM', 'PAYMENT') then 'KEEP_PENDING'
            else upper(trim(coalesce(p_operation_type, 'KEEP_PENDING')))
          end)
       or v_existing.payment_method <> private.normalize_payment_method_v4(p_payment_method)
       or v_existing.payment_date <> p_payment_date then
      raise exception 'Chave de idempotencia ja utilizada por outra operacao.';
    end if;
    return v_existing.result || jsonb_build_object('idempotent_replay', true);
  end if;

  perform 1
  from public.parcelas
  where id = p_installment_id
    and loan_id = p_loan_id
  for update;

  if not found then
    raise exception 'Parcela nao encontrada.';
  end if;

  v_preview := public.preview_financial_operation_v4(
    p_loan_id,
    p_installment_id,
    p_operation_type,
    p_amount_received,
    p_payment_method,
    p_payment_date,
    p_competence_date,
    p_forgiveness_mode,
    p_requested_late_fee_forgiven,
    p_manual_due_date
  );

  if p_expected_preview is null then
    raise exception 'Previa autoritativa confirmada e obrigatoria.';
  end if;

  if v_preview is distinct from p_expected_preview then
    raise exception 'A posicao financeira mudou depois da previa. Gere uma nova previa antes de confirmar.';
  end if;

  v_operator_id := case when v_is_service then null else private.financial_actor_profile_id() end;
  v_operation := v_preview ->> 'operation_type';
  v_method := v_preview ->> 'payment_method';
  v_amount := (v_preview ->> 'amount_received')::numeric;
  v_principal_paid := (v_preview ->> 'principal_paid')::numeric;
  v_interest_paid := (v_preview ->> 'interest_paid')::numeric;
  v_late_fee_paid := (v_preview ->> 'late_fee_paid')::numeric;
  v_principal_forgiven := (v_preview ->> 'principal_forgiven')::numeric;
  v_interest_forgiven := (v_preview ->> 'interest_forgiven')::numeric;
  v_late_fee_forgiven := (v_preview ->> 'late_fee_forgiven')::numeric;
  v_capitalized := (v_preview ->> 'amount_capitalized')::numeric;
  v_before := v_preview -> 'before';
  v_after := v_preview -> 'after';

  if v_source_id is null then
    raise exception 'Contrato sem fonte de capital vinculada.';
  end if;

  select balance into v_source_before
  from public.fontes
  where id = v_source_id
    and profile_id = v_profile_id
  for update;

  if not found then
    raise exception 'Fonte de capital nao pertence ao perfil do contrato.';
  end if;

  v_profit_total := round(v_interest_paid + v_late_fee_paid, 2);

  if v_profit_total > 0 then
    if p_caixa_livre_id is not null then
      select id, balance into v_profit_source_id, v_profit_before
      from public.fontes
      where id = p_caixa_livre_id
        and profile_id = v_profile_id
      for update;

      if not found then
        raise exception 'Caixa Livre informado nao pertence ao perfil.';
      end if;
    else
      select id, balance into v_profit_source_id, v_profit_before
      from public.fontes
      where profile_id = v_profile_id
        and archived_at is null
        and (
          upper(coalesce(type, '')) in ('CAIXA_LIVRE', 'PROFIT', 'LUCRO')
          or lower(coalesce(name, '')) like '%caixa livre%'
          or lower(coalesce(name, '')) like '%lucro%'
        )
      order by created_at asc nulls last, id
      limit 1
      for update;
    end if;
  end if;

  update public.parcelas
  set
    principal_remaining = (v_after ->> 'principal')::numeric,
    interest_remaining = (v_after ->> 'interest')::numeric,
    scheduled_interest = case when coalesce((v_after->>'automatic_cycle_renewal')::boolean,false) then (v_after->>'scheduled_interest')::numeric else scheduled_interest end,
    renewal_count = case when coalesce((v_after->>'automatic_cycle_renewal')::boolean,false) then (v_after->>'renewal_count')::integer else renewal_count end,
    late_fee_accrued = (v_after ->> 'late_fee')::numeric,
    paid_principal = round(coalesce(paid_principal, 0) + v_principal_paid, 2),
    paid_interest = round(coalesce(paid_interest, 0) + v_interest_paid, 2),
    paid_late_fee = round(coalesce(paid_late_fee, 0) + v_late_fee_paid, 2),
    paid_total = round(coalesce(paid_total, 0) + v_amount, 2),
    paid_date = case when (v_after ->> 'total')::numeric <= 0.05 then p_payment_date when coalesce((v_after->>'automatic_cycle_renewal')::boolean,false) then null else paid_date end,
    last_payment_date = p_payment_date,
    status = v_after ->> 'installment_status',
    due_date = (v_after ->> 'due_date')::date,
    data_vencimento = (v_after ->> 'due_date')::date,
    logs = coalesce(logs, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'at', now(),
      'type', v_operation,
      'operation_id', v_operation_id,
      'idempotency_key', p_idempotency_key,
      'amount_received', v_amount,
      'payment_method', v_method,
      'operator_id', v_operator_id
    ))
  where id = p_installment_id
    and loan_id = p_loan_id;

  if v_principal_paid > 0 then
    update public.fontes
    set balance = round(coalesce(balance, 0) + v_principal_paid, 2)
    where id = v_source_id;
  end if;

  select balance into v_source_after from public.fontes where id = v_source_id;

  if v_profit_total > 0 then
    if v_profit_source_id is not null then
      update public.fontes
      set balance = round(coalesce(balance, 0) + v_profit_total, 2)
      where id = v_profit_source_id;
      select balance into v_profit_after from public.fontes where id = v_profit_source_id;
    else
      select interest_balance into v_profit_before
      from public.perfis
      where id = v_profile_id
      for update;

      update public.perfis
      set interest_balance = round(coalesce(interest_balance, 0) + v_profit_total, 2)
      where id = v_profile_id;

      select interest_balance into v_profit_after from public.perfis where id = v_profile_id;
    end if;
  end if;

  if v_principal_paid > 0 then
    insert into public.transacoes (
      id, profile_id, loan_id, installment_id, source_id, date, type, amount,
      principal_delta, interest_delta, late_fee_delta, notes, category,
      idempotency_key, operator_id, payment_type, meta
    ) values (
      gen_random_uuid(), v_profile_id, p_loan_id, p_installment_id, v_source_id,
      coalesce(p_competence_date, p_payment_date), 'PAYMENT_RECEIVED', v_principal_paid,
      v_principal_paid, 0, 0, 'Principal recuperado pelo Payment Engine V4', 'PAGAMENTO',
      p_idempotency_key::text, v_operator_id, v_method,
      jsonb_build_object('operation_id', v_operation_id, 'operation_type', v_operation)
    );
  end if;

  if v_profit_total > 0 then
    insert into public.transacoes (
      id, profile_id, loan_id, installment_id, source_id, date, type, amount,
      principal_delta, interest_delta, late_fee_delta, notes, category,
      idempotency_key, operator_id, payment_type, meta
    ) values (
      gen_random_uuid(), v_profile_id, p_loan_id, p_installment_id, v_profit_source_id,
      coalesce(p_competence_date, p_payment_date), 'PAYMENT_RECEIVED', v_profit_total,
      0, v_interest_paid, v_late_fee_paid, 'Lucro realizado pelo Payment Engine V4', 'LUCRO',
      p_idempotency_key::text || '_lucro', v_operator_id, v_method,
      jsonb_build_object('operation_id', v_operation_id, 'operation_type', v_operation)
    );
  end if;

  if v_principal_forgiven + v_interest_forgiven + v_late_fee_forgiven > 0 then
    insert into public.transacoes (
      id, profile_id, loan_id, installment_id, date, type, amount,
      principal_delta, interest_delta, late_fee_delta, notes, category,
      idempotency_key, operator_id, payment_type, meta
    ) values (
      gen_random_uuid(), v_profile_id, p_loan_id, p_installment_id, coalesce(p_competence_date, p_payment_date),
      'FORGIVENESS', 0, 0, 0, 0, 'Perdao financeiro auditado pelo Payment Engine V4', 'AUDIT',
      p_idempotency_key::text || '_forgiveness', v_operator_id, v_method,
      jsonb_build_object(
        'operation_id', v_operation_id,
        'principal_forgiven', v_principal_forgiven,
        'interest_forgiven', v_interest_forgiven,
        'late_fee_forgiven', v_late_fee_forgiven,
        'reason', p_reason
      )
    );
  end if;

  if v_capitalized > 0 then
    insert into public.transacoes (
      id, profile_id, loan_id, installment_id, date, type, amount,
      principal_delta, interest_delta, late_fee_delta, notes, category,
      idempotency_key, operator_id, payment_type, meta
    ) values (
      gen_random_uuid(), v_profile_id, p_loan_id, p_installment_id, coalesce(p_competence_date, p_payment_date),
      'CAPITALIZATION', 0, 0, 0, 0, 'Capitalizacao explicita pelo Payment Engine V4', 'AUDIT',
      p_idempotency_key::text || '_capitalization', v_operator_id, v_method,
      jsonb_build_object(
        'operation_id', v_operation_id,
        'principal_before', v_before -> 'principal',
        'interest_before', v_before -> 'interest',
        'late_fee_before', v_before -> 'late_fee',
        'capitalized_amount', v_capitalized,
        'principal_after', v_after -> 'principal',
        'reason', p_reason
      )
    );
  end if;

  if (v_before ->> 'due_date') is distinct from (v_after ->> 'due_date') then
    insert into public.transacoes (
      id, profile_id, loan_id, installment_id, date, type, amount,
      principal_delta, interest_delta, late_fee_delta, notes, category,
      idempotency_key, operator_id, payment_type, meta
    ) values (
      gen_random_uuid(), v_profile_id, p_loan_id, p_installment_id, coalesce(p_competence_date, p_payment_date),
      'PARTIAL_RENEWAL', 0, 0, 0, 0, 'Vencimento alterado pelo Payment Engine V4', 'AUDIT',
      p_idempotency_key::text || '_renewal', v_operator_id, v_method,
      jsonb_build_object(
        'operation_id', v_operation_id,
        'old_due_date', v_before -> 'due_date',
        'new_due_date', v_after -> 'due_date',
        'reason', p_reason
      )
    );
  end if;

  insert into public.payment_transactions (
    id, installment_id, contract_id, amount, payment_method, paid_at,
    operator_profile_id, status, idempotency_key
  ) values (
    gen_random_uuid(), p_installment_id, p_loan_id, v_amount, v_method,
    p_payment_date::timestamptz, v_operator_id, 'PAID', p_idempotency_key
  );

  if not exists (
    select 1
    from public.parcelas
    where loan_id = p_loan_id
      and upper(coalesce(status, '')) not in ('RENEGOCIADO', 'CANCELADO')
      and coalesce(principal_remaining, 0) + coalesce(interest_remaining, 0) + coalesce(late_fee_accrued, 0) > 0.05
  ) then
    update public.contratos
    set status = 'PAID',
        next_due_date = null
    where id = p_loan_id;
    v_contract_status_after := 'PAID';
  else
    update public.contratos
    set
      status = case when upper(coalesce(status, '')) = 'PAID' then 'ATIVO' else status end,
      next_due_date = (
        select min(coalesce(p.data_vencimento, p.due_date))
        from public.parcelas p
        where p.loan_id = p_loan_id
          and upper(coalesce(p.status, '')) not in ('PAID', 'PAGO', 'QUITADO', 'QUITADA', 'FINALIZADO', 'RENEGOCIADO', 'CANCELADO')
          and coalesce(p.principal_remaining, 0) + coalesce(p.interest_remaining, 0) + coalesce(p.late_fee_accrued, 0) > 0.05
      )
    where id = p_loan_id
    returning status into v_contract_status_after;
  end if;

  v_result := v_preview || jsonb_build_object(
    'operation_id', v_operation_id,
    'idempotency_key', p_idempotency_key,
    'operator_id', v_operator_id,
    'contract_status_after', v_contract_status_after,
    'source_balance_before', v_source_before,
    'source_balance_after', v_source_after,
    'profit_source_id', v_profit_source_id,
    'profit_balance_before', v_profit_before,
    'profit_balance_after', v_profit_after,
    'idempotent_replay', false
  );

  insert into public.financial_operations (
    operation_id, idempotency_key, profile_id, operator_id, loan_id, installment_id,
    operation_type, payment_method, payment_date, competence_date, amount_received,
    principal_paid, interest_paid, late_fee_paid, principal_forgiven,
    interest_forgiven, late_fee_forgiven, amount_capitalized, source_id,
    profit_source_id, before_state, after_state, result, reason
  ) values (
    v_operation_id, p_idempotency_key, v_profile_id, v_operator_id, p_loan_id, p_installment_id,
    v_operation, v_method, p_payment_date, coalesce(p_competence_date, p_payment_date), v_amount,
    v_principal_paid, v_interest_paid, v_late_fee_paid, v_principal_forgiven,
    v_interest_forgiven, v_late_fee_forgiven, v_capitalized, v_source_id,
    v_profit_source_id, v_before, v_after, v_result, nullif(trim(p_reason), '')
  );

  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.process_recurring_receipt_v4(p_idempotency_key uuid, p_loan_id uuid, p_installment_id uuid, p_business_action text, p_amount_received numeric, p_payment_method text DEFAULT 'OTHER'::text, p_payment_date date DEFAULT CURRENT_DATE, p_competence_date date DEFAULT NULL::date, p_forgiveness_mode text DEFAULT 'NONE'::text, p_requested_late_fee_forgiven numeric DEFAULT 0, p_manual_due_date date DEFAULT NULL::date, p_caixa_livre_id uuid DEFAULT NULL::uuid, p_reason text DEFAULT NULL::text, p_expected_preview jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions', 'pg_temp'
AS $function$
declare
  v_action text := upper(trim(coalesce(p_business_action, 'AUTOMATIC')));
  v_base_operation text := case when v_action = 'CAPITALIZE_REMAINDER' then 'CAPITALIZE' else 'KEEP_PENDING' end;
  v_expected jsonb;
  v_base_preview jsonb;
  v_result jsonb;
  v_after jsonb;
  v_due_date date;
  v_operation_id uuid;
  v_profile_id uuid;
  v_operator_id uuid;
  v_source_id uuid;
  v_existing public.financial_operations%rowtype;
  v_alloc record;
  v_alloc_count integer := 0;
  v_alloc_index integer := 0;
  v_allocated numeric := 0;
  v_alloc_amount numeric := 0;
  v_forgiven_interest numeric := 0;
  v_forgiven_late numeric := 0;
begin
  if p_expected_preview is null then raise exception 'A revisao do recebimento e obrigatoria.'; end if;
  v_expected := public.preview_recurring_receipt_v4(
    p_loan_id, p_installment_id, v_action, p_amount_received, p_payment_method,
    p_payment_date, p_competence_date, p_forgiveness_mode,
    p_requested_late_fee_forgiven, p_manual_due_date
  );
  if v_expected is distinct from p_expected_preview then
    raise exception 'A posicao financeira mudou. Revise o recebimento novamente.';
  end if;

  if v_action = 'PRINCIPAL_REDUCTION' then
    perform private.ensure_contract_source(p_loan_id);
    select coalesce(c.profile_id, c.owner_id), c.source_id
      into v_profile_id, v_source_id
      from public.contratos c
     where c.id = p_loan_id
     for update;
    if not found or not private.financial_actor_can_access(v_profile_id) then
      raise exception 'Usuario sem permissao para operar este perfil.';
    end if;
    select * into v_existing
      from public.financial_operations
     where profile_id = v_profile_id and idempotency_key = p_idempotency_key;
    if found then
      return v_existing.result || jsonb_build_object('idempotent_replay', true);
    end if;
    perform 1 from public.parcelas where id = p_installment_id and loan_id = p_loan_id for update;
    if not found then raise exception 'Parcela nao encontrada.'; end if;

    v_operation_id := gen_random_uuid();
    v_operator_id := private.financial_actor_profile_id();
    update public.parcelas
       set principal_remaining = greatest(0, round(coalesce(principal_remaining, 0) - p_amount_received, 2)),
           paid_principal = round(coalesce(paid_principal, 0) + p_amount_received, 2),
           paid_total = round(coalesce(paid_total, 0) + p_amount_received, 2),
           last_payment_date = p_payment_date,
           status = case when greatest(0, round(coalesce(principal_remaining, 0) - p_amount_received, 2)) <= 0.05 then 'PAID' else 'PARTIAL' end
     where id = p_installment_id and loan_id = p_loan_id;

    select count(*) into v_alloc_count from public.contract_funding_allocations where contract_id = p_loan_id;
    if v_alloc_count = 0 and v_source_id is not null then
      update public.fontes set balance = round(coalesce(balance, 0) + p_amount_received, 2) where id = v_source_id and profile_id = v_profile_id;
      insert into public.transacoes (id, profile_id, loan_id, installment_id, source_id, date, type, amount, principal_delta, interest_delta, late_fee_delta, notes, category, idempotency_key, operator_id, payment_type, meta)
      values (gen_random_uuid(), v_profile_id, p_loan_id, p_installment_id, v_source_id, coalesce(p_competence_date, p_payment_date), 'PRINCIPAL_REDUCTION', p_amount_received, p_amount_received, 0, 0, 'Abatimento de capital registrado', 'PAGAMENTO', p_idempotency_key::text || '_principal_reduction', v_operator_id, p_payment_method, jsonb_build_object('operation_id', v_operation_id));
    else
      for v_alloc in select source_id, percentage from public.contract_funding_allocations where contract_id = p_loan_id order by created_at, id loop
        v_alloc_index := v_alloc_index + 1;
        if v_alloc_index = v_alloc_count then
          v_alloc_amount := round(p_amount_received - v_allocated, 2);
        else
          v_alloc_amount := round(p_amount_received * (v_alloc.percentage / 100), 2);
        end if;
        v_allocated := round(v_allocated + v_alloc_amount, 2);
        update public.fontes set balance = round(coalesce(balance, 0) + v_alloc_amount, 2) where id = v_alloc.source_id and profile_id = v_profile_id;
        insert into public.transacoes (id, profile_id, loan_id, installment_id, source_id, date, type, amount, principal_delta, interest_delta, late_fee_delta, notes, category, idempotency_key, operator_id, payment_type, meta)
        values (gen_random_uuid(), v_profile_id, p_loan_id, p_installment_id, v_alloc.source_id, coalesce(p_competence_date, p_payment_date), 'PRINCIPAL_REDUCTION', v_alloc_amount, v_alloc_amount, 0, 0, 'Abatimento de capital registrado', 'PAGAMENTO', p_idempotency_key::text || '_principal_reduction_' || v_alloc_index, v_operator_id, p_payment_method, jsonb_build_object('operation_id', v_operation_id, 'allocation_percentage', v_alloc.percentage));
      end loop;
    end if;
    insert into public.payment_transactions (id, installment_id, contract_id, amount, payment_method, paid_at, operator_profile_id, status, idempotency_key)
    values (gen_random_uuid(), p_installment_id, p_loan_id, p_amount_received, p_payment_method, p_payment_date::timestamptz, v_operator_id, 'PAID', p_idempotency_key);
    update public.contratos
       set status = case when not exists (select 1 from public.parcelas where loan_id = p_loan_id and coalesce(principal_remaining, 0) + coalesce(interest_remaining, 0) + coalesce(late_fee_accrued, 0) > 0.05) then 'PAID' else case when upper(coalesce(status, '')) = 'PAID' then 'ATIVO' else status end end,
           next_due_date = case when not exists (select 1 from public.parcelas where loan_id = p_loan_id and coalesce(principal_remaining, 0) + coalesce(interest_remaining, 0) + coalesce(late_fee_accrued, 0) > 0.05) then null else next_due_date end
     where id = p_loan_id;
    v_result := v_expected || jsonb_build_object('operation_id', v_operation_id, 'operator_id', v_operator_id, 'idempotent_replay', false);
    insert into public.financial_operations (operation_id, idempotency_key, profile_id, operator_id, loan_id, installment_id, operation_type, payment_method, payment_date, competence_date, amount_received, principal_paid, interest_paid, late_fee_paid, principal_forgiven, interest_forgiven, late_fee_forgiven, amount_capitalized, source_id, profit_source_id, before_state, after_state, result, reason)
    values (v_operation_id, p_idempotency_key, v_profile_id, v_operator_id, p_loan_id, p_installment_id, 'PRINCIPAL_REDUCTION', p_payment_method, p_payment_date, coalesce(p_competence_date, p_payment_date), p_amount_received, p_amount_received, 0, 0, 0, 0, 0, 0, v_source_id, null, v_expected -> 'before', v_expected -> 'after', v_result, nullif(trim(p_reason), ''));
    return v_result;
  end if;

  v_base_preview := public.preview_financial_operation_v4(
    p_loan_id, p_installment_id, v_base_operation, p_amount_received,
    p_payment_method, p_payment_date, p_competence_date, p_forgiveness_mode,
    p_requested_late_fee_forgiven, null
  );
  v_result := public.process_financial_operation_v4(
    p_idempotency_key, p_loan_id, p_installment_id, v_base_operation,
    p_amount_received, p_payment_method, p_payment_date, p_competence_date,
    p_forgiveness_mode, p_requested_late_fee_forgiven, null, p_caixa_livre_id,
    p_reason, v_base_preview
  );
  if coalesce((v_result ->> 'idempotent_replay')::boolean, false) then
    return v_expected || jsonb_build_object('operation_id', v_result -> 'operation_id', 'idempotent_replay', true);
  end if;

  v_operation_id := (v_result ->> 'operation_id')::uuid;
  v_after := v_expected -> 'after';
  v_due_date := (v_after ->> 'due_date')::date;
  select coalesce(c.profile_id, c.owner_id), private.financial_actor_profile_id()
    into v_profile_id, v_operator_id
    from public.contratos c where c.id = p_loan_id;

  if v_action = 'RENEW_WITH_DISCOUNT' then
    v_forgiven_interest := greatest(coalesce((v_expected ->> 'interest_forgiven')::numeric, 0), 0);
    v_forgiven_late := greatest(coalesce((v_expected ->> 'late_fee_forgiven')::numeric, 0), 0);
    update public.parcelas
       set interest_remaining = 0,
           late_fee_accrued = 0,
           status = case when coalesce(principal_remaining, 0) <= 0.05 then 'PAID' else 'PARTIAL' end,
           due_date = v_due_date,
           data_vencimento = v_due_date
     where id = p_installment_id and loan_id = p_loan_id;
    if v_forgiven_interest + v_forgiven_late > 0.05 then
      insert into public.transacoes (id, profile_id, loan_id, installment_id, date, type, amount, principal_delta, interest_delta, late_fee_delta, notes, category, idempotency_key, operator_id, payment_type, meta)
      values (gen_random_uuid(), v_profile_id, p_loan_id, p_installment_id, coalesce(p_competence_date, p_payment_date), 'FORGIVENESS', 0, 0, 0, 0, 'Desconto concedido no recebimento', 'AUDIT', p_idempotency_key::text || '_discount', v_operator_id, p_payment_method, jsonb_build_object('operation_id', v_operation_id, 'interest_forgiven', v_forgiven_interest, 'late_fee_forgiven', v_forgiven_late, 'reason', p_reason));
    end if;
  elsif v_action = 'CAPITALIZE_REMAINDER' then
    update public.parcelas set due_date = v_due_date, data_vencimento = v_due_date where id = p_installment_id and loan_id = p_loan_id;
  end if;

  update public.contratos set next_due_date = v_due_date, status = case when upper(coalesce(status, '')) = 'PAID' then 'ATIVO' else status end where id = p_loan_id;
  v_result := v_expected || jsonb_build_object('operation_id', v_operation_id, 'business_action', v_action, 'idempotent_replay', false);
  update public.financial_operations set result = v_result where operation_id = v_operation_id;
  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.process_installment_payment_offer(p_idempotency_key uuid, p_loan_id uuid, p_installment_id uuid, p_profile_id uuid, p_operator_id uuid, p_amount_paid numeric, p_payment_date date, p_source_id uuid, p_caixa_livre_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_inst public.parcelas%ROWTYPE;
  v_owner_id uuid;
  v_contract_source_id uuid;
  v_is_service boolean;
  v_interest_discount numeric;
  v_principal_discount numeric;
  v_interest_after_discount numeric;
  v_principal_after_discount numeric;
  v_remaining_payment numeric;
  v_interest_paid numeric;
  v_principal_paid numeric;
  v_late_paid numeric;
  v_expected numeric;
  v_late_forgiven numeric;
  v_late_due numeric;
BEGIN
  SELECT p.*
  INTO v_inst
  FROM public.parcelas p
  WHERE p.id = p_installment_id
    AND p.loan_id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parcela nao encontrada.';
  END IF;

  PERFORM private.ensure_contract_source(p_loan_id);
  SELECT coalesce(c.profile_id, c.owner_id), c.source_id
  INTO v_owner_id, v_contract_source_id
  FROM public.contratos c
  WHERE c.id = p_loan_id;

  IF EXISTS (
    SELECT 1
    FROM public.installment_payment_offer_history h
    WHERE h.payment_id = p_idempotency_key
      AND h.action = 'USED'
  ) THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_processed', true,
      'amount_paid', round(coalesce(p_amount_paid, 0), 2)
    );
  END IF;

  v_is_service := coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role';
  IF NOT v_is_service AND NOT EXISTS (
    SELECT 1
    FROM public.perfis caller
    LEFT JOIN public.perfis owner ON owner.id = v_owner_id
    WHERE caller.user_id = (SELECT auth.uid())
      AND (
        caller.id = v_owner_id
        OR caller.supervisor_id = v_owner_id
        OR owner.supervisor_id = caller.id
      )
  ) THEN
    RAISE EXCEPTION 'Acesso negado para processar condicao especial.';
  END IF;

  IF p_profile_id IS DISTINCT FROM v_owner_id THEN
    RAISE EXCEPTION 'Perfil do pagamento nao corresponde ao contrato.';
  END IF;
  p_source_id := coalesce(p_source_id, v_contract_source_id);
  IF p_source_id IS DISTINCT FROM v_contract_source_id THEN
    RAISE EXCEPTION 'Fonte do pagamento nao corresponde ao contrato.';
  END IF;
  IF p_caixa_livre_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.fontes f
    WHERE f.id = p_caixa_livre_id
      AND f.profile_id = v_owner_id
  ) THEN
    RAISE EXCEPTION 'Caixa Livre nao pertence ao perfil do contrato.';
  END IF;

  IF v_inst.payment_offer_status <> 'ACTIVE'
     OR v_inst.payment_offer_valid_until IS NULL
     OR p_payment_date > v_inst.payment_offer_valid_until
     OR ((now() AT TIME ZONE 'America/Manaus')::date) > v_inst.payment_offer_valid_until THEN
    RAISE EXCEPTION 'Condicao especial inexistente ou vencida.';
  END IF;

  v_expected := round(coalesce(v_inst.payment_offer_amount, 0), 2);
  IF abs(round(coalesce(p_amount_paid, 0), 2) - v_expected) > 0.05 THEN
    RAISE EXCEPTION 'O pagamento deve corresponder ao valor da condicao especial: %.', v_expected;
  END IF;

  v_interest_discount := least(
    greatest(coalesce(v_inst.interest_remaining, 0), 0),
    greatest(coalesce(v_inst.payment_offer_discount_applied, 0), 0)
  );
  v_principal_discount := greatest(
    coalesce(v_inst.payment_offer_discount_applied, 0) - v_interest_discount,
    0
  );
  v_interest_after_discount := greatest(coalesce(v_inst.interest_remaining, 0) - v_interest_discount, 0);
  v_principal_after_discount := greatest(coalesce(v_inst.principal_remaining, 0) - v_principal_discount, 0);
  v_late_due := CASE
    WHEN v_inst.payment_offer_waive_late_fee THEN 0
    ELSE least(
      greatest(coalesce(v_inst.late_fee_accrued, 0), 0),
      greatest(
        coalesce(v_inst.payment_offer_gross_amount, 0)
          - greatest(coalesce(v_inst.principal_remaining, 0), 0)
          - greatest(coalesce(v_inst.interest_remaining, 0), 0),
        0
      )
    )
  END;
  v_late_forgiven := greatest(coalesce(v_inst.late_fee_accrued, 0) - v_late_due, 0);

  v_remaining_payment := round(p_amount_paid, 2);
  v_late_paid := least(v_remaining_payment, v_late_due);
  v_remaining_payment := round(v_remaining_payment - v_late_paid, 2);
  v_interest_paid := least(v_remaining_payment, v_interest_after_discount);
  v_remaining_payment := round(v_remaining_payment - v_interest_paid, 2);
  v_principal_paid := least(v_remaining_payment, v_principal_after_discount);
  v_remaining_payment := round(v_remaining_payment - v_principal_paid, 2);

  IF abs(v_remaining_payment) > 0.05 THEN
    RAISE EXCEPTION 'Falha ao conciliar o valor da condicao especial.';
  END IF;

  PERFORM public.process_payment_v3_selective(
    p_idempotency_key,
    p_loan_id,
    p_installment_id,
    p_profile_id,
    p_operator_id,
    v_principal_paid,
    v_interest_paid,
    v_late_paid,
    v_late_forgiven,
    v_interest_discount,
    p_payment_date,
    false,
    p_source_id,
    p_caixa_livre_id
  );

  UPDATE public.parcelas
  SET principal_remaining = greatest(coalesce(principal_remaining, 0) - v_principal_discount, 0),
      payment_offer_status = 'USED',
      payment_offer_updated_at = now(),
      status = CASE
        WHEN greatest(coalesce(principal_remaining, 0) - v_principal_discount, 0)
           + greatest(coalesce(interest_remaining, 0), 0)
           + greatest(coalesce(late_fee_accrued, 0), 0) <= 0.05
          THEN 'PAID'
        ELSE 'PARTIAL'
      END
  WHERE id = p_installment_id;

  IF NOT EXISTS (
    SELECT 1
    FROM public.parcelas
    WHERE loan_id = p_loan_id
      AND upper(coalesce(status, '')) NOT IN ('RENEGOCIADO', 'CANCELADO')
      AND coalesce(principal_remaining, 0)
        + coalesce(interest_remaining, 0)
        + coalesce(late_fee_accrued, 0) > 0.05
  ) THEN
    UPDATE public.contratos SET status = 'PAID' WHERE id = p_loan_id;
  END IF;

  INSERT INTO public.installment_payment_offer_history (
    profile_id, loan_id, installment_id, action, agreed_date, valid_until,
    gross_amount, offered_amount, discount_percent, discount_value,
    discount_applied, late_fee_forgiven, note, actor_profile_id, payment_id,
    metadata
  ) VALUES (
    v_owner_id, p_loan_id, p_installment_id, 'USED',
    v_inst.payment_offer_agreed_date, v_inst.payment_offer_valid_until,
    coalesce(v_inst.payment_offer_gross_amount, 0), v_expected,
    coalesce(v_inst.payment_offer_discount_percent, 0),
    coalesce(v_inst.payment_offer_discount_value, 0),
    coalesce(v_inst.payment_offer_discount_applied, 0), v_late_forgiven,
    v_inst.payment_offer_note, p_operator_id, p_idempotency_key,
    jsonb_build_object(
      'principal_paid', v_principal_paid,
      'interest_paid', v_interest_paid,
      'late_fee_paid', v_late_paid,
      'principal_discount', v_principal_discount,
      'interest_discount', v_interest_discount
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'amount_paid', p_amount_paid,
    'principal_paid', v_principal_paid,
    'interest_paid', v_interest_paid,
    'late_fee_paid', v_late_paid,
    'principal_discount', v_principal_discount,
    'interest_discount', v_interest_discount,
    'late_fee_forgiven', v_late_forgiven
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.process_installment_payment_offer_partial(p_idempotency_key uuid, p_loan_id uuid, p_installment_id uuid, p_profile_id uuid, p_operator_id uuid, p_amount_paid numeric, p_payment_date date, p_source_id uuid, p_caixa_livre_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_inst public.parcelas%ROWTYPE;
  v_owner uuid;
  v_source uuid;
  v_service boolean;
  v_amount numeric;
  v_expected numeric;
  v_pending numeric;
  v_late_due numeric;
  v_interest_due numeric;
  v_principal_due numeric;
  v_paid_late numeric;
  v_paid_interest numeric;
  v_paid_principal numeric;
  v_remaining numeric;
BEGIN
  SELECT p.* INTO v_inst
    FROM public.parcelas p
    WHERE p.id = p_installment_id AND p.loan_id = p_loan_id
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Parcela nao encontrada.'; END IF;

  PERFORM private.ensure_contract_source(p_loan_id);
  SELECT coalesce(c.profile_id, c.owner_id), c.source_id
    INTO v_owner, v_source FROM public.contratos c WHERE c.id = p_loan_id;
  IF v_owner IS NULL THEN RAISE EXCEPTION 'Contrato sem proprietario.'; END IF;
  v_service := coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role';
  IF NOT v_service AND NOT EXISTS (
    SELECT 1 FROM public.perfis caller
    LEFT JOIN public.perfis owner ON owner.id = v_owner
    WHERE caller.user_id = auth.uid()
      AND (caller.id = v_owner OR caller.supervisor_id = v_owner
        OR owner.supervisor_id = caller.id)
  ) THEN RAISE EXCEPTION 'Acesso negado para processar condicao especial.'; END IF;
  p_source_id := coalesce(p_source_id, v_source);
  IF p_profile_id IS DISTINCT FROM v_owner OR p_source_id IS DISTINCT FROM v_source THEN
    RAISE EXCEPTION 'Perfil ou fonte nao corresponde ao contrato.';
  END IF;
  IF p_caixa_livre_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.fontes f
      WHERE f.id = p_caixa_livre_id AND f.profile_id = v_owner
  ) THEN RAISE EXCEPTION 'Caixa Livre nao pertence ao contrato.'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.installment_payment_offer_history h
    WHERE h.payment_id = p_idempotency_key AND h.action IN ('PARTIAL', 'USED')
  ) THEN
    RETURN jsonb_build_object('success',true,'already_processed',true);
  END IF;

  IF v_inst.payment_offer_status IS DISTINCT FROM 'ACTIVE'
     OR v_inst.payment_offer_type IS DISTINCT FROM 'SETTLEMENT'
     OR v_inst.payment_offer_valid_until IS NULL
     OR p_payment_date > v_inst.payment_offer_valid_until
     OR ((now() AT TIME ZONE 'America/Manaus')::date) > v_inst.payment_offer_valid_until THEN
    RAISE EXCEPTION 'Condicao inexistente, vencida ou de modalidade nao parcelavel.';
  END IF;

  -- Condições cujo desconto também abate encargos só são quitadas integralmente:
  -- o fluxo antigo de pagamentos parciais não contabiliza descontos proporcionais.
  IF greatest(coalesce(v_inst.payment_offer_late_fee_forgiven,0),0)
       > greatest(coalesce(v_inst.payment_offer_fine_forgiven,0),0)
       + greatest(coalesce(v_inst.payment_offer_daily_interest_forgiven,0),0)
       + 0.005 THEN
    RAISE EXCEPTION 'Esta condicao exige o pagamento integral do valor combinado.';
  END IF;

  v_amount := round(coalesce(p_amount_paid, 0), 2);
  v_expected := round(coalesce(v_inst.payment_offer_amount, 0), 2);
  IF v_amount <= 0.05 OR v_amount >= v_expected - 0.05 THEN
    RAISE EXCEPTION 'Parcial invalido. Para o saldo integral, use a confirmacao de quitacao.';
  END IF;

  -- Nao antecipar desconto: ele e aplicado uma unica vez na quitacao final.
  -- A alocacao espelha a ordem de encargos -> juros -> capital da RPC final.
  v_late_due := CASE WHEN coalesce(v_inst.payment_offer_waive_late_fee, false)
    THEN 0 ELSE least(greatest(coalesce(v_inst.late_fee_accrued,0),0),
      greatest(coalesce(v_inst.payment_offer_gross_amount,0)
        - greatest(coalesce(v_inst.principal_remaining,0),0)
        - greatest(coalesce(v_inst.interest_remaining,0),0),0))
    END;
  v_interest_due := greatest(coalesce(v_inst.interest_remaining,0),0);
  v_principal_due := greatest(coalesce(v_inst.principal_remaining,0),0);
  IF v_amount > v_late_due + v_interest_due + v_principal_due + 0.05 THEN
    RAISE EXCEPTION 'Pagamento ultrapassa saldo conciliavel da parcela.';
  END IF;

  v_remaining := v_amount;
  v_paid_late := least(v_remaining, v_late_due);
  v_remaining := round(v_remaining - v_paid_late, 2);
  v_paid_interest := least(v_remaining, v_interest_due);
  v_remaining := round(v_remaining - v_paid_interest, 2);
  v_paid_principal := least(v_remaining, v_principal_due);
  v_remaining := round(v_remaining - v_paid_principal, 2);
  IF v_remaining > 0.05 THEN RAISE EXCEPTION 'Falha de conciliacao do parcial.'; END IF;

  PERFORM public.process_payment_v3_selective(
    p_idempotency_key, p_loan_id, p_installment_id, p_profile_id, p_operator_id,
    v_paid_principal, v_paid_interest, v_paid_late,
    0::numeric, 0::numeric, p_payment_date, false, p_source_id, p_caixa_livre_id
  );

  v_pending := round(v_expected - v_amount,2);
  UPDATE public.parcelas
  SET payment_offer_amount = v_pending,
      payment_offer_status = 'ACTIVE',
      payment_offer_updated_at = now()
  WHERE id = p_installment_id AND loan_id = p_loan_id;

  INSERT INTO public.installment_payment_offer_history (
    profile_id, loan_id, installment_id, action, agreed_date, valid_until,
    gross_amount, offered_amount, discount_percent, discount_value,
    discount_applied, late_fee_forgiven, note, actor_profile_id, payment_id, metadata
  ) VALUES (
    v_owner, p_loan_id, p_installment_id, 'PARTIAL',
    v_inst.payment_offer_agreed_date, v_inst.payment_offer_valid_until,
    coalesce(v_inst.payment_offer_gross_amount,0), v_expected,
    coalesce(v_inst.payment_offer_discount_percent,0),
    coalesce(v_inst.payment_offer_discount_value,0),
    0, 0, v_inst.payment_offer_note, p_operator_id, p_idempotency_key,
    jsonb_build_object('partial_paid',v_amount,'offer_remaining',v_pending,
      'interest_paid',v_paid_interest,'principal_paid',v_paid_principal,
      'late_fee_paid',v_paid_late,'discount_deferred_until_final',true)
  );

  RETURN jsonb_build_object('success',true,'payment_type','SPECIAL_OFFER_PARTIAL',
    'amount_paid',v_amount,'offer_remaining',v_pending,
    'valid_until',v_inst.payment_offer_valid_until,'condition_preserved',true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.process_interest_renewal_payment_offer(p_idempotency_key uuid, p_loan_id uuid, p_installment_id uuid, p_profile_id uuid, p_operator_id uuid, p_amount_paid numeric, p_payment_date date, p_source_id uuid, p_caixa_livre_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_inst public.parcelas%ROWTYPE;
  v_post_payment public.parcelas%ROWTYPE;
  v_owner_id uuid;
  v_source_id uuid;
  v_cycle text;
  v_rate numeric;
  v_expected numeric;
  v_interest_paid numeric;
  v_late_paid numeric;
  v_late_forgiven numeric;
  v_new_interest numeric;
  v_new_due date;
  v_is_service boolean;
BEGIN
  SELECT p.* INTO v_inst
  FROM public.parcelas p
  WHERE p.id = p_installment_id AND p.loan_id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Parcela nao encontrada.'; END IF;

  PERFORM private.ensure_contract_source(p_loan_id);
  SELECT coalesce(c.profile_id, c.owner_id), c.source_id,
         upper(coalesce(c.billing_cycle, '')),
         coalesce(
           CASE WHEN coalesce(c.policies_snapshot ->> 'interestRate', '') ~ '^-?[0-9]+([.][0-9]+)?$'
             THEN (c.policies_snapshot ->> 'interestRate')::numeric END,
           c.interest_rate, 0
         )
  INTO v_owner_id, v_source_id, v_cycle, v_rate
  FROM public.contratos c WHERE c.id = p_loan_id;

  IF v_cycle NOT IN ('MONTHLY', 'GIRO', 'REVOLVING') THEN
    RAISE EXCEPTION 'Modalidade nao permite renovacao por juros.';
  END IF;

  v_is_service := coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role';
  IF NOT v_is_service AND NOT EXISTS (
    SELECT 1 FROM public.perfis caller
    LEFT JOIN public.perfis owner ON owner.id = v_owner_id
    WHERE caller.user_id = (SELECT auth.uid())
      AND (caller.id = v_owner_id OR caller.supervisor_id = v_owner_id OR owner.supervisor_id = caller.id)
  ) THEN
    RAISE EXCEPTION 'Acesso negado para processar renovacao.';
  END IF;

  p_source_id := coalesce(p_source_id, v_source_id);
  IF p_profile_id IS DISTINCT FROM v_owner_id OR p_source_id IS DISTINCT FROM v_source_id THEN
    RAISE EXCEPTION 'Perfil ou fonte nao corresponde ao contrato.';
  END IF;
  IF p_caixa_livre_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.fontes f WHERE f.id = p_caixa_livre_id AND f.profile_id = v_owner_id
  ) THEN
    RAISE EXCEPTION 'Caixa Livre nao pertence ao perfil.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.installment_payment_offer_history h
    WHERE h.payment_id = p_idempotency_key AND h.action = 'USED'
  ) THEN
    RETURN jsonb_build_object('success', true, 'already_processed', true);
  END IF;

  IF v_inst.payment_offer_status <> 'ACTIVE'
     OR v_inst.payment_offer_type <> 'INTEREST_RENEWAL'
     OR v_inst.payment_offer_valid_until IS NULL
     OR p_payment_date > v_inst.payment_offer_valid_until
     OR ((now() AT TIME ZONE 'America/Manaus')::date) > v_inst.payment_offer_valid_until THEN
    RAISE EXCEPTION 'Condicao de renovacao inexistente ou vencida.';
  END IF;

  v_expected := round(coalesce(v_inst.payment_offer_amount, 0), 2);
  IF abs(round(coalesce(p_amount_paid, 0), 2) - v_expected) > 0.05 THEN
    RAISE EXCEPTION 'Pagamento deve corresponder ao valor da renovacao: %.', v_expected;
  END IF;
  IF greatest(coalesce(v_inst.principal_remaining, 0), 0) <= 0.05 THEN
    RAISE EXCEPTION 'Nao existe capital para renovar.';
  END IF;

  v_late_forgiven := round(least(
    greatest(coalesce(v_inst.late_fee_accrued, 0), 0),
    greatest(coalesce(v_inst.payment_offer_fine_forgiven, 0), 0)
      + greatest(coalesce(v_inst.payment_offer_daily_interest_forgiven, 0), 0)
  ), 2);
  v_late_paid := round(
    greatest(coalesce(v_inst.late_fee_accrued, 0), 0) - v_late_forgiven,
    2
  );
  v_interest_paid := round(greatest(coalesce(v_inst.interest_remaining, 0), 0), 2);
  IF abs(v_expected - v_interest_paid - v_late_paid) > 0.05 THEN
    RAISE EXCEPTION 'Valor da renovacao divergiu dos juros e encargos atuais.';
  END IF;

  PERFORM public.process_payment_v3_selective(
    p_idempotency_key, p_loan_id, p_installment_id, p_profile_id, p_operator_id,
    0, v_interest_paid, v_late_paid, v_late_forgiven, 0, p_payment_date, false,
    p_source_id, p_caixa_livre_id
  );

  SELECT p.* INTO v_post_payment
  FROM public.parcelas p
  WHERE p.id = p_installment_id AND p.loan_id = p_loan_id
  FOR UPDATE;

  IF coalesce(v_post_payment.renewal_count, 0) > coalesce(v_inst.renewal_count, 0)
     AND coalesce(v_post_payment.due_date, v_post_payment.data_vencimento)
       IS DISTINCT FROM coalesce(v_inst.due_date, v_inst.data_vencimento) THEN
    v_new_due := coalesce(v_post_payment.due_date, v_post_payment.data_vencimento);
    v_new_interest := round(
      greatest(coalesce(v_post_payment.principal_remaining, 0), 0) * (v_rate / 100), 2
    );

    UPDATE public.parcelas
    SET interest_remaining = v_new_interest,
        scheduled_interest = v_new_interest,
        payment_offer_status = 'USED',
        payment_offer_updated_at = now()
    WHERE id = p_installment_id AND loan_id = p_loan_id;
  ELSE
    v_new_due := p_payment_date + 30;
    v_new_interest := round(
      greatest(coalesce(v_post_payment.principal_remaining, 0), 0) * (v_rate / 100), 2
    );

    UPDATE public.parcelas
    SET due_date = v_new_due,
        data_vencimento = v_new_due,
        interest_remaining = v_new_interest,
        scheduled_interest = v_new_interest,
        late_fee_accrued = 0,
        status = 'PENDING',
        paid_date = NULL,
        renewal_count = coalesce(renewal_count, 0) + 1,
        payment_offer_status = 'USED',
        payment_offer_updated_at = now()
    WHERE id = p_installment_id AND loan_id = p_loan_id;
  END IF;

  UPDATE public.contratos
  SET next_due_date = v_new_due,
      status = CASE WHEN upper(coalesce(status, '')) = 'PAID' THEN 'ATIVO' ELSE status END
  WHERE id = p_loan_id;

  INSERT INTO public.installment_payment_offer_history (
    profile_id, loan_id, installment_id, action, agreed_date, valid_until,
    gross_amount, offered_amount, discount_percent, discount_value,
    discount_applied, late_fee_forgiven, note, actor_profile_id, payment_id,
    metadata, offer_type, original_amount, fine_amount, daily_interest_amount,
    waive_fine, waive_daily_interest, fine_forgiven, daily_interest_forgiven
  ) VALUES (
    v_owner_id, p_loan_id, p_installment_id, 'USED',
    v_inst.payment_offer_agreed_date, v_inst.payment_offer_valid_until,
    v_expected, v_expected, 0, 0, 0, v_late_forgiven,
    v_inst.payment_offer_note, p_operator_id, p_idempotency_key,
    jsonb_build_object(
      'operation', 'INTEREST_RENEWAL',
      'principal_preserved', true,
      'interest_paid', v_interest_paid,
      'late_fee_paid', v_late_paid,
      'late_fee_forgiven', v_late_forgiven,
      'previous_due_date', coalesce(v_inst.due_date, v_inst.data_vencimento),
      'new_due_date', v_new_due,
      'next_cycle_interest', v_new_interest
    ),
    'INTEREST_RENEWAL', v_inst.payment_offer_original_amount,
    v_inst.payment_offer_fine_amount, v_inst.payment_offer_daily_interest_amount,
    v_inst.payment_offer_waive_fine, v_inst.payment_offer_waive_daily_interest,
    v_inst.payment_offer_fine_forgiven, v_inst.payment_offer_daily_interest_forgiven
  );

  RETURN jsonb_build_object(
    'success', true,
    'amount_paid', v_expected,
    'principal_paid', 0,
    'interest_paid', v_interest_paid,
    'late_fee_paid', v_late_paid,
    'late_fee_forgiven', v_late_forgiven,
    'principal_preserved', true,
    'new_due_date', v_new_due,
    'next_cycle_interest', v_new_interest
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.process_agreement_payment_atomic(p_idempotency_key text, p_agreement_id uuid, p_installment_id uuid, p_amount numeric, p_operator_id uuid DEFAULT NULL::uuid, p_forgive_late_fee boolean DEFAULT false, p_payment_date date DEFAULT CURRENT_DATE)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_loan_id uuid;
  v_profile_id uuid;
  v_agreement_status text;
  v_source_id uuid;
  v_profit_source_id uuid;
  v_existing_group uuid;
  v_existing_reversed timestamptz;
  v_group_id uuid := gen_random_uuid();
  v_target record;
  v_future record;
  v_target_amount numeric;
  v_target_paid numeric;
  v_target_open numeric;
  v_target_new_paid numeric;
  v_days_late integer := 0;
  v_late_due numeric := 0;
  v_late_paid numeric := 0;
  v_target_principal_paid numeric := 0;
  v_total_principal numeric := 0;
  v_remaining numeric;
  v_applied numeric;
  v_new_paid numeric;
  v_all_paid boolean := false;
  v_allocations jsonb := '[]'::jsonb;
  v_actor_allowed boolean := false;
BEGIN
  IF p_agreement_id IS NULL OR p_installment_id IS NULL THEN
    RAISE EXCEPTION 'Acordo e parcela sao obrigatorios.';
  END IF;

  IF COALESCE(trim(p_idempotency_key), '') = '' THEN
    RAISE EXCEPTION 'Chave de idempotencia obrigatoria.';
  END IF;

  IF round(COALESCE(p_amount, 0), 2) <= 0 THEN
    RAISE EXCEPTION 'Valor do pagamento deve ser maior que zero.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));

  SELECT COALESCE(payment_group_id, id), reversed_at
  INTO v_existing_group, v_existing_reversed
  FROM public.acordo_pagamentos
  WHERE idempotency_key = p_idempotency_key
  ORDER BY paid_at DESC NULLS LAST, id
  LIMIT 1;

  IF FOUND THEN
    IF v_existing_reversed IS NOT NULL THEN
      RAISE EXCEPTION 'Esta requisicao de pagamento ja foi processada e posteriormente estornada.';
    END IF;
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'payment_group_id', v_existing_group
    );
  END IF;

  PERFORM private.ensure_contract_source((SELECT a0.loan_id FROM public.acordos_inadimplencia a0 WHERE a0.id = p_agreement_id));
  SELECT a.loan_id, a.profile_id, a.status, c.source_id
  INTO v_loan_id, v_profile_id, v_agreement_status, v_source_id
  FROM public.acordos_inadimplencia a
  JOIN public.contratos c ON c.id = a.loan_id
  WHERE a.id = p_agreement_id
  FOR UPDATE OF a, c;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Acordo nao encontrado.';
  END IF;

  IF upper(COALESCE(v_agreement_status, '')) NOT IN ('ATIVO', 'ACTIVE') THEN
    RAISE EXCEPTION 'Acordo nao esta ativo.';
  END IF;

  IF auth.uid() IS NULL THEN
    v_actor_allowed := true;
  ELSE
    SELECT EXISTS (
      SELECT 1
      FROM public.perfis actor
      WHERE actor.user_id = auth.uid()
        AND (actor.id = v_profile_id OR actor.supervisor_id = v_profile_id)
    ) INTO v_actor_allowed;
  END IF;

  IF NOT v_actor_allowed THEN
    RAISE EXCEPTION 'Acesso negado ao perfil financeiro do acordo.';
  END IF;

  SELECT
    ap.numero,
    greatest(COALESCE(ap.amount, 0), COALESCE(ap.valor, 0), 0) AS amount,
    greatest(COALESCE(ap.paid_amount, 0), COALESCE(ap.valor_pago, 0), 0) AS paid,
    COALESCE(ap.due_date, ap.data_vencimento) AS due_date,
    upper(COALESCE(ap.status, 'PENDENTE')) AS status
  INTO v_target
  FROM public.acordo_parcelas ap
  WHERE ap.id = p_installment_id
    AND ap.acordo_id = p_agreement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parcela nao pertence ao acordo.';
  END IF;

  v_target_amount := round(v_target.amount, 2);
  v_target_paid := least(round(v_target.paid, 2), v_target_amount);
  v_target_open := greatest(round(v_target_amount - v_target_paid, 2), 0);

  IF v_target_open <= 0.05 THEN
    RAISE EXCEPTION 'Parcela do acordo ja esta quitada.';
  END IF;

  IF v_target.due_date IS NOT NULL THEN
    v_days_late := greatest(0, p_payment_date - v_target.due_date);
  END IF;

  IF NOT p_forgive_late_fee AND v_days_late > 0 THEN
    v_late_due := round(v_target_open * 0.01 * v_days_late, 2);
  END IF;

  v_remaining := round(p_amount, 2);
  v_late_paid := least(v_remaining, v_late_due);
  v_remaining := round(v_remaining - v_late_paid, 2);
  v_target_principal_paid := least(v_remaining, v_target_open);
  v_remaining := round(v_remaining - v_target_principal_paid, 2);
  v_total_principal := v_target_principal_paid;
  v_target_new_paid := round(v_target_paid + v_target_principal_paid, 2);

  IF v_late_paid > 0 THEN
    SELECT f.id
    INTO v_profit_source_id
    FROM public.fontes f
    WHERE f.profile_id = v_profile_id
      AND (
        lower(COALESCE(f.name, '')) LIKE '%caixa livre%'
        OR lower(COALESCE(f.name, '')) LIKE '%lucro%'
        OR lower(COALESCE(f.name, '')) LIKE '%disponivel%'
        OR lower(COALESCE(f.name, '')) LIKE '%balance%'
      )
    ORDER BY f.id
    LIMIT 1;
  END IF;

  UPDATE public.acordo_parcelas
  SET paid_amount = v_target_new_paid,
      valor_pago = v_target_new_paid,
      status = CASE
        WHEN v_target_new_paid + 0.05 >= v_target_amount THEN 'PAGO'
        WHEN v_target_new_paid > 0.05 THEN 'PARCIAL'
        ELSE v_target.status
      END,
      paid_at = CASE
        WHEN v_target_new_paid + 0.05 >= v_target_amount THEN now()
        ELSE NULL
      END,
      data_pagamento = CASE
        WHEN v_target_new_paid + 0.05 >= v_target_amount THEN now()
        ELSE NULL
      END
  WHERE id = p_installment_id;

  INSERT INTO public.acordo_pagamentos (
    id, acordo_id, parcela_id, profile_id, source_id, amount, paid_at,
    idempotency_key, payment_group_id, principal_amount, late_fee_amount,
    profit_source_id
  ) VALUES (
    v_group_id, p_agreement_id, p_installment_id, v_profile_id, v_source_id,
    round(v_target_principal_paid + v_late_paid, 2), now(),
    p_idempotency_key, v_group_id, v_target_principal_paid, v_late_paid,
    v_profit_source_id
  );

  v_allocations := v_allocations || jsonb_build_array(jsonb_build_object(
    'installment_id', p_installment_id,
    'installment_number', v_target.numero,
    'principal', v_target_principal_paid,
    'late_fee', v_late_paid
  ));

  IF v_remaining > 0.005 THEN
    FOR v_future IN
      SELECT
        ap.id,
        ap.numero,
        greatest(COALESCE(ap.amount, 0), COALESCE(ap.valor, 0), 0) AS amount,
        greatest(COALESCE(ap.paid_amount, 0), COALESCE(ap.valor_pago, 0), 0) AS paid,
        COALESCE(ap.due_date, ap.data_vencimento) AS due_date
      FROM public.acordo_parcelas ap
      WHERE ap.acordo_id = p_agreement_id
        AND ap.id <> p_installment_id
        AND greatest(COALESCE(ap.amount, 0), COALESCE(ap.valor, 0), 0)
            - greatest(COALESCE(ap.paid_amount, 0), COALESCE(ap.valor_pago, 0), 0) > 0.05
      ORDER BY
        CASE WHEN ap.numero > v_target.numero THEN 0 ELSE 1 END,
        ap.numero ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining <= 0.005;

      v_applied := least(
        v_remaining,
        greatest(round(v_future.amount - v_future.paid, 2), 0)
      );
      CONTINUE WHEN v_applied <= 0.005;

      v_new_paid := round(v_future.paid + v_applied, 2);
      v_total_principal := round(v_total_principal + v_applied, 2);
      v_remaining := round(v_remaining - v_applied, 2);

      UPDATE public.acordo_parcelas
      SET paid_amount = v_new_paid,
          valor_pago = v_new_paid,
          status = CASE
            WHEN v_new_paid + 0.05 >= v_future.amount THEN 'PAGO'
            ELSE 'PARCIAL'
          END,
          paid_at = CASE
            WHEN v_new_paid + 0.05 >= v_future.amount THEN now()
            ELSE NULL
          END,
          data_pagamento = CASE
            WHEN v_new_paid + 0.05 >= v_future.amount THEN now()
            ELSE NULL
          END
      WHERE id = v_future.id;

      INSERT INTO public.acordo_pagamentos (
        id, acordo_id, parcela_id, profile_id, source_id, amount, paid_at,
        payment_group_id, principal_amount, late_fee_amount, profit_source_id
      ) VALUES (
        gen_random_uuid(), p_agreement_id, v_future.id, v_profile_id, v_source_id,
        v_applied, now(), v_group_id, v_applied, 0, v_profit_source_id
      );

      v_allocations := v_allocations || jsonb_build_array(jsonb_build_object(
        'installment_id', v_future.id,
        'installment_number', v_future.numero,
        'principal', v_applied,
        'late_fee', 0
      ));
    END LOOP;
  END IF;

  IF v_remaining > 0.005 THEN
    RAISE EXCEPTION 'Valor excede o saldo total aberto do acordo em R$ %.', to_char(v_remaining, 'FM999999990.00');
  END IF;

  IF v_source_id IS NOT NULL AND v_total_principal > 0 THEN
    UPDATE public.fontes
    SET balance = COALESCE(balance, 0) + v_total_principal
    WHERE id = v_source_id;
  END IF;

  IF v_late_paid > 0 THEN
    IF v_profit_source_id IS NOT NULL THEN
      UPDATE public.fontes
      SET balance = COALESCE(balance, 0) + v_late_paid
      WHERE id = v_profit_source_id;
    ELSE
      UPDATE public.perfis
      SET interest_balance = COALESCE(interest_balance, 0) + v_late_paid
      WHERE id = v_profile_id;
    END IF;
  END IF;

  IF v_total_principal > 0 THEN
    INSERT INTO public.transacoes (
      id, profile_id, loan_id, source_id, type, amount,
      principal_delta, interest_delta, late_fee_delta, date,
      notes, category, idempotency_key, operator_id, payment_type, meta
    ) VALUES (
      gen_random_uuid(), v_profile_id, v_loan_id, v_source_id,
      'AGREEMENT_PAYMENT', v_total_principal,
      v_total_principal, 0, 0, p_payment_date,
      'Pagamento de acordo - retorno de principal', 'PAGAMENTO',
      p_idempotency_key, COALESCE(p_operator_id, v_profile_id), 'ACORDO',
      jsonb_build_object(
        'agreement_id', p_agreement_id,
        'agreement_installment_id', p_installment_id,
        'payment_group_id', v_group_id,
        'allocations', v_allocations,
        'origem', 'process_agreement_payment_atomic'
      )
    );
  END IF;

  IF v_late_paid > 0 THEN
    INSERT INTO public.transacoes (
      id, profile_id, loan_id, source_id, type, amount,
      principal_delta, interest_delta, late_fee_delta, date,
      notes, category, idempotency_key, operator_id, payment_type, meta
    ) VALUES (
      gen_random_uuid(), v_profile_id, v_loan_id, v_profit_source_id,
      'AGREEMENT_PAYMENT', v_late_paid,
      0, 0, v_late_paid, p_payment_date,
      'Pagamento de acordo - encargo por atraso', 'LUCRO',
      p_idempotency_key || '_lucro', COALESCE(p_operator_id, v_profile_id), 'ACORDO',
      jsonb_build_object(
        'agreement_id', p_agreement_id,
        'agreement_installment_id', p_installment_id,
        'payment_group_id', v_group_id,
        'origem', 'process_agreement_payment_atomic'
      )
    );
  END IF;

  SELECT bool_and(
    greatest(COALESCE(ap.paid_amount, 0), COALESCE(ap.valor_pago, 0), 0) + 0.05
      >= greatest(COALESCE(ap.amount, 0), COALESCE(ap.valor, 0), 0)
  )
  INTO v_all_paid
  FROM public.acordo_parcelas ap
  WHERE ap.acordo_id = p_agreement_id;

  IF COALESCE(v_all_paid, false) THEN
    UPDATE public.acordos_inadimplencia
    SET status = 'PAGO', updated_at = now()
    WHERE id = p_agreement_id;

    UPDATE public.contratos
    SET status = 'PAID', acordo_ativo_id = NULL
    WHERE id = v_loan_id;
  ELSE
    UPDATE public.contratos
    SET status = 'EM_ACORDO', acordo_ativo_id = p_agreement_id
    WHERE id = v_loan_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'payment_group_id', v_group_id,
    'principal_paid', v_total_principal,
    'late_fee_paid', v_late_paid,
    'gross_paid', round(v_total_principal + v_late_paid, 2),
    'all_paid', COALESCE(v_all_paid, false),
    'allocations', v_allocations
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.process_contract_principal_reduction_v1(p_idempotency_key uuid, p_loan_id uuid, p_profile_id uuid, p_target_principal numeric, p_operator_id uuid DEFAULT NULL::uuid, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions', 'pg_temp'
AS $function$
declare
  v_profile_id uuid;
  v_source_id uuid;
  v_cycle text;
  v_status text;
  v_agreement_id uuid;
  v_current_principal numeric;
  v_original_principal numeric;
  v_total_before numeric;
  v_target numeric := round(coalesce(p_target_principal, 0)::numeric, 2);
  v_reduction numeric;
  v_source_before numeric;
  v_source_after numeric;
  v_total_open_principal numeric := 0;
  v_reduction_rem numeric;
  v_tx_id uuid := gen_random_uuid();
  v_existing public.transacoes%rowtype;
  v_operator_id uuid;
  v_is_service boolean := coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role';
  v_result jsonb;
  v_first_inst_id uuid;
  r record;
begin
  if p_idempotency_key is null then
    raise exception 'Chave de idempotência obrigatória.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));

  perform private.ensure_contract_source(p_loan_id);
  select coalesce(c.profile_id, c.owner_id), c.source_id, upper(coalesce(c.billing_cycle, '')),
         upper(coalesce(c.status, '')), c.acordo_ativo_id, coalesce(c.principal, 0),
         coalesce(c.original_principal, c.principal, 0), coalesce(c.total_to_receive, c.principal, 0)
    into v_profile_id, v_source_id, v_cycle, v_status, v_agreement_id, v_current_principal, v_original_principal, v_total_before
    from public.contratos c
   where c.id = p_loan_id
   for update;

  if not found then
    raise exception 'Contrato não encontrado.';
  end if;

  if p_profile_id is distinct from v_profile_id then
    raise exception 'Perfil informado não corresponde ao contrato.';
  end if;

  if not private.financial_actor_can_access(v_profile_id) then
    raise exception 'Usuário sem permissão para ajustar este contrato.';
  end if;

  if v_agreement_id is not null or v_status in ('EM_ACORDO', 'IN_AGREEMENT', 'RENEGOCIADO') then
    raise exception 'Contrato com acordo ativo deve ser ajustado pelo fluxo de renegociação.';
  end if;

  if v_status in ('PAID','PAGO','QUITADO','QUITADA','FINALIZADO','CANCELADO') or exists(select 1 from public.contratos where id=p_loan_id and is_archived) then raise exception 'Contrato finalizado ou arquivado. Ajuste bloqueado.'; end if;
  if v_target::text in ('NaN','Infinity','-Infinity') or v_target <= 0 then
    raise exception 'O capital deve permanecer maior que zero.';
  end if;

  -- Idempotency check
  select * into v_existing
    from public.transacoes
   where profile_id = v_profile_id
     and idempotency_key = p_idempotency_key::text
   order by created_at desc nulls last, id desc
   limit 1;

  if found then
    if v_existing.loan_id is distinct from p_loan_id or upper(coalesce(v_existing.type, '')) <> 'PRINCIPAL_CORRECTION_REDUCTION' or (v_existing.meta->'result'->>'contract_principal_after')::numeric is distinct from v_target then
      raise exception 'Chave de idempotência já utilizada por outra operação.';
    end if;
    return coalesce(v_existing.meta -> 'result', '{}'::jsonb) || jsonb_build_object('success', true, 'idempotent_replay', true);
  end if;

  if v_target >= round(v_current_principal, 2) - 0.005 then
    raise exception 'Informe um capital menor que o atual para esta redução/abatimento.';
  end if;

  v_reduction := round(v_current_principal - v_target, 2);

  if v_source_id is null then
    raise exception 'Contrato sem fonte de capital vinculada.';
  end if;

  select balance into v_source_before
    from public.fontes
   where id = v_source_id
     and profile_id = v_profile_id
     and archived_at is null
   for update;

  if not found then
    raise exception 'Fonte de capital do contrato não encontrada ou arquivada.';
  end if;

  perform 1 from public.parcelas where loan_id=p_loan_id order by id for update;
  -- Calcular total de principal em aberto nas parcelas
  select coalesce(sum(coalesce(principal_remaining, 0)), 0), (array_agg(id order by id))[1]
    into v_total_open_principal, v_first_inst_id
    from public.parcelas
   where loan_id = p_loan_id
     and upper(coalesce(status, '')) not in ('PAID', 'PAGO', 'QUITADO', 'QUITADA', 'FINALIZADO', 'CANCELADO', 'RENEGOCIADO')
     and coalesce(principal_remaining, 0) + coalesce(interest_remaining, 0) + coalesce(late_fee_accrued, 0) > 0.005;

  if v_total_open_principal < 0.005 or v_first_inst_id is null then
    raise exception 'Não há parcelas em aberto com saldo principal disponível para abatimento.';
  end if;

  if v_reduction > v_total_open_principal + 0.005 then
    raise exception 'O abatimento informado (R$ %) supera o principal em aberto nas parcelas (R$ %).', v_reduction, v_total_open_principal;
  end if;

  v_operator_id := case when v_is_service then p_operator_id else private.financial_actor_profile_id() end;

  -- Distribuir o abatimento nas parcelas abertas da última para a primeira
  v_reduction_rem := v_reduction;

  for r in
    select id, coalesce(principal_remaining, 0) as p_rem, coalesce(scheduled_principal, 0) as s_p,
           coalesce(amount, 0) as amt, coalesce(valor_parcela, 0) as vp
      from public.parcelas
     where loan_id = p_loan_id
       and upper(coalesce(status, '')) not in ('PAID', 'PAGO', 'QUITADO', 'QUITADA', 'FINALIZADO', 'CANCELADO', 'RENEGOCIADO')
       and coalesce(principal_remaining, 0) > 0.005
     order by coalesce(data_vencimento, due_date) desc nulls last, numero_parcela desc nulls last, id desc
     for update
  loop
    exit when v_reduction_rem <= 0.005;

    declare
      v_alloc numeric := least(v_reduction_rem, r.p_rem);
    begin
      update public.parcelas
         set principal_remaining = greatest(0, round(r.p_rem - v_alloc, 2)),
             scheduled_principal = greatest(0, round(r.s_p - v_alloc, 2)),
             amount = greatest(0, round(r.amt - v_alloc, 2)),
             valor_parcela = greatest(0, round(r.vp - v_alloc, 2)),
             logs = coalesce(logs, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
               'at', now(),
               'type', 'PRINCIPAL_CORRECTION_REDUCTION',
               'amount', v_alloc,
               'reduction_total', v_reduction,
               'principal_before', v_current_principal,
               'principal_after', v_target,
               'operator_id', v_operator_id
             ))
       where id = r.id;

      v_reduction_rem := round(v_reduction_rem - v_alloc, 2);
    end;
  end loop;

  -- Creditar a fonte de capital
  update public.fontes
     set balance = round(coalesce(balance, 0) + v_reduction, 2)
   where id = v_source_id;

  -- Atualizar contrato
  update public.contratos
     set principal = v_target,
         total_to_receive = greatest(0, round(v_total_before - v_reduction, 2)),
         original_principal = v_original_principal
   where id = p_loan_id;

  select balance into v_source_after from public.fontes where id = v_source_id;

  v_result := jsonb_build_object(
    'success', true,
    'transaction_id', v_tx_id,
    'idempotency_key', p_idempotency_key,
    'amount_reduced', v_reduction,
    'contract_principal_before', round(v_current_principal, 2),
    'contract_principal_after', v_target,
    'source_balance_before', v_source_before,
    'source_balance_after', v_source_after,
    'idempotent_replay', false
  );

  -- Inserir registro contábil em transações
  insert into public.transacoes (
    id, profile_id, loan_id, installment_id, source_id, date, type, amount,
    principal_delta, interest_delta, late_fee_delta, notes, category,
    idempotency_key, operator_id, payment_type, meta
  ) values (
    v_tx_id, v_profile_id, p_loan_id, v_first_inst_id, v_source_id, now(),
    'PRINCIPAL_CORRECTION_REDUCTION', 0, -v_reduction, 0, 0,
    coalesce(nullif(trim(p_reason), ''), 'Abatimento de capital registrado na edição do contrato'),
    'CORRECAO', p_idempotency_key::text, v_operator_id, 'CORRECAO',
    jsonb_build_object(
      'engine', 'CONTRACT_PRINCIPAL_REDUCTION_V1',
      'before', jsonb_build_object(
        'source_balance', v_source_before,
        'contract_principal', v_current_principal,
        'contract_total_to_receive', v_total_before
      ),
      'after', jsonb_build_object(
        'source_balance', v_source_after,
        'contract_principal', v_target,
        'contract_total_to_receive', greatest(0, round(v_total_before - v_reduction, 2))
      ),
      'result', v_result
    )
  );

  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.process_daily_free_principal_correction_v1(p_idempotency_key uuid, p_loan_id uuid, p_profile_id uuid, p_target_principal numeric, p_operator_id uuid DEFAULT NULL::uuid, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions', 'pg_temp'
AS $function$
declare
  v_profile_id uuid;
  v_source_id uuid;
  v_cycle text;
  v_status text;
  v_agreement_id uuid;
  v_current_principal numeric;
  v_original_principal numeric;
  v_total_before numeric;
  v_target numeric := round(coalesce(p_target_principal,0)::numeric,2);
  v_reduction numeric;
  v_source_before numeric;
  v_source_after numeric;
  v_inst_id uuid;
  v_inst_count integer;
  v_principal_before numeric;
  v_scheduled_before numeric;
  v_amount_before numeric;
  v_value_before numeric;
  v_interest_before numeric;
  v_late_before numeric;
  v_paid_principal numeric;
  v_tx_id uuid := gen_random_uuid();
  v_existing public.transacoes%rowtype;
  v_operator_id uuid;
  v_is_service boolean := coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role';
  v_result jsonb;
begin
  if p_idempotency_key is null then
    raise exception 'Chave de idempotencia obrigatoria.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));

  perform private.ensure_contract_source(p_loan_id);
  select coalesce(c.profile_id,c.owner_id), c.source_id, upper(coalesce(c.billing_cycle,'')),
         upper(coalesce(c.status,'')), c.acordo_ativo_id, coalesce(c.principal,0),
         coalesce(c.original_principal,c.principal,0), coalesce(c.total_to_receive,c.principal,0)
  into v_profile_id,v_source_id,v_cycle,v_status,v_agreement_id,v_current_principal,
       v_original_principal,v_total_before
  from public.contratos c
  where c.id=p_loan_id
  for update;

  if not found then raise exception 'Contrato nao encontrado.'; end if;
  if p_profile_id is distinct from v_profile_id then
    raise exception 'Perfil informado nao corresponde ao contrato.';
  end if;
  if not private.financial_actor_can_access(v_profile_id) then
    raise exception 'Usuario sem permissao para ajustar este contrato.';
  end if;
  if v_cycle <> 'DAILY_FREE' then
    raise exception 'A reducao livre de capital por edicao esta disponivel apenas na Diaria Livre.';
  end if;
  if v_agreement_id is not null or v_status in ('EM_ACORDO','IN_AGREEMENT','RENEGOCIADO') then
    raise exception 'Contrato com acordo ativo deve ser ajustado pelo fluxo de renegociacao.';
  end if;
  if v_target <= 0 then
    raise exception 'O capital deve permanecer maior que zero.';
  end if;
  if v_target >= round(v_current_principal,2) - 0.005 then
    raise exception 'Informe um capital menor que o atual para esta correcao.';
  end if;

  select * into v_existing
  from public.transacoes
  where profile_id=v_profile_id
    and idempotency_key=p_idempotency_key::text
  order by created_at desc nulls last,id desc
  limit 1;

  if found then
    if v_existing.loan_id is distinct from p_loan_id
       or upper(coalesce(v_existing.type,'')) <> 'PRINCIPAL_CORRECTION_REDUCTION' then
      raise exception 'Chave de idempotencia ja utilizada por outra operacao.';
    end if;
    return coalesce(v_existing.meta->'result','{}'::jsonb)
      || jsonb_build_object('success',true,'idempotent_replay',true);
  end if;

  select count(*)::integer, min(id)
  into v_inst_count,v_inst_id
  from public.parcelas
  where loan_id=p_loan_id
    and upper(coalesce(status,'')) not in ('PAID','PAGO','QUITADO','QUITADA','FINALIZADO','CANCELADO','RENEGOCIADO')
    and coalesce(principal_remaining,0)+coalesce(interest_remaining,0)+coalesce(late_fee_accrued,0) > 0.005;

  if v_inst_count <> 1 or v_inst_id is null then
    raise exception 'A Diaria Livre precisa ter uma unica parcela aberta para reduzir o capital com seguranca.';
  end if;

  select coalesce(principal_remaining,0),coalesce(scheduled_principal,0),
         coalesce(amount,0),coalesce(valor_parcela,0),
         coalesce(interest_remaining,0),coalesce(late_fee_accrued,0),
         coalesce(paid_principal,0)
  into v_principal_before,v_scheduled_before,v_amount_before,v_value_before,
       v_interest_before,v_late_before,v_paid_principal
  from public.parcelas
  where id=v_inst_id and loan_id=p_loan_id
  for update;

  v_reduction := round(v_current_principal-v_target,2);

  if v_reduction > v_principal_before + 0.005 then
    raise exception 'O capital informado ficaria abaixo do principal ja recuperado. Use o fluxo de recebimento para valores pagos.';
  end if;

  if v_source_id is null then
    raise exception 'Contrato sem fonte de capital vinculada.';
  end if;

  select balance into v_source_before
  from public.fontes
  where id=v_source_id and profile_id=v_profile_id and archived_at is null
  for update;

  if not found then raise exception 'Fonte de capital do contrato nao encontrada.'; end if;

  v_operator_id := case when v_is_service then p_operator_id else private.financial_actor_profile_id() end;

  update public.fontes
  set balance=round(coalesce(balance,0)+v_reduction,2)
  where id=v_source_id;

  update public.contratos
  set principal=v_target,
      total_to_receive=greatest(0,round(v_total_before-v_reduction,2)),
      original_principal=v_original_principal
  where id=p_loan_id;

  update public.parcelas
  set principal_remaining=greatest(0,round(v_principal_before-v_reduction,2)),
      scheduled_principal=greatest(0,round(v_scheduled_before-v_reduction,2)),
      amount=greatest(0,round(v_amount_before-v_reduction,2)),
      valor_parcela=greatest(0,round(v_value_before-v_reduction,2)),
      logs=coalesce(logs,'[]'::jsonb)||jsonb_build_array(jsonb_build_object(
        'at',now(),'type','PRINCIPAL_CORRECTION_REDUCTION','amount',v_reduction,
        'principal_before',v_current_principal,'principal_after',v_target,'operator_id',v_operator_id
      ))
  where id=v_inst_id;

  select balance into v_source_after from public.fontes where id=v_source_id;

  v_result:=jsonb_build_object(
    'success',true,
    'transaction_id',v_tx_id,
    'idempotency_key',p_idempotency_key,
    'amount_reduced',v_reduction,
    'contract_principal_before',round(v_current_principal,2),
    'contract_principal_after',v_target,
    'installment_principal_before',round(v_principal_before,2),
    'installment_principal_after',greatest(0,round(v_principal_before-v_reduction,2)),
    'source_balance_before',v_source_before,
    'source_balance_after',v_source_after,
    'idempotent_replay',false
  );

  insert into public.transacoes(
    id,profile_id,loan_id,installment_id,source_id,date,type,amount,
    principal_delta,interest_delta,late_fee_delta,notes,category,
    idempotency_key,operator_id,payment_type,meta
  ) values (
    v_tx_id,v_profile_id,p_loan_id,v_inst_id,v_source_id,now(),
    'PRINCIPAL_CORRECTION_REDUCTION',0,-v_reduction,0,0,
    coalesce(nullif(trim(p_reason),''),'Reducao de capital pela edicao da Diaria Livre'),
    'CORRECAO',p_idempotency_key::text,v_operator_id,'CORRECAO',
    jsonb_build_object(
      'engine','PRINCIPAL_CORRECTION_V1',
      'before',jsonb_build_object(
        'source_balance',v_source_before,
        'contract_principal',v_current_principal,
        'contract_total_to_receive',v_total_before,
        'installment_principal',v_principal_before,
        'installment_scheduled_principal',v_scheduled_before,
        'installment_amount',v_amount_before,
        'installment_value',v_value_before,
        'interest_remaining',v_interest_before,
        'late_fee_accrued',v_late_before,
        'paid_principal',v_paid_principal
      ),
      'after',jsonb_build_object(
        'source_balance',v_source_after,
        'contract_principal',v_target,
        'contract_total_to_receive',greatest(0,round(v_total_before-v_reduction,2)),
        'installment_principal',greatest(0,round(v_principal_before-v_reduction,2)),
        'installment_scheduled_principal',greatest(0,round(v_scheduled_before-v_reduction,2)),
        'installment_amount',greatest(0,round(v_amount_before-v_reduction,2)),
        'installment_value',greatest(0,round(v_value_before-v_reduction,2))
      ),
      'result',v_result
    )
  );

  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.process_payment_v3_selective(p_idempotency_key uuid, p_loan_id uuid, p_installment_id uuid, p_profile_id uuid, p_operator_id uuid, p_principal_paid numeric, p_interest_paid numeric, p_late_fee_paid numeric, p_late_fee_forgiven numeric, p_interest_forgiven numeric, p_payment_date date, p_capitalize_remaining boolean, p_source_id uuid, p_caixa_livre_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_total_paid numeric;
  v_profit_total numeric;
  v_open_total numeric;
  v_remaining_total numeric;
  v_profit_source_id uuid;
  v_base_key text;
  v_cycle text;
  v_capital_only boolean;
  v_principal_open numeric;
  v_interest_open numeric;
  v_late_fee_open numeric;
  v_principal_paid numeric;
  v_interest_paid numeric;
  v_late_fee_paid numeric;
  v_interest_forgiven numeric;
  v_late_fee_forgiven numeric;
BEGIN
  PERFORM private.ensure_contract_source(p_loan_id);
  p_source_id := coalesce(p_source_id, (SELECT c.source_id FROM public.contratos c WHERE c.id = p_loan_id));
  v_base_key := p_idempotency_key::text;

  IF EXISTS (
    SELECT 1
    FROM public.transacoes
    WHERE idempotency_key IN (v_base_key, v_base_key || '_lucro')
  ) THEN
    RETURN;
  END IF;

  SELECT
    greatest(COALESCE(p.principal_remaining, 0), 0),
    greatest(COALESCE(p.interest_remaining, 0), 0),
    greatest(COALESCE(p.late_fee_accrued, 0), 0),
    upper(COALESCE(c.billing_cycle, 'MONTHLY')),
    COALESCE(c.capital_only_recovery, false)
  INTO
    v_principal_open,
    v_interest_open,
    v_late_fee_open,
    v_cycle,
    v_capital_only
  FROM public.parcelas p
  JOIN public.contratos c ON c.id = p.loan_id
  WHERE p.id = p_installment_id
    AND p.loan_id = p_loan_id
  FOR UPDATE OF p;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parcela nao encontrada.';
  END IF;

  v_open_total := round(v_principal_open + v_interest_open + v_late_fee_open, 2);

  IF v_open_total <= 0.05 THEN
    UPDATE public.parcelas
    SET status = 'PAID',
        principal_remaining = 0,
        interest_remaining = 0,
        late_fee_accrued = 0,
        paid_date = COALESCE(paid_date, p_payment_date)
    WHERE id = p_installment_id
      AND loan_id = p_loan_id;

    IF NOT EXISTS (
      SELECT 1
      FROM public.parcelas
      WHERE loan_id = p_loan_id
        AND upper(COALESCE(status, '')) NOT IN ('RENEGOCIADO', 'CANCELADO')
        AND (COALESCE(principal_remaining, 0) + COALESCE(interest_remaining, 0) + COALESCE(late_fee_accrued, 0)) > 0.05
    ) THEN
      UPDATE public.contratos SET status = 'PAID' WHERE id = p_loan_id;
    END IF;
    RETURN;
  END IF;

  -- O principal nunca pode ser creditado acima do principal ainda aberto.
  v_principal_paid := least(greatest(COALESCE(p_principal_paid, 0), 0), v_principal_open);
  v_interest_paid := greatest(COALESCE(p_interest_paid, 0), 0);
  v_late_fee_paid := greatest(COALESCE(p_late_fee_paid, 0), 0);
  v_interest_forgiven := greatest(COALESCE(p_interest_forgiven, 0), 0);
  v_late_fee_forgiven := greatest(COALESCE(p_late_fee_forgiven, 0), 0);

  -- Parcelado/Prazo Fixo possuem juros contratuais definidos por parcela; nao existe compra de ciclos extras.
  IF v_cycle IN ('INSTALLMENT_FIXED', 'DAILY_FIXED_TERM') THEN
    v_interest_paid := least(v_interest_paid, v_interest_open);
    v_interest_forgiven := least(
      v_interest_forgiven,
      greatest(v_interest_open - v_interest_paid, 0)
    );
  END IF;

  -- Somente Capital e uma trava de recuperacao: nenhum lucro/encargo pode entrar por chamada antiga ou offline.
  IF v_capital_only THEN
    v_interest_paid := 0;
    v_late_fee_paid := 0;
    v_interest_forgiven := v_interest_open;
    v_late_fee_forgiven := v_late_fee_open;
  END IF;

  v_total_paid := round(v_principal_paid + v_interest_paid + v_late_fee_paid, 2);
  v_profit_total := round(v_interest_paid + v_late_fee_paid, 2);

  UPDATE public.parcelas
  SET
    principal_remaining = greatest(0, COALESCE(principal_remaining, 0) - v_principal_paid),
    interest_remaining = greatest(0, COALESCE(interest_remaining, 0) - v_interest_paid - v_interest_forgiven),
    late_fee_accrued = greatest(0, COALESCE(late_fee_accrued, 0) - v_late_fee_paid - v_late_fee_forgiven),
    paid_principal = COALESCE(paid_principal, 0) + v_principal_paid,
    paid_interest = COALESCE(paid_interest, 0) + v_interest_paid,
    paid_late_fee = COALESCE(paid_late_fee, 0) + v_late_fee_paid,
    paid_total = COALESCE(paid_total, 0) + v_total_paid,
    paid_date = CASE WHEN v_total_paid > 0 THEN p_payment_date ELSE paid_date END
  WHERE id = p_installment_id
    AND loan_id = p_loan_id;

  SELECT COALESCE(principal_remaining, 0) + COALESCE(interest_remaining, 0) + COALESCE(late_fee_accrued, 0)
  INTO v_remaining_total
  FROM public.parcelas
  WHERE id = p_installment_id;

  UPDATE public.parcelas
  SET status = CASE WHEN v_remaining_total <= 0.05 THEN 'PAID' ELSE 'PARTIAL' END
  WHERE id = p_installment_id;

  IF v_principal_paid > 0 THEN
    UPDATE public.fontes
    SET balance = COALESCE(balance, 0) + v_principal_paid
    WHERE id = p_source_id;

    INSERT INTO public.transacoes (
      id, profile_id, loan_id, installment_id, source_id, type, amount,
      principal_delta, interest_delta, late_fee_delta, date,
      notes, category, idempotency_key, operator_id
    ) VALUES (
      gen_random_uuid(), p_profile_id, p_loan_id, p_installment_id, p_source_id,
      'PAYMENT', v_principal_paid,
      v_principal_paid, 0, 0, p_payment_date,
      'Retorno de Capital (Principal)', 'PAGAMENTO', v_base_key, p_operator_id
    );
  END IF;

  IF v_profit_total > 0 THEN
    v_profit_source_id := p_caixa_livre_id;

    IF v_profit_source_id IS NULL THEN
      SELECT id
      INTO v_profit_source_id
      FROM public.fontes
      WHERE profile_id = p_profile_id
        AND (
          lower(COALESCE(name, '')) LIKE '%caixa livre%'
          OR lower(COALESCE(name, '')) LIKE '%lucro%'
          OR lower(COALESCE(name, '')) LIKE '%disponivel%'
        )
      LIMIT 1;
    END IF;

    IF v_profit_source_id IS NOT NULL THEN
      UPDATE public.fontes
      SET balance = COALESCE(balance, 0) + v_profit_total
      WHERE id = v_profit_source_id;

      INSERT INTO public.transacoes (
        id, profile_id, loan_id, installment_id, source_id, type, amount,
        principal_delta, interest_delta, late_fee_delta, date,
        notes, category, idempotency_key, operator_id
      ) VALUES (
        gen_random_uuid(), p_profile_id, p_loan_id, p_installment_id, v_profit_source_id,
        'PAYMENT', v_profit_total,
        0, v_interest_paid, v_late_fee_paid, p_payment_date,
        'Recebimento de Lucro (Juros/Mora)', 'LUCRO', v_base_key || '_lucro', p_operator_id
      );
    ELSE
      UPDATE public.perfis
      SET interest_balance = COALESCE(interest_balance, 0) + v_profit_total
      WHERE id = p_profile_id;

      INSERT INTO public.transacoes (
        id, profile_id, loan_id, installment_id, type, amount,
        principal_delta, interest_delta, late_fee_delta, date,
        notes, category, idempotency_key, operator_id
      ) VALUES (
        gen_random_uuid(), p_profile_id, p_loan_id, p_installment_id,
        'PAYMENT', v_profit_total,
        0, v_interest_paid, v_late_fee_paid, p_payment_date,
        'Recebimento de Lucro (Saldo Perfil)', 'LUCRO', v_base_key || '_lucro', p_operator_id
      );
    END IF;
  END IF;

  IF p_capitalize_remaining AND v_remaining_total > 0.05 THEN
    UPDATE public.parcelas
    SET
      principal_remaining = COALESCE(principal_remaining, 0) + COALESCE(interest_remaining, 0) + COALESCE(late_fee_accrued, 0),
      interest_remaining = 0,
      late_fee_accrued = 0
    WHERE id = p_installment_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.parcelas
    WHERE loan_id = p_loan_id
      AND upper(COALESCE(status, '')) NOT IN ('RENEGOCIADO', 'CANCELADO')
      AND (COALESCE(principal_remaining, 0) + COALESCE(interest_remaining, 0) + COALESCE(late_fee_accrued, 0)) > 0.05
  ) THEN
    UPDATE public.contratos SET status = 'PAID' WHERE id = p_loan_id;
  ELSE
    UPDATE public.contratos
    SET status = CASE WHEN upper(COALESCE(status, '')) = 'PAID' THEN 'ATIVO' ELSE status END
    WHERE id = p_loan_id;
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.preview_financial_operation_v4(p_loan_id uuid, p_installment_id uuid, p_operation_type text, p_amount_received numeric, p_payment_method text DEFAULT 'OTHER'::text, p_payment_date date DEFAULT CURRENT_DATE, p_competence_date date DEFAULT NULL::date, p_forgiveness_mode text DEFAULT 'NONE'::text, p_requested_late_fee_forgiven numeric DEFAULT 0, p_manual_due_date date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions', 'pg_temp'
AS $function$
declare
  v_profile_id uuid;
  v_auto_renewal boolean := false;
  v_scheduled_before numeric;
  v_count_before integer;
  v_cycle text;
  v_cycle_days integer;
  v_collection_days_mode text;
  v_legacy_skip_weekends boolean;
  v_contract_status text;
  v_contract_next_due_date date;
  v_source_id uuid;
  v_operation text := upper(trim(coalesce(p_operation_type, 'KEEP_PENDING')));
  v_forgiveness text := upper(trim(coalesce(p_forgiveness_mode, 'NONE')));
  v_method text;
  v_due record;
  v_due_date_before date;
  v_due_date_after date;
  v_status_before text;
  v_status_after text;
  v_paid_total_before numeric;
  v_paid_principal_before numeric;
  v_paid_interest_before numeric;
  v_paid_late_fee_before numeric;
  v_paid_date_before timestamptz;
  v_last_payment_date_before timestamptz;
  v_principal_before numeric;
  v_interest_before numeric;
  v_late_fee_before numeric;
  v_amount numeric := round(coalesce(p_amount_received, 0)::numeric, 2);
  v_remaining numeric;
  v_principal_paid numeric := 0;
  v_interest_paid numeric := 0;
  v_late_fee_paid numeric := 0;
  v_principal_forgiven numeric := 0;
  v_interest_forgiven numeric := 0;
  v_late_fee_forgiven numeric := 0;
  v_capitalized numeric := 0;
  v_principal_after numeric;
  v_interest_after numeric;
  v_late_fee_after numeric;
  v_total_before numeric;
  v_total_after numeric;
  v_competence_date date := coalesce(p_competence_date, p_payment_date, current_date);
begin
  if p_loan_id is null or p_installment_id is null then
    raise exception 'Contrato e parcela sao obrigatorios.';
  end if;

  if v_operation in ('FULL', 'CUSTOM', 'PAYMENT') then
    v_operation := 'KEEP_PENDING';
  end if;

  if v_operation not in ('KEEP_PENDING', 'RENEW_KEEP_PENDING', 'CAPITALIZE', 'SETTLE', 'PRINCIPAL_REDUCTION') then
    raise exception 'Operacao financeira nao suportada: %.', p_operation_type;
  end if;

  if v_amount <= 0 then
    raise exception 'O valor recebido deve ser maior que zero.';
  end if;

  if p_payment_date is null then
    raise exception 'Data do pagamento obrigatoria.';
  end if;

  if v_forgiveness not in ('NONE', 'FINE_ONLY', 'MORA_ONLY', 'FINE_AND_MORA', 'TOTAL_CHARGES', 'CAPITAL_ONLY', 'INTEREST_ONLY', 'BOTH') then
    raise exception 'Modo de perdao nao suportado: %.', p_forgiveness_mode;
  end if;

  v_method := private.normalize_payment_method_v4(p_payment_method);

  select
    coalesce(c.profile_id, c.owner_id),
    upper(coalesce(c.billing_cycle, 'MONTHLY')),
    c.policies_snapshot ->> 'collectionDaysMode',
    coalesce(c.skip_weekends, false),
    c.status,
    c.next_due_date,
    c.source_id,
    coalesce(i.data_vencimento, i.due_date),
    coalesce(i.status, 'PENDING'),
    coalesce(i.paid_total, 0),
    coalesce(i.paid_principal, 0),
    coalesce(i.paid_interest, 0),
    coalesce(i.paid_late_fee, 0),
    i.paid_date,
    i.last_payment_date
  into
    v_profile_id, v_cycle, v_collection_days_mode, v_legacy_skip_weekends,
    v_contract_status, v_contract_next_due_date, v_source_id,
    v_due_date_before, v_status_before, v_paid_total_before,
    v_paid_principal_before, v_paid_interest_before, v_paid_late_fee_before,
    v_paid_date_before, v_last_payment_date_before
  from public.contratos c
  join public.parcelas i on i.loan_id = c.id
  where c.id = p_loan_id
    and i.id = p_installment_id;

  if not found then
    raise exception 'Contrato ou parcela nao encontrado.';
  end if;

  v_collection_days_mode := upper(coalesce(
    nullif(trim(v_collection_days_mode), ''),
    case when v_legacy_skip_weekends then 'SKIP_WEEKEND' else 'ALL_DAYS' end
  ));
  if v_collection_days_mode not in ('ALL_DAYS', 'SKIP_SUNDAY', 'SKIP_WEEKEND') then
    v_collection_days_mode := 'ALL_DAYS';
  end if;

  if not private.financial_actor_can_access(v_profile_id) then
    raise exception 'Usuario sem permissao para operar este perfil.';
  end if;

  if v_source_id is null and not exists (select 1 from public.contratos where id = p_loan_id and funding_origin_kind in ('ACCOUNT', 'CARD')) then
    raise exception 'Contrato sem fonte de capital vinculada.';
  end if;

  select * into v_due
  from public.prepare_installment_for_online_payment(
    p_loan_id,
    p_installment_id,
    p_payment_date
  );

  v_principal_before := round(greatest(coalesce(v_due.principal_due, 0), 0)::numeric, 2);
  v_interest_before := round(greatest(coalesce(v_due.interest_due, 0), 0)::numeric, 2);
  v_late_fee_before := round(greatest(coalesce(v_due.late_fee_due, 0), 0)::numeric, 2);
  v_total_before := round(v_principal_before + v_interest_before + v_late_fee_before, 2);

  if v_total_before <= 0.05 then
    raise exception 'Parcela sem saldo aberto para recebimento.';
  end if;

  if v_amount > v_total_before + 0.05 then
    raise exception 'Pagamento excedente exige decisao explicita; recebido %, saldo %.', v_amount, v_total_before;
  end if;

  if v_forgiveness in ('CAPITAL_ONLY', 'TOTAL_CHARGES') then
    v_interest_forgiven := v_interest_before;
    v_late_fee_forgiven := v_late_fee_before;
  elsif v_forgiveness in ('FINE_ONLY', 'MORA_ONLY', 'FINE_AND_MORA', 'INTEREST_ONLY', 'BOTH') then
    v_late_fee_forgiven := least(
      greatest(round(coalesce(p_requested_late_fee_forgiven, 0)::numeric, 2), 0),
      v_late_fee_before
    );
  end if;

  if v_operation = 'PRINCIPAL_REDUCTION' then
    if v_amount > v_principal_before + 0.05 then
      raise exception 'O abatimento nao pode superar o capital em aberto.';
    end if;

    v_principal_paid := least(v_amount, v_principal_before);
    v_interest_paid := 0;
    v_late_fee_paid := 0;

    v_principal_after := greatest(v_principal_before - v_principal_paid, 0);
    v_interest_after := greatest(v_interest_before - v_interest_forgiven, 0);
    v_late_fee_after := greatest(v_late_fee_before - v_late_fee_forgiven, 0);
  else
    v_remaining := v_amount;
    v_interest_paid := least(v_remaining, greatest(v_interest_before - v_interest_forgiven, 0));
    v_remaining := round(v_remaining - v_interest_paid, 2);
    v_late_fee_paid := least(v_remaining, greatest(v_late_fee_before - v_late_fee_forgiven, 0));
    v_remaining := round(v_remaining - v_late_fee_paid, 2);
    v_principal_paid := least(v_remaining, v_principal_before);
    v_remaining := round(v_remaining - v_principal_paid, 2);

    if v_remaining > 0.05 then
      raise exception 'Valor recebido nao pode ser distribuido com seguranca. Excedente: %.', v_remaining;
    end if;

    v_principal_after := greatest(v_principal_before - v_principal_paid, 0);
    v_interest_after := greatest(v_interest_before - v_interest_paid - v_interest_forgiven, 0);
    v_late_fee_after := greatest(v_late_fee_before - v_late_fee_paid - v_late_fee_forgiven, 0);
  end if;

  if v_operation = 'SETTLE' then
    v_principal_forgiven := v_principal_after;
    v_interest_forgiven := round(v_interest_forgiven + v_interest_after, 2);
    v_late_fee_forgiven := round(v_late_fee_forgiven + v_late_fee_after, 2);
    v_principal_after := 0;
    v_interest_after := 0;
    v_late_fee_after := 0;
  elsif v_operation = 'CAPITALIZE' then
    v_capitalized := round(v_interest_after + v_late_fee_after, 2);
    v_principal_after := round(v_principal_after + v_capitalized, 2);
    v_interest_after := 0;
    v_late_fee_after := 0;
  end if;

  v_total_after := round(v_principal_after + v_interest_after + v_late_fee_after, 2);
  v_due_date_after := v_due_date_before;

  if v_operation = 'RENEW_KEEP_PENDING' and v_total_after > 0.05 then
    if v_cycle not in ('MONTHLY', 'BIWEEKLY', 'WEEKLY', 'DAILY', 'DAILY_FREE', 'DAILY_FIXED_TERM', 'GIRO', 'REVOLVING') then
      raise exception 'Avanco de ciclo nao permitido para a modalidade %.', v_cycle;
    end if;

    if p_manual_due_date is not null then
      v_due_date_after := p_manual_due_date;
    elsif v_cycle in ('DAILY', 'DAILY_FREE') then
      v_due_date_after := private.add_collection_days(v_due_date_before, 1, v_collection_days_mode);
    elsif v_cycle = 'DAILY_FIXED_TERM' then
      raise exception 'A modalidade diaria com prazo exige o proximo vencimento informado.';
    else
      v_cycle_days := case
        when v_cycle = 'WEEKLY' then 7
        when v_cycle = 'BIWEEKLY' then 15
        else 30
      end;
      v_due_date_after := v_due_date_before + v_cycle_days;
      if v_cycle = 'WEEKLY' then
        v_due_date_after := private.adjust_collection_due_date(v_due_date_after, v_collection_days_mode);
      end if;
    end if;
    if v_due_date_after <= v_due_date_before then
      raise exception 'O novo vencimento deve ser posterior ao vencimento atual.';
    end if;
  elsif p_manual_due_date is not null and p_manual_due_date <> v_due_date_before then
    raise exception 'Mudanca manual de vencimento exige a operacao RENEW_KEEP_PENDING.';
  end if;

  select coalesce(i.scheduled_interest,0),coalesce(i.renewal_count,0) into v_scheduled_before,v_count_before from public.parcelas i where i.id=p_installment_id and i.loan_id=p_loan_id;
  if v_operation in ('KEEP_PENDING','RENEW_KEEP_PENDING') and v_cycle in ('MONTHLY','GIRO','REVOLVING','MENSAL')
    and v_principal_after > 0.05 and v_interest_paid > 0 and v_interest_after <= 0.005 and v_interest_forgiven <= 0.005
    and exists (select 1 from public.contratos c where c.id=p_loan_id and not coalesce(c.capital_only_recovery,false) and not coalesce(c.interest_free_installment,false) and not coalesce(c.is_archived,false) and c.acordo_ativo_id is null and not exists (select 1 from public.parcelas i where i.loan_id=c.id and i.id<>p_installment_id))
  then
    select round(v_principal_after * greatest(coalesce(c.interest_rate,0),0)/100,2) into v_interest_after from public.contratos c where c.id=p_loan_id;
    v_due_date_after := coalesce(p_manual_due_date,greatest(v_due_date_before,p_payment_date+30));
    v_total_after := round(v_principal_after+v_interest_after+v_late_fee_after,2);
    v_auto_renewal := true;
  end if;
  v_status_after := case when v_total_after <= 0.05 then 'PAID' when v_auto_renewal then 'PENDING' else 'PARTIAL' end;

  return jsonb_build_object(
    'success', true,
    'operation_type', v_operation,
    'profile_id', v_profile_id,
    'loan_id', p_loan_id,
    'installment_id', p_installment_id,
    -- Em origem direta a prévia não depende da materialização do Capital padrão (a execução compara o JSON inteiro).
    'source_id', case when exists (select 1 from public.contratos where id = p_loan_id and funding_origin_kind in ('ACCOUNT', 'CARD')) then null else v_source_id end,
    'payment_method', v_method,
    'payment_date', p_payment_date,
    'competence_date', v_competence_date,
    'amount_received', v_amount,
    'principal_paid', round(v_principal_paid, 2),
    'interest_paid', round(v_interest_paid, 2),
    'late_fee_paid', round(v_late_fee_paid, 2),
    'principal_forgiven', round(v_principal_forgiven, 2),
    'interest_forgiven', round(v_interest_forgiven, 2),
    'late_fee_forgiven', round(v_late_fee_forgiven, 2),
    'amount_capitalized', round(v_capitalized, 2),
    'before', jsonb_build_object(
      'principal', v_principal_before,
      'interest', v_interest_before,
      'late_fee', v_late_fee_before,
      'total', v_total_before,
      'due_date', v_due_date_before,
      'installment_status', v_status_before,
      'contract_status', v_contract_status,
      'contract_next_due_date', v_contract_next_due_date,
      'paid_total', v_paid_total_before,
      'paid_principal', v_paid_principal_before,
      'paid_interest', v_paid_interest_before,
      'paid_late_fee', v_paid_late_fee_before,
      'paid_date', v_paid_date_before,
      'last_payment_date', v_last_payment_date_before,
      'scheduled_interest', v_scheduled_before,
      'renewal_count', v_count_before
    ),
    'after', jsonb_build_object(
      'principal', round(v_principal_after, 2),
      'interest', round(v_interest_after, 2),
      'late_fee', round(v_late_fee_after, 2),
      'total', v_total_after,
      'due_date', v_due_date_after,
      'installment_status', v_status_after,
      'automatic_cycle_renewal', v_auto_renewal,
      'scheduled_interest', case when v_auto_renewal then v_interest_after else v_scheduled_before end,
      'renewal_count', v_count_before + case when v_auto_renewal then 1 else 0 end
    )
  );
end;
$function$;
notify pgrst, 'reload schema';
