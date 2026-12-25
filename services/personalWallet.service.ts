
export type WalletCardOpeningPayload = {
  used_limit: number;
  invoice_amount: number;
  future_amount: number;
  future_months: number;
  invoice_month: string;
  invoice_state?: 'OPEN' | 'CLOSED';
};

export type WalletRecurringObligation = {
  id: string; owner_user_id: string; kind: 'EXPENSE' | 'DEBT'; description: string; creditor_name: string;
  creditor_type: 'PERSON' | 'COMPANY'; category: string; amount: number; due_day: number;
  origin_type: 'ACCOUNT' | 'CARD'; origin_account_id: string | null; origin_card_id: string | null;
  start_month: string; active: boolean; created_at: string;
  /** Último mês cobrado (serviço encerrado). */
  end_month?: string | null;
  archived_at?: string | null;
};
export type WalletRecurringIssue = { reference_month: string; payable_id: string; status: string; due_date: string | null; amount: number; paid: boolean };
export type WalletRecurringObligationInput = {
  description: string; creditor_name: string; creditor_type: 'PERSON' | 'COMPANY'; category: string;
  amount: number; due_day: number; origin_type: 'ACCOUNT' | 'CARD'; origin_id: string;
};
import { supabase } from '../lib/supabase';
import { filterCurrentWalletRows, type WalletResetArchive } from '../features/wallet/domain/walletResetScope';
import { generateUUID } from '../utils/generators';
import { getCardCreditPosition } from '../components/wallet/invoiceStatementDomain';
import type { CapitalSource } from '../types';
import type { BankAccountDetails } from '../features/wallet/domain/bankAccountDetails';
import type { AnyCardVaultEnvelope, WrappedWalletMasterKey } from '../features/wallet/domain/cardVault';
import { CardRegistrationError, type CompleteCardRegistration } from '../features/wallet/domain/cardRegistration';
import { signWalletImagePaths } from '../features/wallet/services/walletImageSigning';
import { loadAllWalletRows } from '../features/wallet/services/walletCompleteRead';
import { assertWalletOnlineForWrite, guardWalletWrites } from '../features/wallet/services/walletOfflineGuard';
import { businessDateInManaus } from '../utils/businessDate';
import { isReturnableOperation, RETURNABLE_OPERATION_TYPES, SPENDING_OPERATION_TYPES } from '../features/wallet/domain/walletSpendingCanonical.mjs';

const ISO_DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * Normaliza a data de pagamento de uma conta a pagar:
 * - Hoje (ou ausente) retorna `null` para manter compatibilidade com a assinatura RPC atual.
 * - Passado retorna `YYYY-MM-DD` para registro retroativo.
 * - Futuro lança erro (deve seguir pelo fluxo de agendamento).
 */
export function resolveRetroactivePaymentDate(
  paymentDate?: string | null,
  today: string = businessDateInManaus(),
): string | null {
  const trimmed = String(paymentDate || '').trim();
  if (!trimmed) return null;
  if (!ISO_DATE_PATTERN.test(trimmed)) {
    throw new Error('Informe uma data de pagamento válida.');
  }
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
    throw new Error('Informe uma data de pagamento válida.');
  }
  if (trimmed > today) {
    throw new Error('Pagamentos futuros devem ser agendados e não liquidados hoje.');
  }
  return trimmed < today ? trimmed : null;
}

const CARD_IMAGES_BUCKET = 'personal-wallet-cards';
const ACCOUNT_IMAGES_BUCKET = 'personal-wallet-accounts';
const PAYABLE_RECEIPTS_BUCKET = 'personal-wallet-payable-receipts';
const MAX_CARD_IMAGE_SIZE = 5 * 1024 * 1024;
const CARD_IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};


export type WalletRecurringIncome = {
  id: string; user_id: string; description: string; category: string; amount: number;
  receipt_day: number; destination_account_id: string; active: boolean; created_at: string;
};
/** Lançamento pendente da conta (Fase 2.3B): não altera saldo até ser efetivado. */
export type WalletPendingOperation = {
  id: string; account_id: string; direction: 'IN' | 'OUT'; description: string; category: string;
  amount: number; posted_amount: number; expected_date: string; status: 'PENDING' | 'POSTED' | 'CANCELED'; created_at: string;
};
export type WalletRecurringReceipt = { id: string; income_id: string; reference_month: string; operation_id: string };

export type PersonalWalletAccount = {
  id: string;
  created_at?: string | null;
  nickname: string;
  bank_name: string | null;
  account_type: string;
  balance: number;
  pix_key?: string | null;
  pix_key_type?: string | null;
  image_path?: string | null;
  image_url?: string | null;
  notes?: string | null;
  institution_key?: string | null;
  capital_source_id?: string | null;
  archived_at?: string | null;
  bank_details?: BankAccountDetails;
};

export type PersonalWalletCard = {
  id: string;
  has_protected_data?: boolean;
  nickname: string;
  issuer: string | null;
  brand: string | null;
  last_four: string | null;
  cardholder_name?: string | null;
  expiry_month?: number | null;
  expiry_year?: number | null;
  credit_limit: number;
  used_limit: number;
  closing_day: number | null;
  due_day: number | null;
  current_bill: number;
  status: string;
  image_path?: string | null;
  image_url?: string | null;
  notes?: string | null;
  account_id?: string | null;
  institution_key?: string | null;
  primary_color?: string | null;
  available_limit?: number;
  opening_unallocated_amount?: number;
  initial_future_installments_balance?: number;
  initial_balance_occurred_at?: string | null;
  opening_invoice_state?: 'OPEN' | 'CLOSED' | null;
  opening_invoice_month?: string | null;
  invoice_cancel_requests?: Record<string, unknown>;
  /** Regra do ciclo: dia fixo ou N dias antes do vencimento. */
  closing_mode?: 'FIXED_DAY' | 'DAYS_BEFORE_DUE' | null;
  closing_days_before_due?: number | null;
  /** Vencimento em sábado, domingo ou feriado nacional passa para o próximo dia útil. */
  due_business_days?: boolean | null;
  /** Aviso de fatura no celular (padrão ligado). */
  push_reminders?: boolean | null;
  /** Regras vigentes por mês (a mudança no cartão vale do mês da edição em diante). */
  cycle_settings?: WalletCardCycleSetting[];
  /** Fechamento e vencimento reais informados por mês (YYYY-MM-01 → data). */
  invoice_closing_dates?: Record<string, string>;
  invoice_due_dates?: Record<string, string>;
};

type CardDateFact = { card_id: string; due_month: string; due_date?: string | null; closing_date?: string | null };

/** Anexa ao cartão as regras de ciclo por mês e as datas reais informadas por fatura. */
const withCardCycleData = (
  card: PersonalWalletCard,
  settings: readonly WalletCardCycleSetting[] | null | undefined,
  facts: readonly CardDateFact[] | null | undefined,
): PersonalWalletCard => {
  const closing: Record<string, string> = {};
  const due: Record<string, string> = {};
  for (const fact of facts || []) {
    if (fact.card_id !== card.id) continue;
    const month = String(fact.due_month).slice(0, 7) + '-01';
    if (fact.closing_date) closing[month] = String(fact.closing_date).slice(0, 10);
    if (fact.due_date) due[month] = String(fact.due_date).slice(0, 10);
  }
  return {
    ...card,
    cycle_settings: (settings || []).filter(setting => setting.card_id === card.id),
    invoice_closing_dates: closing,
    invoice_due_dates: due,
  };
};

export type WalletCardCycleSetting = {
  card_id: string;
  effective_month: string;
  closing_mode: 'FIXED_DAY' | 'DAYS_BEFORE_DUE';
  closing_day: number | null;
  closing_days_before_due: number | null;
  due_day: number | null;
  due_business_days: boolean;
};

export type PersonalWalletPayable = {
  id: string;
  creditor_name: string;
  creditor_type: 'PERSON' | 'COMPANY';
  description: string;
  amount: number;
  total_amount: number;
  outstanding_balance: number;
  due_date: string | null;
  status: 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'CANCELED';
  creditor_document?: string | null;
  category?: string;
  origin_type?: 'ACCOUNT' | 'CARD' | 'CASH' | null;
  origin_account_id?: string | null;
  origin_card_id?: string | null;
  interest_rate: number;
  fine_percent: number;
  proof_path?: string | null;
  notes?: string | null;
  paid_at?: string | null;
  created_at: string;
  updated_at?: string;
};

export type PersonalWalletPayablePayment = {
  id: string;
  request_id?: string;
  reversed_at?: string | null;
  payable_id: string;
  account_id: string | null;
  card_id?: string | null;
  amount: number;
  proof_path: string | null;
  paid_at: string;
};

export type PersonalWalletPayablePaymentSource = {
  id: string;
  account_operation_id?: string | null;
  payment_id: string;
  source_kind: 'ACCOUNT' | 'CARD';
  account_id: string | null;
  card_id: string | null;
  expense_id: string | null;
  principal_amount: number;
  interest_rate: number;
  interest_amount: number;
};

export type PersonalWalletExpense = {
  /** false: continua na fatura, mas não consome o limite do cartão. */
  affects_limit?: boolean;
  id: string;
  description: string;
  amount: number;
  category: string;
  expense_date: string;
  due_date: string | null;
  status: string;
  installment_count: number;
  account_id?: string | null;
  card_id?: string | null;
  notes?: string | null;
  entry_type?: 'PURCHASE' | 'INVOICE_OVERRIDE';
  is_invoice_credit?: boolean;
  invoice_due_month?: string | null;
  request_id?: string | null;
  mutation_requests?: Record<string, unknown>;
  is_opening_summary?: boolean;
  created_at?: string;
};

export type PersonalWalletExpenseInstallment = {
  id: string;
  expense_id: string;
  installment_number: number;
  due_month: string;
  amount: number;
  paid_amount?: number;
  opening_invoice_id?: string | null;
  status: 'PENDING' | 'PAID' | 'CANCELED';
};

export type PersonalWalletInvoicePayment = {
  id: string;
  request_id: string;
  card_id: string;
  due_month: string;
  account_id: string | null;
  amount: number;
  source: 'MANUAL' | 'ACCOUNT';
  created_at: string;
};

export type WalletAccountOperation = {
  id: string;
  request_id: string;
  operation_type: 'INCOME' | 'RECEIPT' | 'EXPENSE' | 'PAYMENT' | 'TRANSFER' | 'EXTERNAL_TRANSFER' | 'LOAN_DISBURSEMENT' | 'LOAN_REPAYMENT' | 'CAPITAL_SYNC' | 'SAVINGS_DEPOSIT' | 'SAVINGS_WITHDRAW';
  from_account_id: string | null;
  to_account_id: string | null;
  amount: number;
  description: string;
  category: string;
  operation_date: string;
  recipient_name?: string | null;
  pix_key?: string | null;
  external_identifier?: string | null;
  occurred_at?: string | null;
  charge_id?: string | null;
  contract_id?: string | null;
  installment_id?: string | null;
  voided_at?: string | null;
  voids_operation_id?: string | null;
  created_at: string;
};

export type WalletStatementRow = {
  id: string;
  expense_id?: string | null;
  target_kind: 'ACCOUNT' | 'CARD';
  target_id: string;
  document_hash: string;
  row_key: string;
  entry_date: string;
  description: string;
  amount: number;
  category: string;
};

/** Read-only issuer observation. Never use this record as a payment/ledger event. */
export type WalletCardInvoiceFacts = {
  id: string;
  card_id: string;
  due_month: string;
  due_date: string | null;
  issuer: string | null;
  invoice_total: number | null;
  minimum_payment: number | null;
  credit_limit: number | null;
  used_limit: number | null;
  available_limit: number | null;
  future_installments: number | null;
  source_hash: string | null;
  source_type: 'PDF' | 'OFX' | 'MANUAL';
  observed_at: string;
  updated_at: string;
};

export type WalletIssuerInvoiceCommit = {
  facts: WalletCardInvoiceFacts;
  due_month: string;
  financial_applied: boolean;
  replayed: boolean;
  note: string;
};

export type SaveWalletCardInvoiceFacts = {
  cardId: string;
  dueMonth: string;
  dueDate: string | null;
  issuer: string | null;
  invoiceTotal: number | null;
  minimumPayment: number | null;
  creditLimit: number | null;
  usedLimit: number | null;
  availableLimit: number | null;
  futureInstallments: number | null;
  sourceHash: string | null;
  sourceType: 'PDF' | 'OFX' | 'MANUAL';
};

export type PersonalWalletCharge = {
  id: string;
  owner_user_id: string;
  account_id: string;
  provider: 'STATIC_PIX';
  status: 'PENDING' | 'PAID';
  amount: number;
  currency: 'BRL';
  description: string;
  create_request_id: string;
  settled_request_id?: string | null;
  settled_amount?: number | null;
  settlement_occurred_at?: string | null;
  paid_at?: string | null;
  created_at: string;
};
export type RecordWalletOperation = {
  type: Exclude<WalletAccountOperation['operation_type'], 'EXTERNAL_TRANSFER' | 'CAPITAL_SYNC' | 'SAVINGS_DEPOSIT' | 'SAVINGS_WITHDRAW'>;
  fromAccountId: string | null;
  toAccountId: string | null;
  amount: number;
  description: string;
  category: string;
  date: string;
  requestId: string;
};
export type CreatePersonalWalletExpense = {
  description: string;
  amount: number;
  category: string;
  expense_date: string;
  due_date?: string | null;
  account_id?: string | null;
  card_id?: string | null;
  status?: 'PENDING' | 'PAID';
  installment_count?: number;
  recurrence?: string | null;
  notes?: string | null;
  requestId?: string;
};

export type UpdatePersonalWalletExpense = {
  expenseId: string;
  description: string;
  amount: number;
  category: string;
  expenseDate: string;
  dueDate?: string | null;
  notes?: string | null;
};

const getActiveWalletReset = async (): Promise<WalletResetArchive | null> => {
  const { data, error } = await supabase.from('personal_wallet_reset_archives')
    .select('archived_at,hidden_ids,restored_at').is('restored_at', null).maybeSingle();
  if (error) throw new Error('Não foi possível confirmar o marco de reinício da Minha Carteira.');
  return (data as WalletResetArchive | null) ?? null;
};

const personalWalletServiceImpl = {
  /**
   * Vínculo opcional: RPC existente valida proprietário, saldo idêntico,
   * exclusividade da fonte e serialização. Não altera registros históricos.
   */
  async transferCapitalSourceToAccount(input: {
    profileId: string; sourceId: string; accountId: string;
    amount: number; requestId: string;
    /** Data da movimentação (YYYY-MM-DD, America/Manaus); hoje/ausente omite o parâmetro. */
    operationDate?: string;
  }): Promise<{ operation_id: string; amount: number; idempotent_replay: boolean }> {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuid.test(input.profileId) || !uuid.test(input.sourceId)
      || !uuid.test(input.accountId) || !uuid.test(input.requestId)) {
      throw new Error('Perfil, origem ou destino inválidos.');
    }
    if (!Number.isFinite(input.amount) || input.amount <= 0
      || input.amount > 999999999.99
      || Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001) {
      throw new Error('Informe uma quantia válida em reais e centavos.');
    }
    const retroactiveDate = resolveRetroactivePaymentDate(input.operationDate);
    assertWalletOnlineForWrite();
    const { data, error } = await supabase.rpc('capital_source_transfer_to_wallet', {
      p_profile_id: input.profileId,
      p_source_id: input.sourceId,
      p_account_id: input.accountId,
      p_amount: input.amount,
      p_request_id: input.requestId,
      ...(retroactiveDate ? { p_operation_date: retroactiveDate } : {}),
    });
    if (error) throw new Error(error.code === 'PGRST202' && retroactiveDate
      ? 'Movimentação com data retroativa aguarda atualização do banco de dados.'
      : error.message);
    if (!data || typeof data !== 'object' || typeof (data as any).operation_id !== 'string') {
      throw new Error('Movimentação não confirmada pelo banco de dados.');
    }
    return data as { operation_id: string; amount: number; idempotent_replay: boolean };
  },

  async linkAccountCapitalSource(accountId: string, sourceId: string | null): Promise<void> {
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(accountId)) {
      throw new Error('Selecione uma conta válida.');
    }
    if (sourceId !== null && !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(sourceId)) {
      throw new Error('Selecione uma fonte válida.');
    }
    const { data, error } = await supabase.rpc('personal_wallet_link_capital_source', {
      p_account_id: accountId,
      p_capital_source_id: sourceId,
    });
    if (error) {
      console.error('[Carteira] Falha ao vincular fonte de capital:', error);
      throw new Error('Não foi possível vincular. Confira a propriedade e a igualdade dos saldos.');
    }
    if (data !== true) throw new Error('O vínculo não foi confirmado pelo servidor.');
  },

  async ownerId() {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user?.id) throw new Error('Sessão não encontrada.');
    return data.user.id;
  },

  async getStatementRowsForReview(
    kind: 'ACCOUNT' | 'CARD', targetId: string, dates: readonly string[],
  ): Promise<WalletStatementRow[]> {
    if (!targetId || !dates.length || dates.some(date => !/^\d{4}-\d{2}-\d{2}$/.test(date)))
      throw new Error('Destino ou datas da importação inválidos.');
    const orderedDates = [...dates].sort();
    const result = await loadAllWalletRows<WalletStatementRow>((from, to) => supabase
      .from('personal_wallet_statement_rows').select('*')
      .eq('target_kind', kind).eq('target_id', targetId)
      .gte('entry_date', orderedDates[0]).lte('entry_date', orderedDates[orderedDates.length - 1])
      .order('entry_date', { ascending: false }).order('id', { ascending: false }).range(from, to));
    const linkedExpenseIds = [...new Set(result.data.flatMap(row => row.expense_id ? [row.expense_id] : []))];
    if (!linkedExpenseIds.length) return result.data;
    const { data: linkedExpenses, error } = await supabase
      .from('personal_wallet_expenses').select('id,status').in('id', linkedExpenseIds);
    if (error) throw new Error(error.message);
    const canceledExpenseIds = new Set((linkedExpenses || [])
      .filter(expense => expense.status === 'CANCELED').map(expense => expense.id));
    return result.data.filter(row => !row.expense_id || !canceledExpenseIds.has(row.expense_id));
  },

  /**
   * Fast path for the wallet overview. It retrieves every purchase and
   * installment necessary to calculate card cycles accurately, but does
   * not fetch unrelated statement/operation/history tables or sign images.
   * Financial writes remain in the existing canonical RPCs.
   */
  async loadOverview() {
    const walletReset = await getActiveWalletReset();
    // Saídas desde a janela mais antiga da reflexão/resumo por categoria:
    // mês anterior (mesmos dias) e os 30 dias anteriores aos últimos 30
    // (comparação da reflexão), em Manaus. Sem isso o período anterior
    // viria truncado e o veredito compararia contra base incompleta.
    const spendingSince = (() => {
      const now = new Date();
      const previousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
      const [y, m, d] = businessDateInManaus().split('-').map(Number);
      const last60 = new Date(Date.UTC(y, m - 1, d - 59)).toISOString().slice(0, 10);
      return previousMonth < last60 ? previousMonth : last60;
    })();
    const [accounts, cards, expenses, installments, invoicePayments, payables, recurringIncomes, recurringReceipts, cardInvoiceDates, spendingOperations, cycleSettings, pendingOperations] =
      await Promise.all([
        loadAllWalletRows((from, to) => supabase.from('personal_wallet_accounts').select('*').order('created_at', { ascending: false }).order('id').range(from, to)),
        loadAllWalletRows((from, to) => supabase.from('personal_wallet_cards').select('*').order('created_at', { ascending: false }).order('id').range(from, to)),
        loadAllWalletRows((from, to) => supabase.from('personal_wallet_expenses').select('*').order('expense_date', { ascending: false }).order('id').range(from, to)),
        loadAllWalletRows((from, to) => supabase.from('personal_wallet_expense_installments').select('*').order('due_month', { ascending: true }).order('id').range(from, to)),
        loadAllWalletRows((from, to) => supabase.from('personal_wallet_invoice_payments')
          .select('id,request_id,card_id,due_month,account_id,amount,source,created_at')
          .is('reversed_at', null)
          .order('created_at', { ascending: false }).order('id').range(from, to)),
        loadAllWalletRows((from, to) => supabase.from('personal_wallet_payables').select('*').order('due_date', { ascending: true, nullsFirst: false }).order('id').range(from, to)),
        loadAllWalletRows((from, to) => supabase.from('personal_wallet_recurring_incomes').select('*').order('receipt_day', { ascending: true }).order('id').range(from, to)),
        loadAllWalletRows((from, to) => supabase.from('personal_wallet_recurring_receipts').select('id,income_id,reference_month,operation_id')
          .order('reference_month', { ascending: false }).order('id').range(from, to)),
        // Lightweight invoice metadata: exact issuer due dates may differ from
        // the generic day configured for the card. No PAN or sensitive fields.
        loadAllWalletRows((from, to) => supabase.from('personal_wallet_card_invoice_facts').select('card_id,due_month,due_date,closing_date,available_limit,updated_at')
          .order('due_month', { ascending: false }).order('card_id').range(from, to)),
        // Naturezas (item 31): consumo + retornável + transferência/retorno
        // na mesma janela, com contract_id p/ classificar pela origem.
        loadAllWalletRows((from, to) => supabase.from('personal_wallet_account_operations')
          .select('id,operation_type,from_account_id,to_account_id,amount,category,description,operation_date,voided_at,voids_operation_id,contract_id')
          .in('operation_type', [...SPENDING_OPERATION_TYPES])
          .gte('operation_date', spendingSince)
          .order('operation_date', { ascending: false }).order('id').range(from, to)),
        loadAllWalletRows((from, to) => supabase.from('personal_wallet_card_cycle_settings')
          .select('card_id,effective_month,closing_mode,closing_day,closing_days_before_due,due_day,due_business_days')
          .order('card_id').order('effective_month').range(from, to)),
        loadAllWalletRows((from, to) => supabase.from('personal_wallet_pending_operations')
          .select('id,account_id,direction,description,category,amount,posted_amount,expected_date,status,created_at')
          .eq('status', 'PENDING').order('expected_date', { ascending: true }).order('id').range(from, to)),
      ]);
    // Posição retornável: histórico completo (empréstimo, retorno, manual/
    // radar vinculado ou categorizado) pelo filtro canônico de produção.
    // Leitura separada e tolerante: se falhar, a visão geral carrega sem a
    // posição (sinalizada indisponível) em vez de derrubar a tela. Colunas
    // enxutas e tipos possíveis no banco, predicado canônico no cliente
    // (paridade online×offline); agregação no servidor exigiria RPC nova.
    const [returnableResult, cardFundingResult] = await Promise.allSettled([
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_account_operations')
        .select('id,operation_type,from_account_id,to_account_id,amount,category,description,operation_date,voided_at,voids_operation_id,contract_id')
        .in('operation_type', [...RETURNABLE_OPERATION_TYPES])
        .order('operation_date', { ascending: false }).order('id').range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('loan_card_wallet_charges')
        .select('loan_id').order('loan_id').range(from, to)),
    ]);
    // Mesmo predicado do offline (paridade online×offline na posição).
    const returnableOperations = returnableResult.status === 'fulfilled'
      ? { data: (returnableResult.value.data || []).filter(op => isReturnableOperation(op)) }
      : { data: [] };
    const cardFunding = cardFundingResult.status === 'fulfilled'
      ? cardFundingResult.value : { data: [] };
    // Sem o vínculo de cartão financiado a linha retornável duplicaria em
    // silêncio: qualquer falha das duas leituras marca indisponível.
    const returnableUnavailable = returnableResult.status !== 'fulfilled'
      || cardFundingResult.status !== 'fulfilled';
    const loadedExpenses = filterCurrentWalletRows((expenses.data || []) as PersonalWalletExpense[], walletReset, 'expenses');
    const loadedInstallments = filterCurrentWalletRows((installments.data || []) as PersonalWalletExpenseInstallment[], walletReset, 'installments');
    const calculatedCards = filterCurrentWalletRows((cards.data || []) as PersonalWalletCard[], walletReset, 'cards')
      .map(card => withCardCycleData(card, cycleSettings.data as WalletCardCycleSetting[], cardInvoiceDates.data as CardDateFact[])).map(card => {
      const initialFuture = Math.max(
        Number(card.initial_future_installments_balance || 0),
        Number(card.opening_unallocated_amount || 0),
      );
      const usedLimit = getCardCreditPosition(
        { ...card, initial_future_installments_balance: initialFuture },
        loadedExpenses, loadedInstallments,
      ).committedLimit;
      return {
        ...card,
        initial_future_installments_balance: initialFuture,
        opening_unallocated_amount: initialFuture,
        used_limit: usedLimit,
        available_limit: Math.max(0, Math.round((Number(card.credit_limit || 0) - usedLimit) * 100) / 100),
      };
    });
    return {
      accounts: filterCurrentWalletRows((accounts.data || []) as PersonalWalletAccount[], walletReset, 'accounts').filter(account => !account.archived_at),
      cards: calculatedCards,
      expenses: loadedExpenses,
      installments: loadedInstallments,
      invoicePayments: filterCurrentWalletRows((invoicePayments.data || []) as PersonalWalletInvoicePayment[], walletReset, 'invoicePayments'),
      payables: filterCurrentWalletRows((payables.data || []) as PersonalWalletPayable[], walletReset, 'payables'),
      recurringIncomes: filterCurrentWalletRows((recurringIncomes.data || []) as WalletRecurringIncome[], walletReset, 'recurringIncomes'),
      recurringReceipts: filterCurrentWalletRows((recurringReceipts.data || []) as WalletRecurringReceipt[], walletReset, 'recurringReceipts'),
      spendingOperations: filterCurrentWalletRows((spendingOperations.data || []) as WalletAccountOperation[], walletReset, 'accountOperations'),
      returnableOperations: filterCurrentWalletRows((returnableOperations.data || []) as WalletAccountOperation[], walletReset, 'accountOperations'),
      cardFundedLoanIds: (cardFunding.data || []).map(row => String(row.loan_id)),
      returnableUnavailable,
      pendingOperations: visiblePendingOperations(pendingOperations.data,
        filterCurrentWalletRows((accounts.data || []) as PersonalWalletAccount[], walletReset, 'accounts')),
      cardInvoiceDates: ((cardInvoiceDates.data || []) as Array<{ card_id: string; due_month: string; due_date: string | null }>).filter(fact => calculatedCards.some(card => card.id === fact.card_id)),
      // Same issuer reference used by the card details. Optional bank facts
      // must not be confused with the calculated ledger balance.
      bankAvailableReferences: ((cardInvoiceDates.data || []) as Array<{
        card_id: string; due_month: string; available_limit: number | null; updated_at: string;
      }>).filter(fact => calculatedCards.some(card => card.id === fact.card_id)
        && fact.available_limit != null),
    };
  },

  async load() {
    const walletReset = await getActiveWalletReset();
    const [accounts, cards, expenses, installments, invoicePayments, accountOperations, statementRows, payables, payablePayments, payablePaymentSources, recurringIncomes, recurringReceipts, recurringObligations, recurringObligationIssues, capitalSources, cardInvoiceFacts, cycleSettings, pendingOperations] = await Promise.all([
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_accounts').select('*').order('created_at', { ascending: false }).order('id').range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_cards').select('*').order('created_at', { ascending: false }).order('id').range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_expenses').select('*').order('expense_date', { ascending: false }).order('id').range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_expense_installments').select('*').order('due_month', { ascending: true }).order('id').range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_invoice_payments').select('id,request_id,card_id,due_month,account_id,amount,source,created_at').is('reversed_at', null).order('created_at', { ascending: false }).order('id').range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_account_operations').select('*').order('operation_date', { ascending: false }).order('id', { ascending: false }).range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_statement_rows').select('*').order('entry_date', { ascending: false }).order('id', { ascending: false }).range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_payables').select('*').order('due_date', { ascending: true, nullsFirst: false }).order('id').range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_payable_payments').select('id,payable_id,account_id,card_id,amount,proof_path,paid_at,request_id,reversed_at').order('paid_at', { ascending: false }).order('id').range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_payable_payment_sources')
        .select('id,payment_id,source_kind,account_id,card_id,expense_id,principal_amount,interest_rate,interest_amount,account_operation_id')
        .order('id').range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_recurring_incomes').select('*').order('receipt_day', { ascending: true }).order('id').range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_recurring_receipts').select('id,income_id,reference_month,operation_id').order('reference_month', { ascending: false }).order('id').range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_recurring_obligations').select('*').order('created_at', { ascending: false }).order('id').range(from, to)),
      loadAllWalletRows<{ obligation_id: string; payable_id: string; reference_month: string }>((from, to) =>
        supabase.from('personal_wallet_recurring_obligation_issues')
          .select('obligation_id,payable_id,reference_month').order('id').range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('fontes').select('id,profile_id,name,balance,type,logo_url').is('archived_at', null).order('name', { ascending: true }).order('id').range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_card_invoice_facts').select('*').order('due_month', { ascending: false }).order('card_id').range(from, to)),
      loadAllWalletRows((from, to) => supabase.from('personal_wallet_card_cycle_settings')
          .select('card_id,effective_month,closing_mode,closing_day,closing_days_before_due,due_day,due_business_days')
          .order('card_id').order('effective_month').range(from, to)),
        loadAllWalletRows((from, to) => supabase.from('personal_wallet_pending_operations')
          .select('id,account_id,direction,description,category,amount,posted_amount,expected_date,status,created_at')
          .eq('status', 'PENDING').order('expected_date', { ascending: true }).order('id').range(from, to)),
    ]);
    // Acesso somente leitura, isolado por RLS, para classificar financiamentos por cartão
    // no extrato bancário. Não remove nem altera operações contábeis.
    const cardFunding = await loadAllWalletRows((from, to) =>
      supabase.from('loan_card_wallet_charges')
        .select('loan_id')
        .order('loan_id')
        .range(from, to),
    );
    // Paginated reads fail by throwing; no partial snapshot is returned.
    const loadedExpenses = filterCurrentWalletRows((expenses.data || []) as PersonalWalletExpense[], walletReset, 'expenses');
    const loadedInstallments = filterCurrentWalletRows((installments.data || []) as PersonalWalletExpenseInstallment[], walletReset, 'installments');
    const rawCards = filterCurrentWalletRows((cards.data || []) as PersonalWalletCard[], walletReset, 'cards')
      .map(card => withCardCycleData(card, cycleSettings.data as WalletCardCycleSetting[], cardInvoiceFacts.data as CardDateFact[]));
    const activeAccounts = filterCurrentWalletRows((accounts.data || []) as PersonalWalletAccount[], walletReset, 'accounts')
      .filter(account => !account.archived_at);
    // Two batched Storage requests replace a separate call for every image.
    const [cardImageUrls, accountImageUrls] = await Promise.all([
      signWalletImagePaths(rawCards.map(card => card.image_path),
        paths => supabase.storage.from(CARD_IMAGES_BUCKET).createSignedUrls(paths, 3600)),
      signWalletImagePaths(activeAccounts.map(account => account.image_path),
        paths => supabase.storage.from(ACCOUNT_IMAGES_BUCKET).createSignedUrls(paths, 3600)),
    ]);
    const cardsWithImages = rawCards.map(rawCard => {
      const initialFuture = Math.max(
        Number(rawCard.initial_future_installments_balance || 0),
        Number(rawCard.opening_unallocated_amount || 0),
      );
      const effectiveUsed = getCardCreditPosition(
        { ...rawCard, initial_future_installments_balance: initialFuture },
        loadedExpenses, loadedInstallments,
      ).committedLimit;
      const availableLimit = Math.max(
        0, Math.round((Number(rawCard.credit_limit || 0) - effectiveUsed) * 100) / 100,
      );
      return {
        ...rawCard,
        initial_future_installments_balance: initialFuture,
        opening_unallocated_amount: initialFuture,
        used_limit: effectiveUsed,
        available_limit: availableLimit,
        ...(rawCard.image_path ? { image_url: cardImageUrls.get(rawCard.image_path) || null } : {}),
      };
    });
    const visiblePayablePayments = filterCurrentWalletRows(
      (payablePayments.data || []) as PersonalWalletPayablePayment[], walletReset, 'payablePayments');
    const visiblePaymentIds = new Set(visiblePayablePayments.map(payment => payment.id));
    const visiblePaymentSources = ((payablePaymentSources.data || []) as PersonalWalletPayablePaymentSource[])
      .filter(source => visiblePaymentIds.has(source.payment_id));
    const accountsWithImages = activeAccounts.map(account => account.image_path
      ? { ...account, image_url: accountImageUrls.get(account.image_path) || null }
      : account);
    return {
      accounts: accountsWithImages,
      cards: cardsWithImages,
      expenses: loadedExpenses,
      installments: loadedInstallments,
      invoicePayments: filterCurrentWalletRows((invoicePayments.data || []) as PersonalWalletInvoicePayment[], walletReset, 'invoicePayments'),
      accountOperations: filterCurrentWalletRows((accountOperations.data || []) as WalletAccountOperation[], walletReset, 'accountOperations'),
      cardFundedLoanIds: (cardFunding.data || []).map(row => String(row.loan_id)),
      returnableUnavailable: false,
      statementRows: filterCurrentWalletRows((statementRows.data || []) as WalletStatementRow[], walletReset, 'statementRows'),
      payables: filterCurrentWalletRows((payables.data || []) as PersonalWalletPayable[], walletReset, 'payables'),
      payablePayments: visiblePayablePayments,
      payablePaymentSources: visiblePaymentSources,
      recurringIncomes: filterCurrentWalletRows((recurringIncomes.data || []) as WalletRecurringIncome[], walletReset, 'recurringIncomes'),
      recurringReceipts: filterCurrentWalletRows((recurringReceipts.data || []) as WalletRecurringReceipt[], walletReset, 'recurringReceipts'),
      recurringObligations: filterCurrentWalletRows((recurringObligations.data || []) as WalletRecurringObligation[], walletReset, 'recurringObligations'),
      recurringObligationIssues: recurringObligationIssues.data,
      capitalSources: (capitalSources.data || []) as CapitalSource[],
      pendingOperations: visiblePendingOperations(pendingOperations.data, accountsWithImages),
      cardInvoiceFacts: ((cardInvoiceFacts.data || []) as WalletCardInvoiceFacts[])
        .filter(fact => cardsWithImages.some(card => card.id === fact.card_id)),
    };
  },

  async getWalletResetArchive(): Promise<WalletResetArchive | null> {
    return getActiveWalletReset();
  },

  async restartMyWallet(): Promise<void> {
    const { data, error } = await supabase.rpc('personal_wallet_archive_for_restart');
    if (error || !data) throw new Error(error?.message || 'Não foi possível reiniciar a Minha Carteira.');
  },

  async restoreMyWallet(): Promise<void> {
    const { data, error } = await supabase.rpc('personal_wallet_restore_restart');
    if (error || data !== true) throw new Error(error?.message || 'Não foi possível restaurar a carteira anterior.');
  },

  /** Verificação read-only do request_id autenticado para confirmar resultados após timeout. */
  async hasRecordedAccountOperation(requestId: string): Promise<boolean> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
      throw new Error('Identificador de lançamento inválido.');
    }
    const {data,error}=await supabase.from('personal_wallet_account_operations')
      .select('id').eq('request_id',requestId).limit(1).maybeSingle();
    if(error) throw new Error(error.message);
    return Boolean(data?.id);
  },

  /** Cartões ativos com regra de ciclo, para os lembretes de fatura do sino (3 consultas leves, sem valores). */
  async loadInvoiceReminderCards(): Promise<PersonalWalletCard[]> {
    const [cards, settings, facts] = await Promise.all([
      supabase.from('personal_wallet_cards')
        .select('id,nickname,issuer,status,closing_day,due_day,closing_mode,closing_days_before_due,due_business_days').neq('status', 'CANCELED'),
      supabase.from('personal_wallet_card_cycle_settings')
        .select('card_id,effective_month,closing_mode,closing_day,closing_days_before_due,due_day,due_business_days'),
      supabase.from('personal_wallet_card_invoice_facts').select('card_id,due_month,due_date,closing_date'),
    ]);
    if (cards.error) throw new Error(cards.error.message);
    return ((cards.data || []) as PersonalWalletCard[])
      .map(card => withCardCycleData(card, (settings.data || []) as WalletCardCycleSetting[], (facts.data || []) as CardDateFact[]));
  },

  async setCardPushReminders(cardId: string, enabled: boolean) {
    const { error } = await supabase.rpc('personal_wallet_set_card_push_reminders', { p_card_id: cardId, p_enabled: enabled });
    if (error) throw new Error(error.message);
  },

  /** Lançamento pendente: não mexe no saldo até ser efetivado. */
  async createPendingOperation(input: { accountId: string; direction: 'IN' | 'OUT'; amount: number; description: string; category: string; expectedDate: string; requestId: string }) {
    const { data, error } = await supabase.rpc('personal_wallet_create_pending_operation', {
      p_account_id: input.accountId, p_direction: input.direction, p_amount: input.amount,
      p_description: input.description, p_category: input.category, p_expected_date: input.expectedDate,
      p_request_id: input.requestId,
    });
    if (error) throw new Error(error.message);
    return String(data);
  },

  /** Efetiva total ou parte do pendente: cria a operação da conta na mesma transação. */
  async postPendingOperation(input: { pendingId: string; amount: number; date: string; requestId: string }) {
    const { data, error } = await supabase.rpc('personal_wallet_post_pending_operation', {
      p_pending_id: input.pendingId, p_amount: input.amount, p_operation_date: input.date, p_request_id: input.requestId,
    });
    if (error) throw new Error(error.message);
    return data as { operation_id: string; remaining: number; status: 'PENDING' | 'POSTED'; replayed?: boolean };
  },

  async cancelPendingOperation(pendingId: string) {
    const { error } = await supabase.rpc('personal_wallet_cancel_pending_operation', { p_pending_id: pendingId });
    if (error) throw new Error(error.message);
  },

  async recordAccountOperation(input: RecordWalletOperation) {
    if (!Number.isFinite(input.amount) || input.amount <= 0 || Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001) {
      throw new Error('Valor inválido.');
    }
    const { data, error } = await supabase.rpc('personal_wallet_record_account_operation', {
      p_type: input.type,
      p_from_account: input.fromAccountId,
      p_to_account: input.toAccountId,
      p_amount: input.amount,
      p_description: input.description,
      p_category: input.category,
      p_operation_date: input.date,
      p_request_id: input.requestId,
    });
    if (error) throw new Error(error.message);
    return String(data);
  },

  async editManualAccountOperation(input: {
    operationId: string;
    amount: number;
    description: string;
    category: string;
    date: string;
    requestId: string;
  }): Promise<string> {
    if (!Number.isFinite(input.amount) || input.amount <= 0 ||
        Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001) {
      throw new Error('Valor inválido: utilize até duas casas decimais.');
    }
    const { data, error } = await supabase.rpc('personal_wallet_edit_manual_operation', {
      p_operation_id: input.operationId,
      p_amount: input.amount,
      p_description: input.description.trim(),
      p_category: input.category.trim() || 'Outros',
      p_operation_date: input.date,
      p_request_id: input.requestId,
    });
    if (error) throw new Error(error.message);
    if (!data || data !== input.operationId) throw new Error('Edição não confirmada no banco.');
    return String(data);
  },

  async voidManualAccountOperation(operationId: string): Promise<string> {
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(operationId)) {
      throw new Error('Selecione um lançamento válido.');
    }
    const { data, error } = await supabase.rpc('personal_wallet_void_manual_operation', {
      p_operation_id: operationId,
    });
    if (error) throw new Error(error.message);
    if (!data) throw new Error('O banco não confirmou o estorno.');
    return String(data);
  },

  async reverseStatementOperation(operationId: string): Promise<string> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(operationId)) throw new Error('Movimentação inválida.');
    const { data, error } = await supabase.rpc('personal_wallet_reverse_statement_operation', { p_operation_id: operationId });
    if (error) throw new Error(error.message);
    if (typeof data !== 'string' || !data) throw new Error('O banco não confirmou o estorno.');
    return data;
  },

  async reversePayablePayment(paymentId: string): Promise<string> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(paymentId)) throw new Error('Pagamento inválido.');
    const { data, error } = await supabase.rpc('personal_wallet_reverse_payable_payment', { p_payment_id: paymentId });
    if (error) throw new Error(error.message);
    if (data !== paymentId) throw new Error('O banco não confirmou o estorno do pagamento.');
    return data;
  },

  async recordExternalTransfer(input: {
    accountId: string;
    amount: number;
    occurredAt: string;
    recipientName: string;
    pixKey?: string | null;
    externalIdentifier?: string | null;
    description: string;
    requestId: string;
  }) {
    if (!Number.isFinite(input.amount) || input.amount <= 0 || Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001) {
      throw new Error('Informe um valor positivo com até duas casas decimais.');
    }
    const { data, error } = await supabase.rpc('personal_wallet_record_external_transfer', {
      p_account_id: input.accountId,
      p_amount: input.amount,
      p_occurred_at: input.occurredAt,
      p_recipient_name: input.recipientName.trim(),
      p_pix_key: input.pixKey?.trim() || null,
      p_external_identifier: input.externalIdentifier?.trim() || null,
      p_description: input.description.trim(),
      p_request_id: input.requestId,
    });
    if (error) throw new Error(error.message);
    return String(data);
  },

  async linkCapitalSource(accountId: string, capitalSourceId: string | null) {
    const { data, error } = await supabase.rpc('personal_wallet_link_capital_source', {
      p_account_id: accountId,
      p_capital_source_id: capitalSourceId || null,
    });
    if (error) throw new Error(error.message);
    return Boolean(data);
  },

  async initializeAccountOpening(input: {
    accountId: string;
    amount: number;
    occurredAt: string;
    requestId: string;
  }) {
    if (!Number.isFinite(input.amount) || input.amount <= 0 || Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001) {
      throw new Error('Informe um saldo inicial positivo com até duas casas decimais.');
    }
    const { data, error } = await supabase.rpc('personal_wallet_initialize_account_opening', {
      p_account_id: input.accountId,
      p_amount: input.amount,
      p_occurred_at: input.occurredAt,
      p_request_id: input.requestId,
    });
    if (error) throw new Error(error.message);
    return String(data);
  },

  async createWalletCharge(input: {
    accountId: string;
    amount: number;
    description: string;
    requestId: string;
  }) {
    if (!Number.isFinite(input.amount) || input.amount <= 0 || Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001) {
      throw new Error('Informe um valor positivo com até duas casas decimais.');
    }
    const description = input.description.trim();
    if (!description || description.length > 240) throw new Error('Informe uma descrição de até 240 caracteres.');
    const { data, error } = await supabase.rpc('personal_wallet_create_charge', {
      p_account_id: input.accountId,
      p_amount: input.amount,
      p_description: description,
      p_request_id: input.requestId,
    });
    if (error) throw new Error(error.message);
    return String(data);
  },

  async settleWalletCharge(input: {
    chargeId: string;
    accountId: string;
    amount: number;
    occurredAt: string;
    requestId: string;
  }) {
    if (!Number.isFinite(input.amount) || input.amount <= 0 || Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001) {
      throw new Error('Valor de liquidação inválido.');
    }
    const { data, error } = await supabase.rpc('personal_wallet_settle_charge', {
      p_charge_id: input.chargeId,
      p_account_id: input.accountId,
      p_amount: input.amount,
      p_occurred_at: input.occurredAt,
      p_request_id: input.requestId,
    });
    if (error) throw new Error(error.message);
    return String(data);
  },

  async recordAndImportCardStatementPurchase(input: {
    cardId: string; documentHash: string; rowKey: string; date: string;
    description: string; amount: number; category: string;
    dueMonth: string; included: boolean; allowDuplicates?: boolean;
    installmentNumber?: number | null; installmentTotal?: number | null;
  }): Promise<string> {
    if (!Number.isFinite(input.amount) || input.amount === 0 ||
        Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001)
      throw new Error('Valor do lançamento inválido. Confira os centavos.');
    const { data, error } = await supabase.rpc('personal_wallet_record_card_purchase_atomic', {
      p_card_id: input.cardId, p_document_hash: input.documentHash,
      p_row_key: input.rowKey, p_entry_date: input.date,
      p_description: input.description, p_amount: input.amount,
      p_category: input.category, p_due_month: input.dueMonth,
      p_included_in_opening: input.included,
      p_allow_duplicates: input.allowDuplicates === true,
      p_installment_number: input.installmentNumber ?? null,
      p_installment_total: input.installmentTotal ?? null,
    });
    if (error) throw new Error(error.code === 'PGRST202'
      ? 'Atualização de segurança da importação ainda não aplicada no banco.' : error.message);
    if (!data || typeof data !== 'string') throw new Error('O banco não confirmou a gravação atômica do lançamento.');
    return data;
  },

  async createInvoiceCredit(input: {
    cardId: string;
    dueMonth: string;
    amount: number;
    description?: string;
    expenseDate?: string;
    notes?: string;
  }, requestId = generateUUID()): Promise<string> {
    if (!input.cardId || !input.dueMonth || !requestId) {
      throw new Error('Dados obrigatórios do crédito ausentes.');
    }
    if (!Number.isFinite(input.amount) || input.amount <= 0 ||
        Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001) {
      throw new Error('Informe um valor de crédito positivo com até duas casas decimais.');
    }
    const { data, error } = await supabase.rpc('personal_wallet_create_invoice_credit', {
      p_card_id: input.cardId,
      p_due_month: input.dueMonth,
      p_amount: input.amount,
      p_description: input.description?.trim() || 'Crédito / ajuste de fatura',
      p_expense_date: input.expenseDate || null,
      p_notes: input.notes?.trim() || null,
      p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    return String(data);
  },

  async importCardStatementPurchase(rowId: string, dueMonth: string, included: boolean) {
    const { error } = await supabase.rpc('personal_wallet_import_card_statement_purchase', {
      p_row_id: rowId, p_due_month: dueMonth, p_included_in_opening: included, p_request_id: rowId,
    });
    if (error) throw new Error(error.message);
  },

  async recordStatementRow(input: {
    targetKind: 'ACCOUNT' | 'CARD';
    targetId: string;
    documentHash: string;
    rowKey: string;
    date: string;
    description: string;
    amount: number;
    category: string;
    installmentNumber?: number | null;
    installmentTotal?: number | null;
  }) {
    const { data, error } = await supabase.rpc('personal_wallet_record_statement_row', {
      p_target_kind: input.targetKind,
      p_target_id: input.targetId,
      p_document_hash: input.documentHash,
      p_row_key: input.rowKey,
      p_entry_date: input.date,
      p_description: input.description,
      p_amount: input.amount,
      p_category: input.category,
    });
    if (error) throw new Error(error.message);
    return String(data);
  },

  async deleteStatementRow(rowId: string) {
    const { error } = await supabase.rpc('personal_wallet_delete_statement_row', { p_row_id: rowId });
    if (error) throw new Error(error.message);
  },

  async deleteStatementRows(rowIds: string[]) {
    if (!rowIds.length) return 0;
    const { data, error } = await supabase.rpc('personal_wallet_delete_statement_rows', { p_row_ids: rowIds });
    if (error) throw new Error(error.message);
    return Number(data || 0);
  },

  async updateCardMetadata(cardId: string, input: {
    nickname: string; issuer: string; brand: string; account_id: string | null;
    credit_limit: number; closing_day: number | null; due_day: number | null;
    last_four: string | null; cardholder_name: string | null;
    expiry_month: number | null; expiry_year: number | null;
    status: 'ACTIVE' | 'BLOCKED' | 'CANCELED';
    primary_color?: string | null;
  }) {
    const { error } = await supabase.rpc('personal_wallet_update_card_metadata', {
      p_card_id: cardId, p_nickname: input.nickname, p_issuer: input.issuer,
      p_brand: input.brand, p_account_id: input.account_id,
      p_limit: input.credit_limit, p_closing_day: input.closing_day,
      p_due_day: input.due_day, p_status: input.status,
      p_primary_color: input.primary_color || null,
      p_last_four: input.last_four,
      p_cardholder_name: input.cardholder_name,
      p_expiry_month: input.expiry_month,
      p_expiry_year: input.expiry_year,
    });
    if (error) throw new Error(error.message);
  },


  /** Regra do ciclo (dia fixo ou N dias antes do vencimento; vencimento em dia útil). Vale do mês atual em diante. */
  async setCardCycleRules(cardId: string, input: {
    closingMode: 'FIXED_DAY' | 'DAYS_BEFORE_DUE';
    closingDay: number | null;
    closingDaysBeforeDue: number | null;
    dueDay: number | null;
    dueBusinessDays: boolean;
  }) {
    const { error } = await supabase.rpc('personal_wallet_set_card_cycle_rules', {
      p_card_id: cardId,
      p_closing_mode: input.closingMode,
      p_closing_day: input.closingDay,
      p_closing_days_before_due: input.closingDaysBeforeDue,
      p_due_day: input.dueDay,
      p_due_business_days: input.dueBusinessDays,
    });
    if (error) throw new Error(error.message);
  },

  /** Lançamento dentro ou fora do limite do cartão (continua somando na fatura). */
  async setExpenseAffectsLimit(expenseId: string, affectsLimit: boolean) {
    const { error } = await supabase.rpc('personal_wallet_set_expense_affects_limit', {
      p_expense_id: expenseId,
      p_affects_limit: affectsLimit,
    });
    if (error) throw new Error(error.message);
  },

  /** Reabre uma fatura paga: estorna os pagamentos para as contas de origem, sem apagar registros. */
  async reopenInvoice(cardId: string, dueMonth: string, requestId: string) {
    const { data, error } = await supabase.rpc('personal_wallet_reopen_invoice', {
      p_card_id: cardId,
      p_due_month: `${dueMonth.slice(0, 7)}-01`,
      p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    return data as { reversed_payments: number; reversed_amount: number; replayed: boolean };
  },

  /** Fechamento real de uma fatura (só aquele mês). null volta à regra do cartão. */
  async setInvoiceClosingDate(cardId: string, dueMonth: string, closingDate: string | null) {
    const { error } = await supabase.rpc('personal_wallet_set_invoice_closing_date', {
      p_card_id: cardId,
      p_due_month: `${dueMonth.slice(0, 7)}-01`,
      p_closing_date: closingDate,
    });
    if (error) throw new Error(error.message);
  },

  async createRecurringObligation(input: {
    kind: 'EXPENSE' | 'DEBT'; description: string; creditor_name: string; creditor_type: 'PERSON' | 'COMPANY';
    category: string; amount: number; due_day: number; origin_type: 'ACCOUNT' | 'CARD'; origin_id: string; start_month: string;
  }) {
    const { data, error } = await supabase.rpc('personal_wallet_create_recurring_obligation', {
      p_kind: input.kind, p_description: input.description, p_creditor: input.creditor_name,
      p_creditor_type: input.creditor_type, p_category: input.category, p_amount: input.amount,
      p_due_day: input.due_day, p_origin_type: input.origin_type, p_origin_id: input.origin_id,
      p_start_month: input.start_month
    });
    if (error) throw new Error(error.message);
    return String(data);
  },
  async generateRecurringObligations(month: string, months = 3): Promise<number> {
    const { data, error } = await supabase.rpc('personal_wallet_generate_recurring_obligations', {
      p_month: month, p_months: months
    });
    if (error) throw new Error(error.message);
    return Number(data || 0);
  },
  /** Edita a recorrência e os vencimentos futuros ainda sem pagamento; retorna quantos vencimentos foram atualizados. */
  async updateRecurringObligation(id: string, input: WalletRecurringObligationInput): Promise<number> {
    const { data, error } = await supabase.rpc('personal_wallet_update_recurring_obligation', {
      p_id: id, p_description: input.description, p_creditor: input.creditor_name, p_creditor_type: input.creditor_type,
      p_category: input.category, p_amount: input.amount, p_due_day: input.due_day,
      p_origin_type: input.origin_type, p_origin_id: input.origin_id, p_apply_from: null,
    });
    if (error) throw new Error(error.message);
    return Number(data || 0);
  },
  /** Último mês cobrado; null reabre o serviço. */
  async endRecurringObligation(id: string, endMonth: string | null): Promise<number> {
    const { data, error } = await supabase.rpc('personal_wallet_end_recurring_obligation', {
      p_id: id, p_end_month: endMonth ? endMonth.slice(0, 7) + '-01' : null,
    });
    if (error) throw new Error(error.message);
    return Number(data || 0);
  },
  async archiveRecurringObligation(id: string, archived: boolean) {
    const { error } = await supabase.rpc('personal_wallet_archive_recurring_obligation', { p_id: id, p_archived: archived });
    if (error) throw new Error(error.message);
  },
  async deleteRecurringObligation(id: string) {
    const { error } = await supabase.rpc('personal_wallet_delete_recurring_obligation', { p_id: id });
    if (error) throw new Error(error.message);
  },
  /** Remove um único vencimento (fica cancelado e não é recriado). */
  async skipRecurringIssue(obligationId: string, referenceMonth: string) {
    const { error } = await supabase.rpc('personal_wallet_skip_recurring_issue', {
      p_obligation_id: obligationId, p_reference_month: referenceMonth.slice(0, 7) + '-01',
    });
    if (error) throw new Error(error.message);
  },
  async listRecurringObligationIssues(obligationId: string): Promise<WalletRecurringIssue[]> {
    const { data, error } = await supabase.from('personal_wallet_recurring_obligation_issues')
      .select('reference_month, payable_id, payable:personal_wallet_payables(status, due_date, amount, outstanding_balance, total_amount)')
      .eq('obligation_id', obligationId).order('reference_month', { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []).map((row: any) => {
      const payable = Array.isArray(row.payable) ? row.payable[0] : row.payable;
      return {
        reference_month: row.reference_month, payable_id: row.payable_id, status: payable?.status || 'PENDING',
        due_date: payable?.due_date || null, amount: Number(payable?.amount || 0),
        paid: payable ? Number(payable.outstanding_balance) < Number(payable.total_amount) || payable.status === 'PAID' : false,
      };
    });
  },
  async setRecurringObligationActive(id: string, active: boolean) {
    const { error } = await supabase.rpc('personal_wallet_set_recurring_obligation_active', {
      p_id: id, p_active: active
    });
    if (error) throw new Error(error.message);
  },

  /** Creates card metadata and its documented opening position atomically in PostgreSQL. */
  async createCardWithOpening(input: {
    card: {
      nickname: string; issuer: string; brand: string | null; last_four: string | null;
      credit_limit: number; closing_day: number | null; due_day: number | null;
      primary_color?: string | null;
    };
    existingAccountId: string | null;
    opening: WalletCardOpeningPayload;
    requestId: string;
  }) {
    const { data, error } = await supabase.rpc('personal_wallet_create_card_with_opening', {
      p_card: input.card,
      p_existing_account_id: input.existingAccountId,
      p_opening: input.opening,
      p_request_id: input.requestId,
    });
    if (error) throw new Error(error.message);
    return data as { account_id: string | null; card_id: string; replayed: boolean };
  },

  async createCompleteCard(input: CompleteCardRegistration) {
    const { data, error } = await supabase.rpc('personal_wallet_create_complete_card', {
      p_card: input.card, p_existing_account_id: input.existingAccountId, p_opening: input.opening, p_request_id: input.requestId,
      p_identity: input.identity, p_envelope: input.envelope,
    });
    if (error) {
      const definitive = error.code === 'PGRST202' || (/^[0-9A-Z]{5}$/.test(error.code || '') && !error.code.startsWith('08') && error.code !== '40003');
      throw new CardRegistrationError(error.code === 'PGRST202' ? 'O cadastro completo precisa da atualização do banco. Nenhum cartão foi criado.' : error.message, definitive);
    }
    return data as { card_id: string; account_id: string | null; replayed: boolean };
  },

  async createCompleteCardWithNewAccount(input: CompleteCardRegistration & {
    account: { nickname: string; bank_name: string; account_type: string;
      pix_key?: string | null; pix_key_type?: string | null; notes?: string | null;
      institution_key?: string | null; bank_details?: BankAccountDetails };
  }) {
    const { data, error } = await supabase.rpc('personal_wallet_create_complete_card_with_new_account', {
      p_account: input.account,
      p_card: input.card,
      p_opening: input.opening,
      p_request_id: input.requestId,
      p_identity: input.identity,
      p_envelope: input.envelope,
    });
    if (error) {
      const definitive = error.code === 'PGRST202' || (/^[0-9A-Z]{5}$/.test(error.code || '') && !error.code.startsWith('08') && error.code !== '40003');
      throw new CardRegistrationError(error.code === 'PGRST202' ? 'O cadastro vinculado precisa da atualização do banco. Nenhum cartão foi criado.' : error.message, definitive);
    }
    return data as { card_id: string; account_id: string; replayed: boolean; account_created: boolean };
  },

  async createAccountWithExistingCard(input: {
    account: { nickname: string; bank_name: string; account_type: string;
      pix_key?: string | null; pix_key_type?: string | null; notes?: string | null;
      institution_key?: string | null; bank_details?: BankAccountDetails };
    cardId: string;
  }) {
    const { data, error } = await supabase.rpc('personal_wallet_create_account_with_existing_card', {
      p_account: input.account,
      p_card_id: input.cardId,
    });
    if (error) throw new Error(error.message);
    return data as { account_id: string; card_id: string };
  },

  /** Only store facts after a human has reviewed the issuer PDF; no settlement RPC. */
  async saveCardInvoiceFacts(input: SaveWalletCardInvoiceFacts, requestId = generateUUID()): Promise<WalletIssuerInvoiceCommit> {
    if (!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(input.dueMonth))
      throw new Error('Mês de vencimento inválido.');
    if (input.dueDate) {
      const parsedDate = new Date(input.dueDate + 'T00:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) ||
        Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== input.dueDate ||
        input.dueDate.slice(0, 7) !== input.dueMonth.slice(0, 7))
        throw new Error('Data de vencimento fora do mês selecionado.');
    }
    if (!input.cardId) throw new Error('Cartão obrigatório.');
    if (input.issuer !== null && input.issuer.length > 80) throw new Error('Nome do emissor inválido.');
    if (input.sourceHash !== null && !/^[a-f0-9]{64}$/.test(input.sourceHash))
      throw new Error('Assinatura do arquivo inválida.');
    const amounts = [input.invoiceTotal, input.minimumPayment, input.creditLimit, input.usedLimit, input.availableLimit, input.futureInstallments];
    if (amounts.some(value => value !== null &&
      (!Number.isFinite(value) || value < 0 || value > 9999999999.99 ||
        Math.abs(value * 100 - Math.round(value * 100)) > 0.000001)))
      throw new Error('Valor monetário inválido na fatura.');
    if (input.invoiceTotal !== null && input.minimumPayment !== null &&
      input.minimumPayment > input.invoiceTotal)
      throw new Error('O pagamento mínimo não pode superar a fatura.');
    const { data, error } = await supabase.rpc('personal_wallet_confirm_issuer_invoice', {
      p_card_id: input.cardId, p_due_month: input.dueMonth,
      p_request_id: requestId,
      p_facts: {
        due_date: input.dueDate, issuer: input.issuer,
        invoice_total: input.invoiceTotal, minimum_payment: input.minimumPayment,
        credit_limit: input.creditLimit, used_limit: input.usedLimit,
        available_limit: input.availableLimit, future_installments: input.futureInstallments,
        source_hash: input.sourceHash, source_type: input.sourceType,
      },
    });
    if (error) throw new Error(error.code === 'PGRST202'
      ? 'A confirmação integrada da fatura ainda não foi instalada no Supabase.'
      : error.message);
    const result = data as WalletIssuerInvoiceCommit | null;
    if (!result?.facts?.id || result.facts.due_month.slice(0, 7) !== input.dueMonth.slice(0, 7))
      throw new Error('O banco não confirmou a gravação dos dados deste ciclo.');
    return result;
  },

  async loadCardInvoiceFacts(cardId: string): Promise<WalletCardInvoiceFacts[]> {
    if (!cardId) return [];
    const { data, error } = await supabase.from('personal_wallet_card_invoice_facts')
      .select('*').eq('card_id', cardId)
      .order('due_month', { ascending: false }).limit(24);
    if (error) throw new Error(error.message);
    return (data || []) as WalletCardInvoiceFacts[];
  },

  async getWalletPinProfile(): Promise<{ ownerId: string; profile: WrappedWalletMasterKey | null }> {
    const ownerId = await this.ownerId();
    const { data, error } = await supabase.rpc('personal_wallet_get_pin_profile');
    if (error) throw new Error(error.message);
    return { ownerId, profile: data as WrappedWalletMasterKey | null };
  },

  async createWalletPinProfile(profile: WrappedWalletMasterKey): Promise<void> {
    const { data, error } = await supabase.rpc('personal_wallet_set_pin_profile', { p_wrapped_key: profile });
    if (error) throw new Error(error.message);
    if (data !== true) throw new Error('O PIN da Carteira já foi configurado. Atualize os dados e desbloqueie.');
  },

  async getCardVault(cardId: string) {
    const ownerId = await this.ownerId();
    const { data, error } = await supabase.rpc('personal_wallet_get_card_vault', { p_card_id: cardId });
    if (error) throw new Error(error.code === 'PGRST202' ? 'O cofre precisa da atualização do banco.' : error.message);
    return { ownerId, envelope: data as AnyCardVaultEnvelope | null };
  },

  async saveCardVault(cardId: string, envelope: AnyCardVaultEnvelope, lastFour: string) {
    const { error } = await supabase.rpc('personal_wallet_save_card_vault', { p_card_id: cardId, p_envelope: envelope, p_last_four: lastFour });
    if (error) throw new Error(error.message);
  },

  async getCardLoginVault(cardId: string): Promise<{ number: string } | null> {
    const { data, error } = await supabase.rpc('personal_wallet_get_card_login_vault', { p_card_id: cardId });
    if (error) throw new Error(error.code === 'PGRST202' ? 'O cofre sem PIN precisa da atualização do banco.' : error.message);
    return data ? { number: String((data as { number?: unknown }).number || '') } : null;
  },

  async saveCardLoginVault(cardId: string, number: string): Promise<void> {
    const { error } = await supabase.rpc('personal_wallet_save_card_login_vault', {
      p_card_id: cardId,
      p_number: number,
    });
    if (error) throw new Error(error.message);
  },

  /** Imports balances only if the existing card has no financial history. */
  async initializeCardOpening(cardId: string, opening: WalletCardOpeningPayload) {
    const { data, error } = await supabase.rpc('personal_wallet_initialize_card_opening', {
      p_card_id: cardId,
      p_used_limit: opening.used_limit,
      p_invoice_amount: opening.invoice_amount,
      p_future_amount: opening.future_amount,
      p_future_months: opening.future_months,
      p_invoice_month: opening.invoice_month,
    });
    if (error) throw new Error(error.message);
    return data as { card_id: string; used_limit: number; current_bill: number; available_limit: number };
  },

  async reconcileCardOpening(cardId: string, amount: number, requestId: string) {
    const { data, error } = await supabase.rpc('personal_wallet_reconcile_card_opening', {
      p_card_id: cardId, p_amount: amount, p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    return data as { replayed: boolean; remaining: number };
  },

  async setSimpleCardOpening(input: { cardId: string; creditLimit: number; usedLimit: number; currentInvoice: number; dueMonth: string; invoiceState: 'OPEN' | 'CLOSED'; requestId: string }) {
    const { data, error } = await supabase.rpc('personal_wallet_set_card_opening_summary', {
      p_card_id: input.cardId, p_credit_limit: input.creditLimit, p_used_limit: input.usedLimit,
      p_invoice_amount: input.currentInvoice, p_cycle_month: input.dueMonth,
      p_invoice_state: input.invoiceState, p_request_id: input.requestId,
    });
    if (error) throw new Error(error.message);
    return data;
  },

  async setCardInitialBalances(input: {
    cardId: string;
    creditLimit: number;
    currentInvoice: number;
    futureCommitments: number;
    dueMonth: string;
    requestId: string;
  }) {
    if (!input.cardId || !input.dueMonth || !input.requestId) {
      throw new Error('Dados obrigatórios da carga inicial do cartão ausentes.');
    }
    if (!Number.isFinite(input.creditLimit) || input.creditLimit < 0) {
      throw new Error('Informe um limite total válido.');
    }
    if (!Number.isFinite(input.currentInvoice) || input.currentInvoice < 0) {
      throw new Error('Informe um valor válido para a fatura atual.');
    }
    if (!Number.isFinite(input.futureCommitments) || input.futureCommitments < 0) {
      throw new Error('Informe um valor válido para os compromissos futuros.');
    }
    if (Math.round((input.currentInvoice + input.futureCommitments) * 100) > Math.round(input.creditLimit * 100)) {
      throw new Error('A soma da fatura atual com os compromissos futuros não pode superar o limite total.');
    }
    const normalizedDueMonth = input.dueMonth.length === 7 ? `${input.dueMonth}-01` : input.dueMonth;
    const { data, error } = await supabase.rpc('personal_wallet_set_card_initial_balances', {
      p_card_id: input.cardId,
      p_credit_limit: input.creditLimit,
      p_current_invoice: input.currentInvoice,
      p_future_commitments: input.futureCommitments,
      p_due_month: normalizedDueMonth,
      p_request_id: input.requestId,
    });
    if (error) throw new Error(error.message);
    return data as {
      card_id: string;
      due_month: string | null;
      current_invoice: number;
      initial_future_installments_balance: number;
      future_commitments: number;
      committed_limit: number;
      free_limit: number;
      available_limit: number;
      replayed: boolean;
    };
  },

  async createHybridAssets(input: {
    account?: { nickname: string; bank_name: string; balance: number; account_type: string; pix_key: string | null; pix_key_type: string | null } | null;
    card?: { nickname: string; issuer: string; brand: string | null; last_four: string | null; credit_limit: number; closing_day: number | null; due_day: number | null; primary_color?: string | null } | null;
    existingAccountId?: string | null;
  }) {
    const { data, error } = await supabase.rpc('personal_wallet_create_linked_assets', {
      p_account: input.account || null, p_card: input.card || null,
      p_existing_account_id: input.existingAccountId || null
    });
    if (error) throw new Error(error.message);
    return data as { account_id: string | null; card_id: string | null };
  },

  async createRecurringIncome(input: { description: string; category: string; amount: number; receipt_day: number; destination_account_id: string }) {
    const owner_user_id = await this.ownerId();
    if (!Number.isFinite(input.amount) || input.amount <= 0 || !Number.isInteger(input.receipt_day) || input.receipt_day < 1 || input.receipt_day > 31) throw new Error('Dados inválidos.');
    const { error } = await supabase.from('personal_wallet_recurring_incomes').insert({
      user_id: owner_user_id, description: input.description.trim(), category: input.category.trim(),
      amount: input.amount, receipt_day: input.receipt_day, destination_account_id: input.destination_account_id
    });
    if (error) throw new Error(error.message);
  },
  async postRecurringIncome(id: string, month: string, requestId: string, paymentDate?: string) {
    const retroactiveDate = resolveRetroactivePaymentDate(paymentDate);
    const { error } = await supabase.rpc('personal_wallet_post_recurring_income', {
      p_income_id: id, p_month: month, p_request_id: requestId,
      ...(retroactiveDate ? { p_payment_date: retroactiveDate } : {}),
    });
    if (error) throw new Error(error.code === 'PGRST202' && retroactiveDate
      ? 'Recebimento com data retroativa aguarda atualização do banco de dados.'
      : error.message);
  },
  async deactivateRecurringIncome(id: string) {
    const owner_user_id = await this.ownerId();
    const { error } = await supabase.from('personal_wallet_recurring_incomes').update({ active: false })
      .eq('id', id).eq('user_id', owner_user_id);
    if (error) throw new Error(error.message);
  },

  async createAccount(
    input: Omit<PersonalWalletAccount, 'id' | 'balance' | 'image_url' | 'image_path'> & { balance?: number },
    imageFile?: File | null,
  ) {
    const ownerUserId = await this.ownerId();
    const accountId = generateUUID();
    let imagePath: string | null = null;

    if (imageFile) {
      const extension = CARD_IMAGE_EXTENSIONS[imageFile.type];
      if (!extension) throw new Error('Use uma imagem JPEG, PNG ou WebP.');
      if (imageFile.size > MAX_CARD_IMAGE_SIZE) throw new Error('A imagem da conta deve ter no máximo 5 MB.');
      imagePath = `${ownerUserId}/${accountId}/account.${extension}`;
      const uploaded = await supabase.storage.from(ACCOUNT_IMAGES_BUCKET).upload(imagePath, imageFile, {
        contentType: imageFile.type,
        upsert: false,
      });
      if (uploaded.error) throw new Error(`Falha ao enviar a imagem da conta: ${uploaded.error.message}`);
    }

    const { data, error } = await supabase
      .from('personal_wallet_accounts')
      .insert({
        ...input,
        capital_source_id: null,
        balance: 0,
        id: accountId,
        owner_user_id: ownerUserId,
        image_path: imagePath
      })
      .select()
      .single();
    if (error) {
      if (imagePath) await supabase.storage.from(ACCOUNT_IMAGES_BUCKET).remove([imagePath]);
      throw new Error(error.message);
    }
    const initialBalance = Math.round(Number(input.balance || 0) * 100) / 100;
    if (initialBalance > 0) {
      await this.initializeAccountOpening({
        accountId,
        amount: initialBalance,
        occurredAt: new Date().toISOString(),
        requestId: generateUUID(),
      });
    }
    if (input.capital_source_id) await this.linkCapitalSource(accountId, input.capital_source_id);
    return {
      ...(data as PersonalWalletAccount),
      balance: initialBalance > 0 ? initialBalance : 0,
      capital_source_id: input.capital_source_id || null,
    };
  },

  /**
   * Atualiza exclusivamente os metadados da conta. O saldo fica protegido:
   * entradas e saídas continuam sendo registradas pelos fluxos financeiros próprios.
   */
  async updateAccount(
    accountId: string,
    input: Pick<PersonalWalletAccount, 'nickname' | 'bank_name' | 'account_type' | 'pix_key' | 'pix_key_type' | 'notes'> & { capital_source_id?: string | null; bank_details?: BankAccountDetails },
    imageFile?: File | null,
  ) {
    const ownerUserId = await this.ownerId();
    const nickname = String(input.nickname || '').trim();
    if (!nickname || nickname.length > 120) throw new Error('Informe um apelido válido de até 120 caracteres.');
    const accountType = String(input.account_type || '').trim().toUpperCase();
    if (!['CHECKING', 'PAYMENT', 'SAVINGS', 'CASH', 'INVESTMENT'].includes(accountType)) {
      throw new Error('Tipo de conta inválido.');
    }
    const pixKeyType = String(input.pix_key_type || '').trim().toUpperCase();
    if (pixKeyType && !['CPF', 'CNPJ', 'EMAIL', 'PHONE', 'RANDOM'].includes(pixKeyType)) {
      throw new Error('Tipo de chave PIX inválido.');
    }
    const pixKey = String(input.pix_key || '').trim();
    if (pixKeyType && !pixKey) throw new Error('Informe a chave PIX do tipo escolhido.');
    if (!pixKeyType && pixKey) throw new Error('Selecione o tipo da chave PIX.');
    if (pixKey.length > 255) throw new Error('Chave PIX muito longa.');
    const bankName = String(input.bank_name || '').trim();
    const notes = String(input.notes || '').trim();
    if (bankName.length > 120 || notes.length > 2000) throw new Error('Dados da conta excedem o limite permitido.');

    const { data: current, error: loadError } = await supabase
      .from('personal_wallet_accounts')
      .select('id,image_path')
      .eq('id', accountId)
      .eq('owner_user_id', ownerUserId)
      .single();
    if (loadError || !current) throw new Error('Conta não encontrada ou acesso não autorizado.');

    let uploadedPath: string | null = null;
    if (imageFile) {
      const ext = CARD_IMAGE_EXTENSIONS[imageFile.type];
      if (!ext || imageFile.size > MAX_CARD_IMAGE_SIZE) {
        throw new Error('A imagem deve ser JPEG, PNG ou WebP de até 5 MB.');
      }
      uploadedPath = `${ownerUserId}/${accountId}/account-${generateUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from(ACCOUNT_IMAGES_BUCKET)
        .upload(uploadedPath, imageFile, { contentType: imageFile.type, upsert: false });
      if (uploadError) throw new Error('Erro ao enviar a imagem: ' + uploadError.message);
    }

    const changes = {
      nickname,
      bank_name: bankName || null,
      account_type: accountType,
      pix_key_type: pixKeyType || null,
      pix_key: pixKey || null,
      notes: notes || null,
      ...(input.bank_details !== undefined ? { bank_details: input.bank_details } : {}),
      updated_at: new Date().toISOString(),
      ...(uploadedPath ? { image_path: uploadedPath } : {}),
    };
    const { data, error } = await supabase
      .from('personal_wallet_accounts')
      .update(changes)
      .eq('id', accountId)
      .eq('owner_user_id', ownerUserId)
      .select('id')
      .single();
    if (error || !data) {
      if (uploadedPath) await supabase.storage.from(ACCOUNT_IMAGES_BUCKET).remove([uploadedPath]);
      throw new Error(error?.message || 'Não foi possível salvar a edição.');
    }
    // Remover imagem anterior somente DEPOIS de confirmar a atualização.
    // Falha de limpeza não altera os dados da conta.
    if (uploadedPath && current.image_path && current.image_path !== uploadedPath) {
      await supabase.storage.from(ACCOUNT_IMAGES_BUCKET).remove([current.image_path]).catch(() => { });
    }
    if (input.capital_source_id !== undefined) await this.linkCapitalSource(accountId, input.capital_source_id || null);
  },

  async ensureDefaultCashAccount() {
    const { error } = await supabase.rpc('personal_wallet_ensure_default_cash_account');
    // Mantém compatibilidade durante a janela entre o deploy do frontend e a aplicação da migration.
    if (error && error.code !== 'PGRST202') throw new Error(error.message);
  },

  async archiveAccount(accountId: string, requestId = generateUUID()) {
    if (!accountId || !requestId) throw new Error('Conta ou identificador da solicitação ausente.');
    const { error } = await supabase.rpc('personal_wallet_archive_account', {
      p_account_id: accountId,
      p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
  },

  async deleteAccount(accountId: string, requestId = generateUUID()) {
    if (!accountId || !requestId) throw new Error('Conta ou identificador da solicitacao ausente.');
    const ownerUserId = await this.ownerId();
    const { data: account } = await supabase
      .from('personal_wallet_accounts')
      .select('image_path')
      .eq('id', accountId)
      .eq('owner_user_id', ownerUserId)
      .maybeSingle();
    const { error } = await supabase.rpc('personal_wallet_delete_account', {
      p_account_id: accountId,
      p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    if (account?.image_path) {
      await supabase.storage.from(ACCOUNT_IMAGES_BUCKET).remove([account.image_path]).catch(() => { });
    }
  },

  async createCard(
    input: Omit<PersonalWalletCard, 'id' | 'used_limit' | 'current_bill' | 'status' | 'image_url' | 'image_path'> & { used_limit?: number; current_bill?: number; status?: string },
    imageFile?: File | null,
  ) {
    const ownerUserId = await this.ownerId();
    const cardId = generateUUID();
    let imagePath: string | null = null;

    if (imageFile) {
      const extension = CARD_IMAGE_EXTENSIONS[imageFile.type];
      if (!extension) throw new Error('Use uma imagem JPEG, PNG ou WebP.');
      if (imageFile.size > MAX_CARD_IMAGE_SIZE) throw new Error('A imagem do cartão deve ter no máximo 5 MB.');
      imagePath = `${ownerUserId}/${cardId}/card.${extension}`;
      const uploaded = await supabase.storage.from(CARD_IMAGES_BUCKET).upload(imagePath, imageFile, {
        contentType: imageFile.type,
        upsert: false,
      });
      if (uploaded.error) throw new Error(`Falha ao enviar a imagem do cartão: ${uploaded.error.message}`);
    }

    const { data, error } = await supabase
      .from('personal_wallet_cards')
      .insert({ ...input, id: cardId, owner_user_id: ownerUserId, image_path: imagePath })
      .select()
      .single();
    if (error) {
      if (imagePath) await supabase.storage.from(CARD_IMAGES_BUCKET).remove([imagePath]);
      throw new Error(error.message);
    }
    return data as PersonalWalletCard;
  },

  async archiveCard(cardId: string, requestId = generateUUID()) {
    if (!cardId || !requestId) throw new Error('Cartão ou identificador da solicitação ausente.');
    const { error } = await supabase.rpc('personal_wallet_archive_card', {
      p_card_id: cardId,
      p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
  },

  async deleteCard(cardId: string, requestId = generateUUID()) {
    if (!cardId || !requestId) throw new Error('Cartao ou identificador da solicitacao ausente.');
    const ownerUserId = await this.ownerId();
    const { data: card } = await supabase
      .from('personal_wallet_cards')
      .select('image_path')
      .eq('id', cardId)
      .eq('owner_user_id', ownerUserId)
      .maybeSingle();
    const { error } = await supabase.rpc('personal_wallet_delete_card', {
      p_card_id: cardId,
      p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    if (card?.image_path) {
      await supabase.storage.from(CARD_IMAGES_BUCKET).remove([card.image_path]).catch(() => { });
    }
  },

  async payableRevisionAvailable(): Promise<boolean> {
    try { const {data,error}=await supabase.rpc('personal_wallet_payable_revision_available');return !error&&data===true; } catch {return false;}
  },

  async revisePayable(input: { payableId: string; action: 'EDIT'|'CANCEL'; expectedUpdatedAt: string; requestId: string; patch?: { creditor_name: string; description: string; category: string; total_amount: number; due_date: string|null } }) {
    if (!input.expectedUpdatedAt) throw new Error('Atualize a página antes de modificar a dívida.');
    const {data,error}=await supabase.rpc('personal_wallet_revise_payable',{p_payable_id:input.payableId,p_action:input.action,p_expected_updated_at:input.expectedUpdatedAt,p_request_id:input.requestId,p_patch:input.patch||{}});
    if(error) throw new Error(error.message);
    if(data!==input.payableId) throw new Error('O banco não confirmou a alteração.');
    return data;
  },

  async createPayable(input: { creditor_name: string; creditor_type: 'PERSON' | 'COMPANY'; creditor_document?: string | null; description: string; category?: string; origin_type?: 'ACCOUNT' | 'CARD' | 'CASH'; origin_account_id?: string | null; origin_card_id?: string | null; total_amount: number; due_date?: string | null; interest_rate?: number; fine_percent?: number; notes?: string | null }) {
    if (!Number.isFinite(input.total_amount) || input.total_amount <= 0) throw new Error('Informe um valor válido para a dívida.');
    const document = String(input.creditor_document || '').replace(/\D/g, '');
    if (document && ![11, 14].includes(document.length)) throw new Error('Informe um CPF ou CNPJ válido.');
    const ownerUserId = await this.ownerId();
    const { data, error } = await supabase.from('personal_wallet_payables').insert({
      ...input,
      creditor_document: document || null,
      amount: input.total_amount,
      outstanding_balance: input.total_amount,
      owner_user_id: ownerUserId,
      status: 'PENDING',
    }).select().single();
    if (error) throw new Error(error.message);
    return data as PersonalWalletPayable;
  },

  async payPayable(input: { payableId: string; accountId: string | null; cardId?: string | null; amount: number; requestId: string; paymentDate?: string | null; receipt?: File | null; split?: { sources: Array<{ kind: 'ACCOUNT' | 'CARD'; id: string; amount: number; interestRate: number }> } }) {
    const ownerUserId = await this.ownerId();
    if (!Number.isFinite(input.amount) || input.amount <= 0 || Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001) throw new Error('Informe um valor positivo com até duas casas decimais.');
    const retroactiveDate = resolveRetroactivePaymentDate(input.paymentDate);
    const paymentDateParam = retroactiveDate ? { p_payment_date: retroactiveDate } : {};
    let proofPath: string | null = null;
    if (input.receipt) {
      const allowed: Record<string, string> = { ...CARD_IMAGE_EXTENSIONS, 'application/pdf': 'pdf' };
      const extension = allowed[input.receipt.type];
      if (!extension || input.receipt.size > 10 * 1024 * 1024) throw new Error('Use comprovante PDF, JPEG, PNG ou WebP de até 10 MB.');
      proofPath = `${ownerUserId}/${input.payableId}/${input.requestId}.${extension}`;
      const uploaded = await supabase.storage.from(PAYABLE_RECEIPTS_BUCKET).upload(proofPath, input.receipt, { contentType: input.receipt.type, upsert: false });
      if (uploaded.error && !/already exists|duplicate|conflict/i.test(uploaded.error.message)) throw new Error(`Falha ao enviar comprovante: ${uploaded.error.message}`);
    }
    if (input.split) {
      const { data, error } = await supabase.rpc('personal_wallet_pay_payable_split', {
        p_payable_id: input.payableId, p_sources: input.split.sources,
        p_request_id: input.requestId, p_proof_path: proofPath,
        ...paymentDateParam,
      });
      if (error) {
        if (proofPath) await supabase.storage.from(PAYABLE_RECEIPTS_BUCKET).remove([proofPath]);
        throw new Error(error.code === 'PGRST202' && retroactiveDate
          ? 'Pagamento com data retroativa aguarda atualização do banco de dados.'
          : error.message);
      }
      return data as { outstanding_balance: number; idempotent: boolean; card_charge_amount?: number };
    }
    if (input.accountId && input.cardId) throw new Error('Selecione apenas uma origem de fundos.');
    const { data, error } = input.cardId
      ? await supabase.rpc('personal_wallet_pay_payable_from_card', {
        p_payable_id: input.payableId, p_card_id: input.cardId, p_amount: input.amount,
        p_request_id: input.requestId, p_proof_path: proofPath,
        ...paymentDateParam,
      })
      : await supabase.rpc('personal_wallet_pay_payable', {
        p_payable_id: input.payableId, p_amount: input.amount,
        p_account_id: input.accountId, p_proof_path: proofPath, p_request_id: input.requestId,
        ...paymentDateParam,
      });
    if (error) {
      if (proofPath) await supabase.storage.from(PAYABLE_RECEIPTS_BUCKET).remove([proofPath]);
      throw new Error(error.code === 'PGRST202' && retroactiveDate
        ? 'Pagamento com data retroativa aguarda atualização do banco de dados.'
        : error.message);
    }
    return data as { outstanding_balance: number; idempotent: boolean };
  },

  async setPayableStatus(id: string, status: 'PAID' | 'CANCELED') {
    const ownerUserId = await this.ownerId();
    const { error } = await supabase.from('personal_wallet_payables').update({
      status,
      paid_at: status === 'PAID' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    }).eq('id', id).eq('owner_user_id', ownerUserId);
    if (error) throw new Error(error.message);
  },

  async createExpense(input: CreatePersonalWalletExpense) {
    const { data, error } = await supabase.rpc('personal_wallet_create_expense', {
      p_description: input.description,
      p_amount: input.amount,
      p_category: input.category,
      p_expense_date: input.expense_date,
      p_due_date: input.due_date || null,
      p_account_id: input.account_id || null,
      p_card_id: input.card_id || null,
      p_status: input.status || 'PENDING',
      p_installment_count: input.installment_count || 1,
      p_recurrence: input.recurrence || null,
      p_notes: input.notes || null,
      ...(input.requestId ? { p_request_id: input.requestId } : {}),
    });
    if (error) throw new Error(error.message);
    return String(data);
  },

  /** One atomic correction: payment month, exact due date and consolidated amount.
   * Moving an existing invoice never creates a second liability. The RPC rejects
   * paid cycles or divergent destination invoices and is request-idempotent.
   */
  async correctInvoiceOverride(input: {
    cardId: string; previousDueMonth: string | null;
    dueMonth: string; dueDate: string; amount: number; requestId: string;
  }) {
    const monthPattern = /^\d{4}-(0[1-9]|1[0-2])-01$/;
    if (!input.cardId || !input.requestId || !monthPattern.test(input.dueMonth)
      || (input.previousDueMonth !== null && !monthPattern.test(input.previousDueMonth)))
      throw new Error('Selecione o cartão e um mês de vencimento válido.');
    const timestamp = new Date(input.dueDate + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) ||
      Number.isNaN(timestamp.getTime()) || timestamp.toISOString().slice(0, 10) !== input.dueDate ||
      input.dueDate.slice(0, 7) !== input.dueMonth.slice(0, 7))
      throw new Error('Informe uma data de pagamento válida dentro do mês escolhido.');
    if (!Number.isFinite(input.amount) || input.amount <= 0 || input.amount > 9999999999.99 ||
      Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001)
      throw new Error('Informe o valor da fatura com até duas casas decimais.');
    const { data, error } = await supabase.rpc('personal_wallet_correct_invoice_override', {
      p_card_id: input.cardId, p_previous_due_month: input.previousDueMonth,
      p_new_due_month: input.dueMonth, p_due_date: input.dueDate,
      p_amount: input.amount, p_request_id: input.requestId,
    });
    if (error) throw new Error(error.message);
    return data as { card_id: string; expense_id: string; due_month: string | null; replayed: boolean; merged_duplicate?: boolean };
  },

  async setMonthlyInvoiceOverride(input: {
    cardId: string;
    dueMonth: string;
    amount: number;
    requestId: string;
  }) {
    if (!input.cardId || !input.dueMonth || !input.requestId) throw new Error('Dados obrigatórios da fatura ausentes.');
    if (!Number.isFinite(input.amount) || input.amount <= 0 || Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001) {
      throw new Error('Informe um valor positivo com até duas casas decimais.');
    }
    const { data, error } = await supabase.rpc('personal_wallet_set_monthly_invoice_override', {
      p_card_id: input.cardId,
      p_due_month: input.dueMonth,
      p_amount: input.amount,
      p_request_id: input.requestId,
    });
    if (error) throw new Error(error.message);
    return data as { card_id: string; expense_id: string; due_month: string | null; current_invoice: number; future_commitments: number; committed_limit: number; free_limit: number; replayed: boolean };
  },

  async cancelUnpaidInvoiceCycle(cardId: string, dueMonth: string, requestId: string) {
    if (!cardId || !requestId || !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(dueMonth)) {
      throw new Error('Identificação ou mês da fatura inválido.');
    }
    const { data, error } = await supabase.rpc('personal_wallet_cancel_unpaid_invoice_cycle', {
      p_card_id: cardId, p_due_month: dueMonth, p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    return data as { card_id: string; replayed: boolean; canceled_expenses: number };
  },

  async cancelInvoiceConsolidation(cardId: string, dueMonth: string, requestId: string) {
    if (!cardId || !requestId || !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(dueMonth)) {
      throw new Error('Identificação ou mês da fatura inválido.');
    }
    const { data, error } = await supabase.rpc('personal_wallet_cancel_invoice_consolidation', {
      p_card_id: cardId, p_due_month: dueMonth, p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    return data as { card_id: string; replayed: boolean };
  },

  async updateExpense(input: UpdatePersonalWalletExpense, requestId = generateUUID()) {
    if (!input.description.trim()) throw new Error('Informe a descrição do lançamento.');
    if (!Number.isFinite(input.amount) || input.amount <= 0 || Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001) {
      throw new Error('Informe um valor positivo com até duas casas decimais.');
    }
    const { error } = await supabase.rpc('personal_wallet_update_expense_idempotent', {
      p_expense_id: input.expenseId,
      p_description: input.description.trim(),
      p_amount: input.amount,
      p_category: input.category.trim() || 'Outros',
      p_expense_date: input.expenseDate,
      p_due_date: input.dueDate || null,
      p_notes: input.notes?.trim() || null,
      p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
  },

  async setExpenseStatus(expenseId: string, status: 'PAID' | 'CANCELED') {
    const { error } = await supabase.rpc('personal_wallet_set_expense_status', {
      p_expense_id: expenseId,
      p_status: status,
    });
    if (error) throw new Error(error.message);
  },

  /** Compra lançada por engano: apaga do banco (com parcelas e marcação de importação) e recalcula o cartão. */
  async deleteWrongExpense(expenseId: string, requestId = generateUUID()) {
    if (!expenseId || !requestId) throw new Error('Identificador do lançamento ausente.');
    const { data, error } = await supabase.rpc('personal_wallet_delete_wrong_expense', {
      p_expense_id: expenseId,
      p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    return data as { card_id: string; deleted: boolean; replayed: boolean };
  },

  /**
   * Excluir lançamento da fatura: compra é apagada do banco; fatura consolidada e demais tipos
   * mantêm a exclusão própria (cancelamento), que desfaz a consolidação.
   */
  async removeCardEntry(expense: { id: string; entry_type?: string | null } | undefined, expenseId: string, requestId = generateUUID()) {
    if (expense?.entry_type && expense.entry_type !== 'PURCHASE') return this.cancelExpense(expenseId, requestId);
    return this.deleteWrongExpense(expenseId, requestId);
  },

  /** Vários lançamentos da fatura de uma vez: tudo ou nada, numa única transação. */
  async deleteWrongExpenses(expenseIds: string[], requestId = generateUUID()) {
    if (!expenseIds.length) throw new Error('Selecione ao menos um lançamento.');
    const { data, error } = await supabase.rpc('personal_wallet_delete_wrong_expenses', {
      p_expense_ids: expenseIds,
      p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    return data as { deleted: number; card_ids: string[] };
  },

  /** Movimentação manual lançada por engano: apaga do banco e devolve o efeito no saldo. */
  async deleteWrongAccountOperation(operationId: string, requestId = generateUUID()) {
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(operationId)) throw new Error('Selecione um lançamento válido.');
    const { data, error } = await supabase.rpc('personal_wallet_delete_wrong_operation', {
      p_operation_id: operationId,
      p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    return data as { deleted: boolean; replayed: boolean };
  },

  async cancelExpense(expenseId: string, requestId = generateUUID()) {
    if (!expenseId || !requestId) throw new Error('Identificador do lançamento ausente.');
    const { data, error } = await supabase.rpc('personal_wallet_cancel_expense_idempotent', {
      p_expense_id: expenseId,
      p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    return data as { card_id: string; due_month: string | null; current_invoice: number; future_commitments: number; committed_limit: number; free_limit: number; replayed: boolean };
  },

  /** Restante da fatura levado à próxima (ou parcelado) numa única transação no servidor. */
  async rollInvoiceRemainder(input: {
    cardId: string;
    dueMonth: string;
    mode: 'ROLL_TO_NEXT' | 'INSTALLMENT_PLAN';
    nextDueMonth: string;
    expectedRemainder: number;
    installmentCount: number;
    totalAmount: number;
    requestId: string;
  }) {
    const { data, error } = await supabase.rpc('personal_wallet_roll_invoice_remainder', {
      p_card_id: input.cardId,
      p_due_month: input.dueMonth,
      p_mode: input.mode,
      p_next_due_month: input.nextDueMonth,
      p_expected_remainder: input.expectedRemainder,
      p_installment_count: input.installmentCount,
      p_total_amount: input.totalAmount,
      p_request_id: input.requestId,
    });
    if (error) throw new Error(error.message);
    return data as { expense_id: string; replayed: boolean };
  },

  /** Move as próximas parcelas para a fatura escolhida, sem cancelar nem recriar a compra. */
  async advanceInstallments(expenseId: string, targetDueMonth: string, count: number, discount: number, requestId: string) {
    const { data, error } = await supabase.rpc('personal_wallet_advance_installments', {
      p_expense_id: expenseId,
      p_target_due_month: targetDueMonth,
      p_count: count,
      p_discount: discount,
      p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    return data as { advanced_count: number; replayed: boolean };
  },

  /** Exclui só a parcela escolhida, ou ela e as seguintes, mantendo as demais e a numeração. */
  async cancelInstallments(expenseId: string, installmentId: string, scope: 'ONLY_CURRENT' | 'CURRENT_AND_NEXT', requestId: string) {
    const { data, error } = await supabase.rpc('personal_wallet_cancel_installments', {
      p_expense_id: expenseId,
      p_installment_id: installmentId,
      p_scope: scope,
      p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    return data as { canceled_count: number; replayed: boolean };
  },

  async payInvoicePartial(cardId: string, dueMonth: string, accountId: string | null, amount: number, requestId: string, paymentDate?: string) {
    if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
      throw new Error('Informe um valor positivo com até duas casas decimais.');
    }
    // Data do pagamento (America/Manaus): hoje/ausente omite o parâmetro
    // (compatível com a RPC atual); retroativa vai como p_payment_date e
    // vira a data do lançamento no extrato, nunca data futura.
    const retroactiveDate = resolveRetroactivePaymentDate(paymentDate);
    const { data, error } = await supabase.rpc('personal_wallet_pay_invoice_partial', {
      p_card_id: cardId,
      p_due_month: dueMonth,
      p_account_id: accountId || null,
      p_amount: amount,
      p_request_id: requestId,
      ...(retroactiveDate ? { p_payment_date: retroactiveDate } : {}),
    });
    if (error) throw new Error(error.code === 'PGRST202' && retroactiveDate
      ? 'Pagamento de fatura com data retroativa aguarda atualização do banco de dados.'
      : error.message);
    return Number(data || 0);
  },
};

const READ_ONLY_WALLET_METHODS = new Set<keyof typeof personalWalletServiceImpl>([
  'ownerId',
  'getStatementRowsForReview',
  'loadOverview',
  'load',
  'getWalletResetArchive',
  'loadCardInvoiceFacts',
  'getWalletPinProfile',
  'getCardVault',
  'getCardLoginVault',
  'ensureDefaultCashAccount',
  'loadInvoiceReminderCards',
  'payableRevisionAvailable',
]);

export { assertWalletOnlineForWrite };

const visiblePendingOperations = (rows: unknown, accounts: unknown): WalletPendingOperation[] => {
  const accountIds = new Set(((accounts || []) as Array<{ id: string; archived_at?: string | null }>)
    .filter(account => !account.archived_at).map(account => account.id));
  return ((rows || []) as WalletPendingOperation[])
    .filter(row => accountIds.has(row.account_id))
    .map(row => ({ ...row, amount: Number(row.amount), posted_amount: Number(row.posted_amount || 0) }));
};

export const personalWalletService: typeof personalWalletServiceImpl = guardWalletWrites(
  personalWalletServiceImpl,
  READ_ONLY_WALLET_METHODS,
);
