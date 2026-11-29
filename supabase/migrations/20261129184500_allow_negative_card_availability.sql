-- Keep the selector truthful when a card's used limit exceeds its configured limit.
-- This changes presentation/eligibility only; it does not alter historical balances.
create or replace function public.list_capital_advance_origins_v1(p_profile_id uuid)
returns table(kind text,origin_id uuid,source_id uuid,label text,institution text,logo_url text,available numeric,selectable boolean,detail text)
language plpgsql stable security definer set search_path=pg_catalog,public,private,pg_temp as $$
declare v_user uuid; v_owner uuid; v_wallet boolean; v_card_allowed boolean;
begin
 v_user:=auth.uid();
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
 round(c.credit_limit-c.used_limit,2),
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
