CREATE OR REPLACE FUNCTION public.process_lend_more_atomic(p_idempotency_key uuid, p_loan_id uuid, p_installment_id uuid, p_profile_id uuid, p_operator_id uuid, p_source_id uuid, p_amount numeric, p_notes text DEFAULT NULL::text, p_operation_type text DEFAULT 'LEND_MORE'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions', 'pg_temp'
AS $function$
declare
  v_profile_id uuid;
  v_contract_source_id uuid;
  v_operation_type text := upper(trim(coalesce(p_operation_type, 'LEND_MORE')));
  v_amount numeric := round(coalesce(p_amount, 0)::numeric, 2);
  v_existing public.transacoes%rowtype;
  v_source_before numeric;
  v_source_after numeric;
  v_contract_principal_before numeric;
  v_contract_total_before numeric;
  v_installment_principal_before numeric;
  v_installment_scheduled_before numeric;
  v_installment_amount_before numeric;
  v_installment_value_before numeric;
  v_installment_status text;
  v_transaction_id uuid := gen_random_uuid();
  v_installment_id uuid := p_installment_id;
  v_result jsonb;
  v_is_service boolean := coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role';
  v_operator_id uuid;
begin
  if p_idempotency_key is null then
    raise exception 'Chave de idempotencia obrigatoria.';
  end if;
  if v_amount <= 0 then
    raise exception 'O valor do aporte deve ser maior que zero.';
  end if;
  if v_operation_type not in ('LEND_MORE', 'NOVO_APORTE') then
    raise exception 'Tipo de aporte nao suportado: %.', p_operation_type;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));

  select coalesce(c.profile_id, c.owner_id), c.source_id,
         coalesce(c.principal, 0), coalesce(c.total_to_receive, 0)
  into v_profile_id, v_contract_source_id,
       v_contract_principal_before, v_contract_total_before
  from public.contratos c
  where c.id = p_loan_id
  for update;

  if not found then
    raise exception 'Contrato nao encontrado.';
  end if;
  if p_profile_id is distinct from v_profile_id then
    raise exception 'Perfil informado nao corresponde ao contrato.';
  end if;
  if not private.financial_actor_can_access(v_profile_id) then
    raise exception 'Usuario sem permissao para operar este perfil.';
  end if;
  v_operator_id := case when v_is_service then p_operator_id else private.financial_actor_profile_id() end;

  select * into v_existing
  from public.transacoes
  where profile_id = v_profile_id
    and idempotency_key = p_idempotency_key::text
  order by created_at desc nulls last, id desc
  limit 1;

  if found then
    if v_existing.loan_id is distinct from p_loan_id
       or (p_installment_id is not null and v_existing.installment_id is distinct from p_installment_id)
       or round(coalesce(v_existing.amount, 0)::numeric, 2) <> v_amount
       or upper(coalesce(v_existing.type, '')) <> v_operation_type then
      raise exception 'Chave de idempotencia ja utilizada por outra operacao.';
    end if;
    return coalesce(v_existing.meta -> 'result', '{}'::jsonb)
      || jsonb_build_object('success', true, 'idempotent_replay', true);
  end if;

  if p_source_id is null then
    p_source_id := v_contract_source_id;
  end if;
  if p_source_id is null then
    raise exception 'Fonte de capital obrigatoria.';
  end if;

  select balance into v_source_before
  from public.fontes
  where id = p_source_id
    and profile_id = v_profile_id
    and archived_at is null
  for update;

  if not found then
    raise exception 'Fonte de capital nao pertence ao perfil ou esta arquivada.';
  end if;
  -- Saldo negativo na fonte registra a saida real de capital (regra existente desde outubro).

  if v_installment_id is null then
    select id into v_installment_id
    from public.parcelas
    where loan_id = p_loan_id
      and upper(coalesce(status, '')) not in ('PAID', 'PAGO', 'QUITADO', 'QUITADA', 'CANCELADO', 'RENEGOCIADO')
    order by coalesce(data_vencimento, due_date) asc nulls last, numero_parcela asc nulls last, id
    limit 1;
  end if;

  select coalesce(principal_remaining, 0), coalesce(scheduled_principal, 0),
         coalesce(amount, 0), coalesce(valor_parcela, 0), coalesce(status, 'PENDING')
  into v_installment_principal_before, v_installment_scheduled_before,
       v_installment_amount_before, v_installment_value_before, v_installment_status
  from public.parcelas
  where id = v_installment_id
    and loan_id = p_loan_id
  for update;

  if not found then
    raise exception 'Parcela alvo nao encontrada.';
  end if;
  if upper(v_installment_status) in ('PAID', 'PAGO', 'QUITADO', 'QUITADA', 'CANCELADO', 'RENEGOCIADO') then
    raise exception 'Aporte bloqueado para parcela finalizada.';
  end if;

  update public.fontes
  set balance = round(coalesce(balance, 0) - v_amount, 2)
  where id = p_source_id;

  update public.contratos
  set principal = round(coalesce(principal, 0) + v_amount, 2),
      total_to_receive = round(coalesce(total_to_receive, 0) + v_amount, 2)
  where id = p_loan_id;

  update public.parcelas
  set principal_remaining = round(coalesce(principal_remaining, 0) + v_amount, 2),
      scheduled_principal = round(coalesce(scheduled_principal, 0) + v_amount, 2),
      amount = round(coalesce(amount, 0) + v_amount, 2),
      valor_parcela = round(coalesce(valor_parcela, 0) + v_amount, 2)
  where id = v_installment_id;

  select balance into v_source_after from public.fontes where id = p_source_id;

  v_result := jsonb_build_object(
    'success', true,
    'transaction_id', v_transaction_id,
    'idempotency_key', p_idempotency_key,
    'operation_type', v_operation_type,
    'amount', v_amount,
    'source_balance_before', v_source_before,
    'source_balance_after', v_source_after,
    'contract_principal_before', v_contract_principal_before,
    'contract_principal_after', round(v_contract_principal_before + v_amount, 2),
    'installment_principal_before', v_installment_principal_before,
    'installment_principal_after', round(v_installment_principal_before + v_amount, 2),
    'idempotent_replay', false
  );

  insert into public.transacoes (
    id, profile_id, loan_id, installment_id, source_id, date, type, amount,
    principal_delta, interest_delta, late_fee_delta, notes, category,
    idempotency_key, operator_id, payment_type, meta
  ) values (
    v_transaction_id, v_profile_id, p_loan_id, v_installment_id, p_source_id, now(),
    v_operation_type, v_amount, v_amount, 0, 0,
    coalesce(nullif(trim(p_notes), ''), 'Novo aporte de capital'), 'INVESTIMENTO',
    p_idempotency_key::text, v_operator_id, 'APORTE',
    jsonb_build_object(
      'engine', 'CAPITAL_ADVANCE_V4',
      'before', jsonb_build_object(
        'source_balance', v_source_before,
        'contract_principal', v_contract_principal_before,
        'contract_total_to_receive', v_contract_total_before,
        'installment_principal', v_installment_principal_before,
        'installment_scheduled_principal', v_installment_scheduled_before,
        'installment_amount', v_installment_amount_before,
        'installment_value', v_installment_value_before
      ),
      'after', jsonb_build_object(
        'source_balance', v_source_after,
        'contract_principal', round(v_contract_principal_before + v_amount, 2),
        'contract_total_to_receive', round(v_contract_total_before + v_amount, 2),
        'installment_principal', round(v_installment_principal_before + v_amount, 2),
        'installment_scheduled_principal', round(v_installment_scheduled_before + v_amount, 2),
        'installment_amount', round(v_installment_amount_before + v_amount, 2),
        'installment_value', round(v_installment_value_before + v_amount, 2)
      ),
      'result', v_result
    )
  );

  return v_result;
end;
$function$;

-- Migration: 20261014210000_contract_principal_reduction_v1.sql
-- Abatimento e redução auditável de capital para todas as modalidades na edição de contratos.
-- Retorna o capital abatido para a fonte, reconcilia parcelas e contratos, e registra no ledger (transações).

create or replace function public.process_contract_principal_reduction_v1(
  p_idempotency_key uuid,
  p_loan_id uuid,
  p_profile_id uuid,
  p_target_principal numeric,
  p_operator_id uuid default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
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

  if v_target <= 0 then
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
$$;

revoke all on function public.process_contract_principal_reduction_v1(uuid, uuid, uuid, numeric, uuid, text) from public, anon;
grant execute on function public.process_contract_principal_reduction_v1(uuid, uuid, uuid, numeric, uuid, text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.reverse_capital_advance_v4(p_original_idempotency_key uuid, p_reversal_idempotency_key uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions', 'pg_temp'
AS $function$
declare
  v_original public.transacoes%rowtype;
  v_existing public.transacoes%rowtype;
  v_before jsonb;
  v_after jsonb;
  v_amount numeric;
  v_current_contract_principal numeric;
  v_current_contract_total numeric;
  v_current_installment_principal numeric;
  v_current_installment_scheduled numeric;
  v_current_installment_amount numeric;
  v_current_installment_value numeric;
  v_reversal_id uuid := gen_random_uuid();
  v_result jsonb;
begin
  if p_original_idempotency_key is null or p_reversal_idempotency_key is null then
    raise exception 'Chaves do aporte e do estorno sao obrigatorias.';
  end if;
  if nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'Motivo do estorno obrigatorio.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_original_idempotency_key::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(p_reversal_idempotency_key::text, 0));

  select * into v_original
  from public.transacoes
  where idempotency_key = p_original_idempotency_key::text
    and upper(coalesce(type, '')) in ('LEND_MORE', 'NOVO_APORTE')
    and coalesce(meta ->> 'engine', '') = 'CAPITAL_ADVANCE_V4'
  order by created_at desc nulls last, id desc
  limit 1
  for update;

  if not found then
    raise exception 'Aporte V4 nao encontrado. Operacoes legadas exigem reconciliacao manual.';
  end if;
  if not private.financial_actor_can_access(v_original.profile_id) then
    raise exception 'Usuario sem permissao para estornar este aporte.';
  end if;

  select * into v_existing
  from public.transacoes
  where profile_id = v_original.profile_id
    and idempotency_key = p_reversal_idempotency_key::text
  limit 1;
  if found then
    if v_existing.reversed_of_transaction_id is distinct from v_original.id
       or upper(coalesce(v_existing.type, '')) <> 'REVERSAL' then
      raise exception 'Chave de idempotencia do estorno ja utilizada por outra operacao.';
    end if;
    return coalesce(v_existing.meta -> 'result', '{}'::jsonb)
      || jsonb_build_object('success', true, 'idempotent_replay', true);
  end if;

  if exists (
    select 1 from public.transacoes t
    where t.reversed_of_transaction_id = v_original.id
       or t.original_tx_id = v_original.id
  ) then
    raise exception 'Aporte ja estornado.';
  end if;
  if exists (
    select 1 from public.transacoes later
    where later.installment_id = v_original.installment_id
      and coalesce(later.created_at, later.date) > coalesce(v_original.created_at, v_original.date)
      and later.id <> v_original.id
  ) then
    raise exception 'Existem operacoes posteriores na parcela. Estorno bloqueado.';
  end if;

  perform 1 from public.fontes where id = v_original.source_id and profile_id = v_original.profile_id for update;
  if not found then raise exception 'Fonte do aporte nao encontrada.'; end if;

  select coalesce(principal, 0), coalesce(total_to_receive, 0)
  into v_current_contract_principal, v_current_contract_total
  from public.contratos
  where id = v_original.loan_id
  for update;
  if not found then raise exception 'Contrato do aporte nao encontrado.'; end if;

  select coalesce(principal_remaining, 0), coalesce(scheduled_principal, 0),
         coalesce(amount, 0), coalesce(valor_parcela, 0)
  into v_current_installment_principal, v_current_installment_scheduled,
       v_current_installment_amount, v_current_installment_value
  from public.parcelas
  where id = v_original.installment_id
    and loan_id = v_original.loan_id
  for update;
  if not found then raise exception 'Parcela do aporte nao encontrada.'; end if;

  v_before := v_original.meta -> 'before';
  v_after := v_original.meta -> 'after';
  v_amount := round(coalesce(v_original.amount, 0)::numeric, 2);
  if v_after ? 'interest_remaining' and not exists (select 1 from public.parcelas where id=v_original.installment_id and interest_remaining=(v_after->>'interest_remaining')::numeric and scheduled_interest=(v_after->>'scheduled_interest')::numeric) then raise exception 'Estado dos juros divergiu do snapshot do aporte. Estorno automatico bloqueado.'; end if;

  if round(v_current_contract_principal, 2) <> round((v_after ->> 'contract_principal')::numeric, 2)
     or round(v_current_contract_total, 2) <> round((v_after ->> 'contract_total_to_receive')::numeric, 2)
     or round(v_current_installment_principal, 2) <> round((v_after ->> 'installment_principal')::numeric, 2)
     or round(v_current_installment_scheduled, 2) <> round((v_after ->> 'installment_scheduled_principal')::numeric, 2)
     or round(v_current_installment_amount, 2) <> round((v_after ->> 'installment_amount')::numeric, 2)
     or round(v_current_installment_value, 2) <> round((v_after ->> 'installment_value')::numeric, 2) then
    raise exception 'Estado financeiro divergiu do snapshot do aporte. Estorno automatico bloqueado.';
  end if;

  update public.fontes
  set balance = round(coalesce(balance, 0) + v_amount, 2)
  where id = v_original.source_id;

  update public.contratos
  set principal = (v_before ->> 'contract_principal')::numeric,
      total_to_receive = (v_before ->> 'contract_total_to_receive')::numeric
  where id = v_original.loan_id;

  update public.parcelas
  set principal_remaining = (v_before ->> 'installment_principal')::numeric,
      scheduled_principal = (v_before ->> 'installment_scheduled_principal')::numeric,
      amount = (v_before ->> 'installment_amount')::numeric,
      valor_parcela = (v_before ->> 'installment_value')::numeric,
    interest_remaining = case when v_before ? 'interest_remaining' then (v_before->>'interest_remaining')::numeric else interest_remaining end,
    scheduled_interest = case when v_before ? 'scheduled_interest' then (v_before->>'scheduled_interest')::numeric else scheduled_interest end
  where id = v_original.installment_id;

  v_result := jsonb_build_object(
    'success', true,
    'transaction_id', v_reversal_id,
    'original_transaction_id', v_original.id,
    'idempotency_key', p_reversal_idempotency_key,
    'amount_reversed', v_amount,
    'idempotent_replay', false
  );

  insert into public.transacoes (
    id, profile_id, loan_id, installment_id, source_id, date, type, amount,
    principal_delta, interest_delta, late_fee_delta, notes, category,
    idempotency_key, operator_id, original_tx_id, reversed_of_transaction_id,
    payment_type, meta
  ) values (
    v_reversal_id, v_original.profile_id, v_original.loan_id,
    v_original.installment_id, v_original.source_id, now(), 'REVERSAL', -v_amount,
    -v_amount, 0, 0, trim(p_reason), 'ESTORNO', p_reversal_idempotency_key::text,
    private.financial_actor_profile_id(), v_original.id, v_original.id, 'APORTE',
    jsonb_build_object(
      'engine', 'CAPITAL_ADVANCE_V4',
      'reversal_of_idempotency_key', p_original_idempotency_key,
      'reason', trim(p_reason),
      'result', v_result
    )
  );

  return v_result;
end;
$function$;

create or replace function public.process_contract_capital_edit_v1(
 p_idempotency_key uuid, p_loan_id uuid, p_profile_id uuid, p_expected_principal numeric, p_target_principal numeric, p_source_id uuid, p_allow_negative boolean
) returns jsonb language plpgsql security definer set search_path=public,private,extensions,pg_temp as $edit$
declare
 c public.contratos%rowtype; i public.parcelas%rowtype; f public.fontes%rowtype; t public.transacoes%rowtype;
 v_delta numeric; v_target numeric; v_result jsonb; v_recurring boolean; v_new_interest numeric; v_total numeric; v_tx uuid;
begin
 if auth.uid() is null or p_idempotency_key is null or p_expected_principal is null or p_target_principal is null or p_source_id is null or p_target_principal<=0 or p_target_principal<>round(p_target_principal,2) or p_expected_principal<>round(p_expected_principal,2) then raise exception 'Dados invalidos para ajustar o capital.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,0));
 select * into c from public.contratos where id=p_loan_id for update;
 if not found or coalesce(c.profile_id,c.owner_id) is distinct from p_profile_id or not private.financial_actor_can_access(p_profile_id) then raise exception 'Acesso nao autorizado ao contrato.'; end if;
 v_target:=round(p_target_principal,2);
 select * into t from public.transacoes where profile_id=p_profile_id and idempotency_key=p_idempotency_key::text limit 1;
 if found then
  if t.loan_id is distinct from p_loan_id or t.source_id is distinct from p_source_id or t.meta->>'edit_contract' is distinct from 'true' or (t.meta->'result'->>'contract_principal_before')::numeric is distinct from p_expected_principal or (t.meta->'result'->>'contract_principal_after')::numeric is distinct from v_target then raise exception 'Chave de idempotencia ja utilizada por outra operacao.'; end if;
  return t.meta->'result'||jsonb_build_object('idempotent_replay',true);
 end if;
 if c.is_archived or c.acordo_ativo_id is not null or upper(coalesce(c.status,'')) in ('EM_ACORDO','IN_AGREEMENT','RENEGOCIADO','PAID','PAGO','QUITADO','QUITADA','FINALIZADO','CANCELADO') then raise exception 'Contrato finalizado ou com acordo ativo. Ajuste bloqueado.'; end if;
 if c.principal is distinct from p_expected_principal then raise exception 'O capital mudou desde a abertura. Atualize o contrato antes de tentar novamente.'; end if;
 if c.source_id is distinct from p_source_id then raise exception 'Para ajustar o capital, mantenha a fonte atual do contrato.'; end if;
 v_delta:=round(v_target-c.principal,2);
 if v_delta=0 then raise exception 'Informe um capital diferente do atual.'; end if;
 select * into f from public.fontes where id=p_source_id and profile_id=p_profile_id and archived_at is null for update;
 if not found then raise exception 'Fonte de capital nao encontrada ou arquivada.'; end if;
 if v_delta>0 and coalesce(f.balance,0)-v_delta<0 and p_allow_negative is distinct from true then raise exception 'Confirme o saldo negativo da fonte antes de continuar.'; end if;
 perform 1 from public.parcelas where loan_id=p_loan_id order by id for update;
 select * into i from public.parcelas where loan_id=p_loan_id and upper(coalesce(status,'')) not in ('PAID','PAGO','QUITADO','QUITADA','FINALIZADO','CANCELADO','RENEGOCIADO') and coalesce(principal_remaining,0)+coalesce(interest_remaining,0)+coalesce(late_fee_accrued,0)>0.005 order by due_date,numero_parcela,id limit 1;
 if not found then raise exception 'Nao ha parcela aberta para ajustar o capital.'; end if;
 if exists(select 1 from public.parcelas where loan_id=p_loan_id and payment_offer_status='ACTIVE') then raise exception 'Existe uma proposta de pagamento ativa. Ajuste a proposta primeiro.'; end if;
 v_recurring:=upper(coalesce(c.billing_cycle,'')) in ('MONTHLY','WEEKLY','BIWEEKLY') and not coalesce(c.capital_only_recovery,false) and not coalesce(c.interest_free_installment,false);
 if v_recurring then
  if (select count(*) from public.parcelas where loan_id=p_loan_id and upper(coalesce(status,'')) not in ('PAID','PAGO','QUITADO','QUITADA','FINALIZADO','CANCELADO','RENEGOCIADO'))<>1 then raise exception 'Contrato recorrente com mais de uma parcela aberta. Revise o contrato antes do ajuste.'; end if;
  if abs(coalesce(i.scheduled_interest,0)-coalesce(i.interest_remaining,0))>0.005 then raise exception 'O ciclo tem juros parcialmente liquidados ou ajustados. Use o fluxo de recebimento ou renegociacao.'; end if;
  if coalesce(i.principal_remaining,0)+v_delta<0 then raise exception 'O abatimento supera o principal em aberto.'; end if;
  v_new_interest:=round((coalesce(i.principal_remaining,0)+v_delta)*coalesce(c.interest_rate,0)/100,2);
 end if;
 if v_delta>0 then
  v_result:=public.process_lend_more_atomic(p_idempotency_key,p_loan_id,i.id,p_profile_id,private.financial_actor_profile_id(),p_source_id,v_delta,'Novo aporte pela edicao do contrato','NOVO_APORTE');
 else
  v_result:=public.process_contract_principal_reduction_v1(p_idempotency_key,p_loan_id,p_profile_id,v_target,private.financial_actor_profile_id(),'Correcao de capital pela edicao do contrato; nao e recebimento');
 end if;
 v_tx:=(v_result->>'transaction_id')::uuid;
 if v_recurring then
  update public.parcelas set scheduled_interest=v_new_interest, interest_remaining=v_new_interest,
    amount=round(coalesce(amount,0)+v_new_interest-coalesce(i.interest_remaining,0),2),
    valor_parcela=round(coalesce(valor_parcela,0)+v_new_interest-coalesce(i.interest_remaining,0),2)
    where id=i.id and loan_id=p_loan_id;
  update public.contratos set total_to_receive=round(coalesce(total_to_receive,0)+v_new_interest-coalesce(i.interest_remaining,0),2) where id=p_loan_id returning total_to_receive into v_total;
  v_result:=v_result||jsonb_build_object('interest_remaining',v_new_interest,'total_to_receive',v_total);
  update public.transacoes set meta=meta||jsonb_build_object('before',coalesce(meta->'before','{}'::jsonb)||jsonb_build_object('interest_remaining',i.interest_remaining,'scheduled_interest',i.scheduled_interest),
    'after',coalesce(meta->'after','{}'::jsonb)||jsonb_build_object('interest_remaining',v_new_interest,'scheduled_interest',v_new_interest,'contract_total_to_receive',v_total,'installment_amount',(select amount from public.parcelas where id=i.id),'installment_value',(select valor_parcela from public.parcelas where id=i.id))) where id=v_tx and profile_id=p_profile_id;
 end if;
 update public.transacoes set meta=meta||jsonb_build_object('edit_contract',true,'result',v_result) where id=v_tx and profile_id=p_profile_id;
 if not found then raise exception 'Nao foi possivel registrar a auditoria do ajuste.'; end if;
 return v_result;
end;
$edit$;
revoke all on function public.process_contract_capital_edit_v1(uuid,uuid,uuid,numeric,numeric,uuid,boolean) from public,anon;
grant execute on function public.process_contract_capital_edit_v1(uuid,uuid,uuid,numeric,numeric,uuid,boolean) to authenticated;
notify pgrst,'reload schema';
