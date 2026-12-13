import type { Client, CapitalSource, LoanBillingModality } from '../../types';
import type { CapitalAdvanceOrigin } from '../../domain/finance/capitalAdvanceOrigins';
import type { ContractFundingOrigin } from '../../domain/finance/contractFundingOrigin';
import type { FundingCalculationMode } from '../../domain/finance/installmentFunding';
import { mapFormToLoan, type LoanFormState } from '../loans/domain/loanForm.mapper';
import { toISODateOnlyUTC } from '../../utils/dateHelpers';
import { toCents } from './simulatorIntegrity';
import { formatSimulatorPercent } from './dateProjection';
import type { calculateSimulatorQuote } from './calculateSimulatorQuote';

export interface SimulatorContractInput {
  calculation: ReturnType<typeof calculateSimulatorQuote>;
  selectedClientId: string;
  client: Pick<Client, 'name' | 'phone' | 'document' | 'address'> | undefined;
  pixKey: string | undefined;
  selectedSourceId: string;
  selectedWallet: Pick<CapitalAdvanceOrigin, 'kind' | 'origin_id' | 'label'> | undefined;
  selectedSource: Pick<CapitalSource, 'name'> | undefined;
  originChoice: string;
  profileId: string | null;
  selectedModality: LoanBillingModality;
  interestFreeInstallment: boolean;
  customerMarginPercent: number;
  finePercent: number;
  dailyInterestPercent: number;
  interestRate: number;
  startDateStr: string;
  cardOrigin: boolean;
  cashOrigin: boolean;
  actualCardCount: number;
  fundingInstallmentValue: number;
  operatorAbsorbsInterest: boolean;
  fundingCalculationMode: FundingCalculationMode;
  actualFundingTotal: number;
  fundingInstallmentsCount: number;
  fundingMonthlyRate: number;
  supportsManualDate: boolean;
  manualDueDate: string;
}

/** Prepare and verify the canonical payload without writing financial records. */
export function prepareSimulatorContract(input: SimulatorContractInput) {
  const { calculation, selectedClientId, client, pixKey, selectedSourceId, selectedWallet, selectedSource, originChoice, profileId, selectedModality, interestFreeInstallment, customerMarginPercent, finePercent, dailyInterestPercent, interestRate, startDateStr, cardOrigin, cashOrigin, actualCardCount, fundingInstallmentValue, operatorAbsorbsInterest, fundingCalculationMode, actualFundingTotal, fundingInstallmentsCount, fundingMonthlyRate, supportsManualDate, manualDueDate } = input;
      const fundingOrigin: ContractFundingOrigin | undefined = selectedWallet
        ? {kind:selectedWallet.kind as 'ACCOUNT'|'CARD',id:selectedWallet.origin_id}
        : originChoice==='DEFAULT' ? {kind:'DEFAULT'} : undefined;
      const formState: LoanFormState = {
        clientId: selectedClientId,
        debtorName: client?.name || '',
        debtorPhone: client?.phone || '',
        debtorDocument: client?.document || '',
        debtorAddress: client?.address || '',
        sourceId: selectedSourceId,
        fundingOrigin,
        preferredPaymentMethod: 'PIX',
        pixKey: pixKey || '',
        principal: String(calculation.principal),
        interestRate: String(selectedModality === 'INSTALLMENT_FIXED' ? (interestFreeInstallment ? 0 : customerMarginPercent) : calculation.contractRate),
        finePercent: String(finePercent),
        dailyInterestPercent: String(dailyInterestPercent),
        billingCycle: calculation.contractModality,
        notes: calculation.extensionDays > 0 ? `Gerado via Simulador Financeiro. Prazo negociado: 30 dias + ${calculation.extensionDays} dias; taxa-base de ${formatSimulatorPercent(interestRate)} por 30 dias; juros simples proporcionais.` : 'Gerado via Simulador Financeiro',
        guaranteeDescription: '',
        startDate: startDateStr,
        skipWeekends: calculation.contractCollectionDaysMode === 'SKIP_WEEKEND',
        collectionDaysMode: calculation.contractCollectionDaysMode,
        fundingPaymentMethod: cardOrigin ? 'CREDIT_CARD' : 'BANK_ACCOUNT_DEBIT',
        cardOriginInstallmentMode: cardOrigin && actualCardCount > 1 ? 'INSTALLMENTS' : 'SINGLE',
        cardPurchaseInstallmentsCount: String(actualCardCount),
        fundingInstallmentValue: String(cashOrigin ? 0 : fundingInstallmentValue),
        fundingOperatorAbsorbsInterest: cashOrigin || operatorAbsorbsInterest,
        interestFreeInstallment: selectedModality === 'INSTALLMENT_FIXED' && interestFreeInstallment,
        fundingTotalPayable:
          selectedModality === 'INSTALLMENT_FIXED' ? (cashOrigin ? String(calculation.principal) : fundingCalculationMode === 'TOTAL' ? String(calculation.effectiveFundingTotal) : undefined) : cardOrigin ? String(actualFundingTotal) : undefined,
        fundingProvider: selectedWallet?.label || selectedSource?.name || undefined,
        fundingCalculationMode:
          selectedModality === 'INSTALLMENT_FIXED' ? (cashOrigin ? 'TOTAL' : fundingCalculationMode) : undefined,
        fundingInstallmentsCount:
          selectedModality === 'INSTALLMENT_FIXED' ? String(fundingInstallmentsCount) : undefined,
        fundingMonthlyRate:
          selectedModality === 'INSTALLMENT_FIXED' ? String(cashOrigin ? 0 : fundingMonthlyRate) : undefined,
        customerMarginPercent:
          selectedModality === 'INSTALLMENT_FIXED' ? String(customerMarginPercent) : undefined,
      };

      const candidate = mapFormToLoan(
        formState,
        calculation.contractDuration,
        null,
        [],
        [],
        [],
        profileId || '',
        supportsManualDate ? manualDueDate || undefined : undefined,
      );

      const cents = toCents;
      const scheduleMatches = cents(candidate.totalToReceive) === cents(calculation.scheduledTotal) && candidate.installments.length === calculation.installmentList.length &&
        candidate.installments.every((row,index)=>{
          const expected = calculation.installmentList[index];
          return toISODateOnlyUTC(row.dueDate) === toISODateOnlyUTC(expected.dueDate) &&
            cents(row.amount) === cents(expected.amount) &&
            cents(Number(row.scheduledPrincipal)) === cents(Number(expected.scheduledPrincipal)) &&
            cents(Number(row.scheduledInterest)) === cents(Number(expected.scheduledInterest));
        });
      if (!scheduleMatches) throw new Error('O cronograma do contrato difere da simulação.');
      if (cardOrigin && cents(candidate.fundingTotalPayable ?? 0) !== cents(actualFundingTotal)) throw new Error('O custo da origem difere da simulação.');
      const fingerprint = JSON.stringify([profileId,formState,calculation.contractDuration,calculation.installmentList.map(row=>[row.dueDate,row.amount,row.scheduledPrincipal,row.scheduledInterest])]);
  return { candidate, fingerprint };
}
