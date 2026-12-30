-- Correção do conector de IA (pedido do proprietário em 30/12/2026):
-- 1) Validade padrão de chave nova cai de 365 para 90 dias. Tokens existentes
--    NÃO são alterados (só muda o default de inserções futuras, e a troca de
--    chave grava 90 dias explícitos). create_integration_token insere sem
--    expires_at, então o novo default vale para ela sem recriar a função e
--    sem quebrar o frontend atual (mesma assinatura).
-- 2) rotate_integration_token(p_id): "Trocar chave" transacional — gera a
--    chave nova com o mesmo nome e permissões e invalida a anterior na mesma
--    transação (revoga a antiga, rejeita aprovações pendentes dela, corta os
--    tokens OAuth que nasceram dela e apaga códigos OAuth não usados, igual
--    a revoke_integration_token). Enquanto esta migration não estiver
--    aplicada, o frontend usa criar+revogar com aviso visível se a revogação
--    falhar; depois de aplicada, usa esta RPC.
-- A aceitação da chave no caminho da URL continua no servidor só como legado
-- para conexões antigas; nenhuma URL nova é gerada com chave.

alter table public.integration_tokens
  alter column expires_at set default (now() + interval '90 days');

create or replace function public.rotate_integration_token(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_user uuid := auth.uid();
  v_old public.integration_tokens%rowtype;
  v_secret text;
  v_id uuid;
begin
  if v_user is null or not public.can_access_personal_wallet() then
    raise exception 'Acesso nao autorizado.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':integration-token', 4201));
  select * into v_old from public.integration_tokens
   where id = p_id and owner_user_id = v_user
   for update;
  if not found then raise exception 'Conexao inexistente.'; end if;
  if v_old.revoked_at is not null then
    raise exception 'Conexao ja revogada. Crie uma nova conexao.';
  end if;
  v_secret := 'cfk_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.integration_tokens(owner_user_id, name, token_hash, token_prefix, scopes, expires_at)
  values (v_user, v_old.name, encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), left(v_secret, 8), v_old.scopes, now() + interval '90 days')
  returning id into v_id;
  update public.integration_tokens set revoked_at = coalesce(revoked_at, now())
   where id = p_id and owner_user_id = v_user;
  update public.integration_pending_actions set status = 'REJECTED', decided_at = now(),
    result_message = 'Chave trocada.'
   where token_id = p_id and status = 'PENDING';
  update public.integration_oauth_tokens set revoked_at = coalesce(revoked_at, now())
   where token_id = p_id;
  delete from public.integration_oauth_codes where token_id = p_id and used_at is null;
  return jsonb_build_object('id', v_id, 'secret', v_secret, 'prefix', left(v_secret, 8), 'scopes', to_jsonb(v_old.scopes));
end $$;

revoke all on function public.rotate_integration_token(uuid) from public, anon;
grant execute on function public.rotate_integration_token(uuid) to authenticated;
