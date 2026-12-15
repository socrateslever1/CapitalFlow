import { createClient } from "https://esm.sh/@supabase/supabase-js@2.110.7";
import {
  extractToken, handleRpc, openApiDocument, TOOLS, isRecord, readJsonBounded, readTextBounded,
} from "./protocol.ts";
import {
  authorizationServerMetadata, authorizePageHtml, DEFAULT_OAUTH_SCOPES, extractPersonalLink,
  httpsBaseUrl, isOAuthScope, isValidCodeChallenge, isValidRedirectUri, originHashForRateLimit, parseScopeParam,
  protectedResourceMetadata, sanitizeClientName, wwwAuthenticate,
} from "./oauth.ts";

const MAX_BODY_BYTES = 128 * 1024;
const FUNCTION_NAME = "capitalflow-mcp";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, mcp-protocol-version, mcp-session-id, accept",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Expose-Headers": "www-authenticate",
};
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, ...extra, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } });

type RpcOutcome = { ok: boolean; [key: string]: unknown };
const callDb = async (fn: string, args: Record<string, unknown>): Promise<RpcOutcome> => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { ok: false, erro: "Não foi possível concluir agora. Tente novamente em instantes." };
  return data as RpcOutcome;
};

/** Erro OAuth (RFC 6749 §5.2) a partir do retorno das RPCs integration_oauth_*. */
const oauthError = (outcome: RpcOutcome) => json({
  error: typeof outcome.error === "string" ? outcome.error : "server_error",
  error_description: typeof outcome.error_description === "string"
    ? outcome.error_description : "Não foi possível concluir agora.",
}, outcome.error === "invalid_client" ? 401 : 400);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const url = new URL(req.url);
  // Caminho depois do nome da função: /capitalflow-mcp/<resto>
  const rest = url.pathname.split(`/${FUNCTION_NAME}`).slice(1).join("") || "/";
  // req.url chega http:// atrás do proxy do Supabase (TLS termina antes):
  // a base anunciada (discovery, resource_metadata, endpoints, iss, OpenAPI)
  // é sempre https fora de loopback — ver httpsBaseUrl em oauth.ts.
  const base = httpsBaseUrl(`${url.origin}/functions/v1/${FUNCTION_NAME}`);
  const token = extractToken(url.pathname, req.headers.get("authorization"));

  // --- Descoberta OAuth (Gemini e clientes MCP com OAuth) ---
  // A raiz do domínio supabase.co não é nossa: os metadados vivem sob o caminho
  // da função e o 401 aponta para eles via WWW-Authenticate (RFC 9728).
  if (req.method === "GET" && rest.startsWith("/.well-known/oauth-protected-resource")) {
    return json(protectedResourceMetadata(base));
  }
  if (req.method === "GET" && (rest.startsWith("/.well-known/oauth-authorization-server")
      || rest.startsWith("/.well-known/openid-configuration"))) {
    return json(authorizationServerMetadata(base));
  }
  if (req.method === "GET" && rest.startsWith("/openapi.json")) {
    return json(openApiDocument(base));
  }

  // --- Registro dinâmico de cliente (DCR, RFC 7591): cliente público + PKCE ---
  if (req.method === "POST" && rest === "/oauth/register") {
    const body = await readJsonBounded(req, MAX_BODY_BYTES);
    if (!body.ok || !isRecord(body.value)) return json({ error: "invalid_client_metadata" }, 400);
    const redirectUris = Array.isArray(body.value.redirect_uris)
      ? body.value.redirect_uris.filter((u): u is string => typeof u === "string") : [];
    if (!redirectUris.length || redirectUris.length > 10 || !redirectUris.every(isValidRedirectUri)) {
      return json({ error: "invalid_redirect_uri",
        error_description: "Informe de 1 a 10 redirect_uris https (http só em localhost), sem fragmento." }, 400);
    }
    // Origem do registro para o limite anti-spam do DCR: HMAC do IP com a
    // service role key (já presente no ambiente; SHA-256 puro de IPv4
    // seria reversível). Sobrescreve qualquer _origin_hash do cliente;
    // sem IP vai null e o banco limita no balde comum 'sem-origem'.
    const hops = (req.headers.get("x-forwarded-for") ?? "").split(",")
      .map((hop) => hop.trim()).filter(Boolean);
    const originIp = req.headers.get("cf-connecting-ip") || hops[hops.length - 1] || "";
    const originHash = await originHashForRateLimit(
      originIp, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
    const outcome = await callDb("integration_oauth_register",
      { p_metadata: { ...body.value, _origin_hash: originHash } });
    if (!outcome.ok) return oauthError(outcome);
    return json(outcome.client, 201);
  }

  // --- Autorização: consentimento do dono colando o link pessoal ---
  if (rest === "/oauth/authorize" && (req.method === "GET" || req.method === "POST")) {
    let params = url.searchParams;
    if (req.method === "POST") {
      const text = await readTextBounded(req, MAX_BODY_BYTES);
      params = new URLSearchParams(text.ok ? text.value : "");
    }
    const clientId = params.get("client_id") ?? "";
    const redirectUri = params.get("redirect_uri") ?? "";
    const state = params.get("state") ?? "";
    const codeChallenge = params.get("code_challenge") ?? "";
    const resource = params.get("resource") ?? "";
    const requested = req.method === "POST"
      ? params.getAll("scope").filter(isOAuthScope)
      : parseScopeParam(params.get("scope"));
    // money_direct nunca vem pré-marcado, nem se o cliente pedir: dinheiro
    // sem aprovação é o dono quem marca. No POST com erro, a página volta
    // com exatamente o que ele marcou.
    const scopes = req.method === "POST"
      ? requested
      : (requested.length ? requested : DEFAULT_OAUTH_SCOPES)
          .filter((scope) => scope !== "money_direct");
    // Sem campo oculto de escopo: quem manda são os checkboxes do consentimento.
    const hidden = { client_id: clientId, redirect_uri: redirectUri, state,
      code_challenge: codeChallenge, code_challenge_method: "S256",
      response_type: "code", resource };
    const renderError = (message: string, clientName = "Um assistente de IA") => new Response(
      authorizePageHtml({ clientName, redirectHost: safeHost(redirectUri),
        requestedScopes: scopes, error: message, hidden }),
      { status: 400, headers: { ...cors, "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
        "x-frame-options": "DENY", "referrer-policy": "no-referrer" } });

    if (params.get("response_type") !== "code" || !isValidRedirectUri(redirectUri)
        || params.get("code_challenge_method") !== "S256" || !isValidCodeChallenge(codeChallenge)) {
      return renderError("Pedido de autorização inválido (response_type, redirect_uri ou PKCE S256 ausentes).");
    }
    const client = await callDb("integration_oauth_client_info", { p_client_id: clientId });
    if (!client.ok) return renderError("Cliente desconhecido. Registre o conector de novo no assistente.");
    const clientName = sanitizeClientName(
      typeof client.client_name === "string" ? client.client_name : "");
    const registered = Array.isArray(client.redirect_uris) ? client.redirect_uris : [];
    if (!registered.includes(redirectUri)) {
      return renderError("O endereço de retorno não é o registrado para este cliente.", clientName);
    }
    if (req.method === "GET") {
      return new Response(authorizePageHtml({ clientName, redirectHost: safeHost(redirectUri),
        requestedScopes: scopes, hidden }),
        { status: 200, headers: { ...cors, "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
          "x-frame-options": "DENY", "referrer-policy": "no-referrer" } });
    }
    const chosen = params.getAll("scope").filter(isOAuthScope);
    const outcome = await callDb("integration_oauth_authorize", {
      p_client_id: clientId,
      p_link_token: extractPersonalLink(params.get("link_pessoal") ?? ""),
      p_redirect_uri: redirectUri,
      p_scopes: chosen,
      p_code_challenge: codeChallenge,
      p_resource: resource || null,
    });
    if (!outcome.ok || typeof outcome.code !== "string") {
      return renderError(typeof outcome.error_description === "string"
        ? outcome.error_description : "Não foi possível autorizar. Confira o link e tente de novo.", clientName);
    }
    const target = new URL(redirectUri);
    target.searchParams.set("code", outcome.code);
    if (state) target.searchParams.set("state", state);
    target.searchParams.set("iss", base);
    return new Response(null, { status: 302, headers: { ...cors, location: target.toString(),
      "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  }

  // --- Token (authorization_code + PKCE, refresh_token) e revogação ---
  if (req.method === "POST" && (rest === "/oauth/token" || rest === "/oauth/revoke")) {
    const text = await readTextBounded(req, MAX_BODY_BYTES);
    if (!text.ok) return json({ error: "invalid_request" }, 400);
    const form = parseFormOrJson(text.value, req.headers.get("content-type") ?? "");
    // Cliente confidencial pode mandar o client_id no Basic (sem segredo aqui).
    if (!form.client_id) {
      const basic = /^Basic\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
      if (basic) {
        try { form.client_id = atob(basic).split(":")[0] ?? ""; } catch { /* ignora */ }
      }
    }
    if (rest === "/oauth/revoke") {
      await callDb("integration_oauth_revoke", { p_token: form.token ?? "" });
      return json({});
    }
    const outcome = await callDb("integration_oauth_token", { p_params: form });
    if (!outcome.ok) return oauthError(outcome);
    const { ok: _ok, ...tokenResponse } = outcome;
    return json(tokenResponse);
  }

  if (req.method === "GET") {
    // Sem token, o 401 com WWW-Authenticate dispara a descoberta OAuth do
    // cliente MCP. Com token, este servidor não abre fluxo SSE (permitido).
    if (!token) return json({ erro: "Autenticação necessária." }, 401,
      { "www-authenticate": wwwAuthenticate(base) });
    return new Response(null, { status: 405, headers: { ...cors, allow: "POST, OPTIONS" } });
  }
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);
  if (!token) {
    return json({ jsonrpc: "2.0", id: null,
      error: { code: -32001, message: "Autenticação necessária: use o link pessoal ou o fluxo OAuth." } },
      401, { "www-authenticate": wwwAuthenticate(base) });
  }

  const callTool = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await supabase.rpc("integration_call", { p_token: token, p_tool: name, p_args: args });
    if (error) return { ok: false, erro: "Não foi possível concluir agora. Tente novamente em instantes." };
    return data as { ok: boolean; [key: string]: unknown };
  };

  const body = await readJsonBounded(req, MAX_BODY_BYTES);
  if (!body.ok) return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Corpo inválido ou grande demais." } }, 400);

  // REST para GPTs personalizados: POST /tools/<nome>
  const toolRoute = /^\/tools\/([a-z_]+)\/?$/.exec(rest);
  if (toolRoute) {
    if (!TOOLS.some((tool) => tool.name === toolRoute[1])) return json({ erro: "Ferramenta desconhecida." }, 404);
    if (!isRecord(body.value)) return json({ erro: "Argumentos inválidos." }, 400);
    const outcome = await callTool(toolRoute[1], body.value);
    const invalidLink = !outcome.ok && /link invalido|revogado|expirado/i.test(String(outcome.erro ?? ""));
    return json(outcome, invalidLink ? 401 : 200,
      invalidLink ? { "www-authenticate": wwwAuthenticate(base) } : {});
  }

  // MCP: JSON-RPC (uma mensagem ou lote)
  const messages = Array.isArray(body.value) ? body.value : [body.value];
  // Preserve legacy batch support without launching unbounded parallel writes.
  if (!messages.length || messages.length > 32)
    return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Lote inválido." } }, 400);
  const replies: unknown[] = [];
  for (const message of messages) {
    const reply = await handleRpc(message, callTool);
    if (reply !== null) replies.push(reply);
  }
  if (!replies.length) return new Response(null, { status: 202, headers: cors });
  return json(Array.isArray(body.value) ? replies : replies[0]);
});

function safeHost(raw: string): string {
  try { return new URL(raw).host; } catch { return "endereço inválido"; }
}

/** Token endpoint aceita form-urlencoded (padrão OAuth) e JSON (alguns clientes). */
function parseFormOrJson(text: string, contentType: string): Record<string, string> {
  if (contentType.includes("application/json")) {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      return Object.fromEntries(Object.entries(parsed)
        .filter(([, v]) => typeof v === "string" || typeof v === "number")
        .map(([k, v]) => [k, String(v)]));
    } catch { return {}; }
  }
  return Object.fromEntries(new URLSearchParams(text).entries());
}
