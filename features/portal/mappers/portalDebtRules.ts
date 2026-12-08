import { Loan, Installment } from '../../../types';
import { calculateTotalDue, calculateAgreementInstallmentLateFee, isInstallmentPaid, getInstallmentDueLabel } from '../../../domain/finance/calculations';
import { normalizeLoanForCalc, normalizeInstallmentForCalc } from './portalAdapters';
import { getDaysDiff, parseDateOnlyUTC } from '../../../utils/dateHelpers';
import { businessDateInManaus } from '../../../utils/businessDate';
import { isDev } from '../../../utils/isDev';

export interface PortalDebtSummary {
    totalDue: number;
    nextDueDate: Date | null;
    pendingCount: number;
    hasLateInstallments: boolean;
    maxDaysLate: number;
}

export interface InstallmentDebtDetail {
    total: number;
    principal: number;
    interest: number;
    lateFee: number;
    isLate: boolean;
    daysLate: number;
    dueDateISO: string;
    statusLabel: string;
    statusColor: string;
    hasPaymentOffer?: boolean;
    originalTotal?: number;
    offerValidUntil?: string;
    discountApplied?: number;
    paymentOfferType?: 'SETTLEMENT' | 'INTEREST_RENEWAL';
}

export interface PaymentOptions {
    totalToPay: number;       // Quitação (Capital + Juros + Multa)
    renewToPay: number;       // Renovação (Juros + Multa)
    breakdown: {
        principal: number;
        interest: number;
        fine: number;
    };
    canRenew: boolean;
    // Novos campos para UI correta
    daysLate: number;
    dueDateISO: string;
    hasPaymentOffer?: boolean;
    originalTotal?: number;
    offerValidUntil?: string;
    discountApplied?: number;
    discountBreakdown?: {
        additional: number;
        fine: number;
        dailyInterest: number;
        total: number;
    };
    remainingCapital?: number;
    paymentOfferType?: 'SETTLEMENT' | 'INTEREST_RENEWAL';
}

const isActivePaymentOffer = (inst: any) => {
    const status = String(inst?.paymentOfferStatus ?? inst?.payment_offer_status ?? '').toUpperCase();
    const validUntil = String(inst?.paymentOfferValidUntil ?? inst?.payment_offer_valid_until ?? '').slice(0, 10);
    const amount = Number(inst?.paymentOfferAmount ?? inst?.payment_offer_amount ?? 0);
    return status === 'ACTIVE' && validUntil >= businessDateInManaus() && amount > 0.05;
};

const paymentOfferAmount = (inst: any) =>
    Number(inst?.paymentOfferAmount ?? inst?.payment_offer_amount ?? 0);

const paymentOfferDiscountBreakdown = (inst: any) => {
    const additional = Math.max(0, Number(inst?.paymentOfferDiscountApplied ?? inst?.payment_offer_discount_applied ?? 0));
    const fine = Math.max(0, Number(inst?.paymentOfferFineForgiven ?? inst?.payment_offer_fine_forgiven ?? 0));
    const dailyInterest = Math.max(0, Number(inst?.paymentOfferDailyInterestForgiven ?? inst?.payment_offer_daily_interest_forgiven ?? 0));
    const persistedLateCharges = Math.max(0, Number(inst?.paymentOfferLateFeeForgiven ?? inst?.payment_offer_late_fee_forgiven ?? 0));
    const total = additional + Math.max(persistedLateCharges, fine + dailyInterest);
    return { additional, fine, dailyInterest, total };
};

export const isPortalInstallmentPaid = (inst: any): boolean => {
    return isInstallmentPaid(inst);
};

/**
 * HELPER DE LABEL DE VENCIMENTO (Regra Centralizada)
 */
export const getPortalDueLabel = (daysLate: number, dueDateISO: string) => {
    return getInstallmentDueLabel(dueDateISO);
};

/**
 * 1. RESUMO GERAL DA DÍVIDA (Card Principal)
 */
export const resolveDebtSummary = (loan: Loan, installments: Installment[]): PortalDebtSummary => {
    if (!loan) return { totalDue: 0, nextDueDate: null, pendingCount: 0, hasLateInstallments: false, maxDaysLate: 0 };

    // Se houver acordo ativo, a dívida é baseada nos termos do acordo (Suporta ACTIVE e ATIVO)
    if (loan.activeAgreement && (loan.activeAgreement.status === 'ACTIVE' || loan.activeAgreement.status === 'ATIVO')) {
        const agreementInsts = loan.activeAgreement.installments || [];
        const pending = agreementInsts.filter(i => !isPortalInstallmentPaid(i));
        
        let totalDue = 0;
        let maxDaysLate = 0;
        pending.forEach(inst => {
            const remainingPrincipal = Math.max(0, Number(inst.amount) - Number(inst.paidAmount || 0));
            const lateFee = calculateAgreementInstallmentLateFee(inst);
            totalDue += remainingPrincipal + lateFee;
            const daysLate = getDaysDiff(inst.dueDate);
            if (daysLate > maxDaysLate) maxDaysLate = daysLate;
        });

        return {
            totalDue,
            nextDueDate: pending.length > 0 ? parseDateOnlyUTC(pending[0].dueDate) : null,
            pendingCount: pending.length,
            hasLateInstallments: maxDaysLate > 0,
            maxDaysLate
        };
    }

    if (!installments) return { totalDue: 0, nextDueDate: null, pendingCount: 0, hasLateInstallments: false, maxDaysLate: 0 };

    const pending = installments.filter(i => !isPortalInstallmentPaid(i));

    const loanCalc = normalizeLoanForCalc(loan);
    let maxDaysLate = 0;
    let totalDue = 0;
    pending.forEach(inst => {
        const instCalc = normalizeInstallmentForCalc(inst);
        const debt = calculateTotalDue(loanCalc, instCalc);
        totalDue += Number(debt.total || 0);
        if (debt.daysLate > maxDaysLate) maxDaysLate = debt.daysLate;
    });

    return {
        totalDue,
        nextDueDate: pending.length > 0 ? parseDateOnlyUTC(pending[0].dueDate) : null,
        pendingCount: pending.length,
        hasLateInstallments: maxDaysLate > 0,
        maxDaysLate
    };
};

/**
 * 2. DETALHE DA PARCELA (Lista e Badges)
 */
export const resolveInstallmentDebt = (loan: Loan, inst: any): InstallmentDebtDetail => {
    // Se for uma parcela de acordo (AgreementInstallment)
    if (inst.agreementId) {
        const amount = Number(inst.amount || 0);
        const paidAmount = Number(inst.paidAmount || 0);
        const remaining = amount - paidAmount;
        const isPaidOff = isPortalInstallmentPaid(inst);
        const daysLate = isPaidOff ? 0 : getDaysDiff(inst.dueDate);
        const isLate = !isPaidOff && daysLate > 0;
        const dueInfo = getPortalDueLabel(daysLate, inst.dueDate);

        let statusLabel = dueInfo.label;
        let statusColor = 'text-slate-500';

        if (isPaidOff) {
            statusLabel = 'Quitada';
            statusColor = 'text-emerald-500';
        } else if (dueInfo.variant === 'OVERDUE') {
            statusColor = 'text-rose-500 font-bold';
        } else if (dueInfo.variant === 'DUE_TODAY') {
            statusColor = 'text-amber-500 font-bold animate-pulse';
        } else if (dueInfo.variant === 'DUE_SOON') {
            statusColor = 'text-amber-500';
        }

        const lateFee = isPaidOff ? 0 : calculateAgreementInstallmentLateFee(inst);

        return {
            total: isPaidOff ? 0 : remaining + lateFee,
            principal: isPaidOff ? 0 : remaining,
            interest: 0,
            lateFee: lateFee,
            isLate,
            daysLate,
            dueDateISO: inst.dueDate,
            statusLabel,
            statusColor
        };
    }

    // Lógica original para parcelas normais
    const loanCalc = normalizeLoanForCalc(loan);
    const instCalc = normalizeInstallmentForCalc(inst);
    const debt = calculateTotalDue(loanCalc, instCalc);

    // CORREÇÃO: Verificar se parcela está realmente quitada (status OU saldo zerado)
    const isPaidOff = isPortalInstallmentPaid(inst);

    const daysLate = isPaidOff ? 0 : debt.daysLate;
    const isLate = !isPaidOff && daysLate > 0;
    const dueInfo = getPortalDueLabel(daysLate, inst.dueDate);
    const hasPaymentOffer = !isPaidOff && isActivePaymentOffer(inst);

    let statusLabel = dueInfo.label;
    let statusColor = 'text-slate-500';

    if (isPaidOff) {
        statusLabel = 'Quitada';
        statusColor = 'text-emerald-500';
    } else if (hasPaymentOffer) {
        statusLabel = `Condição até ${parseDateOnlyUTC(inst.paymentOfferValidUntil).toLocaleDateString('pt-BR')}`;
        statusColor = 'text-amber-400 font-bold';
    } else if (dueInfo.variant === 'OVERDUE') {
        statusColor = 'text-rose-500 font-bold';
    } else if (dueInfo.variant === 'DUE_TODAY') {
        statusColor = 'text-amber-500 font-bold animate-pulse';
    } else if (dueInfo.variant === 'DUE_SOON') {
        statusColor = 'text-amber-500';
    }

    return {
        total: isPaidOff ? 0 : debt.total,
        principal: isPaidOff ? 0 : debt.principal,
        interest: isPaidOff ? 0 : debt.interest,
        lateFee: isPaidOff ? 0 : debt.lateFee,
        isLate,
        daysLate,
        dueDateISO: inst.dueDate,
        statusLabel,
        statusColor,
        hasPaymentOffer,
        originalTotal: Number(inst.paymentOfferOriginalAmount || 0) || debt.total,
        offerValidUntil: inst.paymentOfferValidUntil,
        discountApplied: paymentOfferDiscountBreakdown(inst).total,
        paymentOfferType: String(inst.paymentOfferType ?? inst.payment_offer_type ?? 'SETTLEMENT').toUpperCase() === 'INTEREST_RENEWAL' ? 'INTEREST_RENEWAL' : 'SETTLEMENT'
    };
};

/**
 * 3. OPÇÕES DE PAGAMENTO (Modal)
 * Define exatamente quanto cobrar em cada cenário.
 */
export const resolvePaymentOptions = (loan: Loan, inst: any): PaymentOptions => {
    // Se for uma parcela de acordo
    if (inst.agreementId) {
        const amount = Number(inst.amount || 0);
        const paidAmount = Number(inst.paidAmount || 0);
        const remaining = amount - paidAmount;
        const daysLate = getDaysDiff(inst.dueDate);
        const lateFee = calculateAgreementInstallmentLateFee(inst);

        return {
            totalToPay: remaining + lateFee,
            renewToPay: 0, // Acordos geralmente não permitem renovação da parcela individual
            breakdown: {
                principal: remaining,
                interest: 0,
                fine: lateFee
            },
            canRenew: false,
            daysLate,
            dueDateISO: inst.dueDate
        };
    }

    const loanCalc = normalizeLoanForCalc(loan);
    const instCalc = normalizeInstallmentForCalc(inst);
    const debt = calculateTotalDue(loanCalc, instCalc);
    const hasPaymentOffer = isActivePaymentOffer(inst);

    // Total a Pagar = Tudo
    const totalToPay = hasPaymentOffer ? paymentOfferAmount(inst) : debt.total;

    // Renovação = Juros + Multa/Mora (Capital fica para depois)
    const renewToPay = debt.interest + debt.lateFee;

    return {
        totalToPay,
        renewToPay,
        breakdown: {
            principal: debt.principal,
            interest: debt.interest,
            fine: debt.lateFee
        },
        // Só permite renovar se houver juros ou multa a pagar. Se for só principal, é quitação.
        canRenew: (debt.interest + debt.lateFee) > 0,
        daysLate: debt.daysLate,
        dueDateISO: inst.dueDate,
        hasPaymentOffer,
        originalTotal: Number(inst.paymentOfferOriginalAmount ?? inst.payment_offer_original_amount ?? 0) || debt.total,
        offerValidUntil: inst.paymentOfferValidUntil,
        discountApplied: paymentOfferDiscountBreakdown(inst).total,
        discountBreakdown: paymentOfferDiscountBreakdown(inst),
        remainingCapital: debt.principal,
        paymentOfferType: String(inst.paymentOfferType ?? inst.payment_offer_type ?? 'SETTLEMENT').toUpperCase() === 'INTEREST_RENEWAL' ? 'INTEREST_RENEWAL' : 'SETTLEMENT'
    };
};

// DEV ONLY
export const debugDebtCheck = (loan: Loan, inst: Installment) => {
    if (isDev) {
        const res = resolvePaymentOptions(loan, inst);
        console.group('💰 Debt Check');
        console.log('Loan:', loan.debtorName);
        console.log('Inst:', inst.number);
        console.log('Total (Principal+Interest+Fine):', res.totalToPay);
        console.log('Renew (Interest+Fine):', res.renewToPay);
        console.log('Breakdown:', res.breakdown);
        console.groupEnd();
    }
};
