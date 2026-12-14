// OAuth 2.1 do conector MCP (sem dependências de Deno, testável em Node).
//
// Por que existe: o Gemini (app, "apps personalizados") só conecta em MCP
// remoto Streamable HTTP com OAuth + registro dinâmico de cliente (DCR,
// RFC 7591) e PKCE; ele não aceita o link pessoal cfk_ no caminho/Bearer que
// Claude e ChatGPT aceitam. Este módulo publica a descoberta (RFC 9728 +
// RFC 8414) e a página de consentimento; quem guarda clientes, códigos e
// tokens e confere escopos é o banco (migration
// 20261214180000_mcp_oauth_e_acesso_total.sql), sempre com escopos limitados
// aos do link pessoal que o dono colar na autorização. Token existente não
// ganha poder novo: o access token OAuth (cfo_) nasce de um link cfk_ e
// morre com ele.

export const OAUTH_SCOPES = ['read', 'write', 'money', 'money_direct', 'report_admin'] as const;
export type OAuthScope = (typeof OAUTH_SCOPES)[number];

/**
 * Escopos pré-marcados no consentimento. money_direct NUNCA vem pré-marcado
 * (nem quando o cliente pede): dinheiro sem aprovação no app é o dono quem
 * marca, deliberadamente, na página de consentimento.
 */
export const DEFAULT_OAUTH_SCOPES: OAuthScope[] = ['read', 'write', 'money', 'report_admin'];

export const SCOPE_LABELS: Record<OAuthScope, string> = {
  read: 'Consultar sua conta pessoal (saldos, faturas, clientes e contratos)',
  write: 'Criar e lançar (despesas, receitas, contas, cartões, recorrências, clientes e contratos)',
  money: 'Movimentar dinheiro pedindo sua aprovação no app (pagar, transferir, receber, efetivar agendamento e ajustar saldo)',
  money_direct: 'Movimentar dinheiro direto pelo chat, SEM aprovação no app — marque só se confiar neste assistente',
  report_admin: 'Reportar erros e inconsistências ao administrador',
};

export const isOAuthScope = (value: string): value is OAuthScope =>
  (OAUTH_SCOPES as readonly string[]).includes(value);

/** "read write" -> ['read','write']; escopo desconhecido é descartado aqui e barrado no banco. */
export function parseScopeParam(raw: string | null | undefined): OAuthScope[] {
  if (!raw) return [];
  const seen = new Set<OAuthScope>();
  for (const part of raw.split(/[\s,]+/)) {
    const scope = part.trim();
    if (isOAuthScope(scope)) seen.add(scope);
  }
  return [...seen];
}

/**
 * Base pública sempre https. Dentro da Edge Function, req.url chega como
 * http:// (o proxy do Supabase termina o TLS antes), então montar a base de
 * url.origin anunciava discovery/endpoints http:// — cliente OAuth sério
 * (Gemini) recusa ou não segue. Fora de loopback (dev local), http vira
 * https aqui, na origem, para nenhum endereço anunciado sair http.
 */
export function httpsBaseUrl(baseUrl: string): string {
  const base = baseUrl.replace(/\/$/, '');
  try {
    const url = new URL(base);
    const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
      || url.hostname === '[::1]';
    if (url.protocol === 'http:' && !loopback) url.protocol = 'https:';
    return url.toString().replace(/\/$/, '');
  } catch {
    return base;
  }
}

/** RFC 9728: o cliente MCP acha o servidor de autorização a partir daqui. */
export function protectedResourceMetadata(baseUrl: string) {
  const base = httpsBaseUrl(baseUrl);
  return {
    resource: base,
    authorization_servers: [base],
    scopes_supported: [...OAUTH_SCOPES],
    bearer_methods_supported: ['header'],
    resource_name: 'CapitalFlow',
  };
}

/** RFC 8414 (também servido como openid-configuration, que o Gemini tenta em seguida). */
export function authorizationServerMetadata(baseUrl: string) {
  const base = httpsBaseUrl(baseUrl);
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    revocation_endpoint: `${base}/oauth/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [...OAUTH_SCOPES],
    subject_types_supported: ['public'],
    id_token_signing_alg_values_supported: ['none'],
    authorization_response_iss_parameter_supported: true,
  };
}

/** Cabeçalho que dispara a descoberta OAuth num cliente MCP sem token (RFC 9728). */
export function wwwAuthenticate(baseUrl: string): string {
  const base = httpsBaseUrl(baseUrl);
  return `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource", scope="${DEFAULT_OAUTH_SCOPES.join(' ')}"`;
}

/**
 * Redirect URI aceitável no DCR/authorize: https sempre; http só em loopback
 * (clientes locais). Sem fragmento, sem credencial embutida. A conferência de
 * igualdade exata com o registrado acontece no banco.
 */
export function isValidRedirectUri(raw: string): boolean {
  if (!raw || raw.length > 2048) return false;
  let url: URL;
  try { url = new URL(raw); } catch { return false; }
  if (url.hash || url.username || url.password) return false;
  if (url.protocol === 'https:') return true;
  if (url.protocol === 'http:') {
    return url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
  }
  return false;
}

/** PKCE S256: base64url de 32 bytes (43 chars), só caracteres seguros. */
export const isValidCodeChallenge = (value: string): boolean =>
  /^[A-Za-z0-9\-_]{43,128}$/.test(value);

/** RFC 7636 §4.1: code_verifier de 43–128 chars do conjunto não reservado. */
export const isValidCodeVerifier = (value: string): boolean =>
  /^[A-Za-z0-9\-._~]{43,128}$/.test(value);

/**
 * Nome declarado pelo cliente no DCR: qualquer um pode registrar qualquer
 * nome, então ele é só um rótulo — sem controle/bidi, espaços colapsados e
 * teto curto (o banco sanitiza igual ao registrar; aqui é a exibição).
 */
export function sanitizeClientName(raw: string): string {
  const clean = raw
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .trim();
  return clean || 'Assistente de IA';
}

/**
 * O dono pode colar o link pessoal sozinho ou a URL inteira do prompt (o
 * cfk_ vem no caminho): extrai o link de dentro do texto colado.
 */
export function extractPersonalLink(raw: string): string {
  return /cfk_[0-9a-f]{64}/.exec(raw)?.[0] ?? raw.trim();
}

/**
 * Identidade da origem para o limite anti-spam do DCR: HMAC-SHA256 do IP
 * com segredo que já existe no servidor (a service role key da Edge
 * Function, sem secret novo de deploy). SHA-256 puro de IPv4 é reversível
 * por força bruta (2^32 candidatos); com HMAC, vazar a tabela de clientes
 * não revela os IPs. Sem IP ou sem segredo devolve null e o banco limita
 * todo mundo no balde comum 'sem-origem' (nunca ilimitado). Rotacionar a
 * chave muda os hashes e zera a janela de 1h do limite — aceitável.
 */
export async function originHashForRateLimit(
  ip: string, secret: string | undefined,
): Promise<string | null> {
  if (!ip || !secret) return null;
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign(
    'HMAC', key, new TextEncoder().encode(`capitalflow-dcr-origin:v1:${ip}`));
  const hex = [...new Uint8Array(signature)]
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  return `hmac1:${hex}`;
}

export const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export type AuthorizePageInput = {
  clientName: string;
  redirectHost: string;
  /** Escopos pedidos pelo cliente (ou o padrão); o dono pode desmarcar. */
  requestedScopes: OAuthScope[];
  error?: string;
  /** Campos OAuth devolvidos no POST (validados de novo no banco). */
  hidden: Record<string, string>;
};

/**
 * Página de consentimento: o dono cola o link pessoal (cfk_) criado em
 * Perfil > Conexões com IA e confirma os escopos. O link nunca é guardado;
 * o banco só emite código com escopos contidos nos do link.
 */
export function authorizePageHtml(input: AuthorizePageInput): string {
  const hidden = Object.entries(input.hidden)
    .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`)
    .join('\n      ');
  const scopes = OAUTH_SCOPES.map((scope) => `
        <label class="scope">
          <input type="checkbox" name="scope" value="${scope}"${input.requestedScopes.includes(scope) ? ' checked' : ''}>
          <span>${escapeHtml(SCOPE_LABELS[scope])}</span>
        </label>`).join('');
  const error = input.error ? `<p class="error" role="alert">${escapeHtml(input.error)}</p>` : '';
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Autorizar conexão — CapitalFlow</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 0; background: #0b1220; color: #e2e8f0;
    display: flex; justify-content: center; padding: 24px 16px; }
  main { width: 100%; max-width: 460px; background: #111a2e; border: 1px solid #1e293b;
    border-radius: 16px; padding: 24px; box-sizing: border-box; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  p { font-size: 14px; line-height: 1.5; color: #cbd5e1; }
  .error { background: rgba(220,38,38,.15); border: 1px solid rgba(220,38,38,.5);
    border-radius: 10px; padding: 10px 12px; color: #fecaca; }
  label.field { display: block; font-size: 13px; margin: 16px 0 6px; color: #94a3b8; }
  input[type="password"] { width: 100%; box-sizing: border-box; padding: 12px; border-radius: 10px;
    border: 1px solid #334155; background: #0b1220; color: #f1f5f9; font-size: 14px; }
  .scope { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; margin-top: 8px;
    border: 1px solid #1e293b; border-radius: 10px; font-size: 14px; cursor: pointer; }
  .scope input { margin-top: 2px; }
  button { width: 100%; margin-top: 20px; padding: 13px; border: 0; border-radius: 10px;
    background: #2563eb; color: #fff; font-size: 15px; font-weight: 600; cursor: pointer; }
  .hint { font-size: 12px; color: #94a3b8; }
</style>
</head>
<body>
<main>
  <h1>Autorizar conexão com o CapitalFlow</h1>
  <p>Um aplicativo que se apresenta como <strong>“${escapeHtml(sanitizeClientName(input.clientName))}”</strong>
     quer acessar a sua conta pessoal e, ao terminar, volta para
     <strong>${escapeHtml(input.redirectHost)}</strong>.</p>
  <p class="hint">Esse nome é declarado pelo próprio aplicativo e não é verificado pelo
     CapitalFlow: confira o endereço de retorno acima antes de autorizar.</p>
  ${error}
  <form method="post" autocomplete="off">
      ${hidden}
    <label class="field" for="link">Cole o seu link pessoal ou a URL inteira do prompt (criado no app em Perfil &gt; Conexões com IA)</label>
    <input id="link" name="link_pessoal" type="password" required spellcheck="false"
      placeholder="cfk_... ou a URL completa do prompt" autocomplete="off">
    <p class="hint">O link só prova que a conta é sua e limita as permissões abaixo às que ele já tem.
       Ele não fica guardado. Revogar o link no app corta esta conexão na hora.</p>
    <p class="hint" style="margin-top:16px">Permissões desta conexão:</p>
    ${scopes}
    <button type="submit">Autorizar</button>
    <p class="hint">Se você não pediu esta conexão, feche esta página sem autorizar.</p>
  </form>
</main>
</body>
</html>`;
}
