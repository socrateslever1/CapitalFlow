import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { TOOLS, handleRpc, extractToken, openApiDocument, readJsonBounded, type ToolCaller } from '../../supabase/functions/capitalflow-mcp/protocol';

const TOKEN = 'cfk_' + 'a1'.repeat(32);
const echo: ToolCaller = async (name, args) => ({ ok: true, chamada: name, args });

test('MCP: initialize negocia a versão e anuncia só ferramentas', async () => {
  const reply = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, echo) as any;
  assert.equal(reply.result.protocolVersion, '2025-03-26');
  assert.deepEqual(Object.keys(reply.result.capabilities), ['tools']);
  assert.match(reply.result.instructions, /registrar_ocorrencia_admin/);
  const fallback = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, echo) as any;
  assert.equal(fallback.result.protocolVersion, '2025-11-25');
});

test('MCP: notificações não geram resposta e métodos desconhecidos viram erro', async () => {
  assert.equal(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, echo), null);
  assert.equal(await handleRpc({ jsonrpc: '2.0', id: 3, method: 'ping' }, echo) !== null, true);
  const unknown = await handleRpc({ jsonrpc: '2.0', id: 4, method: 'resources/list' }, echo) as any;
  assert.equal(unknown.error.code, -32601);
  const bad = await handleRpc({ id: 5 }, echo) as any;
  assert.equal(bad.error.code, -32600);
});

test('MCP: tools/list traz as 48 ferramentas da conta pessoal e reporte ao Admin com esquema e marcação de somente leitura', async () => {
  const reply = await handleRpc({ jsonrpc: '2.0', id: 6, method: 'tools/list' }, echo) as any;
  const tools = reply.result.tools as any[];
  assert.equal(tools.length, 48);
  assert.deepEqual(tools.filter(t => t.annotations.readOnlyHint).map(t => t.name).sort(), [
    'detalhar_contrato',
    'detalhar_fatura',
    'extrato',
    'gerar_documento_carteira',
    'listar_cartoes',
    'listar_categorias',
    'listar_clientes',
    'listar_contas',
    'listar_contas_a_pagar',
    'listar_contratos',
    'listar_fontes_capital',
    'listar_pendentes',
    'listar_recorrencias',
    'proximos_vencimentos',
    'resumo_carteira',
    'simular_modalidades',
    'ultimos_lancamentos',
  ]);
  for (const tool of tools) {
    assert.equal(tool.inputSchema.type, 'object');
    // Destrutiva só onde anula/arquiva/cancela/ajusta, sempre com confirmar obrigatório.
    const destrutivas = ['excluir_lancamento', 'ajustar_saldo_conta', 'arquivar_conta',
      'arquivar_cartao', 'cancelar_conta_a_pagar', 'cancelar_agendamento'];
    assert.equal(tool.annotations.destructiveHint, destrutivas.includes(tool.name), tool.name);
    if (destrutivas.includes(tool.name)) {
      assert.ok(tool.inputSchema.required.includes('confirmar'), tool.name);
    }
    assert.match(tool.description, /[áàãâéêíóôõúç]|[a-z]/);
  }
  for (const name of ['pagar_fatura', 'transferir', 'pagar_conta', 'registrar_recebimento', 'efetivar_agendamento', 'ajustar_saldo_conta']) {
    assert.equal(TOOLS.find(t => t.name === name)!.needsApproval, true);
  }
  assert.ok(TOOLS.some(t => t.name === 'importar_lancamentos_fatura'));
  assert.ok(TOOLS.some(t => t.name === 'registrar_ocorrencia_admin'));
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
  assert.match(source, /MAX_BODY_BYTES = 128 \* 1024/);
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
  assert.match(profile, /<ChatIntegrationEntry onConnect=\{openConnections\} \/>/);
  assert.equal((fab.match(/<button role="menuitem"/g) || []).length, 7); // seis ações existentes e movimentação entre contas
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

test('regra de segurança: o chat age só sobre o dono do link, nunca sobre outro usuário', () => {
  const sql = fs.readFileSync('supabase/migrations/20261203000100_chat_integration_tokens_and_tools.sql', 'utf8');
  const call = sql.slice(sql.indexOf('create or replace function public.integration_call'), sql.indexOf('-- Aprovar ou recusar'));
  // Nenhuma ferramenta recebe usuário, perfil ou dono como argumento: a identidade vem só do link.
  for (const tool of TOOLS) {
    const props = Object.keys((tool.inputSchema as { properties?: Record<string, unknown> }).properties ?? {});
    assert.deepEqual(props.filter(name => /user|usuario|owner|dono|perfil|profile/i.test(name)), [], tool.name);
  }
  // As funções públicas (as únicas alcançáveis de fora) também não aceitam usuário como argumento;
  // só as internas do esquema private recebem o dono, já resolvido pelo link ou pela sessão.
  const publicSignatures = [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)];
  assert.equal(publicSignatures.length, 4);
  for (const [, name, args] of publicSignatures) assert.doesNotMatch(args, /user|owner|profile/i, name);
  // Toda leitura dentro de integration_call filtra pelo dono do link.
  const reads = [...call.matchAll(/from public\.personal_wallet_\w+/g)];
  assert.ok(reads.length >= 8);
  for (const read of reads) {
    // Cada leitura é seguida, na mesma consulta, do filtro pelo dono do link.
    assert.match(call.slice(read.index, read.index + 260), /owner_user_id = v_tok\.owner_user_id/, call.slice(read.index, read.index + 80));
  }
  // A identidade das escritas é a do dono do link, fixada antes de executar.
  assert.match(sql, /set_config\('request\.jwt\.claim\.sub', v_tok\.owner_user_id::text, true\)/);
  assert.match(sql, /set_config\('request\.jwt\.claim\.sub', p_owner::text, true\)/);
  // A aprovação só vale para o dono da solicitação, com a sessão dele.
  assert.match(sql, /where id = p_pending and owner_user_id = v_user for update/);
  assert.match(sql, /revoke all on function public\.integration_call\(text, text, jsonb\) from public, anon, authenticated/);
});

test('etapa 3A: acesso completo à conta pessoal com isolamento por dono, sem alterar o programa, e reporte ao Admin', () => {
  const sql = fs.readFileSync('supabase/migrations/20261208200000_ai_full_personal_account_and_admin_reports.sql', 'utf8');
  // Escopos incluem execução direta e reporte ao Admin
  assert.match(sql, /'money_direct', 'report_admin'/);
  // Tabela de reportes ao Admin com RLS e atualização restrita ao super-admin
  assert.match(sql, /create table if not exists public\.integration_admin_reports/);
  assert.match(sql, /public\.is_platform_super_admin\(\)/);
  assert.match(sql, /create or replace function public\.admin_update_integration_report/);
  // Nenhuma função pública da Etapa 3A aceita user/owner/profile como argumento
  const publicSignatures = [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)];
  assert.ok(publicSignatures.length >= 3);
  for (const [, name, args] of publicSignatures) assert.doesNotMatch(args, /user|owner|profile/i, name);
  // Ferramentas de conta pessoal filtram pelo dono do token e nunca tocam tabelas de programa/sistema
  const call = sql.slice(sql.indexOf('create or replace function public.integration_call'));
  assert.match(call, /from public\.clientes[\s\S]{0,200}owner_id = v_tok\.owner_user_id/);
  assert.match(call, /from public\.contratos[\s\S]{0,200}owner_id = v_tok\.owner_user_id/);
  assert.match(call, /from public\.fontes[\s\S]{0,200}profile_id = v_tok\.owner_user_id/);
  assert.doesNotMatch(call, /\b(?:from|into|update|delete\s+from)\s+(?:public\.)?(?:perfis|platform_feature_flags|schema_migrations)\b/i);
  assert.match(call, /insert into public\.integration_admin_reports/);
});

test('MCP: notificações, ids inválidos e argumentos não-objeto nunca executam ferramentas', async () => {
  let calls = 0;
  const spy: ToolCaller = async () => { calls++; return { ok: true }; };
  for (const tool of TOOLS) {
    const params = { name: tool.name, arguments: {} };
    assert.equal(await handleRpc({ jsonrpc: '2.0', method: 'tools/call', params }, spy), null);
    for (const id of [null, {}, [], true]) {
      const response = await handleRpc({ jsonrpc: '2.0', id, method: 'tools/call', params }, spy) as any;
      assert.equal(response.error.code, -32600);
    }
    for (const args of [[], null, 1, 'invalid']) {
      const response = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool.name, arguments: args } }, spy) as any;
      assert.equal(response.error.code, -32602);
    }
  }
  assert.equal(calls, 0);
  const valid = await handleRpc({ jsonrpc: '2.0', id: 0, method: 'tools/call', params: { name: 'listar_contas' } }, spy) as any;
  assert.equal(valid.id, 0);
  assert.equal(valid.result.structuredContent.ok, true);
  assert.equal(calls, 1);
});

test('MCP: limite por bytes reais, inclusive UTF-8 e corpo em fluxo; JSON inválido bloqueado', async () => {
  const payload = JSON.stringify({ texto: 'á' });
  const bytes = new TextEncoder().encode(payload).length;
  const make = (body: string, headers?: Record<string,string>) => new Request('https://example.test', { method: 'POST', body, headers });
  assert.deepEqual(await readJsonBounded(make(payload), bytes), { ok: true, value: { texto: 'á' } });
  assert.deepEqual(await readJsonBounded(make(payload), bytes - 1), { ok: false });
  assert.deepEqual(await readJsonBounded(make(payload, { 'content-length': '1' }), bytes - 1), { ok: false });
  assert.deepEqual(await readJsonBounded(make('{'), 64), { ok: false });
  assert.deepEqual(await readJsonBounded(make('{}', { 'content-length': '65' }), 64), { ok: false });
  const stream = new ReadableStream<Uint8Array>({ start(controller) {
    controller.enqueue(new Uint8Array(8));
    controller.enqueue(new Uint8Array(8));
    controller.close();
  }});
  const fake = { headers: new Headers(), body: stream } as unknown as Request;
  assert.deepEqual(await readJsonBounded(fake, 10), { ok: false });
});

test('instruções prontas para a IA: endereço limpo, SEM chave, e regras de segurança', async () => {
  const { buildAssistantPrompt } = await import('../../features/wallet/domain/assistantConnectionPrompt');
  const clean = 'https://x.supabase.co/functions/v1/capitalflow-mcp';
  const text = buildAssistantPrompt({ connectorUrl: clean, permissions: ['Consultar conta pessoal'] });
  assert.ok(text.includes(clean));
  assert.ok(!text.includes(TOKEN));
  assert.doesNotMatch(text, /cfk_[0-9a-f]{64}/);
  assert.match(text, /campo de autenticação \(Bearer\) da tela de conexão/);
  assert.match(text, /colar a chave em chat a expõe no histórico da conversa/);
  // Defesa: mesmo recebendo o endereço antigo com chave grudada, o texto sai limpo.
  const legacy = buildAssistantPrompt({ connectorUrl: `${clean}/${TOKEN}`, permissions: [] });
  assert.ok(!legacy.includes(TOKEN));
  assert.doesNotMatch(legacy, /cfk_/);
  assert.ok(text.includes('https://x.supabase.co/functions/v1/capitalflow-mcp/openapi.json'));
  assert.match(text, /apenas na minha conta/);
  assert.match(text, /ok: true/);
  assert.match(text, /desfazer_lancamento/);
  assert.match(text, /Consultar conta pessoal/);
  assert.match(text, /Não invente respostas/);
  const page = fs.readFileSync('features/wallet/pages/WalletIntegrationsPage.tsx', 'utf8');
  assert.match(page, /buildAssistantPrompt\(\{ connectorUrl: cleanConnectorUrl\(\)/);
  assert.match(page, /Copiar instruções \(sem chave\)/);
  assert.match(page, /Copiar chave/);
  assert.match(page, /data-connection-prompt/);
  assert.match(page, /showManualPrompt &&/);
  assert.match(page, /const closeCreated =/);
  assert.doesNotMatch(page, /Controle total da sua conta pessoal|aria-label="Como funciona a conexão"/);
  assert.match(page, /SCOPE_SHORT\[scope\]/);
  assert.match(page, /sem aprovação no app/);
  assert.match(page, /conversas comuns do ChatGPT não conseguem chamar o endereço sozinhas/i);
  assert.match(page, /Gemini \(Apps personalizados\)/);
  assert.match(page, /oauthConnectorUrl\(\)/);
  // Instruções e chave são botões/campos separados; chave mascarada até revelar.
  const createdDialog = page.slice(page.indexOf('{created && <Modal'), page.indexOf('    </Modal>}', page.indexOf('{created && <Modal')));
  assert.equal((createdDialog.match(/onClick=\{\(\) => void copy/g) || []).length, 2);
  assert.match(createdDialog, /type=\{showSecret \? 'text' : 'password'\}/);
  assert.match(createdDialog, /Revelar chave/);
  assert.match(createdDialog, /Nunca cole a chave em chat: ela fica exposta no histórico da conversa/);
  assert.doesNotMatch(createdDialog, /connectorUrl\(created\.secret\)|Copiar prompt/);
  assert.match(page, /const visibleTokens = tokens\.filter\(token => !token\.revoked_at\)/);
  assert.match(page, /visibleTokens\.map\(token/);
});

test('Conector do Gemini: passo a passo, URL e instruções sem chave; estados antes/depois da ativação', async () => {
  const { buildGeminiInstructions } = await import('../../features/wallet/domain/assistantConnectionPrompt');
  const text = buildGeminiInstructions();
  assert.doesNotMatch(text, /cfk_/i);
  assert.doesNotMatch(text, /Bearer/i);
  assert.doesNotMatch(text, /supabase\.co|functions\/v1|openapi/i);
  assert.ok(!text.includes(TOKEN));
  assert.match(text, /Gemini/);
  assert.match(text, /gemini\.google\.com\/customize\/connectors/);
  assert.match(text, /consentimento/);
  assert.match(text, /Consulte antes de lançar/);
  assert.match(text, /ok: true/);
  assert.match(text, /desfazer_lancamento/);
  assert.match(text, /registrar_ocorrencia_admin/);
  // Permissões genéricas: quem manda é o consentimento, sem prometer escopo.
  assert.match(text, /valem as que eu aprovei no consentimento/);
  assert.match(text, /recusada por permissão/);
  assert.doesNotMatch(text, /PERMISSÕES DESTA CONEXÃO:/);
  // URL do servidor é a do contrato OAuth da PR #182, sem segredo no caminho.
  const service = fs.readFileSync('services/chatIntegration.service.ts', 'utf8');
  assert.match(service, /export const cleanConnectorUrl = \(\): string => \{[\s\S]*?return `\$\{base\}\/functions\/v1\/\$\{FUNCTION_NAME\}`;\r?\n\};/);
  assert.match(service, /export const oauthConnectorUrl = cleanConnectorUrl;/);
  // Ativação ligada na consolidação de 14/12/2026 (OAuth DCR/https validado em produção, MCP v10).
  const flags = fs.readFileSync('src/constants/featureFlags.ts', 'utf8');
  assert.match(flags, /export const GEMINI_CONNECTOR_ENABLED = true;/);
  const page = fs.readFileSync('features/wallet/pages/WalletIntegrationsPage.tsx', 'utf8');
  assert.match(page, /<GeminiConnectionSection enabled=\{GEMINI_CONNECTOR_ENABLED\} address=\{oauthConnectorUrl\(\)\}/);
  assert.match(page, /buildGeminiInstructions\(/);
  // Fluxo GPT/Claude/Muse: instruções sem chave + chave separada.
  assert.match(page, /Copiar instruções \(sem chave\)/);
  assert.match(page, /buildAssistantPrompt\(\{ connectorUrl: cleanConnectorUrl\(\)/);

  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { GeminiConnectionSection } = await import('../../features/wallet/components/GeminiConnectionSection');
  const address = 'https://x.supabase.co/functions/v1/capitalflow-mcp';
  const instructions = buildGeminiInstructions();
  const render = (enabled: boolean) => renderToStaticMarkup(React.createElement(GeminiConnectionSection, {
    enabled, address, instructions, copied: '', manualCopy: '', onCopy: () => {},
  }));
  // Antes da ativação: avisa, não promete e não oferece copiar URL/instruções.
  const before = render(false);
  assert.match(before, /Conector do Gemini/);
  assert.match(before, /Ativação em andamento/);
  assert.match(before, /ainda não dá para conectar/);
  assert.match(before, /só pela web/);
  assert.match(before, /conta, a região ou o idioma/);
  assert.doesNotMatch(before, /Copiar URL do servidor|Copiar instruções para o Gemini/);
  assert.ok(!before.includes(address));
  // Depois da ativação: passo a passo fiel à tela do Gemini, URL sem chave.
  const after = render(true);
  assert.doesNotMatch(after, /Ativação em andamento/);
  assert.match(after, /gemini\.google\.com\/customize\/connectors/);
  assert.match(after, /\+ Personalizado/);
  assert.match(after, /diálogo de conectar a um servidor/);
  assert.match(after, /URL do servidor/);
  assert.match(after, /Avançar/);
  assert.match(after, /Aprove o consentimento no CapitalFlow/);
  // P2: criar a conexão e guardar o link pessoal vem antes de ir ao Gemini.
  assert.match(after, /crie uma conexão acima e guarde a chave/);
  assert.match(after, /só é mostrada uma vez/);
  assert.match(after, /nunca no chat/);
  assert.ok(after.indexOf('guarde a chave') < after.indexOf('gemini.google.com/customize/connectors'));
  assert.match(after, /Copiar URL do servidor/);
  assert.match(after, /Copiar instruções para o Gemini/);
  assert.match(after, /só pela web/);
  assert.match(after, /conta, a região ou o idioma/);
  assert.match(after, /trate como senha/);
  assert.ok(after.includes(address));
  assert.doesNotMatch(after, /cfk_/i);
  assert.doesNotMatch(after, /Bearer/i);
});

test('correção 30/12: dinheiro direto nunca pré-marcado e aviso de risco ao marcar', () => {
  const page = fs.readFileSync('features/wallet/pages/WalletIntegrationsPage.tsx', 'utf8');
  // Padrão de conexão nova: dinheiro COM aprovação, sem money_direct.
  assert.match(page, /useState<IntegrationScope\[\]>\(\['read', 'write', 'money', 'report_admin'\]\)/);
  assert.match(page, /setScopes\(\['read', 'write', 'money', 'report_admin'\]\)/);
  assert.doesNotMatch(page, /setScopes\(\[[^\]]*'money_direct'/);
  // Ao marcar manualmente, aviso claro antes de gerar.
  assert.match(page, /scopes\.includes\('money_direct'\) && <p role="alert"/);
  assert.match(page, /Dinheiro direto, sem aprovação:/);
  assert.match(page, /Se a chave vazar, quem tiver a chave movimenta o seu dinheiro/);
});

test('correção 30/12: nenhuma URL nova leva chave; caminho antigo é só legado documentado', () => {
  const service = fs.readFileSync('services/chatIntegration.service.ts', 'utf8');
  assert.doesNotMatch(service, /connectorUrl = \(secret/);
  assert.doesNotMatch(service, /\$\{FUNCTION_NAME\}\/\$\{secret\}/);
  assert.match(service, /export const cleanConnectorUrl/);
  const protocol = fs.readFileSync('supabase/functions/capitalflow-mcp/protocol.ts', 'utf8');
  assert.match(protocol, /LEGADA/);
  assert.match(protocol, /nunca geram URL com chave/);
  // Servidor continua aceitando Bearer (e o caminho legado p/ conexões antigas).
  assert.equal(extractToken('/functions/v1/capitalflow-mcp', `Bearer ${TOKEN}`), TOKEN);
  assert.equal(extractToken(`/functions/v1/capitalflow-mcp/${TOKEN}`, null), TOKEN);
});

test('correção 30/12: trocar chave usa RPC transacional e fallback com aviso se revogação falhar', async () => {
  const { rotateWithFallback, isMissingRotateRpc } = await import('../../services/chatIntegration.service');
  const nova = { id: 'novo', secret: TOKEN, prefix: 'cfk_aaaa' };
  // RPC presente: usa ela, sem criar/revogar pelo cliente.
  let fallbackCalls = 0;
  assert.deepEqual(await rotateWithFallback({
    rotateRpc: async () => nova,
    create: async () => { fallbackCalls++; return nova; },
    revoke: async () => { fallbackCalls++; },
  }), nova);
  assert.equal(fallbackCalls, 0);
  // Migration não aplicada: cria nova e revoga a anterior.
  const order: string[] = [];
  assert.deepEqual(await rotateWithFallback({
    rotateRpc: async () => { throw { code: 'PGRST202', message: 'Could not find the function public.rotate_integration_token in the schema cache' }; },
    create: async () => { order.push('create'); return nova; },
    revoke: async () => { order.push('revoke'); },
  }), nova);
  assert.deepEqual(order, ['create', 'revoke']);
  // Revogação falhou: chave nova volta COM aviso visível, nunca finge troca completa.
  const comAviso = await rotateWithFallback({
    rotateRpc: async () => { throw { code: '42883', message: 'function public.rotate_integration_token(uuid) does not exist' }; },
    create: async () => nova,
    revoke: async () => { throw new Error('falha fictícia'); },
  });
  assert.equal(comAviso.secret, TOKEN);
  assert.match(comAviso.warning || '', /anterior NÃO foi revogada e continua ativa/);
  // Erro real da RPC não vira fallback silencioso.
  await assert.rejects(rotateWithFallback({
    rotateRpc: async () => { throw { code: '42501', message: 'Acesso nao autorizado.' }; },
    create: async () => nova,
    revoke: async () => {},
  }), /Acesso nao autorizado/);
  assert.equal(isMissingRotateRpc({ code: 'PGRST202', message: 'x' }), true);
  assert.equal(isMissingRotateRpc(new Error('outra falha')), false);
  const page = fs.readFileSync('features/wallet/pages/WalletIntegrationsPage.tsx', 'utf8');
  assert.match(page, /Trocar chave/);
  assert.match(page, /chatIntegrationService\.rotateToken\(token\)/);
  assert.match(page, /a atual para de funcionar na hora/);
});

test('correção 30/12: migration 90 dias sem tocar existentes e rotate transacional', () => {
  const sql = fs.readFileSync('supabase/migrations/20261230130000_integration_token_90d_e_trocar_chave.sql', 'utf8');
  assert.match(sql, /alter column expires_at set default \(now\(\) \+ interval '90 days'\)/);
  assert.doesNotMatch(sql, /update public\.integration_tokens set expires_at/);
  assert.match(sql, /create or replace function public\.rotate_integration_token\(p_id uuid\)/);
  assert.match(sql, /v_old\.name/);
  assert.match(sql, /v_old\.scopes/);
  assert.match(sql, /now\(\) \+ interval '90 days'\)\s*\n\s*returning id into v_id/);
  assert.match(sql, /update public\.integration_tokens set revoked_at/);
  assert.match(sql, /owner_user_id = v_user/);
  assert.match(sql, /revoke all on function public\.rotate_integration_token\(uuid\) from public, anon/);
  assert.match(sql, /grant execute on function public\.rotate_integration_token\(uuid\) to authenticated/);
});

test('correção 30/12: última chamada por conexão visível com ferramenta e resultado', () => {
  const page = fs.readFileSync('features/wallet/pages/WalletIntegrationsPage.tsx', 'utf8');
  assert.match(page, /resolveLatestIntegrationCall\(auditForToken\(token\.id\)\)/);
  assert.match(page, /Última chamada:/);
  assert.match(page, /lastCall\.ok \? 'ok' : 'recusada'/);
  assert.match(page, /listAudit\(100\)/);
});

test('correção 30/12: título do modal não quebra palavra com fonte grande', () => {
  const modal = fs.readFileSync('components/ui/Modal.tsx', 'utf8');
  const css = fs.readFileSync('index.css', 'utf8');
  assert.match(modal, /flex min-w-0 flex-1 items-center gap-\[12px\]/);
  assert.match(modal, /min-h-\[44px\] min-w-\[44px\]/);
  assert.doesNotMatch(modal, /page-header-title break-words text-balance/);
  assert.match(css, /@utility page-header-title \{[\s\S]*?font-size: clamp\(20px, 1\.25rem, 28px\)/);
  assert.match(css, /@utility page-header-icon \{[\s\S]*?width: 48px/);
});
