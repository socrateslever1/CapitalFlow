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
  /** Anula/arquiva/cancela algo existente: exige confirmação explícita do usuário. */
  destructive?: boolean;
  /** Repetir a mesma chamada com os mesmos argumentos não duplica o efeito. */
  idempotent?: boolean;
};

const uuid = { type: 'string', description: 'Identificador (UUID) devolvido por listar_contas ou listar_cartoes.' };
const valor = { type: 'number', description: 'Valor em reais, positivo, com até duas casas decimais (ex.: 32.50).' };
const data = { type: 'string', description: 'Data AAAA-MM-DD. Se omitida, vale hoje (horário de Manaus).' };
const confirmar = { type: 'boolean', description: 'Obrigatório true: só envie depois de o usuário confirmar explicitamente esta ação destrutiva.' };
const periodo = {
  data_inicio: { type: 'string', description: 'Início do período (AAAA-MM-DD). Padrão: 30 dias atrás.' },
  data_fim: { type: 'string', description: 'Fim do período (AAAA-MM-DD). Padrão: hoje (Manaus).' },
};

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

  { name: 'extrato', title: 'Extrato filtrado', readOnly: true,
    description: 'Extrato da Carteira por período (despesas de conta e cartão, receitas, transferências e pagamentos), com totais de entradas e saídas. Regra dos totais: o gasto conta na compra (conta ou cartão); pagamento de fatura é liquidação, não novo gasto — fica fora de total_saidas e aparece em total_pagamentos_fatura (sem dupla contagem). Se truncado=true, a lista é parcial e os totais cobrem o filtro inteiro. Filtre por conta_id, cartao_id, categoria, tipo ou busca no texto. Use antes de editar/excluir para achar o id certo e para conferir saldo antes/depois de uma operação.',
    inputSchema: { type: 'object', additionalProperties: false, properties: { ...periodo,
      conta_id: uuid, cartao_id: uuid, categoria: { type: 'string', maxLength: 100 },
      tipo: { type: 'string', enum: ['despesa', 'receita', 'transferencia', 'pagamento', 'todos'] },
      busca: { type: 'string', maxLength: 100, description: 'Trecho da descrição.' },
      limite: { type: 'integer', minimum: 1, maximum: 200, description: 'Padrão 50.' } } } },
  { name: 'listar_categorias', title: 'Listar categorias', readOnly: true,
    description: 'Categorias já usadas na Carteira (com contagem de lançamentos) mais as categorias padrão. Reaproveite uma existente em vez de inventar variação de nome.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'detalhar_fatura', title: 'Detalhar fatura do cartão', readOnly: true,
    description: 'Fatura de um cartão em um mês de vencimento: itens/parcelas que compõem o total, quanto já foi pago e quanto está aberto, com fechamento e vencimento. Confira aqui antes de pagar_fatura.',
    inputSchema: { type: 'object', required: ['cartao_id'], additionalProperties: false, properties: {
      cartao_id: uuid, mes: { type: 'string', pattern: '^\\d{4}-\\d{2}$', description: 'Mês de vencimento (AAAA-MM). Padrão: fatura atual.' } } } },
  { name: 'proximos_vencimentos', title: 'Próximos vencimentos', readOnly: true,
    description: 'Tudo que vence no horizonte pedido (padrão 30 dias): contas a pagar, agendamentos e faturas de cartão, em ordem de data, com o total do período. Use para responder "o que tenho para pagar" e para escolher a melhor modalidade de um gasto novo.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {
      dias: { type: 'integer', minimum: 1, maximum: 180, description: 'Horizonte em dias. Padrão 30.' } } } },
  { name: 'simular_modalidades', title: 'Simular melhor modalidade de pagamento', readOnly: true,
    description: 'Compara pagar um valor à vista em cada conta (saldo depois, sem ficar negativo) e em cada cartão (limite disponível, dia de fechamento/vencimento, quantos dias até pagar de fato e em qual fatura cai, à vista ou parcelado). Devolve as opções ordenadas e uma recomendação explicada. Não registra nada: simule, apresente ao usuário e só lance depois da escolha dele.',
    inputSchema: { type: 'object', required: ['valor'], additionalProperties: false, properties: {
      valor, data, parcelas: { type: 'integer', minimum: 1, maximum: 120, description: 'Parcelas no cartão. Padrão 1.' } } } },
  { name: 'gerar_documento_carteira', title: 'Gerar documento da Carteira', readOnly: true,
    description: 'Gera um documento pronto para entregar ao usuário: extrato por período, resumo mensal (entradas/saídas por categoria) ou contas a pagar em aberto. Retorna os dados estruturados, um texto formatado em pt-BR e CSV (separador ;, decimais com vírgula) para colar em planilha. Totais sem dupla contagem: gasto conta na compra e pagamento de fatura é liquidação (total_pagamentos_fatura à parte). Se truncado=true, avise o usuário do aviso de truncamento do documento. Apresente o texto ao usuário; não resuma números sem mostrar o documento.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {
      tipo: { type: 'string', enum: ['extrato', 'resumo_mensal', 'contas_a_pagar'], description: 'Padrão extrato.' },
      ...periodo, conta_id: uuid, cartao_id: uuid,
      formato: { type: 'string', enum: ['texto', 'csv', 'ambos'], description: 'Padrão ambos.' } } } },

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
    description: 'Cadastra uma nova conta a pagar/dívida na Carteira com credor, valor, vencimento e categoria. Retry com a mesma chave_idempotencia devolve o mesmo id, sem duplicar.',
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

  { name: 'editar_lancamento', title: 'Editar lançamento', readOnly: false, idempotent: true,
    description: 'Edita um lançamento existente (ache o id no extrato). Despesa de cartão/conta: descrição, valor, categoria, data e vencimento da fatura. Receita/transferência de conta: só descrição e categoria (valor/data errados se corrigem com excluir_lancamento + novo lançamento, avisando o usuário).',
    inputSchema: { type: 'object', required: ['id'], additionalProperties: false, properties: {
      id: uuid, descricao: { type: 'string', maxLength: 240 }, valor,
      categoria: { type: 'string', maxLength: 100 }, data,
      vencimento_fatura: { type: 'string', description: 'Novo mês de vencimento da fatura (AAAA-MM), só despesa de cartão.' } } } },
  { name: 'excluir_lancamento', title: 'Excluir lançamento', readOnly: false, destructive: true,
    description: 'Anula um lançamento da Carteira (despesa de cartão é cancelada; receita/despesa de conta ganha estorno compensatório, preservando o histórico). Exige confirmar=true depois de o usuário confirmar. Para lançamento criado por esta conexão nas últimas 24h, prefira desfazer_lancamento.',
    inputSchema: { type: 'object', required: ['id', 'confirmar'], additionalProperties: false, properties: { id: uuid, confirmar } } },
  { name: 'criar_conta', title: 'Criar conta', readOnly: false,
    description: 'Cria uma conta na Carteira (corrente, poupança, dinheiro ou investimento), com saldo inicial opcional registrado como abertura. Não duplique: confira listar_contas antes; retry com a mesma chave_idempotencia devolve o mesmo id, sem duplicar.',
    inputSchema: { type: 'object', required: ['nome'], additionalProperties: false, properties: {
      nome: { type: 'string', maxLength: 120 }, banco: { type: 'string', maxLength: 120 },
      tipo: { type: 'string', enum: ['CHECKING', 'SAVINGS', 'CASH', 'INVESTMENT'], description: 'Padrão CHECKING.' },
      saldo_inicial: { type: 'number', minimum: 0, description: 'Saldo de abertura em reais (padrão 0).' },
      observacoes: { type: 'string', maxLength: 500 } } } },
  { name: 'editar_conta', title: 'Editar conta', readOnly: false, idempotent: true,
    description: 'Atualiza nome, banco, tipo ou observações de uma conta. Saldo não se edita aqui: use ajustar_saldo_conta.',
    inputSchema: { type: 'object', required: ['conta_id'], additionalProperties: false, properties: {
      conta_id: uuid, nome: { type: 'string', maxLength: 120 }, banco: { type: 'string', maxLength: 120 },
      tipo: { type: 'string', enum: ['CHECKING', 'SAVINGS', 'CASH', 'INVESTMENT'] },
      observacoes: { type: 'string', maxLength: 500 } } } },
  { name: 'ajustar_saldo_conta', title: 'Ajustar saldo da conta', readOnly: false, destructive: true, needsApproval: true,
    description: 'Faz o saldo da conta bater com o saldo real informado, registrando a diferença como lançamento de ajuste auditável (nunca edita o saldo direto). É movimentação de dinheiro: exige permissão de dinheiro da conexão (executa direto ou cria pedido de aprovação no app). Confira o saldo atual em listar_contas, mostre a diferença ao usuário e só envie com confirmar=true.',
    inputSchema: { type: 'object', required: ['conta_id', 'saldo_real', 'confirmar'], additionalProperties: false, properties: {
      conta_id: uuid, saldo_real: { type: 'number', minimum: 0, description: 'Saldo real atual em reais.' },
      motivo: { type: 'string', maxLength: 240 }, confirmar } } },
  { name: 'arquivar_conta', title: 'Arquivar conta', readOnly: false, destructive: true, idempotent: true,
    description: 'Arquiva uma conta (preserva o histórico; exige saldo zero e nenhum cartão ativo vinculado). Exige confirmar=true.',
    inputSchema: { type: 'object', required: ['conta_id', 'confirmar'], additionalProperties: false, properties: { conta_id: uuid, confirmar } } },
  { name: 'criar_cartao', title: 'Criar cartão', readOnly: false,
    description: 'Cadastra um cartão de crédito com limite, dias de fechamento e vencimento e conta vinculada opcional, começando zerado. Fatura já existente ou parcelas em andamento se informam no app (situação inicial do cartão). Nunca peça nem registre número completo do cartão ou CVV: só os 4 últimos dígitos. Retry com a mesma chave_idempotencia devolve o mesmo id, sem duplicar.',
    inputSchema: { type: 'object', required: ['nome', 'limite'], additionalProperties: false, properties: {
      nome: { type: 'string', maxLength: 120 }, emissor: { type: 'string', maxLength: 120 },
      bandeira: { type: 'string', maxLength: 80 },
      final: { type: 'string', pattern: '^[0-9]{4}$', description: 'Só os 4 últimos dígitos.' },
      limite: { type: 'number', minimum: 0, description: 'Limite total em reais.' },
      fecha_dia: { type: 'integer', minimum: 1, maximum: 31 },
      vence_dia: { type: 'integer', minimum: 1, maximum: 31 },
      conta_id: uuid } } },
  { name: 'editar_cartao', title: 'Editar cartão', readOnly: false, idempotent: true,
    description: 'Atualiza nome, emissor, bandeira, limite, fechamento, vencimento, conta vinculada ou situação (ACTIVE/BLOCKED) de um cartão. Não altera fatura nem limite usado. Cancelar pela edição (situacao=CANCELED) é destrutivo: exige confirmar=true depois de o usuário confirmar, igual a arquivar_cartao; sem confirmar, nada muda.',
    inputSchema: { type: 'object', required: ['cartao_id'], additionalProperties: false, properties: {
      cartao_id: uuid, nome: { type: 'string', maxLength: 120 }, emissor: { type: 'string', maxLength: 120 },
      bandeira: { type: 'string', maxLength: 80 },
      limite: { type: 'number', minimum: 0 },
      fecha_dia: { type: 'integer', minimum: 1, maximum: 31 },
      vence_dia: { type: 'integer', minimum: 1, maximum: 31 },
      conta_id: uuid, situacao: { type: 'string', enum: ['ACTIVE', 'BLOCKED', 'CANCELED'] },
      confirmar } } },
  { name: 'arquivar_cartao', title: 'Arquivar cartão', readOnly: false, destructive: true, idempotent: true,
    description: 'Arquiva um cartão (preserva o histórico; exige fatura e parcelas zeradas). Exige confirmar=true.',
    inputSchema: { type: 'object', required: ['cartao_id', 'confirmar'], additionalProperties: false, properties: { cartao_id: uuid, confirmar } } },
  { name: 'cancelar_conta_a_pagar', title: 'Cancelar conta a pagar', readOnly: false, destructive: true, idempotent: true,
    description: 'Cancela uma conta a pagar em aberto (preserva o histórico e pagamentos já feitos). Exige confirmar=true.',
    inputSchema: { type: 'object', required: ['conta_a_pagar_id', 'confirmar'], additionalProperties: false, properties: { conta_a_pagar_id: uuid, confirmar } } },
  { name: 'criar_recorrencia', title: 'Criar despesa recorrente', readOnly: false,
    description: 'Cria o modelo mensal de uma despesa recorrente (aluguel, assinatura, mensalidade) com credor, valor, dia de vencimento e origem (conta ou cartão). Depois use gerar_vencimentos_recorrencias para materializar os próximos vencimentos. Retry com a mesma chave_idempotencia devolve o mesmo id, sem duplicar.',
    inputSchema: { type: 'object', required: ['credor', 'descricao', 'valor', 'dia_vencimento'], additionalProperties: false, properties: {
      credor: { type: 'string', maxLength: 160 }, descricao: { type: 'string', maxLength: 240 }, valor,
      dia_vencimento: { type: 'integer', minimum: 1, maximum: 31 },
      categoria: { type: 'string', maxLength: 100 },
      tipo_credor: { type: 'string', enum: ['COMPANY', 'PERSON'] },
      conta_id: uuid, cartao_id: uuid,
      mes_inicio: { type: 'string', pattern: '^\\d{4}-\\d{2}$', description: 'Primeiro mês (AAAA-MM). Padrão: mês atual.' } } } },
  { name: 'editar_recorrencia', title: 'Editar despesa recorrente', readOnly: false, idempotent: true,
    description: 'Atualiza credor, descrição, valor, dia de vencimento ou categoria do modelo recorrente. Vencimentos já gerados e pagos não mudam.',
    inputSchema: { type: 'object', required: ['recorrencia_id'], additionalProperties: false, properties: {
      recorrencia_id: uuid, credor: { type: 'string', maxLength: 160 },
      descricao: { type: 'string', maxLength: 240 }, valor,
      dia_vencimento: { type: 'integer', minimum: 1, maximum: 31 },
      categoria: { type: 'string', maxLength: 100 } } } },
  { name: 'ativar_pausar_recorrencia', title: 'Ativar ou pausar recorrência', readOnly: false, idempotent: true,
    description: 'Pausa (ativa=false) ou reativa (ativa=true) uma despesa recorrente, sem apagar o modelo nem o histórico.',
    inputSchema: { type: 'object', required: ['recorrencia_id', 'ativa'], additionalProperties: false, properties: {
      recorrencia_id: uuid, ativa: { type: 'boolean' } } } },
  { name: 'gerar_vencimentos_recorrencias', title: 'Gerar vencimentos das recorrências', readOnly: false, idempotent: true,
    description: 'Materializa as contas a pagar dos próximos meses a partir das recorrências ativas (sem duplicar meses já gerados).',
    inputSchema: { type: 'object', additionalProperties: false, properties: {
      meses: { type: 'integer', minimum: 1, maximum: 12, description: 'Quantos meses à frente. Padrão 3.' } } } },
  { name: 'cancelar_agendamento', title: 'Cancelar agendamento', readOnly: false, destructive: true, idempotent: true,
    description: 'Cancela um pagamento agendado ainda pendente (ache o id em listar_pendentes). Exige confirmar=true.',
    inputSchema: { type: 'object', required: ['agendamento_id', 'confirmar'], additionalProperties: false, properties: { agendamento_id: uuid, confirmar } } },
  { name: 'efetivar_agendamento', title: 'Efetivar agendamento agora', readOnly: false, needsApproval: true,
    description: 'Efetiva hoje um pagamento agendado pendente, debitando a conta. É movimentação de dinheiro: exige permissão de dinheiro da conexão (executa direto ou cria pedido de aprovação no app). Confira saldo antes e confirme com o usuário.',
    inputSchema: { type: 'object', required: ['agendamento_id'], additionalProperties: false, properties: {
      agendamento_id: uuid, valor, data } } },

  // --- Operação pessoal: Escrita (Clientes e Contratos) ---
  { name: 'criar_cliente', title: 'Criar cliente', readOnly: false,
    description: 'Cadastra um novo cliente na conta pessoal. Retry com a mesma chave_idempotencia devolve o mesmo id, sem duplicar.',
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

// Toda escrita aceita chave_idempotencia opcional: repetir a chamada com a mesma
// chave (retry de rede, dúvida se gravou) devolve o mesmo efeito, sem duplicar.
for (const tool of TOOLS) {
  if (tool.readOnly) continue;
  const schema = tool.inputSchema as { properties?: Record<string, unknown> };
  schema.properties = { ...(schema.properties ?? {}),
    chave_idempotencia: { type: 'string', maxLength: 128,
      description: 'Chave única desta operação (ex.: UUID gerado por você). Reuse a MESMA chave ao repetir a chamada para não duplicar.' } };
}

export const SERVER_INSTRUCTIONS = [
  'Você opera a conta pessoal do usuário no CapitalFlow (Minha Carteira: contas, cartões, faturas, contas a pagar, recorrências e agendamentos; e a operação pessoal: clientes, contratos e recebimentos), em nome dele, só com as ferramentas desta conexão. Responda em pt-BR, com valores em R$ e datas dd/mm/aaaa.',
  'ANTES DE AGIR: consulte o estado atual (resumo_carteira, listar_contas, listar_cartoes, listar_contas_a_pagar, proximos_vencimentos) e use os ids devolvidos; nunca invente id, saldo, limite ou vencimento. Se faltar valor, data, conta ou cartão, ou houver ambiguidade (dois cartões parecidos, valor sem centavos claros), pergunte antes de lançar.',
  'ESCOLHER A MELHOR MODALIDADE: quando o usuário for gastar/pagar e não disser como, rode simular_modalidades e apresente as opções com o porquê: à vista na conta sai do saldo hoje (não deixe a conta negativa nem sem reserva para os vencimentos próximos); no cartão, olhe limite disponível, dia de fechamento e vencimento — comprar logo depois do fechamento joga o pagamento para a fatura seguinte e dá mais prazo sem juros, comprar na véspera do fechamento vence quase junto; parcelado só sem juros e se couber nos próximos meses (veja proximos_vencimentos). Nunca sugira pagar fatura parcial ou rotativo sem avisar que incidem juros. A escolha final é do usuário: simule, recomende com números e só lance depois do ok dele.',
  'LANÇAR SEM DUPLICAR: confira no extrato/ultimos_lancamentos se já não existe lançamento igual (mesmo valor, descrição e data) antes de registrar; em retry ou dúvida se a chamada anterior gravou, reuse a mesma chave_idempotencia e confira o extrato em vez de lançar de novo. Depois de qualquer escrita, confirme o efeito real (saldo/fatura antes e depois via listar_contas/listar_cartoes ou extrato) e mostre valor, conta/cartão, data e id. Nunca diga que fez sem ver ok:true.',
  'DINHEIRO: pagar_fatura, transferir, pagar_conta, registrar_recebimento, efetivar_agendamento e ajustar_saldo_conta são movimentação de dinheiro (permissão de dinheiro da conexão) e só com pedido claro do usuário, conferindo saldo/fatura aberta antes (detalhar_fatura, listar_contas). Se a resposta for aguardando_aprovacao, avise que ele precisa aprovar no app (Perfil > Conexões com IA) e não tente de novo. Data retroativa só quando o usuário disser que já aconteceu.',
  'DESTRUTIVO: excluir_lancamento, cancelar_*, arquivar_*, ajustar_saldo_conta e editar_cartao com situacao=CANCELED exigem você mostrar exatamente o que será anulado/arquivado/ajustado, esperar a confirmação explícita do usuário e só então enviar confirmar=true. Erro em lançamento desta conexão nas últimas 24h: prefira desfazer_lancamento.',
  'DOCUMENTOS E COMPROVANTES: para extrato, resumo do mês ou lista do que deve, use gerar_documento_carteira e entregue o texto/CSV gerado, sem recalcular por conta própria. Se o usuário enviar fatura em PDF ou comprovante em imagem, extraia os itens com cuidado, confira o total somando os itens e use importar_lancamentos_fatura (cartão), criar_conta_a_pagar/pagar_conta ou registrar_recebimento conforme o caso, mostrando o que foi gravado.',
  'CATEGORIAS: reaproveite as de listar_categorias; não crie variação de nome para a mesma coisa.',
  'LIMITES: nunca peça nem registre número completo de cartão, CVV, senha ou chave Pix de terceiros; nunca tente acessar dados de outra pessoa; a conexão só enxerga a conta do dono. Se detectar erro do sistema ou inconsistência de saldo/fatura/parcela, registre com registrar_ocorrencia_admin e avise o usuário. Se uma ferramenta negar permissão, explique que a conexão não tem aquela permissão e que ele pode criar outra em Perfil > Conexões com IA.',
].join('\n');

export type ToolOutcome = { ok: boolean; [key: string]: unknown };
export type ToolCaller = (name: string, args: Record<string, unknown>) => Promise<ToolOutcome>;

const SUPPORTED_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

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
/** Mesmo limite de bytes do JSON, devolvendo texto (formulários OAuth). */
export async function readTextBounded(req: Request, maxBytes: number): Promise<{ ok: true; value: string } | { ok: false }> {
  const length = req.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) return { ok: false };
  if (!req.body) return { ok: true, value: '' };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel().catch(() => {}); return { ok: false }; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return { ok: true, value: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch { return { ok: false }; } finally { reader.releaseLock(); }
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
        annotations: { readOnlyHint: tool.readOnly, destructiveHint: tool.destructive === true,
          idempotentHint: tool.readOnly || tool.idempotent === true, openWorldHint: false },
        outputSchema: { type: 'object', additionalProperties: true },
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
/** Access token OAuth (fluxo do Gemini e outros clientes MCP com OAuth). */
export const OAUTH_TOKEN_PATTERN = /^cfo_[0-9a-f]{64}$/;

/**
 * A chave (cfk_) vem no Bearer — é o único caminho das conexões novas, que
 * nunca geram URL com chave. A aceitação da chave no caminho
 * (/capitalflow-mcp/<chave>) é LEGADA: mantida só para não quebrar conexões
 * antigas já configuradas com o endereço antigo; não gerar nem divulgar esse
 * formato. O access token OAuth (cfo_) só no Bearer. Os dois resolvem no
 * banco para o dono e os escopos da conexão; token OAuth nunca tem mais
 * poder que a chave que o autorizou.
 */
export function extractToken(pathname: string, authorization: string | null): string | null {
  const bearer = /^Bearer\s+(\S+)$/i.exec(authorization ?? '')?.[1];
  if (bearer && (TOKEN_PATTERN.test(bearer) || OAUTH_TOKEN_PATTERN.test(bearer))) return bearer;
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
