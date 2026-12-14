
// services/adapters/loanAdapter.ts
import { Agreement, AgreementInstallment, Installment, Loan, LoanStatus } from '../../types';
import { asArray, asNumber, asString, safeDateOnlyString, safeDateString } from '../../utils/safe';
import { normalizeCollectionDaysMode } from '../../utils/dateHelpers';

const firstPositiveNumber = (...values: any[]): number => {
  const numbers = values.map(value => asNumber(value)).filter(value => Number.isFinite(value));
  const positive = numbers.find(value => value > 0);
  return positive ?? numbers[0] ?? 0;
};

/**
 * Normaliza o status do Contrato (Loan) para o enum do frontend.
 */
function normalizeLoanStatus(statusRaw: unknown): LoanStatus {
  const s = asString(statusRaw).toUpperCase().trim();
  if (!s) return LoanStatus.ATIVO;
  if (['ATIVO', 'ACTIVE', 'OPEN', 'ABERTO'].includes(s)) return LoanStatus.ATIVO;
  if (['EM_ACORDO', 'AGREEMENT', 'IN_AGREEMENT'].includes(s)) return LoanStatus.EM_ACORDO;
  if (['RENEGOCIADO', 'RENEGOTIATED'].includes(s)) return LoanStatus.RENEGOCIADO;
  if (['PAGO', 'PAID', 'QUITADO', 'QUITADA', 'FINALIZADO'].includes(s)) return LoanStatus.PAGO;
  if (['CANCELADO', 'CANCELLED'].includes(s)) return LoanStatus.CANCELADO;
  if (['ATRASADO', 'LATE', 'OVERDUE'].includes(s)) return LoanStatus.ATRASADO;
  return LoanStatus.ATIVO;
}

/**
 * Normaliza status de acordo (banco) para o padrão esperado pelo frontend.
 */
function normalizeAgreementStatus(statusRaw: unknown): 'ACTIVE' | 'PAID' | 'BROKEN' {
  const s = asString(statusRaw).toUpperCase().trim();
  if (!s) return 'ACTIVE';
  if (['PAGO', 'PAID', 'QUITADO', 'QUITADA', 'FINALIZADO', 'SETTLED'].includes(s)) return 'PAID';
  if (['BROKEN', 'QUEBRADO', 'CANCELADO', 'INATIVO', 'QUEBROU'].includes(s)) return 'BROKEN';
  if (['ATIVO', 'ACTIVE', 'ABERTO', 'OPEN'].includes(s)) return 'ACTIVE';
  return 'ACTIVE';
}

function normalizeAgreementFrequency(frequencyRaw: unknown): 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' {
  const s = asString(frequencyRaw).toUpperCase().trim();
  if (['WEEKLY', 'SEMANAL'].includes(s)) return 'WEEKLY';
  if (['BIWEEKLY', 'QUINZENAL'].includes(s)) return 'BIWEEKLY';
  return 'MONTHLY';
}

/**
 * Normaliza status de parcela de acordo (banco) para padrão do frontend.
 */
function normalizeAgreementInstallmentStatus(
  statusRaw: unknown
): 'PENDING' | 'PAID' | 'LATE' | 'PARTIAL' {
  const s = asString(statusRaw).toUpperCase().trim();
  if (!s) return 'PENDING';
  if (s === 'PENDENTE') return 'PENDING';
  if (s === 'PAGO') return 'PAID';
  if (s === 'ATRASADO') return 'LATE';
  if (s === 'PARCIAL') return 'PARTIAL';
  return 'PENDING';
}

/**
 * Normaliza status de parcelas do loan (caso existam variações)
 */
function normalizeLoanInstallmentStatus(statusRaw: unknown): LoanStatus {
  const s = asString(statusRaw).toUpperCase().trim();
  if (!s) return LoanStatus.PENDING;
  if (s === 'PAID' || s === 'PAGO' || s === 'QUITADO' || s === 'QUITADA' || s === 'FINALIZADO') return LoanStatus.PAID;
  if (s === 'OPEN' || s === 'ABERTO') return LoanStatus.PENDING;
  if (s === 'LATE' || s === 'ATRASADO') return LoanStatus.LATE;
  if (s === 'PARTIAL' || s === 'PARCIAL') return LoanStatus.PARTIAL;
  return LoanStatus.PENDING;
}

/**
 * Adapter do acordo para o formato Agreement esperado pelo frontend.
 */
export function agreementAdapter(rawAgreement: any, rawInstallments?: any[]): Agreement {
  const a = rawAgreement ?? {};

  const installments: AgreementInstallment[] = asArray(rawInstallments).map((p: any) => {
    return {
      id: asString(p?.id),
      agreementId: asString(p?.acordo_id ?? p?.agreement_id ?? a?.id),
      number: asNumber(p?.numero ?? p?.installment_number ?? p?.n),
      amount: asNumber(p?.valor_parcela ?? p?.amount ?? p?.valor),
      dueDate: safeDateOnlyString(p?.data_vencimento ?? p?.due_date ?? p?.dueDate, 'dueDate'),
      paidDate: safeDateOnlyString(p?.paid_at ?? p?.paidAt ?? p?.data_pagamento),
      status: normalizeAgreementInstallmentStatus(p?.status),
      paidAmount: asNumber(p?.paid_amount ?? p?.valor_pago ?? p?.paidAmount ?? 0),
    } as AgreementInstallment;
  });

  const agreement: Agreement = {
    id: asString(a?.id),
    loanId: asString(a?.loan_id ?? a?.contrato_id),
    type: asString(a?.tipo ?? a?.type) as any,
    status: normalizeAgreementStatus(a?.status),
    negotiatedTotal: asNumber(a?.total_negociado ?? a?.negotiatedTotal ?? a?.total),
    totalDebtAtNegotiation: asNumber(a?.total_divida_base ?? a?.totalDebtAtNegotiation),
    installmentsCount: asNumber(a?.num_parcelas ?? a?.installmentsCount ?? installments.length),
    frequency: normalizeAgreementFrequency(a?.periodicidade ?? a?.frequency) as any,
    startDate: safeDateString(a?.created_at ?? a?.startDate ?? new Date().toISOString()),
    interestRate: firstPositiveNumber(a?.interest_rate, a?.juros_mensal_percent, a?.juros_aplicado, a?.interestRate),
    calculationMode: asString(a?.calculation_mode ?? a?.calculationMode) as any,
    interestApplicationMode: asString(a?.interest_application_mode ?? a?.interestApplicationMode) as any,
    interestBaseMode: asString(a?.interest_base_mode ?? a?.interestBaseMode) as any,
    installmentValue: asNumber(a?.installment_value ?? a?.installmentValue),
    createdAt: safeDateString(a?.created_at ?? a?.createdAt),
    installments,
  } as Agreement;

  return agreement;
}

/**
 * Mapeia Loan do formato retornado pelo Supabase para o shape usado no frontend.
 * IMPORTANTE: saída SEMPRE em camelCase (igual types.ts).
 */
export function mapLoanFromDB(
  rawLoan: any,
  rawInstallments: any[],
  rawAgreement?: any,
  rawAgreementInstallments?: any[]
): Loan {
  const l = rawLoan ?? {};

  const installments: Installment[] = asArray(rawInstallments).map((inst: any) => {
    const status = normalizeLoanInstallmentStatus(inst?.status);

    return {
      id: asString(inst?.id),
      dueDate: safeDateOnlyString(inst?.data_vencimento ?? inst?.due_date ?? inst?.dueDate, 'dueDate'),
      amount: asNumber(inst?.valor_parcela ?? inst?.amount),
      scheduledPrincipal: asNumber(inst?.scheduled_principal ?? inst?.scheduledPrincipal),
      scheduledInterest: asNumber(inst?.scheduled_interest ?? inst?.scheduledInterest),
      principalRemaining: asNumber(inst?.principal_remaining ?? inst?.principalRemaining),
      interestRemaining: asNumber(inst?.interest_remaining ?? inst?.interestRemaining),
      lateFeeAccrued: asNumber(inst?.late_fee_accrued ?? inst?.lateFeeAccrued),
      avApplied: asNumber(inst?.av_applied ?? inst?.avApplied),
      paidPrincipal: asNumber(inst?.paid_principal ?? inst?.paidPrincipal),
      paidInterest: asNumber(inst?.paid_interest ?? inst?.paidInterest),
      paidLateFee: asNumber(inst?.paid_late_fee ?? inst?.paidLateFee),
      paidTotal: asNumber(inst?.paid_total ?? inst?.paidTotal),
      lastPaymentDate: safeDateOnlyString(inst?.last_payment_date ?? inst?.lastPaymentDate) || null,
      status,
      paidDate: safeDateOnlyString(inst?.paid_date ?? inst?.paidDate),
      paidAmount: asNumber(inst?.paid_amount ?? inst?.valor_pago ?? inst?.paidAmount),
      logs: asArray(inst?.logs),
      renewalCount: asNumber(inst?.renewal_count ?? inst?.renewalCount),
      number: asNumber(inst?.numero_parcela ?? inst?.number ?? inst?.numero ?? inst?.n),
      paymentOfferStatus: asString(inst?.payment_offer_status ?? inst?.paymentOfferStatus) as Installment['paymentOfferStatus'],
      paymentOfferType: asString(inst?.payment_offer_type ?? inst?.paymentOfferType, 'SETTLEMENT') as Installment['paymentOfferType'],
      paymentOfferAgreedDate: safeDateOnlyString(inst?.payment_offer_agreed_date ?? inst?.paymentOfferAgreedDate),
      paymentOfferValidUntil: safeDateOnlyString(inst?.payment_offer_valid_until ?? inst?.paymentOfferValidUntil),
      paymentOfferDiscountPercent: asNumber(inst?.payment_offer_discount_percent ?? inst?.paymentOfferDiscountPercent),
      paymentOfferDiscountValue: asNumber(inst?.payment_offer_discount_value ?? inst?.paymentOfferDiscountValue),
      paymentOfferDiscountApplied: asNumber(inst?.payment_offer_discount_applied ?? inst?.paymentOfferDiscountApplied),
      paymentOfferWaiveLateFee: !!(inst?.payment_offer_waive_late_fee ?? inst?.paymentOfferWaiveLateFee),
      paymentOfferWaiveFine: !!(inst?.payment_offer_waive_fine ?? inst?.paymentOfferWaiveFine),
      paymentOfferWaiveDailyInterest: !!(inst?.payment_offer_waive_daily_interest ?? inst?.paymentOfferWaiveDailyInterest),
      paymentOfferFineAmount: asNumber(inst?.payment_offer_fine_amount ?? inst?.paymentOfferFineAmount),
      paymentOfferDailyInterestAmount: asNumber(inst?.payment_offer_daily_interest_amount ?? inst?.paymentOfferDailyInterestAmount),
      paymentOfferFineForgiven: asNumber(inst?.payment_offer_fine_forgiven ?? inst?.paymentOfferFineForgiven),
      paymentOfferDailyInterestForgiven: asNumber(inst?.payment_offer_daily_interest_forgiven ?? inst?.paymentOfferDailyInterestForgiven),
      paymentOfferOriginalAmount: asNumber(inst?.payment_offer_original_amount ?? inst?.paymentOfferOriginalAmount),
      paymentOfferLateFeeForgiven: asNumber(inst?.payment_offer_late_fee_forgiven ?? inst?.paymentOfferLateFeeForgiven),
      paymentOfferGrossAmount: asNumber(inst?.payment_offer_gross_amount ?? inst?.paymentOfferGrossAmount),
      paymentOfferAmount: asNumber(inst?.payment_offer_amount ?? inst?.paymentOfferAmount),
      paymentOfferNote: asString(inst?.payment_offer_note ?? inst?.paymentOfferNote),
      paymentOfferCreatedAt: safeDateString(inst?.payment_offer_created_at ?? inst?.paymentOfferCreatedAt),
    } as Installment;
  });

  const startDate = safeDateOnlyString(l?.start_date ?? l?.startDate, 'startDate');

  const activeAgreement = rawAgreement
    ? agreementAdapter(rawAgreement, rawAgreementInstallments)
    : undefined;

  // funding vindo do banco (snake_case) ou de payloads antigos (camelCase)
  const fundingTotalPayable = asNumber(l?.funding_total_payable ?? l?.fundingTotalPayable);
  const fundingCost = asNumber(l?.funding_cost ?? l?.fundingCost);

  const collectionDaysMode = normalizeCollectionDaysMode(
    l?.policies_snapshot?.collectionDaysMode ?? l?.policiesSnapshot?.collectionDaysMode,
    !!(l?.skip_weekends ?? l?.skipWeekends)
  );

  const loan: Loan = {
    id: asString(l?.id),

    // necessário p/ PIX/Portal (Realtime/RLS e criação de charge)
    profile_id: asString(l?.profile_id ?? l?.profileId ?? l?.owner_id ?? l?.ownerId) || l?.profile_id || l?.profileId || null,
    profileId: asString(l?.profile_id ?? l?.profileId ?? l?.owner_id ?? l?.ownerId) || l?.profile_id || l?.profileId || null,

    clientId: asString(l?.client_id ?? l?.clientId ?? l?.clientID) || null,
    debtorName: asString(l?.debtor_name ?? l?.debtorName),
    debtorPhone: asString(l?.debtor_phone ?? l?.debtorPhone),
    debtorDocument: asString(l?.debtor_document ?? l?.debtorDocument),
    debtorAddress: asString(l?.debtor_address ?? l?.debtorAddress),

    sourceId: asString(l?.source_id ?? l?.sourceId),
    preferredPaymentMethod: asString(
      l?.preferred_payment_method ?? l?.preferredPaymentMethod,
      'PIX'
    ) as any,
    pixKey: asString(l?.pix_key ?? l?.pixKey),

    billingCycle: asString(l?.billing_cycle ?? l?.billingCycle) as any,
    amortizationType: asString(l?.amortization_type ?? l?.amortizationType, 'JUROS') as any,

    principal: asNumber(l?.principal),
    originalPrincipal: asNumber(l?.original_principal ?? l?.originalPrincipal) || undefined,

    // ✅ SAÍDA EM camelCase (igual types.ts)
    fundingTotalPayable: fundingTotalPayable || undefined,
    fundingCost: fundingCost || undefined,
    fundingProvider: asString(l?.funding_provider ?? l?.fundingProvider),
    fundingFeePercent: asNumber(l?.funding_fee_percent ?? l?.fundingFeePercent),
    fundingCalculationMode: asString(l?.funding_calculation_mode ?? l?.fundingCalculationMode) as any,
    fundingInstallmentsCount: asNumber(l?.funding_installments_count ?? l?.fundingInstallmentsCount),
    fundingMonthlyRate: asNumber(l?.funding_monthly_rate ?? l?.fundingMonthlyRate),
    fundingInstallmentValue: asNumber(l?.funding_installment_value ?? l?.fundingInstallmentValue),
    customerMarginPercent: asNumber(l?.customer_margin_percent ?? l?.customerMarginPercent),
    customerInstallmentValue: asNumber(l?.customer_installment_value ?? l?.customerInstallmentValue),
    customerTotalPayable: asNumber(l?.customer_total_payable ?? l?.customerTotalPayable),
    fundingPaymentMethod: asString(l?.funding_payment_method ?? l?.fundingPaymentMethod, 'CREDIT_CARD') as any,

    interestRate: firstPositiveNumber(l?.interest_rate, l?.juros_mensal_percent, l?.juros_aplicado, l?.policies_snapshot?.interestRate, l?.policiesSnapshot?.interestRate, l?.interestRate),
    finePercent: firstPositiveNumber(l?.fine_percent, l?.multa_percent, l?.policies_snapshot?.finePercent, l?.policiesSnapshot?.finePercent, l?.finePercent),
    dailyInterestPercent: firstPositiveNumber(l?.daily_interest_percent, l?.mora_diaria_percent, l?.policies_snapshot?.dailyInterestPercent, l?.policiesSnapshot?.dailyInterestPercent, l?.dailyInterestPercent),

    policiesSnapshot: l?.policies_snapshot ?? l?.policiesSnapshot,

    startDate,
    createdAt: safeDateString(l?.created_at ?? l?.createdAt),
    updatedAt: safeDateString(l?.updated_at ?? l?.updatedAt),

    installments,

    totalToReceive: asNumber(l?.total_to_receive ?? l?.totalToReceive),

    ledger: asArray(l?.ledger),
    paymentSignals: asArray(l?.paymentSignals ?? l?.sinalizacoes_pagamento),
    portalFiles: asArray(l?.portalFiles ?? l?.portal_files),
    supportUnreadCount: Number(l?.supportUnreadCount ?? l?.support_unread_count ?? 0),

    notes: asString(l?.notes),
    capitalOnlyRecovery: typeof l?.capital_only_recovery === 'boolean' ? l.capital_only_recovery : undefined,
    interestFreeInstallment: l?.interest_free_installment === true || l?.policies_snapshot?.interestFreeInstallment === true,

    guaranteeDescription: asString(l?.guarantee_description ?? l?.guaranteeDescription),

    attachments: asArray(l?.attachments),
    documentPhotos: asArray(l?.documentPhotos),
    customDocuments: asArray(l?.customDocuments),

    isArchived: !!(l?.is_archived ?? l?.isArchived),
    archiveReason: l?.archive_reason ?? l?.archiveReason ?? null,
    archiveNote: l?.archive_note ?? l?.archiveNote ?? null,
    archivedAt: l?.archived_at ?? l?.archivedAt ?? null,
    skipWeekends: collectionDaysMode === 'SKIP_WEEKEND',
    collectionDaysMode,

    portalToken: asString(l?.portal_token ?? l?.portalToken),
    portalShortcode: asString(l?.portal_shortcode ?? l?.portalShortcode),

    contato_whatsapp: asString(l?.contato_whatsapp ?? l?.support_phone ?? l?.supportPhone),
    last_billed_at: safeDateString(l?.last_billed_at ?? l?.lastBilledAt),
    billing_count: Number(l?.billing_count ?? l?.billingCount ?? 0),

    // Prazo extra: ausente antes da migration (fallback seguro).
    prazoExtraAte: safeDateOnlyString(l?.prazo_extra_ate ?? l?.prazoExtraAte) || null,
    prazoExtraCongelar: !!(l?.prazo_extra_congelar ?? l?.prazoExtraCongelar),
    prazoExtraValorCongelado: (l?.prazo_extra_valor_congelado ?? l?.prazoExtraValorCongelado) == null
      ? null
      : asNumber(l?.prazo_extra_valor_congelado ?? l?.prazoExtraValorCongelado),
    prazoExtraNota: asString(l?.prazo_extra_nota ?? l?.prazoExtraNota) || null,
    prazoExtraCriadoEm: safeDateString(l?.prazo_extra_criado_em ?? l?.prazoExtraCriadoEm) || null,
    prazoExtraCriadoPor: asString(l?.prazo_extra_criado_por ?? l?.prazoExtraCriadoPor) || null,
    prazoExtraAtualizadoEm: safeDateString(l?.prazo_extra_atualizado_em ?? l?.prazoExtraAtualizadoEm) || null,

    status: normalizeLoanStatus(l?.status),

    activeAgreement,
  } as Loan;

  return loan;
}
