-- Isolated routing for new advances. Existing advances and source balances are not reconciled here.
create table private.capital_advance_wallet_routes (
 transaction_id uuid primary key references public.transacoes(id) on delete restrict,
 owner_user_id uuid not null references auth.users(id) on delete restrict,
 origin_kind text not null check(origin_kind in ('ACCOUNT','CARD')),
 origin_id uuid not null,
 mirror_source_id uuid,
 operation_id uuid unique references public.personal_wallet_account_operations(id) on delete restrict,
 expense_id uuid unique references public.personal_wallet_expenses(id) on delete restrict,
 wallet_amount numeric(14,2) not null check(wallet_amount>0),
 reversed_at timestamptz,
 check ((origin_kind='ACCOUNT' and operation_id is not null and expense_id is null)
 or (origin_kind='CARD' and expense_id is not null and operation_id is null and mirror_source_id is null))
);
alter table private.capital_advance_wallet_routes enable row level security;
revoke all on private.capital_advance_wallet_routes from public,anon,authenticated;

create or replace function public.list_capital_advance_origins_v1(p_profile_id uuid)
returns table(kind text,origin_id uuid,source_id uuid,label text,institution text,logo_url text,available numeric,selectable boolean,detail text)
language plpgsql stable security definer set search_path=pg_catalog,public,private,pg_temp as $$
declare v_user uuid:=auth.uid(); v_owner uuid; v_wallet boolean; v_card_allowed boolean;
begin
 if v_user is null or p_profile_id is null or not private.financial_actor_can_access(p_profile_id) then raise exception 'Perfil sem autorização.' using errcode='42501'; end if;
 select p.user_id into v_owner from public.perfis p where p.id=p_profile_id;
 if not found then raise exception 'Perfil indisponível.' using errcode='42501'; end if;
 v_wallet:=coalesce(v_owner=v_user,false) and public.can_access_personal_wallet() and public.is_wallet_integration_enabled(v_user);
 v_card_allowed:=v_wallet and public.is_platform_super_admin();
 return query
 select 'SOURCE'::text,f.id,f.id,f.name,f.name,f.logo_url,
 case when f.type='CARD' or x.linked then null::numeric else f.balance end,
 not (f.type='CARD' or x.linked),
 case when x.linked then 'Origem vinculada indisponível' when f.type='CARD' then 'Sem cartão vinculado' else 'Saldo da fonte' end
 from public.fontes f cross join lateral (
 select exists(select 1 from public.capital_source_wallet_references r where r.source_id=f.id)
 or exists(select 1 from public.personal_wallet_accounts a where a.capital_source_id=f.id and a.archived_at is null) as linked
 ) x
 where f.profile_id=p_profile_id and f.archived_at is null and (not x.linked or not v_wallet)
 union all
 select 'ACCOUNT',a.id,coalesce(a.capital_source_id,r.source_id),a.nickname,coalesce(a.institution_key,a.bank_name,a.nickname),null::text,a.balance,
 (coalesce(a.capital_source_id,r.source_id) is null or f.id is not null),
 case when coalesce(a.capital_source_id,r.source_id) is not null and f.id is null then 'Vínculo indisponível' else 'Saldo em conta' end
 from public.personal_wallet_accounts a
 left join public.capital_source_wallet_references r on r.owner_user_id=v_user and r.target_kind='ACCOUNT' and r.target_id=a.id
 left join public.fontes f on f.id=coalesce(a.capital_source_id,r.source_id) and f.profile_id=p_profile_id and f.archived_at is null
 where v_wallet and a.owner_user_id=v_user and a.archived_at is null
 union all
 select 'CARD',c.id,r.source_id,c.nickname,coalesce(c.institution_key,c.issuer,c.nickname),null::text,
 greatest(0,round(c.credit_limit-c.used_limit,2)),
 v_card_allowed and (r.source_id is null or (f.id is not null and f.type in ('CARD','MISTO'))),
 case when not v_card_allowed then 'Sem autorização para financiar no cartão'
 when r.source_id is not null and (f.id is null or f.type not in ('CARD','MISTO')) then 'Vínculo indisponível' else 'Limite disponível' end
 from public.personal_wallet_cards c
 left join public.capital_source_wallet_references r on r.owner_user_id=v_user and r.target_kind='CARD' and r.target_id=c.id
 left join public.fontes f on f.id=r.source_id and f.profile_id=p_profile_id and f.archived_at is null
 where v_wallet and c.owner_user_id=v_user and c.status='ACTIVE';
end $$;
revoke all on function public.list_capital_advance_origins_v1(uuid) from public,anon;
grant execute on function public.list_capital_advance_origins_v1(uuid) to authenticated;

create or replace function public.process_wallet_capital_advance_v1(
 p_idempotency_key uuid,p_loan_id uuid,p_installment_id uuid,p_profile_id uuid,
 p_origin_kind text,p_origin_id uuid,p_amount numeric,p_card_total numeric,p_notes text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public,private,pg_temp as $$
declare
 v_user uuid:=auth.uid(); v_owner uuid; v_actor uuid;
 v_loan public.contratos%rowtype; v_inst public.parcelas%rowtype; v_source public.fontes%rowtype;
 v_account public.personal_wallet_accounts%rowtype; v_card public.personal_wallet_cards%rowtype;
 v_existing public.transacoes%rowtype;
 v_source_id uuid; v_mirror uuid; v_inst_id uuid:=p_installment_id; v_tx uuid:=gen_random_uuid();
 v_operation uuid; v_expense uuid; v_wallet_request uuid; v_before numeric; v_after numeric; v_total numeric;
 v_kind text:=upper(coalesce(p_origin_kind,'')); v_result jsonb; v_date date:=(now() at time zone 'America/Manaus')::date;
begin
 if v_user is null or p_idempotency_key is null or p_loan_id is null or p_profile_id is null or p_origin_id is null
 or v_kind not in ('SOURCE','ACCOUNT','CARD') or not private.financial_actor_can_access(p_profile_id) then raise exception 'Aporte não autorizado.' using errcode='42501'; end if;
 if p_amount is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount<=0 or p_amount>999999999999.99 or p_amount<>round(p_amount,2) or length(coalesce(p_notes,''))>2000 then raise exception 'Informe valor positivo com até dois centavos decimais.' using errcode='22023'; end if;
 v_total:=coalesce(p_card_total,p_amount);
 if v_total::text in ('NaN','Infinity','-Infinity') or v_total<p_amount or v_total>999999999999.99 or v_total<>round(v_total,2) or (v_kind<>'CARD' and v_total<>p_amount) then raise exception 'Valor total da origem inválido.' using errcode='22023'; end if;
 select p.user_id into v_owner from public.perfis p where p.id=p_profile_id;
 if not found then raise exception 'Perfil indisponível.'; end if;
 v_actor:=private.financial_actor_profile_id();
 if v_actor is null then raise exception 'Perfil do operador indisponível.' using errcode='42501'; end if;
 if v_kind<>'SOURCE' and (v_owner is distinct from v_user or not public.can_access_personal_wallet() or not public.is_wallet_integration_enabled(v_user) or (v_kind='CARD' and not public.is_platform_super_admin())) then raise exception 'Origem da Carteira não autorizada.' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,0));
 if v_kind<>'SOURCE' then
   perform pg_advisory_xact_lock(hashtextextended(v_user::text,39247));
   perform pg_advisory_xact_lock(hashtextextended(v_user::text,19283));
   perform pg_advisory_xact_lock(hashtextextended(v_user::text,18273));
 end if;
 select * into v_loan from public.contratos where id=p_loan_id and coalesce(profile_id,owner_id)=p_profile_id for update;
 if not found then raise exception 'Contrato indisponível.' using errcode='42501'; end if;
 select * into v_existing from public.transacoes where profile_id=p_profile_id and idempotency_key=p_idempotency_key::text limit 1;
 if found then
   if v_existing.loan_id is distinct from p_loan_id or (p_installment_id is not null and v_existing.installment_id is distinct from p_installment_id)
     or v_existing.type is distinct from 'NOVO_APORTE' or v_existing.amount is distinct from p_amount
     or v_existing.meta->>'origin_kind' is distinct from v_kind or v_existing.meta->>'origin_id' is distinct from p_origin_id::text
     or (v_existing.meta->>'wallet_amount')::numeric is distinct from v_total then raise exception 'Chave de aporte já usada com outros dados.'; end if;
   return v_existing.meta->'result'||jsonb_build_object('success',true,'idempotent_replay',true);
 end if;
 if coalesce(v_loan.is_archived,false) or v_loan.acordo_ativo_id is not null or upper(coalesce(v_loan.status,'')) in ('PAID','PAGO','QUITADO','QUITADA','CANCELADO','CANCELED','RENEGOCIADO','ARCHIVED') then raise exception 'Contrato finalizado ou renegociado.'; end if;
 if v_inst_id is null then
   select id into v_inst_id from public.parcelas where loan_id=p_loan_id and upper(coalesce(status,'')) not in ('PAID','PAGO','QUITADO','QUITADA','CANCELADO','CANCELED','RENEGOCIADO')
   and coalesce(principal_remaining,0)+coalesce(interest_remaining,0)+coalesce(late_fee_accrued,0)>0
   order by coalesce(data_vencimento,due_date) asc nulls last,numero_parcela asc nulls last,id limit 1;
 end if;
 select * into v_inst from public.parcelas where id=v_inst_id and loan_id=p_loan_id for update;
 if not found or upper(coalesce(v_inst.status,'')) in ('PAID','PAGO','QUITADO','QUITADA','CANCELADO','CANCELED','RENEGOCIADO')
 or coalesce(v_inst.principal_remaining,0)+coalesce(v_inst.interest_remaining,0)+coalesce(v_inst.late_fee_accrued,0)<=0 then raise exception 'Parcela em aberto indisponível.'; end if;

 if v_kind='SOURCE' then
   v_source_id:=p_origin_id;
 elsif v_kind='ACCOUNT' then
   select * into v_account from public.personal_wallet_accounts where id=p_origin_id and owner_user_id=v_user and archived_at is null for update;
   if not found then raise exception 'Conta indisponível.'; end if;
   if v_account.balance<p_amount then raise exception 'Saldo insuficiente na conta de origem.'; end if;
   v_mirror:=v_account.capital_source_id;
   v_source_id:=v_mirror;
   if v_source_id is null then select r.source_id into v_source_id from public.capital_source_wallet_references r where r.owner_user_id=v_user and r.target_kind='ACCOUNT' and r.target_id=p_origin_id; end if;
   if v_source_id is null then
     -- Reuse the canonical account mirror provisioner inside this transaction.
     v_source_id:=public.personal_wallet_ensure_capital_source(p_origin_id);
     v_mirror:=v_source_id;
   end if;
 else
   select * into v_card from public.personal_wallet_cards where id=p_origin_id and owner_user_id=v_user and status='ACTIVE' for update;
   if not found then raise exception 'Cartão ativo indisponível.'; end if;
   if round(v_card.credit_limit-v_card.used_limit,2)<v_total then raise exception 'Limite disponível do cartão insuficiente.'; end if;
   select r.source_id into v_source_id from public.capital_source_wallet_references r where r.owner_user_id=v_user and r.target_kind='CARD' and r.target_id=p_origin_id;
   if v_source_id is null then
     insert into public.fontes(profile_id,name,type,balance) values(p_profile_id,left(v_card.nickname||' · cartão',100),'CARD',0) returning id into v_source_id;
     insert into public.capital_source_wallet_references(source_id,owner_user_id,target_kind,target_id) values(v_source_id,v_user,'CARD',p_origin_id);
   end if;
 end if;
 select * into v_source from public.fontes where id=v_source_id and profile_id=p_profile_id and archived_at is null for update;
 if not found then raise exception 'Fonte indisponível ou vínculo divergente.' using errcode='42501'; end if;
 if v_kind='CARD' and v_source.type not in ('CARD','MISTO') then raise exception 'Vínculo do cartão incompatível.'; end if;
 if v_kind='SOURCE' and (v_source.type='CARD' or exists(select 1 from public.capital_source_wallet_references r where r.source_id=v_source.id) or exists(select 1 from public.personal_wallet_accounts a where a.capital_source_id=v_source.id and a.archived_at is null)) then raise exception 'Escolha diretamente a conta ou o cartão vinculado.'; end if;
 v_before:=v_source.balance;
 if v_kind='SOURCE' then
   update public.fontes set balance=round(coalesce(balance,0)-p_amount,2) where id=v_source_id;
 elsif v_kind='ACCOUNT' then
   if v_mirror is not null and v_before is distinct from v_account.balance then raise exception 'Saldo espelhado divergente; confira a conta antes de aportar.'; end if;
   v_wallet_request:=md5('capital-advance-account:'||p_idempotency_key::text)::uuid;
   update public.personal_wallet_accounts set balance=round(balance-p_amount,2),updated_at=now() where id=p_origin_id and owner_user_id=v_user;
   insert into public.personal_wallet_account_operations(owner_user_id,request_id,operation_type,from_account_id,amount,description,category,operation_date,contract_id,installment_id)
   values(v_user,v_wallet_request,'LOAN_DISBURSEMENT',p_origin_id,p_amount,left('Novo aporte · '||coalesce(v_loan.debtor_name,'Contrato'),240),'Empréstimo concedido',v_date,p_loan_id,v_inst_id) returning id into v_operation;
 else
   v_wallet_request:=md5('capital-advance-card:'||p_idempotency_key::text)::uuid;
   if exists(select 1 from public.personal_wallet_expenses where owner_user_id=v_user and request_id=v_wallet_request) then raise exception 'Identificador de compra já utilizado.'; end if;
   v_expense:=public.personal_wallet_create_expense(left('Novo aporte · '||coalesce(v_loan.debtor_name,'Contrato'),240),v_total,'Empréstimos',v_date,null,null,p_origin_id,'PENDING',1,null,'Aporte vinculado ao contrato',v_wallet_request);
   if not exists(select 1 from public.personal_wallet_expenses where id=v_expense and owner_user_id=v_user and card_id=p_origin_id and amount=v_total and request_id=v_wallet_request) then raise exception 'Compra do aporte não confirmada.'; end if;
 end if;
 update public.contratos set principal=round(coalesce(principal,0)+p_amount,2),total_to_receive=round(coalesce(total_to_receive,0)+p_amount,2) where id=p_loan_id;
 update public.parcelas set principal_remaining=round(coalesce(principal_remaining,0)+p_amount,2),scheduled_principal=round(coalesce(scheduled_principal,0)+p_amount,2),amount=round(coalesce(amount,0)+p_amount,2),valor_parcela=round(coalesce(valor_parcela,0)+p_amount,2) where id=v_inst_id;
 select balance into v_after from public.fontes where id=v_source_id;
 v_result:=jsonb_build_object('success',true,'transaction_id',v_tx,'idempotency_key',p_idempotency_key,'operation_type','NOVO_APORTE','amount',p_amount,'source_id',v_source_id,'origin_kind',v_kind,'origin_id',p_origin_id,'wallet_amount',v_total,'wallet_expense_id',v_expense,'wallet_operation_id',v_operation,'source_balance_before',v_before,'source_balance_after',v_after,'contract_principal_before',coalesce(v_loan.principal,0),'contract_principal_after',coalesce(v_loan.principal,0)+p_amount,'installment_principal_before',coalesce(v_inst.principal_remaining,0),'installment_principal_after',coalesce(v_inst.principal_remaining,0)+p_amount,'idempotent_replay',false);
 insert into public.transacoes(id,profile_id,loan_id,installment_id,source_id,date,type,amount,principal_delta,interest_delta,late_fee_delta,notes,category,idempotency_key,operator_id,payment_type,meta)
 values(v_tx,p_profile_id,p_loan_id,v_inst_id,v_source_id,now(),'NOVO_APORTE',p_amount,p_amount,0,0,coalesce(nullif(trim(p_notes),''),'Novo aporte de capital'),'INVESTIMENTO',p_idempotency_key::text,v_actor,'APORTE',
 jsonb_build_object('engine','CAPITAL_ADVANCE_V4','origin_kind',v_kind,'origin_id',p_origin_id,'wallet_amount',v_total,'funding_origin',case when v_kind='CARD' then 'CREDIT_CARD' else v_kind end,'funding_cost',case when v_kind='CARD' then v_total-p_amount else 0 end,'source_balance_effect',case when v_kind='SOURCE' then 'DEBITED' when v_mirror is not null then 'MIRRORED' else 'NONE' end,
 'before',jsonb_build_object('source_balance',v_before,'contract_principal',coalesce(v_loan.principal,0),'contract_total_to_receive',coalesce(v_loan.total_to_receive,0),'installment_principal',coalesce(v_inst.principal_remaining,0),'installment_scheduled_principal',coalesce(v_inst.scheduled_principal,0),'installment_amount',coalesce(v_inst.amount,0),'installment_value',coalesce(v_inst.valor_parcela,0)),
 'after',jsonb_build_object('source_balance',v_after,'contract_principal',coalesce(v_loan.principal,0)+p_amount,'contract_total_to_receive',coalesce(v_loan.total_to_receive,0)+p_amount,'installment_principal',coalesce(v_inst.principal_remaining,0)+p_amount,'installment_scheduled_principal',coalesce(v_inst.scheduled_principal,0)+p_amount,'installment_amount',coalesce(v_inst.amount,0)+p_amount,'installment_value',coalesce(v_inst.valor_parcela,0)+p_amount),'result',v_result));
 if v_kind<>'SOURCE' then
   insert into private.capital_advance_wallet_routes(transaction_id,owner_user_id,origin_kind,origin_id,mirror_source_id,operation_id,expense_id,wallet_amount)
   values(v_tx,v_user,v_kind,p_origin_id,v_mirror,v_operation,v_expense,v_total);
 end if;
 return v_result;
end $$;
revoke all on function public.process_wallet_capital_advance_v1(uuid,uuid,uuid,uuid,text,uuid,numeric,numeric,text) from public,anon;
grant execute on function public.process_wallet_capital_advance_v1(uuid,uuid,uuid,uuid,text,uuid,numeric,numeric,text) to authenticated;

-- Prevent manual removal or structural editing of a purchase tied to an advance.
create or replace function private.guard_advance_purchase_v1() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,private,pg_temp as $$
declare v_id uuid;
begin
 v_id:=case when tg_op='INSERT' then new.expense_id else old.expense_id end;
 if exists(select 1 from private.capital_advance_wallet_routes r where r.expense_id=v_id and r.reversed_at is null) then
   if tg_op in ('DELETE','INSERT') then raise exception 'Compra vinculada a aporte: use o estorno do contrato.'; end if;
   if new.amount is distinct from old.amount or new.expense_id is distinct from old.expense_id or new.owner_user_id is distinct from old.owner_user_id or new.installment_number is distinct from old.installment_number or new.status='CANCELED' then raise exception 'Parcela vinculada a aporte: use o estorno do contrato.'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger guard_advance_purchase_installments before insert or update or delete on public.personal_wallet_expense_installments for each row execute function private.guard_advance_purchase_v1();
create or replace function private.guard_advance_expense_v1() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,private,pg_temp as $$
begin
 if exists(select 1 from private.capital_advance_wallet_routes r where r.expense_id=old.id and r.reversed_at is null) then
   if tg_op='DELETE' then raise exception 'Compra vinculada a aporte: use o estorno do contrato.'; end if;
   if row(new.amount,new.card_id,new.account_id,new.owner_user_id,new.request_id,new.expense_date,new.due_date,new.entry_type,new.affects_limit,new.is_invoice_credit,new.is_opening_summary,new.installment_count)
    is distinct from row(old.amount,old.card_id,old.account_id,old.owner_user_id,old.request_id,old.expense_date,old.due_date,old.entry_type,old.affects_limit,old.is_invoice_credit,old.is_opening_summary,old.installment_count) or new.status='CANCELED' then raise exception 'Compra vinculada a aporte: use o estorno do contrato.'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger guard_advance_expense before update or delete on public.personal_wallet_expenses for each row execute function private.guard_advance_expense_v1();
revoke all on function private.guard_advance_purchase_v1(),private.guard_advance_expense_v1() from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.reverse_capital_advance_v4(p_original_idempotency_key uuid, p_reversal_idempotency_key uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions', 'pg_temp'
AS $function$
declare
  v_original public.transacoes%rowtype;
  v_existing public.transacoes%rowtype;
  v_before jsonb;
  v_after jsonb;
  v_amount numeric;
  v_current_contract_principal numeric;
  v_current_contract_total numeric;
  v_current_installment_principal numeric;
  v_current_installment_scheduled numeric;
  v_current_installment_amount numeric;
  v_current_installment_value numeric;
  v_reversal_id uuid := gen_random_uuid();
  v_result jsonb;
  v_route private.capital_advance_wallet_routes%rowtype;
  v_account public.personal_wallet_accounts%rowtype;
  v_card_used numeric;
begin
  if p_original_idempotency_key is null or p_reversal_idempotency_key is null then
    raise exception 'Chaves do aporte e do estorno sao obrigatorias.';
  end if;
  if nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'Motivo do estorno obrigatorio.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_original_idempotency_key::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(p_reversal_idempotency_key::text, 0));

  select * into v_original
  from public.transacoes
  where idempotency_key = p_original_idempotency_key::text
    and upper(coalesce(type, '')) in ('LEND_MORE', 'NOVO_APORTE')
    and coalesce(meta ->> 'engine', '') = 'CAPITAL_ADVANCE_V4'
  order by created_at desc nulls last, id desc
  limit 1
  for update;

  if not found then
    raise exception 'Aporte V4 nao encontrado. Operacoes legadas exigem reconciliacao manual.';
  end if;
  if not private.financial_actor_can_access(v_original.profile_id) then
    raise exception 'Usuario sem permissao para estornar este aporte.';
  end if;

  select * into v_existing
  from public.transacoes
  where profile_id = v_original.profile_id
    and idempotency_key = p_reversal_idempotency_key::text
  limit 1;
  if found then
    if v_existing.reversed_of_transaction_id is distinct from v_original.id
       or upper(coalesce(v_existing.type, '')) <> 'REVERSAL' then
      raise exception 'Chave de idempotencia do estorno ja utilizada por outra operacao.';
    end if;
    return coalesce(v_existing.meta -> 'result', '{}'::jsonb)
      || jsonb_build_object('success', true, 'idempotent_replay', true);
  end if;

  if exists (
    select 1 from public.transacoes t
    where t.reversed_of_transaction_id = v_original.id
       or t.original_tx_id = v_original.id
  ) then
    raise exception 'Aporte ja estornado.';
  end if;
  if exists (
    select 1 from public.transacoes later
    where later.installment_id = v_original.installment_id
      and coalesce(later.created_at, later.date) > coalesce(v_original.created_at, v_original.date)
      and later.id <> v_original.id
  ) then
    raise exception 'Existem operacoes posteriores na parcela. Estorno bloqueado.';
  end if;

  select * into v_route from private.capital_advance_wallet_routes where transaction_id=v_original.id for update;
  if v_original.meta->>'origin_kind' in ('ACCOUNT','CARD') and v_route.transaction_id is null then raise exception 'Vínculo do aporte ausente; estorno bloqueado.'; end if;
  if v_route.transaction_id is not null then
    if auth.uid() is distinct from v_route.owner_user_id or not public.can_access_personal_wallet() or (v_route.origin_kind='CARD' and not public.is_platform_super_admin()) then raise exception 'Estorno da Carteira não autorizado.' using errcode='42501'; end if;
    perform pg_advisory_xact_lock(hashtextextended(v_route.owner_user_id::text,39247));
    perform pg_advisory_xact_lock(hashtextextended(v_route.owner_user_id::text,19283));
    perform pg_advisory_xact_lock(hashtextextended(v_route.owner_user_id::text,18273));
  end if;
  perform 1 from public.fontes where id = v_original.source_id and profile_id = v_original.profile_id for update;
  if not found then raise exception 'Fonte do aporte nao encontrada.'; end if;

  select coalesce(principal, 0), coalesce(total_to_receive, 0)
  into v_current_contract_principal, v_current_contract_total
  from public.contratos
  where id = v_original.loan_id
  for update;
  if not found then raise exception 'Contrato do aporte nao encontrado.'; end if;

  select coalesce(principal_remaining, 0), coalesce(scheduled_principal, 0),
         coalesce(amount, 0), coalesce(valor_parcela, 0)
  into v_current_installment_principal, v_current_installment_scheduled,
       v_current_installment_amount, v_current_installment_value
  from public.parcelas
  where id = v_original.installment_id
    and loan_id = v_original.loan_id
  for update;
  if not found then raise exception 'Parcela do aporte nao encontrada.'; end if;

  v_before := v_original.meta -> 'before';
  v_after := v_original.meta -> 'after';
  v_amount := round(coalesce(v_original.amount, 0)::numeric, 2);
  if v_after ? 'interest_remaining' and not exists (select 1 from public.parcelas where id=v_original.installment_id and interest_remaining=(v_after->>'interest_remaining')::numeric and scheduled_interest=(v_after->>'scheduled_interest')::numeric) then raise exception 'Estado dos juros divergiu do snapshot do aporte. Estorno automatico bloqueado.'; end if;

  if round(v_current_contract_principal, 2) <> round((v_after ->> 'contract_principal')::numeric, 2)
     or round(v_current_contract_total, 2) <> round((v_after ->> 'contract_total_to_receive')::numeric, 2)
     or round(v_current_installment_principal, 2) <> round((v_after ->> 'installment_principal')::numeric, 2)
     or round(v_current_installment_scheduled, 2) <> round((v_after ->> 'installment_scheduled_principal')::numeric, 2)
     or round(v_current_installment_amount, 2) <> round((v_after ->> 'installment_amount')::numeric, 2)
     or round(v_current_installment_value, 2) <> round((v_after ->> 'installment_value')::numeric, 2) then
    raise exception 'Estado financeiro divergiu do snapshot do aporte. Estorno automatico bloqueado.';
  end if;

  if v_route.transaction_id is null then
    update public.fontes set balance=round(coalesce(balance,0)+v_amount,2) where id=v_original.source_id;
  elsif v_route.reversed_at is not null then raise exception 'Origem do aporte já estornada.';
  elsif v_route.origin_kind='ACCOUNT' then
    select * into v_account from public.personal_wallet_accounts where id=v_route.origin_id and owner_user_id=v_route.owner_user_id and archived_at is null for update;
    if not found or v_account.capital_source_id is distinct from v_route.mirror_source_id then raise exception 'Conta original ou vínculo indisponível.'; end if;
    if not exists(select 1 from public.personal_wallet_account_operations o where o.id=v_route.operation_id and o.owner_user_id=v_route.owner_user_id and o.from_account_id=v_account.id and o.amount=v_route.wallet_amount and o.voided_at is null and o.contract_id=v_original.loan_id and o.installment_id=v_original.installment_id) then raise exception 'Movimentação original divergente.'; end if;
    update private.capital_advance_wallet_routes set reversed_at=now() where transaction_id=v_original.id;
    update public.personal_wallet_accounts set balance=round(balance+v_route.wallet_amount,2),updated_at=now() where id=v_account.id;
    update public.personal_wallet_account_operations set voided_at=now() where id=v_route.operation_id;
    insert into public.personal_wallet_account_operations(owner_user_id,request_id,operation_type,to_account_id,amount,description,category,operation_date,contract_id,installment_id,voided_at,voids_operation_id)
    values(v_route.owner_user_id,md5('capital-advance-reversal:'||p_reversal_idempotency_key::text)::uuid,'LOAN_REPAYMENT',v_account.id,v_route.wallet_amount,'Estorno de aporte','Estorno de aporte',(now() at time zone 'America/Manaus')::date,v_original.loan_id,v_original.installment_id,now(),v_route.operation_id);
  else
    -- A paid or imported bank charge needs its own bank reconciliation.
    perform pg_advisory_xact_lock(hashtextextended(v_route.owner_user_id::text||':expense:'||v_route.expense_id::text,0));
    select used_limit into v_card_used from public.personal_wallet_cards where id=v_route.origin_id and owner_user_id=v_route.owner_user_id for update;
    if not found then raise exception 'Cartão original indisponível.'; end if;
    if not exists(select 1 from public.personal_wallet_expenses e where e.id=v_route.expense_id and e.owner_user_id=v_route.owner_user_id and e.card_id=v_route.origin_id and e.amount=v_route.wallet_amount and e.status='PENDING')
    or exists(select 1 from public.personal_wallet_statement_rows where expense_id=v_route.expense_id)
    or exists(select 1 from public.personal_wallet_expense_installments where expense_id=v_route.expense_id and (status<>'PENDING' or coalesce(paid_amount,0)>0)) then raise exception 'Compra conciliada, alterada ou paga: estorno automático indisponível.'; end if;
    update private.capital_advance_wallet_routes set reversed_at=now() where transaction_id=v_original.id;
    perform public.personal_wallet_cancel_expense_idempotent(v_route.expense_id,md5('capital-advance-reversal:'||p_reversal_idempotency_key::text)::uuid);
    if (select used_limit from public.personal_wallet_cards where id=v_route.origin_id) is distinct from greatest(0,round(v_card_used-v_route.wallet_amount,2)) then raise exception 'Posição do cartão divergente; concilie antes do estorno.'; end if;
  end if;

  update public.contratos
  set principal = (v_before ->> 'contract_principal')::numeric,
      total_to_receive = (v_before ->> 'contract_total_to_receive')::numeric
  where id = v_original.loan_id;

  update public.parcelas
  set principal_remaining = (v_before ->> 'installment_principal')::numeric,
      scheduled_principal = (v_before ->> 'installment_scheduled_principal')::numeric,
      amount = (v_before ->> 'installment_amount')::numeric,
      valor_parcela = (v_before ->> 'installment_value')::numeric,
    interest_remaining = case when v_before ? 'interest_remaining' then (v_before->>'interest_remaining')::numeric else interest_remaining end,
    scheduled_interest = case when v_before ? 'scheduled_interest' then (v_before->>'scheduled_interest')::numeric else scheduled_interest end
  where id = v_original.installment_id;

  v_result := jsonb_build_object(
    'success', true,
    'transaction_id', v_reversal_id,
    'original_transaction_id', v_original.id,
    'idempotency_key', p_reversal_idempotency_key,
    'amount_reversed', v_amount,
    'idempotent_replay', false
  );

  insert into public.transacoes (
    id, profile_id, loan_id, installment_id, source_id, date, type, amount,
    principal_delta, interest_delta, late_fee_delta, notes, category,
    idempotency_key, operator_id, original_tx_id, reversed_of_transaction_id,
    payment_type, meta
  ) values (
    v_reversal_id, v_original.profile_id, v_original.loan_id,
    v_original.installment_id, v_original.source_id, now(), 'REVERSAL', -v_amount,
    -v_amount, 0, 0, trim(p_reason), 'ESTORNO', p_reversal_idempotency_key::text,
    private.financial_actor_profile_id(), v_original.id, v_original.id, 'APORTE',
    jsonb_build_object(
      'engine', 'CAPITAL_ADVANCE_V4',
      'reversal_of_idempotency_key', p_original_idempotency_key,
      'reason', trim(p_reason),
      'result', v_result
    )
  );

  return v_result;
end;
$function$;
notify pgrst,'reload schema';
