import type { LoanBillingModality, CollectionDaysMode, Loan } from '../../types';
import type { FundingCalculationMode } from '../../domain/finance/installmentFunding';
import { modalityRegistry } from '../../domain/finance/modalities/registry';
import { quoteFixedInstallmentTerms } from '../../domain/finance/modalities/installmentFixed';
import { toISODateOnlyUTC, addDaysUTC } from '../../utils/dateHelpers';
import { civilDaysBetween, resolveMonthlyNegotiatedTerm } from './dateProjection';
import { inspectSimulatorSchedule, resolveReversePrincipal, toCents } from './simulatorIntegrity';

export interface SimulatorQuoteInput {
  selectedModality: LoanBillingModality;
  principal: number;
  interestRate: number;
  startDateStr: string;
  fixedDuration: string;
  fundingTotalPayable: number;
  fundingTotalPayableDraft: string;
  fundingInstallmentsCount: number;
  fundingMonthlyRate: number;
  fundingCalculationMode: FundingCalculationMode;
  customerMarginPercent: number;
  calculationMode: 'NORMAL' | 'REVERSE';
  targetInstallment: number;
  collectionDaysMode: CollectionDaysMode;
  manualDueDate: string;
  supportsManualDate: boolean;
  dailyReference: string;
  finePercent: number;
  dailyInterestPercent: number;
  fundingInstallmentValue: number;
  operatorAbsorbsInterest: boolean;
  interestFreeInstallment: boolean;
  cashOrigin: boolean;
  cardOrigin: boolean;
}

/** Calculate the same quote consumed by the panel, without React or persistence. */
export function calculateSimulatorQuote(input: SimulatorQuoteInput) {
  const { selectedModality, principal, interestRate, startDateStr, fixedDuration, fundingTotalPayable, fundingTotalPayableDraft, fundingInstallmentsCount, fundingMonthlyRate, fundingCalculationMode, customerMarginPercent, calculationMode, targetInstallment, collectionDaysMode, manualDueDate, supportsManualDate, dailyReference, finePercent, dailyInterestPercent, fundingInstallmentValue, operatorAbsorbsInterest, interestFreeInstallment, cashOrigin, cardOrigin } = input;
    let effectivePrincipal = principal;
    try {
      const term = selectedModality === 'MONTHLY'
        ? resolveMonthlyNegotiatedTerm(startDateStr, manualDueDate, interestRate)
        : null;
      const extended = term?.extended === true;
      const contractModality: LoanBillingModality = extended ? 'DAILY_FIXED_TERM' : selectedModality;
      const contractRate = extended ? term.totalRate : interestRate;
      const contractDuration = extended ? String(term.days) : selectedModality === 'DAILY_FIXED_TERM' && manualDueDate ? String(civilDaysBetween(startDateStr,manualDueDate)) : fixedDuration;
      const contractCollectionDaysMode: CollectionDaysMode = extended || (selectedModality === 'DAILY_FIXED_TERM' && manualDueDate) ? 'ALL_DAYS' : collectionDaysMode;
      if (selectedModality==='INSTALLMENT_FIXED' && (!Number.isSafeInteger(fundingInstallmentsCount) || fundingInstallmentsCount<1 || fundingInstallmentsCount>(cardOrigin?120:1200))) throw new Error('Quantidade de parcelas inválida.');
      if (calculationMode === 'REVERSE') {
        if (selectedModality === 'INSTALLMENT_FIXED') {
          const max = !cashOrigin && fundingCalculationMode==='TOTAL' && fundingTotalPayableDraft!=='' ? fundingTotalPayable
            : !cashOrigin && fundingCalculationMode==='INSTALLMENT' ? fundingInstallmentValue*fundingInstallmentsCount : undefined;
          const quote=(capital:number)=>quoteFixedInstallmentTerms({
            principal:capital,rate:interestRate,startDate:startDateStr,fundingInstallmentsCount,
            fundingTotalPayable:cashOrigin || fundingTotalPayableDraft==='' ? capital : fundingTotalPayable,
            fundingCalculationMode:cashOrigin?'TOTAL':fundingCalculationMode,
            fundingMonthlyRate:cashOrigin?0:fundingMonthlyRate,
            fundingInstallmentValue:cashOrigin?0:fundingInstallmentValue,
            customerMarginPercent,operatorAbsorbsInterest:cashOrigin||operatorAbsorbsInterest||interestFreeInstallment,interestFreeInstallment,
          }).totalToReceive;
          effectivePrincipal=resolveReversePrincipal(targetInstallment,quote,{min:fundingInstallmentsCount/100,max});
        } else if (selectedModality === 'DAILY_FREE') {
          if (civilDaysBetween(startDateStr,dailyReference)<1) throw new Error('Data de projeção inválida');
          const daily = modalityRegistry.get('DAILY_FREE');
          const first = daily.generateInstallments({principal:1,rate:interestRate,startDate:startDateStr,initialData:{collectionDaysMode}}).installments[0];
          if (!first) throw new Error('Cronograma diário indisponível');
          effectivePrincipal = resolveReversePrincipal(targetInstallment, capital =>
            daily.calculate({principal:capital,interestRate} as Loan,
              {...first,principalRemaining:capital,scheduledPrincipal:capital,amount:capital},
              {interestRate,finePercent,dailyInterestPercent},dailyReference).total);
        } else {
          const engine = modalityRegistry.get(contractModality);
          effectivePrincipal = resolveReversePrincipal(targetInstallment, capital =>
            engine.generateInstallments({principal:capital,rate:contractRate,startDate:startDateStr,fixedDuration:contractDuration,initialData:{collectionDaysMode:contractCollectionDaysMode}}).installments.reduce((sum,row)=>sum+toCents(row.amount),0)/100);
        }
      }

      if (!Number.isFinite(contractRate) || contractRate > 1000) throw new Error('Taxa total fora do limite da simulação');
      if (!Number.isFinite(effectivePrincipal) || effectivePrincipal <= 0 || !Number.isFinite(interestRate) || interestRate < 0 || interestRate > 1000 || effectivePrincipal > 1e9 || !startDateStr || (selectedModality === 'DAILY_FIXED_TERM' && (!Number.isSafeInteger(Number(contractDuration)) || Number(contractDuration) < 1 || Number(contractDuration) > 36500)) || (selectedModality === 'INSTALLMENT_FIXED' && (!Number.isSafeInteger(fundingInstallmentsCount) || fundingInstallmentsCount < 1 || fundingInstallmentsCount > (cardOrigin ? 120 : 1200)))) throw new Error('Parâmetros inválidos');
      if (civilDaysBetween(startDateStr,startDateStr) !== 0 || [finePercent,dailyInterestPercent].some(n=>!Number.isFinite(n)||n<0||n>1000)) throw new Error('Data ou encargos inválidos');
      if (supportsManualDate && manualDueDate && civilDaysBetween(startDateStr,manualDueDate) <= 0) throw new Error('Vencimento inválido');
      effectivePrincipal = Math.round(effectivePrincipal*100)/100;
      if (effectivePrincipal<=0) throw new Error('Capital inválido');
      const effectiveFundingTotal = fundingTotalPayableDraft === '' ? effectivePrincipal : fundingTotalPayable;
      if (selectedModality === 'INSTALLMENT_FIXED' && !cashOrigin) {
        const selectedCost = fundingCalculationMode==='TOTAL' ? effectiveFundingTotal : fundingCalculationMode==='INSTALLMENT' ? fundingInstallmentValue : fundingMonthlyRate;
        if (!Number.isFinite(selectedCost) || selectedCost < 0 || (fundingCalculationMode==='TOTAL' && effectiveFundingTotal<effectivePrincipal) || (fundingCalculationMode==='INSTALLMENT' && toCents(fundingInstallmentValue*fundingInstallmentsCount)<toCents(effectivePrincipal)) || (fundingCalculationMode==='RATE' && selectedCost>1000)) throw new Error('Revise o custo da captação');
      }
      if (selectedModality==='INSTALLMENT_FIXED' && toCents(effectivePrincipal)<fundingInstallmentsCount) throw new Error('O capital é insuficiente para a quantidade de parcelas.');
      if (selectedModality === 'INSTALLMENT_FIXED' && (!Number.isFinite(customerMarginPercent) || customerMarginPercent < 0 || customerMarginPercent > 1000)) throw new Error('Margem inválida');
      const strategy = modalityRegistry.get(contractModality);
      const { installments: generated } = strategy.generateInstallments({
        principal: effectivePrincipal,
        rate: contractRate,
        startDate: startDateStr,
        fixedDuration: contractDuration,
        fundingTotalPayable: cashOrigin ? effectivePrincipal : effectiveFundingTotal,
        fundingInstallmentsCount,
        fundingMonthlyRate: cashOrigin ? 0 : fundingMonthlyRate,
        fundingCalculationMode: cashOrigin ? 'TOTAL' : fundingCalculationMode,
        customerMarginPercent,
        fundingInstallmentValue: cashOrigin ? 0 : fundingInstallmentValue,
        operatorAbsorbsInterest: cashOrigin || operatorAbsorbsInterest || interestFreeInstallment,
        interestFreeInstallment,
        initialData: { skipWeekends: contractCollectionDaysMode === 'SKIP_WEEKEND', collectionDaysMode: contractCollectionDaysMode },
      });

      const installmentList = supportsManualDate && manualDueDate ? generated.map((item,index)=>({...item,dueDate:index===0?manualDueDate:toISODateOnlyUTC(addDaysUTC(item.dueDate,civilDaysBetween(toISODateOnlyUTC(generated[0].dueDate),manualDueDate)))})) : generated;
      const schedule = inspectSimulatorSchedule(installmentList,effectivePrincipal,startDateStr);
      const projected = selectedModality==='DAILY_FREE' && installmentList[0] ? strategy.calculate({principal:effectivePrincipal,interestRate} as Loan,installmentList[0],{interestRate,finePercent,dailyInterestPercent},dailyReference) : null;
      if (projected && (civilDaysBetween(startDateStr,dailyReference)<1 || civilDaysBetween(startDateStr,dailyReference)>36500)) throw new Error('Data de projeção inválida');
      const actualTotal = projected?.total ?? schedule.total;
      if (!Number.isSafeInteger(toCents(actualTotal)) || actualTotal < effectivePrincipal) throw new Error('Total projetado fora do limite.');
      if (calculationMode==='REVERSE' && toCents(actualTotal)>toCents(targetInstallment)) throw new Error('O pagamento calculado ultrapassa o valor desejado.');
      const totalInterest = (toCents(actualTotal)-toCents(effectivePrincipal))/100;
      const dueDateStr = installmentList[installmentList.length - 1]?.dueDate || startDateStr;
      const dueDate = new Date(/^\d{4}-\d{2}-\d{2}$/.test(dueDateStr) ? `${dueDateStr}T12:00:00` : dueDateStr);
      if (!Number.isFinite(dueDate.getTime()) || !Number.isFinite(actualTotal) || !Number.isFinite(effectivePrincipal) || effectivePrincipal <= 0 || !installmentList.length || installmentList.some(item => !Number.isFinite(item.amount) || item.amount < 0)) throw new Error('Simulação inválida');

      return {
        installmentList,
        scheduledTotal: schedule.total,
        effectiveFundingTotal,
        error: '',
        total: actualTotal,
        principal: effectivePrincipal,
        interest: totalInterest,
        cet: effectivePrincipal > 0 ? (totalInterest / effectivePrincipal) * 100 : 0,
        monthlyRate: interestRate,
        contractModality, contractRate, contractDuration, contractCollectionDaysMode,
        extensionDays: extended ? term.days - 30 : 0,
        baseInterest: extended ? Math.round(effectivePrincipal * interestRate) / 100 : totalInterest,
        dueDate,
        valid: true,
        installmentValue: installmentList[0]?.amount || 0,
      };
    } catch (error) {
      return {
        installmentList: [],
        scheduledTotal: 0,
        effectiveFundingTotal: 0,
        error: error instanceof Error ? error.message : 'Simulação inválida.',
        total: 0,
        principal: effectivePrincipal,
        interest: 0,
        cet: 0,
        monthlyRate: 0,
        contractModality: selectedModality, contractRate: 0, contractDuration: fixedDuration, contractCollectionDaysMode: collectionDaysMode,
        extensionDays: 0, baseInterest: 0,
        dueDate: new Date(),
        valid: false,
        installmentValue: 0,
      };
    }
}
