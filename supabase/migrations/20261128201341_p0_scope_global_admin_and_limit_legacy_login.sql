-- Isolate platform administration from account administration.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 select auth.uid() is not null and public.is_platform_super_admin();
$$;
create or replace function public.is_master_safe() returns boolean
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 select auth.uid() is not null and public.is_platform_super_admin();
$$;
create or replace function public.get_accessible_ids() returns table(id uuid)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 with actor as (
   select p.id,p.supervisor_id,p.owner_profile_id from public.perfis p
   where p.user_id=auth.uid() limit 1
 )
 select p.id from public.perfis p where auth.uid() is not null and public.is_platform_super_admin()
 union select a.id from actor a
 union select p.id from public.perfis p join actor a on p.id=a.supervisor_id or p.id=a.owner_profile_id
 union select p.id from public.perfis p join actor a on p.supervisor_id=a.id or p.owner_profile_id=a.id;
$$;
-- Bound legacy PIN attempts by existing profile, not arbitrary input.
create table if not exists private.legacy_login_attempts (
 profile_id uuid primary key references public.perfis(id) on delete cascade,
 window_started timestamptz not null,
 attempts integer not null check (attempts between 1 and 8)
);
alter table private.legacy_login_attempts enable row level security;
revoke all on private.legacy_login_attempts from public,anon,authenticated;
create or replace function public.resolve_team_login(p_document text,p_pin text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,private,pg_temp as $$
declare v_profile uuid; v_email text; v_attempts integer; v_now timestamptz:=clock_timestamp();
begin
 if length(coalesce(p_document,'')) not between 3 and 254 or length(coalesce(p_pin,'')) not between 4 and 128 then return null; end if;
 select p.id into v_profile from public.perfis p join auth.users u on u.id=p.user_id
 where (p.document=p_document or lower(p.usuario_email)=lower(p_document)) and u.email_confirmed_at is not null order by p.id limit 1;
 if v_profile is null then return null; end if;
 insert into private.legacy_login_attempts as a(profile_id,window_started,attempts)
 values(v_profile,v_now,1)
 on conflict(profile_id) do update set
 window_started=case when a.window_started<=v_now-interval '15 minutes' then v_now else a.window_started end,
 attempts=case when a.window_started<=v_now-interval '15 minutes' then 1 else a.attempts+1 end
 where a.window_started<=v_now-interval '15 minutes' or a.attempts<8
 returning attempts into v_attempts;
 if not found then return null; end if;
 select u.email into v_email from public.perfis p join auth.users u on u.id=p.user_id
 where p.id=v_profile and (p.senha_acesso=p_pin or p.access_code=p_pin) and u.email_confirmed_at is not null;
 if v_email is null then return null; end if;
 return jsonb_build_object('auth_email',v_email);
end $$;
revoke all on function public.resolve_team_login(text,text) from public;
grant execute on function public.resolve_team_login(text,text) to anon,authenticated;
notify pgrst,'reload schema';
