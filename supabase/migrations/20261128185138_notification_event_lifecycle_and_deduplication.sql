-- Notification lifecycle only; no financial records are modified.
create or replace function private.notification_event_dedupe()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare r text:=new.metadata->>'notification_rule';
begin
 if r='wallet_invoice_reminder' and new.item_type='fatura' and new.metadata->>'card_id' is not null and new.metadata->>'kind' in ('CLOSE','DUE') and new.metadata->>'date' is not null then
   perform pg_advisory_xact_lock(hashtextextended('notification:'||new.profile_id::text,0));
   if exists(select 1 from public.notificacoes n where n.profile_id=new.profile_id and n.item_type='fatura' and n.metadata->>'notification_rule'=r and n.metadata->>'card_id'=new.metadata->>'card_id' and n.metadata->>'kind'=new.metadata->>'kind' and n.metadata->>'date'=new.metadata->>'date') then return null; end if;
   new.item_id:=coalesce(new.item_id,new.id);
 elsif r='billing_milestone' and new.item_type='parcela' and new.metadata->>'installment_id' is not null and new.metadata->>'milestone_date' is not null and new.metadata->>'milestone' is not null then
   perform pg_advisory_xact_lock(hashtextextended('notification:'||new.profile_id::text,0));
   if exists(select 1 from public.notificacoes n where n.profile_id=new.profile_id and n.item_type='parcela' and n.metadata->>'notification_rule'=r and n.metadata->>'installment_id'=new.metadata->>'installment_id' and n.metadata->>'milestone_date'=new.metadata->>'milestone_date' and n.metadata->>'milestone'=new.metadata->>'milestone') then return null; end if;
 end if;
 return new;
end $$;
revoke all on function private.notification_event_dedupe() from public,anon,authenticated;
drop trigger if exists notification_event_dedupe on public.notificacoes;
create trigger notification_event_dedupe before insert on public.notificacoes for each row execute function private.notification_event_dedupe();

create or replace function public.sync_wallet_notification_lifecycle(p_profile_id uuid)
returns setof public.notificacoes language plpgsql security definer set search_path=pg_catalog,public,private,pg_temp as $$
declare
 v_owner uuid:=auth.uid(); v_today date:=(now() at time zone 'America/Manaus')::date;
 c public.personal_wallet_cards%rowtype; m date; d record; e record; keep_id uuid; k text; v_days integer;
 v_expected text[]:=array[]::text[]; v_title text; v_message text; v_when text;
begin
 if v_owner is null or not exists(select 1 from public.perfis p where p.id=p_profile_id and p.user_id=v_owner) or not public.can_access_personal_wallet() then raise exception 'Acesso nao autorizado aos alertas da carteira.' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('notification:'||p_profile_id::text,0));
 for c in select * from public.personal_wallet_cards where owner_user_id=v_owner and status='ACTIVE' and due_day is not null loop
   m:=private.wallet_card_cycle_month_for_date(c,v_today);
   for d in select x.cycle_month, q.closing_date, q.due_date from (values ((m-interval '1 month')::date),(m)) x(cycle_month) cross join lateral private.wallet_card_cycle_dates(c,x.cycle_month) q loop
     for e in select * from (values ('CLOSE',d.closing_date),('DUE',d.due_date)) x(kind,event_date) loop
       v_days:=e.event_date-v_today;
       if v_days is null or v_days not between 0 and 3 then continue; end if;
       if e.kind='DUE' and coalesce(private.wallet_effective_cycle_amount(v_owner,c.id,d.cycle_month),0)<=0 then continue; end if;
       k:=c.id::text||':'||e.kind||':'||e.event_date::text;
       if k=any(v_expected) then continue; end if;
       v_expected:=array_append(v_expected,k);
       v_when:=case v_days when 0 then 'hoje' when 1 then 'amanhã' else 'em '||v_days||' dias' end;
       v_title:=case when e.kind='CLOSE' then case when v_days=0 then 'Fechamento hoje' else 'Fatura vai fechar' end else case when v_days=0 then 'Fatura vence hoje' else 'Fatura vai vencer' end end;
       v_message:=c.nickname||': fatura '||case when e.kind='CLOSE' then 'fecha ' else 'vence ' end||v_when||' ('||to_char(e.event_date,'DD/MM')||').';
       select n.id into keep_id from public.notificacoes n where n.profile_id=p_profile_id and n.item_type='fatura' and n.metadata->>'notification_rule'='wallet_invoice_reminder' and n.metadata->>'card_id'=c.id::text and n.metadata->>'kind'=e.kind and n.metadata->>'date'=e.event_date::text and n.read_at is null order by n.created_at desc,n.id limit 1;
       if keep_id is not null then
         update public.notificacoes n set titulo=v_title,mensagem=v_message,item_id=coalesce(n.item_id,n.id),metadata=n.metadata||jsonb_build_object('bank',coalesce(c.issuer,c.nickname),'days',v_days,'cycle_month',d.cycle_month) where n.id=keep_id and (n.titulo is distinct from v_title or n.mensagem is distinct from v_message or n.item_id is null or n.metadata->>'days' is distinct from v_days::text or n.metadata->>'cycle_month' is distinct from d.cycle_month::text);
         update public.notificacoes n set read_at=now(),metadata=n.metadata||jsonb_build_object('auto_resolved','duplicate') where n.profile_id=p_profile_id and n.item_type='fatura' and n.metadata->>'notification_rule'='wallet_invoice_reminder' and n.metadata->>'card_id'=c.id::text and n.metadata->>'kind'=e.kind and n.metadata->>'date'=e.event_date::text and n.read_at is null and n.id<>keep_id;
       else
         insert into public.notificacoes(profile_id,titulo,mensagem,item_type,item_id,action_url,metadata) values(p_profile_id,v_title,v_message,'fatura',gen_random_uuid(),'/carteira/cartoes',jsonb_build_object('notification_rule','wallet_invoice_reminder','card_id',c.id,'kind',e.kind,'date',e.event_date,'bank',coalesce(c.issuer,c.nickname),'days',v_days,'cycle_month',d.cycle_month));
       end if;
     end loop;
   end loop;
 end loop;
 update public.notificacoes n set read_at=now(),metadata=n.metadata||jsonb_build_object('auto_resolved','expired_or_settled') where n.profile_id=p_profile_id and n.item_type='fatura' and n.metadata->>'notification_rule'='wallet_invoice_reminder' and n.read_at is null and not coalesce(((n.metadata->>'card_id')||':'||(n.metadata->>'kind')||':'||(n.metadata->>'date'))=any(v_expected),false);
 -- Preserve billing history; exact-day milestones must not remain active.
 update public.notificacoes n set read_at=now(),metadata=n.metadata||jsonb_build_object('auto_resolved','expired') where n.profile_id=p_profile_id and n.item_type='parcela' and n.metadata->>'notification_rule'='billing_milestone' and n.read_at is null and n.metadata->>'milestone_date' is distinct from v_today::text;
 with ranked as (select n.id,row_number() over(partition by n.metadata->>'installment_id',n.metadata->>'milestone_date',n.metadata->>'milestone' order by n.created_at desc,n.id) rn from public.notificacoes n where n.profile_id=p_profile_id and n.item_type='parcela' and n.metadata->>'notification_rule'='billing_milestone' and n.read_at is null and n.metadata->>'installment_id' is not null)
 update public.notificacoes n set read_at=now(),metadata=n.metadata||jsonb_build_object('auto_resolved','duplicate') from ranked r where n.id=r.id and r.rn>1;
 return query select n.* from public.notificacoes n where n.profile_id=p_profile_id and n.item_type='fatura' and n.metadata->>'notification_rule'='wallet_invoice_reminder' and n.read_at is null order by n.created_at desc;
end $$;
revoke all on function public.sync_wallet_notification_lifecycle(uuid) from public,anon;
grant execute on function public.sync_wallet_notification_lifecycle(uuid) to authenticated;
notify pgrst,'reload schema';
