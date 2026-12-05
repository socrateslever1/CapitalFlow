-- Integration test: synthetic fixtures, all writes rolled back.
BEGIN;
DO $qa$
DECLARE
 u uuid:=gen_random_uuid(); other_user uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
 card uuid:=gen_random_uuid(); debt uuid:=gen_random_uuid(); split_debt uuid:=gen_random_uuid();
 transfer_id uuid; expense_op uuid; reversed_id uuid; payment_request uuid:=gen_random_uuid();
 payment_id uuid; payment_op uuid; split_payment uuid; split_op uuid; result jsonb; blocked boolean:=false;
BEGIN
 INSERT INTO auth.users(id,email) VALUES(u,'qa-wallet-reversal-'||u::text||'@example.test'),(other_user,'qa-wallet-reversal-'||other_user::text||'@example.test');
 INSERT INTO public.perfis(id,user_id,usuario_email,email)
 SELECT gen_random_uuid(),id,email,email FROM auth.users WHERE id IN(u,other_user) ON CONFLICT DO NOTHING;
 INSERT INTO public.user_modulos(user_id,modulo_chave,ativo) VALUES(u,'carteira',true),(other_user,'carteira',true)
 ON CONFLICT DO NOTHING;
 INSERT INTO public.personal_wallet_accounts(id,owner_user_id,nickname,account_type,balance)
 VALUES(a,u,'QA A','CHECKING',100),(b,u,'QA B','CHECKING',50);
 INSERT INTO public.personal_wallet_cards(id,owner_user_id,nickname,credit_limit,used_limit,closing_day,due_day,status,initial_future_installments_balance,opening_unallocated_amount)
 VALUES(card,u,'QA cartão',500,0,26,5,'ACTIVE',0,0);
 INSERT INTO public.personal_wallet_payables(id,owner_user_id,creditor_name,description,amount,total_amount,outstanding_balance,due_date,status)
 VALUES(debt,u,'QA credor','QA dívida',47.11,47.11,47.11,current_date,'PENDING'),
 (split_debt,u,'QA credor','QA dívida dividida',43.21,43.21,43.21,current_date,'PENDING');
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 transfer_id:=public.personal_wallet_record_account_operation('TRANSFER',a,b,17.35,'QA transferência','Transferência interna',current_date,gen_random_uuid());
 expense_op:=public.personal_wallet_record_account_operation('EXPENSE',b,null,60,'QA saída','Outros',current_date,gen_random_uuid());
 reversed_id:=public.personal_wallet_reverse_statement_operation(transfer_id);
 IF public.personal_wallet_reverse_statement_operation(transfer_id)<>reversed_id THEN RAISE EXCEPTION 'Estorno de transferência não idempotente'; END IF;
 EXECUTE 'RESET ROLE';
 IF (SELECT balance FROM public.personal_wallet_accounts WHERE id=a)<>100 OR
    (SELECT balance FROM public.personal_wallet_accounts WHERE id=b)<>-10 THEN RAISE EXCEPTION 'Saldo após estorno de transferência incorreto'; END IF;
 IF (SELECT count(*) FROM public.personal_wallet_account_operations WHERE voids_operation_id=transfer_id)<>1 THEN RAISE EXCEPTION 'Compensação de transferência duplicada'; END IF;
 EXECUTE 'SET LOCAL ROLE authenticated';
 PERFORM public.personal_wallet_pay_payable(debt,21.47,a,null,payment_request);
 EXECUTE 'RESET ROLE';
 SELECT id INTO payment_id FROM public.personal_wallet_payable_payments WHERE request_id=payment_request AND owner_user_id=u;
 SELECT id INTO payment_op FROM public.personal_wallet_account_operations WHERE request_id=payment_request AND owner_user_id=u;
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF public.personal_wallet_reverse_statement_operation(payment_op)<>payment_id THEN RAISE EXCEPTION 'Pagamento original incorreto'; END IF;
 IF public.personal_wallet_reverse_payable_payment(payment_id)<>payment_id THEN RAISE EXCEPTION 'Estorno de pagamento não idempotente'; END IF;
 EXECUTE 'RESET ROLE';
 IF (SELECT outstanding_balance FROM public.personal_wallet_payables WHERE id=debt)<>47.11 OR
    (SELECT status FROM public.personal_wallet_payables WHERE id=debt)<>'PENDING' OR
    (SELECT balance FROM public.personal_wallet_accounts WHERE id=a)<>100 THEN RAISE EXCEPTION 'Estorno da dívida simples incorreto'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.personal_wallet_payable_payments WHERE id=payment_id AND reversed_at IS NOT NULL) THEN RAISE EXCEPTION 'Histórico não preservado'; END IF;
 EXECUTE 'SET LOCAL ROLE authenticated';
 result:=public.personal_wallet_pay_payable_split(split_debt,jsonb_build_array(
 jsonb_build_object('kind','ACCOUNT','id',a,'amount',23.21,'interestRate',0),
 jsonb_build_object('kind','CARD','id',card,'amount',20,'interestRate',5)),gen_random_uuid(),null);
 EXECUTE 'RESET ROLE';
 split_payment:=(result->>'payment_id')::uuid;
 SELECT account_operation_id INTO split_op FROM public.personal_wallet_payable_payment_sources s WHERE s.payment_id=split_payment AND s.source_kind='ACCOUNT';
 IF split_op IS NULL THEN RAISE EXCEPTION 'Vínculo de origem não persistido'; END IF;
 IF (SELECT balance FROM public.personal_wallet_accounts WHERE id=a)<>76.79 OR
    (SELECT used_limit FROM public.personal_wallet_cards WHERE id=card)<>21 THEN RAISE EXCEPTION 'Pagamento dividido incorreto'; END IF;
 PERFORM set_config('request.jwt.claim.sub',other_user::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 BEGIN
  PERFORM public.personal_wallet_reverse_payable_payment(split_payment);
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%não encontrado%' THEN RAISE; END IF;
  blocked:=true;
 END;
 IF NOT blocked THEN RAISE EXCEPTION 'Outro usuário conseguiu estornar'; END IF;
 EXECUTE 'RESET ROLE';
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF public.personal_wallet_reverse_statement_operation(split_op)<>split_payment THEN RAISE EXCEPTION 'Vínculo de pagamento dividido incorreto'; END IF;
 EXECUTE 'RESET ROLE';
 IF (SELECT balance FROM public.personal_wallet_accounts WHERE id=a)<>100 OR
    (SELECT used_limit FROM public.personal_wallet_cards WHERE id=card)<>0 OR
    (SELECT outstanding_balance FROM public.personal_wallet_payables WHERE id=split_debt)<>43.21 THEN RAISE EXCEPTION 'Estorno dividido incorreto'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.personal_wallet_payable_payments WHERE id=split_payment AND reversed_at IS NOT NULL) OR
    NOT EXISTS(SELECT 1 FROM public.personal_wallet_account_operations WHERE voids_operation_id=split_op) THEN RAISE EXCEPTION 'Auditoria de estorno dividida ausente'; END IF;
END;
$qa$;
ROLLBACK;
SELECT 'PASS: transferência, dívida simples e dividida, idempotência e isolamento; ROLLBACK' AS result;
