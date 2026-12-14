import { Installment, Loan, LoanStatus } from '../types';
import { loanEngine } from '../domain/loanEngine';
import { getDaysDiff } from './dateHelpers';
import { businessDateInManaus } from './businessDate';
import { ZERO_BALANCE_THRESHOLD, isInstallmentPaid } from '../domain/finance/calculations';
import { hasActiveExtraTerm } from '../domain/finance/extraTerm';

export type LoanVisualClassification =
  | 'EM_DIA'
  | 'ATRASADO'
  | 'CRITICO'
  | 'QUITADO'
  | 'RENEGOCIADO'
  | 'PRAZO_EXTRA'
  | 'ARQUIVADO'
  | 'IGNORAR';

const hasValidPaymentOffer = (installment: Installment | any) =>
  String(installment?.paymentOfferStatus || '').toUpperCase() === 'ACTIVE'
  && String(installment?.paymentOfferValidUntil || '').slice(0, 10) >= businessDateInManaus()
  && Number(installment?.paymentOfferAmount || 0) > ZERO_BALANCE_THRESHOLD;

export const hasActiveLoanAgreement = (loan: Loan): boolean =>
  !!loan.activeAgreement && ['ACTIVE', 'ATIVO'].includes(String(loan.activeAgreement.status).toUpperCase());

export const getLoanNextDueDate = (loan: Loan): string => {
  const hasActiveAgreement = hasActiveLoanAgreement(loan);
  const installments = (hasActiveAgreement && Array.isArray(loan.activeAgreement?.installments))
    ? loan.activeAgreement.installments
    : loan.installments;
    
  const nextInst = [...(installments || [])]
    .filter(i => !isInstallmentPaid(i, loan.status))
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())[0];
    
  return nextInst?.dueDate || '9999-12-31';
};

export const isLoanArchived = (loan: Partial<Loan> | null | undefined): boolean => {
  const status = String(loan?.status || '').toUpperCase().trim();
  return Boolean(loan?.isArchived) || status === LoanStatus.ARQUIVADO || status === 'ARCHIVED';
};

/**
 * Funcao unica para classificar contratos para fins de filtro visual.
 * Centraliza a regra de negocio do CapitalFlow.
 */
export const resolveLoanVisualClassification = (loan: Loan): LoanVisualClassification => {
  // Arquivamento explicito precisa ter classificacao propria para o filtro dedicado funcionar.
  if (isLoanArchived(loan)) {
    return 'ARQUIVADO';
  }

  // Renegociacao.
  const hasActiveAgreement = hasActiveLoanAgreement(loan);

  // Acordos ativos devem ser classificados pelo vencimento antes de RENEGOCIADO.

  // Verificacoes de quitacao.
  const hasPaidStatus = [LoanStatus.QUITADO, LoanStatus.PAGO, LoanStatus.PAID].includes(loan.status);
  const allInstallmentsPaid =
    !hasActiveAgreement
    && loan.installments.length > 0
    && loan.installments.every((i) => isInstallmentPaid(i, loan.status));
  const totalRemaining = loanEngine.computeRemainingBalance(loan).totalRemaining;
  const isZeroBalance = totalRemaining <= ZERO_BALANCE_THRESHOLD;
  const isAgreementFinalized =
    !!loan.activeAgreement && ['PAID', 'PAGO', 'FINALIZADO'].includes(loan.activeAgreement.status);

  if (hasPaidStatus || allInstallmentsPaid || isZeroBalance || isAgreementFinalized) {
    return 'QUITADO';
  }

  // Prazo extra vigente: situacao propria, antes de atrasado/critico e de
  // renegociado-atrasado. Sem congelar, nenhum calculo financeiro muda:
  // so a classificacao (e, por ela, alertas/cobranca) pausa ate a data.
  // Vencido o prazo, a derivacao por data devolve o contrato ao atraso
  // automaticamente, sem job.
  if (hasActiveExtraTerm(loan)) {
    return 'PRAZO_EXTRA';
  }

  // Atraso para acordos ativos
  if (hasActiveAgreement && Array.isArray(loan.activeAgreement?.installments)) {
    const pendingInsts = loan.activeAgreement.installments.filter(i => !isInstallmentPaid(i, loan.status));

    let maxDelay = 0;
    pendingInsts.forEach(i => {
      const delay = getDaysDiff(i.dueDate);
      if (delay > maxDelay) maxDelay = delay;
    });

    if (maxDelay > 0) {
      return maxDelay >= 30 ? 'CRITICO' : 'ATRASADO';
    }
    return 'RENEGOCIADO';
  }

  if (hasActiveAgreement) {
    return 'RENEGOCIADO';
  }

  // Atraso para contratos normais
  const engineStatus = loanEngine.computeLoanStatus(loan);
  if (engineStatus === 'OVERDUE') {
    const maxDelay = Math.max(
      0,
      ...loan.installments.map((i) => {
        if (isInstallmentPaid(i, loan.status) || i.status === LoanStatus.RENEGOCIADO || hasValidPaymentOffer(i)) return 0;
        return getDaysDiff(i.dueDate);
      })
    );
    if (maxDelay <= 0) return 'EM_DIA';
    return maxDelay >= 30 ? 'CRITICO' : 'ATRASADO';
  }

  return 'EM_DIA';
};
