import { Loan } from '../../types';
import { resolveLoanVisualClassification } from '../../utils/loanFilterResolver';

export type LoanVisualClassification = ReturnType<typeof resolveLoanVisualClassification>;

export const isUnifiedChildLoan = (loan: Loan): boolean => {
  const notes = String(loan.notes || '');
  return (
    notes.includes('[UNIFICADO EM') ||
    notes.includes('[LEGADO_PARCELAMENTO:') ||
    notes.includes('[LEGADO_UNIFICACAO_NORMAL:') ||
    notes.includes('Contrato migrado para a unificação') ||
    notes.includes('Contrato unificado no parcelamento')
  );
};

export const isOverdueClassification = (classification: LoanVisualClassification): boolean =>
  classification === 'ATRASADO' || classification === 'CRITICO';

export const isOperationalLoan = (loan: Loan, testSourceIds: ReadonlySet<string> = new Set()): boolean =>
  !testSourceIds.has(String((loan as any).sourceId || (loan as any).source_id || ''))
  && !isUnifiedChildLoan(loan);

export const isOverdueLoan = (
  loan: Loan,
  testSourceIds: ReadonlySet<string> = new Set(),
  classification: LoanVisualClassification = resolveLoanVisualClassification(loan),
): boolean => isOperationalLoan(loan, testSourceIds) && isOverdueClassification(classification);
