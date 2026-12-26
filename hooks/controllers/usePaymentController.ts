import React, { useRef } from 'react';
import { paymentsService } from '../../services/payments.service';
import { UserProfile, Loan, CapitalSource, UIController } from '../../types';
import type { FinancialOperationResult, FinancialOperationType, FinancialPaymentMethod } from '../../services/payments/paymentEngineV4';

const isUUID = (v: any) =>
  typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);

const safeUUID = (v: any) => (isUUID(v) ? v : null);

const parseMoney = (v: string) => {
  if (!v) return 0;
  const clean = String(v).replace(/[R$\s]/g, '');
  if (clean.includes('.') && clean.includes(',')) {
    return parseFloat(clean.replace(/\./g, '').replace(',', '.')) || 0;
  }
  if (clean.includes(',')) return parseFloat(clean.replace(',', '.')) || 0;
  return parseFloat(clean) || 0;
};

type InterestHandling = FinancialOperationType;

export const usePaymentController = (
  activeUser: UserProfile | null,
  ui: UIController,
  sources: CapitalSource[],
  loans: Loan[],
  setLoans: React.Dispatch<React.SetStateAction<Loan[]>>,
  setActiveUser: React.Dispatch<React.SetStateAction<UserProfile | null>>,
  fetchFullData: (id: string) => Promise<void>,
  showToast: (msg: string, type?: 'success' | 'error') => void
) => {
  const lockRef = useRef(false);
  void loans;
  void setLoans;
  void setActiveUser;

  const handlePayment = async (
    forgivenessMode?: 'NONE' | 'FINE_ONLY' | 'MORA_ONLY' | 'FINE_AND_MORA' | 'TOTAL_CHARGES' | 'CAPITAL_ONLY' | 'INTEREST_ONLY' | 'BOTH',
    manualDate?: Date | null,
    customAmount?: number,
    realDate?: Date | null,
    interestHandling?: InterestHandling,
    paymentTypeOverride?: string,
    avAmountOverride?: string,
    contextOverride?: { loan: Loan, inst: any, calculations: any },
    lateFeeForgiven?: number,
    paymentMethod?: FinancialPaymentMethod,
    expectedPreview?: FinancialOperationResult,
    receiptDestinationAccountId?: string | null,
    receiptDestinationSourceId?: string | null,
    description?: string
  ) => {
    const maybeContext = paymentTypeOverride as any;
    const inferredContext =
      maybeContext &&
      typeof maybeContext === 'object' &&
      maybeContext.loan &&
      maybeContext.inst
        ? maybeContext as { loan: Loan, inst: any, calculations: any }
        : null;
    const effectivePaymentType = inferredContext ? undefined : paymentTypeOverride;
    const context = contextOverride || inferredContext || ui.paymentModal;
    if (!activeUser || !context) return;

    if (lockRef.current) return;
    lockRef.current = true;
    ui.setIsProcessingPayment(true);

    try {
      const ownerId =
        safeUUID((context.loan as any).profile_id) ||
        safeUUID((context.loan as any).profileId) ||
        safeUUID(activeUser.supervisor_id) ||
        safeUUID(activeUser.id);
      if (!ownerId) {
        showToast('Perfil invalido.', 'error');
        return;
      }

      const instOpenTotal =
        Number(context.inst?.principalRemaining || 0) +
        Number(context.inst?.interestRemaining || 0) +
        Number(context.inst?.lateFeeAccrued || 0);

      if (context.inst?.status === 'PAID' && instOpenTotal <= 0.5) {
        showToast('Esta parcela ja foi quitada.', 'error');
        return;
      }

      const { amountToPay, paymentType } = await paymentsService.processPayment({
        loan: context.loan,
        inst: context.inst,
        calculations: context.calculations,
        amountPaid: customAmount || parseMoney(avAmountOverride || ui.avAmount),
        activeUser,
        sources,
        forgivenessMode,
        lateFeeForgiven,
        manualDate,
        realDate,
        capitalizeRemaining: interestHandling === 'CAPITALIZE',
        renewWithPending: interestHandling === 'RENEW_KEEP_PENDING',
        paymentType: effectivePaymentType,
        avAmount: avAmountOverride,
        partialAction: interestHandling,
        paymentMethod,
        expectedPreview,
        receiptDestinationAccountId,
        receiptDestinationSourceId,
        description,
      });

      showToast('Pagamento realizado com sucesso!', 'success');
      if (receiptDestinationAccountId || receiptDestinationSourceId) {
        window.dispatchEvent(new Event('capitalflow:wallet-updated'));
      }

      ui.closeModal();
      ui.setAvAmount('');
      ui.setShowReceipt({
        loan: context.loan,
        inst: context.inst,
        amountPaid: amountToPay,
        type: paymentType,
      });
      ui.openModal('RECEIPT');
      window.dispatchEvent(new CustomEvent('capitalflow:payment-recorded', {
        detail: { loanId: String(context.loan.id), installmentId: String(context.inst.id) },
      }));

      if (typeof navigator === 'undefined' || navigator.onLine) {
        void fetchFullData(ownerId).catch((syncError) => {
          console.warn('[Payment] Recebimento gravado, mas a atualizacao da tela falhou:', syncError);
        });
      }
    } catch (error: any) {
      console.error(error);
      showToast(error?.message || 'Erro ao processar pagamento.', 'error');
    } finally {
      ui.setIsProcessingPayment(false);
      lockRef.current = false;
    }
  };

  return { handlePayment };
};
