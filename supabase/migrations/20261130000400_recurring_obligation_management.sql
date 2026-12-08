-- Gestão de despesas recorrentes: editar, encerrar, arquivar, excluir e remover um vencimento.
-- Aditiva: duas colunas novas (nullable) e novas funções; a geração passa a respeitar encerramento e arquivamento.

alter table public.personal_wallet_recurring_obligations
  add column if not exists end_month date,
  add column if not exists archived_at timestamptz;

alter table public.personal_wallet_recurring_obligations
  drop constraint if exists personal_wallet_recurring_obligations_end_month_check;
alter table public.personal_wallet_recurring_obligations
  add constraint personal_wallet_recurring_obligations_end_month_check
  check (end_month is null or end_month = date_trunc('month', end_month)::date);

-- Pagamentos registrados impedem apagar ou reescrever o vencimento (preserva o histórico).
create or replace function private.recurring_payable_is_untouched(p_payable uuid)
returns boolean language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select exists (
    select 1 from public.personal_wallet_payables p
    where p.id = p_payable and p.status in ('PENDING', 'OVERDUE', 'CANCELED')
      and p.outstanding_balance = p.total_amount
      and not exists (select 1 from public.personal_wallet_payable_payments x where x.payable_id = p.id)
  );
$$;
revoke all on function private.recurring_payable_is_untouched(uuid) from public, anon, authenticated;

create or replace function public.personal_wallet_generate_recurring_obligations(p_month date, p_months integer default 3)
returns integer language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
declare v_owner uuid:=auth.uid();v_month date;v_template record;v_due date;v_payable uuid;v_created int:=0;i int;
begin
 if v_owner is null or not public.can_access_personal_wallet() then raise exception 'Sem acesso';end if;
 if p_month is null or p_month<>date_trunc('month',p_month)::date
 or p_month<date_trunc('month',current_date)::date or p_months not between 1 and 12
 then raise exception 'Período inválido';end if;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||'recurring',1817));
 for i in 0..p_months-1 loop
  v_month:=(p_month+make_interval(months=>i))::date;
  for v_template in select * from public.personal_wallet_recurring_obligations
  where owner_user_id=v_owner and active and archived_at is null and start_month<=v_month
    and (end_month is null or v_month<=end_month) order by id loop
   if exists(select 1 from public.personal_wallet_recurring_obligation_issues
    where owner_user_id=v_owner and obligation_id=v_template.id and reference_month=v_month) then continue;end if;
   v_due:=v_month+(least(v_template.due_day,
      extract(day from (v_month+interval '1 month')::date-1)::int)-1);
   insert into public.personal_wallet_payables(owner_user_id,creditor_name,creditor_type,
   description,category,amount,total_amount,outstanding_balance,due_date,status,
   origin_type,origin_account_id,origin_card_id)
   values(v_owner,v_template.creditor_name,v_template.creditor_type,v_template.description,
   v_template.category,v_template.amount,v_template.amount,v_template.amount,v_due,'PENDING',
   v_template.origin_type,v_template.origin_account_id,v_template.origin_card_id)
   returning id into v_payable;
   insert into public.personal_wallet_recurring_obligation_issues(
   owner_user_id,obligation_id,reference_month,payable_id)
   values(v_owner,v_template.id,v_month,v_payable);
   v_created:=v_created+1;
  end loop;
 end loop;
 return v_created;
end;$function$;

-- Editar: vale para os vencimentos futuros ainda sem pagamento (a partir de p_apply_from, padrão = mês atual).
create or replace function public.personal_wallet_update_recurring_obligation(
  p_id uuid, p_description text, p_creditor text, p_creditor_type text, p_category text,
  p_amount numeric, p_due_day integer, p_origin_type text, p_origin_id uuid,
  p_apply_from date default null)
returns integer language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
declare v_owner uuid:=auth.uid(); v_from date; v_row record; v_n int:=0; v_due date;
begin
  if v_owner is null or not public.can_access_personal_wallet() then raise exception 'Sem acesso'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text||'recurring',1817));
  v_from := coalesce(date_trunc('month', p_apply_from)::date, date_trunc('month', current_date)::date);
  if nullif(trim(p_description),'') is null or nullif(trim(p_creditor),'') is null
     or nullif(trim(p_category),'') is null or p_amount is null or p_amount <= 0
     or round(p_amount,2) <> p_amount or p_due_day not between 1 and 31
     or p_creditor_type not in ('PERSON','COMPANY') or p_origin_type not in ('ACCOUNT','CARD') then
    raise exception 'Valores inválidos';
  end if;
  if p_origin_type = 'ACCOUNT' and not exists (select 1 from public.personal_wallet_accounts
       where id = p_origin_id and owner_user_id = v_owner) then raise exception 'Conta não autorizada'; end if;
  if p_origin_type = 'CARD' and not exists (select 1 from public.personal_wallet_cards
       where id = p_origin_id and owner_user_id = v_owner and status = 'ACTIVE') then raise exception 'Cartão não autorizado'; end if;
  update public.personal_wallet_recurring_obligations set
    description = trim(p_description), creditor_name = trim(p_creditor), creditor_type = p_creditor_type,
    category = trim(p_category), amount = p_amount, due_day = p_due_day, origin_type = p_origin_type,
    origin_account_id = case when p_origin_type = 'ACCOUNT' then p_origin_id end,
    origin_card_id = case when p_origin_type = 'CARD' then p_origin_id end
  where id = p_id and owner_user_id = v_owner;
  if not found then raise exception 'Recorrência inexistente'; end if;
  for v_row in select i.reference_month, i.payable_id from public.personal_wallet_recurring_obligation_issues i
      where i.owner_user_id = v_owner and i.obligation_id = p_id and i.reference_month >= v_from loop
    if not private.recurring_payable_is_untouched(v_row.payable_id) then continue; end if;
    v_due := v_row.reference_month + (least(p_due_day,
      extract(day from (v_row.reference_month + interval '1 month')::date - 1)::int) - 1);
    update public.personal_wallet_payables set
      description = trim(p_description), creditor_name = trim(p_creditor), creditor_type = p_creditor_type,
      category = trim(p_category), amount = p_amount, total_amount = p_amount, outstanding_balance = p_amount,
      due_date = v_due, origin_type = p_origin_type,
      origin_account_id = case when p_origin_type = 'ACCOUNT' then p_origin_id end,
      origin_card_id = case when p_origin_type = 'CARD' then p_origin_id end,
      updated_at = now()
    where id = v_row.payable_id and owner_user_id = v_owner and status <> 'CANCELED';
    if found then v_n := v_n + 1; end if;
  end loop;
  return v_n;
end;$function$;

-- Encerrar o serviço: p_end_month é o último mês cobrado (null reabre). Vencimentos posteriores sem pagamento saem.
create or replace function public.personal_wallet_end_recurring_obligation(p_id uuid, p_end_month date)
returns integer language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
declare v_owner uuid:=auth.uid(); v_end date; v_row record; v_n int:=0;
begin
  if v_owner is null or not public.can_access_personal_wallet() then raise exception 'Sem acesso'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text||'recurring',1817));
  v_end := case when p_end_month is null then null else date_trunc('month', p_end_month)::date end;
  update public.personal_wallet_recurring_obligations set end_month = v_end
    where id = p_id and owner_user_id = v_owner;
  if not found then raise exception 'Recorrência inexistente'; end if;
  if v_end is null then return 0; end if;
  for v_row in select i.id issue_id, i.payable_id from public.personal_wallet_recurring_obligation_issues i
      where i.owner_user_id = v_owner and i.obligation_id = p_id and i.reference_month > v_end loop
    if private.recurring_payable_is_untouched(v_row.payable_id) then
      delete from public.personal_wallet_recurring_obligation_issues where id = v_row.issue_id;
      delete from public.personal_wallet_payables where id = v_row.payable_id and owner_user_id = v_owner;
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;$function$;

-- Arquivar: pausa e esconde da lista; vencimentos já gerados e o histórico permanecem.
create or replace function public.personal_wallet_archive_recurring_obligation(p_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
begin
  if auth.uid() is null or not public.can_access_personal_wallet() then raise exception 'Sem acesso'; end if;
  update public.personal_wallet_recurring_obligations set
    archived_at = case when p_archived then coalesce(archived_at, now()) else null end,
    active = case when p_archived then false else active end
  where id = p_id and owner_user_id = auth.uid();
  if not found then raise exception 'Recorrência inexistente'; end if;
end;$function$;

-- Excluir: só sem pagamento registrado (senão, arquivar ou encerrar para preservar o histórico).
create or replace function public.personal_wallet_delete_recurring_obligation(p_id uuid)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
declare v_owner uuid:=auth.uid(); v_row record;
begin
  if v_owner is null or not public.can_access_personal_wallet() then raise exception 'Sem acesso'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text||'recurring',1817));
  perform 1 from public.personal_wallet_recurring_obligations where id = p_id and owner_user_id = v_owner for update;
  if not found then raise exception 'Recorrência inexistente'; end if;
  if exists (select 1 from public.personal_wallet_recurring_obligation_issues i
      where i.owner_user_id = v_owner and i.obligation_id = p_id
        and not private.recurring_payable_is_untouched(i.payable_id)) then
    raise exception 'Esta recorrência tem pagamentos registrados. Arquive ou encerre para preservar o histórico.';
  end if;
  for v_row in select id issue_id, payable_id from public.personal_wallet_recurring_obligation_issues
      where owner_user_id = v_owner and obligation_id = p_id loop
    delete from public.personal_wallet_recurring_obligation_issues where id = v_row.issue_id;
    delete from public.personal_wallet_payables where id = v_row.payable_id and owner_user_id = v_owner;
  end loop;
  delete from public.personal_wallet_recurring_obligations where id = p_id and owner_user_id = v_owner;
end;$function$;

-- Remover um único vencimento (ex.: o do mês já vencido): o vencimento fica CANCELED e a geração não o recria.
create or replace function public.personal_wallet_skip_recurring_issue(p_obligation_id uuid, p_reference_month date)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
declare v_owner uuid:=auth.uid(); v_payable uuid;
begin
  if v_owner is null or not public.can_access_personal_wallet() then raise exception 'Sem acesso'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text||'recurring',1817));
  select i.payable_id into v_payable from public.personal_wallet_recurring_obligation_issues i
    where i.owner_user_id = v_owner and i.obligation_id = p_obligation_id
      and i.reference_month = date_trunc('month', p_reference_month)::date;
  if v_payable is null then raise exception 'Vencimento inexistente'; end if;
  if not private.recurring_payable_is_untouched(v_payable) then
    raise exception 'Este vencimento já tem pagamento registrado e não pode ser removido.';
  end if;
  update public.personal_wallet_payables set status = 'CANCELED', updated_at = now()
    where id = v_payable and owner_user_id = v_owner;
end;$function$;

revoke all on function public.personal_wallet_update_recurring_obligation(uuid,text,text,text,text,numeric,integer,text,uuid,date) from public, anon;
revoke all on function public.personal_wallet_end_recurring_obligation(uuid,date) from public, anon;
revoke all on function public.personal_wallet_archive_recurring_obligation(uuid,boolean) from public, anon;
revoke all on function public.personal_wallet_delete_recurring_obligation(uuid) from public, anon;
revoke all on function public.personal_wallet_skip_recurring_issue(uuid,date) from public, anon;
grant execute on function public.personal_wallet_update_recurring_obligation(uuid,text,text,text,text,numeric,integer,text,uuid,date) to authenticated;
grant execute on function public.personal_wallet_end_recurring_obligation(uuid,date) to authenticated;
grant execute on function public.personal_wallet_archive_recurring_obligation(uuid,boolean) to authenticated;
grant execute on function public.personal_wallet_delete_recurring_obligation(uuid) to authenticated;
grant execute on function public.personal_wallet_skip_recurring_issue(uuid,date) to authenticated;
