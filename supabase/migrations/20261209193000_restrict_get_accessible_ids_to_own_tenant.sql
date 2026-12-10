-- Remove o bypass global de super-admin em public.get_accessible_ids().
-- O painel de Administração usa exclusivamente suas RPCs administrativas (platform_admin_*),
-- enquanto o uso operacional normal do app (incluindo conta Super Admin) deve enxergar
-- apenas o próprio perfil e sua equipe/supervisor vinculados.

CREATE OR REPLACE FUNCTION public.get_accessible_ids()
 RETURNS TABLE(id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
 with actor as (
   select p.id, p.supervisor_id, p.owner_profile_id
   from public.perfis p
   where p.user_id = auth.uid()
   limit 1
 )
 select a.id from actor a
 union
 select p.id from public.perfis p join actor a on p.id = a.supervisor_id or p.id = a.owner_profile_id
 union
 select p.id from public.perfis p join actor a on p.supervisor_id = a.id or p.owner_profile_id = a.id;
$function$;

REVOKE ALL ON FUNCTION public.get_accessible_ids() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_accessible_ids() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_accessible_ids() TO authenticated;
