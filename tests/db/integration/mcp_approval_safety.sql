BEGIN;
DO $qa$
DECLARE u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); k jsonb; ro jsonb; x jsonb; y jsonb; z jsonb; args jsonb; denied boolean:=false; op uuid;
BEGIN
 INSERT INTO auth.users(id,email) VALUES(u,'qa-mcp-guard-'||u::text||'@example.test'),(v,'qa-mcp-guard-'||v::text||'@example.test');
 INSERT INTO public.perfis(id,user_id,usuario_email,email) SELECT gen_random_uuid(),id,email,email FROM auth.users WHERE id in (u,v) ON CONFLICT DO NOTHING;
 INSERT INTO public.user_modulos(user_id,modulo_chave,ativo) VALUES(u,'carteira',true),(v,'carteira',true) ON CONFLICT DO NOTHING;
 INSERT INTO public.personal_wallet_accounts(id,owner_user_id,nickname,account_type,balance) VALUES(a,u,'QA origem','CHECKING',100),(b,u,'QA destino','CHECKING',0),(other,v,'QA outra','CHECKING',99);
 PERFORM set_config('request.jwt.claim.sub',u::text,true); PERFORM set_config('request.jwt.claim.role','authenticated',true);
 EXECUTE 'SET LOCAL ROLE authenticated'; k:=public.create_integration_token('QA',array['read','write','money']); ro:=public.create_integration_token('QA leitura',array['read']); EXECUTE 'RESET ROLE';
 x:=public.integration_call(k->>'secret','listar_contas','{}'); IF NOT (x->>'ok')::boolean OR jsonb_array_length(x->'contas')<>2 THEN RAISE EXCEPTION 'Isolamento falhou'; END IF;
 x:=public.integration_call(ro->>'secret','registrar_despesa',jsonb_build_object('descricao','QA','valor',10,'conta_id',a)); IF (x->>'ok')::boolean THEN RAISE EXCEPTION 'Escopo falhou'; END IF;
 x:=public.integration_call(k->>'secret','registrar_receita',jsonb_build_object('descricao','QA','valor',10,'conta_id',other)); IF (x->>'ok')::boolean THEN RAISE EXCEPTION 'Escrita cruzada aceita'; END IF;
 args:=jsonb_build_object('descricao','QA despesa','valor',10,'conta_id',a);
 x:=public.integration_call(k->>'secret','registrar_despesa',args); IF NOT (x->>'ok')::boolean THEN RAISE EXCEPTION 'Despesa: %',x->>'erro'; END IF; op:=(x->>'id')::uuid;
 x:=public.integration_call(k->>'secret','registrar_despesa',args); IF (x->>'id')::uuid IS DISTINCT FROM op THEN RAISE EXCEPTION 'Replay de despesa'; END IF;
 args:=jsonb_build_object('origem_id',a,'destino_id',b,'valor',10);
 x:=public.integration_call(k->>'secret','transferir',args); y:=public.integration_call(k->>'secret','transferir',args);
 IF x->>'pendente_id' IS NULL OR x->>'pendente_id' IS DISTINCT FROM y->>'pendente_id' THEN RAISE EXCEPTION 'Solicitacao duplicada: %, %',x,y; END IF;
 -- Simulate the preceding bucket while retaining a timestamp less than 120 seconds old.
 UPDATE public.integration_pending_actions SET request_id=gen_random_uuid(),created_at=now()-interval '5 seconds' WHERE id=(x->>'pendente_id')::uuid;
 y:=public.integration_call(k->>'secret','transferir',args); IF x->>'pendente_id' IS DISTINCT FROM y->>'pendente_id' THEN RAISE EXCEPTION 'Replay entre janelas falhou'; END IF;
 z:=public.integration_call(k->>'secret','transferir',args||jsonb_build_object('valor',11)); IF z->>'pendente_id' IS NULL OR z->>'pendente_id'=x->>'pendente_id' THEN RAISE EXCEPTION 'Solicitacao distinta falhou'; END IF;
 IF (SELECT balance FROM public.personal_wallet_accounts WHERE id=a)<>90 OR (SELECT balance FROM public.personal_wallet_accounts WHERE id=b)<>0 THEN RAISE EXCEPTION 'Movimento antes da aprovacao'; END IF;
 PERFORM set_config('request.jwt.claim.sub',v::text,true); EXECUTE 'SET LOCAL ROLE authenticated';
 BEGIN PERFORM public.integration_decide((x->>'pendente_id')::uuid,true); EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%Aprovacao inexistente%' THEN RAISE; END IF; denied:=true; END; IF NOT denied THEN RAISE EXCEPTION 'Aprovacao cruzada'; END IF;
 PERFORM set_config('request.jwt.claim.sub',u::text,true); y:=public.integration_decide((x->>'pendente_id')::uuid,true); IF NOT (y->>'ok')::boolean THEN RAISE EXCEPTION 'Aprovacao: %',y->>'erro'; END IF; EXECUTE 'RESET ROLE';
 y:=public.integration_call(k->>'secret','transferir',args); IF y->>'pendente_id' IS DISTINCT FROM x->>'pendente_id' OR y->>'status' IS DISTINCT FROM 'aprovada' THEN RAISE EXCEPTION 'Replay aprovado incorreto: %',y; END IF;
 IF (SELECT balance FROM public.personal_wallet_accounts WHERE id=a)<>80 OR (SELECT balance FROM public.personal_wallet_accounts WHERE id=b)<>10 THEN RAISE EXCEPTION 'Saldos finais incorretos'; END IF;
 UPDATE public.user_modulos SET ativo=false WHERE user_id=u AND modulo_chave='carteira';
 FOR z IN SELECT public.integration_call(k->>'secret',name,'{}') FROM unnest(array['listar_contas','resumo_carteira','listar_cartoes','listar_contas_a_pagar','ultimos_lancamentos']) name LOOP IF (z->>'ok')::boolean THEN RAISE EXCEPTION 'Leitura com carteira desativada aceita'; END IF; END LOOP;
 IF (SELECT count(*) FROM public.integration_pending_actions WHERE owner_user_id=u)<>2 THEN RAISE EXCEPTION 'Solicitacoes duplicadas'; END IF;
END;$qa$;
ROLLBACK;
SELECT 'PASS: MCP approval safety' AS result;
