export const translateTransactionType = (type: string): string => {
  const translations: Record<string, string> = {
    LOAN_INITIAL: 'Empréstimo Inicial',
    INITIAL: 'Inicial',
    LEND_MORE: 'Novo Aporte',
    NOVO_APORTE: 'Novo Aporte',
    CAPITAL_ADVANCE_INTEREST_ADJUSTMENT: 'Ajuste de juros de aportes',
    PAYMENT_FULL: 'Quitação',
    PAYMENT_PARTIAL: 'Recebimento Parcial',
    PAYMENT_RECEIVED: 'Recebimento registrado',
    PAYMENT_IN: 'Entrada recebida',
    PAYMENT: 'Recebimento',
    FULL: 'Quitação Total',
    CUSTOM: 'Personalizado',
    PARTIAL_INTEREST: 'Juros Parciais',
    RENEW_INTEREST: 'Renovação de Juros',
    RENEW_AV: 'Renovação com Aporte',
    RENEWAL: 'Renovação',
    renewal: 'Renovação',
    ADJUSTMENT: 'Ajuste',
    ESTORNO: 'Estorno',
    ESTORNO_INVALIDADO: 'Estorno invalidado',
    REVERSAL: 'Estorno de recebimento',
    PROFIT_WITHDRAWAL: 'Retirada de lucro',
    PARTIAL_RENEWAL: 'Renovação parcial',
    CAPITALIZATION: 'Capitalização',
    FORGIVENESS: 'Dispensa de encargos',
    AGREEMENT_SCHEDULE_REBUILT: 'Parcelas do acordo reorganizadas',
    AGREEMENT_SCHEDULE_RECONCILED: 'Parcelas do acordo conciliadas',
    REFUND_SOURCE_CHANGE: 'Alteração da fonte de devolução',
    UNIFICATION_REPAIR: 'Correção de unificação',
    PRINCIPAL_CORRECTION_REDUCTION: 'Redução do capital',
    FINANCEIRO: 'Movimentação financeira',
    RECONCILIATION: 'Conciliação',
    SYSTEM: 'Sistema',
    AUDIT: 'Auditoria',
    AGREEMENT_PAYMENT: 'Recebimento de Acordo',
    AGREEMENT_PAYMENT_REVERSED: 'Estorno de Acordo',
    PAYMENT_PROFIT: 'Lucro de Juros',
    payment_profit: 'Lucro de Juros',
    PAYMENT_PRINCIPAL: 'Retorno de Capital',
    payment_principal: 'Retorno de Capital',
    PAYMENT_LATE_FEE: 'Multa e Mora',
    payment_late_fee: 'Multa e Mora',
    PAYMENT_INTEREST: 'Lucro de Juros',
    payment_interest: 'Lucro de Juros',
    PAYMENT_INTEREST_ONLY: 'Recebimento de Juros',
    payment_interest_only: 'Pagamento de Juros',
    WITHDRAWAL: 'Resgate',
    withdrawal: 'Resgate',
    DEPOSIT: 'Depósito',
    deposit: 'Depósito',
    TRANSFER: 'Transferência',
    transfer: 'Transferência',
    RENEGOTIATION_CREATED: 'Renegociação Criada',
    RENEGOTIATION_BROKEN: 'Renegociação Quebrada',
    RENEGOTIATION_ABATEMENT: 'Abatimento da Renegociação',
    AGREEMENT_SCHEDULE_UPDATED: 'Calendário do Acordo Atualizado',
    NORMAL_UNIFICATION_CREATED: 'Contratos somados (saldo congelado)',
    UNIFICATION_KEEP_INTEREST: 'Contratos somados (juros normais)',
    CAPITAL_ONLY_RECOVERY_ENABLED: 'Somente Capital Ativado',
    CAPITAL_ONLY_RECOVERY_DISABLED: 'Somente Capital Removido',
    CHARGE: 'Encargo Financeiro',
    ARCHIVE: 'Arquivamento',
    RESTORE: 'Restauração',
    EXTERNAL_WITHDRAWAL: 'Resgate Externo',
  };

  if (translations[type]) return translations[type];

  // Nunca exponha códigos internos em inglês quando o tipo é desconhecido.
  // O identificador original permanece no histórico para auditoria.
  return 'Movimentação registrada';
};

export const translateLoanStatus = (status: string): string => {
  const translations: Record<string, string> = {
    PENDING: 'Pendente',
    PAID: 'Quitado',
    LATE: 'Atrasado',
    PARTIAL: 'Parcial',
    OVERDUE: 'Atrasado',
    ACTIVE: 'Ativo',
    BROKEN: 'Quebrado',
    ARCHIVED: 'Arquivado',
    RENEGOTIATED: 'Renegociado',
    PAGO: 'Quitado',
    ATRASADO: 'Atrasado',
    ATIVO: 'Ativo',
    CANCELADO: 'Cancelado',
  };

  return translations[status] || status;
};

export const translateBillingCycle = (cycle: string): string => {
  const translations: Record<string, string> = {
    MONTHLY: 'Mensal',
    MENSAL: 'Mensal',
    BIWEEKLY: 'Quinzenal',
    QUINZENAL: 'Quinzenal',
    WEEKLY: 'Semanal',
    SEMANAL: 'Semanal',
    DAILY: 'Diário',
    DIARIO: 'Diário',
    DAILY_FREE: 'Diário Livre',
    DAILY_FIXED: 'Diário Fixo',
    DAILY_FIXED_TERM: 'Diário com Prazo Fixo',
    INSTALLMENT_FIXED: 'Parcelado Fixo',
    GIRO: 'Giro',
    REVOLVING: 'Rotativo',
  };

  if (translations[cycle]) return translations[cycle];

  return String(cycle || 'Modalidade')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

export const translateDocumentType = (type: string): string => {
  const translations: Record<string, string> = {
    MUTUO_PRE_DESEMBOLSO: 'Contrato de Empréstimo (Mútuo)',
    PRE_CONTRATO: 'Pré-Contrato Digital',
    MUTUO: 'Contrato de Mútuo',
    TERMO_ADESAO: 'Termo de Adesão',
    CONFISSAO: 'Confissão de Dívida',
    CONFISSAO_AUTO: 'Confissão de Dívida',
    CONFISSAO_UNICO: 'Confissão de Dívida',
    CONFISSAO_DIVIDA: 'Confissão de Dívida',
    NOTA_PROMISSORIA: 'Nota Promissória Digital',
    PROMISSORIA: 'Nota Promissória Digital',
    NOTIFICACAO: 'Notificação de Cobrança',
    NOTIFICACAO_EXTRAJUDICIAL: 'Notificação Extrajudicial',
    TERMO_QUITACAO: 'Termo de Quitação',
    QUITACAO: 'Termo de Quitação',
    ACORDO_EXTRAJUDICIAL: 'Acordo Extrajudicial',
  };

  if (translations[type]) return translations[type];

  return String(type || 'Documento')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

export const translateFilter = (filter: string): string => {
  const translations: Record<string, string> = {
    TODOS: 'Todos',
    ATRASADOS: 'Atrasados',
    ATRASO_CRITICO: 'Críticos',
    EM_DIA: 'Em Dia',
    QUITADO: 'Quitados',
    PAGOS: 'Quitados',
    RENEGOCIADO: 'Renegociados',
    PRAZO_EXTRA: 'Prazo extra',
    ARQUIVADOS: 'Arquivados',
    PENDENTES: 'Pendentes',
  };

  return translations[filter] || filter;
};
