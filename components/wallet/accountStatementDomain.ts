export type AccountStatementEntry = {
  id: string;
  date: string;
  label: string;
  category: string;
  // Operation badges are intentionally extensible as new ledger integrations are added.
  tag: string;
  amount: number;
};

type AccountLike = { id: string; nickname: string };
type OperationLike = {
  id: string; request_id?: string; operation_type: string;
  from_account_id: string | null; to_account_id: string | null;
  amount: number; description: string; category: string;
  operation_date: string; occurred_at?: string | null; recipient_name?: string | null;
  pix_key?: string | null; external_identifier?: string | null; created_at: string;
  charge_id?: string | null;
  contract_id?: string | null;
  installment_id?: string | null;
  voided_at?: string | null;
  voids_operation_id?: string | null;
};
type ExpenseLike = {
  id: string; account_id?: string | null; status: string;
  expense_date: string; description: string; amount: number;
};
type InvoicePaymentLike = {
  id: string; request_id?: string; card_id?: string; due_month?: string; account_id: string | null;
  amount: number; source: string; created_at: string;
};
type StatementRowLike = {
  id: string; document_hash?: string; row_key?: string; target_kind: string; target_id: string; entry_date: string;
  description: string; amount: number; category: string;
};

type PayablePaymentLink = { id: string; request_id?: string; payable_id: string; account_id: string | null; reversed_at?: string | null };
type PayableSourceLink = { payment_id: string; account_operation_id?: string | null; account_id: string | null; source_kind: string };
export type StatementOrigin = { kind: 'PAYABLE' | 'INVOICE' | 'CONTRACT'; path: string; label: string };

/** Navigate only by persisted identifiers. Ambiguous legacy rows must remain read-only. */
export function resolveStatementOrigin(
  entryId: string,
  operation: Pick<OperationLike, 'request_id' | 'operation_type' | 'from_account_id' | 'contract_id'> | undefined,
  payables: readonly PayablePaymentLink[],
  invoices: readonly InvoicePaymentLike[],
  accountId: string,
  paymentSources: readonly PayableSourceLink[] = [],
): StatementOrigin | null {
  if (operation?.contract_id) return {
    kind: 'CONTRACT', path: '/contrato/' + encodeURIComponent(operation.contract_id), label: 'Ver contrato individual',
  };
  const request = operation?.operation_type === 'PAYMENT' && operation.from_account_id === accountId
    ? operation.request_id : undefined;
  const sourcePaymentIds = new Set(request ? paymentSources.filter(source =>
    source.source_kind === 'ACCOUNT' && source.account_operation_id === entryId && source.account_id === accountId
  ).map(source => source.payment_id) : []);
  const debt = request ? payables.filter(p => !p.reversed_at &&
    ((p.request_id === request && p.account_id === accountId) || sourcePaymentIds.has(p.id))) : [];
  const invoice = invoices.filter(p => p.account_id === accountId && p.source === 'ACCOUNT' &&
    (request ? p.request_id === request : !operation && entryId === 'card-payment-' + p.id));
  if (debt.length + invoice.length !== 1) return null;
  if (debt.length === 1) return {
    kind: 'PAYABLE', path: '/carteira/dividas?divida=' + encodeURIComponent(debt[0].payable_id), label: 'Ver dívida individual',
  };
  const payment = invoice[0];
  if (!payment.card_id || !payment.due_month || !/^\d{4}-(0[1-9]|1[0-2])/.test(payment.due_month)) return null;
  return { kind: 'INVOICE', path: '/carteira/cartoes?card=' + encodeURIComponent(payment.card_id) +
    '&mes=' + encodeURIComponent(payment.due_month.slice(0, 7)), label: 'Ver fatura e opções de estorno' };
}

/** Repara descrições legadas em UTF-8 duplamente decodificado sem alterar nomes. */
export function normalizeWalletStatementDescription(description: string): string {
  return description
    .replace(/^EmprÃ©stimo concedido\s*Â·\s*/i, 'Empréstimo · ')
    .replace(/^Empréstimo concedido\s*[·-]\s*/i, 'Empréstimo · ')
    .replace(/^Empréstimo\s*·\s*/i, 'Empréstimo · ');
}

export function buildAccountStatementEntries(input: {
  accountId: string;
  accounts: AccountLike[];
  operations: OperationLike[];
  expenses: ExpenseLike[];
  invoicePayments: InvoicePaymentLike[];
  statementRows: StatementRowLike[];
  cardFundedLoanIds?: readonly string[];
}): AccountStatementEntry[] {
  const cardFundedLoanIds = new Set(input.cardFundedLoanIds || []);
  const isCardFundedAccountingEntry = (operation: OperationLike) =>
    Boolean(operation.contract_id && cardFundedLoanIds.has(operation.contract_id) &&
      (operation.operation_type === 'LOAN_DISBURSEMENT' ||
        (operation.operation_type === 'INCOME' && operation.category === 'Auditoria' &&
         operation.description.toLocaleLowerCase('pt-BR').includes('estorno: empréstimo financiado no cartão'))));
  const operationRequestIds = new Set(
    input.operations.map(operation => operation.request_id).filter(Boolean),
  );
  const operationEntries = input.operations
    .filter(operation => !operation.voided_at && !operation.voids_operation_id &&
      !isCardFundedAccountingEntry(operation) &&
      (operation.from_account_id === input.accountId || operation.to_account_id === input.accountId))
    .map(operation => {
      const incoming = operation.to_account_id === input.accountId;
      const otherId = incoming ? operation.from_account_id : operation.to_account_id;
      const other = input.accounts.find(account => account.id === otherId);
      let tag: AccountStatementEntry['tag'] = 'Movimentação';
      let category = operation.category;
      if (operation.operation_type === 'CAPITAL_TRANSFER') {
        tag = 'Transferência do Capital';
        category = 'Movimentação contábil entre fonte e conta';
      } else if (operation.operation_type === 'TRANSFER') {
        tag = 'Transferência interna';
        category = `${incoming ? 'Recebida de' : 'Enviada para'} ${other?.nickname || 'outra conta'}`;
      } else if (operation.operation_type === 'EXTERNAL_TRANSFER') {
        tag = 'PIX/TED enviado';
        category = [
          operation.recipient_name ? `Para ${operation.recipient_name}` : null,
          operation.pix_key ? `PIX ${operation.pix_key}` : null,
          operation.external_identifier ? `ID ${operation.external_identifier}` : null,
        ].filter(Boolean).join(' · ') || operation.category;
      } else if (operation.operation_type === 'PAYMENT') {
        tag = operation.category === 'Contas a pagar' ? 'Pagamento de dívida' : 'Pagamento de fatura';
      } else if (operation.operation_type === 'RECEIPT' && operation.charge_id) {
        tag = 'Cobrança recebida';
      } else if (operation.operation_type === 'RECEIPT' && operation.contract_id) {
        tag = 'Parcela recebida';
        category = operation.category || 'Recebimento de contrato';
      } else if (operation.operation_type === 'LOAN_DISBURSEMENT') {
        tag = 'Empréstimo concedido · retornável';
        category = 'A receber de cliente (volta com juros)';
      } else if (operation.operation_type === 'LOAN_REPAYMENT') {
        tag = 'Parcela recebida · retorno';
        category = operation.category || 'Parcela recebida';
      } else if (operation.operation_type === 'SAVINGS_DEPOSIT') {
        tag = 'Guardado no cofrinho';
      } else if (operation.operation_type === 'SAVINGS_WITHDRAW') {
        tag = 'Retirado do cofrinho';
      } else if (operation.operation_type === 'CAPITAL_SYNC') {
        tag = operation.category === 'Estorno de Capital' ? 'Estorno de Capital' : 'Movimentação de Capital';
      } else if (operation.operation_type === 'INCOME' && operation.category === 'Saldo inicial') {
        tag = 'Saldo inicial';
      }
      const normalizedLabel = operation.contract_id && /^(recebimento de contrato|recebimento do contrato)\s*[·-]\s*/i.test(operation.description)
        ? operation.description.replace(/^(recebimento de contrato|recebimento do contrato)\s*[·-]\s*/i, 'Recebimento de ')
        : operation.contract_id && /^empr[eé]stimo concedido\s*[·-]\s*/i.test(operation.description)
          ? operation.description.replace(/^empr[eé]stimo concedido\s*[·-]\s*/i, 'Empréstimo · ')
          : operation.operation_type === 'CAPITAL_TRANSFER' && /^transfer[eê]ncia de capital\s*[·-]\s*/i.test(operation.description)
            ? operation.description.replace(/^transfer[eê]ncia de capital\s*[·-]\s*/i, 'Capital · ')
            : operation.description;
      return {
        id: operation.id,
        date: operation.operation_date,
        label: normalizeWalletStatementDescription(normalizedLabel),
        category,
        tag,
        amount: incoming ? Number(operation.amount) : -Number(operation.amount),
      };
    });
  const legacyExpenses = input.expenses
    .filter(expense => expense.account_id === input.accountId && expense.status === 'PAID')
    .map(expense => ({
      id: `legacy-expense-${expense.id}`,
      date: expense.expense_date,
      label: expense.description,
      category: 'Despesa já registrada',
      tag: 'Movimentação' as const,
      amount: -Number(expense.amount || 0),
    }));
  const legacyInvoicePayments = input.invoicePayments
    .filter(payment => payment.account_id === input.accountId
      && payment.source === 'ACCOUNT'
      && (!payment.request_id || !operationRequestIds.has(payment.request_id)))
    .map(payment => ({
      id: `card-payment-${payment.id}`,
      date: payment.created_at,
      label: 'Pagamento de fatura',
      category: 'Cartão de crédito (registro anterior)',
      tag: 'Pagamento de fatura' as const,
      amount: -Number(payment.amount || 0),
    }));
  const importedRows = input.statementRows
    .filter(row => row.target_kind === 'ACCOUNT' && row.target_id === input.accountId)
    .map(row => ({
      id: `import-${row.id}`,
      date: row.entry_date,
      label: row.description,
      category: row.category,
      tag: 'Importado de extrato' as const,
      amount: Number(row.amount),
    }));
  return [...operationEntries, ...legacyExpenses, ...legacyInvoicePayments, ...importedRows]
    .sort((left, right) => right.date.localeCompare(left.date));
}

export type OpenInvoiceOption = {
  cardId: string;
  cardName: string;
  dueMonth: string;
  openAmount: number;
};

export function buildOpenInvoiceOptions(
  cards: Array<{ id: string; nickname: string }>,
  expenses: Array<{ id: string; card_id?: string | null }>,
  installments: Array<{ id?: string; expense_id: string; due_month: string; amount: number; paid_amount?: number; status: string }>,
): OpenInvoiceOption[] {
  const expenseCard = new Map(expenses.filter(expense => expense.card_id).map(expense => [expense.id, expense.card_id as string]));
  const totals = new Map<string, number>();
  for (const installment of installments) {
    if (installment.status !== 'PENDING') continue;
    const cardId = expenseCard.get(installment.expense_id);
    if (!cardId) continue;
    const openAmount = Math.max(0, Number(installment.amount) - Number(installment.paid_amount || 0));
    if (openAmount <= 0) continue;
    const key = `${cardId}:${installment.due_month}`;
    totals.set(key, Number(((totals.get(key) || 0) + openAmount).toFixed(2)));
  }
  return [...totals.entries()].map(([key, openAmount]) => {
    const separator = key.indexOf(':');
    const cardId = key.slice(0, separator);
    const dueMonth = key.slice(separator + 1);
    return { cardId, dueMonth, openAmount, cardName: cards.find(card => card.id === cardId)?.nickname || 'Cartão' };
  }).sort((left, right) => left.dueMonth.localeCompare(right.dueMonth) || left.cardName.localeCompare(right.cardName));
}
