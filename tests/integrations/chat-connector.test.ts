import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { TOOLS, handleRpc, extractToken, openApiDocument, type ToolCaller } from '../../supabase/functions/capitalflow-mcp/protocol';

const TOKEN = 'cfk_' + 'a1'.repeat(32);
const echo: ToolCaller = async (name, args) => ({ ok: true, chamada: name, args });

test('MCP: initialize negocia a versão e anuncia só ferramentas', async () => {
  const reply = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, echo) as any;
  assert.equal(reply.result.protocolVersion, '2025-03-26');
  assert.deepEqual(Object.keys(reply.result.capabilities), ['tools']);
  assert.match(reply.result.instructions, /aprovar no app CapitalFlow/);
  const fallback = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, echo) as any;
  assert.equal(fallback.result.protocolVersion, '2025-06-18');
});

test('MCP: notificações não geram resposta e métodos desconhecidos viram erro', async () => {
  assert.equal(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, echo), null);
  assert.equal(await handleRpc({ jsonrpc: '2.0', id: 3, method: 'ping' }, echo) !== null, true);
  const unknown = await handleRpc({ jsonrpc: '2.0', id: 4, method: 'resources/list' }, echo) as any;
  assert.equal(unknown.error.code, -32601);
  const bad = await handleRpc({ id: 5 }, echo) as any;
  assert.equal(bad.error.code, -32600);
});

test('MCP: tools/list traz as 11 ferramentas com esquema e marcação de somente leitura', async () => {
  const reply = await handleRpc({ jsonrpc: '2.0', id: 6, method: 'tools/list' }, echo) as any;
  const tools = reply.result.tools as any[];
  assert.equal(tools.length, 11);
  assert.deepEqual(tools.filter(t => t.annotations.readOnlyHint).map(t => t.name).sort(),
    ['listar_cartoes', 'listar_contas', 'listar_contas_a_pagar', 'resumo_carteira', 'ultimos_lancamentos']);
  for (const tool of tools) {
    assert.equal(tool.inputSchema.type, 'object');
    assert.equal(tool.annotations.destructiveHint, false);
    assert.match(tool.description, /[áàãâéêíóôõúç]|[a-z]/);
  }
  for (const name of ['pagar_fatura', 'transferir', 'pagar_conta']) {
    assert.match(TOOLS.find(t => t.name === name)!.description, /aprovar no app CapitalFlow/);
    assert.equal(TOOLS.find(t => t.name === name)!.needsApproval, true);
  }
});

test('MCP: tools/call repassa nome e argumentos e marca erro quando a ferramenta falha', async () => {
  const ok = await handleRpc({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'registrar_despesa', arguments: { descricao: 'Mercado', valor: 10 } } }, echo) as any;
  assert.equal(ok.result.structuredContent.chamada, 'registrar_despesa');
  assert.equal(ok.result.isError, undefined);
  const failing: ToolCaller = async () => ({ ok: false, erro: 'Saldo insuficiente na conta de origem.' });
  const bad = await handleRpc({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'transferir', arguments: {} } }, failing) as any;
  assert.equal(bad.result.isError, true);
  assert.match(bad.result.content[0].text, /Saldo insuficiente/);
  const unknown = await handleRpc({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'apagar_tudo', arguments: {} } }, echo) as any;
  assert.equal(unknown.error.code, -32602);
});

test('link pessoal: vem do caminho ou do cabeçalho Bearer, e só no formato cfk_ + 64 hex', () => {
  assert.equal(extractToken(`/functions/v1/capitalflow-mcp/${TOKEN}`, null), TOKEN);
  assert.equal(extractToken(`/functions/v1/capitalflow-mcp/tools/listar_contas`, `Bearer ${TOKEN}`), TOKEN);
  assert.equal(extractToken('/functions/v1/capitalflow-mcp', null), null);
  assert.equal(extractToken('/capitalflow-mcp/cfk_curto', null), null);
  assert.equal(extractToken('/capitalflow-mcp', 'Bearer nao-e-link'), null);
  assert.equal(extractToken('/capitalflow-mcp', `Basic ${TOKEN}`), null);
});

test('OpenAPI para GPTs: uma rota POST por ferramenta, autenticação Bearer e ações com efeito marcadas', () => {
  const doc = openApiDocument('https://exemplo.test/functions/v1/capitalflow-mcp') as any;
  assert.equal(doc.openapi, '3.1.0');
  assert.deepEqual(Object.keys(doc.paths).sort(), TOOLS.map(t => `/tools/${t.name}`).sort());
  assert.equal(doc.components.securitySchemes.bearerAuth.scheme, 'bearer');
  assert.equal(doc.paths['/tools/listar_contas'].post['x-openai-isConsequential'], false);
  assert.equal(doc.paths['/tools/registrar_despesa'].post['x-openai-isConsequential'], true);
  assert.equal(doc.paths['/tools/pagar_fatura'].post.operationId, 'pagar_fatura');
});

test('função de borda: sem segredo no código, limite de corpo, JWT desligado só nela e acesso via service role', () => {
  const source = fs.readFileSync('supabase/functions/capitalflow-mcp/index.ts', 'utf8');
  const config = fs.readFileSync('supabase/config.toml', 'utf8');
  assert.match(source, /MAX_BODY_BYTES = 16 \* 1024/);
  assert.match(source, /rpc\("integration_call"/);
  assert.doesNotMatch(source, /console\.(log|info|error)/);                       // nunca registrar link nem argumentos
  assert.match(config, /\[functions\.capitalflow-mcp\]\s*[^\[]*verify_jwt = false/);
  assert.equal((config.match(/verify_jwt = false/g) || []).length, 1);
});

test('tela: rota própria, entrada pelo Perfil, textos sem termos técnicos e sem mexer no menu rápido', () => {
  const routes = fs.readFileSync('features/wallet/routes.tsx', 'utf8');
  const profile = fs.readFileSync('pages/ProfilePage.tsx', 'utf8');
  const page = fs.readFileSync('features/wallet/pages/WalletIntegrationsPage.tsx', 'utf8');
  const fab = fs.readFileSync('features/wallet/components/WalletExpenseFab.tsx', 'utf8');
  assert.match(routes, /'integracoes'/);
  assert.match(profile, /<ChatIntegrationEntry \/>/);
  assert.equal((fab.match(/role="menuitem"/g) || []).length, 6);      // o menu rápido da Carteira continua com 6 ações
  assert.doesNotMatch(page, /\bMCP\b|\bOAuth\b|\bJSON\b/);
  assert.match(page, /chatIntegrationService\.decide\(item\.id, true\)/);
  assert.doesNotMatch(page, /localStorage|sessionStorage/);           // o segredo nunca fica guardado no navegador
});

test('liberação: a entrada e a rota só aparecem com a chave ligada, depois do banco e da função publicados', () => {
  const flags = fs.readFileSync('src/constants/featureFlags.ts', 'utf8');
  const entry = fs.readFileSync('components/settings/ChatIntegrationEntry.tsx', 'utf8');
  const routes = fs.readFileSync('features/wallet/routes.tsx', 'utf8');
  assert.match(flags, /export const CHAT_INTEGRATION_ENABLED = (true|false);/);
  assert.match(entry, /if \(!CHAT_INTEGRATION_ENABLED\) return null;/);
  assert.match(routes, /segment === 'integracoes' && CHAT_INTEGRATION_ENABLED/);
});
