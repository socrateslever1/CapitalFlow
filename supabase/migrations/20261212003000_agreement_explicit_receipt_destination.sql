CREATE OR REPLACE FUNCTION private.agreement_actor_can_access(p_profile uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO public,private,pg_temp AS $fn$
 SELECT auth.uid() IS NOT NULL AND private.financial_actor_can_access(p_profile)
 AND EXISTS (SELECT 1 FROM public.perfis actor WHERE actor.user_id=auth.uid()
   AND (actor.id=p_profile OR actor.supervisor_id=p_profile));
$fn$;
REVOKE ALL ON FUNCTION private.agreement_actor_can_access(uuid) FROM PUBLIC,anon,authenticated;

-- Recebimentos de acordo: destino obrigatório, independente da fonte histórica.
-- Mantém a alocação de parcelas e o ledger de acordos existentes.
CREATE OR REPLACE FUNCTION private.agreement_move_receipt_destination(
  p_key uuid,p_loan uuid,p_profile uuid,p_amount numeric,p_principal numeric,p_late numeric,p_date date,p_reverse boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public,private,extensions,pg_temp AS $fn$
DECLARE
  r public.wallet_receipt_destinations%rowtype;
  a public.personal_wallet_accounts%rowtype;
  f public.fontes%rowtype;
  v_owner uuid;
  v_reference uuid;
  v_target uuid;
  v_delta numeric;
  v_operation uuid;
  v_reversal uuid := md5('agreement-reversal:'||p_key::text)::uuid;
  v_name text;
BEGIN
  IF auth.uid() IS NULL OR NOT private.agreement_actor_can_access(p_profile)
    OR p_amount IS NULL OR p_amount::text IN ('NaN','Infinity','-Infinity')
    OR p_amount<=0 OR p_amount<>round(p_amount,2) OR p_amount>999999999999.99
    OR p_principal IS NULL OR p_late IS NULL OR p_principal<0 OR p_late<0
    OR p_amount<>round(p_principal+p_late,2) OR p_date IS NULL THEN
    RAISE EXCEPTION 'Recebimento de acordo inválido ou não autorizado.';
  END IF;
  SELECT coalesce(p.user_id,p.id),c.debtor_name INTO v_owner,v_name
    FROM public.contratos c JOIN public.perfis p ON p.id=coalesce(c.profile_id,c.owner_id)
    WHERE c.id=p_loan AND p.id=p_profile;
  IF NOT FOUND THEN RAISE EXCEPTION 'Contrato não pertence ao perfil.'; END IF;
  SELECT * INTO r FROM public.wallet_receipt_destinations WHERE idempotency_key=p_key FOR UPDATE;
  IF NOT FOUND OR r.loan_id IS DISTINCT FROM p_loan
     OR (r.account_id IS NULL)=(r.destination_source_id IS NULL)
     OR r.reversed_at IS NOT NULL THEN
    RAISE EXCEPTION 'Destino do acordo ausente ou inválido.';
  END IF;
  IF p_reverse THEN
    IF r.applied_at IS NULL OR r.applied_kind IS DISTINCT FROM 'AGREEMENT'
       OR r.applied_amount IS DISTINCT FROM p_amount OR r.principal_paid IS DISTINCT FROM p_principal
       OR r.late_fee_paid IS DISTINCT FROM p_late THEN
      RAISE EXCEPTION 'Composição original do recebimento não conciliada.';
    END IF;
  ELSIF r.applied_at IS NOT NULL OR r.owner_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Destino já aplicado ou não autorizado.';
  END IF;
  v_delta := CASE WHEN p_reverse THEN -p_amount ELSE p_amount END;
  IF r.account_id IS NOT NULL THEN
    IF auth.uid() IS DISTINCT FROM r.owner_user_id OR r.owner_user_id IS DISTINCT FROM v_owner
       OR NOT public.can_access_personal_wallet() THEN
      RAISE EXCEPTION 'Conta de destino não autorizada.';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(v_owner::text,19283));
    SELECT * INTO a FROM public.personal_wallet_accounts
     WHERE id=r.account_id AND owner_user_id=v_owner FOR UPDATE;
    IF NOT FOUND OR (NOT p_reverse AND a.archived_at IS NOT NULL) THEN
      RAISE EXCEPTION 'Conta de destino indisponível.';
    END IF;
    IF NOT p_reverse AND EXISTS (SELECT 1 FROM public.personal_wallet_reset_archives z
      WHERE z.owner_user_id=v_owner AND z.restored_at IS NULL
        AND coalesce(z.hidden_ids->'accounts','[]'::jsonb) @> jsonb_build_array(a.id::text)) THEN
      RAISE EXCEPTION 'Conta antiga oculta não pode receber.';
    END IF;
    SELECT source_id INTO v_reference FROM public.capital_source_wallet_references
      WHERE owner_user_id=v_owner AND target_kind='ACCOUNT' AND target_id=a.id;
    IF a.capital_source_id IS NOT NULL AND v_reference IS NOT NULL
      AND a.capital_source_id<>v_reference THEN RAISE EXCEPTION 'Vínculos de Capital divergentes.'; END IF;
    v_target := coalesce(a.capital_source_id,v_reference);
    IF p_reverse AND v_target IS DISTINCT FROM r.routed_source_id THEN
      RAISE EXCEPTION 'Vínculo da conta mudou; concilie o destino antes de estornar.';
    END IF;
    IF a.balance IS NULL OR a.balance::text IN ('NaN','Infinity','-Infinity')
      OR abs(a.balance+v_delta)>999999999999.99 OR (p_reverse AND a.balance<p_amount) THEN
      RAISE EXCEPTION 'Saldo de conta inválido ou insuficiente para estorno.';
    END IF;
  ELSE
    v_target := r.destination_source_id;
    IF p_reverse AND v_target IS DISTINCT FROM r.routed_source_id THEN
      RAISE EXCEPTION 'Fonte original divergente.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.personal_wallet_accounts x
      WHERE x.capital_source_id=v_target AND x.archived_at IS NULL) THEN
      RAISE EXCEPTION 'Esta fonte possui conta espelhada; utilize a conta da Carteira.';
    END IF;
  END IF;
  IF v_target IS NOT NULL THEN
    SELECT * INTO f FROM public.fontes WHERE id=v_target AND profile_id=p_profile FOR UPDATE;
    IF NOT FOUND OR (NOT p_reverse AND f.archived_at IS NOT NULL)
       OR upper(coalesce(f.type,'')) IN ('CARD','MISTO')
       OR f.balance IS NULL OR f.balance::text IN ('NaN','Infinity','-Infinity')
       OR abs(f.balance+v_delta)>999999999999.99 OR (p_reverse AND f.balance<p_amount) THEN
      RAISE EXCEPTION 'Fonte de destino inválida, arquivada ou com saldo insuficiente.';
    END IF;
    IF r.account_id IS NOT NULL AND a.capital_source_id=v_target AND f.balance IS DISTINCT FROM a.balance THEN
      RAISE EXCEPTION 'Saldo da conta e da fonte espelhada divergentes.';
    END IF;
    IF r.account_id IS NULL OR a.capital_source_id IS DISTINCT FROM v_target THEN
      UPDATE public.fontes SET balance=round(balance+v_delta,2) WHERE id=v_target;
    END IF;
  END IF;
  IF r.account_id IS NOT NULL THEN
    IF p_reverse THEN
      SELECT id INTO v_operation FROM public.personal_wallet_account_operations
        WHERE owner_user_id=v_owner AND request_id=p_key AND to_account_id=a.id
          AND operation_type='RECEIPT' AND amount=p_amount AND contract_id=p_loan AND voided_at IS NULL
        FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Recebimento original da Carteira não encontrado.'; END IF;
    END IF;
    UPDATE public.personal_wallet_accounts SET balance=round(balance+v_delta,2),updated_at=now()
     WHERE id=a.id AND owner_user_id=v_owner;
    INSERT INTO public.personal_wallet_account_operations(owner_user_id,request_id,operation_type,
       from_account_id,to_account_id,amount,description,category,operation_date,occurred_at,contract_id)
    VALUES(v_owner,CASE WHEN p_reverse THEN v_reversal ELSE p_key END,
       CASE WHEN p_reverse THEN 'PAYMENT' ELSE 'RECEIPT' END,
       CASE WHEN p_reverse THEN a.id ELSE NULL END,CASE WHEN p_reverse THEN NULL ELSE a.id END,
       p_amount,left(CASE WHEN p_reverse THEN 'Estorno de acordo · ' ELSE 'Recebimento de acordo · ' END
        ||coalesce(nullif(btrim(v_name),''),'Contrato'),240),
       CASE WHEN p_reverse THEN 'Estorno de recebimento' ELSE 'Recebimento de contrato' END,
       p_date,now(),p_loan);
  END IF;
  IF p_reverse THEN
    UPDATE public.wallet_receipt_destinations SET reversed_at=now(),reversal_idempotency_key=v_reversal
      WHERE idempotency_key=p_key;
  ELSE
    UPDATE public.wallet_receipt_destinations SET applied_at=now(),applied_kind='AGREEMENT',
      applied_amount=p_amount,principal_paid=p_principal,interest_paid=0,late_fee_paid=p_late,
      principal_source_id=v_target,profit_source_id=CASE WHEN p_late>0 THEN v_target ELSE NULL END,
      routed_source_id=v_target WHERE idempotency_key=p_key;
  END IF;
  RETURN v_target;
END;
$fn$;
REVOKE ALL ON FUNCTION private.agreement_move_receipt_destination(uuid,uuid,uuid,numeric,numeric,numeric,date,boolean) FROM PUBLIC,anon,authenticated;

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
  v_route public.wallet_receipt_destinations%rowtype;
  v_key uuid;
  v_existing_amount numeric;
  v_destination_name text;
BEGIN
  IF p_agreement_id IS NULL OR p_installment_id IS NULL THEN
    RAISE EXCEPTION 'Acordo e parcela sao obrigatorios.';
  END IF;

  IF COALESCE(trim(p_idempotency_key), '') = '' THEN
    RAISE EXCEPTION 'Chave de idempotencia obrigatoria.';
  END IF;

  IF p_amount IS NULL OR p_amount::text IN ('NaN','Infinity','-Infinity') OR p_amount <> round(p_amount, 2) OR p_amount > 999999999999.99 OR p_amount <= 0 OR p_payment_date IS NULL THEN
    RAISE EXCEPTION 'Valor do pagamento deve ser maior que zero.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));

  v_key := p_idempotency_key::uuid;
  SELECT a.loan_id, a.profile_id, a.status, c.source_id
  INTO v_loan_id, v_profile_id, v_agreement_status, v_source_id
  FROM public.acordos_inadimplencia a
  JOIN public.contratos c ON c.id = a.loan_id
  WHERE a.id = p_agreement_id
  FOR UPDATE OF a, c;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Acordo nao encontrado.';
  END IF;

  IF auth.uid() IS NULL OR NOT private.agreement_actor_can_access(v_profile_id) THEN
    RAISE EXCEPTION 'Acesso negado ao perfil financeiro do acordo.';
  END IF;
  SELECT * INTO v_route FROM public.wallet_receipt_destinations
   WHERE idempotency_key = v_key FOR UPDATE;
  IF NOT FOUND OR v_route.loan_id IS DISTINCT FROM v_loan_id
     OR v_route.owner_user_id IS DISTINCT FROM auth.uid()
     OR (v_route.account_id IS NULL) = (v_route.destination_source_id IS NULL) THEN
    RAISE EXCEPTION 'Selecione uma conta ou fonte ativa para receber. Atualize o aplicativo se necessário.';
  END IF;
  SELECT COALESCE(payment_group_id,id), reversed_at
    INTO v_existing_group, v_existing_reversed
    FROM public.acordo_pagamentos
   WHERE idempotency_key = p_idempotency_key AND acordo_id = p_agreement_id
     AND parcela_id = p_installment_id AND profile_id = v_profile_id;
  IF FOUND THEN
    SELECT sum(amount) INTO v_existing_amount FROM public.acordo_pagamentos
     WHERE payment_group_id = v_existing_group;
    IF v_existing_reversed IS NOT NULL OR v_route.reversed_at IS NOT NULL
       OR v_route.applied_kind IS DISTINCT FROM 'AGREEMENT'
       OR v_route.applied_at IS NULL OR v_existing_amount IS DISTINCT FROM p_amount
       OR NOT EXISTS (SELECT 1 FROM public.transacoes t
          WHERE t.loan_id=v_loan_id AND t.profile_id=v_profile_id
            AND t.meta->>'payment_group_id'=v_existing_group::text
            AND t.meta->>'receipt_payment_date'=p_payment_date::text
            AND t.meta->>'receipt_forgive_late_fee'=coalesce(p_forgive_late_fee,false)::text) THEN
      RAISE EXCEPTION 'Requisição de acordo já processada com dados diferentes ou estornada.';
    END IF;
    RETURN jsonb_build_object('ok',true,'idempotent',true,'payment_group_id',v_existing_group);
  END IF;
  IF v_route.applied_at IS NOT NULL OR v_route.reversed_at IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.acordo_pagamentos WHERE idempotency_key=p_idempotency_key) THEN
    RAISE EXCEPTION 'Chave de recebimento já utilizada.';
  END IF;
  IF upper(COALESCE(v_agreement_status, '')) NOT IN ('ATIVO', 'ACTIVE') THEN
    RAISE EXCEPTION 'Acordo nao esta ativo.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.contratos WHERE id=v_loan_id AND (coalesce(is_archived,false) OR archived_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'Contrato arquivado não pode receber.';
  END IF;
  -- The agreement allocation is independent from its historical funding origin.
  v_source_id := NULL;
  v_profit_source_id := NULL;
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

  IF NOT coalesce(p_forgive_late_fee,false) AND v_days_late > 0 THEN
    v_late_due := round(v_target_open * 0.01 * v_days_late, 2);
  END IF;

  v_remaining := round(p_amount, 2);
  v_late_paid := least(v_remaining, v_late_due);
  v_remaining := round(v_remaining - v_late_paid, 2);
  v_target_principal_paid := least(v_remaining, v_target_open);
  v_remaining := round(v_remaining - v_target_principal_paid, 2);
  v_total_principal := v_target_principal_paid;
  v_target_new_paid := round(v_target_paid + v_target_principal_paid, 2);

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

  v_source_id := private.agreement_move_receipt_destination(v_key,v_loan_id,v_profile_id,
    round(v_total_principal+v_late_paid,2),v_total_principal,v_late_paid,p_payment_date,false);
  v_profit_source_id := CASE WHEN v_late_paid>0 THEN v_source_id ELSE NULL END;
  IF v_route.account_id IS NOT NULL THEN
    SELECT nickname INTO v_destination_name FROM public.personal_wallet_accounts WHERE id=v_route.account_id;
  ELSE
    SELECT name INTO v_destination_name FROM public.fontes WHERE id=v_source_id;
  END IF;
  UPDATE public.acordo_pagamentos SET source_id=v_source_id,profit_source_id=v_profit_source_id
    WHERE payment_group_id=v_group_id AND profile_id=v_profile_id;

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
      p_idempotency_key, COALESCE(private.financial_actor_profile_id(), v_profile_id), 'ACORDO',
      jsonb_build_object(
        'agreement_id', p_agreement_id,
        'agreement_installment_id', p_installment_id,
        'payment_group_id', v_group_id,
        'allocations', v_allocations,
        'origem', 'process_agreement_payment_atomic',
        'destination_name', v_destination_name,
        'destination_account_id', v_route.account_id,
        'destination_source_id', v_source_id,
        'receipt_payment_date', p_payment_date,
        'receipt_forgive_late_fee', coalesce(p_forgive_late_fee,false)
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
      p_idempotency_key || '_lucro', COALESCE(private.financial_actor_profile_id(), v_profile_id), 'ACORDO',
      jsonb_build_object(
        'agreement_id', p_agreement_id,
        'agreement_installment_id', p_installment_id,
        'payment_group_id', v_group_id,
        'origem', 'process_agreement_payment_atomic',
        'destination_name', v_destination_name,
        'destination_account_id', v_route.account_id,
        'destination_source_id', v_source_id,
        'receipt_payment_date', p_payment_date,
        'receipt_forgive_late_fee', coalesce(p_forgive_late_fee,false)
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
$function$
;

CREATE OR REPLACE FUNCTION public.reverse_agreement_payment_atomic(p_agreement_id uuid, p_installment_id uuid, p_operator_id uuid DEFAULT NULL::uuid, p_reason text DEFAULT 'Estorno solicitado pelo operador'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_loan_id uuid;
  v_profile_id uuid;
  v_group_id uuid;
  v_base_key text;
  v_source_id uuid;
  v_profit_source_id uuid;
  v_total_principal numeric := 0;
  v_total_late numeric := 0;
  v_row record;
  v_amount numeric;
  v_current_paid numeric;
  v_new_paid numeric;
  v_original_tx uuid;
  v_original_profit_tx uuid;
  v_actor_allowed boolean := false;
  v_route public.wallet_receipt_destinations%rowtype;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_agreement_id::text || ':' || p_installment_id::text, 0));

  SELECT a.loan_id, a.profile_id
  INTO v_loan_id, v_profile_id
  FROM public.acordos_inadimplencia a
  WHERE a.id = p_agreement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Acordo nao encontrado.';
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

  SELECT COALESCE(ap.payment_group_id, ap.id)
  INTO v_group_id
  FROM public.acordo_pagamentos ap
  WHERE ap.acordo_id = p_agreement_id
    AND ap.parcela_id = p_installment_id
    AND ap.reversed_at IS NULL
    AND ap.payment_group_id IS NOT NULL
  ORDER BY ap.paid_at DESC NULLS LAST, ap.id DESC
  LIMIT 1;

  IF v_group_id IS NULL THEN
    IF EXISTS (
      SELECT 1
      FROM public.acordo_pagamentos ap
      WHERE ap.acordo_id = p_agreement_id
        AND ap.parcela_id = p_installment_id
        AND ap.reversed_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Pagamento legado sem grupo atomico. Reconciliacao auditada e obrigatoria antes do estorno.';
    END IF;
    RAISE EXCEPTION 'Nenhum pagamento ativo encontrado para esta parcela.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.acordo_pagamentos ap
    WHERE ap.payment_group_id = v_group_id
      AND ap.principal_amount IS NULL
  ) THEN
    RAISE EXCEPTION 'Grupo de pagamento legado sem composicao financeira confiavel.';
  END IF;

  SELECT ap.idempotency_key, ap.source_id, ap.profit_source_id
  INTO v_base_key, v_source_id, v_profit_source_id
  FROM public.acordo_pagamentos ap
  WHERE ap.payment_group_id = v_group_id
    AND ap.idempotency_key IS NOT NULL
  ORDER BY ap.paid_at ASC NULLS LAST
  LIMIT 1;

  IF COALESCE(v_base_key, '') = '' THEN
    RAISE EXCEPTION 'Grupo de pagamento sem chave de idempotencia.';
  END IF;

  FOR v_row IN
    SELECT ap.*, agp.amount AS installment_amount,
           greatest(COALESCE(agp.paid_amount, 0), COALESCE(agp.valor_pago, 0), 0) AS installment_paid,
           COALESCE(agp.due_date, agp.data_vencimento) AS due_date
    FROM public.acordo_pagamentos ap
    JOIN public.acordo_parcelas agp ON agp.id = ap.parcela_id
    WHERE ap.payment_group_id = v_group_id
      AND ap.reversed_at IS NULL
    ORDER BY ap.paid_at ASC, ap.id
    FOR UPDATE OF ap, agp
  LOOP
    v_amount := greatest(COALESCE(v_row.principal_amount, 0), 0);
    v_total_principal := round(v_total_principal + v_amount, 2);
    v_total_late := round(v_total_late + greatest(COALESCE(v_row.late_fee_amount, 0), 0), 2);
    v_current_paid := greatest(COALESCE(v_row.installment_paid, 0), 0);
    v_new_paid := greatest(round(v_current_paid - v_amount, 2), 0);

    UPDATE public.acordo_parcelas
    SET paid_amount = v_new_paid,
        valor_pago = v_new_paid,
        status = CASE
          WHEN v_new_paid + 0.05 >= greatest(COALESCE(amount, 0), COALESCE(valor, 0), 0) THEN 'PAGO'
          WHEN COALESCE(due_date, data_vencimento) < (now() AT TIME ZONE 'America/Manaus')::date THEN 'ATRASADO'
          WHEN v_new_paid > 0.05 THEN 'PARCIAL'
          ELSE 'PENDENTE'
        END,
        paid_at = CASE
          WHEN v_new_paid + 0.05 >= greatest(COALESCE(amount, 0), COALESCE(valor, 0), 0) THEN paid_at
          ELSE NULL
        END,
        data_pagamento = CASE
          WHEN v_new_paid + 0.05 >= greatest(COALESCE(amount, 0), COALESCE(valor, 0), 0) THEN data_pagamento
          ELSE NULL
        END
    WHERE id = v_row.parcela_id;
  END LOOP;

  UPDATE public.acordo_pagamentos
  SET reversed_at = now(),
      reversed_by = COALESCE(private.financial_actor_profile_id(), v_profile_id),
      reversal_reason = left(COALESCE(NULLIF(trim(p_reason), ''), 'Estorno solicitado pelo operador'), 500)
  WHERE payment_group_id = v_group_id
    AND reversed_at IS NULL;

  SELECT * INTO v_route FROM public.wallet_receipt_destinations
    WHERE idempotency_key::text=v_base_key AND loan_id=v_loan_id AND applied_kind='AGREEMENT'
    FOR UPDATE;
  IF FOUND THEN
    PERFORM private.agreement_move_receipt_destination(v_route.idempotency_key,v_loan_id,v_profile_id,
      round(v_total_principal+v_total_late,2),v_total_principal,v_total_late,
      (now() AT TIME ZONE 'America/Manaus')::date,true);
  ELSE
  IF v_source_id IS NOT NULL AND v_total_principal > 0 THEN
    UPDATE public.fontes
    SET balance = COALESCE(balance, 0) - v_total_principal
    WHERE id = v_source_id;
  END IF;

  IF v_total_late > 0 THEN
    IF v_profit_source_id IS NOT NULL THEN
      UPDATE public.fontes
      SET balance = COALESCE(balance, 0) - v_total_late
      WHERE id = v_profit_source_id;
    ELSE
      UPDATE public.perfis
      SET interest_balance = COALESCE(interest_balance, 0) - v_total_late
      WHERE id = v_profile_id;
    END IF;
  END IF;

  END IF;

  SELECT id INTO v_original_tx
  FROM public.transacoes
  WHERE idempotency_key = v_base_key
  ORDER BY created_at DESC NULLS LAST
  LIMIT 1;

  IF v_original_tx IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.transacoes WHERE reversed_of_transaction_id = v_original_tx) THEN
    INSERT INTO public.transacoes (
      id, profile_id, loan_id, source_id, type, amount,
      principal_delta, interest_delta, late_fee_delta, date,
      notes, category, idempotency_key, operator_id, payment_type,
      reversed_of_transaction_id, original_tx_id, meta
    ) VALUES (
      gen_random_uuid(), v_profile_id, v_loan_id, v_source_id,
      'AGREEMENT_PAYMENT_REVERSED', -v_total_principal,
      -v_total_principal, 0, 0, (now() AT TIME ZONE 'America/Manaus')::date,
      'Estorno atomico de pagamento de acordo: ' || left(COALESCE(p_reason, ''), 300),
      'ESTORNO', 'agreement-reversal:' || v_group_id::text,
      COALESCE(private.financial_actor_profile_id(), v_profile_id), 'ACORDO',
      v_original_tx, v_original_tx,
      jsonb_build_object('agreement_id', p_agreement_id, 'payment_group_id', v_group_id, 'reversal', true, 'destination_account_id', v_route.account_id, 'destination_source_id', v_route.routed_source_id, 'destination_name', (SELECT t.meta->>'destination_name' FROM public.transacoes t WHERE t.id=v_original_tx))
    );
  END IF;

  SELECT id INTO v_original_profit_tx
  FROM public.transacoes
  WHERE idempotency_key = v_base_key || '_lucro'
  ORDER BY created_at DESC NULLS LAST
  LIMIT 1;

  IF v_original_profit_tx IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.transacoes WHERE reversed_of_transaction_id = v_original_profit_tx) THEN
    INSERT INTO public.transacoes (
      id, profile_id, loan_id, source_id, type, amount,
      principal_delta, interest_delta, late_fee_delta, date,
      notes, category, idempotency_key, operator_id, payment_type,
      reversed_of_transaction_id, original_tx_id, meta
    ) VALUES (
      gen_random_uuid(), v_profile_id, v_loan_id, v_profit_source_id,
      'AGREEMENT_PAYMENT_REVERSED', -v_total_late,
      0, 0, -v_total_late, (now() AT TIME ZONE 'America/Manaus')::date,
      'Estorno de encargo de pagamento de acordo: ' || left(COALESCE(p_reason, ''), 300),
      'ESTORNO', 'agreement-reversal:' || v_group_id::text || ':lucro',
      COALESCE(private.financial_actor_profile_id(), v_profile_id), 'ACORDO',
      v_original_profit_tx, v_original_profit_tx,
      jsonb_build_object('agreement_id', p_agreement_id, 'payment_group_id', v_group_id, 'reversal', true, 'destination_account_id', v_route.account_id, 'destination_source_id', v_route.routed_source_id, 'destination_name', (SELECT t.meta->>'destination_name' FROM public.transacoes t WHERE t.id=v_original_profit_tx))
    );
  END IF;

  UPDATE public.acordos_inadimplencia
  SET status = 'ATIVO', updated_at = now()
  WHERE id = p_agreement_id;

  UPDATE public.contratos
  SET status = 'EM_ACORDO', acordo_ativo_id = p_agreement_id
  WHERE id = v_loan_id;

  RETURN jsonb_build_object(
    'ok', true,
    'payment_group_id', v_group_id,
    'principal_reversed', v_total_principal,
    'late_fee_reversed', v_total_late
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.process_agreement_payment_routed(
 p_idempotency_key uuid,p_agreement_id uuid,p_installment_id uuid,p_amount numeric,
 p_destination_account_id uuid,p_destination_source_id uuid,
 p_forgive_late_fee boolean DEFAULT false,p_payment_date date DEFAULT CURRENT_DATE
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public,private,extensions,pg_temp AS $fn$
DECLARE v_loan uuid; v_profile uuid; v_route public.wallet_receipt_destinations%rowtype;
BEGIN
 IF auth.uid() IS NULL OR p_idempotency_key IS NULL
    OR (p_destination_account_id IS NULL)=(p_destination_source_id IS NULL) THEN
   RAISE EXCEPTION 'Selecione exatamente uma conta ou fonte para receber.';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,0));
 SELECT a.loan_id,a.profile_id INTO v_loan,v_profile FROM public.acordos_inadimplencia a JOIN public.contratos c ON c.id=a.loan_id WHERE a.id=p_agreement_id FOR UPDATE OF a,c;
 IF NOT FOUND OR NOT private.agreement_actor_can_access(v_profile) THEN RAISE EXCEPTION 'Acordo não autorizado.'; END IF;
 SELECT * INTO v_route FROM public.wallet_receipt_destinations WHERE idempotency_key=p_idempotency_key FOR UPDATE;
 IF FOUND THEN
   IF v_route.owner_user_id IS DISTINCT FROM auth.uid() OR v_route.loan_id IS DISTINCT FROM v_loan
     OR v_route.account_id IS DISTINCT FROM p_destination_account_id
     OR v_route.destination_source_id IS DISTINCT FROM p_destination_source_id THEN
     RAISE EXCEPTION 'Chave de recebimento já vinculada a outro destino.';
   END IF;
 ELSE
   PERFORM public.personal_wallet_set_receipt_destination(p_idempotency_key,v_loan,p_destination_account_id,p_destination_source_id);
 END IF;
 RETURN public.process_agreement_payment_atomic(p_idempotency_key::text,p_agreement_id,p_installment_id,p_amount,
    private.financial_actor_profile_id(),coalesce(p_forgive_late_fee,false),p_payment_date);
END;
$fn$;
REVOKE ALL ON FUNCTION public.process_agreement_payment_routed(uuid,uuid,uuid,numeric,uuid,uuid,boolean,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.process_agreement_payment_routed(uuid,uuid,uuid,numeric,uuid,uuid,boolean,date) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_agreement_receipt_destinations(p_agreement_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO public,private,pg_temp AS $fn$
DECLARE v_profile uuid; v_owner uuid; v_sources jsonb; v_accounts jsonb := '[]'::jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sessão expirada.'; END IF;
 SELECT a.profile_id,coalesce(p.user_id,p.id) INTO v_profile,v_owner
   FROM public.acordos_inadimplencia a JOIN public.perfis p ON p.id=a.profile_id WHERE a.id=p_agreement_id;
 IF NOT FOUND OR NOT private.agreement_actor_can_access(v_profile) THEN RAISE EXCEPTION 'Acordo não autorizado.'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name) ORDER BY f.name,f.id),'[]'::jsonb)
   INTO v_sources FROM public.fontes f WHERE f.profile_id=v_profile AND f.archived_at IS NULL
   AND upper(coalesce(f.type,'')) NOT IN ('CARD','MISTO')
   AND NOT EXISTS (SELECT 1 FROM public.personal_wallet_accounts x WHERE x.capital_source_id=f.id AND x.archived_at IS NULL);
 IF v_owner=auth.uid() AND public.can_access_personal_wallet() THEN
   SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.nickname,'bank',a.bank_name) ORDER BY a.nickname,a.id),'[]'::jsonb)
     INTO v_accounts FROM public.personal_wallet_accounts a WHERE a.owner_user_id=v_owner AND a.archived_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.personal_wallet_reset_archives z WHERE z.owner_user_id=v_owner
       AND z.restored_at IS NULL AND coalesce(z.hidden_ids->'accounts','[]'::jsonb) @> jsonb_build_array(a.id::text));
 END IF;
 RETURN jsonb_build_object('accounts',v_accounts,'sources',v_sources);
END;
$fn$;
REVOKE ALL ON FUNCTION public.list_agreement_receipt_destinations(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_agreement_receipt_destinations(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
