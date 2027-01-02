// Definição ÚNICA de "gasto" da Carteira (somente leitura).
//
// Até 20/12/2026 havia três definições divergentes convivendo: o cartão
// "Gasto por período" (data da compra, valor total), o resumo mensal por
// categoria (todas as despesas, inclusive crédito de fatura e pendentes da
// conta, sem dívida paga/PIX) e o painel de evolução/categorias (parcelas
// pelo mês de vencimento, sem dívida paga/PIX, encargos fora do total).
// Os números se contradiziam lado a lado. Desde a reflexão de gastos
// (21/12/2026) todos consomem este extrator; o que muda entre as telas é só
// a janela (dias corridos até hoje × mês-calendário), sempre rotulada.
//
// Gasto = despesa efetivada na data do lançamento:
// - compra no cartão pelo valor total na data da compra (parcelada entra
//   inteira quando é feita, não por vencimento de parcela);
// - despesa legada paga direto da conta (expense com account_id e PAID);
// - operação de conta EXPENSE, PAYMENT de "Contas a pagar" (dívida paga) e
//   EXTERNAL_TRANSFER (PIX/TED para terceiro), não anuladas.
// Nunca é gasto novo: transferência entre contas próprias, pagamento de
// fatura (a compra já contou no cartão), cofrinho, empréstimo concedido,
// capital, receita, pendente/agendado, cancelado, fatura consolidada,
// crédito de fatura e saldo de abertura.
//
// Item 31 (25/12/2026): três naturezas de saída, derivadas da origem, sem
// migration e sem tocar valor/data/saldo (reclassificação retroativa é só
// leitura):
// - consumption: gasto de fato (compra, despesa, dívida paga, PIX p/ terceiro);
// - returnable: dinheiro que volta com juros (empréstimo/capital a cliente) —
//   sai da carteira como "a receber", NUNCA entra em gasto pessoal/reflexão/teto;
// - transfer: entre contas próprias, cofrinho, capital e pagamento de fatura
//   (liquidação; a compra já contou como consumo quando foi feita).
// Origem que prova retornável: LOAN_DISBURSEMENT, operação com contract_id ou
// categoria explícita "Empréstimo concedido" (inclusive despesa de cartão do
// empréstimo financiado e lançamento manual/radar). Categoria genérica
// "Empréstimo(s)" é AMBÍGUA (pode ser parcela do empréstimo dele): continua
// consumo, marcada ambiguous p/ conferência — nunca reclassifica em silêncio.
// Entrada de cliente (LOAN_REPAYMENT / INCOME / RECEIPT com contract_id ou
// categoria de recebimento de contrato) é retorno (principal+juros), não
// receita pessoal. PAYMENT com categoria "Outros"/vazia é consumo sinalizado
// (unclassified): pagamento que saiu da conta não some do gasto nem do teto
// só por falta de categoria — só sai com prova de fatura/transferência/
// retornável.

function normalize(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
function cents(value) {
  const amount = Math.round(Number(value) * 100);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : 0;
}
function dateOnly(value) {
  const date = String(value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
}

/** Categoria de operação financeira (encargos/tarifas): subconjunto do gasto, não exclusão. */
export function isFinancialCategory(category) {
  return /^(emprestimos?|emprestimo concedido|financiamentos?|parcelamento de fatura|juros e encargos|juros|encargos|tarifas?)$/
    .test(normalize(category));
}

const RETURNABLE_CATEGORY = /^(emprestimo concedido|emprestimo a cliente|capital emprestado|aporte a cliente)$/;
const TRANSFER_CATEGORY = /^(transferencia( interna| entre contas)?|pagamento de fatura|cartao de credito|cofrinho|movimentacao de capital|transferencia de capital)$/;
const AMBIGUOUS_CATEGORY = /^(emprestimos?|financiamentos?)$/;
const RETURN_IN_CATEGORY = /^(parcela recebida|recebimento de cliente|recebimento de contrato|pagamento de contrato|retorno de emprestimo)$/;
const INVOICE_DESC = /\b(pagamento\s+(de\s+)?fatura|pgto\.?\s*fatura|pag\.?\s*fatura|fatura\s+(do\s+)?cartao|fatura\s+\d{2}\/\d{4}|quitacao\s+(de\s+)?fatura)\b/;
const COMMITMENT_CATEGORY = /^(contas a pagar|aluguel|moradia|condominio|boletos?|contas|agua|luz|energia|internet|telefone|assinaturas?|impostos?|seguros?|financiamentos?|emprestimos?|parcelamento de fatura|juros( e encargos)?|encargos|tarifas?|dividas?|educacao|escola|faculdade|plano de saude)$/;

export function isInvoicePaymentDescription(description) {
  return INVOICE_DESC.test(normalize(description));
}

export function classifySpendBucket(category, kind) {
  if (kind === 'payable') return 'commitment';
  return COMMITMENT_CATEGORY.test(normalize(category)) ? 'commitment' : 'daily';
}

/** Natureza de uma saída pela categoria (sem origem mais forte). */
export function natureFromCategory(category) {
  const key = normalize(category);
  if (RETURNABLE_CATEGORY.test(key)) return { nature: 'returnable', ambiguous: false };
  if (TRANSFER_CATEGORY.test(key)) return { nature: 'transfer', ambiguous: false };
  if (AMBIGUOUS_CATEGORY.test(key)) return { nature: 'consumption', ambiguous: true };
  return { nature: 'consumption', ambiguous: false };
}
export function isReturnInCategory(category) {
  return RETURN_IN_CATEGORY.test(normalize(category));
}

/**
 * Operação que compõe a posição retornável (histórico completo): empréstimo
 * concedido/retorno, saída manual/radar vinculada a contrato ou com
 * categoria explícita, e entrada de cliente vinculada ou categorizada.
 * Fonte única do filtro de produção (serviço online, offline e testes).
 */
export function isReturnableOperation(op) {
  if (!op) return false;
  const type = op.operation_type;
  if (type === 'LOAN_DISBURSEMENT' || type === 'LOAN_REPAYMENT') return true;
  if (type === 'INCOME' || type === 'RECEIPT') {
    return Boolean(op.contract_id) || isReturnInCategory(op.category);
  }
  if (['EXPENSE', 'EXTERNAL_TRANSFER', 'PAYMENT', 'TRANSFER'].includes(type)) {
    return Boolean(op.contract_id) || RETURNABLE_CATEGORY.test(normalize(op.category));
  }
  return false;
}

/**
 * Tipos que a consulta de produção dos períodos (spendingOperations) traz:
 * saídas de todas as naturezas + retornos de cliente em qualquer tipo de
 * entrada (LOAN_REPAYMENT e também INCOME/RECEIPT vinculados/categorizados,
 * que collectNatureEntries reconhece como retorno). Fonte única do serviço
 * online, do filtro offline e dos testes — sem INCOME/RECEIPT aqui, o
 * retorno aparecia na posição histórica mas sumia do "já voltou" do período.
 * INCOME/RECEIPT comuns (salário etc.) são descartados na classificação.
 */
export const SPENDING_OPERATION_TYPES = [
  'EXPENSE', 'PAYMENT', 'EXTERNAL_TRANSFER', 'LOAN_DISBURSEMENT',
  'LOAN_REPAYMENT', 'INCOME', 'RECEIPT', 'TRANSFER', 'CAPITAL_SYNC',
  'CAPITAL_TRANSFER', 'SAVINGS_DEPOSIT',
];

/**
 * Tipos que podem compor a posição retornável. A consulta histórica online
 * traz esses tipos (colunas enxutas, paginado) e filtra no cliente com o
 * MESMO predicado isReturnableOperation do offline: filtro por categoria no
 * banco divergiria da normalização (caixa/acento em qualquer posição/forma
 * Unicode/espaços), e paridade online×offline vale mais que o volume extra
 * de uma carteira pessoal. Agregação no servidor exigiria RPC nova.
 */
export const RETURNABLE_OPERATION_TYPES = [
  'LOAN_DISBURSEMENT', 'LOAN_REPAYMENT', 'INCOME', 'RECEIPT',
  'EXPENSE', 'EXTERNAL_TRANSFER', 'PAYMENT', 'TRANSFER',
];

/**
 * Todas as saídas efetivadas classificadas por natureza (consumo /
 * retornável / transferência) + retornos de cliente (direction 'in').
 * Somente leitura: nenhum valor/data/saldo é alterado.
 * @param {ReadonlyArray<any>} expenses personal_wallet_expenses
 * @param {ReadonlyArray<any>} operations personal_wallet_account_operations
 * @param {{kind:'all'|'account'|'accounts'|'card'|'cards', accountId?:string, cardId?:string,
 *   cardFundedLoanIds?:ReadonlyArray<string>}} scope
 * @returns {Array<{id:string,date:string,month:string,category:string,description:string,
 *   cents:number,kind:'card'|'account'|'payable'|'external'|'loan'|'transfer'|'return',
 *   nature:'consumption'|'returnable'|'transfer',direction:'out'|'in',ambiguous:boolean,
 *   cardId:string|null,accountId:string|null,contractId:string|null,
 *   installmentCount:number,finance:boolean}>}
 */
export function collectNatureEntries(expenses, operations, scope) {
  const kind = scope?.kind || 'all';
  const wantCards = kind === 'all' || kind === 'card' || kind === 'cards';
  const wantAccounts = kind === 'all' || kind === 'account' || kind === 'accounts';
  const funded = new Set(scope?.cardFundedLoanIds || []);
  const entries = [];
  const seenExpenses = new Set();
  for (const expense of expenses || []) {
    if (!expense || seenExpenses.has(expense.id)) continue;
    seenExpenses.add(expense.id);
    if (expense.entry_type === 'INVOICE_OVERRIDE' || expense.is_invoice_credit || expense.is_opening_summary) continue;
    if (['CANCELED', 'CANCELLED', 'DELETED'].includes(String(expense.status || '').toUpperCase())) continue;
    const date = dateOnly(expense.expense_date);
    const amount = cents(expense.amount);
    if (!date || !amount) continue;
    const category = String(expense.category || '').trim() || 'Sem categoria';
    const { nature, ambiguous } = expense.contract_id
      ? { nature: 'returnable', ambiguous: false }
      : natureFromCategory(category);
    const base = {
      id: 'expense:' + expense.id, date, month: date.slice(0, 7), category,
      description: String(expense.description || 'Compra'), cents: amount,
      installmentCount: Math.max(1, Number(expense.installment_count || 1) || 1),
      finance: isFinancialCategory(category),
      nature, ambiguous, direction: 'out', contractId: expense.contract_id || null,
    };
    if (expense.card_id) {
      if (!wantCards) continue;
      if (kind === 'card' && expense.card_id !== scope.cardId) continue;
      entries.push({ ...base, kind: 'card', cardId: expense.card_id, accountId: null });
    } else if (expense.account_id && String(expense.status || '').toUpperCase() === 'PAID') {
      if (!wantAccounts) continue;
      if (kind === 'account' && expense.account_id !== scope.accountId) continue;
      entries.push({ ...base, kind: 'account', cardId: null, accountId: expense.account_id });
    }
    // Despesa sem cartão e sem conta paga não é saída efetivada (pendente).
  }
  if (wantAccounts) {
    const ops = operations || [];
    const voided = new Set(ops.map(op => op?.voids_operation_id).filter(Boolean));
    const seen = new Set();
    for (const op of ops) {
      if (!op || seen.has(op.id) || op.voided_at || op.voids_operation_id || voided.has(op.id)) continue;
      seen.add(op.id);
      const type = op.operation_type;
      const category = String(op.category || '').trim() || 'Sem categoria';
      const date = dateOnly(op.operation_date);
      const amount = cents(op.amount);
      if (!date || !amount) continue;
      const base = {
        id: 'operation:' + op.id, date, month: date.slice(0, 7), category,
        description: String(op.description || 'Movimentação na conta'), cents: amount,
        cardId: null, installmentCount: 1, finance: isFinancialCategory(category),
        contractId: op.contract_id || null,
      };
      const inScope = accountId => kind !== 'account' || accountId === scope.accountId;
      // Retorno de cliente: principal+juros voltando, não receita pessoal.
      if (type === 'LOAN_REPAYMENT' || ((type === 'INCOME' || type === 'RECEIPT')
          && (op.contract_id || isReturnInCategory(category)))) {
        // Retorno sem conta de destino entra no escopo geral, não some.
        if (op.to_account_id ? !inScope(op.to_account_id) : kind === 'account') continue;
        entries.push({ ...base, kind: 'return', nature: 'returnable', direction: 'in',
          ambiguous: false, accountId: op.to_account_id || null });
        continue;
      }
      if (!op.from_account_id) {
        // Empréstimo concedido sem conta de origem entra no escopo geral.
        if (type !== 'LOAN_DISBURSEMENT' || kind === 'account') continue;
        if (op.contract_id && funded.has(op.contract_id)) continue;
        entries.push({ ...base, kind: 'loan', nature: 'returnable', direction: 'out',
          ambiguous: false, accountId: null });
        continue;
      }
      if (!inScope(op.from_account_id)) continue;
      // Empréstimo financiado no cartão já aparece como despesa retornável do
      // cartão; o LOAN_DISBURSEMENT legado do mesmo contrato não duplica.
      if (type === 'LOAN_DISBURSEMENT' && op.contract_id && funded.has(op.contract_id)) continue;
      let entryKind = null; let nature = null; let ambiguous = false;
      if (type === 'LOAN_DISBURSEMENT') { entryKind = 'loan'; nature = 'returnable'; }
      else if (op.contract_id
        && ['EXPENSE', 'EXTERNAL_TRANSFER', 'PAYMENT', 'TRANSFER'].includes(type)) {
        // Vínculo com contrato/cliente vence qualquer categoria/tipo de saída.
        entryKind = 'loan'; nature = 'returnable';
      } else if (type === 'TRANSFER' || type === 'CAPITAL_TRANSFER' || type === 'CAPITAL_SYNC'
        || type === 'SAVINGS_DEPOSIT') { entryKind = 'transfer'; nature = 'transfer'; }
      else if (type === 'PAYMENT' && category === 'Contas a pagar') {
        entryKind = 'payable'; nature = 'consumption';
      } else if (type === 'PAYMENT') {
        // Liquidação de fatura reconhecida pela categoria OU pela descrição explícita de fatura.
        ({ nature, ambiguous } = natureFromCategory(category));
        if (nature === 'transfer' || isInvoicePaymentDescription(op.description)) {
          entryKind = 'transfer'; nature = 'transfer'; ambiguous = false;
        }
        else if (nature === 'returnable') entryKind = 'loan';
        else if (/^(sem categoria|outros)$/.test(normalize(category))) {
          entryKind = 'payable'; ambiguous = true; base.unclassified = true;
        } else { entryKind = 'payable'; ambiguous = true; }
      } else if (type === 'EXPENSE' || type === 'EXTERNAL_TRANSFER') {
        entryKind = type === 'EXPENSE' ? 'account' : 'external';
        ({ nature, ambiguous } = natureFromCategory(category));
        if (nature === 'consumption' && isInvoicePaymentDescription(op.description)) {
          entryKind = 'transfer'; nature = 'transfer'; ambiguous = false;
        }
      }
      if (!entryKind) continue;
      entries.push({ ...base, kind: entryKind, nature, ambiguous, direction: 'out',
        bucket: nature === 'consumption' ? classifySpendBucket(category, entryKind) : null,
        accountId: op.from_account_id });
    }
  }
  return entries;
}

/** Gasto de fato (consumo): a definição única de "gasto" de todas as telas. */
export function collectSpendingEntries(expenses, operations, scope) {
  // unclassified (PAYMENT sem categoria) é subconjunto sinalizado do
  // consumo, não exclusão: entra no gasto/teto até ser classificado.
  return collectNatureEntries(expenses, operations, scope)
    .filter(entry => entry.nature === 'consumption' && entry.direction === 'out');
}
