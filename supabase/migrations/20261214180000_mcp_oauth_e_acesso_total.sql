-- MCP acesso total + OAuth (Gemini): pedido do dono em 14/12/2026.
--
-- 1) OAuth 2.1 + DCR para clientes MCP que não aceitam o link pessoal cfk_
--    (Gemini "apps personalizados" exige OAuth com registro dinâmico e PKCE;
--    Claude/ChatGPT seguem com o link atual, sem mudança). O consentimento é
--    o próprio link pessoal colado na página de autorização: o access token
--    OAuth (cfo_) nasce com escopos CONTIDOS nos do link, auditado no mesmo
--    integration_tokens e revogado junto com ele. Token existente não ganha
--    poder novo.
-- 2) CRUD completo da Carteira pessoal via MCP (editar/excluir lançamento,
--    conta/cartão criar/editar/arquivar, ajuste de saldo auditável,
--    recorrências, agendamentos, extrato filtrado, categorias, fatura
--    detalhada, próximos vencimentos, simulação de modalidades e documento
--    extrato/resumo/contas a pagar em texto+CSV). Negócio (clientes/
--    contratos) sem ampliação de escrita.
-- 3) chave_idempotencia opcional nas escritas: retry com a mesma chave não
--    duplica (nas criações sem RPC idempotente própria — conta, cartão,
--    cliente, conta a pagar e recorrência — o resultado original fica em
--    integration_idempotency, escopado ao token, e o replay o devolve).
--    Destrutivo exige confirmar=true no servidor, inclusive cancelar cartão
--    via editar_cartao{situacao:'CANCELED'}. Efetivar agendamento e ajustar
--    saldo movem dinheiro: escopo money/money_direct, não write.
-- 4) Totais do extrato/documento sem dupla contagem: o gasto conta na
--    compra (conta ou cartão); pagamento de fatura é liquidação (sinal 0,
--    somado à parte em total_pagamentos_fatura), não novo gasto. Pagamento
--    de conta a pagar segue contando como saída (a dívida criada não é
--    lançamento). DCR sem teto permanente: cliente registrado sem uso
--    expira, sob pressão os não usados mais antigos saem e há limite por
--    origem/hora — cadastro legítimo não trava para sempre.
--
-- Aditiva e idempotente. NÃO aplicar sem revisão independente + ok do dono;
-- deploy da Edge Function capitalflow-mcp é passo separado, também com ok.

-- =====================================================================
-- 1) Tabelas OAuth (clientes DCR, códigos de autorização, tokens)
-- =====================================================================
create table if not exists public.integration_oauth_clients (
  client_id text primary key,
  client_name text not null default 'Assistente de IA'
    check (char_length(btrim(client_name)) between 1 and 120),
  redirect_uris text[] not null check (cardinality(redirect_uris) between 1 and 10),
  -- HMAC da origem do registro (IP, calculado na Edge Function com segredo
  -- do servidor; 'sem-origem' quando nao ha IP): só para o limite anti-spam
  -- do DCR, nunca o IP em claro nem hash reversivel dele.
  origin_hash text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.integration_oauth_clients
  add column if not exists origin_hash text;
create index if not exists integration_oauth_clients_origin_idx
  on public.integration_oauth_clients(origin_hash, created_at)
  where origin_hash is not null;

-- Replay das criações com chave_idempotencia: resultado original guardado
-- por (token, ferramenta, chave). Sem isso, retry de criar_conta/cartao/
-- cliente/conta_a_pagar/recorrencia duplicava o cadastro.
create table if not exists public.integration_idempotency (
  token_id uuid not null references public.integration_tokens(id) on delete cascade,
  tool text not null,
  chave_hash text not null,
  args_hash text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (token_id, tool, chave_hash)
);
create index if not exists integration_idempotency_created_idx
  on public.integration_idempotency(created_at);
alter table public.integration_idempotency enable row level security;
revoke all on public.integration_idempotency from public, anon, authenticated;

create table if not exists public.integration_oauth_codes (
  code_hash text primary key,
  client_id text not null references public.integration_oauth_clients(client_id) on delete cascade,
  token_id uuid not null references public.integration_tokens(id) on delete cascade,
  redirect_uri text not null,
  scopes text[] not null check (
    scopes <@ array['read', 'write', 'money', 'money_direct', 'report_admin']::text[]
    and cardinality(scopes) >= 1),
  code_challenge text not null,
  resource text,
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists integration_oauth_codes_expiry_idx
  on public.integration_oauth_codes(expires_at);

create table if not exists public.integration_oauth_tokens (
  id uuid primary key default gen_random_uuid(),
  client_id text not null references public.integration_oauth_clients(client_id) on delete cascade,
  token_id uuid not null references public.integration_tokens(id) on delete cascade,
  access_token_hash text not null unique,
  refresh_token_hash text unique,
  scopes text[] not null check (
    scopes <@ array['read', 'write', 'money', 'money_direct', 'report_admin']::text[]
    and cardinality(scopes) >= 1),
  resource text,
  access_expires_at timestamptz not null default (now() + interval '1 hour'),
  refresh_expires_at timestamptz not null default (now() + interval '90 days'),
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists integration_oauth_tokens_parent_idx
  on public.integration_oauth_tokens(token_id) where revoked_at is null;

alter table public.integration_oauth_clients enable row level security;
alter table public.integration_oauth_codes enable row level security;
alter table public.integration_oauth_tokens enable row level security;
-- Nenhum acesso direto do navegador: só as RPCs service_role abaixo.
revoke all on public.integration_oauth_clients, public.integration_oauth_codes,
  public.integration_oauth_tokens from public, anon, authenticated;

-- Segredo OAuth no mesmo formato do link pessoal (prefixo + 64 hex), só hash guardado.
create or replace function private.integration_oauth_secret(p_prefix text)
returns text language sql volatile as $$
  select p_prefix || encode(gen_random_bytes(32), 'hex');
$$;
revoke all on function private.integration_oauth_secret(text) from public, anon, authenticated;

-- DCR (RFC 7591): cliente público, sem segredo; PKCE S256 é obrigatório no fluxo.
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
  v_client_id := 'cfc_' || encode(gen_random_bytes(16), 'hex');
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

create or replace function public.integration_oauth_client_info(p_client_id text)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare v_client public.integration_oauth_clients%rowtype;
begin
  select * into v_client from public.integration_oauth_clients where client_id = p_client_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid_client',
      'error_description', 'Cliente desconhecido.');
  end if;
  return jsonb_build_object('ok', true, 'client_name', v_client.client_name,
    'redirect_uris', to_jsonb(v_client.redirect_uris));
end $$;

-- Consentimento: o link pessoal prova o dono e limita os escopos concedidos.
create or replace function public.integration_oauth_authorize(
  p_client_id text, p_link_token text, p_redirect_uri text,
  p_scopes text[], p_code_challenge text, p_resource text default null)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare
  v_client public.integration_oauth_clients%rowtype;
  v_tok public.integration_tokens%rowtype;
  v_scopes text[];
  v_code text;
  v_link text;
begin
  select * into v_client from public.integration_oauth_clients where client_id = p_client_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid_client',
      'error_description', 'Cliente desconhecido. Registre o conector de novo no assistente.');
  end if;
  if not (p_redirect_uri = any (v_client.redirect_uris)) then
    return jsonb_build_object('ok', false, 'error', 'invalid_request',
      'error_description', 'O endereco de retorno nao e o registrado para este cliente.');
  end if;
  if p_code_challenge is null or p_code_challenge !~ '^[A-Za-z0-9\-_]{43,128}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_request',
      'error_description', 'PKCE S256 e obrigatorio.');
  end if;
  if p_resource is not null and p_resource <> ''
     and position('capitalflow-mcp' in p_resource) = 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_target',
      'error_description', 'Recurso solicitado nao e este conector.');
  end if;
  -- Aceita colar a URL inteira do prompt (o cfk_ vem no caminho): extrai o
  -- link de dentro do texto colado em vez de exigir o segredo sozinho.
  v_link := (regexp_match(coalesce(p_link_token, ''), 'cfk_[0-9a-f]{64}'))[1];
  if v_link is null then
    return jsonb_build_object('ok', false, 'error', 'access_denied',
      'error_description', 'Cole o link pessoal completo (comeca com cfk_) ou a URL inteira do prompt, criado no app em Perfil > Conexoes com IA.');
  end if;
  select * into v_tok from public.integration_tokens
   where token_hash = encode(sha256(convert_to(v_link, 'UTF8')), 'hex');
  if not found or v_tok.revoked_at is not null or v_tok.expires_at <= now() then
    return jsonb_build_object('ok', false, 'error', 'access_denied',
      'error_description', 'Link pessoal invalido, revogado ou expirado. Crie um novo no app e tente de novo.');
  end if;
  v_scopes := coalesce(p_scopes, array[]::text[]);
  if cardinality(v_scopes) < 1
     or not (v_scopes <@ array['read', 'write', 'money', 'money_direct', 'report_admin']::text[]) then
    return jsonb_build_object('ok', false, 'error', 'invalid_scope',
      'error_description', 'Marque ao menos uma permissao valida.');
  end if;
  if not (v_scopes <@ v_tok.scopes) then
    return jsonb_build_object('ok', false, 'error', 'invalid_scope',
      'error_description', 'Este link pessoal nao tem todas as permissoes marcadas. Desmarque as que ele nao tem ou crie um link com elas no app.');
  end if;
  if (select count(*) from public.integration_oauth_codes
       where token_id = v_tok.id and created_at > now() - interval '1 hour') >= 30 then
    return jsonb_build_object('ok', false, 'error', 'temporarily_unavailable',
      'error_description', 'Muitas autorizacoes na ultima hora. Tente de novo em instantes.');
  end if;
  v_code := private.integration_oauth_secret('cfcode_');
  insert into public.integration_oauth_codes(
    code_hash, client_id, token_id, redirect_uri, scopes, code_challenge, resource)
  values (encode(sha256(convert_to(v_code, 'UTF8')), 'hex'),
          p_client_id, v_tok.id, p_redirect_uri, v_scopes, p_code_challenge,
          nullif(p_resource, ''));
  update public.integration_oauth_clients set last_used_at = now() where client_id = p_client_id;
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

-- Token: authorization_code (+PKCE) e refresh_token (sem rotacionar o refresh,
-- como o guia OAuth do Google pede; a resposta de refresh omite refresh_token
-- e o cliente mantem o atual).
create or replace function public.integration_oauth_token(p_params jsonb)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare
  v_grant text := coalesce(p_params ->> 'grant_type', '');
  v_client_id text := coalesce(p_params ->> 'client_id', '');
  v_code public.integration_oauth_codes%rowtype;
  v_tok public.integration_oauth_tokens%rowtype;
  v_parent public.integration_tokens%rowtype;
  v_verifier text;
  v_challenge text;
  v_access text;
  v_refresh text;
  v_scopes text[];
begin
  if v_grant = 'authorization_code' then
    select * into v_code from public.integration_oauth_codes
     where code_hash = encode(sha256(convert_to(coalesce(p_params ->> 'code', ''), 'UTF8')), 'hex')
     for update;
    if not found or v_code.used_at is not null or v_code.expires_at <= now()
       or v_code.client_id <> v_client_id
       or v_code.redirect_uri <> coalesce(p_params ->> 'redirect_uri', '') then
      return jsonb_build_object('ok', false, 'error', 'invalid_grant',
        'error_description', 'Codigo de autorizacao invalido, expirado ou ja usado.');
    end if;
    v_verifier := coalesce(p_params ->> 'code_verifier', '');
    -- RFC 7636 §4.1: 43–128 caracteres do conjunto não reservado. Verifier
    -- curto/fora do conjunto é recusado antes da comparação do desafio.
    if v_verifier !~ '^[A-Za-z0-9\-._~]{43,128}$' then
      return jsonb_build_object('ok', false, 'error', 'invalid_grant',
        'error_description', 'code_verifier invalido (PKCE exige 43 a 128 caracteres).');
    end if;
    v_challenge := rtrim(translate(encode(sha256(convert_to(v_verifier, 'UTF8')), 'base64'), '+/', '-_'), '=');
    if v_challenge <> v_code.code_challenge then
      return jsonb_build_object('ok', false, 'error', 'invalid_grant',
        'error_description', 'code_verifier nao confere com o PKCE da autorizacao.');
    end if;
    select * into v_parent from public.integration_tokens where id = v_code.token_id;
    if not found or v_parent.revoked_at is not null or v_parent.expires_at <= now()
       or not (v_code.scopes <@ v_parent.scopes) then
      return jsonb_build_object('ok', false, 'error', 'invalid_grant',
        'error_description', 'O link pessoal que autorizou foi revogado ou expirou.');
    end if;
    update public.integration_oauth_codes set used_at = now() where code_hash = v_code.code_hash;
    v_access := private.integration_oauth_secret('cfo_');
    v_refresh := private.integration_oauth_secret('cfr_');
    insert into public.integration_oauth_tokens(
      client_id, token_id, access_token_hash, refresh_token_hash, scopes, resource)
    values (v_client_id, v_code.token_id,
      encode(sha256(convert_to(v_access, 'UTF8')), 'hex'),
      encode(sha256(convert_to(v_refresh, 'UTF8')), 'hex'),
      v_code.scopes, v_code.resource);
    return jsonb_build_object('ok', true, 'access_token', v_access, 'token_type', 'Bearer',
      'expires_in', 3600, 'refresh_token', v_refresh,
      'scope', array_to_string(v_code.scopes, ' '));
  elsif v_grant = 'refresh_token' then
    select * into v_tok from public.integration_oauth_tokens
     where refresh_token_hash = encode(sha256(convert_to(coalesce(p_params ->> 'refresh_token', ''), 'UTF8')), 'hex')
     for update;
    if not found or v_tok.revoked_at is not null or v_tok.refresh_expires_at <= now()
       or (v_client_id <> '' and v_tok.client_id <> v_client_id) then
      return jsonb_build_object('ok', false, 'error', 'invalid_grant',
        'error_description', 'Refresh token invalido, revogado ou expirado. Conecte de novo.');
    end if;
    select * into v_parent from public.integration_tokens where id = v_tok.token_id;
    if not found or v_parent.revoked_at is not null or v_parent.expires_at <= now() then
      return jsonb_build_object('ok', false, 'error', 'invalid_grant',
        'error_description', 'O link pessoal que autorizou foi revogado ou expirou.');
    end if;
    -- Escopo pedido no refresh so pode estreitar; padrao mantem o concedido,
    -- sempre contido no link pai atual.
    v_scopes := v_tok.scopes;
    if nullif(btrim(coalesce(p_params ->> 'scope', '')), '') is not null then
      select array_agg(s) into v_scopes
        from unnest(string_to_array(btrim(p_params ->> 'scope'), ' ')) s
       where s = any (v_tok.scopes);
      if v_scopes is null or cardinality(v_scopes) < 1 then
        return jsonb_build_object('ok', false, 'error', 'invalid_scope',
          'error_description', 'Escopo pedido fora do concedido.');
      end if;
    end if;
    select array_agg(s) into v_scopes from unnest(v_scopes) s where s = any (v_parent.scopes);
    if v_scopes is null or cardinality(v_scopes) < 1 then
      return jsonb_build_object('ok', false, 'error', 'invalid_grant',
        'error_description', 'As permissoes do link pessoal nao cobrem mais esta conexao.');
    end if;
    v_access := private.integration_oauth_secret('cfo_');
    update public.integration_oauth_tokens
       set access_token_hash = encode(sha256(convert_to(v_access, 'UTF8')), 'hex'),
           access_expires_at = now() + interval '1 hour',
           scopes = v_scopes, last_used_at = now()
     where id = v_tok.id;
    return jsonb_build_object('ok', true, 'access_token', v_access, 'token_type', 'Bearer',
      'expires_in', 3600, 'scope', array_to_string(v_scopes, ' '));
  end if;
  return jsonb_build_object('ok', false, 'error', 'unsupported_grant_type',
    'error_description', 'Use authorization_code ou refresh_token.');
end $$;

create or replace function public.integration_oauth_revoke(p_token text)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
begin
  update public.integration_oauth_tokens set revoked_at = coalesce(revoked_at, now())
   where access_token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
      or refresh_token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  return jsonb_build_object('ok', true);
end $$;

-- Revogar o link pessoal corta tambem os tokens OAuth que nasceram dele.
create or replace function public.revoke_integration_token(p_id uuid)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  if auth.uid() is null then raise exception 'Acesso nao autorizado.'; end if;
  update public.integration_tokens set revoked_at = coalesce(revoked_at, now())
   where id = p_id and owner_user_id = auth.uid();
  if not found then raise exception 'Link inexistente.'; end if;
  update public.integration_pending_actions set status = 'REJECTED', decided_at = now(),
    result_message = 'Link revogado.'
   where token_id = p_id and status = 'PENDING';
  update public.integration_oauth_tokens set revoked_at = coalesce(revoked_at, now())
   where token_id = p_id;
  delete from public.integration_oauth_codes where token_id = p_id and used_at is null;
end $$;

revoke all on function public.integration_oauth_register(jsonb),
  public.integration_oauth_client_info(text),
  public.integration_oauth_authorize(text, text, text, text[], text, text),
  public.integration_oauth_token(jsonb),
  public.integration_oauth_revoke(text)
  from public, anon, authenticated;
grant execute on function public.integration_oauth_register(jsonb),
  public.integration_oauth_client_info(text),
  public.integration_oauth_authorize(text, text, text, text[], text, text),
  public.integration_oauth_token(jsonb),
  public.integration_oauth_revoke(text)
  to service_role;
revoke all on function public.revoke_integration_token(uuid) from public, anon;
grant execute on function public.revoke_integration_token(uuid) to authenticated;

-- =====================================================================
-- 2) Ajudantes de leitura da Carteira (extrato/documento/simulação)
-- =====================================================================
-- Lancamentos unificados (despesa conta/cartao, receita, transferencia,
-- pagamento) com filtros; totais sobre TODO o filtro, nao so a pagina.
-- REGRA DE TOTAL (sem dupla contagem): o gasto conta na compra — despesa de
-- conta e compra no cartao entram em total_saidas. Pagamento de fatura e
-- liquidacao da compra ja contada: sinal 0, fora de total_saidas, somado a
-- parte em total_pagamentos_fatura. Pagamento de conta a pagar continua
-- saida (criar a divida nao e lancamento). Identificacao do pagamento de
-- fatura: PAYMENT ligado a personal_wallet_invoice_payments pelo
-- request_id (contrato da RPC canonica) ou categoria 'Cartao de credito'
-- (linhas antigas); pagamento de divida usa categoria 'Contas a pagar'.
create or replace function private.integration_lancamentos(
  p_owner uuid, p_inicio date, p_fim date, p_conta uuid, p_cartao uuid,
  p_categoria text, p_tipo text, p_busca text, p_limite int)
returns jsonb
language sql stable security definer set search_path to 'public', 'pg_temp'
as $$
  with base as (
    select e.id, 'despesa'::text as tipo, e.description as descricao, e.category as categoria,
           e.expense_date as data, e.amount as valor, -1 as sinal,
           e.account_id as conta_id, e.card_id as cartao_id,
           case when e.card_id is not null then 'cartao' else 'conta' end as origem,
           false as eh_pagamento_fatura
      from public.personal_wallet_expenses e
     where e.owner_user_id = p_owner and e.status <> 'CANCELED'
       and not coalesce(e.is_opening_summary, false)
       and e.expense_date between p_inicio and p_fim
    union all
    select o.id,
           -- Tipo/sinal pela DIRECAO (from/to), nao so pelo operation_type:
           -- tipos legados (LOAN_REPAYMENT, CAPITAL_SYNC positivo) so tem
           -- to_account e sao entrada; LOAN_DISBURSEMENT/EXTERNAL_TRANSFER
           -- so tem from_account e sao saida; os dois lados = transferencia.
           case when o.operation_type = 'PAYMENT' then 'pagamento'
                when o.from_account_id is not null and o.to_account_id is not null then 'transferencia'
                when o.to_account_id is not null then 'receita' else 'despesa' end,
           o.description, o.category, o.operation_date, o.amount,
           case when o.operation_type = 'PAYMENT' and (
                       o.category = 'Cartao de credito'
                       or exists (select 1 from public.personal_wallet_invoice_payments ip
                                   where ip.owner_user_id = o.owner_user_id
                                     and ip.request_id = o.request_id)) then 0
                when o.from_account_id is not null and o.to_account_id is not null then 0
                when o.to_account_id is not null then 1
                else -1 end,
           coalesce(o.from_account_id, o.to_account_id), null::uuid, 'conta',
           o.operation_type = 'PAYMENT' and (
             o.category = 'Cartao de credito'
             or exists (select 1 from public.personal_wallet_invoice_payments ip
                         where ip.owner_user_id = o.owner_user_id
                           and ip.request_id = o.request_id))
      from public.personal_wallet_account_operations o
     where o.owner_user_id = p_owner and o.voided_at is null
       and o.operation_date between p_inicio and p_fim
  ), filtrado as (
    select * from base
     where (p_conta is null or conta_id = p_conta)
       and (p_cartao is null or cartao_id = p_cartao)
       and (p_categoria is null or lower(categoria) = lower(p_categoria))
       and (p_tipo is null or p_tipo = 'todos' or tipo = p_tipo)
       and (p_busca is null or descricao ilike '%' || p_busca || '%')
  ), pagina as (
    select * from filtrado order by data desc, id
     limit least(greatest(coalesce(p_limite, 50), 1), 500)
  )
  select jsonb_build_object(
    'quantidade', (select count(*) from filtrado),
    'exibidos', (select count(*) from pagina),
    'truncado', (select count(*) from filtrado) > (select count(*) from pagina),
    'total_entradas', coalesce((select sum(valor) from filtrado where sinal = 1), 0),
    'total_saidas', coalesce((select sum(valor) from filtrado where sinal = -1), 0),
    'total_pagamentos_fatura', coalesce(
      (select sum(valor) from filtrado where eh_pagamento_fatura), 0),
    'por_categoria', coalesce((select jsonb_agg(row_to_json(c)) from (
        select categoria,
               coalesce(sum(valor) filter (where sinal = 1), 0) as entradas,
               coalesce(sum(valor) filter (where sinal = -1), 0) as saidas
          from filtrado group by categoria
         having coalesce(sum(valor) filter (where sinal = 1), 0)
              + coalesce(sum(valor) filter (where sinal = -1), 0) > 0
         order by saidas desc, categoria limit 100) c), '[]'::jsonb),
    'lancamentos', coalesce((select jsonb_agg(row_to_json(t)) from (
        select id, tipo, descricao, categoria, data, valor, sinal, conta_id,
               cartao_id, origem, eh_pagamento_fatura
          from pagina order by data desc, id) t), '[]'::jsonb));
$$;
revoke all on function private.integration_lancamentos(uuid, date, date, uuid, uuid, text, text, text, int)
  from public, anon, authenticated;

-- Celula de texto do CSV: separador/quebra neutralizados e formula
-- injection escapada (celula comecando com = + - @, mesmo apos espacos/tab,
-- ganha apostrofo na frente e a planilha a trata como texto).
create or replace function private.integration_csv_cell(p_value text)
returns text
language sql immutable
as $$
  select case when left(ltrim(v, E' \t'), 1) in ('=', '+', '-', '@')
              then '''' || v else v end
    from (select replace(replace(replace(coalesce(p_value, ''),
            ';', ','), chr(10), ' '), chr(13), ' ') as v) s;
$$;
revoke all on function private.integration_csv_cell(text) from public, anon, authenticated;

-- Periodo padrao: ultimos 30 dias ate hoje (Manaus); valida ordem e teto.
create or replace function private.integration_periodo(p_args jsonb)
returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $$
declare v_inicio date; v_fim date;
begin
  begin
    v_fim := coalesce(nullif(btrim(coalesce(p_args ->> 'data_fim', '')), '')::date,
                      private.integration_manaus_today());
    v_inicio := coalesce(nullif(btrim(coalesce(p_args ->> 'data_inicio', '')), '')::date,
                         v_fim - 29);
  exception when others then
    raise exception 'Periodo invalido (use AAAA-MM-DD).';
  end;
  if v_inicio > v_fim then raise exception 'data_inicio maior que data_fim.'; end if;
  if v_fim - v_inicio > 731 then raise exception 'Periodo maximo de 2 anos.'; end if;
  return jsonb_build_object('inicio', v_inicio, 'fim', v_fim);
end $$;
revoke all on function private.integration_periodo(jsonb) from public, anon, authenticated;

-- Em que fatura cai uma compra: fechamento/vencimento do cartao.
create or replace function private.integration_card_due(
  p_data date, p_fecha_dia int, p_vence_dia int)
returns jsonb
language plpgsql immutable
as $$
declare
  v_fecha int := least(greatest(coalesce(p_fecha_dia, 1), 1), 28);
  v_vence int := least(greatest(coalesce(p_vence_dia, 10), 1), 28);
  v_mes_fechamento date;
  v_fechamento date;
  v_vencimento date;
begin
  v_mes_fechamento := date_trunc('month', p_data)::date;
  if extract(day from p_data)::int > v_fecha then
    v_mes_fechamento := (v_mes_fechamento + interval '1 month')::date;
  end if;
  v_fechamento := v_mes_fechamento + (v_fecha - 1);
  v_vencimento := v_mes_fechamento + (v_vence - 1);
  if v_vencimento <= v_fechamento then
    v_vencimento := (date_trunc('month', v_vencimento) + interval '1 month')::date + (v_vence - 1);
  end if;
  return jsonb_build_object('fechamento', v_fechamento, 'vencimento', v_vencimento,
    'mes_fatura', to_char(v_vencimento, 'YYYY-MM'),
    'dias_ate_vencer', v_vencimento - p_data);
end $$;
revoke all on function private.integration_card_due(date, int, int) from public, anon, authenticated;

-- Confirmacao explicita das acoes destrutivas (servidor e a autoridade).
create or replace function private.integration_require_confirm(p_args jsonb, p_acao text)
returns void
language plpgsql immutable
as $$
begin
  if coalesce((p_args ->> 'confirmar')::boolean, false) is not true then
    raise exception 'Acao destrutiva (%): mostre o que sera afetado, espere o usuario confirmar e reenvie com confirmar=true.', p_acao;
  end if;
end $$;
revoke all on function private.integration_require_confirm(jsonb, text) from public, anon, authenticated;


-- 3) Execucao expandida: CRUD completo da Carteira (branches novos ao final;
--    comportamento das ferramentas existentes preservado)
create or replace function private.integration_execute(p_owner uuid, p_tool text, p_args jsonb, p_request uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_id uuid;
  v_amount numeric;
  v_date date;
  v_due date;
  v_card uuid;
  v_acc uuid;
  v_inst int;
  v_desc text;
  v_cat text;
  v_month date;
  v_creditor text;
  v_creditor_type text;
  v_client_id uuid;
  v_client public.clientes%rowtype;
  v_loan_id uuid;
  v_installment_id uuid;
  v_rate numeric;
  v_total numeric;
  v_per_inst numeric;
  v_inst_json jsonb;
  v_contract_json jsonb;
  v_origin_kind text;
  v_origin_id uuid;
  v_preview jsonb;
  v_op_type text;
  v_method text;
  v_dest_acc uuid;
  v_item jsonb;
  v_imported int := 0;
  v_doc_hash text;
  v_row_key text;
  v_updated_at timestamptz;
  v_limit int;
begin
  perform set_config('request.jwt.claim.sub', p_owner::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_owner::text, 'role', 'authenticated')::text, true);
  if not public.can_access_personal_wallet() then
    raise exception 'A conta pessoal nao esta disponivel para esta operacao.';
  end if;

  if p_tool = 'registrar_despesa' then
    v_desc := btrim(coalesce(p_args ->> 'descricao', ''));
    if v_desc = '' or char_length(v_desc) > 240 then raise exception 'Informe a descricao (ate 240 caracteres).'; end if;
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_date := private.integration_date_arg(p_args, 'data');
    v_card := private.integration_uuid_arg(p_args, 'cartao_id', false);
    v_acc := private.integration_uuid_arg(p_args, 'conta_id', false);
    if (v_card is null) = (v_acc is null) then raise exception 'Informe somente conta_id ou cartao_id.'; end if;
    v_inst := coalesce(nullif(p_args ->> 'parcelas', '')::int, 1);
    if v_inst not between 1 and 120 then raise exception 'Parcelas deve ficar entre 1 e 120.'; end if;
    v_cat := coalesce(nullif(btrim(p_args ->> 'categoria'), ''), 'Outros');
    if v_acc is not null then
      if v_inst <> 1 then raise exception 'Parcelas so valem para cartao. Para conta, registre o valor de uma vez.'; end if;
      v_id := public.personal_wallet_record_account_operation('EXPENSE', v_acc, null, v_amount, v_desc, v_cat, v_date, p_request);
    else
      v_id := public.personal_wallet_create_expense(v_desc, v_amount, v_cat, v_date, null, null, v_card, 'PENDING', v_inst, null,
        'Lancado pelo assistente IA', p_request);
    end if;
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Despesa registrada.');

  elsif p_tool = 'registrar_receita' then
    v_desc := btrim(coalesce(p_args ->> 'descricao', ''));
    if v_desc = '' or char_length(v_desc) > 240 then raise exception 'Informe a descricao (ate 240 caracteres).'; end if;
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_date := private.integration_date_arg(p_args, 'data');
    v_acc := private.integration_uuid_arg(p_args, 'conta_id');
    v_id := public.personal_wallet_record_account_operation('INCOME', null, v_acc, v_amount, v_desc,
      coalesce(nullif(btrim(p_args ->> 'categoria'), ''), 'Receita'), v_date, p_request);
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Receita registrada.');

  elsif p_tool = 'criar_conta_a_pagar' then
    v_creditor := btrim(coalesce(p_args ->> 'credor', ''));
    v_desc := btrim(coalesce(p_args ->> 'descricao', ''));
    if v_creditor = '' or char_length(v_creditor) > 160 then raise exception 'Informe o credor (ate 160 caracteres).'; end if;
    if v_desc = '' or char_length(v_desc) > 240 then raise exception 'Informe a descricao (ate 240 caracteres).'; end if;
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_cat := coalesce(nullif(btrim(p_args ->> 'categoria'), ''), 'Despesas');
    v_creditor_type := case when upper(coalesce(p_args ->> 'tipo_credor', 'COMPANY')) = 'PERSON' then 'PERSON' else 'COMPANY' end;
    v_acc := private.integration_uuid_arg(p_args, 'conta_id', false);
    v_card := private.integration_uuid_arg(p_args, 'cartao_id', false);
    if nullif(btrim(coalesce(p_args ->> 'vencimento', '')), '') is not null then
      begin v_due := (p_args ->> 'vencimento')::date; exception when others then raise exception 'Vencimento invalido (use AAAA-MM-DD).'; end;
    end if;
    insert into public.personal_wallet_payables (
      owner_user_id, creditor_name, creditor_type, description, category,
      origin_type, origin_account_id, origin_card_id,
      amount, total_amount, outstanding_balance, due_date, status
    ) values (
      p_owner, v_creditor, v_creditor_type, v_desc, v_cat,
      case when v_acc is not null then 'ACCOUNT' when v_card is not null then 'CARD' else 'CASH' end,
      v_acc, v_card,
      v_amount, v_amount, v_amount, v_due, 'PENDING'
    ) returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Conta a pagar criada.');

  elsif p_tool = 'editar_conta_a_pagar' then
    v_id := private.integration_uuid_arg(p_args, 'conta_a_pagar_id');
    select updated_at, creditor_name, description, category, total_amount, due_date
      into v_updated_at, v_creditor, v_desc, v_cat, v_amount, v_due
      from public.personal_wallet_payables
     where id = v_id and owner_user_id = p_owner;
    if not found then raise exception 'Conta a pagar nao encontrada.'; end if;
    if p_args ? 'valor' then v_amount := private.integration_amount_arg(p_args, 'valor'); end if;
    if nullif(btrim(coalesce(p_args ->> 'vencimento', '')), '') is not null then
      begin v_due := (p_args ->> 'vencimento')::date; exception when others then raise exception 'Vencimento invalido (use AAAA-MM-DD).'; end;
    end if;
    perform public.personal_wallet_revise_payable(
      v_id,
      'EDIT',
      v_updated_at,
      p_request,
      jsonb_build_object(
        'creditor_name', coalesce(nullif(btrim(p_args ->> 'credor'), ''), v_creditor),
        'description', coalesce(nullif(btrim(p_args ->> 'descricao'), ''), v_desc),
        'category', coalesce(nullif(btrim(p_args ->> 'categoria'), ''), v_cat),
        'total_amount', v_amount,
        'due_date', v_due
      )
    );
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Conta a pagar atualizada.');

  elsif p_tool = 'agendar_pagamento' then
    v_acc := private.integration_uuid_arg(p_args, 'conta_id');
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_desc := btrim(coalesce(p_args ->> 'descricao', ''));
    if v_desc = '' or char_length(v_desc) > 240 then raise exception 'Informe a descricao (ate 240 caracteres).'; end if;
    begin v_due := (p_args ->> 'data_prevista')::date; exception when others then raise exception 'Data prevista invalida (use AAAA-MM-DD).'; end;
    if v_due <= private.integration_manaus_today() then
      raise exception 'Agendamento exige data futura (maior que hoje).';
    end if;
    v_cat := coalesce(nullif(btrim(p_args ->> 'categoria'), ''), 'Contas a pagar');
    v_id := public.personal_wallet_create_pending_operation(v_acc, 'OUT', v_amount, v_desc, v_cat, v_due, p_request);
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Pagamento agendado para ' || v_due::text || '.');

  elsif p_tool = 'importar_lancamentos_fatura' then
    v_card := private.integration_uuid_arg(p_args, 'cartao_id');
    begin v_month := (btrim(p_args ->> 'mes_vencimento') || '-01')::date; exception when others then raise exception 'Informe mes_vencimento como AAAA-MM.'; end;
    if jsonb_typeof(p_args -> 'itens') <> 'array' or jsonb_array_length(p_args -> 'itens') = 0 then
      raise exception 'Informe ao menos um item em itens[].';
    end if;
    if jsonb_array_length(p_args -> 'itens') > 60 then
      raise exception 'Limite de 60 itens por chamada de importacao.';
    end if;
    v_doc_hash := coalesce(
      nullif(btrim(coalesce(p_args ->> 'documento_hash', '')), ''),
      encode(sha256(convert_to(p_owner::text || ':' || v_card::text || ':' || v_month::text || ':' || (p_args -> 'itens')::text, 'UTF8')), 'hex')
    );
    for v_item in select value from jsonb_array_elements(p_args -> 'itens') loop
      v_desc := btrim(coalesce(v_item ->> 'descricao', ''));
      if v_desc = '' or char_length(v_desc) > 240 then raise exception 'Item sem descricao valida.'; end if;
      v_amount := private.integration_amount_arg(v_item, 'valor');
      v_date := private.integration_date_arg(v_item, 'data');
      v_cat := coalesce(nullif(btrim(v_item ->> 'categoria'), ''), 'Outros');
      v_row_key := coalesce(
        nullif(btrim(coalesce(v_item ->> 'chave_item', '')), ''),
        md5(v_doc_hash || ':' || v_date::text || ':' || v_desc || ':' || v_amount::text || ':' || v_imported::text)
      );
      perform public.personal_wallet_record_card_purchase_atomic(
        v_card,
        v_doc_hash,
        v_row_key,
        v_date,
        v_desc,
        v_amount,
        v_cat,
        v_month,
        false,
        false,
        nullif(v_item ->> 'parcela_atual', '')::int,
        nullif(v_item ->> 'parcela_total', '')::int
      );
      v_imported := v_imported + 1;
    end loop;
    return jsonb_build_object('ok', true, 'importados', v_imported, 'mensagem', v_imported::text || ' lancamentos importados na fatura.');

  elsif p_tool = 'criar_cliente' then
    v_desc := btrim(coalesce(p_args ->> 'nome', ''));
    if v_desc = '' or char_length(v_desc) > 160 then raise exception 'Informe o nome do cliente (ate 160 caracteres).'; end if;
    insert into public.clientes (
      id, owner_id, name, phone, document, address, notes,
      access_code, client_number, created_at
    ) values (
      gen_random_uuid(),
      p_owner,
      v_desc,
      nullif(btrim(coalesce(p_args ->> 'telefone', '')), ''),
      nullif(btrim(coalesce(p_args ->> 'documento', '')), ''),
      nullif(btrim(coalesce(p_args ->> 'endereco', '')), ''),
      nullif(btrim(coalesce(p_args ->> 'observacoes', '')), ''),
      lpad((floor(random() * 10000))::int::text, 4, '0'),
      (100000 + floor(random() * 900000))::int::text,
      now()
    ) returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Cliente criado.');

  elsif p_tool = 'atualizar_cliente' then
    v_client_id := private.integration_uuid_arg(p_args, 'cliente_id');
    update public.clientes
       set name = coalesce(nullif(btrim(p_args ->> 'nome'), ''), name),
           phone = case when p_args ? 'telefone' then nullif(btrim(coalesce(p_args ->> 'telefone', '')), '') else phone end,
           document = case when p_args ? 'documento' then nullif(btrim(coalesce(p_args ->> 'documento', '')), '') else document end,
           address = case when p_args ? 'endereco' then nullif(btrim(coalesce(p_args ->> 'endereco', '')), '') else address end,
           notes = case when p_args ? 'observacoes' then nullif(btrim(coalesce(p_args ->> 'observacoes', '')), '') else notes end
     where id = v_client_id and owner_id = p_owner;
    if not found then raise exception 'Cliente nao encontrado.'; end if;
    return jsonb_build_object('ok', true, 'id', v_client_id, 'mensagem', 'Cliente atualizado.');

  elsif p_tool = 'criar_contrato' then
    v_client_id := private.integration_uuid_arg(p_args, 'cliente_id');
    select * into v_client from public.clientes where id = v_client_id and owner_id = p_owner;
    if not found then raise exception 'Cliente nao encontrado.'; end if;
    v_amount := private.integration_amount_arg(p_args, 'valor_principal');
    v_rate := coalesce(nullif(p_args ->> 'taxa_juros', '')::numeric, 0);
    if v_rate < 0 or v_rate > 1000 then raise exception 'Taxa de juros invalida.'; end if;
    v_inst := coalesce(nullif(p_args ->> 'parcelas', '')::int, 1);
    if v_inst not between 1 and 120 then raise exception 'Parcelas deve ficar entre 1 e 120.'; end if;
    v_date := private.integration_date_arg(p_args, 'data_inicio');
    if nullif(btrim(coalesce(p_args ->> 'primeiro_vencimento', '')), '') is not null then
      begin v_due := (p_args ->> 'primeiro_vencimento')::date; exception when others then raise exception 'Primeiro vencimento invalido (use AAAA-MM-DD).'; end;
    else
      v_due := (v_date + interval '1 month')::date;
    end if;
    v_total := round(v_amount * (1 + (v_rate / 100.0)), 2);
    v_per_inst := round(v_total / v_inst, 2);
    v_loan_id := p_request;
    v_origin_kind := upper(coalesce(nullif(btrim(p_args ->> 'origem_tipo'), ''), 'DEFAULT'));
    if v_origin_kind not in ('DEFAULT', 'SOURCE', 'ACCOUNT', 'CARD') then
      raise exception 'origem_tipo invalido (use DEFAULT, SOURCE, ACCOUNT ou CARD).';
    end if;
    v_origin_id := private.integration_uuid_arg(p_args, 'origem_id', v_origin_kind <> 'DEFAULT');

    v_contract_json := jsonb_build_object(
      'id', v_loan_id,
      'owner_id', p_owner,
      'client_id', v_client.id,
      'debtor_name', v_client.name,
      'debtor_phone', v_client.phone,
      'debtor_document', v_client.document,
      'debtor_address', v_client.address,
      'principal', v_amount,
      'interest_rate', v_rate,
      'total_to_receive', v_total,
      'start_date', v_date,
      'billing_cycle', 'MONTHLY',
      'status', 'ACTIVE',
      'notes', coalesce(nullif(btrim(p_args ->> 'observacoes'), ''), 'Criado pelo assistente IA')
    );

    select jsonb_agg(
      jsonb_build_object(
        'id', private.integration_request_uuid(v_loan_id::text || ':inst:' || gs::text),
        'loan_id', v_loan_id,
        'profile_id', p_owner,
        'numero_parcela', gs,
        'data_vencimento', (v_due + ((gs - 1) || ' months')::interval)::date,
        'valor_parcela', case when gs = v_inst then round(v_total - (v_per_inst * (v_inst - 1)), 2) else v_per_inst end,
        'principal_remaining', round(v_amount / v_inst, 2),
        'interest_remaining', round((v_total - v_amount) / v_inst, 2),
        'scheduled_principal', round(v_amount / v_inst, 2),
        'scheduled_interest', round((v_total - v_amount) / v_inst, 2),
        'status', 'PENDING'
      )
    ) into v_inst_json
    from generate_series(1, v_inst) gs;

    perform public.create_contract_atomic_v2(
      v_contract_json,
      v_inst_json,
      p_owner,
      p_request,
      v_origin_kind,
      v_origin_id,
      null,
      1
    );
    return jsonb_build_object('ok', true, 'id', v_loan_id, 'total_a_receber', v_total, 'mensagem', 'Contrato criado.');

  elsif p_tool = 'pagar_fatura' then
    v_amount := private.integration_amount_arg(p_args, 'valor');
    begin v_month := (btrim(p_args ->> 'mes') || '-01')::date; exception when others then raise exception 'Informe o mes da fatura como AAAA-MM.'; end;
    perform public.personal_wallet_pay_invoice_partial(
      private.integration_uuid_arg(p_args, 'cartao_id'),
      v_month,
      private.integration_uuid_arg(p_args, 'conta_id'),
      v_amount,
      p_request
    );
    return jsonb_build_object('ok', true, 'mensagem', 'Pagamento da fatura registrado.');

  elsif p_tool = 'transferir' then
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_date := private.integration_date_arg(p_args, 'data');
    v_id := public.personal_wallet_record_account_operation(
      'TRANSFER',
      private.integration_uuid_arg(p_args, 'origem_id'),
      private.integration_uuid_arg(p_args, 'destino_id'),
      v_amount,
      coalesce(nullif(btrim(p_args ->> 'descricao'), ''), 'Transferencia'),
      'Transferência interna',
      v_date,
      p_request
    );
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Transferencia registrada.');

  elsif p_tool = 'pagar_conta' then
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_date := private.integration_date_arg(p_args, 'data');
    perform public.personal_wallet_pay_payable(
      private.integration_uuid_arg(p_args, 'conta_a_pagar_id'),
      v_amount,
      private.integration_uuid_arg(p_args, 'conta_id'),
      null,
      p_request,
      case when v_date < private.integration_manaus_today() then v_date else null end
    );
    return jsonb_build_object('ok', true, 'mensagem', 'Pagamento da conta registrado.');

  elsif p_tool = 'registrar_recebimento' then
    v_loan_id := private.integration_uuid_arg(p_args, 'contrato_id');
    v_installment_id := private.integration_uuid_arg(p_args, 'parcela_id');
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_date := private.integration_date_arg(p_args, 'data');
    v_op_type := upper(coalesce(nullif(btrim(p_args ->> 'tipo_operacao'), ''), 'INSTALLMENT_PAYMENT'));
    v_method := upper(coalesce(nullif(btrim(p_args ->> 'forma_pagamento'), ''), 'PIX'));
    v_dest_acc := private.integration_uuid_arg(p_args, 'conta_destino_id', false);

    v_preview := public.preview_financial_operation_v4(
      p_loan_id => v_loan_id,
      p_installment_id => v_installment_id,
      p_operation_type => v_op_type,
      p_amount_received => v_amount,
      p_payment_method => v_method,
      p_payment_date => v_date,
      p_competence_date => v_date,
      p_forgiveness_mode => 'NONE',
      p_requested_late_fee_forgiven => 0,
      p_manual_due_date => null
    );
    if not coalesce((v_preview ->> 'success')::boolean, false) then
      raise exception 'Nao foi possivel validar a previa deste recebimento.';
    end if;
    if v_dest_acc is not null then
      perform public.personal_wallet_set_receipt_destination(p_request, v_loan_id, v_dest_acc, null);
    end if;
    perform public.process_financial_operation_v4(
      p_idempotency_key => p_request,
      p_loan_id => v_loan_id,
      p_installment_id => v_installment_id,
      p_operation_type => v_op_type,
      p_amount_received => v_amount,
      p_payment_method => v_method,
      p_payment_date => v_date,
      p_competence_date => v_date,
      p_forgiveness_mode => 'NONE',
      p_requested_late_fee_forgiven => 0,
      p_manual_due_date => null,
      p_caixa_livre_id => null,
      p_reason => coalesce(nullif(btrim(p_args ->> 'observacoes'), ''), 'Recebimento registrado pelo assistente IA'),
      p_expected_preview => v_preview
    );
    return jsonb_build_object('ok', true, 'id', v_installment_id, 'mensagem', 'Recebimento registrado.');

  elsif p_tool = 'editar_lancamento' then
    -- 'Cartao de credito' e categoria reservada: e o marcador legado que
    -- identifica pagamento de fatura no extrato (sinal 0). Trocar a
    -- categoria de um PAYMENT para ela esconderia a saida de total_saidas.
    if lower(btrim(coalesce(p_args ->> 'categoria', '')))
         in ('cartao de credito', 'cartão de crédito') then
      raise exception 'Categoria reservada: pagamento de fatura e identificado pelo sistema, nao pela categoria editavel. Escolha outra categoria.';
    end if;
    v_id := private.integration_uuid_arg(p_args, 'id');
    if exists (select 1 from public.personal_wallet_expenses
                where id = v_id and owner_user_id = p_owner and status <> 'CANCELED') then
      select description, amount, category, expense_date, due_date
        into v_desc, v_amount, v_cat, v_date, v_due
        from public.personal_wallet_expenses where id = v_id and owner_user_id = p_owner;
      if p_args ? 'valor' then v_amount := private.integration_amount_arg(p_args, 'valor'); end if;
      if nullif(btrim(coalesce(p_args ->> 'data', '')), '') is not null then
        v_date := private.integration_date_arg(p_args, 'data');
      end if;
      if nullif(btrim(coalesce(p_args ->> 'vencimento_fatura', '')), '') is not null then
        begin v_due := (btrim(p_args ->> 'vencimento_fatura') || '-01')::date;
        exception when others then raise exception 'Informe vencimento_fatura como AAAA-MM.'; end;
      end if;
      perform public.personal_wallet_update_expense_idempotent(
        v_id,
        coalesce(nullif(btrim(p_args ->> 'descricao'), ''), v_desc),
        v_amount,
        coalesce(nullif(btrim(p_args ->> 'categoria'), ''), v_cat),
        v_date, coalesce(v_due, v_date), null, p_request);
      return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Lancamento atualizado.');
    elsif exists (select 1 from public.personal_wallet_account_operations
                   where id = v_id and owner_user_id = p_owner and voided_at is null) then
      if p_args ? 'valor' or nullif(btrim(coalesce(p_args ->> 'data', '')), '') is not null then
        raise exception 'Receita/transferencia de conta so edita descricao e categoria. Valor ou data errados: exclua (com confirmacao) e lance de novo.';
      end if;
      update public.personal_wallet_account_operations
         set description = coalesce(nullif(btrim(p_args ->> 'descricao'), ''), description),
             category = coalesce(nullif(btrim(p_args ->> 'categoria'), ''), category)
       where id = v_id and owner_user_id = p_owner and voided_at is null;
      return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Lancamento atualizado.');
    end if;
    raise exception 'Lancamento nao encontrado. Ache o id no extrato.';

  elsif p_tool = 'excluir_lancamento' then
    perform private.integration_require_confirm(p_args, 'excluir lancamento');
    v_id := private.integration_uuid_arg(p_args, 'id');
    if exists (select 1 from public.personal_wallet_expenses
                where id = v_id and owner_user_id = p_owner and status <> 'CANCELED') then
      perform public.personal_wallet_cancel_expense_idempotent(v_id, p_request);
    elsif exists (select 1 from public.personal_wallet_account_operations
                   where id = v_id and owner_user_id = p_owner and voided_at is null) then
      perform public.personal_wallet_void_manual_operation(v_id);
    else
      raise exception 'Lancamento nao encontrado ou ja anulado. Ache o id no extrato.';
    end if;
    return jsonb_build_object('ok', true, 'id', v_id,
      'mensagem', 'Lancamento anulado (historico preservado). Confira o saldo/fatura.');

  elsif p_tool = 'criar_conta' then
    v_desc := btrim(coalesce(p_args ->> 'nome', ''));
    if v_desc = '' or char_length(v_desc) > 120 then raise exception 'Informe o nome da conta (ate 120 caracteres).'; end if;
    v_creditor_type := upper(coalesce(nullif(btrim(p_args ->> 'tipo'), ''), 'CHECKING'));
    if v_creditor_type not in ('CHECKING', 'SAVINGS', 'CASH', 'INVESTMENT') then
      raise exception 'Tipo de conta invalido (CHECKING, SAVINGS, CASH ou INVESTMENT).';
    end if;
    v_amount := coalesce(nullif(p_args ->> 'saldo_inicial', '')::numeric, 0);
    if v_amount < 0 or v_amount <> round(v_amount, 2) then raise exception 'Saldo inicial invalido.'; end if;
    insert into public.personal_wallet_accounts(
      owner_user_id, nickname, bank_name, account_type, balance, notes)
    values (p_owner, v_desc, nullif(btrim(coalesce(p_args ->> 'banco', '')), ''),
            v_creditor_type, 0, nullif(btrim(coalesce(p_args ->> 'observacoes', '')), ''))
    returning id into v_id;
    if v_amount > 0 then
      perform public.personal_wallet_initialize_account_opening(
        v_id, v_amount, now(), p_request);
    end if;
    return jsonb_build_object('ok', true, 'id', v_id, 'saldo', v_amount,
      'mensagem', 'Conta criada.');

  elsif p_tool = 'editar_conta' then
    v_acc := private.integration_uuid_arg(p_args, 'conta_id');
    v_creditor_type := nullif(upper(btrim(coalesce(p_args ->> 'tipo', ''))), '');
    if v_creditor_type is not null
       and v_creditor_type not in ('CHECKING', 'SAVINGS', 'CASH', 'INVESTMENT') then
      raise exception 'Tipo de conta invalido (CHECKING, SAVINGS, CASH ou INVESTMENT).';
    end if;
    update public.personal_wallet_accounts
       set nickname = coalesce(nullif(btrim(p_args ->> 'nome'), ''), nickname),
           bank_name = case when p_args ? 'banco'
             then nullif(btrim(coalesce(p_args ->> 'banco', '')), '') else bank_name end,
           account_type = coalesce(v_creditor_type, account_type),
           notes = case when p_args ? 'observacoes'
             then nullif(btrim(coalesce(p_args ->> 'observacoes', '')), '') else notes end,
           updated_at = now()
     where id = v_acc and owner_user_id = p_owner and archived_at is null;
    if not found then raise exception 'Conta nao encontrada.'; end if;
    return jsonb_build_object('ok', true, 'id', v_acc, 'mensagem', 'Conta atualizada.');

  elsif p_tool = 'ajustar_saldo_conta' then
    perform private.integration_require_confirm(p_args, 'ajustar saldo');
    v_acc := private.integration_uuid_arg(p_args, 'conta_id');
    v_total := nullif(p_args ->> 'saldo_real', '')::numeric;
    -- Mesmo teto do amount_arg: acima disso o resumo de aprovacao esconderia
    -- o valor atras de 'R$ ########' (to_char sem largura).
    if v_total is null or v_total < 0 or v_total <> round(v_total, 2)
       or v_total > 999999999.99 then
      raise exception 'Informe saldo_real entre zero e 999.999.999,99, com ate duas casas.';
    end if;
    select balance into v_amount from public.personal_wallet_accounts
     where id = v_acc and owner_user_id = p_owner and archived_at is null for update;
    if not found then raise exception 'Conta nao encontrada.'; end if;
    if v_total = v_amount then
      return jsonb_build_object('ok', true, 'id', v_acc, 'saldo', v_amount,
        'mensagem', 'O saldo ja estava igual ao informado; nada foi lancado.');
    end if;
    v_desc := coalesce(nullif(btrim(p_args ->> 'motivo'), ''), 'Reajuste de saldo');
    if v_total > v_amount then
      v_id := public.personal_wallet_record_account_operation(
        'INCOME', null, v_acc, v_total - v_amount, left(v_desc, 240),
        'Ajuste de Saldo', private.integration_manaus_today(), p_request);
    else
      v_id := public.personal_wallet_record_account_operation(
        'EXPENSE', v_acc, null, v_amount - v_total, left(v_desc, 240),
        'Ajuste de Saldo', private.integration_manaus_today(), p_request);
    end if;
    return jsonb_build_object('ok', true, 'id', v_id, 'conta_id', v_acc,
      'saldo_antes', v_amount, 'saldo_depois', v_total,
      'mensagem', 'Saldo ajustado com lancamento de ajuste auditavel.');

  elsif p_tool = 'arquivar_conta' then
    perform private.integration_require_confirm(p_args, 'arquivar conta');
    v_acc := private.integration_uuid_arg(p_args, 'conta_id');
    perform public.personal_wallet_archive_account(v_acc, p_request);
    return jsonb_build_object('ok', true, 'id', v_acc, 'mensagem', 'Conta arquivada (historico preservado).');

  elsif p_tool = 'criar_cartao' then
    v_desc := btrim(coalesce(p_args ->> 'nome', ''));
    if v_desc = '' or char_length(v_desc) > 120 then raise exception 'Informe o nome do cartao (ate 120 caracteres).'; end if;
    v_amount := nullif(p_args ->> 'limite', '')::numeric;
    if v_amount is null or v_amount < 0 or v_amount <> round(v_amount, 2) then
      raise exception 'Informe o limite do cartao (maior ou igual a zero).';
    end if;
    if nullif(btrim(coalesce(p_args ->> 'final', '')), '') is not null
       and btrim(p_args ->> 'final') !~ '^[0-9]{4}$' then
      raise exception 'Informe so os 4 ultimos digitos do cartao.';
    end if;
    v_inst := nullif(p_args ->> 'fecha_dia', '')::int;
    v_limit := nullif(p_args ->> 'vence_dia', '')::int;
    if (v_inst is not null and v_inst not between 1 and 31)
       or (v_limit is not null and v_limit not between 1 and 31) then
      raise exception 'Dias de fechamento e vencimento devem ficar entre 1 e 31.';
    end if;
    v_acc := private.integration_uuid_arg(p_args, 'conta_id', false);
    if v_acc is not null and not exists (select 1 from public.personal_wallet_accounts
        where id = v_acc and owner_user_id = p_owner and archived_at is null) then
      raise exception 'Conta vinculada nao encontrada.';
    end if;
    insert into public.personal_wallet_cards(
      owner_user_id, nickname, issuer, brand, last_four, credit_limit,
      closing_day, due_day, account_id, status)
    values (p_owner, v_desc, nullif(btrim(coalesce(p_args ->> 'emissor', '')), ''),
            nullif(btrim(coalesce(p_args ->> 'bandeira', '')), ''),
            nullif(btrim(coalesce(p_args ->> 'final', '')), ''),
            v_amount, v_inst, v_limit, v_acc, 'ACTIVE')
    returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id,
      'mensagem', 'Cartao criado zerado. Fatura ou parcelas ja existentes se informam no app (situacao inicial do cartao).');

  elsif p_tool = 'editar_cartao' then
    v_card := private.integration_uuid_arg(p_args, 'cartao_id');
    select nickname, issuer, brand, account_id, credit_limit, closing_day, due_day, status
      into v_desc, v_creditor, v_cat, v_acc, v_amount, v_inst, v_limit, v_op_type
      from public.personal_wallet_cards where id = v_card and owner_user_id = p_owner;
    if not found then raise exception 'Cartao nao encontrado.'; end if;
    if p_args ? 'limite' then
      v_amount := nullif(p_args ->> 'limite', '')::numeric;
      if v_amount is null or v_amount < 0 or v_amount <> round(v_amount, 2) then
        raise exception 'Limite invalido.';
      end if;
    end if;
    if p_args ? 'conta_id' then v_acc := private.integration_uuid_arg(p_args, 'conta_id', false); end if;
    -- Cancelar pela edicao e a mesma acao destrutiva de arquivar_cartao:
    -- sem confirmar=true nao muda nada (nem os outros campos da edicao).
    v_creditor_type := nullif(upper(btrim(coalesce(p_args ->> 'situacao', ''))), '');
    if v_creditor_type is not null
       and v_creditor_type not in ('ACTIVE', 'BLOCKED', 'CANCELED') then
      raise exception 'Situacao invalida (ACTIVE, BLOCKED ou CANCELED).';
    end if;
    if v_creditor_type = 'CANCELED' and v_op_type <> 'CANCELED' then
      perform private.integration_require_confirm(p_args, 'cancelar cartao pela edicao');
    end if;
    perform public.personal_wallet_update_card_metadata(
      v_card,
      coalesce(nullif(btrim(p_args ->> 'nome'), ''), v_desc),
      coalesce(nullif(btrim(p_args ->> 'emissor'), ''), v_creditor, v_desc),
      case when p_args ? 'bandeira' then nullif(btrim(coalesce(p_args ->> 'bandeira', '')), '') else v_cat end,
      v_acc, v_amount,
      coalesce(nullif(p_args ->> 'fecha_dia', '')::int, v_inst),
      coalesce(nullif(p_args ->> 'vence_dia', '')::int, v_limit),
      coalesce(v_creditor_type, v_op_type));
    return jsonb_build_object('ok', true, 'id', v_card, 'mensagem', 'Cartao atualizado.');

  elsif p_tool = 'arquivar_cartao' then
    perform private.integration_require_confirm(p_args, 'arquivar cartao');
    v_card := private.integration_uuid_arg(p_args, 'cartao_id');
    perform public.personal_wallet_archive_card(v_card, p_request);
    return jsonb_build_object('ok', true, 'id', v_card, 'mensagem', 'Cartao arquivado (historico preservado).');

  elsif p_tool = 'cancelar_conta_a_pagar' then
    perform private.integration_require_confirm(p_args, 'cancelar conta a pagar');
    v_id := private.integration_uuid_arg(p_args, 'conta_a_pagar_id');
    select updated_at into v_updated_at from public.personal_wallet_payables
     where id = v_id and owner_user_id = p_owner;
    if not found then raise exception 'Conta a pagar nao encontrada.'; end if;
    perform public.personal_wallet_revise_payable(v_id, 'CANCEL', v_updated_at, p_request, '{}'::jsonb);
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Conta a pagar cancelada (historico preservado).');

  elsif p_tool = 'criar_recorrencia' then
    v_creditor := btrim(coalesce(p_args ->> 'credor', ''));
    v_desc := btrim(coalesce(p_args ->> 'descricao', ''));
    if v_creditor = '' or char_length(v_creditor) > 160 then raise exception 'Informe o credor (ate 160 caracteres).'; end if;
    if v_desc = '' or char_length(v_desc) > 240 then raise exception 'Informe a descricao (ate 240 caracteres).'; end if;
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_inst := nullif(p_args ->> 'dia_vencimento', '')::int;
    if v_inst is null or v_inst not between 1 and 31 then raise exception 'Dia de vencimento entre 1 e 31.'; end if;
    v_acc := private.integration_uuid_arg(p_args, 'conta_id', false);
    v_card := private.integration_uuid_arg(p_args, 'cartao_id', false);
    if (v_acc is null) = (v_card is null) then raise exception 'Informe somente conta_id ou cartao_id de origem.'; end if;
    begin
      v_month := coalesce((btrim(p_args ->> 'mes_inicio') || '-01')::date,
                          date_trunc('month', private.integration_manaus_today())::date);
    exception when others then raise exception 'Informe mes_inicio como AAAA-MM.'; end;
    v_id := public.personal_wallet_create_recurring_obligation(
      'EXPENSE', v_desc, v_creditor,
      case when upper(coalesce(p_args ->> 'tipo_credor', 'COMPANY')) = 'PERSON' then 'PERSON' else 'COMPANY' end,
      coalesce(nullif(btrim(p_args ->> 'categoria'), ''), 'Despesas'),
      v_amount, v_inst,
      case when v_acc is not null then 'ACCOUNT' else 'CARD' end,
      coalesce(v_acc, v_card), v_month);
    return jsonb_build_object('ok', true, 'id', v_id,
      'mensagem', 'Recorrencia criada. Use gerar_vencimentos_recorrencias para materializar os vencimentos.');

  elsif p_tool = 'editar_recorrencia' then
    v_id := private.integration_uuid_arg(p_args, 'recorrencia_id');
    select description, creditor_name, creditor_type, category, amount, due_day,
           origin_type, origin_account_id, origin_card_id
      into v_desc, v_creditor, v_creditor_type, v_cat, v_amount, v_inst,
           v_origin_kind, v_acc, v_card
      from public.personal_wallet_recurring_obligations
     where id = v_id and owner_user_id = p_owner and archived_at is null;
    if not found then raise exception 'Recorrencia nao encontrada.'; end if;
    if p_args ? 'valor' then v_amount := private.integration_amount_arg(p_args, 'valor'); end if;
    perform public.personal_wallet_update_recurring_obligation(
      v_id,
      coalesce(nullif(btrim(p_args ->> 'descricao'), ''), v_desc),
      coalesce(nullif(btrim(p_args ->> 'credor'), ''), v_creditor),
      v_creditor_type,
      coalesce(nullif(btrim(p_args ->> 'categoria'), ''), v_cat),
      v_amount,
      coalesce(nullif(p_args ->> 'dia_vencimento', '')::int, v_inst),
      v_origin_kind, coalesce(v_acc, v_card), null);
    return jsonb_build_object('ok', true, 'id', v_id,
      'mensagem', 'Recorrencia atualizada (vencimentos futuros sem pagamento acompanham).');

  elsif p_tool = 'ativar_pausar_recorrencia' then
    v_id := private.integration_uuid_arg(p_args, 'recorrencia_id');
    if (p_args ->> 'ativa') is null then raise exception 'Informe ativa=true ou false.'; end if;
    perform public.personal_wallet_set_recurring_obligation_active(
      v_id, (p_args ->> 'ativa')::boolean);
    return jsonb_build_object('ok', true, 'id', v_id,
      'mensagem', case when (p_args ->> 'ativa')::boolean
        then 'Recorrencia reativada.' else 'Recorrencia pausada.' end);

  elsif p_tool = 'gerar_vencimentos_recorrencias' then
    v_inst := coalesce(nullif(p_args ->> 'meses', '')::int, 3);
    if v_inst not between 1 and 12 then raise exception 'Meses entre 1 e 12.'; end if;
    v_imported := public.personal_wallet_generate_recurring_obligations(
      date_trunc('month', private.integration_manaus_today())::date, v_inst);
    return jsonb_build_object('ok', true, 'gerados', v_imported,
      'mensagem', v_imported::text || ' vencimento(s) gerado(s) das recorrencias.');

  elsif p_tool = 'cancelar_agendamento' then
    perform private.integration_require_confirm(p_args, 'cancelar agendamento');
    v_id := private.integration_uuid_arg(p_args, 'agendamento_id');
    perform public.personal_wallet_cancel_pending_operation(v_id);
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Agendamento cancelado.');

  elsif p_tool = 'efetivar_agendamento' then
    v_id := private.integration_uuid_arg(p_args, 'agendamento_id');
    select amount into v_amount from public.personal_wallet_pending_operations
     where id = v_id and owner_user_id = p_owner and status = 'PENDING';
    if not found then raise exception 'Agendamento pendente nao encontrado.'; end if;
    if p_args ? 'valor' then v_amount := private.integration_amount_arg(p_args, 'valor'); end if;
    if v_amount is null or v_amount <= 0 or v_amount > 999999999.99 then
      raise exception 'Valor do agendamento fora do limite suportado (ate 999.999.999,99). Ajuste no app.';
    end if;
    v_date := private.integration_date_arg(p_args, 'data');
    v_preview := public.personal_wallet_post_pending_operation(v_id, v_amount, v_date, p_request);
    return jsonb_build_object('ok', true, 'id', v_id, 'resultado', v_preview,
      'mensagem', 'Agendamento efetivado. Confira o saldo da conta.');
  end if;

  raise exception 'Ferramenta desconhecida.';
end $$;

-- Resumo de aprovacao (escopo money sem money_direct): mesmo contrato da
-- migration 20261208200000, mais efetivar_agendamento e ajustar_saldo_conta,
-- que subiram de write para money (movem dinheiro de verdade).
create or replace function private.integration_summarize(p_owner uuid, p_tool text, p_args jsonb)
returns text
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_amount numeric;
  v_balance numeric;
  v_a text;
  v_b text;
  v_txt text;
begin
  if p_tool = 'efetivar_agendamento' then
    select po.description,
           case when p_args ? 'valor' then null else po.amount end, a.nickname
      into v_a, v_amount, v_b
      from public.personal_wallet_pending_operations po
      left join public.personal_wallet_accounts a on a.id = po.account_id
     where po.id = private.integration_uuid_arg(p_args, 'agendamento_id')
       and po.owner_user_id = p_owner and po.status = 'PENDING';
    if v_a is null then raise exception 'Agendamento pendente nao encontrado.'; end if;
    -- Valor informado passa pelo mesmo teto do amount_arg e o gravado
    -- tambem: resumo aprovado nunca mostra 'R$ ########' no lugar do valor.
    if p_args ? 'valor' then v_amount := private.integration_amount_arg(p_args, 'valor'); end if;
    if v_amount is null or v_amount <= 0 or v_amount > 999999999.99 then
      raise exception 'Valor do agendamento fora do limite suportado (ate 999.999.999,99). Ajuste no app.';
    end if;
    return 'Efetivar agora o agendamento "' || v_a || '" de R$ '
      || to_char(v_amount, 'FM999G999G990D00')
      || coalesce(' na conta ' || v_b, '');
  elsif p_tool = 'ajustar_saldo_conta' then
    if coalesce((p_args ->> 'confirmar')::boolean, false) is not true then
      raise exception 'Acao destrutiva (ajustar saldo): mostre o que sera afetado, espere o usuario confirmar e reenvie com confirmar=true.';
    end if;
    v_amount := nullif(p_args ->> 'saldo_real', '')::numeric;
    if v_amount is null or v_amount < 0 or v_amount <> round(v_amount, 2)
       or v_amount > 999999999.99 then
      raise exception 'Informe saldo_real entre zero e 999.999.999,99, com ate duas casas.';
    end if;
    select nickname, balance into v_a, v_balance
      from public.personal_wallet_accounts
     where id = private.integration_uuid_arg(p_args, 'conta_id')
       and owner_user_id = p_owner and archived_at is null;
    if v_a is null then raise exception 'Conta nao encontrada.'; end if;
    return 'Ajustar o saldo da conta ' || v_a || ' de R$ '
      || to_char(v_balance, 'FM999G999G999G990D00') || ' para R$ '
      || to_char(v_amount, 'FM999G999G990D00')
      || ' (diferenca lancada como ajuste auditavel)';
  end if;
  v_amount := private.integration_amount_arg(p_args, 'valor');
  v_txt := 'R$ ' || to_char(v_amount, 'FM999G999G990D00');
  if p_tool = 'pagar_fatura' then
    select nickname into v_a from public.personal_wallet_cards
      where id = private.integration_uuid_arg(p_args, 'cartao_id') and owner_user_id = p_owner;
    select nickname into v_b from public.personal_wallet_accounts
      where id = private.integration_uuid_arg(p_args, 'conta_id') and owner_user_id = p_owner;
    if v_a is null or v_b is null then raise exception 'Cartao ou conta nao encontrados.'; end if;
    return 'Pagar ' || v_txt || ' da fatura do cartao ' || v_a || ' (' || coalesce(p_args ->> 'mes', '?') || ') com a conta ' || v_b;
  elsif p_tool = 'transferir' then
    select nickname into v_a from public.personal_wallet_accounts
      where id = private.integration_uuid_arg(p_args, 'origem_id') and owner_user_id = p_owner;
    select nickname into v_b from public.personal_wallet_accounts
      where id = private.integration_uuid_arg(p_args, 'destino_id') and owner_user_id = p_owner;
    if v_a is null or v_b is null then raise exception 'Conta de origem ou de destino nao encontrada.'; end if;
    return 'Transferir ' || v_txt || ' de ' || v_a || ' para ' || v_b;
  elsif p_tool = 'pagar_conta' then
    select coalesce(description, creditor_name) into v_a from public.personal_wallet_payables
      where id = private.integration_uuid_arg(p_args, 'conta_a_pagar_id') and owner_user_id = p_owner;
    select nickname into v_b from public.personal_wallet_accounts
      where id = private.integration_uuid_arg(p_args, 'conta_id') and owner_user_id = p_owner;
    if v_a is null or v_b is null then raise exception 'Conta a pagar ou conta de pagamento nao encontrada.'; end if;
    return 'Pagar ' || v_txt || ' da conta "' || v_a || '" usando a conta ' || v_b;
  elsif p_tool = 'registrar_recebimento' then
    select coalesce(debtor_name, 'Cliente') into v_a from public.contratos
      where id = private.integration_uuid_arg(p_args, 'contrato_id') and owner_id = p_owner;
    if v_a is null then raise exception 'Contrato nao encontrado.'; end if;
    return 'Registrar recebimento de ' || v_txt || ' do contrato de ' || v_a;
  end if;
  raise exception 'Ferramenta desconhecida.';
end $$;
revoke all on function private.integration_summarize(uuid, text, jsonb)
  from public, anon, authenticated;

-- 4) Porta unica: aceita link cfk_ e access token OAuth cfo_, ferramentas novas
create or replace function public.integration_call(p_token text, p_tool text, p_args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_tok public.integration_tokens%rowtype;
  v_scope text;
  v_args jsonb := coalesce(p_args, '{}'::jsonb);
  v_result jsonb;
  v_msg text;
  v_pending uuid;
  v_seed text;
  v_request uuid;
  v_summary text;
  v_limit int;
  v_search text;
  v_loan_id uuid;
  v_report_id uuid;
  v_cat text;
  v_sev text;
  v_title text;
  v_desc text;
  v_ctx jsonb;
  v_scopes text[];
  v_json jsonb;
  v_text text;
  v_csv text;
  v_month date;
  v_date date;
  v_amount numeric;
  v_total numeric;
  v_paid numeric;
  v_used numeric;
  v_available numeric;
  v_current numeric;
  v_days int;
  v_idem_chave text;
  v_idem_args_hash text;
  v_idem_stored_hash text;
begin
  if p_token is not null and p_token ~ '^cfk_[0-9a-f]{64}$' then
    select * into v_tok from public.integration_tokens
     where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
    if not found or v_tok.revoked_at is not null or v_tok.expires_at <= now() then
      return jsonb_build_object('ok', false, 'erro', 'Link invalido, revogado ou expirado.');
    end if;
    v_scopes := v_tok.scopes;
  elsif p_token is not null and p_token ~ '^cfo_[0-9a-f]{64}$' then
    -- Access token OAuth: escopos concedidos no consentimento, sempre
    -- contidos nos do link pai; revogar/expirar o link mata o token.
    select t.* into v_tok
      from public.integration_oauth_tokens o
      join public.integration_tokens t on t.id = o.token_id
     where o.access_token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
       and o.revoked_at is null and o.access_expires_at > now();
    select o.scopes into v_scopes
      from public.integration_oauth_tokens o
     where o.access_token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
       and o.revoked_at is null and o.access_expires_at > now();
    if not found or v_tok.revoked_at is not null or v_tok.expires_at <= now() then
      return jsonb_build_object('ok', false, 'erro', 'Link invalido, revogado ou expirado.');
    end if;
    select array_agg(s) into v_scopes
      from unnest(v_scopes) s where s = any (v_tok.scopes);
    if v_scopes is null or cardinality(v_scopes) < 1 then
      return jsonb_build_object('ok', false, 'erro', 'Link invalido, revogado ou expirado.');
    end if;
    update public.integration_oauth_tokens set last_used_at = now()
     where access_token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  else
    return jsonb_build_object('ok', false, 'erro', 'Link invalido.');
  end if;
  if jsonb_typeof(v_args) <> 'object' then
    return jsonb_build_object('ok', false, 'erro', 'Argumentos invalidos.');
  end if;

  v_scope := case p_tool
    when 'listar_contas' then 'read'
    when 'listar_cartoes' then 'read'
    when 'listar_contas_a_pagar' then 'read'
    when 'listar_recorrencias' then 'read'
    when 'listar_pendentes' then 'read'
    when 'resumo_carteira' then 'read'
    when 'ultimos_lancamentos' then 'read'
    when 'listar_clientes' then 'read'
    when 'listar_fontes_capital' then 'read'
    when 'listar_contratos' then 'read'
    when 'detalhar_contrato' then 'read'
    when 'extrato' then 'read'
    when 'listar_categorias' then 'read'
    when 'detalhar_fatura' then 'read'
    when 'proximos_vencimentos' then 'read'
    when 'simular_modalidades' then 'read'
    when 'gerar_documento_carteira' then 'read'
    when 'registrar_despesa' then 'write'
    when 'registrar_receita' then 'write'
    when 'desfazer_lancamento' then 'write'
    when 'criar_conta_a_pagar' then 'write'
    when 'editar_conta_a_pagar' then 'write'
    when 'agendar_pagamento' then 'write'
    when 'importar_lancamentos_fatura' then 'write'
    when 'criar_cliente' then 'write'
    when 'atualizar_cliente' then 'write'
    when 'criar_contrato' then 'write'
    when 'editar_lancamento' then 'write'
    when 'excluir_lancamento' then 'write'
    when 'criar_conta' then 'write'
    when 'editar_conta' then 'write'
    when 'arquivar_conta' then 'write'
    when 'criar_cartao' then 'write'
    when 'editar_cartao' then 'write'
    when 'arquivar_cartao' then 'write'
    when 'cancelar_conta_a_pagar' then 'write'
    when 'criar_recorrencia' then 'write'
    when 'editar_recorrencia' then 'write'
    when 'ativar_pausar_recorrencia' then 'write'
    when 'gerar_vencimentos_recorrencias' then 'write'
    when 'cancelar_agendamento' then 'write'
    -- Efetivar agendamento debita a conta e ajustar saldo lanca diferenca:
    -- dinheiro de verdade, escopo money (aprovacao) ou money_direct.
    when 'efetivar_agendamento' then 'money'
    when 'ajustar_saldo_conta' then 'money'
    when 'pagar_fatura' then 'money'
    when 'transferir' then 'money'
    when 'pagar_conta' then 'money'
    when 'registrar_recebimento' then 'money'
    when 'registrar_ocorrencia_admin' then 'report_admin'
    else null end;

  if v_scope is null then
    return jsonb_build_object('ok', false, 'erro', 'Ferramenta desconhecida.');
  end if;
  if v_scope = 'money' then
    if not ('money' = any (v_scopes) or 'money_direct' = any (v_scopes)) then
      return jsonb_build_object('ok', false, 'erro',
        'Esta conexao nao tem permissao para movimentar dinheiro (a ferramenta '
        || p_tool || ' exige a permissao de dinheiro, com aprovacao no app ou direta). '
        || 'Crie outra conexao em Perfil > Conexoes com IA se precisar.');
    end if;
  elsif not (v_scope = any (v_scopes)) then
    return jsonb_build_object('ok', false, 'erro', 'Esta conexao nao tem permissao para esta acao.');
  end if;

  select count(*) into v_limit from public.integration_audit
   where token_id = v_tok.id and created_at > now() - interval '1 minute';
  if v_limit >= 60 then
    return jsonb_build_object('ok', false, 'erro', 'Muitas chamadas em um minuto. Tente de novo em instantes.');
  end if;

  if p_tool in ('registrar_despesa', 'registrar_receita', 'desfazer_lancamento', 'criar_conta_a_pagar',
                'editar_conta_a_pagar', 'agendar_pagamento', 'importar_lancamentos_fatura',
                'criar_cliente', 'atualizar_cliente', 'criar_contrato',
                'editar_lancamento', 'excluir_lancamento', 'criar_conta', 'editar_conta',
                'ajustar_saldo_conta', 'arquivar_conta', 'criar_cartao', 'editar_cartao',
                'arquivar_cartao', 'cancelar_conta_a_pagar', 'criar_recorrencia',
                'editar_recorrencia', 'ativar_pausar_recorrencia',
                'gerar_vencimentos_recorrencias', 'cancelar_agendamento',
                'efetivar_agendamento')
     and (select count(*) from public.integration_audit
        where token_id = v_tok.id and ok and created_at > now() - interval '24 hours'
          and tool in ('registrar_despesa', 'registrar_receita', 'desfazer_lancamento', 'criar_conta_a_pagar',
                       'editar_conta_a_pagar', 'agendar_pagamento', 'importar_lancamentos_fatura',
                       'criar_cliente', 'atualizar_cliente', 'criar_contrato',
                       'editar_lancamento', 'excluir_lancamento', 'criar_conta', 'editar_conta',
                       'ajustar_saldo_conta', 'arquivar_conta', 'criar_cartao', 'editar_cartao',
                       'arquivar_cartao', 'cancelar_conta_a_pagar', 'criar_recorrencia',
                       'editar_recorrencia', 'ativar_pausar_recorrencia',
                       'gerar_vencimentos_recorrencias', 'cancelar_agendamento',
                       'efetivar_agendamento')) >= 300 then
    return jsonb_build_object('ok', false, 'erro', 'Limite diario de 300 operacoes de escrita atingido.');
  end if;

  update public.integration_tokens set last_used_at = now() where id = v_tok.id;

  perform set_config('request.jwt.claim.sub', v_tok.owner_user_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_tok.owner_user_id::text, 'role', 'authenticated')::text, true);
  if nullif(btrim(coalesce(v_args ->> 'chave_idempotencia', '')), '') is not null then
    if char_length(btrim(v_args ->> 'chave_idempotencia')) > 128 then
      return jsonb_build_object('ok', false, 'erro', 'chave_idempotencia longa demais (maximo 128).');
    end if;
    v_seed := v_tok.id::text || ':' || p_tool || ':chave:' || btrim(v_args ->> 'chave_idempotencia');
  else
    v_seed := v_tok.id::text || ':' || p_tool || ':' || v_args::text || ':' || floor(extract(epoch from now()) / 120)::text;
  end if;
  v_request := private.integration_request_uuid(v_seed);

  begin
    if p_tool = 'listar_contas' then
      v_result := jsonb_build_object('ok', true, 'contas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nickname,
        'banco', bank_name, 'tipo', account_type, 'saldo', balance) order by nickname)
        from public.personal_wallet_accounts where owner_user_id = v_tok.owner_user_id and archived_at is null), '[]'::jsonb));

    elsif p_tool = 'listar_cartoes' then
      v_result := jsonb_build_object('ok', true, 'cartoes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nickname,
        'emissor', issuer, 'final', last_four, 'limite', credit_limit, 'disponivel', available_limit, 'fatura_atual', current_bill,
        'fecha_dia', closing_day, 'vence_dia', due_day) order by nickname)
        from public.personal_wallet_cards where owner_user_id = v_tok.owner_user_id and status = 'ACTIVE'), '[]'::jsonb));

    elsif p_tool = 'listar_contas_a_pagar' then
      v_result := jsonb_build_object('ok', true, 'contas_a_pagar', coalesce((select jsonb_agg(row_to_json(t)) from (
        select id, coalesce(description, creditor_name) as descricao, creditor_name as credor, outstanding_balance as saldo_devedor,
               total_amount as valor_total, due_date as vencimento, status, category as categoria
        from public.personal_wallet_payables
        where owner_user_id = v_tok.owner_user_id and status in ('PENDING', 'PARTIAL', 'OVERDUE')
        order by due_date nulls last limit 50) t), '[]'::jsonb));

    elsif p_tool = 'listar_recorrencias' then
      v_result := jsonb_build_object('ok', true, 'recorrencias', coalesce((select jsonb_agg(row_to_json(t)) from (
        select id, creditor_name as credor, description as descricao, amount as valor, due_day as dia_vencimento,
               category as categoria, active as ativa
        from public.personal_wallet_recurring_obligations
        where owner_user_id = v_tok.owner_user_id and archived_at is null
        order by due_day, creditor_name limit 50) t), '[]'::jsonb));

    elsif p_tool = 'listar_pendentes' then
      v_result := jsonb_build_object('ok', true, 'pendentes', coalesce((select jsonb_agg(row_to_json(t)) from (
        select id, account_id as conta_id, direction as direcao, description as descricao, category as categoria,
               amount as valor, expected_date as data_prevista, status
        from public.personal_wallet_pending_operations
        where owner_user_id = v_tok.owner_user_id and status = 'PENDING'
        order by expected_date asc limit 50) t), '[]'::jsonb));

    elsif p_tool = 'resumo_carteira' then
      v_result := jsonb_build_object('ok', true,
        'saldo_total_contas', coalesce((select sum(balance) from public.personal_wallet_accounts where owner_user_id = v_tok.owner_user_id and archived_at is null), 0),
        'faturas_atuais', coalesce((select jsonb_agg(jsonb_build_object('cartao', nickname, 'fatura_atual', current_bill, 'disponivel', available_limit) order by nickname)
          from public.personal_wallet_cards where owner_user_id = v_tok.owner_user_id and status = 'ACTIVE'), '[]'::jsonb),
        'contas_a_pagar_em_10_dias', coalesce((select sum(outstanding_balance) from public.personal_wallet_payables
          where owner_user_id = v_tok.owner_user_id and status in ('PENDING', 'PARTIAL', 'OVERDUE') and due_date <= private.integration_manaus_today() + 10), 0));

    elsif p_tool = 'ultimos_lancamentos' then
      v_result := jsonb_build_object('ok', true, 'lancamentos', coalesce((select jsonb_agg(row_to_json(t)) from (
        select * from (
          select id, 'despesa'::text as tipo, description as descricao, amount as valor, expense_date as data, category as categoria
            from public.personal_wallet_expenses where owner_user_id = v_tok.owner_user_id and status <> 'CANCELED' and not coalesce(is_opening_summary, false)
          union all
          select id, case when from_account_id is not null and to_account_id is not null then 'transferencia'
                          when to_account_id is not null then 'receita' else 'saida' end,
                 description, amount, operation_date, category
            from public.personal_wallet_account_operations where owner_user_id = v_tok.owner_user_id and voided_at is null
        ) u order by data desc, id limit least(greatest(coalesce(nullif(v_args ->> 'limite', '')::int, 10), 1), 30)) t), '[]'::jsonb));

    elsif p_tool = 'listar_clientes' then
      v_search := nullif(btrim(coalesce(v_args ->> 'busca', '')), '');
      v_result := jsonb_build_object('ok', true, 'clientes', coalesce((select jsonb_agg(row_to_json(t)) from (
        select id, name as nome, phone as telefone, document as documento, address as endereco, client_number as codigo
        from public.clientes
        where owner_id = v_tok.owner_user_id
          and (v_search is null or name ilike '%' || v_search || '%' or coalesce(phone, '') ilike '%' || v_search || '%')
        order by name limit 50) t), '[]'::jsonb));

    elsif p_tool = 'listar_fontes_capital' then
      v_result := jsonb_build_object('ok', true, 'fontes', coalesce((select jsonb_agg(row_to_json(t)) from (
        select id, name as nome, type as tipo, balance as saldo
        from public.fontes
        where profile_id = v_tok.owner_user_id and archived_at is null
        order by name limit 30) t), '[]'::jsonb));

    elsif p_tool = 'listar_contratos' then
      v_result := jsonb_build_object('ok', true, 'contratos', coalesce((select jsonb_agg(row_to_json(t)) from (
        select id, client_id as cliente_id, debtor_name as cliente, principal as valor_principal,
               interest_rate as taxa_juros, total_to_receive as total_a_receber, start_date as data_inicio, status
        from public.contratos
        where owner_id = v_tok.owner_user_id and not coalesce(is_archived, false)
          and (nullif(btrim(coalesce(v_args ->> 'cliente_id', '')), '') is null or client_id = private.integration_uuid_arg(v_args, 'cliente_id'))
        order by start_date desc, id limit 50) t), '[]'::jsonb));

    elsif p_tool = 'detalhar_contrato' then
      v_loan_id := private.integration_uuid_arg(v_args, 'contrato_id');
      v_result := jsonb_build_object(
        'ok', true,
        'contrato', (select row_to_json(c) from (
          select id, client_id as cliente_id, debtor_name as cliente, principal as valor_principal,
                 interest_rate as taxa_juros, total_to_receive as total_a_receber, start_date as data_inicio, status, notes as observacoes
          from public.contratos where id = v_loan_id and owner_id = v_tok.owner_user_id) c),
        'parcelas', coalesce((select jsonb_agg(row_to_json(p) order by p.numero_parcela) from (
          select id, numero_parcela, data_vencimento as vencimento, valor_parcela as valor,
                 principal_remaining as principal_aberto, interest_remaining as juros_aberto, status
          from public.parcelas where loan_id = v_loan_id and profile_id = v_tok.owner_user_id) p), '[]'::jsonb)
      );
      if v_result -> 'contrato' is null or v_result -> 'contrato' = 'null'::jsonb then
        raise exception 'Contrato nao encontrado.';
      end if;

    elsif p_tool = 'extrato' then
      v_json := private.integration_periodo(v_args);
      v_result := jsonb_build_object('ok', true,
        'periodo', v_json,
        'nota_totais', 'O gasto conta na compra (conta ou cartao). Pagamento de fatura e liquidacao, nao novo gasto: fica fora de total_saidas e aparece em total_pagamentos_fatura.')
        || private.integration_lancamentos(
          v_tok.owner_user_id, (v_json ->> 'inicio')::date, (v_json ->> 'fim')::date,
          private.integration_uuid_arg(v_args, 'conta_id', false),
          private.integration_uuid_arg(v_args, 'cartao_id', false),
          nullif(btrim(coalesce(v_args ->> 'categoria', '')), ''),
          nullif(lower(btrim(coalesce(v_args ->> 'tipo', ''))), ''),
          nullif(btrim(coalesce(v_args ->> 'busca', '')), ''),
          least(greatest(coalesce(nullif(v_args ->> 'limite', '')::int, 50), 1), 200));

    elsif p_tool = 'listar_categorias' then
      v_result := jsonb_build_object('ok', true, 'categorias', coalesce((
        select jsonb_agg(row_to_json(t) order by t.lancamentos desc, t.categoria) from (
          select categoria, sum(n)::int as lancamentos from (
            select category as categoria, count(*) as n from public.personal_wallet_expenses
             where owner_user_id = v_tok.owner_user_id and status <> 'CANCELED' group by category
            union all
            select category, count(*) from public.personal_wallet_account_operations
             where owner_user_id = v_tok.owner_user_id and voided_at is null group by category
            union all
            select category, count(*) from public.personal_wallet_payables
             where owner_user_id = v_tok.owner_user_id group by category
          ) u group by categoria
        ) t), '[]'::jsonb),
        'padrao', jsonb_build_array('Alimentação', 'Transporte', 'Moradia', 'Saúde', 'Educação',
          'Lazer', 'Assinaturas', 'Compras', 'Contas a pagar', 'Receita', 'Outros'));

    elsif p_tool = 'detalhar_fatura' then
      v_loan_id := private.integration_uuid_arg(v_args, 'cartao_id');
      select nickname, closing_day, due_day, credit_limit, used_limit, available_limit, current_bill
        into v_title, v_limit, v_days, v_amount, v_used, v_available, v_current
        from public.personal_wallet_cards
       where id = v_loan_id and owner_user_id = v_tok.owner_user_id;
      if not found then raise exception 'Cartao nao encontrado.'; end if;
      begin
        v_month := coalesce((btrim(v_args ->> 'mes') || '-01')::date,
          (select min(i.due_month) from public.personal_wallet_expense_installments i
            where i.owner_user_id = v_tok.owner_user_id and i.status = 'PENDING'
              and i.due_month >= date_trunc('month', private.integration_manaus_today())::date
              and exists (select 1 from public.personal_wallet_expenses e
                           where e.id = i.expense_id and e.card_id = v_loan_id
                             and e.owner_user_id = v_tok.owner_user_id)),
          date_trunc('month', private.integration_manaus_today())::date);
      exception when others then raise exception 'Informe mes como AAAA-MM.'; end;
      select coalesce(sum(i.amount), 0) into v_total
        from public.personal_wallet_expense_installments i
        join public.personal_wallet_expenses e on e.id = i.expense_id
       where e.card_id = v_loan_id and e.owner_user_id = v_tok.owner_user_id
         and i.due_month = v_month and i.status <> 'CANCELED' and e.status <> 'CANCELED';
      select coalesce(sum(amount), 0) into v_paid
        from public.personal_wallet_invoice_payments
       where card_id = v_loan_id and owner_user_id = v_tok.owner_user_id and due_month = v_month;
      v_result := jsonb_build_object('ok', true,
        'cartao', jsonb_build_object('id', v_loan_id, 'nome', v_title,
          'limite', v_amount, 'usado', v_used, 'disponivel', v_available,
          'fatura_atual', v_current, 'fecha_dia', v_limit, 'vence_dia', v_days),
        'mes_vencimento', to_char(v_month, 'YYYY-MM'),
        'total', v_total, 'pago', v_paid, 'aberto', greatest(v_total - v_paid, 0),
        'itens', coalesce((select jsonb_agg(row_to_json(t) order by t.data, t.descricao) from (
          select e.id as lancamento_id, e.description as descricao, e.category as categoria,
                 e.expense_date as data, i.amount as valor,
                 i.installment_number as parcela, e.installment_count as parcelas, i.status
            from public.personal_wallet_expense_installments i
            join public.personal_wallet_expenses e on e.id = i.expense_id
           where e.card_id = v_loan_id and e.owner_user_id = v_tok.owner_user_id
             and i.due_month = v_month and i.status <> 'CANCELED' and e.status <> 'CANCELED'
           order by e.expense_date, e.description limit 200) t), '[]'::jsonb));

    elsif p_tool = 'proximos_vencimentos' then
      v_days := least(greatest(coalesce(nullif(v_args ->> 'dias', '')::int, 30), 1), 180);
      v_result := jsonb_build_object('ok', true, 'dias', v_days,
        'vencimentos', coalesce((select jsonb_agg(row_to_json(t) order by t.vencimento) from (
          select * from (
            select p.id, 'conta_a_pagar'::text as tipo,
                   coalesce(p.description, p.creditor_name) as descricao,
                   p.outstanding_balance as valor, p.due_date as vencimento, p.status
              from public.personal_wallet_payables p
             where p.owner_user_id = v_tok.owner_user_id
               and p.status in ('PENDING', 'PARTIAL', 'OVERDUE')
               and coalesce(p.origin_type, 'CASH') <> 'CARD'
               and p.due_date is not null
               and p.due_date <= private.integration_manaus_today() + v_days
            union all
            select po.id, 'agendamento', po.description, po.amount - po.posted_amount,
                   po.expected_date, po.status
              from public.personal_wallet_pending_operations po
             where po.owner_user_id = v_tok.owner_user_id and po.status = 'PENDING'
               and po.direction = 'OUT'
               and po.expected_date <= private.integration_manaus_today() + v_days
            union all
            select c.id, 'fatura_cartao', 'Fatura ' || c.nickname, c.current_bill,
                   (private.integration_card_due(private.integration_manaus_today(),
                      c.closing_day, c.due_day) ->> 'vencimento')::date, c.status
              from public.personal_wallet_cards c
             where c.owner_user_id = v_tok.owner_user_id and c.status = 'ACTIVE'
               and c.current_bill > 0
               and (private.integration_card_due(private.integration_manaus_today(),
                      c.closing_day, c.due_day) ->> 'vencimento')::date
                   <= private.integration_manaus_today() + v_days
          ) u order by vencimento limit 100) t), '[]'::jsonb),
        'nota', 'Contas a pagar originadas em cartao ficam fora para nao duplicar com a fatura.');

    elsif p_tool = 'simular_modalidades' then
      v_amount := private.integration_amount_arg(v_args, 'valor');
      v_date := private.integration_date_arg(v_args, 'data');
      v_days := coalesce(nullif(v_args ->> 'parcelas', '')::int, 1);
      if v_days not between 1 and 120 then raise exception 'Parcelas entre 1 e 120.'; end if;
      select coalesce(sum(outstanding_balance), 0) into v_total
        from public.personal_wallet_payables
       where owner_user_id = v_tok.owner_user_id
         and status in ('PENDING', 'PARTIAL', 'OVERDUE')
         and due_date <= private.integration_manaus_today() + 10;
      v_result := jsonb_build_object('ok', true, 'valor', v_amount, 'data', v_date,
        'parcelas', v_days, 'contas_a_pagar_em_10_dias', v_total,
        'opcoes_conta', coalesce((select jsonb_agg(row_to_json(t) order by t.saldo_depois desc) from (
          select a.id as conta_id, a.nickname as nome, a.balance as saldo,
                 a.balance - v_amount as saldo_depois,
                 (a.balance >= v_amount) as viavel,
                 case when a.balance < v_amount then 'Saldo insuficiente hoje.'
                      when a.balance - v_amount < v_total
                        then 'Paga, mas sobra menos que as contas a pagar dos proximos 10 dias.'
                      else 'Paga a vista e mantem reserva para os proximos vencimentos.' end as observacao
            from public.personal_wallet_accounts a
           where a.owner_user_id = v_tok.owner_user_id and a.archived_at is null) t), '[]'::jsonb),
        'opcoes_cartao', coalesce((select jsonb_agg(row_to_json(t) order by t.dias_ate_vencer desc) from (
          select c.id as cartao_id, c.nickname as nome, c.credit_limit as limite,
                 c.available_limit as disponivel, c.current_bill as fatura_atual,
                 c.closing_day as fecha_dia, c.due_day as vence_dia,
                 round(v_amount / v_days, 2) as valor_parcela,
                 (c.available_limit >= v_amount) as viavel,
                 d ->> 'fechamento' as fechamento, d ->> 'vencimento' as primeiro_vencimento,
                 (d ->> 'dias_ate_vencer')::int as dias_ate_vencer,
                 case when c.available_limit < v_amount then 'Limite disponivel insuficiente.'
                      when (d ->> 'dias_ate_vencer')::int >= 25
                        then 'Compra cai na fatura seguinte: mais prazo sem juros.'
                      else 'Vence na fatura atual ou na proxima, prazo curto.' end as observacao
            from public.personal_wallet_cards c
            cross join lateral (select private.integration_card_due(
              v_date, c.closing_day, c.due_day) as d) x
           where c.owner_user_id = v_tok.owner_user_id and c.status = 'ACTIVE') t), '[]'::jsonb),
        'como_decidir', 'A vista na conta se sobrar reserva para os vencimentos proximos; '
          || 'cartao logo depois do fechamento da mais prazo sem juros; parcelado so sem juros '
          || 'e cabendo nos proximos meses. Nunca rotativo/parcial de fatura sem avisar dos juros. '
          || 'Apresente as opcoes e so lance depois da escolha do usuario.');

    elsif p_tool = 'gerar_documento_carteira' then
      v_cat := lower(coalesce(nullif(btrim(v_args ->> 'tipo'), ''), 'extrato'));
      if v_cat not in ('extrato', 'resumo_mensal', 'contas_a_pagar') then
        raise exception 'Tipo de documento invalido (extrato, resumo_mensal ou contas_a_pagar).';
      end if;
      v_json := private.integration_periodo(v_args);
      if v_cat = 'contas_a_pagar' then
        select coalesce(sum(outstanding_balance), 0), count(*) into v_total, v_limit
          from public.personal_wallet_payables
         where owner_user_id = v_tok.owner_user_id
           and status in ('PENDING', 'PARTIAL', 'OVERDUE');
        select string_agg(
                 coalesce(to_char(due_date, 'DD/MM/YYYY'), 'sem vencimento') || ' | '
                 || coalesce(description, creditor_name) || ' | R$ '
                 || to_char(outstanding_balance, 'FM999G999G990D00')
                 || ' | ' || status, chr(10) order by due_date nulls last),
               string_agg(
                 coalesce(to_char(due_date, 'YYYY-MM-DD'), '') || ';'
                 || private.integration_csv_cell(coalesce(description, creditor_name)) || ';'
                 || private.integration_csv_cell(creditor_name) || ';'
                 || replace(to_char(outstanding_balance, 'FM999999990.00'), '.', ',') || ';' || status,
                 chr(10) order by due_date nulls last),
               count(*)
          into v_text, v_csv, v_days
          from (select * from public.personal_wallet_payables
                 where owner_user_id = v_tok.owner_user_id
                   and status in ('PENDING', 'PARTIAL', 'OVERDUE')
                 order by due_date nulls last limit 200) p;
        v_result := jsonb_build_object('ok', true, 'tipo', v_cat,
          'quantidade', v_limit, 'exibidos', v_days,
          'truncado', v_limit > v_days, 'total_aberto', v_total,
          'texto', 'Contas a pagar em aberto — CapitalFlow' || chr(10)
            || coalesce(v_text, 'Nenhuma conta em aberto.') || chr(10)
            || 'Total aberto: R$ ' || to_char(v_total, 'FM999G999G990D00')
            || case when v_limit > v_days then chr(10)
                 || 'AVISO: documento truncado — mostrando ' || v_days || ' de '
                 || v_limit || ' contas em aberto (o total aberto cobre todas).'
               else '' end,
          'csv', 'vencimento;descricao;credor;saldo_devedor;status' || chr(10) || coalesce(v_csv, '')
            || case when v_limit > v_days then chr(10)
                 || '# AVISO: documento truncado, mostrando ' || v_days || ' de '
                 || v_limit || ' contas em aberto.'
               else '' end);
      else
        v_json := v_json || private.integration_lancamentos(
          v_tok.owner_user_id, (v_json ->> 'inicio')::date, (v_json ->> 'fim')::date,
          private.integration_uuid_arg(v_args, 'conta_id', false),
          private.integration_uuid_arg(v_args, 'cartao_id', false),
          null, null, null, 500);
        select string_agg(
                 to_char((item ->> 'data')::date, 'DD/MM/YYYY') || ' | '
                 || (item ->> 'descricao') || ' | '
                 || case when (item ->> 'sinal')::int = 1 then '+ R$ '
                         when (item ->> 'sinal')::int = -1 then '- R$ ' else 'R$ ' end
                 || to_char((item ->> 'valor')::numeric, 'FM999G999G990D00')
                 || ' | ' || (item ->> 'categoria'), chr(10)
                 order by (item ->> 'data') desc),
               string_agg(
                 (item ->> 'data') || ';'
                 || private.integration_csv_cell(item ->> 'descricao') || ';'
                 || private.integration_csv_cell(item ->> 'categoria') || ';'
                 || (item ->> 'tipo') || ';'
                 || replace(to_char((item ->> 'sinal')::int * (item ->> 'valor')::numeric,
                      'FM999999990.00'), '.', ','),
                 chr(10) order by (item ->> 'data') desc)
          into v_text, v_csv
          from jsonb_array_elements(v_json -> 'lancamentos') item;
        if v_cat = 'resumo_mensal' then
          -- Categorias sobre TODO o filtro (por_categoria), nao so a pagina
          -- de lancamentos exibida: resumo nao subconta periodo grande.
          select string_agg(categoria || ': entradas R$ '
                   || to_char(entradas, 'FM999G999G990D00') || ' | saidas R$ '
                   || to_char(saidas, 'FM999G999G990D00'), chr(10) order by saidas desc),
                 'categoria;entradas;saidas' || chr(10) || coalesce(string_agg(
                   private.integration_csv_cell(categoria) || ';'
                   || replace(to_char(entradas, 'FM999999990.00'), '.', ',') || ';'
                   || replace(to_char(saidas, 'FM999999990.00'), '.', ','),
                   chr(10) order by saidas desc), '')
            into v_desc, v_csv
            from (select item ->> 'categoria' as categoria,
                         (item ->> 'entradas')::numeric as entradas,
                         (item ->> 'saidas')::numeric as saidas
                    from jsonb_array_elements(v_json -> 'por_categoria') item) g;
          v_text := 'Resumo por categoria de '
            || to_char((v_json ->> 'inicio')::date, 'DD/MM/YYYY') || ' a '
            || to_char((v_json ->> 'fim')::date, 'DD/MM/YYYY') || ' — CapitalFlow' || chr(10)
            || coalesce(v_desc, 'Sem lancamentos no periodo.') || chr(10)
            || 'Entradas: R$ ' || to_char((v_json ->> 'total_entradas')::numeric, 'FM999G999G990D00')
            || ' | Saidas: R$ ' || to_char((v_json ->> 'total_saidas')::numeric, 'FM999G999G990D00')
            || ' | Resultado: R$ ' || to_char(
                 (v_json ->> 'total_entradas')::numeric - (v_json ->> 'total_saidas')::numeric,
                 'FM999G999G990D00')
            || case when (v_json ->> 'total_pagamentos_fatura')::numeric > 0 then chr(10)
                 || 'Pagamentos de fatura no periodo: R$ '
                 || to_char((v_json ->> 'total_pagamentos_fatura')::numeric, 'FM999G999G990D00')
                 || ' (liquidacao das compras ja contadas nas saidas, sem dupla contagem).'
               else '' end;
        else
          v_text := 'Extrato de '
            || to_char((v_json ->> 'inicio')::date, 'DD/MM/YYYY') || ' a '
            || to_char((v_json ->> 'fim')::date, 'DD/MM/YYYY') || ' — CapitalFlow' || chr(10)
            || coalesce(v_text, 'Sem lancamentos no periodo.') || chr(10)
            || 'Entradas: R$ ' || to_char((v_json ->> 'total_entradas')::numeric, 'FM999G999G990D00')
            || ' | Saidas: R$ ' || to_char((v_json ->> 'total_saidas')::numeric, 'FM999G999G990D00')
            || case when (v_json ->> 'total_pagamentos_fatura')::numeric > 0 then chr(10)
                 || 'Pagamentos de fatura no periodo: R$ '
                 || to_char((v_json ->> 'total_pagamentos_fatura')::numeric, 'FM999G999G990D00')
                 || ' (liquidacao das compras ja contadas nas saidas, sem dupla contagem).'
               else '' end;
          v_csv := 'data;descricao;categoria;tipo;valor' || chr(10) || coalesce(v_csv, '');
        end if;
        if coalesce((v_json ->> 'truncado')::boolean, false) then
          v_text := v_text || chr(10)
            || 'AVISO: documento truncado — a lista mostra ' || (v_json ->> 'exibidos')
            || ' de ' || (v_json ->> 'quantidade')
            || ' lancamentos do periodo (totais e categorias cobrem o periodo inteiro). '
            || 'Reduza o periodo para ver todos.';
          v_csv := v_csv || chr(10)
            || '# AVISO: documento truncado, lista com ' || (v_json ->> 'exibidos')
            || ' de ' || (v_json ->> 'quantidade') || ' lancamentos do periodo.';
        end if;
        v_result := jsonb_build_object('ok', true, 'tipo', v_cat,
          'periodo', jsonb_build_object('inicio', v_json -> 'inicio', 'fim', v_json -> 'fim'),
          'quantidade', v_json -> 'quantidade',
          'exibidos', v_json -> 'exibidos',
          'truncado', v_json -> 'truncado',
          'total_entradas', v_json -> 'total_entradas',
          'total_saidas', v_json -> 'total_saidas',
          'total_pagamentos_fatura', v_json -> 'total_pagamentos_fatura',
          'nota_totais', 'O gasto conta na compra (conta ou cartao). Pagamento de fatura e liquidacao, nao novo gasto: fica fora de total_saidas e aparece em total_pagamentos_fatura.',
          'lancamentos', v_json -> 'lancamentos',
          'texto', v_text, 'csv', v_csv);
      end if;
      if lower(coalesce(v_args ->> 'formato', 'ambos')) = 'texto' then
        v_result := v_result - 'csv';
      elsif lower(coalesce(v_args ->> 'formato', 'ambos')) = 'csv' then
        v_result := v_result - 'texto';
      end if;

    elsif p_tool = 'desfazer_lancamento' then
      v_pending := private.integration_uuid_arg(v_args, 'id');
      if not exists (select 1 from public.integration_audit where token_id = v_tok.id and result_id = v_pending and ok
                      and tool in ('registrar_despesa', 'registrar_receita') and created_at > now() - interval '24 hours') then
        raise exception 'So e possivel desfazer lancamentos criados por esta conexao nas ultimas 24 horas.';
      end if;
      if exists (select 1 from public.personal_wallet_expenses where id = v_pending and owner_user_id = v_tok.owner_user_id and card_id is not null) then
        perform public.personal_wallet_cancel_expense_idempotent(v_pending, v_request);
      else
        perform public.personal_wallet_void_manual_operation(v_pending);
      end if;
      v_result := jsonb_build_object('ok', true, 'mensagem', 'Lancamento desfeito.');

    elsif p_tool = 'registrar_ocorrencia_admin' then
      if (select count(*) from public.integration_admin_reports
           where owner_user_id = v_tok.owner_user_id and created_at > now() - interval '1 hour') >= 10 then
        raise exception 'Limite de 10 ocorrencias por hora atingido.';
      end if;
      v_cat := upper(coalesce(nullif(btrim(v_args ->> 'categoria'), ''), 'INCONSISTENCIA_FINANCEIRA'));
      if v_cat not in ('INCONSISTENCIA_FINANCEIRA', 'ERRO_SISTEMA', 'BUG_INTERFACE', 'SUGESTAO') then
        raise exception 'Categoria invalida.';
      end if;
      v_sev := upper(coalesce(nullif(btrim(v_args ->> 'severidade'), ''), 'MEDIA'));
      if v_sev not in ('BAIXA', 'MEDIA', 'ALTA', 'CRITICA') then
        raise exception 'Severidade invalida.';
      end if;
      v_title := btrim(coalesce(v_args ->> 'titulo', ''));
      v_desc := btrim(coalesce(v_args ->> 'descricao', ''));
      if char_length(v_title) < 3 or char_length(v_title) > 160 then raise exception 'Titulo deve ter entre 3 e 160 caracteres.'; end if;
      if char_length(v_desc) < 5 or char_length(v_desc) > 2000 then raise exception 'Descricao deve ter entre 5 e 2000 caracteres.'; end if;
      v_ctx := coalesce(v_args -> 'contexto', '{}'::jsonb);
      if jsonb_typeof(v_ctx) <> 'object' or octet_length(v_ctx::text) > 4096 then
        raise exception 'Contexto deve ser um objeto JSON de ate 4 KB.';
      end if;
      insert into public.integration_admin_reports (
        owner_user_id, token_id, category, severity, title, description, context_json
      ) values (
        v_tok.owner_user_id, v_tok.id, v_cat, v_sev, v_title, v_desc, v_ctx
      ) returning id into v_report_id;
      v_result := jsonb_build_object('ok', true, 'id', v_report_id, 'mensagem', 'Ocorrencia registrada para analise do administrador.');

    elsif v_scope = 'write' then
      v_idem_chave := nullif(btrim(coalesce(v_args ->> 'chave_idempotencia', '')), '');
      if v_idem_chave is not null and p_tool in (
           'criar_conta', 'criar_cartao', 'criar_cliente',
           'criar_conta_a_pagar', 'criar_recorrencia') then
        -- Estas criacoes nao tem RPC idempotente propria: o replay com a
        -- mesma chave devolve o resultado original sem duplicar o cadastro.
        -- Trava consultiva por (token, ferramenta, chave) serializa retries
        -- simultaneos; escopo e o token (link pai, tambem via OAuth).
        perform pg_advisory_xact_lock(hashtextextended(
          v_tok.id::text || ':' || p_tool || ':' || v_idem_chave, 0));
        v_idem_args_hash := encode(sha256(convert_to(
          (v_args - 'chave_idempotencia')::text, 'UTF8')), 'hex');
        select result, args_hash into v_result, v_idem_stored_hash
          from public.integration_idempotency
         where token_id = v_tok.id and tool = p_tool
           and chave_hash = encode(sha256(convert_to(v_idem_chave, 'UTF8')), 'hex');
        if found then
          if v_idem_stored_hash <> v_idem_args_hash then
            raise exception 'chave_idempotencia ja usada com argumentos diferentes nesta ferramenta. Use uma chave nova para uma operacao nova.';
          end if;
          v_result := v_result || jsonb_build_object('replay_idempotente', true);
        else
          v_result := private.integration_execute(v_tok.owner_user_id, p_tool, v_args, v_request);
          delete from public.integration_idempotency
           where created_at < now() - interval '90 days';
          insert into public.integration_idempotency(token_id, tool, chave_hash, args_hash, result)
          values (v_tok.id, p_tool,
                  encode(sha256(convert_to(v_idem_chave, 'UTF8')), 'hex'),
                  v_idem_args_hash, v_result)
          on conflict (token_id, tool, chave_hash) do nothing;
        end if;
      else
        v_result := private.integration_execute(v_tok.owner_user_id, p_tool, v_args, v_request);
      end if;

    elsif v_scope = 'money' and ('money_direct' = any (v_scopes)) then
      -- Modo direto autorizado pelo dono: executa imediatamente pela RPC canônica e registra auditoria.
      v_result := private.integration_execute(v_tok.owner_user_id, p_tool, v_args, v_request);

    else
      -- Modo com aprovação no app (`money` sem `money_direct`).
      v_summary := private.integration_summarize(v_tok.owner_user_id, p_tool, v_args);
      insert into public.integration_pending_actions(owner_user_id, token_id, tool, args, summary, request_id)
      values (v_tok.owner_user_id, v_tok.id, p_tool, v_args, v_summary, v_request)
      on conflict do nothing
      returning id into v_pending;
      v_result := jsonb_build_object('ok', true, 'status', 'aguardando_aprovacao', 'pendente_id', v_pending, 'resumo', v_summary,
        'mensagem', 'Aguardando aprovacao no app CapitalFlow (Perfil > Integracoes) em ate 15 minutos.');
    end if;
  exception when others then
    v_msg := sqlerrm;
    insert into public.integration_audit(token_id, owner_user_id, tool, ok, message)
    values (v_tok.id, v_tok.owner_user_id, p_tool, false, left(v_msg, 300));
    return jsonb_build_object('ok', false, 'erro', v_msg);
  end;

  insert into public.integration_audit(token_id, owner_user_id, tool, ok, message, result_id)
  values (v_tok.id, v_tok.owner_user_id, p_tool, true, left(coalesce(v_result ->> 'mensagem', ''), 300), nullif(v_result ->> 'id', '')::uuid);
  return v_result;
end $$;

revoke all on function public.integration_call(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.integration_call(text, text, jsonb) to service_role;
revoke all on function private.integration_execute(uuid, text, jsonb, uuid)
  from public, anon, authenticated;
notify pgrst, 'reload schema';
