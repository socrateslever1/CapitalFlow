CREATE OR REPLACE FUNCTION public.admin_set_profile_password(p_email text, p_new_password text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private', 'extensions', 'pg_temp'
AS $function$
DECLARE
    v_profile_id uuid;
    v_user_id uuid;
BEGIN
    IF auth.uid() IS NULL OR NOT public.is_platform_super_admin() THEN
        RAISE EXCEPTION 'Acesso negado.' USING errcode = '42501';
    END IF;

    IF length(trim(coalesce(p_new_password, ''))) < 12
       OR octet_length(trim(coalesce(p_new_password, ''))) > 72 THEN
        RAISE EXCEPTION 'Use uma senha de 12 a 72 bytes.' USING errcode = '22023';
    END IF;

    SELECT p.id, u.id
      INTO STRICT v_profile_id, v_user_id
      FROM public.perfis p
      JOIN auth.users u ON u.id = p.user_id
     WHERE lower(u.email) = lower(trim(p_email));

    UPDATE auth.users
       SET encrypted_password = extensions.crypt(trim(p_new_password), extensions.gen_salt('bf')),
           updated_at = now()
     WHERE id = v_user_id;

    UPDATE public.perfis
       SET last_active_at = now()
     WHERE id = v_profile_id;

    RETURN 'Senha do Auth atualizada com sucesso.';
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_set_profile_password(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_profile_password(text, text) TO authenticated;
