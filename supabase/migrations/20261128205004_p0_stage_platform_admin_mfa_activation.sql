-- Opt-in activation is restricted to the authenticated platform SUPER_ADMIN.
-- No account is locked before a verified factor and an AAL2 session exist.
create table if not exists private.platform_admin_mfa_required (
 user_id uuid primary key references auth.users(id) on delete cascade,
 enabled_at timestamptz not null default now()
);
alter table private.platform_admin_mfa_required enable row level security;
revoke all on private.platform_admin_mfa_required from public,anon,authenticated;
create or replace function public.platform_admin_mfa_status_v1()
returns jsonb language sql stable security definer set search_path=pg_catalog,public,private,pg_temp as $$
 select jsonb_build_object(
 'is_admin',exists(select 1 from public.platform_admins a where a.user_id=auth.uid() and a.role='SUPER_ADMIN'),
 'required',exists(select 1 from private.platform_admin_mfa_required m join public.platform_admins a on a.user_id=m.user_id and a.role='SUPER_ADMIN' where m.user_id=auth.uid()),
 'verified',exists(select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.status='verified'),
 'aal2',coalesce(auth.jwt()->>'aal','aal1')='aal2');
$$;
create or replace function public.activate_platform_admin_mfa_v1()
returns boolean language plpgsql security definer set search_path=pg_catalog,public,private,pg_temp as $$
declare v_uid uuid:=auth.uid();
begin
 if v_uid is null or not exists(select 1 from public.platform_admins a where a.user_id=v_uid and a.role='SUPER_ADMIN') then raise exception 'Acesso negado.' using errcode='42501'; end if;
 if coalesce(auth.jwt()->>'aal','aal1')<>'aal2' or not exists(select 1 from auth.mfa_factors f where f.user_id=v_uid and f.status='verified' and f.factor_type='totp') then raise exception 'Confirme o autenticador antes de ativar a protecao.' using errcode='42501'; end if;
 insert into private.platform_admin_mfa_required(user_id) values(v_uid) on conflict do nothing;
 return true;
end $$;
-- Existing administrator access stays unchanged until activation. Once activated,
-- removing the factor does not silently turn MFA off.
create or replace function public.is_platform_super_admin()
returns boolean language sql stable security definer set search_path=pg_catalog,public,private,pg_temp as $$
 select auth.uid() is not null
 and exists(select 1 from public.platform_admins a where a.user_id=auth.uid() and a.role='SUPER_ADMIN')
 and (not exists(select 1 from private.platform_admin_mfa_required m where m.user_id=auth.uid())
 or (coalesce(auth.jwt()->>'aal','aal1')='aal2' and exists(select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.status='verified')));
$$;
revoke all on function public.platform_admin_mfa_status_v1(),public.activate_platform_admin_mfa_v1() from public,anon;
grant execute on function public.platform_admin_mfa_status_v1(),public.activate_platform_admin_mfa_v1() to authenticated;
notify pgrst,'reload schema';
