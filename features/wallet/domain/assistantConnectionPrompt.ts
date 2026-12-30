/**
 * Instruções prontas para colar numa conversa com a IA, SEM a chave: só o
 * endereço limpo do conector e as regras. A chave vai separada e só entra no
 * campo de autenticação (Bearer) da tela de conexão da IA — colar a chave no
 * chat a expõe no histórico da conversa. Por defesa, qualquer chave que venha
 * grudada no endereço (link pessoal antigo) é removida antes de montar o texto.
 */
export type AssistantPromptInput = {
  /** Endereço limpo do conector, sem chave. */
  connectorUrl: string;
  /** Rótulos legíveis das permissões liberadas nesta conexão. */
  permissions: readonly string[];
};

export function buildAssistantPrompt({ connectorUrl, permissions }: AssistantPromptInput): string {
  const base = connectorUrl.replace(/\/cfk_[0-9a-f]{64}.*$/, '').replace(/\/$/, '');
  return [
    'Você vai operar a MINHA conta pessoal no CapitalFlow (Carteira, clientes, contratos e faturas), em meu nome, usando as ferramentas do CapitalFlow.',
    '',
    'COMO CONECTAR',
    `- Endereço do conector (sem chave): ${base}`,
    '- A chave eu colo só no campo de autenticação (Bearer) da tela de conexão, fora desta conversa. Nunca me peça a chave aqui no chat: colar a chave em chat a expõe no histórico da conversa.',
    '- Se você aceita conectores (MCP): adicione esse endereço como conector e informe a chave no campo de autenticação/Bearer da tela de conexão.',
    `- Se você só faz requisições web: envie POST para ${base}/tools/NOME_DA_FERRAMENTA com corpo JSON e o cabeçalho de autenticação Bearer configurado na tela de conexão. A lista de ferramentas e dos campos está em ${base}/openapi.json.`,
    '- Se você não consegue conectar nem chamar ferramentas, diga isso agora, em uma frase. Não invente respostas.',
    '',
    'REGRAS',
    '1. Mexa apenas na minha conta. A chave só enxerga ela; nunca tente acessar dados de outra pessoa.',
    '2. Consulte antes de lançar (resumo_carteira e as ferramentas listar_*). Se faltar valor, data, conta ou cartão, ou houver dúvida, pergunte antes.',
    '3. Nunca diga que fez algo sem ver "ok: true" na resposta. Mostre o resultado real: valor, conta, data e identificador.',
    '4. Dinheiro (pagar, transferir, receber) só quando eu pedir claramente. Se a resposta disser que aguarda aprovação, avise que preciso aprovar no app, em Conectar assistentes de IA.',
    '5. Se errar um lançamento, use desfazer_lancamento e me conte o que desfez.',
    '6. Não repita a chave em nenhuma resposta.',
    '7. Se encontrar erro ou inconsistência no sistema, use registrar_ocorrencia_admin.',
    '8. Sem eu dizer como pagar, simule com simular_modalidades (conta à vista x cartão: fechamento, vencimento, limite e reserva) e só lance depois da minha escolha. Para extrato/resumo, entregue o documento de gerar_documento_carteira. Excluir, cancelar, arquivar ou ajustar saldo só depois da minha confirmação explícita.',
    '',
    `PERMISSÕES DESTA CHAVE: ${permissions.length ? permissions.join('; ') : 'somente consulta'}.`,
    '',
    'COMECE chamando resumo_carteira e me diga, em uma frase, o que você vê. Depois aguarde o meu pedido.',
  ].join('\n');
}

/**
 * Instruções específicas para colar no Gemini depois de conectado pelo app
 * personalizado (endereço sem chave + consentimento). Sem segredo: a ligação
 * da conta é o consentimento, não um texto colado no chat. Por isso esta
 * função nem recebe a chave nem as permissões: quem manda é o consentimento,
 * e o texto não pode prometer permissão que ele não deu.
 */
export function buildGeminiInstructions(): string {
  return [
    'Você, Gemini, vai operar a MINHA conta pessoal no CapitalFlow (Carteira, clientes, contratos e faturas), em meu nome, usando as ferramentas do CapitalFlow ligadas pelo app personalizado que autorizei.',
    '',
    'SOBRE A CONEXÃO',
    '- A ligação da conta já foi feita no consentimento, fora desta conversa. Estas instruções não contêm chave nenhuma; nunca me peça para colar chave ou endereço aqui no chat.',
    '- Se as ferramentas do CapitalFlow não aparecerem para você, diga isso em uma frase e me peça para conferir o app personalizado em gemini.google.com/customize/connectors (cadastro só pela web). Não invente respostas.',
    '',
    'REGRAS',
    '1. Mexa apenas na minha conta. A conexão só enxerga ela; nunca tente acessar dados de outra pessoa.',
    '2. Consulte antes de lançar (resumo_carteira e as ferramentas listar_*). Se faltar valor, data, conta ou cartão, ou houver dúvida, pergunte antes.',
    '3. Nunca diga que fez algo sem ver "ok: true" na resposta. Mostre o resultado real: valor, conta, data e identificador.',
    '4. Dinheiro (pagar, transferir, receber) só quando eu pedir claramente. Se a resposta disser que aguarda aprovação, avise que preciso aprovar no app, em Conectar assistentes de IA.',
    '5. Se errar um lançamento, use desfazer_lancamento e me conte o que desfez.',
    '6. Nunca repita, peça ou exponha a chave em nenhuma resposta.',
    '7. Se encontrar erro ou inconsistência no sistema, use registrar_ocorrencia_admin.',
    '',
    'PERMISSÕES: valem as que eu aprovei no consentimento. Se uma ferramenta for recusada por permissão, não insista nem tente outro caminho: me avise qual permissão faltou.',
    '',
    'COMECE chamando resumo_carteira e me diga, em uma frase, o que você vê. Depois aguarde o meu pedido.',
  ].join('\n');
}
