-- Run only on isolated test database, with migration applied. No persistent fixtures.
BEGIN;
DO $qa$
DECLARE u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); rev timestamptz; updated timestamptz; payload jsonb; denied boolean;
BEGIN
 INSERT INTO auth.users(id,email) VALUES(u,'qa-revise-'||u||'@example.test'),(v,'qa-revise-'||v||'@example.test');
 INSERT INTO public.perfis(id,user_id,usuario_email,email) SELECT gen_random_uuid(),id,email,email FROM auth.users WHERE id IN(u,v) ON CONFLICT DO NOTHING;
 INSERT INTO public.user_modulos(user_id,modulo_chave,ativo) VALUES(u,'carteira',true),(v,'carteira',true) ON CONFLICT DO NOTHING;
 INSERT INTO public.personal_wallet_accounts(id,owner_user_id,nickname,account_type,balance) VALUES(a,u,'QA','CHECKING',500);
 INSERT INTO public.personal_wallet_payables(id,owner_user_id,creditor_name,description,amount,total_amount,outstanding_balance) VALUES(d,u,'Credor fictício','QA',100,100,100) RETURNING updated_at INTO rev;
 payload:=jsonb_build_object('creditor_name','Credor corrigido','description','QA corrigido','category','Outros','total_amount',80.25,'due_date','2026-12-10');
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF NOT public.personal_wallet_payable_revision_available() THEN RAISE EXCEPTION 'Capacidade indisponível'; END IF;
 IF public.personal_wallet_revise_payable(d,'EDIT',rev,req,payload)<>d THEN RAISE EXCEPTION 'Edição falhou'; END IF;
 IF public.personal_wallet_revise_payable(d,'EDIT',rev,req,payload)<>d THEN RAISE EXCEPTION 'Replay falhou'; END IF;
 denied:=false; BEGIN PERFORM public.personal_wallet_revise_payable(d,'EDIT',rev,gen_random_uuid(),payload); EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%mudou%' THEN RAISE; END IF;denied:=true;END; IF NOT denied THEN RAISE EXCEPTION 'Versão antiga aceita';END IF;
 EXECUTE 'RESET ROLE';
 IF NOT EXISTS(SELECT 1 FROM public.personal_wallet_payables WHERE id=d AND total_amount=80.25 AND outstanding_balance=80.25 AND amount=80.25) THEN RAISE EXCEPTION 'Saldo incorreto'; END IF;
 IF (SELECT count(*) FROM private.wallet_payable_revisions WHERE payable_id=d)<>1 THEN RAISE EXCEPTION 'Auditoria duplicada';END IF;
 SELECT updated_at INTO updated FROM public.personal_wallet_payables WHERE id=d;
 PERFORM set_config('request.jwt.claim.sub',v::text,true); EXECUTE 'SET LOCAL ROLE authenticated';
 denied:=false; BEGIN PERFORM public.personal_wallet_revise_payable(d,'CANCEL',updated,gen_random_uuid(),'{}'); EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%não encontrada%' THEN RAISE; END IF;denied:=true;END; IF NOT denied THEN RAISE EXCEPTION 'Acesso cruzado';END IF;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 PERFORM public.personal_wallet_pay_payable(d,20,a,NULL,gen_random_uuid());
 SELECT updated_at INTO updated FROM public.personal_wallet_payables WHERE id=d;
 denied:=false; BEGIN PERFORM public.personal_wallet_revise_payable(d,'CANCEL',updated,gen_random_uuid(),'{}'); EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%Estorne%' THEN RAISE; END IF;denied:=true;END; IF NOT denied THEN RAISE EXCEPTION 'Cancelamento pago aceito';END IF;
 PERFORM public.personal_wallet_revise_payable(d,'EDIT',updated,gen_random_uuid(),payload||'{"total_amount":90.25}'::jsonb);
 EXECUTE 'RESET ROLE';
 IF NOT EXISTS(SELECT 1 FROM public.personal_wallet_payables WHERE id=d AND total_amount=90.25 AND outstanding_balance=70.25 AND status='PARTIAL') THEN RAISE EXCEPTION 'Saldo parcial incorreto';END IF;
 IF (SELECT balance FROM public.personal_wallet_accounts WHERE id=a)<>480 THEN RAISE EXCEPTION 'Saldo conta alterado';END IF;
 -- Separate unpaid debt with preserved audit, no money movement.
 INSERT INTO public.personal_wallet_payables(id,owner_user_id,creditor_name,description,amount,total_amount,outstanding_balance) VALUES(gen_random_uuid(),u,'Credor fictício','QA cancelamento',15,15,15) RETURNING id,updated_at INTO d,rev;
 EXECUTE 'SET LOCAL ROLE authenticated';
 PERFORM public.personal_wallet_revise_payable(d,'CANCEL',rev,gen_random_uuid(),'{}');
 denied:=false; BEGIN PERFORM public.personal_wallet_pay_payable(d,1,a,NULL,gen_random_uuid()); EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%Divida encerrada%' THEN RAISE; END IF;denied:=true;END; IF NOT denied THEN RAISE EXCEPTION 'Pagamento de cancelada aceito';END IF;
 EXECUTE 'RESET ROLE';
 IF NOT EXISTS(SELECT 1 FROM public.personal_wallet_payables WHERE id=d AND status='CANCELED') THEN RAISE EXCEPTION 'Cancelamento falhou';END IF;
 IF (SELECT balance FROM public.personal_wallet_accounts WHERE id=a)<>480 THEN RAISE EXCEPTION 'Cancelamento movimentou conta';END IF;
 IF has_function_privilege('anon','public.personal_wallet_revise_payable(uuid,text,timestamptz,uuid,jsonb)','execute') OR has_table_privilege('authenticated','private.wallet_payable_revisions','select') THEN RAISE EXCEPTION 'Privilégio excessivo';END IF;
 UPDATE public.user_modulos SET ativo=false WHERE user_id=u AND modulo_chave='carteira';
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF public.personal_wallet_payable_revision_available() THEN RAISE EXCEPTION 'Módulo desativado aceito';END IF;
 EXECUTE 'RESET ROLE';
END;$qa$;
ROLLBACK;
