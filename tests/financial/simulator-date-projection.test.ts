import assert from 'node:assert/strict';
import test from 'node:test';
import { comparePaymentDates, civilDaysBetween } from '../../features/simulator/dateProjection';
import { modalityRegistry } from '../../domain/finance/modalities/registry';
import type { LoanBillingModality } from '../../types';

const input = { principal:1000, monthlyRate:30, startDate:'2026-12-12', paymentDate:'2027-01-20', finePercent:2, dailyInterestPercent:0.1, additionalDailyRate:1 };

test('39 dias: prazo negociado, proporcional, adicional e atraso permanecem distintos',()=>{
 const result=comparePaymentDates(input);
 assert.equal(result.days,39);
 assert.equal(result.dueDate,'2027-01-11');
 assert.equal(result.extraDays,9);
 assert.equal(result.fixed.total,1300);
 assert.equal(result.proportional.total,1390);
 assert.equal(result.agreed.total,1390);
 assert.equal(result.overdue.total,1337.7);
 assert.equal(result.overdue.finePart,26);
 assert.equal(result.overdue.moraPart,11.7);
});

test('vencimento original nao tem multa nem mora e data civil invalida e rejeitada',()=>{
 const result=comparePaymentDates({...input,paymentDate:'2027-01-11'});
 assert.equal(result.overdue.total,1300);
 assert.equal(result.overdue.finePart,0);
 assert.equal(result.overdue.moraPart,0);
 assert.throws(()=>comparePaymentDates({...input,paymentDate:'2027-02-30'}));
 assert.throws(()=>comparePaymentDates({...input,paymentDate:'2026-12-11'}));
 assert.throws(()=>comparePaymentDates({...input,additionalDailyRate:NaN}));
});

test('cada condicao negociada gera parcela unica com o mesmo valor e vencimento no motor financeiro',()=>{
 const projection=comparePaymentDates({...input,additionalDailyRate:0.6});
 const strategy=modalityRegistry.get('DAILY_FIXED_TERM');
 for(const scenario of [projection.fixed,projection.proportional,projection.agreed]){
   const result=strategy.generateInstallments({principal:projection.principal,rate:scenario.interest/projection.principal*100,startDate:input.startDate,fixedDuration:String(projection.days),initialData:{collectionDaysMode:'ALL_DAYS'}});
   assert.equal(result.installments.length,1);
   assert.equal(result.installments[0].amount,scenario.total);
   assert.equal(result.installments[0].dueDate.slice(0,10),input.paymentDate);
 }
});

test('o registro oficial oferece oito estrategias com cronograma valido',()=>{
 const keys:LoanBillingModality[]=['MONTHLY','WEEKLY','BIWEEKLY','INSTALLMENT_FIXED','DAILY_FREE','DAILY_FIXED_TERM','DAILY_30_INTEREST','DAILY_30_CAPITAL'];
 for(const key of keys){
   const strategy=modalityRegistry.get(key);
   assert.equal(strategy.key,key);
   const result=strategy.generateInstallments({principal:1000,rate:30,startDate:input.startDate,fixedDuration:'30',fundingTotalPayable:1200,fundingInstallmentsCount:10,fundingCalculationMode:'TOTAL',customerMarginPercent:30});
   assert.ok(result.installments.length>0);
   assert.ok(result.installments.every(i=>Number.isFinite(i.amount)&&i.amount>0&&civilDaysBetween(input.startDate,i.dueDate.slice(0,10))>0));
 }
});

test('campos do simulador preservam vazio, centavos e zero digitado, sem zeros prefixados', async () => {
 const {normalizeNumericDraft, numericDraftValue}=await import('../../features/simulator/numericDraft');
 assert.equal(normalizeNumericDraft('', '300'), '');
 assert.equal(normalizeNumericDraft('0300', '0'), '300');
 assert.equal(normalizeNumericDraft('000', '00'), '0');
 assert.equal(normalizeNumericDraft('0', ''), '0');
 assert.equal(normalizeNumericDraft('0,', '0'), '0,');
 assert.equal(normalizeNumericDraft('300,50', '300,5'), '300,50');
 assert.equal(normalizeNumericDraft('0.05', '0.0'), '0.05');
 assert.equal(normalizeNumericDraft(',5', ''), '0,5');
 assert.equal(normalizeNumericDraft('1e3', '1'), '1');
 assert.equal(normalizeNumericDraft('1.2.3', '1.2'), '1.2');
 assert.equal(normalizeNumericDraft('1,5','1',true),'1');
 assert.equal(numericDraftValue(''),0);
 assert.equal(numericDraftValue('300,50'),300.5);
 assert.equal(numericDraftValue('0,05'),0.05);
});
