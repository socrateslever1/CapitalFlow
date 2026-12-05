-- Estorno atômico de transferências e pagamentos de compromissos.
-- Nenhum valor histórico é recalculado ou alterado pela instalação.
ALTER TABLE public.personal_wallet_payable_payments ADD COLUMN IF NOT EXISTS reversed_at timestamptz;
ALTER TABLE public.personal_wallet_payable_payment_sources ADD COLUMN IF NOT EXISTS account_operation_id uuid
  REFERENCES public.personal_wallet_account_operations(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX IF NOT EXISTS wallet_payable_source_account_operation_uidx
  ON public.personal_wallet_payable_payment_sources(account_operation_id) WHERE account_operation_id IS NOT NULL;

-- Vincula exclusivamente registros legados comprovados pelo mesmo xid e timestamp
-- transacional, mesma conta, valor, titular e correspondência recíproca única.
WITH candidates AS (
 SELECT s.id AS source_id,o.id AS operation_id,
 count(*) OVER (PARTITION BY s.id) AS source_count,
 count(*) OVER (PARTITION BY o.id) AS operation_count
 FROM public.personal_wallet_payable_payment_sources s
 JOIN public.personal_wallet_payable_payments p ON p.id=s.payment_id AND p.owner_user_id=s.owner_user_id
 JOIN public.personal_wallet_account_operations o ON o.owner_user_id=s.owner_user_id
  AND o.operation_type='PAYMENT' AND o.category='Contas a pagar'
  AND o.from_account_id=s.account_id AND o.amount=s.principal_amount
  AND o.created_at=s.created_at AND o.xmin=s.xmin AND p.paid_at=s.created_at
 WHERE s.source_kind='ACCOUNT' AND s.account_operation_id IS NULL
)
UPDATE public.personal_wallet_payable_payment_sources s SET account_operation_id=c.operation_id
FROM candidates c WHERE s.id=c.source_id AND c.source_count=1 AND c.operation_count=1
 AND NOT EXISTS (SELECT 1 FROM public.personal_wallet_payable_payment_sources other WHERE other.account_operation_id=c.operation_id);

CREATE OR REPLACE FUNCTION public.personal_wallet_pay_payable_split(p_payable_id uuid, p_sources jsonb, p_request_id uuid, p_proof_path text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_user uuid:=auth.uid(); v_payable public.personal_wallet_payables%rowtype; v_old public.personal_wallet_payable_payments%rowtype; v_payment_id uuid; v_account_operation_id uuid; v_total numeric(14,2):=0; v_balance numeric(14,2); v_card_charge numeric(14,2); v_interest numeric(14,2); v_expense uuid; v_row jsonb; v_kind text; v_id uuid; v_amount numeric(14,2); v_rate numeric(8,4); v_account_count integer:=0; v_card_count integer:=0;
BEGIN
IF v_user IS NULL OR NOT public.can_access_personal_wallet() OR p_request_id IS NULL OR jsonb_typeof(p_sources)<>'array' OR jsonb_array_length(p_sources)<1 OR jsonb_array_length(p_sources)>4 THEN RAISE EXCEPTION 'Fontes de pagamento invalidas'; END IF;
SELECT * INTO v_old FROM public.personal_wallet_payable_payments WHERE owner_user_id=v_user AND request_id=p_request_id;
IF FOUND THEN SELECT outstanding_balance INTO v_balance FROM public.personal_wallet_payables WHERE id=p_payable_id AND owner_user_id=v_user; RETURN jsonb_build_object('outstanding_balance',v_balance,'idempotent',true); END IF;
SELECT * INTO v_payable FROM public.personal_wallet_payables WHERE id=p_payable_id AND owner_user_id=v_user FOR UPDATE;
IF NOT FOUND OR v_payable.status IN ('PAID','CANCELED') THEN RAISE EXCEPTION 'Divida indisponivel'; END IF;
FOR v_row IN SELECT value FROM jsonb_array_elements(p_sources) LOOP
v_kind:=upper(v_row->>'kind'); v_id:=(v_row->>'id')::uuid; v_amount:=round((v_row->>'amount')::numeric,2); v_rate:=coalesce((v_row->>'interestRate')::numeric,0);
IF v_amount<=0 OR v_rate<0 OR v_rate>100 OR v_kind NOT IN ('ACCOUNT','CARD') THEN RAISE EXCEPTION 'Fonte de pagamento invalida'; END IF;
IF v_kind='ACCOUNT' THEN v_account_count:=v_account_count+1; ELSE v_card_count:=v_card_count+1; END IF;
IF v_account_count>2 OR v_card_count>2 THEN RAISE EXCEPTION 'Use no maximo duas contas e dois cartoes'; END IF; v_total:=v_total+v_amount; END LOOP;
IF v_total>v_payable.outstanding_balance THEN RAISE EXCEPTION 'Pagamento maior que o saldo'; END IF;
INSERT INTO public.personal_wallet_payable_payments(owner_user_id,payable_id,amount,proof_path,request_id) VALUES(v_user,p_payable_id,v_total,p_proof_path,p_request_id) RETURNING id INTO v_payment_id;
FOR v_row IN SELECT value FROM jsonb_array_elements(p_sources) LOOP
v_kind:=upper(v_row->>'kind'); v_id:=(v_row->>'id')::uuid; v_amount:=round((v_row->>'amount')::numeric,2); v_rate:=coalesce((v_row->>'interestRate')::numeric,0);
IF v_kind='ACCOUNT' THEN
PERFORM 1 FROM public.personal_wallet_accounts WHERE id=v_id AND owner_user_id=v_user AND balance>=v_amount FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Conta sem saldo suficiente ou nao encontrada'; END IF;
UPDATE public.personal_wallet_accounts SET balance=balance-v_amount,updated_at=now() WHERE id=v_id AND owner_user_id=v_user;
INSERT INTO public.personal_wallet_account_operations(owner_user_id,request_id,operation_type,from_account_id,amount,description,category,operation_date) VALUES(v_user,gen_random_uuid(),'PAYMENT',v_id,v_amount,'Pagamento: '||v_payable.creditor_name,'Contas a pagar',current_date) RETURNING id INTO v_account_operation_id;
INSERT INTO public.personal_wallet_payable_payment_sources(owner_user_id,payment_id,source_kind,account_id,principal_amount,account_operation_id) VALUES(v_user,v_payment_id,'ACCOUNT',v_id,v_amount,v_account_operation_id);
ELSE
v_interest:=round(v_amount*v_rate/100,2); v_card_charge:=round(v_amount+v_interest,2);
PERFORM 1 FROM public.personal_wallet_cards WHERE id=v_id AND owner_user_id=v_user AND status='ACTIVE' AND credit_limit-used_limit>=v_card_charge FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Cartao sem limite suficiente ou nao encontrado'; END IF;
v_expense:=public.personal_wallet_create_expense('Pagamento com cartão: '||v_payable.creditor_name,v_card_charge,coalesce(v_payable.category,'Contas a pagar'),current_date,NULL,null,v_id,'PENDING',1,null,'Pagamento dividido; juros do cartao',gen_random_uuid());
INSERT INTO public.personal_wallet_payable_payment_sources(owner_user_id,payment_id,source_kind,card_id,expense_id,principal_amount,interest_rate,interest_amount) VALUES(v_user,v_payment_id,'CARD',v_id,v_expense,v_amount,v_rate,v_interest); END IF; END LOOP;
v_balance:=round(v_payable.outstanding_balance-v_total,2);
UPDATE public.personal_wallet_payables SET outstanding_balance=v_balance,status=CASE WHEN v_balance=0 THEN 'PAID' ELSE 'PARTIAL' END,paid_at=CASE WHEN v_balance=0 THEN now() ELSE NULL END,proof_path=coalesce(p_proof_path,proof_path),updated_at=now() WHERE id=p_payable_id AND owner_user_id=v_user;
RETURN jsonb_build_object('outstanding_balance',v_balance,'idempotent',false,'payment_id',v_payment_id); END;$function$;

-- Helper privado: compensa uma linha original uma única vez, preservando ambas na auditoria.
CREATE OR REPLACE FUNCTION private.wallet_reverse_statement_account_leg(p_owner uuid,p_operation_id uuid,p_type text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_op public.personal_wallet_account_operations%ROWTYPE; v_reverse uuid; v_locked integer;
BEGIN
 IF p_owner IS DISTINCT FROM auth.uid() OR NOT public.can_access_personal_wallet() THEN
  RAISE EXCEPTION 'Acesso não autorizado.';
 END IF;
 SELECT * INTO v_op FROM public.personal_wallet_account_operations WHERE id=p_operation_id AND owner_user_id=p_owner FOR UPDATE;
 IF NOT FOUND OR v_op.operation_type<>p_type OR v_op.voided_at IS NOT NULL OR v_op.voids_operation_id IS NOT NULL
  OR v_op.contract_id IS NOT NULL OR v_op.installment_id IS NOT NULL OR v_op.charge_id IS NOT NULL
  OR v_op.from_account_id IS NULL OR v_op.amount<=0
  OR p_type NOT IN ('TRANSFER','PAYMENT')
  OR (p_type='TRANSFER' AND (v_op.to_account_id IS NULL OR v_op.to_account_id=v_op.from_account_id))
  OR (p_type='PAYMENT' AND (v_op.to_account_id IS NOT NULL OR v_op.category<>'Contas a pagar')) THEN
  RAISE EXCEPTION 'Movimentação não elegível para este estorno.';
 END IF;
 IF EXISTS (SELECT 1 FROM public.personal_wallet_pending_operations p, jsonb_each(p.mutation_requests) e
  WHERE p.owner_user_id=p_owner AND e.value->>'operation_id'=p_operation_id::text) THEN
  RAISE EXCEPTION 'Movimentação originada de lançamento pendente.';
 END IF;
 SELECT count(*) INTO v_locked FROM (SELECT a.id FROM public.personal_wallet_accounts a
  WHERE a.owner_user_id=p_owner AND a.id IN(v_op.from_account_id,v_op.to_account_id) ORDER BY a.id FOR UPDATE) locked;
 IF v_locked<>(CASE WHEN p_type='TRANSFER' THEN 2 ELSE 1 END) THEN RAISE EXCEPTION 'Conta original indisponível.'; END IF;
 -- Estorno contábil: restaura o débito original mesmo se a conta receptora já gastou o crédito.
 UPDATE public.personal_wallet_accounts SET balance=balance+v_op.amount,updated_at=now()
 WHERE id=v_op.from_account_id AND owner_user_id=p_owner;
 IF p_type='TRANSFER' THEN
  UPDATE public.personal_wallet_accounts SET balance=balance-v_op.amount,updated_at=now()
  WHERE id=v_op.to_account_id AND owner_user_id=p_owner;
 END IF;
 INSERT INTO public.personal_wallet_account_operations(owner_user_id,request_id,operation_type,from_account_id,to_account_id,amount,
 description,category,operation_date,voided_at,voids_operation_id)
 VALUES(p_owner,gen_random_uuid(),CASE WHEN p_type='TRANSFER' THEN 'TRANSFER' ELSE 'INCOME' END,
 v_op.to_account_id,v_op.from_account_id,v_op.amount,left('Estorno: '||v_op.description,240),'Estorno de lançamento',
 (now() AT TIME ZONE 'America/Manaus')::date,now(),v_op.id) RETURNING id INTO v_reverse;
 UPDATE public.personal_wallet_account_operations SET voided_at=now() WHERE id=v_op.id AND owner_user_id=p_owner;
 RETURN v_reverse;
END; $$;
REVOKE ALL ON FUNCTION private.wallet_reverse_statement_account_leg(uuid,uuid,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.personal_wallet_reverse_payable_payment(p_payment_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_owner uuid:=auth.uid(); v_payment public.personal_wallet_payable_payments%ROWTYPE;
 v_debt public.personal_wallet_payables%ROWTYPE; v_source public.personal_wallet_payable_payment_sources%ROWTYPE;
 v_expense public.personal_wallet_expenses%ROWTYPE; v_operation uuid; v_debt_id uuid; v_source_count integer; v_total numeric;
 v_accounts uuid[]:='{}'; v_expenses uuid[]:='{}'; v_new numeric; v_active_total numeric;
BEGIN
 IF v_owner IS NULL OR NOT public.can_access_personal_wallet() OR p_payment_id IS NULL THEN RAISE EXCEPTION 'Acesso não autorizado.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_owner::text,18273));
 SELECT payable_id INTO v_debt_id FROM public.personal_wallet_payable_payments WHERE id=p_payment_id AND owner_user_id=v_owner;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pagamento não encontrado.'; END IF;
 SELECT * INTO v_debt FROM public.personal_wallet_payables WHERE id=v_debt_id AND owner_user_id=v_owner FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Dívida não encontrada.'; END IF;
 SELECT * INTO v_payment FROM public.personal_wallet_payable_payments WHERE id=p_payment_id AND owner_user_id=v_owner FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pagamento não encontrado.'; END IF;
 IF v_payment.reversed_at IS NOT NULL THEN RETURN v_payment.id; END IF;
 IF v_debt.status='CANCELED' THEN RAISE EXCEPTION 'Dívida cancelada: confira o histórico antes de estornar.'; END IF;
 SELECT coalesce(sum(amount),0) INTO v_active_total FROM public.personal_wallet_payable_payments
 WHERE payable_id=v_debt.id AND owner_user_id=v_owner AND reversed_at IS NULL;
 IF v_active_total<>v_debt.total_amount-v_debt.outstanding_balance THEN
  RAISE EXCEPTION 'Histórico da dívida divergente. Nenhum valor foi alterado.';
 END IF;
 v_new:=v_debt.outstanding_balance+v_payment.amount;
 IF v_new>v_debt.total_amount THEN RAISE EXCEPTION 'Estorno excede o total da dívida.'; END IF;
 SELECT count(*),coalesce(sum(principal_amount),0) INTO v_source_count,v_total
 FROM public.personal_wallet_payable_payment_sources WHERE payment_id=v_payment.id AND owner_user_id=v_owner;
 IF v_source_count>0 THEN
  IF v_total<>v_payment.amount OR v_payment.account_id IS NOT NULL OR v_payment.card_id IS NOT NULL OR v_payment.expense_id IS NOT NULL THEN
   RAISE EXCEPTION 'Origens do pagamento divergentes.';
  END IF;
  FOR v_source IN SELECT * FROM public.personal_wallet_payable_payment_sources
   WHERE payment_id=v_payment.id AND owner_user_id=v_owner ORDER BY id FOR UPDATE
  LOOP
   IF v_source.source_kind='ACCOUNT' THEN
    IF v_source.account_operation_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.personal_wallet_account_operations o
     WHERE o.id=v_source.account_operation_id AND o.owner_user_id=v_owner AND o.from_account_id=v_source.account_id
     AND o.amount=v_source.principal_amount AND o.operation_type='PAYMENT' AND o.category='Contas a pagar') THEN
     RAISE EXCEPTION 'Origem bancária sem vínculo inequívoco. Nenhum valor foi alterado.';
    END IF;
    v_accounts:=array_append(v_accounts,v_source.account_operation_id);
   ELSIF v_source.source_kind='CARD' THEN
    IF v_source.expense_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.personal_wallet_expenses e
     WHERE e.id=v_source.expense_id AND e.owner_user_id=v_owner AND e.card_id=v_source.card_id
     AND e.amount=v_source.principal_amount+v_source.interest_amount) THEN
     RAISE EXCEPTION 'Origem no cartão divergente.';
    END IF;
    v_expenses:=array_append(v_expenses,v_source.expense_id);
   ELSE RAISE EXCEPTION 'Origem de pagamento desconhecida.'; END IF;
  END LOOP;
 ELSE
  -- Pagamento simples ou divisão legada entre uma conta e um cartão.
  v_total:=v_payment.amount;
  IF v_payment.card_id IS NOT NULL THEN
   SELECT * INTO v_expense FROM public.personal_wallet_expenses WHERE id=v_payment.expense_id
    AND owner_user_id=v_owner AND card_id=v_payment.card_id FOR UPDATE;
   IF NOT FOUND OR v_expense.amount<=coalesce(v_payment.card_interest_amount,0) THEN RAISE EXCEPTION 'Compra financiada não encontrada.'; END IF;
   v_total:=v_total-(v_expense.amount-coalesce(v_payment.card_interest_amount,0));
   v_expenses:=array_append(v_expenses,v_expense.id);
  ELSIF v_payment.expense_id IS NOT NULL THEN RAISE EXCEPTION 'Origem do cartão indisponível.'; END IF;
  IF v_payment.account_id IS NOT NULL THEN
   SELECT id INTO v_operation FROM public.personal_wallet_account_operations WHERE owner_user_id=v_owner
    AND request_id=v_payment.request_id AND from_account_id=v_payment.account_id AND operation_type='PAYMENT'
    AND category='Contas a pagar' AND amount=v_total;
   IF NOT FOUND OR v_total<=0 THEN RAISE EXCEPTION 'Débito original não localizado.'; END IF;
   v_accounts:=array_append(v_accounts,v_operation);
  ELSIF v_total<>0 AND (v_payment.card_id IS NOT NULL OR v_debt.origin_type IS DISTINCT FROM 'CASH'
   OR EXISTS(SELECT 1 FROM public.personal_wallet_account_operations WHERE owner_user_id=v_owner AND request_id=v_payment.request_id)) THEN
   RAISE EXCEPTION 'Origem do pagamento não pode ser confirmada.';
  END IF;
 END IF;
 -- Bloqueia cancelamento de compras já liquidadas. Qualquer falha reverte TODA a RPC.
 FOREACH v_operation IN ARRAY v_expenses LOOP
  PERFORM public.personal_wallet_cancel_expense_idempotent(v_operation,gen_random_uuid());
 END LOOP;
 FOREACH v_operation IN ARRAY v_accounts LOOP
  PERFORM private.wallet_reverse_statement_account_leg(v_owner,v_operation,'PAYMENT');
 END LOOP;
 UPDATE public.personal_wallet_payable_payments SET reversed_at=now() WHERE id=v_payment.id AND owner_user_id=v_owner;
 UPDATE public.personal_wallet_payables SET outstanding_balance=v_new,
  status=CASE WHEN v_new=total_amount THEN 'PENDING' ELSE 'PARTIAL' END,paid_at=NULL,
  proof_path=(SELECT p.proof_path FROM public.personal_wallet_payable_payments p
   WHERE p.owner_user_id=v_owner AND p.payable_id=v_debt.id AND p.reversed_at IS NULL AND p.proof_path IS NOT NULL
   ORDER BY p.paid_at DESC,p.id DESC LIMIT 1),updated_at=now()
 WHERE id=v_debt.id AND owner_user_id=v_owner;
 RETURN v_payment.id;
END; $$;
REVOKE ALL ON FUNCTION public.personal_wallet_reverse_payable_payment(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.personal_wallet_reverse_payable_payment(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.personal_wallet_reverse_statement_operation(p_operation_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_owner uuid:=auth.uid(); v_op public.personal_wallet_account_operations%ROWTYPE; v_payment uuid; v_count integer; v_reverse uuid;
BEGIN
 IF v_owner IS NULL OR NOT public.can_access_personal_wallet() OR p_operation_id IS NULL THEN RAISE EXCEPTION 'Acesso não autorizado.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_owner::text,18273));
 SELECT * INTO v_op FROM public.personal_wallet_account_operations WHERE id=p_operation_id AND owner_user_id=v_owner;
 IF NOT FOUND OR v_op.voids_operation_id IS NOT NULL THEN RAISE EXCEPTION 'Movimentação não encontrada.'; END IF;
 IF v_op.operation_type='TRANSFER' THEN
  IF v_op.voided_at IS NOT NULL THEN
   SELECT id INTO v_reverse FROM public.personal_wallet_account_operations WHERE owner_user_id=v_owner AND voids_operation_id=v_op.id;
   IF FOUND THEN RETURN v_reverse; END IF;
   RAISE EXCEPTION 'Movimentação já anulada.';
  END IF;
  RETURN private.wallet_reverse_statement_account_leg(v_owner,v_op.id,'TRANSFER');
 ELSIF v_op.operation_type='PAYMENT' AND v_op.category='Contas a pagar' THEN
  SELECT count(*),(array_agg(id))[1] INTO v_count,v_payment FROM (
   SELECT p.id FROM public.personal_wallet_payable_payments p WHERE p.owner_user_id=v_owner
    AND p.request_id=v_op.request_id AND p.account_id=v_op.from_account_id
   UNION
   SELECT s.payment_id FROM public.personal_wallet_payable_payment_sources s
    WHERE s.owner_user_id=v_owner AND s.account_operation_id=v_op.id AND s.account_id=v_op.from_account_id
  ) matches;
  IF v_count<>1 THEN RAISE EXCEPTION 'Pagamento sem vínculo inequívoco.'; END IF;
  RETURN public.personal_wallet_reverse_payable_payment(v_payment);
 END IF;
 RAISE EXCEPTION 'Use o procedimento de estorno do registro de origem.';
END; $$;
REVOKE ALL ON FUNCTION public.personal_wallet_reverse_statement_operation(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.personal_wallet_reverse_statement_operation(uuid) TO authenticated;
