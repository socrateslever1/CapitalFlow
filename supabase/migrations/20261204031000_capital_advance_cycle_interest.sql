-- Immediate interest on the incremental capital for periodic contracts.
-- Existing historical cash event and idempotency semantics retained; accrual in metadata.
CREATE OR REPLACE FUNCTION public.process_wallet_capital_advance_v1(p_idempotency_key uuid, p_loan_id uuid, p_installment_id uuid, p_profile_id uuid, p_origin_kind text, p_origin_id uuid, p_amount numeric, p_card_total numeric, p_notes text, p_operation_date date DEFAULT NULL::date, p_card_installments integer DEFAULT 1, p_pass_card_fee_to_client boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
AS $function$
declare
  v_user uuid := auth.uid();
  v_owner uuid;
  v_actor uuid;
  v_loan public.contratos%rowtype;
  v_inst public.parcelas%rowtype;
  v_source public.fontes%rowtype;
  v_account public.personal_wallet_accounts%rowtype;
  v_card public.personal_wallet_cards%rowtype;
  v_existing public.transacoes%rowtype;
  v_source_id uuid;
  v_mirror uuid;
  v_inst_id uuid := p_installment_id;
  v_tx uuid := gen_random_uuid();
  v_operation uuid;
  v_expense uuid;
  v_wallet_request uuid;
  v_before numeric;
  v_after numeric;
  v_total numeric;
  v_kind text := upper(coalesce(p_origin_kind, ''));
  v_today date := (now() at time zone 'America/Manaus')::date;
  v_date date := coalesce(p_operation_date, (now() at time zone 'America/Manaus')::date);
  v_card_installments integer := coalesce(p_card_installments, 1);
  v_pass_fee boolean := coalesce(p_pass_card_fee_to_client, false);
  v_card_fee numeric := 0;
  v_client_fee numeric := 0;
  v_cycle_interest numeric := 0;
  v_interest_increment numeric := 0;
  v_contract_total_delta numeric := 0;
  v_before_meta jsonb;
  v_after_meta jsonb;
  v_result jsonb;
begin
  if v_user is null or p_idempotency_key is null or p_loan_id is null or p_profile_id is null or p_origin_id is null
    or v_kind not in ('SOURCE', 'ACCOUNT', 'CARD') or not private.financial_actor_can_access(p_profile_id) then
    raise exception 'Aporte não autorizado.' using errcode = '42501';
  end if;

  if p_amount is null or p_amount::text in ('NaN', 'Infinity', '-Infinity') or p_amount <= 0 or p_amount > 999999999999.99 or p_amount <> round(p_amount, 2) or length(coalesce(p_notes, '')) > 2000 then
    raise exception 'Informe valor positivo com até dois centavos decimais.' using errcode = '22023';
  end if;

  if v_date < date '2000-01-01' or v_date > v_today then
    raise exception 'A data do aporte não pode ser futura nem anterior ao ano 2000.' using errcode = '22023';
  end if;

  v_total := coalesce(p_card_total, p_amount);
  if v_total::text in ('NaN', 'Infinity', '-Infinity') or v_total < p_amount or v_total > 999999999999.99 or v_total <> round(v_total, 2) or (v_kind <> 'CARD' and v_total <> p_amount) then
    raise exception 'Valor total da origem inválido.' using errcode = '22023';
  end if;

  if v_kind <> 'CARD' and (v_card_installments <> 1 or v_pass_fee) then
    raise exception 'Parcelamento e repasse de taxa só se aplicam a aportes no cartão de crédito.' using errcode = '22023';
  end if;
  if v_kind = 'CARD' and (v_card_installments < 1 or v_card_installments > 48) then
    raise exception 'Informe entre 1 e 48 parcelas na fatura do cartão.' using errcode = '22023';
  end if;

  v_card_fee := case when v_kind = 'CARD' then round(v_total - p_amount, 2) else 0 end;
  v_client_fee := case when v_kind = 'CARD' and v_pass_fee then v_card_fee else 0 end;
  -- Preserve the original request identity; cycle interest is not cash received or disbursed.

  select p.user_id into v_owner from public.perfis p where p.id = p_profile_id;
  if not found then
    raise exception 'Perfil indisponível.';
  end if;

  v_actor := private.financial_actor_profile_id();
  if v_actor is null then
    raise exception 'Perfil do operador indisponível.' using errcode = '42501';
  end if;

  if v_kind <> 'SOURCE' and (v_owner is distinct from v_user or not public.can_access_personal_wallet() or not public.is_wallet_integration_enabled(v_user) or (v_kind = 'CARD' and not public.is_platform_super_admin())) then
    raise exception 'Origem da Carteira não autorizada.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  if v_kind <> 'SOURCE' then
    perform pg_advisory_xact_lock(hashtextextended(v_user::text, 39247));
    perform pg_advisory_xact_lock(hashtextextended(v_user::text, 19283));
    perform pg_advisory_xact_lock(hashtextextended(v_user::text, 18273));
  end if;

  select * into v_loan from public.contratos where id = p_loan_id and coalesce(profile_id, owner_id) = p_profile_id for update;
  if not found then
    raise exception 'Contrato indisponível.' using errcode = '42501';
  end if;

  select * into v_existing from public.transacoes where profile_id = p_profile_id and idempotency_key = p_idempotency_key::text limit 1;
  if found then
    if v_existing.loan_id is distinct from p_loan_id
      or (p_installment_id is not null and v_existing.installment_id is distinct from p_installment_id)
      or v_existing.type is distinct from 'NOVO_APORTE'
      or v_existing.principal_delta is distinct from p_amount
      or v_existing.interest_delta is distinct from v_client_fee
      or v_existing.meta->>'origin_kind' is distinct from v_kind
      or v_existing.meta->>'origin_id' is distinct from p_origin_id::text
      or (v_existing.meta->>'wallet_amount')::numeric is distinct from v_total
      or coalesce((v_existing.meta->>'card_installments')::integer, 1) is distinct from v_card_installments
      or coalesce((v_existing.meta->>'pass_card_fee_to_client')::boolean, false) is distinct from v_pass_fee
      or (v_existing.meta ? 'operation_date' and (v_existing.meta->>'operation_date')::date is distinct from v_date) then
      raise exception 'Chave de aporte já usada com outros dados.';
    end if;
    return v_existing.meta->'result' || jsonb_build_object('success', true, 'idempotent_replay', true);
  end if;

  if coalesce(v_loan.is_archived, false) or v_loan.acordo_ativo_id is not null or upper(coalesce(v_loan.status, '')) in ('PAID', 'PAGO', 'QUITADO', 'QUITADA', 'CANCELADO', 'CANCELED', 'RENEGOCIADO', 'ARCHIVED') then
    raise exception 'Contrato finalizado ou renegociado.';
  end if;

  if v_inst_id is null then
    select id into v_inst_id
    from public.parcelas
    where loan_id = p_loan_id
      and upper(coalesce(status, '')) not in ('PAID', 'PAGO', 'QUITADO', 'QUITADA', 'CANCELADO', 'CANCELED', 'RENEGOCIADO')
      and coalesce(principal_remaining, 0) + coalesce(interest_remaining, 0) + coalesce(late_fee_accrued, 0) > 0
    order by coalesce(data_vencimento, due_date) asc nulls last, numero_parcela asc nulls last, id
    limit 1;
  end if;

  select * into v_inst from public.parcelas where id = v_inst_id and loan_id = p_loan_id for update;
  if not found or upper(coalesce(v_inst.status, '')) in ('PAID', 'PAGO', 'QUITADO', 'QUITADA', 'CANCELADO', 'CANCELED', 'RENEGOCIADO')
    or coalesce(v_inst.principal_remaining, 0) + coalesce(v_inst.interest_remaining, 0) + coalesce(v_inst.late_fee_accrued, 0) <= 0 then
    raise exception 'Parcela em aberto indisponível.';
  end if;

  -- Charge only the new capital at the existing periodic rate. Never re-accrue previously paid interest.
  if upper(coalesce(v_loan.billing_cycle,'')) in ('MONTHLY','WEEKLY','BIWEEKLY')
     and not coalesce(v_loan.capital_only_recovery,false)
     and not coalesce(v_loan.interest_free_installment,false) then
    if v_loan.interest_rate is null or v_loan.interest_rate::text in ('NaN','Infinity','-Infinity') or v_loan.interest_rate < 0 then
      raise exception 'Taxa de juros do contrato inválida.' using errcode='22023';
    end if;
    if upper(coalesce(v_inst.payment_offer_status,'')) = 'ACTIVE'
       and coalesce(v_inst.payment_offer_valid_until, v_today) >= v_today then
      raise exception 'Existe uma condição de pagamento ativa. Revise a condição antes de aportar.' using errcode='22023';
    end if;
    v_cycle_interest := round(p_amount * v_loan.interest_rate / 100, 2);
  end if;
  v_interest_increment := round(v_client_fee + v_cycle_interest, 2);
  v_contract_total_delta := round(p_amount + v_interest_increment, 2);
  if v_contract_total_delta > 999999999999.99 then
    raise exception 'Valor do aporte com juros excede o limite.' using errcode='22023';
  end if;

  if v_kind = 'SOURCE' then
    v_source_id := p_origin_id;
  elsif v_kind = 'ACCOUNT' then
    select * into v_account from public.personal_wallet_accounts where id = p_origin_id and owner_user_id = v_user and archived_at is null for update;
    if not found then
      raise exception 'Conta indisponível.';
    end if;
  else
    select * into v_card from public.personal_wallet_cards where id = p_origin_id and owner_user_id = v_user and status = 'ACTIVE' for update;
    if not found then
      raise exception 'Cartão ativo indisponível.';
    end if;
  end if;

  if v_kind = 'SOURCE' then
    select * into v_source from public.fontes where id = v_source_id and profile_id = p_profile_id and archived_at is null for update;
    if not found then
      raise exception 'Fonte indisponível ou vínculo divergente.' using errcode = '42501';
    end if;
    if v_source.type = 'CARD' or exists(select 1 from public.capital_source_wallet_references r where r.source_id = v_source.id) or exists(select 1 from public.personal_wallet_accounts a where a.capital_source_id = v_source.id and a.archived_at is null) then
      raise exception 'Escolha diretamente a conta ou o cartão vinculado.';
    end if;
  end if;

  v_before := case when v_kind = 'SOURCE' then v_source.balance else null end;
  if v_kind = 'SOURCE' then
    update public.fontes set balance = round(coalesce(balance, 0) - p_amount, 2) where id = v_source_id;
  elsif v_kind = 'ACCOUNT' then
    v_wallet_request := md5('capital-advance-account:' || p_idempotency_key::text)::uuid;
    update public.personal_wallet_accounts set balance = round(balance - p_amount, 2), updated_at = now() where id = p_origin_id and owner_user_id = v_user;
    insert into public.personal_wallet_account_operations(owner_user_id, request_id, operation_type, from_account_id, amount, description, category, operation_date, contract_id, installment_id)
    values(v_user, v_wallet_request, 'LOAN_DISBURSEMENT', p_origin_id, p_amount, left('Novo aporte · ' || coalesce(v_loan.debtor_name, 'Contrato'), 240), 'Empréstimo concedido', v_date, p_loan_id, v_inst_id)
    returning id into v_operation;
  else
    v_wallet_request := md5('capital-advance-card:' || p_idempotency_key::text)::uuid;
    if exists(select 1 from public.personal_wallet_expenses where owner_user_id = v_user and request_id = v_wallet_request) then
      raise exception 'Identificador de compra já utilizado.';
    end if;
    v_expense := public.personal_wallet_create_expense(
      left('Novo aporte · ' || coalesce(v_loan.debtor_name, 'Contrato'), 240),
      v_total,
      'Empréstimos',
      v_date,
      null,
      null,
      p_origin_id,
      'PENDING',
      v_card_installments,
      null,
      case when v_card_installments > 1 then 'Aporte parcelado vinculado ao contrato (' || v_card_installments || 'x)' else 'Aporte vinculado ao contrato' end,
      v_wallet_request
    );
    if not exists(select 1 from public.personal_wallet_expenses where id = v_expense and owner_user_id = v_user and card_id = p_origin_id and amount = v_total and request_id = v_wallet_request) then
      raise exception 'Compra do aporte não confirmada.';
    end if;
  end if;

  update public.contratos
  set principal = round(coalesce(principal, 0) + p_amount, 2),
      total_to_receive = round(coalesce(total_to_receive, 0) + v_contract_total_delta, 2)
  where id = p_loan_id;

  update public.parcelas
  set principal_remaining = round(coalesce(principal_remaining, 0) + p_amount, 2),
      scheduled_principal = round(coalesce(scheduled_principal, 0) + p_amount, 2),
      interest_remaining = round(coalesce(interest_remaining, 0) + v_interest_increment, 2),
      scheduled_interest = round(coalesce(scheduled_interest, 0) + v_interest_increment, 2),
      amount = round(coalesce(amount, 0) + v_contract_total_delta, 2),
      valor_parcela = round(coalesce(valor_parcela, 0) + v_contract_total_delta, 2)
  where id = v_inst_id;

  v_after := case when v_kind = 'SOURCE' then (select balance from public.fontes where id = v_source_id) else null end;

  v_result := jsonb_build_object(
    'success', true,
    'transaction_id', v_tx,
    'idempotency_key', p_idempotency_key,
    'operation_type', 'NOVO_APORTE',
    'amount', p_amount,
    'client_fee', v_client_fee,
    'contract_total_delta', v_contract_total_delta,
    'cycle_interest', v_cycle_interest,
    'interest_increment', v_interest_increment,
    'operation_date', v_date,
    'card_installments', v_card_installments,
    'pass_card_fee_to_client', v_pass_fee,
    'source_id', v_source_id,
    'origin_kind', v_kind,
    'origin_id', p_origin_id,
    'wallet_amount', v_total,
    'wallet_expense_id', v_expense,
    'wallet_operation_id', v_operation,
    'source_balance_before', v_before,
    'source_balance_after', v_after,
    'contract_principal_before', coalesce(v_loan.principal, 0),
    'contract_principal_after', round(coalesce(v_loan.principal, 0) + p_amount, 2),
    'installment_principal_before', coalesce(v_inst.principal_remaining, 0),
    'installment_principal_after', round(coalesce(v_inst.principal_remaining, 0) + p_amount, 2),
    'idempotent_replay', false
  );

  v_before_meta := jsonb_build_object(
    'source_balance', v_before,
    'contract_principal', coalesce(v_loan.principal, 0),
    'contract_total_to_receive', coalesce(v_loan.total_to_receive, 0),
    'installment_principal', coalesce(v_inst.principal_remaining, 0),
    'installment_scheduled_principal', coalesce(v_inst.scheduled_principal, 0),
    'installment_amount', coalesce(v_inst.amount, 0),
    'installment_value', coalesce(v_inst.valor_parcela, 0)
  );
  v_after_meta := jsonb_build_object(
    'source_balance', v_after,
    'contract_principal', round(coalesce(v_loan.principal, 0) + p_amount, 2),
    'contract_total_to_receive', round(coalesce(v_loan.total_to_receive, 0) + v_contract_total_delta, 2),
    'installment_principal', round(coalesce(v_inst.principal_remaining, 0) + p_amount, 2),
    'installment_scheduled_principal', round(coalesce(v_inst.scheduled_principal, 0) + p_amount, 2),
    'installment_amount', round(coalesce(v_inst.amount, 0) + v_contract_total_delta, 2),
    'installment_value', round(coalesce(v_inst.valor_parcela, 0) + v_contract_total_delta, 2)
  );

  if v_interest_increment > 0 then
    v_before_meta := v_before_meta || jsonb_build_object(
      'interest_remaining', coalesce(v_inst.interest_remaining, 0),
      'scheduled_interest', coalesce(v_inst.scheduled_interest, 0)
    );
    v_after_meta := v_after_meta || jsonb_build_object(
      'interest_remaining', round(coalesce(v_inst.interest_remaining, 0) + v_interest_increment, 2),
      'scheduled_interest', round(coalesce(v_inst.scheduled_interest, 0) + v_interest_increment, 2)
    );
  end if;

  insert into public.transacoes(
    id, profile_id, loan_id, installment_id, source_id, date, type, amount,
    principal_delta, interest_delta, late_fee_delta, notes, category,
    idempotency_key, operator_id, payment_type, meta
  )
  values(
    v_tx, p_profile_id, p_loan_id, v_inst_id, v_source_id,
    case when v_date = v_today then now() else (v_date::timestamp at time zone 'America/Manaus') + interval '12 hours' end,
    'NOVO_APORTE', round(p_amount + v_client_fee, 2), p_amount, v_client_fee, 0,
    coalesce(nullif(trim(p_notes), ''), 'Novo aporte de capital'), 'INVESTIMENTO',
    p_idempotency_key::text, v_actor, 'APORTE',
    jsonb_build_object(
      'engine', 'CAPITAL_ADVANCE_V4',
      'origin_kind', v_kind,
      'origin_id', p_origin_id,
      'wallet_amount', v_total,
      'operation_date', v_date,
      'card_installments', v_card_installments,
      'pass_card_fee_to_client', v_pass_fee,
      'funding_origin', case when v_kind = 'CARD' then 'CREDIT_CARD' else v_kind end,
      'funding_cost', v_card_fee,
      'client_fee', v_client_fee,
      'cycle_interest', v_cycle_interest,
      'cycle_interest_rate', v_loan.interest_rate,
      'interest_increment', v_interest_increment,
      'source_balance_effect', case when v_kind = 'SOURCE' then 'DEBITED' when v_mirror is not null then 'MIRRORED' else 'NONE' end,
      'before', v_before_meta,
      'after', v_after_meta,
      'result', v_result
    )
  );

  if v_kind <> 'SOURCE' then
    insert into private.capital_advance_wallet_routes(transaction_id, owner_user_id, origin_kind, origin_id, mirror_source_id, operation_id, expense_id, wallet_amount)
    values(v_tx, v_user, v_kind, p_origin_id, v_mirror, v_operation, v_expense, v_total);
  end if;

  return v_result;
end $function$;
