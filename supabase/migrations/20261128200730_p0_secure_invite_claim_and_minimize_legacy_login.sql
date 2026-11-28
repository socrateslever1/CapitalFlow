-- Convites vinculam o tenant exclusivamente no servidor, com token e sessao Auth.
create or replace function public.claim_team_invite_v1(p_token uuid,p_name text,p_document text,p_phone text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare v_uid uuid:=auth.uid(); v_email text; m public.team_members%rowtype; v_owner uuid; p public.perfis%rowtype;
begin
 if v_uid is null or p_token is null then raise exception 'Sessao e convite obrigatorios.' using errcode='42501'; end if;
 select lower(email) into v_email from auth.users where id=v_uid and email_confirmed_at is not null;
 if coalesce(v_email,'')='' then raise exception 'Confirme o email antes de ativar o convite.' using errcode='42501'; end if;
 if length(trim(coalesce(p_name,''))) not between 2 and 160 or coalesce(p_document,'') !~ '^[0-9]{11}$' or length(coalesce(p_phone,''))>20 then raise exception 'Dados invalidos.' using errcode='22023'; end if;
 select * into m from public.team_members where invite_token=p_token for update;
 if not found or m.invite_status is distinct from 'PENDING' or (m.expires_at is not null and m.expires_at<=now()) then raise exception 'Convite invalido ou expirado.' using errcode='42501'; end if;
 if position('@' in coalesce(m.username_or_email,''))>0 and lower(trim(m.username_or_email))<>v_email then raise exception 'Convite destinado a outro email.' using errcode='42501'; end if;
 select owner_profile_id into v_owner from public.teams where id=m.team_id;
 if v_owner is null then raise exception 'Equipe indisponivel.' using errcode='42501'; end if;
 select * into p from public.perfis where user_id=v_uid for update;
 if not found or p.access_level<>2 or p.id=v_owner or p.supervisor_id is not null or (p.owner_profile_id is not null and p.owner_profile_id<>p.id) or exists(select 1 from public.team_members tm where tm.linked_profile_id=p.id and tm.invite_status='ACCEPTED') then raise exception 'Perfil nao elegivel para este convite.' using errcode='42501'; end if;
 if exists(select 1 from public.contratos c where c.owner_id=p.id or c.profile_id=p.id) or exists(select 1 from public.fontes f where f.profile_id=p.id) then raise exception 'Perfil possui operacoes financeiras; solicite vinculacao administrativa.' using errcode='42501'; end if;
 update public.perfis set supervisor_id=v_owner,owner_profile_id=v_owner,nome_operador=split_part(trim(p_name),' ',1),nome_completo=trim(p_name),document=p_document,phone=nullif(p_phone,''),perfil='OPERADOR',access_level=2 where id=p.id;
 update public.team_members set profile_id=p.id,linked_profile_id=p.id,full_name=trim(p_name),cpf=p_document,username_or_email=v_email,invite_status='ACCEPTED' where id=m.id;
 return p.id;
end $$;
revoke all on function public.claim_team_invite_v1(uuid,text,text,text) from public,anon;
grant execute on function public.claim_team_invite_v1(uuid,text,text,text) to authenticated;
revoke execute on function public.accept_team_invite(uuid,text,text,text,text,text),public.accept_team_invite(uuid,text,text,text,text,text,text),public.join_team_via_token(text,text,text,text),public.register_team_member(text,text,text,text,text) from public,anon,authenticated;
-- Login legado somente devolve email de uma conta ja vinculada; nunca perfil ou segredo.
create or replace function public.resolve_team_login(p_document text,p_pin text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare v_email text;
begin
 if length(coalesce(p_document,'')) not between 3 and 254 or length(coalesce(p_pin,'')) not between 4 and 128 then return null; end if;
 select u.email into v_email from public.perfis p join auth.users u on u.id=p.user_id where (p.document=p_document or lower(p.usuario_email)=lower(p_document)) and (p.senha_acesso=p_pin or p.access_code=p_pin) and u.email_confirmed_at is not null limit 1;
 if v_email is null then return null; end if;
 return jsonb_build_object('auth_email',v_email);
end $$;
revoke all on function public.resolve_team_login(text,text) from public;
grant execute on function public.resolve_team_login(text,text) to anon,authenticated;
notify pgrst,'reload schema';
