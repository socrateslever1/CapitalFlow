/**
 * Mensagens de erros de emissão: detalhes do banco ficam exclusivamente no log técnico.
 * As mensagens do formulário devem ser legíveis e não expor SQL ou dados cadastrais.
 */
export function formatContractSaveError(error: unknown, isEditing = false): string {
  const object = error && typeof error === 'object' ? error as Record<string, unknown> : {};
  const code = String(object.code ?? '').toUpperCase();
  const message = error instanceof Error
    ? error.message
    : typeof object.message === 'string'
      ? object.message
      : typeof error === 'string' ? error : '';
  const normalized = message.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/saldo insuficiente na (fonte de capital|conta) para emitir|limite disponivel do cartao insuficiente para emitir/.test(normalized)) {
    // Emissão barrada por saldo/limite (decisão de 22/12/2026): a mensagem do
    // servidor já traz disponível x necessário em português; mostrar como está.
    return message;
  }
  if (/saldo insuficiente na fonte de capital|confirme o saldo negativo/.test(normalized)) {
    return 'A fonte de capital não possui saldo suficiente. Confirme o saldo negativo ou atualize o saldo antes de continuar.';
  }
  if (/o capital mudou desde a abertura/.test(normalized)) return 'O capital mudou desde a abertura. Atualize o contrato antes de tentar novamente.';
  if (/ciclo tem juros parcialmente liquidados/.test(normalized)) return 'O ciclo tem juros parcialmente pagos ou ajustados. Utilize o recebimento ou a renegociação para preservar o histórico.';
  if (/contrato finalizado ou com acordo ativo/.test(normalized)) return 'Este contrato está finalizado ou possui um acordo ativo. O ajuste de capital não está disponível.';
  if (/proposta de pagamento ativa/.test(normalized)) return 'Existe uma proposta de pagamento ativa. Ajuste a proposta antes de alterar o capital.';
  if (/abatimento informado|abatimento supera/.test(normalized)) return 'A redução supera o capital em aberto. Confira o saldo do contrato.';
  if (/nao ha parcela aberta|nao ha parcelas em aberto/.test(normalized)) return 'Não há parcela aberta com saldo disponível para ajustar.';
  if (/process_contract_capital_edit_v1|process_contract_principal_reduction_v1/.test(normalized) && (code === 'PGRST202' || code === '42883' || /could not find|does not exist/.test(normalized))) return 'O ajuste de capital está indisponível nesta versão do servidor. Nenhuma tentativa alternativa será realizada.';
  if (/acesso nao autorizado ao contrato|usuario sem permissao/.test(normalized)) return 'Você não tem permissão para ajustar este contrato.';
  if (/fonte de capital nao encontrada|fonte de capital do contrato nao encontrada/.test(normalized)) return 'A fonte de capital não foi encontrada ou está arquivada.';
  if (/contrato recorrente com mais de uma parcela/.test(normalized)) return 'O contrato possui mais de uma parcela aberta. Revise as parcelas antes de ajustar o capital.';

  if (code === '23505' || /duplicate key|unique constraint|already exists/i.test(message)) {
    return 'Este contrato ou cadastro já existe. Atualize a lista antes de tentar novamente.';
  }
  if (code === '23503' || /foreign key constraint/i.test(message)) {
    return 'O cliente ou a fonte de capital não está mais disponível. Atualize os dados e tente novamente.';
  }
  if (code === '42501' || /row-level security|permission denied|unauthorized|forbidden/i.test(message)) {
    return 'Você não tem permissão para salvar este contrato com o perfil selecionado. Entre novamente ou verifique o acesso.';
  }
  if (code === '23514' || code === '23502' || /check constraint|not-null constraint|null value in column/i.test(message)) {
    return 'Há dados obrigatórios ou valores incompatíveis com as condições do contrato. Confira os campos.';
  }
  if (code === 'PGRST204' || code === '42703' || /schema cache|column .* does not exist/i.test(message)) {
    return 'O cadastro de contratos precisa de uma atualização do sistema. A operação foi interrompida com segurança.';
  }
  if (/failed to fetch|network|connection|timeout|offline/i.test(message)) {
    return 'Sem conexão com o servidor. Verifique a internet e a lista de contratos antes de tentar novamente.';
  }
  // Mensagens de validação de negócio escritas pelo próprio aplicativo,
  // nunca SQL, stack traces ou respostas brutas do servidor.
  const userMessages = [
    'Selecione uma fonte de capital',
    'A fonte de capital selecionada',
    'Não foi possível conferir o cartão vinculado',
    'Vincule exatamente um cartão',
    'O cartão vinculado está indisponível',
    'Crédito disponível insuficiente',
    'A compra já cobrada só pode',
    'Informe o valor exato cobrado',
    'Informe uma data válida de compra',
    'Informe uma identificação da compra',
    'Cliente marcado como Somente Capital',
    'Há uma pendência de pagamento',
    'Há contrato arquivado',
    'Não foi possível verificar o histórico de crédito',
    'Não foi possível confirmar a situação do cliente',
    'Para reduzir o capital',
    'Para ajustar o capital',
    'Não foi possível confirmar o ajuste de capital',
    'O contrato pode ter sido gravado',
    'O capital do contrato deve',
    'A distribuição deve',
    'A composição por várias fontes',
    'Perfil inválido.',
    'Entre novamente para salvar',
    'Este contrato possui um acordo',
  ];
  if (userMessages.some(prefix => normalized.startsWith(prefix.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()))) return message;
  return isEditing ? 'Não foi possível salvar o ajuste do contrato. Confira os dados atualizados antes de tentar novamente.' : 'Não foi possível emitir o contrato. Nenhuma nova tentativa automática foi realizada. Confira a lista de contratos antes de tentar novamente.';
}
