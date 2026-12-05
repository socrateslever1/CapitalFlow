BEGIN;
DO $qa$
DECLARE u uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); i uuid:=gen_random_uuid(); op uuid; manual uuid; blocked boolean:=false;
BEGIN
 INSERT INTO auth.users(id,email) VALUES(u,'qa-recurring-void-'||u::text||'@example.test');
 INSERT INTO public.perfis(id,user_id,usuario_email,email) SELECT gen_random_uuid(),id,email,email FROM auth.users WHERE id=u ON CONFLICT DO NOTHING;
 INSERT INTO public.user_modulos(user_id,modulo_chave,ativo) VALUES(u,'carteira',true) ON CONFLICT DO NOTHING;
 INSERT INTO public.personal_wallet_accounts(id,owner_user_id,nickname,account_type,balance) VALUES(a,u,'QA conta','CHECKING',100);
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
 INSERT INTO public.personal_wallet_recurring_incomes(id,user_id,description,category,amount,receipt_day,destination_account_id)
 VALUES(i,u,'QA receita','Salário',13.71,1,a);
 EXECUTE 'SET LOCAL ROLE authenticated';
 op:=public.personal_wallet_post_recurring_income(i,date_trunc('month',current_date)::date,gen_random_uuid());
 BEGIN
  PERFORM public.personal_wallet_void_manual_operation(op);
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%Receita recorrente exige%' THEN RAISE; END IF;
  blocked:=true;
 END;
 IF NOT blocked THEN RAISE EXCEPTION 'Estorno de receita recorrente não bloqueado'; END IF;
 manual:=public.personal_wallet_record_account_operation('INCOME',null,a,7.29,'QA receita manual','Outros',current_date,gen_random_uuid());
 PERFORM public.personal_wallet_void_manual_operation(manual);
 EXECUTE 'RESET ROLE';
 IF (SELECT balance FROM public.personal_wallet_accounts WHERE id=a)<>113.71
 OR NOT EXISTS(SELECT 1 FROM public.personal_wallet_recurring_receipts WHERE user_id=u AND operation_id=op)
 OR EXISTS(SELECT 1 FROM public.personal_wallet_account_operations WHERE id=op AND voided_at IS NOT NULL)
 THEN RAISE EXCEPTION 'Saldo ou vínculo recorrente incorreto'; END IF;
END;
$qa$;
ROLLBACK;
SELECT 'PASS: receita recorrente protegida e estorno manual preservado' AS result;