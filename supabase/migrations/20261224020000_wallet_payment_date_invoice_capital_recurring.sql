-- Data de pagamento/recebimento/movimentacao nas folhas que nao tinham o
-- campo (pedido do proprietario 24/12/2026: "Cade a data de recebimento"
-- na folha Pagamento de fatura). Mesmo padrao de
-- 20261208180000_wallet_payable_payment_date: parametro opcional com
-- DEFAULT NULL (chamadas antigas de 5/3 argumentos seguem validas),
-- data futura recusada, retroativa vira operation_date do lancamento e
-- occurred_at ao meio-dia de America/Manaus. Sem alterar valores,
-- saldos, alocacao de fatura ou idempotencia existente: a data entra na
-- conferencia de replay quando ja gravada.

ALTER TABLE public.personal_wallet_invoice_payments
  ADD COLUMN IF NOT EXISTS payment_date date;
ALTER TABLE public.capital_source_wallet_transfers
  ADD COLUMN IF NOT EXISTS operation_date date;

DROP FUNCTION IF EXISTS public.personal_wallet_pay_invoice_partial(uuid, date, uuid, numeric, uuid);
DROP FUNCTION IF EXISTS public.personal_wallet_pay_invoice_partial(uuid, date, uuid, numeric, uuid, date);
CREATE FUNCTION public.personal_wallet_pay_invoice_partial(
  p_card_id uuid,
  p_due_month date,
  p_account_id uuid,
  p_amount numeric,
  p_request_id uuid,
  p_payment_date date DEFAULT NULL
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_user uuid:=auth.uid();
  v_month date:=date_trunc('month',p_due_month)::date;
  v_existing public.personal_wallet_invoice_payments%rowtype;
  v_override_id uuid;
  v_remaining numeric(14,2);
  v_allocate numeric(14,2);
  v_applied numeric(14,2);
  v_balance numeric(14,2);
  v_card_name text;
  v_row record;
  v_today date:=(now() at time zone 'America/Manaus')::date;
  v_pay_date date:=coalesce(p_payment_date, v_today);
  v_paid_ts timestamptz:=case when p_payment_date is null or p_payment_date=v_today
    then now() else (p_payment_date::timestamp + time '12:00:00') at time zone 'America/Manaus' end;
begin
  if v_user is null or not public.can_access_personal_wallet() then raise exception 'Acesso nao autorizado.'; end if;
  if p_card_id is null or p_due_month is null or p_request_id is null then raise exception 'Parametros obrigatorios ausentes.'; end if;
  if p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) then raise exception 'Informe um pagamento valido com ate duas casas decimais.'; end if;
  if v_pay_date>v_today then raise exception 'Data futura deve ser agendada, nao registrada como paga.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text||':invoice-payment:'||p_card_id::text,0));
  select nickname into v_card_name from public.personal_wallet_cards
  where id=p_card_id and owner_user_id=v_user and status='ACTIVE' for update;
  if not found then raise exception 'Cartao ativo nao encontrado.'; end if;
  select * into v_existing from public.personal_wallet_invoice_payments
  where owner_user_id=v_user and request_id=p_request_id;
  if found then
    if v_existing.card_id<>p_card_id or v_existing.due_month<>v_month
      or v_existing.account_id is distinct from p_account_id or v_existing.amount<>p_amount
      or (v_existing.payment_date is not null and v_existing.payment_date is distinct from v_pay_date)
    then raise exception 'Chave de pagamento ja utilizada com dados diferentes.'; end if;
    return v_existing.amount;
  end if;
  if p_account_id is not null then
    select balance into v_balance from public.personal_wallet_accounts
    where id=p_account_id and owner_user_id=v_user for update;
    if not found then raise exception 'Conta de pagamento nao encontrada.'; end if;
    if v_balance<p_amount then raise exception 'Saldo insuficiente na conta de origem.'; end if;
  end if;
  select id into v_override_id from public.personal_wallet_expenses
  where owner_user_id=v_user and card_id=p_card_id and entry_type='INVOICE_OVERRIDE'
    and invoice_due_month=v_month and status<>'CANCELED' limit 1;
  v_remaining:=private.wallet_effective_cycle_amount(v_user,p_card_id,v_month);
  if v_remaining<=0 then raise exception 'Nao existe fatura pendente para este periodo.'; end if;
  if p_amount>v_remaining then raise exception 'Pagamento excede o saldo restante da fatura.'; end if;
  v_allocate:=p_amount;
  for v_row in
    select i.id,i.amount,i.paid_amount
    from public.personal_wallet_expense_installments i
    join public.personal_wallet_expenses e on e.id=i.expense_id
    where e.owner_user_id=v_user and e.card_id=p_card_id and i.owner_user_id=v_user
      and i.due_month=v_month and i.status='PENDING'
      and not coalesce(e.is_invoice_credit, false)
      and ((v_override_id is not null and e.id=v_override_id)
        or (v_override_id is null and e.entry_type='PURCHASE')
        or (e.entry_type='PURCHASE' and i.opening_invoice_id is distinct from v_override_id
          and exists(select 1 from public.personal_wallet_expenses o where o.id=v_override_id and o.is_opening_summary)))
    order by (e.id=v_override_id) desc,i.installment_number,i.id for update of i
  loop
    exit when v_allocate=0;
    v_applied:=least(v_allocate,v_row.amount-v_row.paid_amount);
    update public.personal_wallet_expense_installments
    set paid_amount=paid_amount+v_applied,
        status=case when paid_amount+v_applied>=amount then 'PAID' else 'PENDING' end
    where id=v_row.id;
    v_allocate:=v_allocate-v_applied;
  end loop;
  if v_allocate<>0 then raise exception 'Inconsistencia na alocacao do pagamento.'; end if;
  if private.wallet_effective_cycle_amount(v_user,p_card_id,v_month) = 0 then
    update public.personal_wallet_expense_installments i
    set paid_amount = i.amount, status = 'PAID'
    from public.personal_wallet_expenses e
    where e.id = i.expense_id
      and e.owner_user_id = v_user and e.card_id = p_card_id and i.owner_user_id = v_user
      and i.due_month = v_month and i.status = 'PENDING'
      and e.status <> 'CANCELED'
      and ((v_override_id is not null and e.id=v_override_id)
        or (v_override_id is null and e.entry_type='PURCHASE')
        or (e.entry_type='PURCHASE' and i.opening_invoice_id is distinct from v_override_id
          and exists(select 1 from public.personal_wallet_expenses o where o.id=v_override_id and o.is_opening_summary)));
  end if;
  if p_account_id is not null then
    update public.personal_wallet_accounts set balance=round(balance-p_amount,2),updated_at=now()
    where id=p_account_id and owner_user_id=v_user;
  end if;
  insert into public.personal_wallet_invoice_payments(owner_user_id,card_id,due_month,account_id,amount,request_id,source,payment_date)
  values(v_user,p_card_id,v_month,p_account_id,p_amount,p_request_id,
    case when p_account_id is null then 'MANUAL' else 'ACCOUNT' end,v_pay_date);
  if p_account_id is not null then
    insert into public.personal_wallet_account_operations(
      owner_user_id,request_id,operation_type,from_account_id,to_account_id,amount,
      description,category,operation_date,occurred_at
    ) values(v_user,p_request_id,'PAYMENT',p_account_id,null,p_amount,
      left('Pagamento de fatura - '||coalesce(v_card_name,'Cartao')||' - '||to_char(v_month,'MM/YYYY'),240),
      'Cartao de credito',v_pay_date,v_paid_ts);
  end if;
  update public.personal_wallet_expenses e set status='PAID',updated_at=now()
  where e.card_id=p_card_id and e.owner_user_id=v_user and e.status='PENDING'
    and not exists(select 1 from public.personal_wallet_expense_installments i where i.expense_id=e.id and i.status='PENDING');
  perform private.wallet_recalculate_card_position(v_user,p_card_id);
  return p_amount;
end;
$function$;
REVOKE ALL ON FUNCTION public.personal_wallet_pay_invoice_partial(uuid, date, uuid, numeric, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.personal_wallet_pay_invoice_partial(uuid, date, uuid, numeric, uuid, date) TO authenticated;

DROP FUNCTION IF EXISTS public.capital_source_transfer_to_wallet(uuid, uuid, uuid, numeric, uuid);
DROP FUNCTION IF EXISTS public.capital_source_transfer_to_wallet(uuid, uuid, uuid, numeric, uuid, date);
CREATE FUNCTION public.capital_source_transfer_to_wallet(
  p_profile_id uuid,
  p_source_id uuid,
  p_account_id uuid,
  p_amount numeric,
  p_request_id uuid,
  p_operation_date date DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_owner uuid := auth.uid();
  v_source public.fontes%ROWTYPE;
  v_account public.personal_wallet_accounts%ROWTYPE;
  v_mirror public.fontes%ROWTYPE;
  v_old public.capital_source_wallet_transfers%ROWTYPE;
  v_operation_id uuid;
  v_amount numeric(14,2);
  v_today date := (now() AT TIME ZONE 'America/Manaus')::date;
  v_day date := coalesce(p_operation_date, v_today);
  v_occurred_ts timestamptz := case when p_operation_date is null or p_operation_date = v_today
    then now() else (p_operation_date::timestamp + time '12:00:00') AT TIME ZONE 'America/Manaus' end;
BEGIN
  IF v_owner IS NULL OR NOT public.is_platform_super_admin() OR NOT public.can_access_personal_wallet()
      OR p_request_id IS NULL OR p_profile_id IS NULL OR p_source_id IS NULL OR p_account_id IS NULL
      OR NOT EXISTS (SELECT 1 FROM public.perfis p WHERE p.id = p_profile_id AND p.user_id = v_owner) THEN
    RAISE EXCEPTION 'Movimentação não autorizada para este perfil.';
  END IF;

  IF v_day > v_today THEN RAISE EXCEPTION 'Data futura deve ser agendada, nao registrada.'; END IF;
  IF p_amount IS NULL OR p_amount::text IN ('NaN','Infinity','-Infinity')
      OR p_amount <= 0 OR p_amount > 999999999999.99 OR p_amount <> round(p_amount, 2) THEN
    RAISE EXCEPTION 'Informe um valor positivo com até duas casas decimais.';
  END IF;
  v_amount := round(p_amount, 2);

  PERFORM pg_advisory_xact_lock(hashtextextended(v_owner::text, 18273));
  SELECT * INTO v_old FROM public.capital_source_wallet_transfers WHERE request_id = p_request_id FOR UPDATE;
  IF FOUND THEN
    IF v_old.owner_user_id IS DISTINCT FROM v_owner OR v_old.profile_id IS DISTINCT FROM p_profile_id
       OR v_old.source_id IS DISTINCT FROM p_source_id OR v_old.account_id IS DISTINCT FROM p_account_id
       OR v_old.amount IS DISTINCT FROM v_amount
       OR (v_old.operation_date IS NOT NULL AND v_old.operation_date IS DISTINCT FROM v_day) THEN
      RAISE EXCEPTION 'Identificador de transferência reutilizado para dados diferentes.';
    END IF;
    RETURN jsonb_build_object('operation_id', v_old.wallet_operation_id, 'amount', v_old.amount, 'idempotent_replay', true);
  END IF;

  SELECT * INTO v_account FROM public.personal_wallet_accounts
    WHERE id = p_account_id AND owner_user_id = v_owner AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Conta de destino indisponível.'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.personal_wallet_reset_archives a
    WHERE a.owner_user_id = v_owner AND a.restored_at IS NULL
      AND coalesce(a.hidden_ids->'accounts', '[]'::jsonb) @> jsonb_build_array(p_account_id::text)
  ) THEN
    RAISE EXCEPTION 'Conta antiga, oculta pelo reinício da Carteira, não é destino permitido.';
  END IF;

  SELECT * INTO v_source FROM public.fontes
    WHERE id = p_source_id AND profile_id = p_profile_id AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fonte de capital indisponível neste perfil.'; END IF;
  IF v_source.type IN ('CARD','MISTO') THEN RAISE EXCEPTION 'Limite de cartão não pode ser transferido como dinheiro.'; END IF;
  IF v_source.balance IS NULL OR v_source.balance::text IN ('NaN','Infinity','-Infinity') THEN
    RAISE EXCEPTION 'Saldo da fonte indisponível ou inválido.';
  END IF;
  IF v_account.balance IS NULL OR v_account.balance::text IN ('NaN','Infinity','-Infinity')
     OR abs(v_account.balance + v_amount) > 999999999999.99 THEN
    RAISE EXCEPTION 'Saldo de destino indisponível ou fora do limite de registro.';
  END IF;

  IF v_account.capital_source_id = p_source_id OR EXISTS (
    SELECT 1 FROM public.capital_source_wallet_references r
    WHERE r.owner_user_id = v_owner AND r.source_id = p_source_id
      AND r.target_kind = 'ACCOUNT' AND r.target_id = p_account_id
  ) THEN
    RAISE EXCEPTION 'A conta já representa esta fonte; não duplique o mesmo saldo.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.personal_wallet_accounts a WHERE a.capital_source_id = p_source_id AND a.archived_at IS NULL) THEN
    RAISE EXCEPTION 'Esta fonte está espelhada em outra conta. Utilize a transferência entre contas.';
  END IF;

  IF v_account.capital_source_id IS NOT NULL THEN
    SELECT * INTO v_mirror FROM public.fontes
    WHERE id = v_account.capital_source_id AND profile_id = p_profile_id AND archived_at IS NULL FOR UPDATE;
    IF NOT FOUND OR round(coalesce(v_mirror.balance, 0), 2) IS DISTINCT FROM round(coalesce(v_account.balance, 0), 2) THEN
      RAISE EXCEPTION 'A conta e sua fonte vinculada têm saldos divergentes.';
    END IF;
  END IF;

  -- Saldo contábil pode ficar negativo; a operação não autoriza crédito bancário.
  UPDATE public.fontes SET balance = round(balance - v_amount, 2)
    WHERE id = v_source.id AND profile_id = p_profile_id
      AND balance IS NOT DISTINCT FROM v_source.balance;
  IF NOT FOUND THEN RAISE EXCEPTION 'Saldo da fonte mudou durante a transferência.'; END IF;

  UPDATE public.personal_wallet_accounts SET balance = round(balance + v_amount, 2), updated_at = now()
    WHERE id = v_account.id AND owner_user_id = v_owner;
  IF NOT FOUND THEN RAISE EXCEPTION 'A conta não recebeu o crédito contábil.'; END IF;

  INSERT INTO public.personal_wallet_account_operations (
    owner_user_id, request_id, operation_type, from_account_id, to_account_id,
    amount, description, category, operation_date, occurred_at
  ) VALUES (
    v_owner, p_request_id, 'CAPITAL_TRANSFER', NULL, v_account.id, v_amount,
    left('Transferência de capital · ' || v_source.name, 240),
    'Movimentação interna de Capital', v_day, v_occurred_ts
  ) RETURNING id INTO v_operation_id;

  INSERT INTO public.capital_source_wallet_transfers (
    request_id, owner_user_id, profile_id, source_id, account_id, wallet_operation_id, amount, operation_date
  ) VALUES (p_request_id, v_owner, p_profile_id, v_source.id, v_account.id, v_operation_id, v_amount, v_day);

  RETURN jsonb_build_object('operation_id', v_operation_id, 'amount', v_amount, 'idempotent_replay', false,
    'source_id', v_source.id, 'account_id', v_account.id);
END;
$function$;
REVOKE ALL ON FUNCTION public.capital_source_transfer_to_wallet(uuid, uuid, uuid, numeric, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.capital_source_transfer_to_wallet(uuid, uuid, uuid, numeric, uuid, date) TO authenticated;

DROP FUNCTION IF EXISTS public.personal_wallet_post_recurring_income(uuid, date, uuid);
DROP FUNCTION IF EXISTS public.personal_wallet_post_recurring_income(uuid, date, uuid, date);
CREATE FUNCTION public.personal_wallet_post_recurring_income(
 p_income_id uuid,p_month date,p_request_id uuid,p_payment_date date DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_user uuid:=auth.uid(); v_income public.personal_wallet_recurring_incomes%rowtype;
 v_existing uuid; v_operation uuid;
 v_today date:=(now() AT TIME ZONE 'America/Manaus')::date;
 v_pay_date date:=coalesce(p_payment_date, v_today);
BEGIN
 IF v_user IS NULL OR NOT public.is_platform_super_admin() OR p_request_id IS NULL THEN RAISE EXCEPTION 'Não autorizado'; END IF;
 IF p_month IS NULL OR p_month <> date_trunc('month',p_month)::date
    OR p_month > date_trunc('month',v_today)::date THEN RAISE EXCEPTION 'Mês inválido'; END IF;
 IF v_pay_date > v_today THEN RAISE EXCEPTION 'Data futura deve ser agendada, nao registrada como recebida'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_user::text||p_income_id::text||p_month::text,86112));
 SELECT operation_id INTO v_existing FROM public.personal_wallet_recurring_receipts
 WHERE user_id=v_user AND income_id=p_income_id AND reference_month=p_month;
 IF FOUND THEN RETURN v_existing; END IF;
 SELECT * INTO v_income FROM public.personal_wallet_recurring_incomes
 WHERE id=p_income_id AND user_id=v_user AND active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Receita inativa ou inexistente'; END IF;
 v_operation:=public.personal_wallet_record_account_operation(
 'INCOME',null,v_income.destination_account_id,v_income.amount,v_income.description,
 v_income.category,v_pay_date,p_request_id);
 INSERT INTO public.personal_wallet_recurring_receipts(user_id,income_id,reference_month,operation_id)
 VALUES (v_user,p_income_id,p_month,v_operation);
 RETURN v_operation;
END;$$;
REVOKE ALL ON FUNCTION public.personal_wallet_post_recurring_income(uuid, date, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.personal_wallet_post_recurring_income(uuid, date, uuid, date) TO authenticated;

NOTIFY pgrst, 'reload schema';
