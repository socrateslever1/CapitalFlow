-- Portal do cliente com múltiplos contratos (pedido 14/12/2026):
-- portal_list_contracts passa a trazer, para CADA contrato, o acordo
-- ativo e suas parcelas (mesmo formato de portal_get_full_loan).
-- Antes só o contrato primário (limit 1) trazia acordo; cliente com
-- acordo em outro contrato fazia a montagem do portal falhar fechada
-- e nenhum contrato aparecia. Aditiva e retrocompatível: campos novos
-- no JSON, mesma assinatura, mesmos grants, mesmo filtro de acesso.
create or replace function public.portal_list_contracts(p_token text, p_shortcode text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare
  v_client_id uuid;
  v_payload jsonb;
begin
  v_client_id := public.portal_resolve_client_id(p_token, p_shortcode);
  if v_client_id is null then
    return '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(payload order by created_at desc), '[]'::jsonb)
    into v_payload
  from (
    select
      c.created_at,
      to_jsonb(c) || jsonb_build_object(
        'acordo_ativo',
        case
          when a.id is null then null
          else to_jsonb(a) || jsonb_build_object(
            'acordo_parcelas',
            coalesce((
              select jsonb_agg(to_jsonb(ap) order by ap.numero)
              from public.acordo_parcelas ap
              where ap.acordo_id = a.id
            ), '[]'::jsonb)
          )
        end,
        'acordo_parcelas',
        case
          when a.id is null then '[]'::jsonb
          else coalesce((
            select jsonb_agg(to_jsonb(ap) order by ap.numero)
            from public.acordo_parcelas ap
            where ap.acordo_id = a.id
          ), '[]'::jsonb)
        end
      ) as payload
    from public.contratos c
    left join lateral (
      select ai.*
      from public.acordos_inadimplencia ai
      where ai.id = c.acordo_ativo_id
        and upper(coalesce(ai.status, '')) in ('ATIVO', 'ACTIVE', 'ABERTO', 'OPEN')
      limit 1
    ) a on true
    where c.client_id = v_client_id
      and public.portal_status_allows_access(c.status, c.is_archived)
  ) contracts;

  return v_payload;
end;
$function$;

revoke execute on function public.portal_list_contracts(text, text) from public;
grant execute on function public.portal_list_contracts(text, text) to anon, authenticated, service_role;
