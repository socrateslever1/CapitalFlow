// Protocolo do conector de chat do CapitalFlow (sem dependências de Deno, para poder ser testado em Node).
// Serve dois jeitos de conexão com o mesmo conjunto de ferramentas:
//  - MCP (Claude e ChatGPT com conectores): JSON-RPC por HTTP;
//  - OpenAPI (GPTs personalizados / "Actions" do ChatGPT): uma rota POST por ferramenta.

export type ToolDefinition = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly: boolean;
  /** Ferramentas que mexem em dinheiro só criam um pedido de aprovação dentro do app. */
  needsApproval?: boolean;
};

const uuid = { type: 'string', description: 'Identificador (UUID) devolvido por listar_contas ou listar_cartoes.' };
const valor = { type: 'number', description: 'Valor em reais, positivo, com até duas casas decimais (ex.: 32.50).' };
const data = { type: 'string', description: 'Data AAAA-MM-DD. Se omitida, vale hoje (horário de Manaus).' };

export const TOOLS: ToolDefinition[] = [
  { name: 'resumo_carteira', title: 'Resumo da Carteira', readOnly: true,
    description: 'Saldo total das contas, fatura atual de cada cartão e quanto vence nos próximos 10 dias.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'listar_contas', title: 'Listar contas', readOnly: true,
    description: 'Contas da Carteira com id, nome, banco, tipo e saldo. Use os ids nas demais ferramentas.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'listar_cartoes', title: 'Listar cartões', readOnly: true,
    description: 'Cartões de crédito ativos com id, limite, disponível, fatura atual e dias de fechamento e vencimento.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'listar_contas_a_pagar', title: 'Listar contas a pagar', readOnly: true,
    description: 'Contas a pagar em aberto (até 30), com id, credor, saldo devedor, vencimento e situação.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'ultimos_lancamentos', title: 'Últimos lançamentos', readOnly: true,
    description: 'Últimas despesas, receitas e transferências (padrão 10, máximo 30).',
    inputSchema: { type: 'object', properties: { limite: { type: 'integer', minimum: 1, maximum: 30 } }, additionalProperties: false } },
  { name: 'registrar_despesa', title: 'Registrar despesa', readOnly: false,
    description: 'Registra uma despesa em uma conta (sai na hora do saldo) OU em um cartão (entra na fatura, aceita parcelas). '
      + 'Informe conta_id ou cartao_id, nunca os dois. Confirme com a pessoa valor, descrição e onde lançar antes de chamar. Chamadas idênticas em até 2 minutos contam como repetição e não duplicam.',
    inputSchema: { type: 'object', required: ['descricao', 'valor'], additionalProperties: false, properties: {
      descricao: { type: 'string', maxLength: 240, description: 'O que foi comprado ou pago (ex.: Mercado).' },
      valor, categoria: { type: 'string', maxLength: 100, description: 'Categoria (ex.: Alimentação, Transporte). Se omitida, Outros.' },
      data, conta_id: uuid, cartao_id: uuid,
      parcelas: { type: 'integer', minimum: 1, maximum: 120, description: 'Só para cartão. Padrão 1.' } } } },
  { name: 'registrar_receita', title: 'Registrar receita', readOnly: false,
    description: 'Registra um dinheiro que entrou em uma conta (salário, venda, reembolso). Confirme valor e conta antes.',
    inputSchema: { type: 'object', required: ['descricao', 'valor', 'conta_id'], additionalProperties: false, properties: {
      descricao: { type: 'string', maxLength: 240 }, valor, categoria: { type: 'string', maxLength: 100 }, data, conta_id: uuid } } },
  { name: 'desfazer_lancamento', title: 'Desfazer lançamento', readOnly: false,
    description: 'Desfaz um lançamento que ESTE conector criou nas últimas 24 horas (use o id devolvido ao registrar).',
    inputSchema: { type: 'object', required: ['id'], additionalProperties: false, properties: { id: uuid } } },
  { name: 'pagar_fatura', title: 'Pagar fatura de cartão', readOnly: false, needsApproval: true,
    description: 'Pede o pagamento (total ou parcial) da fatura de um cartão com uma conta. Nada é pago até a pessoa aprovar no app CapitalFlow.',
    inputSchema: { type: 'object', required: ['cartao_id', 'mes', 'conta_id', 'valor'], additionalProperties: false, properties: {
      cartao_id: uuid, mes: { type: 'string', pattern: '^\\d{4}-\\d{2}$', description: 'Mês de vencimento da fatura, AAAA-MM.' }, conta_id: uuid, valor } } },
  { name: 'transferir', title: 'Transferir entre contas', readOnly: false, needsApproval: true,
    description: 'Pede a transferência entre duas contas da própria Carteira. Nada é movido até a pessoa aprovar no app CapitalFlow.',
    inputSchema: { type: 'object', required: ['origem_id', 'destino_id', 'valor'], additionalProperties: false, properties: {
      origem_id: uuid, destino_id: uuid, valor, data, descricao: { type: 'string', maxLength: 240 } } } },
  { name: 'pagar_conta', title: 'Pagar conta a pagar', readOnly: false, needsApproval: true,
    description: 'Pede o pagamento de uma conta a pagar com o dinheiro de uma conta. Nada é pago até a pessoa aprovar no app CapitalFlow.',
    inputSchema: { type: 'object', required: ['conta_a_pagar_id', 'valor', 'conta_id'], additionalProperties: false, properties: {
      conta_a_pagar_id: uuid, valor, conta_id: uuid } } },
];

export const SERVER_INSTRUCTIONS =
  'CapitalFlow: finanças pessoais do usuário. Use listar_contas e listar_cartoes para achar os ids. '
  + 'Antes de registrar algo, confirme com o usuário valor, descrição e conta ou cartão. '
  + 'Pagar fatura, transferir e pagar conta só criam um pedido: o usuário precisa aprovar no app CapitalFlow (Carteira, Integrações); '
  + 'diga isso a ele e nunca afirme que o pagamento foi feito antes da aprovação.';

export type ToolOutcome = { ok: boolean; [key: string]: unknown };
export type ToolCaller = (name: string, args: Record<string, unknown>) => Promise<ToolOutcome>;

const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

type RpcMessage = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Bound UTF-8 bytes before parsing; Content-Length alone is not trustworthy. */
export async function readJsonBounded(req: Request, maxBytes: number): Promise<{ ok: true; value: unknown } | { ok: false }> {
  const length = req.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) return { ok: false };
  if (!req.body) return { ok: true, value: {} };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const body = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { ok: true, value: body ? JSON.parse(body) : {} };
  } catch {
    return { ok: false };
  } finally {
    reader.releaseLock();
  }
}
const rpcError = (id: RpcMessage['id'], code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

export async function handleRpc(message: unknown, callTool: ToolCaller): Promise<unknown | null> {
  const msg = (isRecord(message) ? message : {}) as RpcMessage;
  const validId = typeof msg.id === 'string' || (typeof msg.id === 'number' && Number.isFinite(msg.id));
  if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string' || (msg.id !== undefined && !validId))
    return rpcError(validId ? msg.id : null, -32600, 'Requisição inválida.');
  // A notification cannot receive a result or confirmation. Never dispatch
  // any tool for it, even if it carries a valid financial action and token.
  if (msg.id === undefined) return null;
  if (msg.params !== undefined && !isRecord(msg.params)) return rpcError(msg.id, -32602, 'Argumentos inválidos.');
  switch (msg.method) {
    case 'initialize': {
      const requested = String(msg.params?.protocolVersion ?? '');
      return { jsonrpc: '2.0', id: msg.id, result: {
        protocolVersion: SUPPORTED_VERSIONS.includes(requested) ? requested : SUPPORTED_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'capitalflow', title: 'CapitalFlow', version: '1.0.0' },
        instructions: SERVER_INSTRUCTIONS,
      } };
    }
    case 'ping': return { jsonrpc: '2.0', id: msg.id, result: {} };
    case 'tools/list':
      return { jsonrpc: '2.0', id: msg.id, result: { tools: TOOLS.map(tool => ({
        name: tool.name, title: tool.title, description: tool.description, inputSchema: tool.inputSchema,
        annotations: { readOnlyHint: tool.readOnly, destructiveHint: false, idempotentHint: tool.readOnly, openWorldHint: false },
      })) } };
    case 'tools/call': {
      const name = String(msg.params?.name ?? '');
      if (!TOOLS.some(tool => tool.name === name)) return rpcError(msg.id, -32602, 'Ferramenta desconhecida.');
      if (msg.params?.arguments !== undefined && !isRecord(msg.params.arguments))
        return rpcError(msg.id, -32602, 'Argumentos inválidos.');
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      const outcome = await callTool(name, args);
      return { jsonrpc: '2.0', id: msg.id, result: {
        content: [{ type: 'text', text: JSON.stringify(outcome) }],
        structuredContent: outcome,
        ...(outcome.ok ? {} : { isError: true }),
      } };
    }
    default:
      if (msg.method.startsWith('notifications/')) return null;
      return rpcError(msg.id, -32601, 'Método não suportado.');
  }
}

export const TOKEN_PATTERN = /^cfk_[0-9a-f]{64}$/;

/** O link pessoal vem no caminho (/capitalflow-mcp/<link>) ou no cabeçalho Authorization: Bearer. */
export function extractToken(pathname: string, authorization: string | null): string | null {
  const bearer = /^Bearer\s+(\S+)$/i.exec(authorization ?? '')?.[1];
  if (bearer && TOKEN_PATTERN.test(bearer)) return bearer;
  const segment = pathname.split('/').find(part => TOKEN_PATTERN.test(part));
  return segment ?? null;
}

export function openApiDocument(baseUrl: string) {
  const paths: Record<string, unknown> = {};
  for (const tool of TOOLS) {
    paths[`/tools/${tool.name}`] = { post: {
      operationId: tool.name, summary: tool.title, description: tool.description,
      'x-openai-isConsequential': !tool.readOnly,
      requestBody: { required: true, content: { 'application/json': { schema: tool.inputSchema } } },
      responses: { '200': { description: 'Resultado', content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } } },
        '401': { description: 'Link inválido, revogado ou expirado' } },
    } };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'CapitalFlow', version: '1.0.0', description: SERVER_INSTRUCTIONS },
    servers: [{ url: baseUrl }],
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', description: 'Link pessoal gerado no app (cfk_...).' } } },
    security: [{ bearerAuth: [] }],
    paths,
  };
}
