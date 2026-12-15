import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import {
  extractToken, handleRpc, openApiDocument, SERVER_INSTRUCTIONS, TOOLS,
} from '../../supabase/functions/capitalflow-mcp/protocol';
import {
  authorizationServerMetadata, authorizePageHtml, DEFAULT_OAUTH_SCOPES,
  extractPersonalLink, httpsBaseUrl, isValidCodeVerifier, isValidRedirectUri, originHashForRateLimit,
  parseScopeParam, protectedResourceMetadata, sanitizeClientName, wwwAuthenticate,
} from '../../supabase/functions/capitalflow-mcp/oauth';

const BASE = 'https://exemplo.supabase.co/functions/v1/capitalflow-mcp';
const CFK = `cfk_${'a'.repeat(64)}`;
const CFO = `cfo_${'b'.repeat(64)}`;

test('initialize devolve instructions ricas em pt-BR e negocia a versão', async () => {
  const reply = await handleRpc(
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    async () => ({ ok: true }),
  ) as { result: { protocolVersion: string; instructions: string } };
  assert.equal(reply.result.protocolVersion, '2025-06-18');
  for (const trecho of ['MELHOR MODALIDADE', 'simular_modalidades', 'chave_idempotencia',
    'confirmar=true', 'gerar_documento_carteira', 'aguardando_aprovacao', 'rotativo']) {
    assert.ok(reply.result.instructions.includes(trecho), `instructions sem: ${trecho}`);
  }
  assert.equal(SERVER_INSTRUCTIONS, reply.result.instructions);
});

test('tools/list: 48 ferramentas, annotations fiéis e idempotência nas escritas', async () => {
  const reply = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' },
    async () => ({ ok: true })) as { result: { tools: Array<Record<string, any>> } };
  const tools = reply.result.tools;
  assert.equal(tools.length, 48);
  const byName = new Map(tools.map((t) => [t.name, t]));
  for (const nome of ['extrato', 'listar_categorias', 'detalhar_fatura', 'proximos_vencimentos',
    'simular_modalidades', 'gerar_documento_carteira', 'editar_lancamento', 'excluir_lancamento',
    'criar_conta', 'editar_conta', 'ajustar_saldo_conta', 'arquivar_conta', 'criar_cartao',
    'editar_cartao', 'arquivar_cartao', 'cancelar_conta_a_pagar', 'criar_recorrencia',
    'editar_recorrencia', 'ativar_pausar_recorrencia', 'gerar_vencimentos_recorrencias',
    'cancelar_agendamento', 'efetivar_agendamento']) {
    assert.ok(byName.has(nome), `ferramenta ausente: ${nome}`);
  }
  // Negócio sem ampliação: nenhuma escrita nova de cliente/contrato além das existentes.
  assert.equal(byName.get('simular_modalidades').annotations.readOnlyHint, true);
  assert.equal(byName.get('excluir_lancamento').annotations.destructiveHint, true);
  assert.equal(byName.get('arquivar_cartao').annotations.destructiveHint, true);
  assert.equal(byName.get('registrar_despesa').annotations.destructiveHint, false);
  assert.equal(byName.get('editar_lancamento').annotations.idempotentHint, true);
  for (const tool of tools) {
    assert.ok(tool.description.length > 30, `descrição curta: ${tool.name}`);
    if (!tool.annotations.readOnlyHint) {
      assert.ok(tool.inputSchema.properties.chave_idempotencia,
        `escrita sem chave_idempotencia: ${tool.name}`);
    }
    if (tool.annotations.destructiveHint) {
      assert.ok(tool.inputSchema.required.includes('confirmar'),
        `destrutiva sem confirmar obrigatório: ${tool.name}`);
    }
  }
  // OpenAPI (GPTs) acompanha o mesmo conjunto.
  assert.equal(Object.keys(openApiDocument(BASE).paths).length, 48);
});

test('tools/call devolve structuredContent e marca erro', async () => {
  const ok = await handleRpc(
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'extrato', arguments: {} } },
    async () => ({ ok: true, quantidade: 2 }),
  ) as { result: Record<string, any> };
  assert.deepEqual(ok.result.structuredContent, { ok: true, quantidade: 2 });
  assert.equal(ok.result.isError, undefined);
  const erro = await handleRpc(
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'extrato', arguments: {} } },
    async () => ({ ok: false, erro: 'sem permissão' }),
  ) as { result: Record<string, any> };
  assert.equal(erro.result.isError, true);
  // Notificação nunca dispara ferramenta.
  let chamou = false;
  const notif = await handleRpc(
    { jsonrpc: '2.0', method: 'tools/call', params: { name: 'transferir', arguments: {} } },
    async () => { chamou = true; return { ok: true }; },
  );
  assert.equal(notif, null);
  assert.equal(chamou, false);
});

test('token: link cfk_ no caminho/Bearer e OAuth cfo_ só no Bearer', () => {
  assert.equal(extractToken(`/functions/v1/capitalflow-mcp/${CFK}`, null), CFK);
  assert.equal(extractToken('/functions/v1/capitalflow-mcp', `Bearer ${CFK}`), CFK);
  assert.equal(extractToken('/functions/v1/capitalflow-mcp', `Bearer ${CFO}`), CFO);
  assert.equal(extractToken(`/functions/v1/capitalflow-mcp/${CFO}`, null), null);
  assert.equal(extractToken('/functions/v1/capitalflow-mcp', 'Bearer qualquer'), null);
  assert.equal(extractToken('/functions/v1/capitalflow-mcp', null), null);
});

test('descoberta OAuth: metadados RFC 9728/8414 e WWW-Authenticate', () => {
  const resource = protectedResourceMetadata(BASE);
  assert.equal(resource.resource, BASE);
  assert.deepEqual(resource.authorization_servers, [BASE]);
  assert.ok(resource.scopes_supported.includes('money_direct'));
  const as = authorizationServerMetadata(BASE);
  assert.equal(as.issuer, BASE);
  assert.equal(as.authorization_endpoint, `${BASE}/oauth/authorize`);
  assert.equal(as.token_endpoint, `${BASE}/oauth/token`);
  assert.equal(as.registration_endpoint, `${BASE}/oauth/register`);
  assert.deepEqual(as.response_types_supported, ['code']);
  assert.deepEqual(as.code_challenge_methods_supported, ['S256']);
  assert.ok(as.grant_types_supported.includes('refresh_token'));
  const header = wwwAuthenticate(BASE);
  assert.ok(header.includes(`resource_metadata="${BASE}/.well-known/oauth-protected-resource"`));
  // money_direct nunca é sugerido/pré-marcado: padrão é dinheiro com aprovação.
  assert.ok(header.includes('scope="read write money report_admin"'));
  assert.ok(!DEFAULT_OAUTH_SCOPES.includes('money_direct'));
});

test('discovery sempre https: base http do proxy vira https em tudo que é anunciado', () => {
  // Regressão pós-deploy (Gemini, 14/12/2026): req.url chega http:// atrás do
  // proxy do Supabase e o discovery anunciava http://. Nenhum endereço
  // anunciado pode sair http fora de loopback.
  const HTTP_BASE = 'http://exemplo.supabase.co/functions/v1/capitalflow-mcp';
  assert.equal(httpsBaseUrl(HTTP_BASE), BASE);
  assert.equal(httpsBaseUrl(BASE), BASE);
  assert.equal(httpsBaseUrl(`${BASE}/`), BASE);
  assert.equal(httpsBaseUrl('http://localhost:54321/functions/v1/capitalflow-mcp'),
    'http://localhost:54321/functions/v1/capitalflow-mcp');
  const resource = protectedResourceMetadata(HTTP_BASE);
  assert.equal(resource.resource, BASE);
  assert.deepEqual(resource.authorization_servers, [BASE]);
  const as = authorizationServerMetadata(HTTP_BASE);
  for (const campo of ['issuer', 'authorization_endpoint', 'token_endpoint',
    'registration_endpoint', 'revocation_endpoint'] as const) {
    assert.ok(as[campo].startsWith('https://'), `${campo} http: ${as[campo]}`);
  }
  assert.ok(wwwAuthenticate(HTTP_BASE)
    .includes(`resource_metadata="${BASE}/.well-known/oauth-protected-resource"`));
  assert.ok(!JSON.stringify([resource, as]).includes('http://'));
});

test('redirect URI e escopos: https ou loopback, sem fragmento', () => {
  assert.equal(isValidRedirectUri('https://oauth-redirect.googleusercontent.com/r/abc'), true);
  assert.equal(isValidRedirectUri('http://localhost:7777/callback'), true);
  assert.equal(isValidRedirectUri('http://127.0.0.1:8080/cb'), true);
  assert.equal(isValidRedirectUri('http://exemplo.com/cb'), false);
  assert.equal(isValidRedirectUri('https://exemplo.com/cb#frag'), false);
  assert.equal(isValidRedirectUri('https://user:pass@exemplo.com/cb'), false);
  assert.equal(isValidRedirectUri('javascript:alert(1)'), false);
  assert.deepEqual(parseScopeParam('read write invalido read'), ['read', 'write']);
  assert.deepEqual(parseScopeParam(null), []);
});

test('página de consentimento escapa HTML e pré-marca escopos pedidos', () => {
  const html = authorizePageHtml({
    clientName: '<script>alert(1)</script>',
    redirectHost: 'oauth-redirect.googleusercontent.com',
    requestedScopes: ['read', 'write'],
    error: 'Link <b>inválido</b>',
    hidden: { client_id: 'cfc_x', state: '"><svg' },
  });
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('"><svg'));
  assert.ok(html.includes('value="read" checked'));
  assert.ok(!html.includes('value="money_direct" checked'));
  assert.ok(html.includes('name="link_pessoal"'));
  // Nome do cliente é declarado e não verificado: a página diz isso.
  assert.ok(html.includes('declarado pelo próprio aplicativo'));
  assert.ok(html.includes('URL inteira do prompt'));
  assert.ok(TOOLS.length === 48);
});

test('P3: verifier PKCE, nome declarado sanitizado e link colado como URL', () => {
  assert.equal(isValidCodeVerifier('a'.repeat(43)), true);
  assert.equal(isValidCodeVerifier('a'.repeat(42)), false);
  assert.equal(isValidCodeVerifier('a'.repeat(129)), false);
  assert.equal(isValidCodeVerifier(`${'a'.repeat(42)}!`), false);
  assert.equal(isValidCodeVerifier('Ab-._~'.repeat(8)), true);
  assert.equal(sanitizeClientName('  Gemini\u0007\u202e   Oficial  '), 'Gemini Oficial');
  assert.equal(sanitizeClientName('x'.repeat(200)).length, 60);
  assert.equal(sanitizeClientName('\u0000\u200b'), 'Assistente de IA');
  assert.equal(extractPersonalLink(`https://exemplo.supabase.co/functions/v1/capitalflow-mcp/${CFK}`), CFK);
  assert.equal(extractPersonalLink(`  ${CFK}  `), CFK);
});

test('P2: editar_cartao expõe CANCELED com confirmar e dinheiro exige aprovação/direto', () => {
  const byName = new Map(TOOLS.map((t) => [t.name, t]));
  const editar = byName.get('editar_cartao')!;
  assert.deepEqual(
    (editar.inputSchema.properties as any).situacao.enum, ['ACTIVE', 'BLOCKED', 'CANCELED']);
  assert.ok((editar.inputSchema.properties as any).confirmar);
  assert.match(editar.description, /confirmar=true/);
  for (const nome of ['efetivar_agendamento', 'ajustar_saldo_conta']) {
    assert.equal(byName.get(nome)!.needsApproval, true, nome);
    assert.match(byName.get(nome)!.description, /permissão de dinheiro/);
  }
  for (const nome of ['criar_conta', 'criar_cartao', 'criar_cliente',
    'criar_conta_a_pagar', 'criar_recorrencia']) {
    assert.match(byName.get(nome)!.description, /chave_idempotencia/, nome);
  }
  assert.match(byName.get('extrato')!.description, /total_pagamentos_fatura/);
});

test('origem do DCR: HMAC com segredo do servidor, nunca SHA-256 puro do IP', async () => {
  const ip = '203.0.113.7';
  const hash = await originHashForRateLimit(ip, 'segredo-do-servidor');
  assert.match(hash!, /^hmac1:[0-9a-f]{64}$/);
  // Determinístico p/ o rate limit, mas não é o SHA-256 reversível do IPv4
  // nem sobrevive à troca do segredo.
  assert.equal(hash, await originHashForRateLimit(ip, 'segredo-do-servidor'));
  assert.notEqual(hash, createHash('sha256').update(ip).digest('hex'));
  assert.notEqual(hash, await originHashForRateLimit(ip, 'outro-segredo'));
  assert.notEqual(hash, await originHashForRateLimit('203.0.113.8', 'segredo-do-servidor'));
  // Sem IP ou sem segredo: null — o banco limita no balde 'sem-origem'.
  assert.equal(await originHashForRateLimit('', 'segredo-do-servidor'), null);
  assert.equal(await originHashForRateLimit(ip, undefined), null);
});
