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

/**
 * @param {ReadonlyArray<any>} expenses personal_wallet_expenses
 * @param {ReadonlyArray<any>} operations personal_wallet_account_operations
 * @param {{kind:'all'|'account'|'accounts'|'card'|'cards', accountId?:string, cardId?:string}} scope
 * @returns {Array<{id:string,date:string,month:string,category:string,description:string,
 *   cents:number,kind:'card'|'account'|'payable'|'external',cardId:string|null,
 *   accountId:string|null,installmentCount:number,finance:boolean}>}
 */
export function collectSpendingEntries(expenses, operations, scope) {
  const kind = scope?.kind || 'all';
  const wantCards = kind === 'all' || kind === 'card' || kind === 'cards';
  const wantAccounts = kind === 'all' || kind === 'account' || kind === 'accounts';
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
    const base = {
      id: 'expense:' + expense.id, date, month: date.slice(0, 7), category,
      description: String(expense.description || 'Compra'), cents: amount,
      installmentCount: Math.max(1, Number(expense.installment_count || 1) || 1),
      finance: isFinancialCategory(category),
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
    // Despesa sem cartão e sem conta paga não é gasto efetivado (pendente).
  }
  if (wantAccounts) {
    const ops = operations || [];
    const voided = new Set(ops.map(op => op?.voids_operation_id).filter(Boolean));
    const seen = new Set();
    for (const op of ops) {
      if (!op || seen.has(op.id) || op.voided_at || op.voids_operation_id || voided.has(op.id)) continue;
      seen.add(op.id);
      if (!op.from_account_id) continue;
      if (kind === 'account' && op.from_account_id !== scope.accountId) continue;
      const entryKind = op.operation_type === 'EXPENSE' ? 'account'
        : op.operation_type === 'PAYMENT' && op.category === 'Contas a pagar' ? 'payable'
        : op.operation_type === 'EXTERNAL_TRANSFER' ? 'external' : null;
      if (!entryKind) continue;
      const date = dateOnly(op.operation_date);
      const amount = cents(op.amount);
      if (!date || !amount) continue;
      const category = String(op.category || '').trim() || 'Sem categoria';
      entries.push({
        id: 'operation:' + op.id, date, month: date.slice(0, 7), category,
        description: String(op.description || 'Despesa na conta'), cents: amount,
        kind: entryKind, cardId: null, accountId: op.from_account_id,
        installmentCount: 1, finance: isFinancialCategory(category),
      });
    }
  }
  return entries;
}
