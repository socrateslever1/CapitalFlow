import type { AgreementReceiptDestination } from '../features/agreements/components/AgreementReceiptDestinationDialog';
import { confirmAgreementReceipt } from '../features/agreements/services/agreementReceiptFlow';

import React from 'react';
import { LegalPage } from '../pages/LegalPage';
import { Loan, CapitalSource, UserProfile, Agreement, AgreementInstallment } from '../types';
import { agreementService } from '../features/agreements/services/agreementService';
import { serverErrorMessage } from '../i18n';

interface LegalContainerProps {
  loans: Loan[];
  sources: CapitalSource[];
  activeUser: UserProfile | null;
  ui: any;
  loanCtrl: any;
  fileCtrl: any;
  showToast: any;
  onRefresh: () => void;
  goBack?: () => void;
  onNavigate?: (id: string) => void;
}

export const LegalContainer: React.FC<LegalContainerProps> = ({
  loans, sources, activeUser, ui, loanCtrl, fileCtrl, showToast, onRefresh, goBack, onNavigate
}) => {

  const handleAgreementPayment = async (loan: Loan, agreement: Agreement, inst: AgreementInstallment, amount?: number, forgiveLateFee?: boolean, destination?: AgreementReceiptDestination) => {
      if (!activeUser) return false;
      const paidAmount = Number(amount ?? inst.amount) || 0;
      try {
          if (!await confirmAgreementReceipt(agreement, inst, paidAmount, forgiveLateFee, destination)) return false;
          showToast("Parcela do acordo recebida!", "success");
          ui.setShowReceipt({ loan, inst: { ...inst, agreementId: agreement.id }, amountPaid: paidAmount, type: 'AGREEMENT_PAYMENT' });
          ui.openModal('RECEIPT');
          onRefresh();
      return true;
                      } catch (e: any) {
          showToast(serverErrorMessage(e), "error");
                      return false;
      }
  };

  return (
    <LegalPage
        loans={loans}
        sources={sources}
        activeUser={activeUser}
        ui={ui}
        loanCtrl={loanCtrl}
        fileCtrl={fileCtrl}
        onRefresh={onRefresh}
        onAgreementPayment={handleAgreementPayment}
        onReviewSignal={loanCtrl.handleReviewSignal}
        onReverseTransaction={loanCtrl.openReverseTransaction}
        isStealthMode={ui.isStealthMode}
        showToast={showToast}
        goBack={goBack}
        onNavigate={onNavigate}
    />
  );
};
