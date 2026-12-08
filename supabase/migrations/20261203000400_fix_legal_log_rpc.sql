-- Correção do registro de trilha jurídica: nenhum log do app chegava a ser gravado.
--  * registrar_log_juridico exigia p_profile_id (o app não envia) e inseria em colunas que não existem em logs_assinatura
--    (document_id, ip_origem na ordem errada, "timestamp"); a escrita direta do app também falhava (sem política de INSERT).
--  * Nova versão com 5 argumentos: o perfil vem da sessão (nunca de um argumento) e o documento precisa ser do usuário.
--  * A versão antiga de 6 argumentos aceitava qualquer perfil informado pelo chamador (forjável): fica só para o service_role.
create or replace function public.registrar_log_juridico(p_documento_id uuid, p_action text, p_actor_role text, p_ip text, p_user_agent text)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v_user uuid := auth.uid(); v_doc record;
begin
  if v_user is null then raise exception 'Sessao invalida.'; end if;
  if p_documento_id is null or nullif(btrim(coalesce(p_action, '')), '') is null then raise exception 'Dados do log invalidos.'; end if;
  select d.id, d.profile_id, d.dono_id, coalesce(d.hash_sha256, d.content_hash) as hash_atual
    into v_doc from public.documentos_juridicos d where d.id = p_documento_id;
  if not found then raise exception 'Documento nao encontrado.'; end if;
  if not exists (select 1 from public.perfis p
                  where (p.user_id = v_user or p.id = v_user) and (p.id = v_doc.profile_id or p.id = v_doc.dono_id)) then
    raise exception 'Documento nao pertence a este usuario.';
  end if;
  insert into public.logs_assinatura(documento_id, profile_id, action, actor_role, ip_origem, user_agent, hash_no_momento)
  values (v_doc.id, v_doc.profile_id, left(btrim(p_action), 300), left(coalesce(nullif(btrim(p_actor_role), ''), 'CREDOR'), 40),
          left(coalesce(nullif(btrim(p_ip), ''), 'N/A'), 64), left(coalesce(nullif(btrim(p_user_agent), ''), 'N/A'), 400),
          coalesce(v_doc.hash_atual, 'sem-hash'));
end $$;

revoke all on function public.registrar_log_juridico(uuid, text, text, text, text) from public, anon;
grant execute on function public.registrar_log_juridico(uuid, text, text, text, text) to authenticated;
revoke all on function public.registrar_log_juridico(uuid, uuid, text, text, text, text) from public, anon, authenticated;
