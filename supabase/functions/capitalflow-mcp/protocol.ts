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
  // --- Carteira: Leitura ---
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
    description: 'Contas a pagar em aberto (até 50), com id, credor, saldo devedor, vencimento e situação.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'listar_recorrencias', title: 'Listar despesas recorrentes', readOnly: true,
    description: 'Modelos mensais de despesas recorrentes da Carteira (credor, valor, dia de vencimento e categoria).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'listar_pendentes', title: 'Listar pagamentos agendados', readOnly: true,
    description: 'Lançamentos agendados/pendentes nas contas bancárias (entradas e saídas futuras ainda não efetivadas).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'ultimos_lancamentos', title: 'Últimos lançamentos', readOnly: true,
    description: 'Últimas despesas, receitas e transferências (padrão 10, máximo 30).',
    inputSchema: { type: 'object', properties: { limite: { type: 'integer', minimum: 1, maximum: 30 } }, additionalProperties: false } },

  // --- Operação pessoal: Leitura (Clientes, Fontes, Contratos) ---
  { name: 'listar_clientes', title: 'Listar clientes', readOnly: true,
    description: 'Lista clientes da conta pessoal (até 50). Aceita filtro opcional por nome ou telefone.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {
      busca: { type: 'string', maxLength: 100, description: 'Trecho do nome ou telefone para filtrar.' } } } },
  { name: 'listar_fontes_capital', title: 'Listar fontes de capital', readOnly: true,
    description: 'Fontes de capital operacionais da conta pessoal com id, nome, tipo e saldo.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'listar_contratos', title: 'Listar contratos', readOnly: true,
    description: 'Lista contratos ativos da conta pessoal (até 50). Pode filtrar por cliente_id.',
    inputSchema: { type: 'object', additionalProperties: false, properties: { cliente_id: uuid } } },
  { name: 'detalhar_contrato', title: 'Detalhar contrato e parcelas', readOnly: true,
    description: 'Retorna os dados do contrato e todas as parcelas com saldo aberto e vencimentos.',
    inputSchema: { type: 'object', required: ['contrato_id'], additionalProperties: false, properties: { contrato_id: uuid } } },

  // --- Carteira: Escrita & Organização ---
  { name: 'registrar_despesa', title: 'Registrar despesa', readOnly: false,
    description: 'Registra uma despesa em uma conta (sai na hora do saldo) OU em um cartão (entra na fatura, aceita parcelas). Informe conta_id ou cartao_id, nunca os dois.',
    inputSchema: { type: 'object', required: ['descricao', 'valor'], additionalProperties: false, properties: {
      descricao: { type: 'string', maxLength: 240, description: 'O que foi comprado ou pago (ex.: Mercado).' },
      valor, categoria: { type: 'string', maxLength: 100, description: 'Categoria (ex.: Alimentação, Transporte). Se omitida, Outros.' },
      data, conta_id: uuid, cartao_id: uuid,
      parcelas: { type: 'integer', minimum: 1, maximum: 120, description: 'Só para cartão. Padrão 1.' } } } },
  { name: 'registrar_receita', title: 'Registrar receita', readOnly: false,
    description: 'Registra um dinheiro que entrou em uma conta (salário, venda, reembolso).',
    inputSchema: { type: 'object', required: ['descricao', 'valor', 'conta_id'], additionalProperties: false, properties: {
      descricao: { type: 'string', maxLength: 240 }, valor, categoria: { type: 'string', maxLength: 100 }, data, conta_id: uuid } } },
  { name: 'criar_conta_a_pagar', title: 'Criar conta a pagar (dívida)', readOnly: false,
    description: 'Cadastra uma nova conta a pagar/dívida na Carteira com credor, valor, vencimento e categoria.',
    inputSchema: { type: 'object', required: ['credor', 'descricao', 'valor'], additionalProperties: false, properties: {
      credor: { type: 'string', maxLength: 160 }, descricao: { type: 'string', maxLength: 240 }, valor,
      vencimento: { type: 'string', description: 'Data AAAA-MM-DD.' },
      categoria: { type: 'string', maxLength: 100 },
      tipo_credor: { type: 'string', enum: ['COMPANY', 'PERSON'] },
      conta_id: uuid, cartao_id: uuid } } },
  { name: 'editar_conta_a_pagar', title: 'Editar conta a pagar', readOnly: false,
    description: 'Atualiza credor, descrição, categoria, valor total ou vencimento de uma conta a pagar.',
    inputSchema: { type: 'object', required: ['conta_a_pagar_id'], additionalProperties: false, properties: {
      conta_a_pagar_id: uuid, credor: { type: 'string', maxLength: 160 }, descricao: { type: 'string', maxLength: 240 },
      categoria: { type: 'string', maxLength: 100 }, valor, vencimento: { type: 'string', description: 'Data AAAA-MM-DD.' } } } },
  { name: 'agendar_pagamento', title: 'Agendar pagamento futuro', readOnly: false,
    description: 'Agenda uma saída futura em uma conta bancária (data maior que hoje) sem debitar o saldo hoje.',
    inputSchema: { type: 'object', required: ['conta_id', 'valor', 'descricao', 'data_prevista'], additionalProperties: false, properties: {
      conta_id: uuid, valor, descricao: { type: 'string', maxLength: 240 }, categoria: { type: 'string', maxLength: 100 },
      data_prevista: { type: 'string', description: 'Data futura AAAA-MM-DD.' } } } },
  { name: 'importar_lancamentos_fatura', title: 'Importar lançamentos de fatura (PDF/imagem)', readOnly: false,
    description: 'Grava na fatura de um cartão os itens estruturados extraídos pela IA a partir de um PDF ou imagem de fatura, com deduplicação automática (até 60 itens por chamada).',
    inputSchema: { type: 'object', required: ['cartao_id', 'mes_vencimento', 'itens'], additionalProperties: false, properties: {
      cartao_id: uuid,
      mes_vencimento: { type: 'string', pattern: '^\\d{4}-\\d{2}$', description: 'Mês de vencimento da fatura (AAAA-MM).' },
      documento_hash: { type: 'string', maxLength: 128, description: 'Hash opcional do documento para deduplicação.' },
      itens: { type: 'array', minItems: 1, maxItems: 60, items: { type: 'object', required: ['descricao', 'valor'], additionalProperties: false, properties: {
        descricao: { type: 'string', maxLength: 240 }, valor, data, categoria: { type: 'string', maxLength: 100 },
        parcela_atual: { type: 'integer', minimum: 1, maximum: 120 },
        parcela_total: { type: 'integer', minimum: 1, maximum: 120 },
        chave_item: { type: 'string', maxLength: 128 } } } } } } },
  { name: 'desfazer_lancamento', title: 'Desfazer lançamento', readOnly: false,
    description: 'Desfaz um lançamento que esta conexão criou nas últimas 24 horas (use o id devolvido ao registrar).',
    inputSchema: { type: 'object', required: ['id'], additionalProperties: false, properties: { id: uuid } } },

  // --- Operação pessoal: Escrita (Clientes e Contratos) ---
  { name: 'criar_cliente', title: 'Criar cliente', readOnly: false,
    description: 'Cadastra um novo cliente na conta pessoal.',
    inputSchema: { type: 'object', required: ['nome'], additionalProperties: false, properties: {
      nome: { type: 'string', maxLength: 160 }, telefone: { type: 'string', maxLength: 40 },
      documento: { type: 'string', maxLength: 32 }, endereco: { type: 'string', maxLength: 240 },
      observacoes: { type: 'string', maxLength: 500 } } } },
  { name: 'atualizar_cliente', title: 'Atualizar cliente', readOnly: false,
    description: 'Atualiza dados cadastrais de um cliente existente da conta pessoal.',
    inputSchema: { type: 'object', required: ['cliente_id'], additionalProperties: false, properties: {
      cliente_id: uuid, nome: { type: 'string', maxLength: 160 }, telefone: { type: 'string', maxLength: 40 },
      documento: { type: 'string', maxLength: 32 }, endereco: { type: 'string', maxLength: 240 },
      observacoes: { type: 'string', maxLength: 500 } } } },
  { name: 'criar_contrato', title: 'Criar contrato', readOnly: false,
    description: 'Emite um novo contrato parcelado atomicamente para um cliente da conta pessoal.',
    inputSchema: { type: 'object', required: ['cliente_id', 'valor_principal'], additionalProperties: false, properties: {
      cliente_id: uuid, valor_principal: valor,
      taxa_juros: { type: 'number', minimum: 0, maximum: 1000, description: 'Percentual de juros (ex.: 10 para 10%).' },
      parcelas: { type: 'integer', minimum: 1, maximum: 120 },
      data_inicio: data, primeiro_vencimento: { type: 'string', description: 'Data AAAA-MM-DD.' },
      origem_tipo: { type: 'string', enum: ['DEFAULT', 'SOURCE', 'ACCOUNT', 'CARD'] },
      origem_id: uuid, observacoes: { type: 'string', maxLength: 500 } } } },

  // --- Movimentação financeira (`money` com aprovação OU `money_direct` execução direta) ---
  { name: 'pagar_fatura', title: 'Pagar fatura de cartão', readOnly: false, needsApproval: true,
    description: 'Registra pagamento (total ou parcial) da fatura de um cartão com uma conta. Executa direto se a conexão tiver permissão direta; caso contrário cria pedido de aprovação.',
    inputSchema: { type: 'object', required: ['cartao_id', 'mes', 'conta_id', 'valor'], additionalProperties: false, properties: {
      cartao_id: uuid, mes: { type: 'string', pattern: '^\\d{4}-\\d{2}$', description: 'Mês de vencimento da fatura, AAAA-MM.' }, conta_id: uuid, valor } } },
  { name: 'transferir', title: 'Transferir entre contas', readOnly: false, needsApproval: true,
    description: 'Transfere valor entre duas contas da própria Carteira.',
    inputSchema: { type: 'object', required: ['origem_id', 'destino_id', 'valor'], additionalProperties: false, properties: {
      origem_id: uuid, destino_id: uuid, valor, data, descricao: { type: 'string', maxLength: 240 } } } },
  { name: 'pagar_conta', title: 'Pagar conta a pagar', readOnly: false, needsApproval: true,
    description: 'Paga (total ou parcial) uma conta a pagar usando uma conta bancária. Aceita data atual ou retroativa (para futuro, use agendar_pagamento).',
    inputSchema: { type: 'object', required: ['conta_a_pagar_id', 'valor', 'conta_id'], additionalProperties: false, properties: {
      conta_a_pagar_id: uuid, valor, conta_id: uuid, data } } },
  { name: 'registrar_recebimento', title: 'Registrar recebimento de parcela', readOnly: false, needsApproval: true,
    description: 'Registra recebimento de uma parcela de contrato usando o motor financeiro V4. Suporta data atual ou retroativa e conta de destino.',
    inputSchema: { type: 'object', required: ['contrato_id', 'parcela_id', 'valor'], additionalProperties: false, properties: {
      contrato_id: uuid, parcela_id: uuid, valor, data,
      forma_pagamento: { type: 'string', enum: ['PIX', 'CASH', 'TRANSFER', 'CARD', 'BOLETO'] },
      tipo_operacao: { type: 'string', enum: ['INSTALLMENT_PAYMENT', 'PARTIAL_PAYMENT', 'INTEREST_ONLY', 'FULL_SETTLEMENT'] },
      conta_destino_id: uuid, observacoes: { type: 'string', maxLength: 300 } } } },

  // --- Canal de reporte de erros e inconsistências ao Admin ---
  { name: 'registrar_ocorrencia_admin', title: 'Reportar erro ou inconsistência ao Admin', readOnly: false,
    description: 'Registra um erro, bug ou inconsistência financeira/de dados detectada para triagem do administrador da plataforma. Nunca altera o programa.',
    inputSchema: { type: 'object', required: ['titulo', 'descricao'], additionalProperties: false, properties: {
      categoria: { type: 'string', enum: ['INCONSISTENCIA_FINANCEIRA', 'ERRO_SISTEMA', 'BUG_INTERFACE', 'SUGESTAO'] },
      severidade: { type: 'string', enum: ['BAIXA', 'MEDIA', 'ALTA', 'CRITICA'] },
      titulo: { type: 'string', minLength: 3, maxLength: 160 },
      descricao: { type: 'string', minLength: 5, maxLength: 2000 },
      contexto: { type: 'object', description: 'Detalhes estruturados sem segredos (ids, valores divergentes, ferramenta que falhou).' } } } },
];

export const SERVER_INSTRUCTIONS =
  'CapitalFlow: conta pessoal do usuário (Minha Carteira, Clientes, Contratos, Recebimentos e Comprovantes). '
  + 'Use listar_contas, listar_cartoes, listar_clientes e listar_contratos para obter os ids antes de agir. '
  + 'Quando o usuário enviar uma fatura em PDF ou comprovante em imagem no chat, extraia os itens com cuidado e use importar_lancamentos_fatura, criar_conta_a_pagar, pagar_conta ou registrar_recebimento conforme o caso. '
  + 'Se detectar qualquer erro do sistema ou inconsistência de saldo/fatura/parcela, registre via registrar_ocorrencia_admin. '
  + 'Se uma ferramenta retornar status aguardando_aprovacao, informe que o usuário precisa aprovar em Perfil > Integrações.';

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
