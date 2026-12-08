-- Only platform administrator can manage the legacy credential, and the value is hashed privately.
create table if not exists private.profile_legacy_credentials (
 profile_id uuid primary key references public.perfis(id) on delete cascade,
 password_hash text,
 code_hash text,
 updated_at timestamptz not null default now(),
 check (password_hash is not null or code_hash is not null)
);
alter table private.profile_legacy_credentials enable row level security;
revoke all on private.profile_legacy_credentials from public,anon,authenticated;
create or replace function private.capture_legacy_credential_v1()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,private,extensions,pg_temp as $$
declare v_pass text; v_code text;
begin
 if nullif(new.senha_acesso,'') is null and nullif(new.access_code,'') is null then return new; end if;
 if octet_length(coalesce(new.senha_acesso,''))>72 or octet_length(coalesce(new.access_code,''))>72 then raise exception 'Credencial legada excede o limite permitido.' using errcode='22023'; end if;
 v_pass:=case when nullif(new.senha_acesso,'') is not null then extensions.crypt(new.senha_acesso,extensions.gen_salt('bf',10)) end;
 v_code:=case when nullif(new.access_code,'') is not null then extensions.crypt(new.access_code,extensions.gen_salt('bf',10)) end;
 insert into private.profile_legacy_credentials as c(profile_id,password_hash,code_hash)
 values(new.id,v_pass,v_code)
 on conflict(profile_id) do update set password_hash=coalesce(excluded.password_hash,c.password_hash),code_hash=coalesce(excluded.code_hash,c.code_hash),updated_at=now();
 new.senha_acesso:=null; new.access_code:=null;
 return new;
end $$;
-- Existing rows have already been provisioned; prevent secret material from reaching profile SELECT.
insert into private.profile_legacy_credentials(profile_id,password_hash,code_hash)
select id,case when nullif(senha_acesso,'') is not null then extensions.crypt(senha_acesso,extensions.gen_salt('bf',10)) end,
case when nullif(access_code,'') is not null then extensions.crypt(access_code,extensions.gen_salt('bf',10)) end
from public.perfis where nullif(senha_acesso,'') is not null or nullif(access_code,'') is not null
on conflict(profile_id) do nothing;
do $$ begin
 if exists(select 1 from public.perfis p left join private.profile_legacy_credentials c on c.profile_id=p.id where (nullif(p.senha_acesso,'') is not null and (c.password_hash is null or extensions.crypt(p.senha_acesso,c.password_hash)<>c.password_hash)) or (nullif(p.access_code,'') is not null and (c.code_hash is null or extensions.crypt(p.access_code,c.code_hash)<>c.code_hash))) then raise exception 'Falha de verificacao da migracao de credenciais.'; end if;
end $$;
update public.perfis set senha_acesso=null,access_code=null where senha_acesso is not null or access_code is not null;
-- AFTER trigger for INSERT is unnecessary: current signup no longer accepts credentials in profiles.
-- UPDATE only, since a BEFORE INSERT cannot insert into the credential table before its FK exists.
drop trigger if exists zzzz_capture_legacy_credential_v1 on public.perfis;
create trigger zzzz_capture_legacy_credential_v1 before update of senha_acesso,access_code on public.perfis for each row execute function private.capture_legacy_credential_v1();
revoke all on function private.capture_legacy_credential_v1() from public,anon,authenticated;
-- Refuse reintroduction on INSERT (modern signup uses Auth; existing profiles can use legacy reset).
alter table public.perfis add constraint perfis_no_clear_legacy_credentials check (senha_acesso is null and access_code is null) not valid;
alter table public.perfis validate constraint perfis_no_clear_legacy_credentials;
create or replace function public.resolve_team_login(p_document text,p_pin text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,private,extensions,pg_temp as $$
declare v_profile uuid; v_email text; v_attempts integer; v_now timestamptz:=clock_timestamp();
begin
 if length(coalesce(p_document,'')) not between 3 and 254 or length(coalesce(p_pin,'')) not between 4 and 128 or octet_length(coalesce(p_pin,''))>72 then return null; end if;
 select p.id into v_profile from public.perfis p join auth.users u on u.id=p.user_id
 where (p.document=p_document or lower(p.usuario_email)=lower(p_document)) and u.email_confirmed_at is not null order by p.id limit 1;
 if v_profile is null then return null; end if;
 insert into private.legacy_login_attempts as a(profile_id,window_started,attempts) values(v_profile,v_now,1)
 on conflict(profile_id) do update set window_started=case when a.window_started<=v_now-interval '15 minutes' then v_now else a.window_started end,
 attempts=case when a.window_started<=v_now-interval '15 minutes' then 1 else a.attempts+1 end
 where a.window_started<=v_now-interval '15 minutes' or a.attempts<8 returning attempts into v_attempts;
 if not found then return null; end if;
 select u.email into v_email from public.perfis p join auth.users u on u.id=p.user_id join private.profile_legacy_credentials c on c.profile_id=p.id
 where p.id=v_profile and u.email_confirmed_at is not null and ((c.password_hash is not null and extensions.crypt(p_pin,c.password_hash)=c.password_hash) or (c.code_hash is not null and extensions.crypt(p_pin,c.code_hash)=c.code_hash));
 if v_email is null then return null; end if;
 return jsonb_build_object('auth_email',v_email);
end $$;
create or replace function public.admin_set_profile_password(p_email text,p_new_password text)
returns text language plpgsql security definer set search_path=pg_catalog,public,private,pg_temp as $$
declare v_id uuid;
begin
 if auth.uid() is null or not public.is_platform_super_admin() then raise exception 'Acesso negado.' using errcode='42501'; end if;
 if length(trim(coalesce(p_new_password,'')))<12 or octet_length(trim(p_new_password))>72 then raise exception 'Use uma credencial de 12 a 72 bytes.' using errcode='22023'; end if;
 select p.id into strict v_id from public.perfis p join auth.users u on u.id=p.user_id where lower(u.email)=lower(trim(p_email));
 update public.perfis set senha_acesso=trim(p_new_password),last_active_at=now() where id=v_id;
 return 'Credencial legada atualizada; a senha do Auth nao foi alterada.';
end $$;
notify pgrst,'reload schema';
