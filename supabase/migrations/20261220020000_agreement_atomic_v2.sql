-- Acordo atômico (20/12/2026): criação/renegociação numa única RPC
-- transacional e idempotente por p_request_id, substituindo as 6+ escritas
-- do frontend (cancelar anterior, acordo, parcelas, contrato EM_ACORDO,
-- congelar parcelas, contratos legados, ledger). A entrada (down_payment),
-- que antes não creditava nada, credita a conta escolhida da carteira na
-- mesma transação, com auditoria capital/juros separada
-- (acordo_pagamentos.principal_amount/late_fee_amount +
-- transacoes AGREEMENT_PAYMENT principal_delta/interest_delta).
-- Conta espelhada em fonte de capital move os dois saldos juntos.
-- Aditiva: fluxo antigo continua funcionando sem esta RPC.

create or replace function public.create_agreement_atomic_v2(
  p_request_id uuid,
  p_loan_id uuid,
  p_profile_id uuid,
  p_agreement jsonb,
  p_installments jsonb,
  p_other_loan_ids uuid[] default '{}',
  p_down_payment_account_id uuid default null,
  p_down_payment_principal numeric default 0,
  p_down_payment_interest numeric default 0
) returns jsonb
language plpgsql security definer set search_path = public, private, extensions, pg_temp
as $$
declare
  v_agreement_id uuid := nullif(p_agreement->>'id', '')::uuid;
  v_down numeric := coalesce((p_agreement->>'down_payment')::numeric, 0);
  v_total numeric := coalesce((p_agreement->>'total_amount')::numeric, 0);
  v_principal_base numeric := coalesce((p_agreement->>'principal_base')::numeric, 0);
  v_charges_base numeric := coalesce((p_agreement->>'interest_base')::numeric, 0)
    + coalesce((p_agreement->>'late_fee_base')::numeric, 0);
  v_installments_total numeric;
  v_installments_count integer;
  v_loan public.contratos%rowtype;
  v_other public.contratos%rowtype;
  v_account public.personal_wallet_accounts%rowtype;
  v_owner uuid;
  v_existing_tx public.transacoes%rowtype;
  v_operation uuid;
  v_today date := (now() at time zone 'America/Manaus')::date;
  v_other_id uuid;
begin
  if auth.uid() is null or not private.agreement_actor_can_access(p_profile_id) then
    raise exception 'Acordo nao autorizado para este perfil.';
  end if;
  if p_request_id is null or p_loan_id is null or v_agreement_id is null
     or jsonb_typeof(p_installments) <> 'array' then
    raise exception 'Dados do acordo incompletos.';
  end if;
  select count(*), coalesce(sum((item->>'amount')::numeric), 0)
    into v_installments_count, v_installments_total
    from jsonb_array_elements(p_installments) item;
  if v_installments_count < 1 or v_installments_count > 60
     or v_total <= 0 or v_total <> round(v_total, 2)
     or round(v_installments_total, 2) <> v_total
     or exists (select 1 from jsonb_array_elements(p_installments) item
        where coalesce((item->>'amount')::numeric, 0) <= 0
           or (item->>'amount')::numeric <> round((item->>'amount')::numeric, 2)
           or nullif(item->>'due_date', '') is null) then
    raise exception 'Parcelas do acordo nao fecham com o total negociado.';
  end if;
  if v_down < 0 or v_down <> round(v_down, 2)
     or coalesce(p_down_payment_principal, -1) < 0
     or coalesce(p_down_payment_interest, -1) < 0
     or round(p_down_payment_principal + p_down_payment_interest, 2) <> v_down
     or p_down_payment_principal > v_principal_base + 0.01
     or p_down_payment_interest > v_charges_base + 0.01 then
    raise exception 'Entrada do acordo invalida ou composicao capital/juros divergente.';
  end if;
  if v_down > 0 and p_down_payment_account_id is null then
    raise exception 'Escolha a conta que recebe a entrada do acordo.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text, 20261220));
  select * into v_existing_tx from public.transacoes
   where request_id = p_request_id and type = 'RENEGOTIATION_CREATED';
  if found then
    if v_existing_tx.loan_id <> p_loan_id or v_existing_tx.profile_id <> p_profile_id then
      raise exception 'Identificador reutilizado para outro acordo.';
    end if;
    return jsonb_build_object(
      'agreement_id', coalesce((v_existing_tx.meta->>'agreement_id')::uuid, v_agreement_id),
      'replayed', true, 'down_payment', v_down);
  end if;

  select * into v_loan from public.contratos where id = p_loan_id for update;
  if not found or coalesce(v_loan.profile_id, v_loan.owner_id) <> p_profile_id then
    raise exception 'Contrato nao pertence ao perfil.';
  end if;
  foreach v_other_id in array coalesce(p_other_loan_ids, '{}'::uuid[]) loop
    if v_other_id = p_loan_id then raise exception 'Contrato principal repetido na unificacao.'; end if;
    select * into v_other from public.contratos where id = v_other_id for update;
    if not found or coalesce(v_other.profile_id, v_other.owner_id) <> p_profile_id
       or v_other.client_id is distinct from v_loan.client_id then
      raise exception 'Contrato da unificacao invalido ou de outro cliente.';
    end if;
  end loop;

  if v_down > 0 then
    select coalesce(p.user_id, p.id) into v_owner
      from public.perfis p where p.id = p_profile_id;
    if v_owner is distinct from auth.uid() or not public.can_access_personal_wallet() then
      raise exception 'Entrada so credita a carteira do proprio dono.';
    end if;
    select * into v_account from public.personal_wallet_accounts
     where id = p_down_payment_account_id and owner_user_id = v_owner for update;
    if not found or v_account.archived_at is not null then
      raise exception 'Conta de destino da entrada indisponivel.';
    end if;
    if v_account.capital_source_id is not null then
      perform 1 from public.fontes where id = v_account.capital_source_id
        and balance = v_account.balance and archived_at is null for update;
      if not found then
        raise exception 'Saldo da conta e da fonte espelhada divergentes; concilie antes do acordo.';
      end if;
    end if;
  end if;

  update public.acordos_inadimplencia set status = 'CANCELADO', updated_at = now()
   where loan_id = p_loan_id and status in ('ATIVO', 'ACTIVE');

  insert into public.acordos_inadimplencia (
    id, loan_id, profile_id, status, tipo, periodicidade, juros_modo, num_parcelas,
    first_due_date, total_amount, valor_parcela, interest_rate, installments,
    total_negociado, total_base, juros_mensal_percent, principal_base, interest_base,
    late_fee_base, notes, grace_period, discount, down_payment,
    previous_contract_status, previous_billing_cycle, calculation_mode,
    interest_application_mode, interest_base_mode, installment_value,
    calculation_result, legal_document_id)
  values (
    v_agreement_id, p_loan_id, p_profile_id, 'ATIVO',
    coalesce(nullif(p_agreement->>'tipo', ''), 'PARCELADO_SEM_JUROS'),
    coalesce(nullif(p_agreement->>'periodicidade', ''), 'MENSAL'),
    coalesce(nullif(p_agreement->>'juros_modo', ''), 'ZERO'),
    v_installments_count,
    (p_agreement->>'first_due_date')::date,
    v_total,
    coalesce((p_agreement->>'valor_parcela')::numeric, 0),
    coalesce((p_agreement->>'interest_rate')::numeric, 0),
    v_installments_count,
    coalesce((p_agreement->>'total_negociado')::numeric, v_total),
    coalesce((p_agreement->>'total_base')::numeric, 0),
    coalesce((p_agreement->>'juros_mensal_percent')::numeric, 0),
    v_principal_base,
    coalesce((p_agreement->>'interest_base')::numeric, 0),
    coalesce((p_agreement->>'late_fee_base')::numeric, 0),
    coalesce(p_agreement->>'notes', ''),
    coalesce((p_agreement->>'grace_period')::numeric, 0),
    coalesce((p_agreement->>'discount')::numeric, 0),
    v_down,
    v_loan.status, v_loan.billing_cycle,
    nullif(p_agreement->>'calculation_mode', ''),
    nullif(p_agreement->>'interest_application_mode', ''),
    nullif(p_agreement->>'interest_base_mode', ''),
    coalesce((p_agreement->>'installment_value')::numeric, 0),
    nullif(p_agreement->>'calculation_result', ''),
    nullif(p_agreement->>'legal_document_id', '')::uuid);

  insert into public.acordo_parcelas (
    id, acordo_id, profile_id, numero, due_date, data_vencimento,
    valor, amount, status, valor_pago, paid_amount)
  select coalesce(nullif(item->>'id', '')::uuid, gen_random_uuid()),
    v_agreement_id, p_profile_id,
    greatest(1, coalesce((item->>'numero')::integer, 1)),
    (item->>'due_date')::date, (item->>'due_date')::date,
    (item->>'amount')::numeric, (item->>'amount')::numeric,
    'PENDENTE', 0, 0
  from jsonb_array_elements(p_installments) item;

  update public.contratos
     set status = 'EM_ACORDO', acordo_ativo_id = v_agreement_id
   where id = p_loan_id;
  update public.parcelas set status = 'RENEGOCIADO'
   where loan_id = any (array[p_loan_id] || coalesce(p_other_loan_ids, '{}'::uuid[]))
     and status in ('PENDENTE', 'ATRASADO', 'PENDING', 'LATE');
  foreach v_other_id in array coalesce(p_other_loan_ids, '{}'::uuid[]) loop
    select * into v_other from public.contratos where id = v_other_id;
    update public.contratos
       set status = 'RENEGOCIADO',
           notes = coalesce(notes, '') || E'\n[LEGADO_PARCELAMENTO:'
             || left(p_loan_id::text, 8) || ';STATUS_ANTERIOR:'
             || coalesce(v_other.status, 'ATIVO') || '] Contrato unificado no parcelamento '
             || left(p_loan_id::text, 8) || '.'
     where id = v_other_id;
  end loop;

  if v_down > 0 then
    if v_account.capital_source_id is not null then
      update public.fontes set balance = round(balance + v_down, 2)
       where id = v_account.capital_source_id;
    end if;
    update public.personal_wallet_accounts
       set balance = round(balance + v_down, 2), updated_at = now()
     where id = v_account.id;
    insert into public.personal_wallet_account_operations
      (owner_user_id, request_id, operation_type, from_account_id, to_account_id,
       amount, description, category, operation_date, occurred_at, contract_id)
    values (v_owner, p_request_id, 'RECEIPT', null, v_account.id, v_down,
      'Entrada do acordo de renegociacao', 'Recebimento de contrato', v_today, now(), p_loan_id)
    returning id into v_operation;
    insert into public.acordo_pagamentos
      (acordo_id, parcela_id, profile_id, amount, principal_amount, late_fee_amount,
       idempotency_key, notes)
    values (v_agreement_id, null, p_profile_id, v_down,
      p_down_payment_principal, p_down_payment_interest,
      'acordo-entrada:' || p_request_id::text,
      'Entrada do acordo creditada na carteira.');
    insert into public.transacoes
      (loan_id, profile_id, date, type, amount, principal_delta, interest_delta,
       late_fee_delta, payment_type, idempotency_key, meta, notes)
    values (p_loan_id, p_profile_id, now(), 'AGREEMENT_PAYMENT', v_down,
      p_down_payment_principal, p_down_payment_interest, 0, 'ACORDO',
      'acordo-entrada:' || p_request_id::text,
      jsonb_build_object('agreement_id', v_agreement_id, 'down_payment', true,
        'account_id', v_account.id, 'operation_id', v_operation),
      'Entrada do acordo de renegociacao creditada na carteira.');
  end if;

  insert into public.transacoes
    (loan_id, profile_id, date, type, amount, request_id, meta, notes)
  values (p_loan_id, p_profile_id, now(), 'RENEGOTIATION_CREATED', 0, p_request_id,
    jsonb_build_object('agreement_id', v_agreement_id, 'down_payment', v_down,
      'down_payment_principal', p_down_payment_principal,
      'down_payment_interest', p_down_payment_interest,
      'other_loan_ids', to_jsonb(coalesce(p_other_loan_ids, '{}'::uuid[]))),
    coalesce(nullif(p_agreement->>'ledger_notes', ''),
      'Contrato renegociado em acordo parcelado.'));

  return jsonb_build_object('agreement_id', v_agreement_id, 'replayed', false,
    'down_payment', v_down, 'down_payment_operation_id', v_operation);
end;
$$;

revoke all on function public.create_agreement_atomic_v2(uuid, uuid, uuid, jsonb, jsonb, uuid[], uuid, numeric, numeric)
  from public, anon;
grant execute on function public.create_agreement_atomic_v2(uuid, uuid, uuid, jsonb, jsonb, uuid[], uuid, numeric, numeric)
  to authenticated;
