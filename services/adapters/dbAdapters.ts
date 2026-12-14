// services/adapters/dbAdapters.ts
import { Loan, LoanStatus, Agreement, AgreementStatus, PaymentMethod, LoanBillingModality } from '../../types';
import { maskPhone } from '../../utils/formatters';
import { asArray, asNumber, asString, safeDateOnlyString, safeDateString } from '../../utils/safe';
import { normalizeCollectionDaysMode } from '../../utils/dateHelpers';

const firstPositiveNumber = (...values: any[]): number => {
  const numbers = values.map(value => asNumber(value)).filter(value => Number.isFinite(value));
  const positive = numbers.find(value => value > 0);
  return positive ?? numbers[0] ?? 0;
};

/* =====================================================
   ADAPTER JURÍDICO (BANCO -> FRONTEND)
===================================================== */
export const agreementAdapter = (raw: any): Agreement => {
  if (!raw) throw new Error('Dados do acordo inválidos');

  const dbStatus = asString(raw.status, '', 'status').trim().toUpperCase();

  let normalizedStatus: AgreementStatus = 'ACTIVE';
  if (['PAGO', 'PAID', 'QUITADO', 'QUITADA'].includes(dbStatus)) normalizedStatus = 'PAID';
  else if (['BROKEN', 'QUEBRADO', 'CANCELADO', 'INATIVO'].includes(dbStatus)) normalizedStatus = 'BROKEN';
  else if (['ATIVO', 'ACTIVE'].includes(dbStatus)) normalizedStatus = 'ACTIVE';

  const rawFrequency = asString(raw.periodicidade, 'MONTHLY').trim().toUpperCase();
  const normalizedFrequency =
    ['WEEKLY', 'SEMANAL'].includes(rawFrequency) ? 'WEEKLY' :
    ['BIWEEKLY', 'QUINZENAL'].includes(rawFrequency) ? 'BIWEEKLY' :
    'MONTHLY';

  const installments = asArray(raw.acordo_parcelas)
    .map((p: any) => {
      const rawInstStatus = asString(p.status, 'PENDING').trim().toUpperCase();

      const normalizedInstallmentStatus =
        ['PAGO', 'PAID', 'QUITADO', 'QUITADA'].includes(rawInstStatus) ? 'PAID' : rawInstStatus;

      return {
        id: asString(p.id, `tmp-${Math.random()}`),
        agreementId: asString(raw.id, '', 'agreement.id'),
        number: asNumber(p.numero),
        dueDate: safeDateOnlyString(p.data_vencimento ?? p.due_date, 'dueDate'),
        amount: asNumber(p.valor ?? p.amount),
        status: normalizedInstallmentStatus,
        paidAmount: asNumber(p.valor_pago ?? p.paid_amount),
        paidDate: safeDateOnlyString(p.data_pagamento ?? p.paid_at)
      };
    })
    .sort((a: any, b: any) => a.number - b.number);

  return {
    id: asString(raw.id, '', 'agreement.id'),
    loanId: asString(raw.loan_id, '', 'loanId'),
    type: (raw.tipo || 'PARCELADO_COM_JUROS') as any,
    totalDebtAtNegotiation: asNumber(raw.total_base),
    negotiatedTotal: asNumber(raw.total_negociado),
    interestRate: firstPositiveNumber(raw.interest_rate, raw.juros_mensal_percent, raw.juros_aplicado, raw.interestRate),
    installmentsCount: asNumber(raw.num_parcelas) || installments.length,
    frequency: normalizedFrequency,
    startDate: safeDateOnlyString(raw.created_at),
    firstDueDate: safeDateOnlyString(raw.first_due_date),
    status: normalizedStatus,
    createdAt: safeDateString(raw.created_at),
    installments,
    gracePeriod: asNumber(raw.grace_period),
    discount: asNumber(raw.discount),
    downPayment: asNumber(raw.down_payment),
    calculationMode: asString(raw.calculation_mode) as any,
    interestApplicationMode: asString(raw.interest_application_mode) as any,
    interestBaseMode: asString(raw.interest_base_mode) as any,
    installmentValue: asNumber(raw.installment_value)
  } as Agreement;
};

/* =====================================================
   ADAPTER CONTRATO (BANCO -> FRONTEND)
   EXPORTA mapLoanFromDB (usado no app)
===================================================== */
export const mapLoanFromDB = (l: any, clientsData: any[] = []): Loan => {
  const rawParcelas = asArray(l.parcelas);
  const rawTransacoes = asArray(l.transacoes);
  const rawSinais = asArray(l.payment_intents);
  const rawPortalFiles = asArray(l.portal_files ?? l.portalFiles) as any[];

  /* =============================
     NORMALIZAÇÃO DEFINITIVA STATUS (PARCELAS)
  ============================== */
  const installments = rawParcelas.map((p: any) => {
    const rawStatus = asString(p.status, 'PENDING').trim().toUpperCase();

    let normalizedInstallmentStatus: LoanStatus;

    if (['PAGO', 'PAID', 'QUITADO', 'QUITADA'].includes(rawStatus)) {
      normalizedInstallmentStatus = LoanStatus.PAID;
    } else if (['PARCIAL', 'PARTIAL'].includes(rawStatus)) {
      normalizedInstallmentStatus = LoanStatus.PARTIAL;
    } else if (['PENDENTE', 'PENDING', 'OPEN', 'ABERTA'].includes(rawStatus)) {
      normalizedInstallmentStatus = LoanStatus.PENDING;
    } else if (rawStatus === 'LATE' || rawStatus === 'ATRASADO') {
      normalizedInstallmentStatus = LoanStatus.LATE;
    } else if (rawStatus === 'RENEGOCIADO') {
      normalizedInstallmentStatus = LoanStatus.RENEGOCIADO;
    } else {
      normalizedInstallmentStatus = LoanStatus.PENDING;
    }

    return {
      id: asString(p.id),
      number: asNumber(p.numero_parcela),
      dueDate: safeDateOnlyString(p.data_vencimento || p.due_date, 'dueDate'),
      amount: asNumber(p.valor_parcela || p.amount),
      scheduledPrincipal: asNumber(p.scheduled_principal),
      scheduledInterest: asNumber(p.scheduled_interest),
      principalRemaining: asNumber(p.principal_remaining),
      interestRemaining: asNumber(p.interest_remaining),
      lateFeeAccrued: asNumber(p.late_fee_accrued),
      avApplied: asNumber(p.av_applied),
      paidPrincipal: asNumber(p.paid_principal),
      paidInterest: asNumber(p.paid_interest),
      paidLateFee: asNumber(p.paid_late_fee),
      paidTotal: asNumber(p.paid_total),
      lastPaymentDate: safeDateOnlyString(p.last_payment_date) || null,
      status: normalizedInstallmentStatus,
      paidDate: safeDateOnlyString(p.paid_date),
      paymentOfferStatus: asString(p.payment_offer_status) as Loan['installments'][number]['paymentOfferStatus'],
      paymentOfferType: asString(p.payment_offer_type, 'SETTLEMENT') as Loan['installments'][number]['paymentOfferType'],
      paymentOfferAgreedDate: safeDateOnlyString(p.payment_offer_agreed_date),
      paymentOfferValidUntil: safeDateOnlyString(p.payment_offer_valid_until),
      paymentOfferDiscountPercent: asNumber(p.payment_offer_discount_percent),
      paymentOfferDiscountValue: asNumber(p.payment_offer_discount_value),
      paymentOfferDiscountApplied: asNumber(p.payment_offer_discount_applied),
      paymentOfferWaiveLateFee: Boolean(p.payment_offer_waive_late_fee),
      paymentOfferWaiveFine: Boolean(p.payment_offer_waive_fine),
      paymentOfferWaiveDailyInterest: Boolean(p.payment_offer_waive_daily_interest),
      paymentOfferFineAmount: asNumber(p.payment_offer_fine_amount),
      paymentOfferDailyInterestAmount: asNumber(p.payment_offer_daily_interest_amount),
      paymentOfferFineForgiven: asNumber(p.payment_offer_fine_forgiven),
      paymentOfferDailyInterestForgiven: asNumber(p.payment_offer_daily_interest_forgiven),
      paymentOfferOriginalAmount: asNumber(p.payment_offer_original_amount),
      paymentOfferLateFeeForgiven: asNumber(p.payment_offer_late_fee_forgiven),
      paymentOfferGrossAmount: asNumber(p.payment_offer_gross_amount),
      paymentOfferAmount: asNumber(p.payment_offer_amount),
      paymentOfferNote: asString(p.payment_offer_note),
      paymentOfferCreatedAt: safeDateString(p.payment_offer_created_at),
      logs: []
    };
  });

  const ledger = rawTransacoes.map((t: any) => ({
    id: asString(t.id),
    date: safeDateString(t.date),
    type: asString(t.type, 'UNKNOWN') as any,
    amount: asNumber(t.amount),
    principalDelta: asNumber(t.principal_delta),
    interestDelta: asNumber(t.interest_delta),
    lateFeeDelta: asNumber(t.late_fee_delta),
    sourceId: t.source_id,
    installmentId: t.installment_id,
    agreementId: t.agreement_id,
    idempotencyKey: t.idempotency_key || null,
    reversedOfTransactionId: t.reversed_of_transaction_id || null,
    createdAt: t.created_at ? safeDateString(t.created_at) : undefined,
    operatorId: t.operator_id || null,
    notes: asString(t.notes),
    category: asString(t.category) as any,
    meta: t.meta || null
  }));

  const signals = rawSinais.map((s: any) => ({
    id: asString(s.id),
    date: safeDateString(s.created_at),
    type: asString(s.method || s.type || s.tipo_intencao),
    status: asString(s.status),
    comprovanteUrl: asString(s.comprovante_url || s.proof_url),
    clientViewedAt: safeDateString(s.client_viewed_at),
    reviewNote: asString(s.review_note)
  }));

  let activeAgreement: Agreement | undefined = undefined;
  let pastAgreements: Agreement[] = [];
  const agreementsArr = asArray(l.acordos_inadimplencia);

  if (agreementsArr.length > 0) {
    const mappedAgreements = agreementsArr
      .map(raw => {
        try {
          return agreementAdapter(raw);
        } catch (e) {
          console.warn('Falha ao mapear acordo', l.id, e);
          return null;
        }
      })
      .filter(Boolean) as Agreement[];

    // Ordena do mais recente para o mais antigo
    mappedAgreements.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    // Identifica o acordo ativo (se houver)
    const activeIndex = mappedAgreements.findIndex(a => a.status === 'ACTIVE' || a.status === 'ATIVO');

    if (activeIndex !== -1) {
      activeAgreement = mappedAgreements[activeIndex];
      pastAgreements = mappedAgreements.filter((_, idx) => idx !== activeIndex);
    } else {
      pastAgreements = mappedAgreements;
    }
  }

  let phone = l.debtor_phone || l.phone || l.telefone || l.celular;
  if ((!phone || String(phone).trim() === '') && l.client_id && asArray(clientsData).length > 0) {
    const linkedClient = clientsData.find((c: any) => c.id === l.client_id);
    if (linkedClient) {
      phone = linkedClient.phone || linkedClient.telefone || linkedClient.celular;
    }
  }

  const collectionDaysMode = normalizeCollectionDaysMode(
    l.policies_snapshot?.collectionDaysMode ?? l.policiesSnapshot?.collectionDaysMode,
    !!(l.skip_weekends ?? l.skipWeekends)
  );

  return {
    id: asString(l.id, '', 'id'),
    clientId: asString(l.client_id),
    profile_id: asString(l.profile_id),
    owner_id: asString(l.owner_id),
    operador_responsavel_id: asString(l.operador_responsavel_id),

    debtorName: asString(l.debtor_name, 'Cliente Desconhecido'),
    debtorPhone: maskPhone(asString(phone, '00000000000')),
    debtorDocument: l.debtor_document,
    debtorAddress: l.debtor_address,
    clientAvatarUrl: l.cliente_foto_url,

    sourceId: asString(l.source_id),
    preferredPaymentMethod: asString(l.preferred_payment_method, 'PIX') as PaymentMethod,
    pixKey: l.pix_key,

    principal: asNumber(l.principal),
    originalPrincipal: asNumber(l.original_principal ?? l.originalPrincipal) || undefined,
    interestRate: firstPositiveNumber(l.interest_rate, l.juros_mensal_percent, l.juros_aplicado, l.policies_snapshot?.interestRate, l.interestRate),
    finePercent: firstPositiveNumber(l.fine_percent, l.multa_percent, l.policies_snapshot?.finePercent, l.finePercent),
    dailyInterestPercent: firstPositiveNumber(l.daily_interest_percent, l.mora_diaria_percent, l.policies_snapshot?.dailyInterestPercent, l.dailyInterestPercent),

    fundingTotalPayable: asNumber(l.funding_total_payable),
    fundingCost: asNumber(l.funding_cost),
    fundingProvider: asString(l.funding_provider),
    fundingFeePercent: asNumber(l.funding_fee_percent),
    fundingCalculationMode: asString(l.funding_calculation_mode) as any,
    fundingInstallmentsCount: asNumber(l.funding_installments_count),
    fundingMonthlyRate: asNumber(l.funding_monthly_rate),
    fundingInstallmentValue: asNumber(l.funding_installment_value),
    customerMarginPercent: asNumber(l.customer_margin_percent),
    customerInstallmentValue: asNumber(l.customer_installment_value),
    customerTotalPayable: asNumber(l.customer_total_payable),
    fundingPaymentMethod: asString(l.funding_payment_method, 'CREDIT_CARD') as any,

    billingCycle: asString(l.billing_cycle, 'MONTHLY') as LoanBillingModality,
    amortizationType: asString(l.amortization_type, 'JUROS') as any,

    startDate: safeDateOnlyString(l.start_date),
    createdAt: safeDateString(l.created_at),
    updatedAt: safeDateString(l.updated_at),

    totalToReceive: asNumber(l.total_to_receive),
    notes: asString(l.notes),
    capitalOnlyRecovery: typeof l.capital_only_recovery === 'boolean' ? l.capital_only_recovery : undefined,
    interestFreeInstallment: l.interest_free_installment === true || l.policies_snapshot?.interestFreeInstallment === true,
    guaranteeDescription: asString(l.guarantee_description),
    policiesSnapshot: l.policies_snapshot || null,

    installments,
    ledger,
    paymentSignals: signals,
    portalFiles: rawPortalFiles,
    supportUnreadCount: asNumber(l.support_unread_count ?? l.supportUnreadCount),
    customDocuments: asArray(l.policies_snapshot?.customDocuments),
    isArchived: !!l.is_archived,
    archiveReason: l.archive_reason ?? null,
    archiveNote: l.archive_note ?? null,
    archivedAt: l.archived_at ?? null,
    skipWeekends: collectionDaysMode === 'SKIP_WEEKEND',
    collectionDaysMode,

    attachments: [],
    documentPhotos: [],

    activeAgreement,
    pastAgreements,

    portalToken: asString(l.portal_token),
    portalShortcode: asString(l.portal_shortcode),

    last_billed_at: safeDateString(l.last_billed_at),
    billing_count: asNumber(l.billing_count),

    // Prazo extra: ausente antes da migration (fallback seguro).
    prazoExtraAte: safeDateOnlyString(l.prazo_extra_ate ?? l.prazoExtraAte) || null,
    prazoExtraCongelar: !!(l.prazo_extra_congelar ?? l.prazoExtraCongelar),
    prazoExtraValorCongelado: (l.prazo_extra_valor_congelado ?? l.prazoExtraValorCongelado) == null
      ? null
      : asNumber(l.prazo_extra_valor_congelado ?? l.prazoExtraValorCongelado),
    prazoExtraNota: asString(l.prazo_extra_nota ?? l.prazoExtraNota) || null,
    prazoExtraCriadoEm: safeDateString(l.prazo_extra_criado_em ?? l.prazoExtraCriadoEm) || null,
    prazoExtraCriadoPor: asString(l.prazo_extra_criado_por ?? l.prazoExtraCriadoPor) || null,
    prazoExtraAtualizadoEm: safeDateString(l.prazo_extra_atualizado_em ?? l.prazoExtraAtualizadoEm) || null,

    status: asString(l.status) as LoanStatus,
  };
};
