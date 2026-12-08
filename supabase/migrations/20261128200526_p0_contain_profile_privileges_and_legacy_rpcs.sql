-- Contencao de privilegios e RPCs legadas. Nenhum dado financeiro alterado.
revoke execute on function public.get_asaas_config(uuid), public.get_profile_by_id(uuid), public.get_auth_user_id_by_email(text), public.update_profile_sensitive(uuid,text,text,text), public.adjust_loan_principal(uuid,numeric), public.apply_aporte(uuid,uuid,uuid,uuid,numeric,uuid), public.apply_payment_in_for_charge(uuid,uuid), public.login_user(text,text), public.rpc_set_senha_acesso(uuid,text) from public,anon,authenticated;
grant execute on function public.get_asaas_config(uuid), public.get_profile_by_id(uuid), public.get_auth_user_id_by_email(text), public.update_profile_sensitive(uuid,text,text,text), public.adjust_loan_principal(uuid,numeric), public.apply_aporte(uuid,uuid,uuid,uuid,numeric,uuid), public.apply_payment_in_for_charge(uuid,uuid), public.login_user(text,text), public.rpc_set_senha_acesso(uuid,text) to service_role;

-- Funcao ainda utilizada: preservar assinatura e executar sob a RLS do chamador.
create or replace function public.adjust_source_balance(p_source_id uuid,p_delta numeric)
returns void language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
begin
 if p_source_id is null or p_delta is null or p_delta::text in ('NaN','Infinity','-Infinity') or p_delta<>round(p_delta,2) then raise exception 'Ajuste invalido.' using errcode='22023'; end if;
 if current_user not in ('postgres','service_role') and auth.uid() is null then raise exception 'Acesso negado.' using errcode='42501'; end if;
 update public.fontes set balance=balance+p_delta where id=p_source_id;
 if not found then raise exception 'Fonte indisponivel ou sem permissao.' using errcode='42501'; end if;
end $$;
revoke execute on function public.adjust_source_balance(uuid,numeric) from public,anon;
grant execute on function public.adjust_source_balance(uuid,numeric) to authenticated,service_role;

-- Cliente autenticado nao pode se promover, trocar identidade ou vincular tenant por conta propria.
-- Operacoes administrativas ficam reservadas a administrador previamente autorizado.
create or replace function private.guard_profile_identity_v1()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public,private,pg_temp as $$
declare v_uid uuid:=auth.uid(); v_email text:=lower(coalesce(auth.jwt()->>'email','')); v_admin boolean:=false;
begin
 if current_user not in ('anon','authenticated') then return new; end if;
 if v_uid is null then raise exception 'Sessao obrigatoria.' using errcode='42501'; end if;
 v_admin:=public.is_platform_super_admin();
 if tg_op='INSERT' then
   if not v_admin and (new.user_id is distinct from v_uid or new.id is distinct from v_uid or new.access_level is distinct from 2 or coalesce(new.perfil,'') not in ('OPERADOR','ADMINISTRADOR') or new.supervisor_id is not null or new.dono_id is not null or (new.owner_profile_id is not null and new.owner_profile_id<>new.id) or new.escola_id is not null or v_email='' or lower(coalesce(new.email,v_email))<>v_email or lower(coalesce(new.usuario_email,v_email))<>v_email) then raise exception 'Criacao de perfil sem autorizacao.' using errcode='42501'; end if;
   if not v_admin and (new.senha_acesso is not null or new.access_code is not null or new.recovery_phrase is not null or new.mp_access_token is not null or coalesce(new.interest_balance,0)<>0 or coalesce(new.total_available_capital,0)<>0) then raise exception 'Campos protegidos na criacao do perfil.' using errcode='42501'; end if;
 elsif not v_admin then
   if row(new.id,new.user_id,new.access_level,new.perfil,new.owner_profile_id,new.supervisor_id,new.dono_id,new.escola_id,new.email,new.usuario_email,new.senha_acesso,new.access_code,new.recovery_phrase,new.mp_access_token) is distinct from row(old.id,old.user_id,old.access_level,old.perfil,old.owner_profile_id,old.supervisor_id,old.dono_id,old.escola_id,old.email,old.usuario_email,old.senha_acesso,old.access_code,old.recovery_phrase,old.mp_access_token) then raise exception 'Campos de identidade e acesso protegidos.' using errcode='42501'; end if;
 end if;
 return new;
end $$;
revoke all on function private.guard_profile_identity_v1() from public,anon,authenticated;
drop trigger if exists zzz_guard_profile_identity_v1 on public.perfis;
create trigger zzz_guard_profile_identity_v1 before insert or update on public.perfis for each row execute function private.guard_profile_identity_v1();

-- Provisionamento automatico nunca concede nivel Master.
create or replace function public.ensure_profile_for_auth_user()
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare v_uid uuid:=auth.uid(); v_email text:=lower(coalesce(auth.jwt()->>'email','')); v_profile_id uuid;
begin
 if v_uid is null or v_email='' then raise exception 'Sessao obrigatoria.' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('profile:'||v_uid::text,0));
 select id into v_profile_id from public.perfis where user_id=v_uid limit 1;
 if v_profile_id is not null then return v_profile_id; end if;
 insert into public.perfis(id,user_id,email,usuario_email,access_level,perfil,owner_profile_id)
 values(v_uid,v_uid,v_email,v_email,2,'OPERADOR',v_uid) returning id into v_profile_id;
 return v_profile_id;
end $$;
revoke execute on function public.ensure_profile_for_auth_user() from public,anon;
grant execute on function public.ensure_profile_for_auth_user() to authenticated,service_role;

-- Convites nao sao listaveis por terceiros. Validacao devolve somente booleano.
drop policy if exists team_members_invite_public_read on public.team_members;
drop policy if exists team_members_select_by_invite_token on public.team_members;
revoke select on public.team_members from anon;
create or replace function public.validate_team_invite_v1(p_token uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 select exists(select 1 from public.team_members where invite_token=p_token and invite_status='PENDING' and (expires_at is null or expires_at>now()));
$$;
revoke all on function public.validate_team_invite_v1(uuid) from public;
grant execute on function public.validate_team_invite_v1(uuid) to anon,authenticated,service_role;
notify pgrst,'reload schema';
