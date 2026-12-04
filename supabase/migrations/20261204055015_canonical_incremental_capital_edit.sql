CREATE OR REPLACE FUNCTION public.process_contract_capital_edit_v1(p_idempotency_key uuid, p_loan_id uuid, p_profile_id uuid, p_expected_principal numeric, p_target_principal numeric, p_source_id uuid, p_allow_negative boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions', 'pg_temp'
AS $function$
declare
 c public.contratos%rowtype; i public.parcelas%rowtype; f public.fontes%rowtype; t public.transacoes%rowtype;
 v_delta numeric; v_target numeric; v_result jsonb; v_recurring boolean; v_new_interest numeric; v_total numeric; v_tx uuid;
begin
 if auth.uid() is null or p_idempotency_key is null or p_expected_principal is null or p_target_principal is null or p_source_id is null or p_target_principal::text in ('NaN','Infinity','-Infinity') or p_expected_principal::text in ('NaN','Infinity','-Infinity') or p_target_principal<=0 or p_target_principal<>round(p_target_principal,2) or p_expected_principal<>round(p_expected_principal,2) then raise exception 'Dados invalidos para ajustar o capital.'; end if;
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
 -- Positive edits use exactly the same atomic, incremental accrual and audit as a normal advance.
 -- Keep the locked expected-principal and negative-balance guards above.
 if v_delta>0 then
  v_result:=public.process_wallet_capital_advance_v1(p_idempotency_key,p_loan_id,i.id,p_profile_id,'SOURCE',p_source_id,v_delta,null,'Novo aporte pela edicao do contrato',null,1,false);
  v_tx:=(v_result->>'transaction_id')::uuid;
  if coalesce((v_result->>'success')::boolean,false) is not true or v_tx is null then raise exception 'Nao foi possivel confirmar o aporte.'; end if;
  update public.transacoes set meta=meta||jsonb_build_object('edit_contract',true,'result',v_result) where id=v_tx and profile_id=p_profile_id;
  if not found then raise exception 'Nao foi possivel registrar a auditoria do aporte.'; end if;
  return v_result;
 end if;
 v_recurring:=upper(coalesce(c.billing_cycle,'')) in ('MONTHLY','WEEKLY','BIWEEKLY') and not coalesce(c.capital_only_recovery,false) and not coalesce(c.interest_free_installment,false);
 if v_recurring then
  if (select count(*) from public.parcelas where loan_id=p_loan_id and upper(coalesce(status,'')) not in ('PAID','PAGO','QUITADO','QUITADA','FINALIZADO','CANCELADO','RENEGOCIADO'))<>1 then raise exception 'Contrato recorrente com mais de uma parcela aberta. Revise o contrato antes do ajuste.'; end if;
  if abs(coalesce(i.scheduled_interest,0)-coalesce(i.interest_remaining,0))>0.005 then raise exception 'O ciclo tem juros parcialmente liquidados ou ajustados. Use o fluxo de recebimento ou renegociacao.'; end if;
  if coalesce(i.principal_remaining,0)+v_delta<0 then raise exception 'O abatimento supera o principal em aberto.'; end if;
  v_new_interest:=round((coalesce(i.principal_remaining,0)+v_delta)*coalesce(c.interest_rate,0)/100,2);
 end if;
 v_result:=public.process_contract_principal_reduction_v1(p_idempotency_key,p_loan_id,p_profile_id,v_target,private.financial_actor_profile_id(),'Correcao de capital pela edicao do contrato; nao e recebimento');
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
$function$;
