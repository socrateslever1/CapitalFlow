
// types.ts

import type { ArchiveReason } from './domain/credit/archivePolicy';

/* =====================================================
   LOAN CORE
===================================================== */

// Unifica todos os status possíveis em um único enum para consistência
export enum LoanStatus {
  // Status de Parcela/Interno
  PENDING = 'PENDING',
  PAID = 'PAID',
  LATE = 'LATE',
  PARTIAL = 'PARTIAL',

  // Status de Contrato/Visualização
  ATIVO = 'ATIVO',
  PAGO = 'PAGO',
  QUITADO = 'QUITADO',
  CANCELADO = 'CANCELADO',
  EM_DIA = 'EM_DIA',
  ATRASADO = 'ATRASADO',
  ATRASO_CRITICO = 'ATRASO_CRITICO',
  RENEGOCIADO = 'RENEGOCIADO',
  EM_ACORDO = 'EM_ACORDO',
  ARQUIVADO = 'ARQUIVADO',
}

export type PaymentMethod =
  | 'PIX'
  | 'CASH'
  | 'BANK_TRANSFER'
  | 'OTHER';

export interface CapitalSource {
  id: string;
  profile_id: string;
  name: string;
  balance: number;
  type: 'PROPRIO' | 'TERCEIROS' | 'MISTO' | 'BANK' | 'CARD' | 'CASH' | 'WALLET' | 'CAIXA' | 'Caixa';
  description?: string;
  logo_url?: string;
  created_at?: string;
  operador_permitido_id?: string | null;
}

export type SortOption = 'RECENT' | 'NAME' | 'VALUE' | 'STATUS' | 'DUE_DATE_ASC' | 'NAME_ASC' | 'CREATED_DESC' | 'UPDATED_DESC';

export type AppTab = 'DASHBOARD' | 'DOSSIER' | 'CLIENTS' | 'LEGAL' | 'SOURCES' | 'PROFILE' | 'SETTINGS' | 'CONTRACT_DETAILS' | 'SIMULATOR' | 'FLOW' | 'LEGAL_DOCUMENT_EDITOR' | 'EXTRATO' | 'SUPPORT' | 'REPORTS' | 'MY_WALLET' | 'PLATFORM_ADMIN' | 'MODULE_STORE';

export type LoanBillingModality =
  | 'MONTHLY'
  | 'BIWEEKLY'
  | 'WEEKLY'
  | 'INSTALLMENT_FIXED'
  | 'DAILY_FREE'
  | 'DAILY_FIXED_TERM'
  | 'DAILY'
  | 'DAILY_30_INTEREST'
  | 'DAILY_30_CAPITAL'
  | 'DAILY_FIXED';

export type CollectionDaysMode =
  | 'ALL_DAYS'
  | 'SKIP_SUNDAY'
  | 'SKIP_WEEKEND';

export interface LoanPolicy {
  interestRate: number;
  finePercent: number;
  dailyInterestPercent: number;
  collectionDaysMode?: CollectionDaysMode;
  interestFreeInstallment?: boolean;
  fundingPaymentMethod?: 'CREDIT_CARD' | 'BANK_ACCOUNT_DEBIT';
  cardPurchaseInstallmentsCount?: number;
  cardPurchaseAlreadyCharged?: boolean;
  cardPurchaseChargeDate?: string;
  cardPurchaseChargedAmount?: string;
  cardPurchaseBankReference?: string;
}

/* =====================================================
   USER PROFILE
===================================================== */

export interface UserProfile {
  id: string;
  profile_id: string;
  name: string;
  email: string;
  role?: string;
  fullName?: string;
  businessName?: string;
  document?: string;
  address?: string;
  city?: string;
  state?: string;
  pixKey?: string;
  defaultInterestRate?: number;
  defaultFinePercent?: number;
  defaultDailyInterestPercent?: number;
  interestBalance?: number;
  accessLevel?: 'ADMIN' | 'OPERATOR' | 'VIEWER';
  phone?: string;
  ui_nav_order?: AppTab[];
  ui_hub_order?: AppTab[];
  ui_mobile_nav_order?: AppTab[];
  supervisor_id?: string;
  photo?: string;
  totalAvailableCapital?: number;
  addressNumber?: string;
  neighborhood?: string;
  brandColor?: string;
  zipCode?: string;
  logoUrl?: string;
  contato_whatsapp?: string;
  targetCapital?: number;
  targetProfit?: number;
  createdAt?: string;
}

/* =====================================================
   CLIENT
===================================================== */

export interface Client {
  id: string;
  profile_id: string;
  name: string;
  phone: string;
  document: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  notes?: string;
  fotoUrl?: string;
  createdAt: string;
  access_code?: string;
  client_number?: string;
  registration_status?: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'REVIEWED' | null;
  registration_submitted_at?: string | null;
  registration_document_count?: number;
  cpf_in_identity?: boolean;
  /** Legacy DB-shaped field; adapters should prefer collectionDaysMode. */
  collection_days_mode?: CollectionDaysMode;
  collectionDaysMode?: CollectionDaysMode;
}

/* =====================================================
   AGREEMENTS
===================================================== */

export type AgreementType =
  | 'PARCELADO_COM_JUROS'
  | 'PARCELADO_SEM_JUROS'
  | 'QUITACAO';

export type AgreementStatus =
  | 'ACTIVE'
  | 'PAID'
  | 'BROKEN'
  | 'ATIVO'
  | 'PAGO'
  | 'CANCELADO'
  | 'FINALIZADO'
  | 'QUEBRADO';

export interface AgreementInstallment {
  id: string;
  agreementId: string;
  number: number;
  dueDate: string;
  amount: number;
  principalAmount?: number;
  legalInterestAmount?: number;
  principalBalanceAfter?: number;
  status: 'PENDING' | 'PAID' | 'LATE' | 'PARTIAL' | 'PAGO';
  paidAmount: number;
  paidDate?: string;
}

export interface Agreement {
  id: string;
  loanId: string;
  type?: AgreementType;
  totalDebtAtNegotiation: number;
  negotiatedTotal: number;
  interestRate: number;
  installmentsCount: number;
  frequency: 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';
  startDate: string;
  firstDueDate?: string;
  status: AgreementStatus;
  createdAt: string;
  installments?: AgreementInstallment[];
  gracePeriod?: number;
  discount?: number;
  downPayment?: number;
  legalDocumentId?: string;
  calculationMode?: 'BY_INSTALLMENTS' | 'BY_INSTALLMENT_VALUE' | 'BY_VALUE_AND_COUNT';
  interestApplicationMode?: 'TOTAL_ONCE' | 'MONTHLY_SIMPLE';
  interestBaseMode?: 'TOTAL_DEBT' | 'CAPITAL_ONLY';
  installmentValue?: number;
  calculationResult?: 'DISCOUNT' | 'SAME' | 'INCREASE';
}

/* =====================================================
   LOAN DOCUMENTS
===================================================== */

export interface LoanDocument {
  id: string;
  url: string;
  name: string;
  type: 'IMAGE' | 'PDF';
  visibleToClient: boolean;
  uploadedAt: string;
}

/* =====================================================
   INSTALLMENTS + LEDGER
===================================================== */

export interface Installment {
  id: string;
  dueDate: string;
  amount: number;
  principalRemaining: number;
  interestRemaining: number;
  lateFeeAccrued: number;
  paidTotal: number;
  status: LoanStatus;
  scheduledPrincipal: number;
  scheduledInterest: number;
  paidPrincipal: number;
  paidInterest: number;
  paidLateFee: number;
  /** Data do último recebimento nesta parcela (contrato mensal renovado reaproveita a parcela). */
  lastPaymentDate?: string | null;
  renewalCount?: number;
  paidDate?: string;
  avApplied?: number;
  paidAmount?: number;
  number?: number;
  logs?: string[];
  paymentOfferStatus?: 'ACTIVE' | 'CANCELLED' | 'USED' | 'EXPIRED';
  paymentOfferType?: 'SETTLEMENT' | 'INTEREST_RENEWAL';
  paymentOfferAgreedDate?: string;
  paymentOfferValidUntil?: string;
  paymentOfferDiscountPercent?: number;
  paymentOfferDiscountValue?: number;
  paymentOfferDiscountApplied?: number;
  paymentOfferWaiveLateFee?: boolean;
  paymentOfferWaiveFine?: boolean;
  paymentOfferWaiveDailyInterest?: boolean;
  paymentOfferFineAmount?: number;
  paymentOfferDailyInterestAmount?: number;
  paymentOfferFineForgiven?: number;
  paymentOfferDailyInterestForgiven?: number;
  paymentOfferOriginalAmount?: number;
  paymentOfferLateFeeForgiven?: number;
  paymentOfferGrossAmount?: number;
  paymentOfferAmount?: number;
  paymentOfferNote?: string;
  paymentOfferCreatedAt?: string;
}

export type LedgerEventType =
  | 'PAYMENT'
  | 'CHARGE'
  | 'RENEGOTIATION_CREATED'
  | 'RENEGOTIATION_BROKEN'
  | 'AGREEMENT_PAYMENT'
  | 'INFO';

export interface LedgerEntry {
  id: string;
  date: string;
  type: LedgerEventType | string;
  amount: number;
  principalDelta: number;
  interestDelta: number;
  lateFeeDelta: number;
  sourceId?: string;
  installmentId?: string;
  agreementId?: string;
  notes?: string;
  category?: string;
  meta?: any;
  receiptCode?: string;
  idempotencyKey?: string | null;
  reversedOfTransactionId?: string | null;
  createdAt?: string;
  operatorId?: string | null;
}

export interface PortalFile {
  id: string;
  profile_id?: string;
  client_id?: string;
  loan_id: string;
  payment_intent_id?: string | null;
  direction: 'CLIENT_TO_OPERATOR' | 'OPERATOR_TO_CLIENT';
  category: 'PAYMENT_PROOF' | 'DOCUMENT' | 'NOTE' | 'OTHER';
  file_name?: string | null;
  file_url: string;
  mime_type?: string | null;
  file_size?: number | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'VISIBLE' | 'ARCHIVED';
  metadata?: any;
  created_at?: string;
  updated_at?: string;
}

/* =====================================================
   LOAN
===================================================== */

export interface Loan {
  id: string;
  clientId: string;
  profile_id: string;
  profileId?: string; // Adicionado para compatibilidade camelCase
  owner_id?: string;
  operador_responsavel_id?: string;
  debtorName: string;
  debtorPhone: string;
  debtorDocument: string;
  debtorAddress?: string;
  pixKey?: string;
  guaranteeDescription?: string;
  sourceId: string;
  /** Origem financeira escolhida na emissão (Capital padrão, fonte, conta ou cartão). Ausente em contratos legados. */
  fundingOrigin?: import('./domain/finance/contractFundingOrigin').ContractFundingOrigin;
  fundingAllocations?: Array<{ sourceId: string; amount: number; percentage?: number }>;
  preferredPaymentMethod: PaymentMethod;
  principal: number;
  originalPrincipal?: number;
  interestRate: number;
  finePercent: number;
  dailyInterestPercent: number;
  billingCycle: LoanBillingModality;
  startDate: string;
  installments: Installment[];
  totalToReceive: number;
  ledger: LedgerEntry[];
  notes: string;
  status: LoanStatus;
  capitalOnlyRecovery?: boolean;
  interestFreeInstallment?: boolean;
  isArchived?: boolean;
  archiveReason?: ArchiveReason | null;
  archiveNote?: string | null;
  archivedAt?: string | null;
  skipWeekends?: boolean;
  collectionDaysMode?: CollectionDaysMode;
  clientAvatarUrl?: string;
  activeAgreement?: Agreement;
  pastAgreements?: Agreement[];
  paymentSignals?: any[];
  portalFiles?: PortalFile[];
  supportUnreadCount?: number;
  customDocuments?: LoanDocument[];
  createdAt?: string;
  updatedAt?: string;
  attachments?: string[];
  documentPhotos?: string[];
  policiesSnapshot?: LoanPolicy | null;
  amortizationType?: 'JUROS' | 'PRICE' | 'SAC';
  fundingTotalPayable?: number;
  fundingCost?: number;
  fundingProvider?: string;
  fundingFeePercent?: number;
  fundingCalculationMode?: 'TOTAL' | 'INSTALLMENT' | 'RATE';
  fundingInstallmentsCount?: number;
  fundingMonthlyRate?: number;
  fundingInstallmentValue?: number;
  customerMarginPercent?: number;
  customerInstallmentValue?: number;
  customerTotalPayable?: number;
  fundingOperatorAbsorbsInterest?: boolean;
  fundingPaymentMethod?: 'CREDIT_CARD' | 'BANK_ACCOUNT_DEBIT';
  cardPurchaseInstallmentsCount?: number;
  portalToken?: string;
  portalShortcode?: string;
  contato_whatsapp?: string;
  witnesses?: LegalWitness[];
  last_billed_at?: string;
  billing_count?: number;
  /**
   * Prazo extra (Supabase `contratos.prazo_extra_*`, fonte única também do
   * SimpleCapital). Ausentes antes da migration: o app não pode quebrar.
   * Sem congelar, só pausam alerta/cobrança; com `prazoExtraCongelar`, o
   * total devido fotografado em `prazoExtraValorCongelado` é imposto no
   * recebimento pelas condições por parcela até `prazoExtraAte`.
   */
  prazoExtraAte?: string | null;
  prazoExtraCongelar?: boolean;
  prazoExtraValorCongelado?: number | null;
  prazoExtraNota?: string | null;
  prazoExtraCriadoEm?: string | null;
  prazoExtraCriadoPor?: string | null;
  prazoExtraAtualizadoEm?: string | null;
}

/* =====================================================
   LEGAL
===================================================== */

export interface LegalWitness {
  id?: string;
  name: string;
  document: string;
}

export interface LegalDocumentParams {
  loanId: string;
  codigo_contrato?: string;
  clientName: string;
  amount: number;
  principalAmount?: number;
  originalPrincipalAmount?: number;
  principalPaidAmount?: number;
  legalInterestRatePercent?: number;
  legalInterestAmount?: number;
  legalTotalAmount?: number;
  legalReconciliation?: {
    originalPrincipalAmount: number;
    principalPaidAmount: number;
    legalPrincipalBalance: number;
    operationalPrincipalBalance: number;
    operationalTotalBalance: number;
    operationalInterestBalance: number;
    operationalLateFeeBalance: number;
    ledgerPrincipalPaidAmount: number;
    installmentPrincipalPaidAmount: number;
    differenceAmount: number;
    capitalDifferenceAmount: number;
    isReconciled: boolean;
    warnings: string[];
  };
  legalValidationErrors?: string[];
  requiredSignatureRoles?: string[];
  creditorName?: string;
  creditorDoc?: string;
  creditorAddress?: string;
  debtorName?: string;
  debtorDoc?: string;
  debtorPhone?: string;
  debtorAddress?: string;
  totalDebt?: number;
  originDescription?: string;
  installments?: AgreementInstallment[];
  city?: string;
  state?: string;
  witnesses?: LegalWitness[];
  contractDate?: string;
  agreementDate?: string;
  timestamp?: string;
  discount?: number;
  gracePeriod?: number;
  downPayment?: number;
  // Qualificação Completa
  creditorNationality?: string;
  creditorMaritalStatus?: string;
  creditorProfession?: string;
  creditorRG?: string;
  debtorNationality?: string;
  debtorMaritalStatus?: string;
  debtorProfession?: string;
  debtorRG?: string;
  // Novos campos para o modelo V2
  incluirGarantia?: boolean;
  tipoGarantia?: string;
  descricaoGarantia?: string;
  incluirPenhoraAutomatica?: boolean;
  incluirAvalista?: boolean;
  avalistaNome?: string;
  avalistaCPF?: string;
  avalistaEndereco?: string;
  multaPercentual?: number;
  jurosMensal?: number;
  honorariosPercentual?: number;
  billingCycle?: string;
  amortizationType?: string;
  isAgreement?: boolean;
  contractDurationDays?: number;
  templateId?: string;
  clauses?: {
    penhora?: boolean;
    avalista?: boolean;
    foro?: boolean;
    multa?: boolean;
  };
  campos_faltantes?: string[];
  customContent?: string;
}

export interface LegalDocumentRecord {
  id: string;
  loanId: string;
  type?: string;
  created_at: string;
  public_access_token?: string;
  view_token?: string;
  hashSHA256?: string;
  agreementId?: string;
  snapshot?: LegalDocumentParams;
  status?: 'SIGNED' | 'PENDING';
  status_assinatura?: string;
}

export type LoanStatusFilter =
  | 'TODOS'
  | 'ATRASADOS'
  | 'EM_DIA'
  | 'QUITADO'
  | 'PAGOS'
  | 'RENEGOCIADO'
  | 'ARQUIVADOS'
  | 'PRAZO_EXTRA'
  | 'ATRASO_CRITICO';

export type AccessLevel = 'ADMIN' | 'OPERATOR' | 'VIEWER';

export interface PaymentModalState {
  loan: Loan;
  inst: Installment;
  calculations: {
    total: number;
    interestHandling?: any; // TODO: Define a proper type for interestHandling
  };
}

export interface UIController {
  paymentModal: PaymentModalState | null;
  paymentType: PaymentType;
  avAmount: string;
  setIsProcessingPayment: (isProcessing: boolean) => void;
  closeModal: () => void;
  setAvAmount: (amount: string) => void;
  setShowReceipt: (receipt: any) => void; // TODO: Define Receipt type
  openModal: (modalName: string) => void;
}

export interface ProfileUIController {
  resetPasswordInput: string;
  deleteAccountAgree: boolean;
  deleteAccountConfirm: string;
  closeModal: () => void;
}

export interface SourceUIController {
  sourceForm: {
    name: string;
    type: CapitalSource["type"];
    balance: string;
    logo_url?: string;
    operador_permitido_id?: string;
  };
  isSaving: boolean;
  activeModal: {
    payload?: CapitalSource;
  } | null;
  addFundsValue: string | null;
  editingSource: CapitalSource | null;
  withdrawValue: string | null;
  withdrawSourceId: string | null;
  closeModal: () => void;
  setIsSaving: (isSaving: boolean) => void;
  setEditingSource: (source: CapitalSource | null) => void;
}

export type AmortizationType = 'JUROS' | 'PRICE' | 'SAC';

export interface Sheet {
  name: string;
  headers: string[];
  rows: any[][];
}

export interface ImportCandidate {
  nome: string;
  documento: string;
  whatsapp: string;
  email?: string;
  endereco?: string;
  cidade?: string;
  uf?: string;
  valor_base: number;
  data_referencia?: string;
  notes?: string;
  status: 'OK' | 'AVISO' | 'ERRO';
  mensagens: string[];
  original_row: any;
}

export type PaymentType = 'FULL' | 'RENEW_INTEREST' | 'RENEW_AV' | 'LEND_MORE' | 'CUSTOM' | 'PARTIAL_INTEREST';

export type EventStatus =
  | 'PENDING'
  | 'DONE'
  | 'LATE'
  | 'PAID'
  | 'PARTIAL'
  | 'OVERDUE'
  | 'DUE_TODAY'
  | 'DUE_SOON'
  | 'UPCOMING';
