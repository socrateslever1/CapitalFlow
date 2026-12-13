import { deriveFundingValues, type FundingCalculationMode } from '../../../domain/finance/installmentFunding';

export const parseFundingInput = (value: unknown) => parseFloat(String(value || '').replace(',', '.')) || 0;
export const formatMoneyInput = (value: number) => value.toFixed(2);
export const formatRateInput = (value: number) => value.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');

export const getFundingSourceValue = (data: Record<string, unknown>, mode: FundingCalculationMode) => {
  if (mode === 'RATE') return String(data.fundingMonthlyRate || '');
  if (mode === 'INSTALLMENT') return String(data.fundingInstallmentValue || '');
  return String(data.fundingTotalPayable || '');
};

export const synchronizeFundingValues = (
  current: Record<string, unknown>,
  mode: FundingCalculationMode,
  sourceValue: string,
  changes: Record<string, unknown> = {}
) => {
  const sourceField = mode === 'RATE'
    ? 'fundingMonthlyRate'
    : mode === 'INSTALLMENT'
      ? 'fundingInstallmentValue'
      : 'fundingTotalPayable';
  const next: Record<string, unknown> = { ...current, ...changes, fundingCalculationMode: mode, [sourceField]: sourceValue };
  if (sourceValue === '') return next;

  const values = deriveFundingValues(
    parseFundingInput(next.principal),
    parseFundingInput(next.fundingInstallmentsCount),
    mode,
    parseFundingInput(sourceValue)
  );

  return {
    ...next,
    fundingTotalPayable: mode === 'TOTAL' ? sourceValue : formatMoneyInput(values.total),
    fundingInstallmentValue: mode === 'INSTALLMENT' ? sourceValue : formatMoneyInput(values.installment),
    fundingMonthlyRate: mode === 'RATE' ? sourceValue : formatRateInput(values.monthlyRate),
  };
};

interface LoanFundingDisplayInput {
  principal: string;
  fundingInstallmentsCount?: string;
  fundingTotalPayable?: string;
  fundingMonthlyRate?: string;
  fundingInstallmentValue?: string;
  customerMarginPercent?: string;
  fundingCalculationMode?: FundingCalculationMode;
  fundingOperatorAbsorbsInterest?: boolean;
}

/** Existing form preview formula; canonical contract emission stays in mapFormToLoan. */
export function calculateLoanFundingDisplay(formData: LoanFundingDisplayInput, fundingPaymentMethod: 'CREDIT_CARD' | 'BANK_ACCOUNT_DEBIT', interestFreeInstallment: boolean) {
    const principal = parseFloat(formData.principal) || 0;
    const count = Math.max(1, parseInt(formData.fundingInstallmentsCount || '1', 10) || 1);
    const bankTotalInput = parseFloat(formData.fundingTotalPayable as string) || 0;
    const bankMonthlyRate = parseFloat(formData.fundingMonthlyRate as string) || 0;
    const bankInstallmentInput = parseFloat(formData.fundingInstallmentValue as string) || 0;
    const margin = parseFloat(formData.customerMarginPercent as string) || 0;
    const mode = formData.fundingCalculationMode || 'TOTAL';
    const monthlyRate = bankMonthlyRate / 100;
    const bankInstallment = fundingPaymentMethod === 'BANK_ACCOUNT_DEBIT'
      ? principal / count
      : mode === 'INSTALLMENT'
        ? bankInstallmentInput
        : mode === 'RATE'
          ? (monthlyRate > 0 ? principal * (monthlyRate / (1 - Math.pow(1 + monthlyRate, -count))) : principal / count)
          : (bankTotalInput > 0 ? bankTotalInput / count : principal / count);
    const bankTotal = bankInstallment * count;

    const absorbsInterest = formData.fundingOperatorAbsorbsInterest === true;
    const baseForClient = absorbsInterest ? (principal / count) : bankInstallment;

    const customerInstallment = interestFreeInstallment ? principal / count : baseForClient * (1 + margin / 100);
    const customerTotal = interestFreeInstallment ? principal : customerInstallment * count;
    return { count, baseForClient, bankInstallment, bankTotal, customerInstallment, customerTotal, profit: customerTotal - bankTotal };
}
