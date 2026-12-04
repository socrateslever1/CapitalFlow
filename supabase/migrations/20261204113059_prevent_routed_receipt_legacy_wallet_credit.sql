CREATE OR REPLACE FUNCTION public.trg_sync_transacao_to_wallet()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_owner_user_id uuid;
  v_account_id uuid;
  v_balance numeric(14,2);
  v_request_id uuid;
  v_debtor_name text;
  v_parcela_num integer;
  v_desc text;
  v_op_date date;
begin
  -- Apenas opera se houver fonte e valor positivo
  if new.source_id is null or new.amount is null or new.amount <= 0 then
    return new;
  end if;

  -- Somente tipos financeiros pertinentes da operacao
  if new.type not in ('LOAN_INITIAL', 'PAYMENT_RECEIVED') then
    return new;
  end if;
  -- Proteção executada antes de criar qualquer lançamento ou debitar saldos.
  -- Não depende da despesa do cartão já existir neste instante.
  if new.type = 'LOAN_INITIAL' and (
    coalesce(new.meta->>'source_balance_effect','') = 'NONE'
    or coalesce(new.meta->>'funding_origin','') = 'CREDIT_CARD'
    or exists (
      select 1 from public.contratos c
      join public.fontes f on f.id=c.source_id
      where c.id=new.loan_id and c.source_id=new.source_id
        and c.funding_payment_method='CREDIT_CARD'
        and f.type in ('CARD','MISTO')
    )
  ) then
    return new;
  end if;


  -- Resolve o owner_user_id atraves do profile_id da transacao
  select coalesce(p.user_id, p.id) into v_owner_user_id
  from public.perfis p
  where p.id = new.profile_id;

  if v_owner_user_id is null then
    return new;
  end if;

  -- Isolamento estrito: se o usuario nao tiver permissao/feature flag da Carteira, nao faz nada
  if not public.is_wallet_integration_enabled(v_owner_user_id) then
    return new;
  end if;

  -- Explicit destination is registered before the V4 accounting transactions are inserted.
  -- A principal/profit accounting row must never also become a bank receipt.
  if new.type = 'PAYMENT_RECEIVED' and exists (
    select 1 from public.wallet_receipt_destinations d
    where d.owner_user_id = v_owner_user_id and d.loan_id = new.loan_id
      and d.account_id is not null and d.reversed_at is null
      and (new.idempotency_key = d.idempotency_key::text
        or new.idempotency_key = d.idempotency_key::text || '_lucro')
  ) then
    return new;
  end if;

  -- Serializa a operacao pelo usuario para evitar concorrencia
  perform pg_advisory_xact_lock(hashtextextended(v_owner_user_id::text, 19283));

  -- Verifica se a fonte de capital da transacao esta vinculada a uma conta da Carteira (trava pessimista FOR UPDATE)
  select a.id, a.balance into v_account_id, v_balance
  from public.personal_wallet_accounts a
  where a.owner_user_id = v_owner_user_id
    and a.capital_source_id = new.source_id
  for update;

  -- Se a fonte nao estiver vinculada a nenhuma conta da Carteira, sai normalmente
  if v_account_id is null then
    return new;
  end if;

  -- Idempotencia deterministica via hash unico da transacao
  v_request_id := md5('wallet_sync_tx:' || new.id::text)::uuid;
  if exists (
    select 1 from public.personal_wallet_account_operations
    where owner_user_id = v_owner_user_id and request_id = v_request_id
  ) then
    return new;
  end if;

  v_op_date := coalesce((new.date at time zone 'America/Manaus')::date, current_date);

  -- 2. Concessao de Emprestimo (LOAN_INITIAL): debito na conta da Carteira
  if new.type = 'LOAN_INITIAL' then
    select coalesce(nullif(btrim(c.debtor_name), ''), 'Cliente')
    into v_debtor_name
    from public.contratos c
    where c.id = new.loan_id;

    v_desc := 'Empréstimo · ' || coalesce(v_debtor_name, 'Contrato');
    if char_length(v_desc) > 240 then
      v_desc := substring(v_desc from 1 for 240);
    end if;

    if coalesce(v_balance, 0) < new.amount then
      raise exception 'Saldo insuficiente na conta da Carteira para liberar este empréstimo.';
    end if;

    -- Atualiza o saldo bancario na Carteira
    update public.personal_wallet_accounts
    set balance = round(balance - new.amount, 2),
        updated_at = now()
    where id = v_account_id and owner_user_id = v_owner_user_id;

    -- Registra saida no ledger
    insert into public.personal_wallet_account_operations (
      owner_user_id, request_id, operation_type, from_account_id, to_account_id,
      amount, description, category, operation_date, contract_id, occurred_at
    ) values (
      v_owner_user_id, v_request_id, 'LOAN_DISBURSEMENT', v_account_id, null,
      round(new.amount, 2), v_desc, 'Empréstimo concedido', v_op_date, new.loan_id, coalesce(new.created_at, now())
    );

  -- 3. Liquidacao de Parcela / Recebimento (PAYMENT_RECEIVED): credito na conta da Carteira
  elsif new.type = 'PAYMENT_RECEIVED' then
    select coalesce(nullif(btrim(c.debtor_name), ''), 'Cliente'), p.numero_parcela
    into v_debtor_name, v_parcela_num
    from public.contratos c
    left join public.parcelas p on p.id = new.installment_id
    where c.id = new.loan_id;

    if v_parcela_num is not null then
      v_desc := 'Parcela ' || v_parcela_num::text || ' recebida · ' || coalesce(v_debtor_name, 'Cliente');
    else
      v_desc := 'Recebimento de contrato · ' || coalesce(v_debtor_name, 'Cliente');
    end if;

    if char_length(v_desc) > 240 then
      v_desc := substring(v_desc from 1 for 240);
    end if;

    -- Atualiza o saldo bancario na Carteira
    update public.personal_wallet_accounts
    set balance = round(balance + new.amount, 2),
        updated_at = now()
    where id = v_account_id and owner_user_id = v_owner_user_id;

    -- Registra entrada no ledger
    insert into public.personal_wallet_account_operations (
      owner_user_id, request_id, operation_type, from_account_id, to_account_id,
      amount, description, category, operation_date, contract_id, installment_id, occurred_at
    ) values (
      v_owner_user_id, v_request_id, 'LOAN_REPAYMENT', null, v_account_id,
      round(new.amount, 2), v_desc, 'Parcela recebida', v_op_date, new.loan_id, new.installment_id, coalesce(new.created_at, now())
    );
  end if;

  return new;
end;
$function$
