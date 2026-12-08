-- Correção: pagar uma conta a pagar com saldo de uma conta falhava com
-- "permission denied for table personal_wallet_account_operations".
-- A função rodava com os direitos de quem chama (security invoker) e o usuário não tem INSERT nessa tabela
-- (as irmãs pay_payable_from_card e pay_payable_split já eram security definer). Passa a security definer, como elas.
-- Segurança preservada: tudo filtra por auth.uid() (dono), e agora também respeita a Carteira desativada.

CREATE OR REPLACE FUNCTION public.personal_wallet_pay_payable(p_payable_id uuid, p_amount numeric, p_account_id uuid, p_proof_path text, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_owner uuid := (select auth.uid());
  v_payable public.personal_wallet_payables%rowtype;
  v_new_balance numeric(14,2);
begin
  if v_owner is null or not public.can_access_personal_wallet() then raise exception 'Sessao invalida'; end if;
  if p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then raise exception 'Valor invalido'; end if;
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
    values(v_owner, p_request_id, 'PAYMENT', p_account_id, null, p_amount, 'Pagamento: ' || v_payable.creditor_name, 'Contas a pagar', current_date);
  end if;
  v_new_balance := v_payable.outstanding_balance - p_amount;
  update public.personal_wallet_payables set
    outstanding_balance = v_new_balance,
    status = case when v_new_balance = 0 then 'PAID' else 'PARTIAL' end,
    paid_at = case when v_new_balance = 0 then now() else null end,
    proof_path = coalesce(p_proof_path, proof_path), updated_at = now()
  where id = p_payable_id and owner_user_id = v_owner;
  insert into public.personal_wallet_payable_payments(owner_user_id, payable_id, account_id, amount, proof_path, request_id)
  values(v_owner, p_payable_id, p_account_id, p_amount, p_proof_path, p_request_id);
  return jsonb_build_object('outstanding_balance', v_new_balance, 'idempotent', false);
end;
$function$;

revoke all on function public.personal_wallet_pay_payable(uuid, numeric, uuid, text, uuid) from public, anon;
grant execute on function public.personal_wallet_pay_payable(uuid, numeric, uuid, text, uuid) to authenticated;
