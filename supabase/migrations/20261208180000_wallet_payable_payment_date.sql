-- Permite informar data retroativa (<= hoje em America/Manaus) ao pagar uma divida
-- via conta, cartao ou pagamento dividido, mantendo compatibilidade total quando p_payment_date e omitido (DEFAULT NULL).
-- Datas futuras sao recusadas aqui: devem ser agendadas via personal_wallet_create_pending_operation.

DROP FUNCTION IF EXISTS public.personal_wallet_pay_payable(uuid, numeric, uuid, text, uuid);
CREATE FUNCTION public.personal_wallet_pay_payable(
  p_payable_id uuid,
  p_amount numeric,
  p_account_id uuid,
  p_proof_path text,
  p_request_id uuid,
  p_payment_date date DEFAULT NULL
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_owner uuid := (select auth.uid());
  v_payable public.personal_wallet_payables%rowtype;
  v_new_balance numeric(14,2);
  v_today date := (now() AT TIME ZONE 'America/Manaus')::date;
  v_pay_date date := coalesce(p_payment_date, v_today);
  v_paid_ts timestamptz := case
    when p_payment_date is null or p_payment_date = v_today then now()
    else (p_payment_date::timestamp + time '12:00:00') AT TIME ZONE 'America/Manaus'
  end;
begin
  if v_owner is null or not public.can_access_personal_wallet() then raise exception 'Sessao invalida'; end if;
  if p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then raise exception 'Valor invalido'; end if;
  if v_pay_date > v_today then raise exception 'Data futura deve ser agendada, nao registrada como paga'; end if;
  if exists(select 1 from public.personal_wallet_payable_payments where owner_user_id = v_owner and request_id = p_request_id) then
    select outstanding_balance into v_new_balance from public.personal_wallet_payables where id = p_payable_id and owner_user_id = v_owner;
    return jsonb_build_object('outstanding_balance', v_new_balance, 'idempotent', true);
  end if;
  select * into v_payable from public.personal_wallet_payables where id = p_payable_id and owner_user_id = v_owner for update;
  if not found then raise exception 'Divida nao encontrada'; end if;
  if v_payable.status in ('PAID','CANCELED') then raise exception 'Divida encerrada'; end if;
  if p_amount > v_payable.outstanding_balance then raise exception 'Pagamento maior que o saldo'; end if;
  if p_account_id is not null then
    perform 1 from public.personal_wallet_accounts where id = p_account_id and owner_user_id = v_owner and balance >= p_amount for update;
    if not found then raise exception 'Conta sem saldo suficiente ou nao encontrada'; end if;
    update public.personal_wallet_accounts set balance = balance - p_amount, updated_at = now() where id = p_account_id and owner_user_id = v_owner;
    insert into public.personal_wallet_account_operations(owner_user_id, request_id, operation_type, from_account_id, to_account_id, amount, description, category, operation_date)
    values(v_owner, p_request_id, 'PAYMENT', p_account_id, null, p_amount, 'Pagamento: ' || v_payable.creditor_name, 'Contas a pagar', v_pay_date);
  end if;
  v_new_balance := v_payable.outstanding_balance - p_amount;
  update public.personal_wallet_payables set
    outstanding_balance = v_new_balance,
    status = case when v_new_balance = 0 then 'PAID' else 'PARTIAL' end,
    paid_at = case when v_new_balance = 0 then v_paid_ts else null end,
    proof_path = coalesce(p_proof_path, proof_path), updated_at = now()
  where id = p_payable_id and owner_user_id = v_owner;
  insert into public.personal_wallet_payable_payments(owner_user_id, payable_id, account_id, amount, proof_path, request_id)
  values(v_owner, p_payable_id, p_account_id, p_amount, p_proof_path, p_request_id);
  return jsonb_build_object('outstanding_balance', v_new_balance, 'idempotent', false);
end;
$function$;

REVOKE ALL ON FUNCTION public.personal_wallet_pay_payable(uuid, numeric, uuid, text, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.personal_wallet_pay_payable(uuid, numeric, uuid, text, uuid, date) TO authenticated;

DROP FUNCTION IF EXISTS public.personal_wallet_pay_payable_from_card(uuid, uuid, numeric, uuid, text);
CREATE FUNCTION public.personal_wallet_pay_payable_from_card(
  p_payable_id uuid,
  p_card_id uuid,
  p_amount numeric,
  p_request_id uuid,
  p_proof_path text DEFAULT NULL,
  p_payment_date date DEFAULT NULL
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_payable public.personal_wallet_payables%rowtype;
  v_card public.personal_wallet_cards%rowtype;
  v_old public.personal_wallet_payable_payments%rowtype;
  v_expense uuid;
  v_balance numeric;
  v_today date := (now() AT TIME ZONE 'America/Manaus')::date;
  v_pay_date date := coalesce(p_payment_date, v_today);
  v_paid_ts timestamptz := case
    when p_payment_date is null or p_payment_date = v_today then now()
    else (p_payment_date::timestamp + time '12:00:00') AT TIME ZONE 'America/Manaus'
  end;
BEGIN
  IF v_user IS NULL OR NOT public.can_access_personal_wallet() OR p_request_id IS NULL THEN RAISE EXCEPTION 'Não autorizado'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR round(p_amount, 2) <> p_amount THEN RAISE EXCEPTION 'Valor inválido'; END IF;
  IF v_pay_date > v_today THEN RAISE EXCEPTION 'Data futura deve ser agendada, nao registrada como paga'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_user::text || p_payable_id::text, 51032));
  SELECT * INTO v_old FROM public.personal_wallet_payable_payments WHERE owner_user_id = v_user AND request_id = p_request_id;
  IF FOUND THEN
    IF v_old.payable_id <> p_payable_id OR v_old.card_id IS DISTINCT FROM p_card_id OR v_old.amount <> p_amount THEN
      RAISE EXCEPTION 'Identificador já usado para outro pagamento';
    END IF;
    SELECT outstanding_balance INTO v_balance FROM public.personal_wallet_payables WHERE id = p_payable_id AND owner_user_id = v_user;
    RETURN jsonb_build_object('outstanding_balance', v_balance, 'idempotent', true);
  END IF;
  SELECT * INTO v_payable FROM public.personal_wallet_payables WHERE id = p_payable_id AND owner_user_id = v_user FOR UPDATE;
  IF NOT FOUND OR v_payable.status IN ('PAID','CANCELED') OR p_amount > v_payable.outstanding_balance THEN
    RAISE EXCEPTION 'Dívida indisponível ou valor maior que o saldo';
  END IF;
  SELECT * INTO v_card FROM public.personal_wallet_cards WHERE id = p_card_id AND owner_user_id = v_user AND status = 'ACTIVE' FOR UPDATE;
  IF NOT FOUND OR v_card.credit_limit - v_card.used_limit < p_amount THEN RAISE EXCEPTION 'Cartão indisponível ou limite insuficiente'; END IF;
  v_expense := public.personal_wallet_create_expense(
    'Pagamento com cartão: ' || v_payable.creditor_name, p_amount, coalesce(v_payable.category, 'Contas a pagar'),
    v_pay_date, NULL, null, p_card_id, 'PENDING', 1, null, 'Pagamento da dívida ' || p_payable_id::text
  );
  v_balance := v_payable.outstanding_balance - p_amount;
  UPDATE public.personal_wallet_payables SET
    outstanding_balance = v_balance,
    status = CASE WHEN v_balance = 0 THEN 'PAID' ELSE 'PARTIAL' END,
    paid_at = CASE WHEN v_balance = 0 THEN v_paid_ts ELSE NULL END,
    updated_at = now()
  WHERE id = p_payable_id AND owner_user_id = v_user;
  INSERT INTO public.personal_wallet_payable_payments(owner_user_id, payable_id, account_id, card_id, expense_id, amount, request_id, proof_path)
  VALUES(v_user, p_payable_id, null, p_card_id, v_expense, p_amount, p_request_id, p_proof_path);
  RETURN jsonb_build_object('outstanding_balance', v_balance, 'idempotent', false, 'expense_id', v_expense);
END;
$$;

REVOKE ALL ON FUNCTION public.personal_wallet_pay_payable_from_card(uuid, uuid, numeric, uuid, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.personal_wallet_pay_payable_from_card(uuid, uuid, numeric, uuid, text, date) TO authenticated;

DROP FUNCTION IF EXISTS public.personal_wallet_pay_payable_split(uuid, jsonb, uuid, text);
CREATE FUNCTION public.personal_wallet_pay_payable_split(
  p_payable_id uuid,
  p_sources jsonb,
  p_request_id uuid,
  p_proof_path text DEFAULT NULL::text,
  p_payment_date date DEFAULT NULL
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_payable public.personal_wallet_payables%rowtype;
  v_old public.personal_wallet_payable_payments%rowtype;
  v_payment_id uuid;
  v_account_operation_id uuid;
  v_total numeric(14,2) := 0;
  v_balance numeric(14,2);
  v_card_charge numeric(14,2);
  v_interest numeric(14,2);
  v_expense uuid;
  v_row jsonb;
  v_kind text;
  v_id uuid;
  v_amount numeric(14,2);
  v_rate numeric(8,4);
  v_account_count integer := 0;
  v_card_count integer := 0;
  v_today date := (now() AT TIME ZONE 'America/Manaus')::date;
  v_pay_date date := coalesce(p_payment_date, v_today);
  v_paid_ts timestamptz := case
    when p_payment_date is null or p_payment_date = v_today then now()
    else (p_payment_date::timestamp + time '12:00:00') AT TIME ZONE 'America/Manaus'
  end;
BEGIN
  IF v_user IS NULL OR NOT public.can_access_personal_wallet() OR p_request_id IS NULL OR jsonb_typeof(p_sources) <> 'array' OR jsonb_array_length(p_sources) < 1 OR jsonb_array_length(p_sources) > 4 THEN
    RAISE EXCEPTION 'Fontes de pagamento invalidas';
  END IF;
  IF v_pay_date > v_today THEN RAISE EXCEPTION 'Data futura deve ser agendada, nao registrada como paga'; END IF;
  SELECT * INTO v_old FROM public.personal_wallet_payable_payments WHERE owner_user_id = v_user AND request_id = p_request_id;
  IF FOUND THEN
    SELECT outstanding_balance INTO v_balance FROM public.personal_wallet_payables WHERE id = p_payable_id AND owner_user_id = v_user;
    RETURN jsonb_build_object('outstanding_balance', v_balance, 'idempotent', true);
  END IF;
  SELECT * INTO v_payable FROM public.personal_wallet_payables WHERE id = p_payable_id AND owner_user_id = v_user FOR UPDATE;
  IF NOT FOUND OR v_payable.status IN ('PAID','CANCELED') THEN RAISE EXCEPTION 'Divida indisponivel'; END IF;
  FOR v_row IN SELECT value FROM jsonb_array_elements(p_sources) LOOP
    v_kind := upper(v_row->>'kind'); v_id := (v_row->>'id')::uuid;
    v_amount := round((v_row->>'amount')::numeric, 2); v_rate := coalesce((v_row->>'interestRate')::numeric, 0);
    IF v_amount <= 0 OR v_rate < 0 OR v_rate > 100 OR v_kind NOT IN ('ACCOUNT','CARD') THEN RAISE EXCEPTION 'Fonte de pagamento invalida'; END IF;
    IF v_kind = 'ACCOUNT' THEN v_account_count := v_account_count + 1; ELSE v_card_count := v_card_count + 1; END IF;
    IF v_account_count > 2 OR v_card_count > 2 THEN RAISE EXCEPTION 'Use no maximo duas contas e dois cartoes'; END IF;
    v_total := v_total + v_amount;
  END LOOP;
  IF v_total > v_payable.outstanding_balance THEN RAISE EXCEPTION 'Pagamento maior que o saldo'; END IF;
  INSERT INTO public.personal_wallet_payable_payments(owner_user_id, payable_id, amount, proof_path, request_id)
  VALUES(v_user, p_payable_id, v_total, p_proof_path, p_request_id) RETURNING id INTO v_payment_id;
  FOR v_row IN SELECT value FROM jsonb_array_elements(p_sources) LOOP
    v_kind := upper(v_row->>'kind'); v_id := (v_row->>'id')::uuid;
    v_amount := round((v_row->>'amount')::numeric, 2); v_rate := coalesce((v_row->>'interestRate')::numeric, 0);
    IF v_kind = 'ACCOUNT' THEN
      PERFORM 1 FROM public.personal_wallet_accounts WHERE id = v_id AND owner_user_id = v_user AND balance >= v_amount FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Conta sem saldo suficiente ou nao encontrada'; END IF;
      UPDATE public.personal_wallet_accounts SET balance = balance - v_amount, updated_at = now() WHERE id = v_id AND owner_user_id = v_user;
      INSERT INTO public.personal_wallet_account_operations(owner_user_id, request_id, operation_type, from_account_id, amount, description, category, operation_date)
      VALUES(v_user, gen_random_uuid(), 'PAYMENT', v_id, v_amount, 'Pagamento: ' || v_payable.creditor_name, 'Contas a pagar', v_pay_date) RETURNING id INTO v_account_operation_id;
      INSERT INTO public.personal_wallet_payable_payment_sources(owner_user_id, payment_id, source_kind, account_id, principal_amount, account_operation_id)
      VALUES(v_user, v_payment_id, 'ACCOUNT', v_id, v_amount, v_account_operation_id);
    ELSE
      v_interest := round(v_amount * v_rate / 100, 2); v_card_charge := round(v_amount + v_interest, 2);
      PERFORM 1 FROM public.personal_wallet_cards WHERE id = v_id AND owner_user_id = v_user AND status = 'ACTIVE' AND credit_limit - used_limit >= v_card_charge FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Cartao sem limite suficiente ou nao encontrado'; END IF;
      v_expense := public.personal_wallet_create_expense('Pagamento com cartão: ' || v_payable.creditor_name, v_card_charge, coalesce(v_payable.category, 'Contas a pagar'), v_pay_date, NULL, null, v_id, 'PENDING', 1, null, 'Pagamento dividido; juros do cartao', gen_random_uuid());
      INSERT INTO public.personal_wallet_payable_payment_sources(owner_user_id, payment_id, source_kind, card_id, expense_id, principal_amount, interest_rate, interest_amount)
      VALUES(v_user, v_payment_id, 'CARD', v_id, v_expense, v_amount, v_rate, v_interest);
    END IF;
  END LOOP;
  v_balance := round(v_payable.outstanding_balance - v_total, 2);
  UPDATE public.personal_wallet_payables SET
    outstanding_balance = v_balance,
    status = CASE WHEN v_balance = 0 THEN 'PAID' ELSE 'PARTIAL' END,
    paid_at = CASE WHEN v_balance = 0 THEN v_paid_ts ELSE NULL END,
    proof_path = coalesce(p_proof_path, proof_path),
    updated_at = now()
  WHERE id = p_payable_id AND owner_user_id = v_user;
  RETURN jsonb_build_object('outstanding_balance', v_balance, 'idempotent', false, 'payment_id', v_payment_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.personal_wallet_pay_payable_split(uuid, jsonb, uuid, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.personal_wallet_pay_payable_split(uuid, jsonb, uuid, text, date) TO authenticated;
