-- Correcao pos-deploy do MCP OAuth (validacao no Gemini, 14/12/2026).
--
-- Bug: POST /oauth/register quebrava em producao. gen_random_bytes e do
-- pgcrypto, que no Supabase vive no schema extensions; as funcoes OAuth
-- rodam com search_path public,pg_temp (integration_oauth_register) ou sem
-- search_path proprio herdando o do chamador (integration_oauth_secret),
-- entao a chamada sem qualificar nao resolvia.
--
-- Forma escolhida: qualificar extensions.gen_random_bytes(...) nas duas
-- funcoes afetadas, em vez de incluir extensions no search_path.
-- Qualificar e o minimo necessario: nao amplia a superficie de resolucao
-- de nomes das funcoes security definer (nenhum outro nome passa a poder
-- ser resolvido/sombreado via extensions) e nao depende da ordem do
-- search_path. De quebra, integration_oauth_secret ganha search_path
-- proprio fixo (public,pg_temp), sem herdar o do chamador.
-- O corpo de integration_oauth_register e identico ao da migration
-- 20261214180000 (ja aplicada, nao editada), exceto a qualificacao.
--
-- Aditiva e idempotente (create or replace + grants reafirmados).
-- NAO aplicar sem revisao independente + ok do dono; o redeploy da Edge
-- Function capitalflow-mcp (discovery sempre https) e passo separado.

-- Segredo OAuth: mesmo formato, pgcrypto qualificado, search_path fixo.
create or replace function private.integration_oauth_secret(p_prefix text)
returns text language sql volatile
set search_path to 'public', 'pg_temp'
as $$
  select p_prefix || encode(extensions.gen_random_bytes(32), 'hex');
$$;
revoke all on function private.integration_oauth_secret(text) from public, anon, authenticated;

-- DCR (RFC 7591): identico ao da 20261214180000, exceto extensions. qualificado.
create or replace function public.integration_oauth_register(p_metadata jsonb)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare
  v_uris text[];
  v_name text;
  v_client_id text;
  v_uri text;
  v_origin text;
begin
  if jsonb_typeof(coalesce(p_metadata, '{}'::jsonb)) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'invalid_client_metadata',
      'error_description', 'Metadados do cliente invalidos.');
  end if;
  select array_agg(value) into v_uris
    from jsonb_array_elements_text(coalesce(p_metadata -> 'redirect_uris', '[]'::jsonb));
  if v_uris is null or cardinality(v_uris) < 1 or cardinality(v_uris) > 10 then
    return jsonb_build_object('ok', false, 'error', 'invalid_redirect_uri',
      'error_description', 'Informe de 1 a 10 redirect_uris.');
  end if;
  foreach v_uri in array v_uris loop
    if char_length(v_uri) > 2048 or v_uri ~ '[#\s]'
       or not (v_uri ~ '^https://[^/]+' or v_uri ~ '^http://(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?(/|$)') then
      return jsonb_build_object('ok', false, 'error', 'invalid_redirect_uri',
        'error_description', 'redirect_uri deve ser https (http so em localhost), sem fragmento.');
    end if;
  end loop;
  -- Anti-abuso do registro aberto SEM teto permanente (teto fixo viraria
  -- DoS do cadastro legítimo para sempre):
  -- 1) limite por origem: 20 registros/hora do mesmo IP (HMAC vindo da Edge
  --    Function, que sobrescreve qualquer valor mandado pelo cliente).
  --    Origem ausente (sem cf-connecting-ip/x-forwarded-for) NÃO é
  --    ilimitada: cai no balde comum 'sem-origem', com o mesmo limite.
  --    Contagem+insert são check-then-act: sem trava, registros paralelos
  --    furavam o limite e o teto de 1000. Travas consultivas de transação
  --    serializam o registro (global primeiro — fecha a race do total e da
  --    limpeza —, depois por origem; ordem fixa, sem deadlock entre
  --    registros). DCR é raro, serializar custa nada; a trava cai no fim
  --    da transação de cada chamada.
  -- 2) expiração: cliente registrado que nunca autorizou (sem código nem
  --    token) some depois de 7 dias; token revogado/expirado há 30+ dias
  --    também sai, liberando o cliente dele para expirar;
  -- 3) sob pressão (>= 1000), saem os não usados mais antigos com mais de
  --    1 hora (quem acabou de registrar e está no meio do fluxo fica).
  -- Só recusa se, mesmo assim, houver 1000 clientes em uso de verdade —
  -- estado temporário, que a expiração resolve, não trava eterna.
  v_origin := coalesce(nullif(left(btrim(coalesce(p_metadata ->> '_origin_hash', '')), 128), ''),
                       'sem-origem');
  perform pg_advisory_xact_lock(hashtextextended('integration_oauth_register:global', 0));
  perform pg_advisory_xact_lock(hashtextextended('integration_oauth_register:origem:' || v_origin, 0));
  if (select count(*) from public.integration_oauth_clients
        where origin_hash = v_origin and created_at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('ok', false, 'error', 'temporarily_unavailable',
      'error_description', 'Muitos registros desta origem na ultima hora. Tente de novo em instantes.');
  end if;
  delete from public.integration_oauth_codes where expires_at <= now() - interval '1 day';
  delete from public.integration_oauth_tokens
   where coalesce(revoked_at, refresh_expires_at) <= now() - interval '30 days';
  delete from public.integration_oauth_clients c
   where c.created_at <= now() - interval '7 days'
     and not exists (select 1 from public.integration_oauth_codes k where k.client_id = c.client_id)
     and not exists (select 1 from public.integration_oauth_tokens t where t.client_id = c.client_id);
  if (select count(*) from public.integration_oauth_clients) >= 1000 then
    delete from public.integration_oauth_clients
     where client_id in (
       select c.client_id from public.integration_oauth_clients c
        where c.created_at <= now() - interval '1 hour'
          and not exists (select 1 from public.integration_oauth_codes k where k.client_id = c.client_id)
          and not exists (select 1 from public.integration_oauth_tokens t where t.client_id = c.client_id)
        order by c.created_at limit 100);
  end if;
  if (select count(*) from public.integration_oauth_clients) >= 1000 then
    return jsonb_build_object('ok', false, 'error', 'temporarily_unavailable',
      'error_description', 'Limite temporario de clientes registrados atingido. Tente de novo em instantes.');
  end if;
  -- Nome declarado pelo cliente: sem caracteres de controle/bidi, espaços
  -- colapsados e teto curto — a página de consentimento ainda avisa que é
  -- nome declarado e não verificado.
  v_name := coalesce(nullif(btrim(left(regexp_replace(regexp_replace(
      coalesce(p_metadata ->> 'client_name', ''),
      E'[[:cntrl:]\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]+', ' ', 'g'),
      '\\s+', ' ', 'g'), 60)), ''), 'Assistente de IA');
  v_client_id := 'cfc_' || encode(extensions.gen_random_bytes(16), 'hex');
  insert into public.integration_oauth_clients(client_id, client_name, redirect_uris, origin_hash)
  values (v_client_id, v_name, v_uris, v_origin);
  return jsonb_build_object('ok', true, 'client', jsonb_build_object(
    'client_id', v_client_id,
    'client_id_issued_at', floor(extract(epoch from now()))::bigint,
    'client_name', v_name,
    'redirect_uris', to_jsonb(v_uris),
    'grant_types', jsonb_build_array('authorization_code', 'refresh_token'),
    'response_types', jsonb_build_array('code'),
    'token_endpoint_auth_method', 'none',
    'scope', 'read write money money_direct report_admin'));
end $$;

revoke all on function public.integration_oauth_register(jsonb)
  from public, anon, authenticated;
grant execute on function public.integration_oauth_register(jsonb)
  to service_role;
