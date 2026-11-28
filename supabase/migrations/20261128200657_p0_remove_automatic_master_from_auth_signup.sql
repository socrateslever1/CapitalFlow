CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
BEGIN
  INSERT INTO public.perfis (
    id,
    user_id,
    owner_profile_id,
    nome_operador,
    nome_completo,
    usuario_email,
    email,
    access_level,
    created_at
  )
  VALUES (
    new.id,
    new.id,
    new.id,
    COALESCE(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', 'Usuário'),
    COALESCE(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', 'Usuário CapitalFlow'),
    new.email,
    new.email,
    2, -- Menor privilegio por padrao; concessao administrativa exige autorizacao.
    now()
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user_create_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_email text;
begin
  -- tentar obter email de formas compatíveis com diferentes versões
  begin
    v_email := null;
    -- algumas versões: NEW.email existe
    begin
      v_email := new.email;
    exception when undefined_column then
      v_email := null;
    end;

    -- fallback: tenta payload json (algumas versões armazenam em raw_user_meta_data)
    if v_email is null or v_email = '' then
      begin
        v_email := coalesce(new.email, '');
      exception when undefined_column then
        v_email := '';
      end;
    end if;

  exception when others then
    v_email := '';
  end;

  -- tenta criar/atualizar perfil, mas NUNCA pode quebrar o auth.users insert
  begin
    insert into public.perfis (
      id,
      usuario_email,
      nome_operador,
      created_at,
      updated_at
    )
    values (
      new.id,
      coalesce(v_email, ''),
      case
        when coalesce(v_email,'') <> '' then coalesce(split_part(v_email, '@', 1), 'Usuário')
        else 'Usuário'
      end,
      now(),
      now()
    )
    on conflict (id) do update
      set usuario_email = excluded.usuario_email,
          updated_at = now();
  exception
    when others then
      -- não bloquear criação do usuário auth
      null;
  end;

  return new;
end;
$function$;

revoke execute on function public.handle_new_user(),public.handle_new_auth_user_create_profile() from public,anon,authenticated;
notify pgrst,'reload schema';