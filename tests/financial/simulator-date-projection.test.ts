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

test('vencimento mensal negociado de 45 dias aplica 45% uma única vez e preserva a taxa mensal original', async () => {
 const {resolveMonthlyNegotiatedTerm,formatSimulatorPercent}=await import('../../features/simulator/dateProjection');
 const {mapFormToLoan}=await import('../../features/loans/domain/loanForm.mapper');
 const term=resolveMonthlyNegotiatedTerm('2026-12-12','2027-01-26',30);
 assert.deepEqual(term,{days:45,extended:true,totalRate:45});
 assert.equal(formatSimulatorPercent(30),'30%');
 assert.equal(formatSimulatorPercent(45),'45%');
 assert.equal(formatSimulatorPercent(0.1),'0,1%');
 assert.equal(formatSimulatorPercent(30.5),'30,5%');
 assert.equal(formatSimulatorPercent(30.25),'30,25%');
 assert.equal(formatSimulatorPercent(0),'0%');
 assert.deepEqual(resolveMonthlyNegotiatedTerm('2026-12-12','',30),{days:30,extended:false,totalRate:30});
 assert.deepEqual(resolveMonthlyNegotiatedTerm('2026-12-12','2027-01-11',30),{days:30,extended:false,totalRate:30});
 assert.throws(()=>resolveMonthlyNegotiatedTerm('2026-12-12','2026-12-11',30));
 assert.equal(435/(1+term.totalRate/100),300);
 const id='3f2b8a1e-5c4d-4e7a-9b6f-1a2b3c4d5e6f';
 const loan=mapFormToLoan({
  clientId:id, debtorName:'Fixture', debtorPhone:'', debtorDocument:'', debtorAddress:'', sourceId:'',
  preferredPaymentMethod:'PIX', pixKey:'', principal:'300', interestRate:String(term.totalRate), finePercent:'2',
  dailyInterestPercent:'0.1', billingCycle:'DAILY_FIXED_TERM', notes:'', guaranteeDescription:'', startDate:'2026-12-12',
  collectionDaysMode:'ALL_DAYS'
 },String(term.days),null,[],[],[],id,'2027-01-26');
 assert.equal(loan.billingCycle,'DAILY_FIXED_TERM');
 assert.equal(loan.installments.length,1);
 assert.equal(loan.installments[0].dueDate.slice(0,10),'2027-01-26');
 assert.equal(loan.installments[0].scheduledInterest,135);
 assert.equal(loan.installments[0].amount,435);
 const strategy=modalityRegistry.get('DAILY_FIXED_TERM');
 const due=strategy.calculate(loan,loan.installments[0],{interestRate:45,finePercent:2,dailyInterestPercent:0.1},'2027-01-26');
 assert.equal(due.total,435);
 assert.equal(due.lateFee,0);
 const after=strategy.calculate(loan,loan.installments[0],{interestRate:45,finePercent:2,dailyInterestPercent:0.1},'2027-01-27');
 assert.equal(after.daysLate,1);
 assert.ok(after.lateFee>0);
});

test('auditoria do simulador: reversa não ultrapassa pagamento desejado e respeita centavos', async () => {
 const {resolveReversePrincipal,toCents}=await import('../../features/simulator/simulatorIntegrity');
 const quote=(capital:number)=>(toCents(capital)+toCents(capital*0.45))/100;
 assert.equal(resolveReversePrincipal(435,quote),300);
 const capital=resolveReversePrincipal(100,quote);
 assert.ok(quote(capital)<=100);
 assert.ok(quote(capital+0.01)>100);
 assert.throws(()=>resolveReversePrincipal(0,quote));
 assert.throws(()=>resolveReversePrincipal(NaN,quote));
 const daily=modalityRegistry.get('DAILY_FREE');
 const first=daily.generateInstallments({principal:1,rate:30,startDate:'2026-12-12'}).installments[0];
 const policy={interestRate:30,finePercent:0,dailyInterestPercent:0};
 const dailyQuote=(p:number)=>daily.calculate({principal:p,interestRate:30} as any,{...first,principalRemaining:p},policy,'2027-01-11').total;
 const dailyCapital=resolveReversePrincipal(390,dailyQuote);
 assert.ok(dailyCapital<390);
 assert.ok(dailyQuote(dailyCapital)<=390);
 assert.ok(dailyQuote(dailyCapital+0.01)>390);
});

test('auditoria do simulador: as oito modalidades conservam capital e cronograma em centavos', async () => {
 const {inspectSimulatorSchedule,isLegacySimulatorModality}=await import('../../features/simulator/simulatorIntegrity');
 for(const key of ['MONTHLY','WEEKLY','BIWEEKLY','INSTALLMENT_FIXED','DAILY_FREE','DAILY_FIXED_TERM','DAILY_30_INTEREST','DAILY_30_CAPITAL'] as LoanBillingModality[]){
  for(const principal of [0.11,100,300.01,1234.56]){
   const strategy=modalityRegistry.get(key);
   const result=strategy.generateInstallments({principal,rate:30,startDate:'2026-12-12',fixedDuration:'30',fundingTotalPayable:principal,fundingInstallmentsCount:3,fundingCalculationMode:'TOTAL',customerMarginPercent:0,operatorAbsorbsInterest:true});
   const inspected=inspectSimulatorSchedule(result.installments,principal,'2026-12-12');
   assert.equal(inspected.principal,principal);
   assert.equal(Math.round(inspected.total*100),Math.round(result.totalToReceive*100));
  }
 }
 assert.equal(isLegacySimulatorModality('DAILY_30_CAPITAL'),true);
 assert.equal(isLegacySimulatorModality('MONTHLY'),false);
 const result=modalityRegistry.get('INSTALLMENT_FIXED').generateInstallments({principal:100,rate:0,startDate:'2026-12-12',fundingInstallmentsCount:3,fundingTotalPayable:100,fundingCalculationMode:'TOTAL',customerMarginPercent:0,operatorAbsorbsInterest:true});
 assert.equal(result.totalToReceive,100);
 assert.deepEqual(result.installments.map(row=>row.amount),[33.34,33.33,33.33]);
 assert.equal(inspectSimulatorSchedule(result.installments,100,'2026-12-12').interest,0);
 assert.throws(()=>inspectSimulatorSchedule([{...result.installments[0],scheduledInterest:-1}],100,'2026-12-12'));
});

test('auditoria de centavos: valor sem margem não cria juros artificiais e dias civis são estáveis', async () => {
 const {inspectSimulatorSchedule}=await import('../../features/simulator/simulatorIntegrity');
 const installment=modalityRegistry.get('INSTALLMENT_FIXED');
 for(const principal of [0.11,1,100,300.01]){
   const result=installment.generateInstallments({principal,rate:0,startDate:'2026-12-12',fundingInstallmentsCount:3,fundingTotalPayable:principal,fundingCalculationMode:'TOTAL',customerMarginPercent:0,operatorAbsorbsInterest:true});
   assert.equal(result.totalToReceive,principal);
   assert.equal(inspectSimulatorSchedule(result.installments,principal,'2026-12-12').interest,0);
 }
 for(const key of ['MONTHLY','DAILY_FIXED_TERM','DAILY_30_INTEREST','DAILY_30_CAPITAL'] as LoanBillingModality[]){
   const result=modalityRegistry.get(key).generateInstallments({principal:0.05,rate:30,startDate:'2026-12-12',fixedDuration:'30'});
   assert.equal(result.installments[0].scheduledInterest,0.02);
   assert.equal(result.totalToReceive,0.07);
   assert.equal(inspectSimulatorSchedule(result.installments,0.05,'2026-12-12').total,0.07);
   assert.equal(result.installments[0].dueDate.slice(0,10),'2027-01-11');
 }
});

test('parcelado reverso usa a mesma cotação pura do cronograma e respeita o custo informado', async () => {
 const {quoteFixedInstallmentTerms}=await import('../../domain/finance/modalities/installmentFixed');
 const {resolveReversePrincipal,inspectSimulatorSchedule}=await import('../../features/simulator/simulatorIntegrity');
 const base={rate:30,startDate:'2026-12-12',fundingInstallmentsCount:10,fundingCalculationMode:'TOTAL' as const,customerMarginPercent:30,operatorAbsorbsInterest:true};
 const quote=(capital:number)=>quoteFixedInstallmentTerms({...base,principal:capital,fundingTotalPayable:capital}).totalToReceive;
 const p=resolveReversePrincipal(1300,quote,{min:0.10});
 const result=modalityRegistry.get('INSTALLMENT_FIXED').generateInstallments({...base,principal:p,fundingTotalPayable:p});
 assert.equal(result.totalToReceive,quote(p));
 assert.ok(result.totalToReceive<=1300);
 assert.ok(quote(p+0.01)>1300);
 assert.equal(inspectSimulatorSchedule(result.installments,p,base.startDate).total,result.totalToReceive);
 const fixed=(capital:number)=>quoteFixedInstallmentTerms({...base,operatorAbsorbsInterest:false,principal:capital,fundingTotalPayable:1200}).totalToReceive;
 assert.equal(resolveReversePrincipal(1560,fixed,{min:0.10,max:1200}),1200);
 assert.throws(()=>resolveReversePrincipal(1500,fixed,{min:0.10,max:1200}));
});

test('projeção posterior distingue os dois ciclos 30 sem alterar parcelas contratadas', async () => {
 const {projectSimulatorBalance}=await import('../../features/simulator/simulatorIntegrity');
 const policy={interestRate:30,finePercent:2,dailyInterestPercent:0.1};
 const params={principal:300,rate:30,startDate:'2026-12-12'};
 const total=modalityRegistry.get('DAILY_30_INTEREST').generateInstallments(params);
 const capital=modalityRegistry.get('DAILY_30_CAPITAL').generateInstallments(params);
 const a=projectSimulatorBalance('DAILY_30_INTEREST',total.installments,300,policy,params.startDate,'2027-01-26');
 const b=projectSimulatorBalance('DAILY_30_CAPITAL',capital.installments,300,policy,params.startDate,'2027-01-26');
 assert.equal(a.fine,7.8); assert.equal(a.mora,5.85); assert.equal(a.total,403.65);
 assert.equal(b.fine,6); assert.equal(b.mora,4.5); assert.equal(b.total,400.5);
 assert.equal(total.installments[0].amount,390);
 const before=projectSimulatorBalance('DAILY_30_CAPITAL',capital.installments,300,policy,params.startDate,'2027-01-10');
 assert.equal(before.due,0); assert.equal(before.future,390);
});

test('reversa rejeita cotação inválida inclusive no limite superior', async () => {
 const {resolveReversePrincipal}=await import('../../features/simulator/simulatorIntegrity');
 assert.throws(()=>resolveReversePrincipal(100,()=>0));
 assert.throws(()=>resolveReversePrincipal(100,()=>NaN));
 assert.equal(resolveReversePrincipal(100,p=>p),100);
});

test('cálculo extraído reproduz o cronograma e valor da extensão negociada', async () => {
 const {calculateSimulatorQuote}=await import('../../features/simulator/calculateSimulatorQuote');
 const args = {selectedModality:'MONTHLY' as const,principal:300,interestRate:30,startDateStr:'2026-12-12',fixedDuration:'30',fundingTotalPayable:0,fundingTotalPayableDraft:'',fundingInstallmentsCount:10,fundingMonthlyRate:4.49,fundingCalculationMode:'TOTAL' as const,customerMarginPercent:30,calculationMode:'NORMAL' as const,targetInstallment:0,collectionDaysMode:'ALL_DAYS' as const,manualDueDate:'2027-01-26',supportsManualDate:true,dailyReference:'2027-01-11',finePercent:2,dailyInterestPercent:0.1,fundingInstallmentValue:0,operatorAbsorbsInterest:false,interestFreeInstallment:false,cashOrigin:true,cardOrigin:false};
 const quote=calculateSimulatorQuote(args);
 assert.equal(quote.valid,true);
 assert.equal(quote.principal,300);
 assert.equal(quote.total,435);
 assert.equal(quote.scheduledTotal,435);
 assert.equal(quote.interest,135);
 assert.equal(quote.baseInterest,90);
 assert.equal(quote.extensionDays,15);
 assert.equal(quote.contractModality,'DAILY_FIXED_TERM');
 assert.equal(quote.contractRate,45);
 assert.equal(quote.installmentList[0].dueDate.slice(0,10),'2027-01-26');
 const reverse=calculateSimulatorQuote({...args,calculationMode:'REVERSE',principal:0,targetInstallment:435});
 assert.equal(reverse.valid,true);
 assert.equal(reverse.principal,300);
 assert.equal(reverse.total,435);
 assert.equal(calculateSimulatorQuote({...args,principal:0}).valid,false);
 assert.equal(calculateSimulatorQuote({...args,manualDueDate:'2026-12-11'}).valid,false);
 for(const selectedModality of ['MONTHLY','WEEKLY','BIWEEKLY','INSTALLMENT_FIXED','DAILY_FREE','DAILY_FIXED_TERM','DAILY_30_INTEREST','DAILY_30_CAPITAL'] as LoanBillingModality[]){
   const supportsManualDate=selectedModality==='MONTHLY'||selectedModality==='DAILY_FIXED_TERM';
   const normal=calculateSimulatorQuote({...args,selectedModality,supportsManualDate,manualDueDate:''});
   assert.equal(normal.valid,true,selectedModality+': '+normal.error);
   assert.equal(normal.principal,300);
   const reversed=calculateSimulatorQuote({...args,selectedModality,supportsManualDate,manualDueDate:'',calculationMode:'REVERSE',targetInstallment:normal.total});
   assert.equal(reversed.valid,true,selectedModality+': '+reversed.error);
   assert.ok(reversed.total<=normal.total,selectedModality);
 }
});

test('preparação da emissão preserva prazo negociado, origem e impressão digital da operação', async () => {
 const {calculateSimulatorQuote}=await import('../../features/simulator/calculateSimulatorQuote');
 const {prepareSimulatorContract}=await import('../../features/simulator/prepareSimulatorContract');
 const id='3f2b8a1e-5c4d-4e7a-9b6f-1a2b3c4d5e6f';
 const quote=calculateSimulatorQuote({selectedModality:'MONTHLY',principal:300,interestRate:30,startDateStr:'2026-12-12',fixedDuration:'30',fundingTotalPayable:0,fundingTotalPayableDraft:'',fundingInstallmentsCount:10,fundingMonthlyRate:4.49,fundingCalculationMode:'TOTAL',customerMarginPercent:30,calculationMode:'NORMAL',targetInstallment:0,collectionDaysMode:'ALL_DAYS',manualDueDate:'2027-01-26',supportsManualDate:true,dailyReference:'2027-01-11',finePercent:2,dailyInterestPercent:0.1,fundingInstallmentValue:0,operatorAbsorbsInterest:false,interestFreeInstallment:false,cashOrigin:true,cardOrigin:false});
 assert.equal(quote.valid,true);
 const input={calculation:quote,selectedClientId:id,client:{name:'Fixture',phone:'',document:'',address:''},pixKey:'',selectedSourceId:'',selectedWallet:{kind:'ACCOUNT' as const,origin_id:id,label:'Conta fixture'},selectedSource:undefined,originChoice:'ACCOUNT:'+id,profileId:id,selectedModality:'MONTHLY' as const,interestFreeInstallment:false,customerMarginPercent:30,finePercent:2,dailyInterestPercent:0.1,interestRate:30,startDateStr:'2026-12-12',cardOrigin:false,cashOrigin:true,actualCardCount:1,fundingInstallmentValue:0,operatorAbsorbsInterest:false,fundingCalculationMode:'TOTAL' as const,actualFundingTotal:300,fundingInstallmentsCount:10,fundingMonthlyRate:4.49,supportsManualDate:true,manualDueDate:'2027-01-26'};
 const first=prepareSimulatorContract(input);
 const retry=prepareSimulatorContract(input);
 assert.equal(first.candidate.totalToReceive,435);
 assert.equal(first.candidate.installments[0].dueDate.slice(0,10),'2027-01-26');
 assert.deepEqual(first.candidate.fundingOrigin,{kind:'ACCOUNT',id});
 assert.equal(first.fingerprint,retry.fingerprint);
 const different=prepareSimulatorContract({...input,originChoice:'DEFAULT',selectedWallet:undefined});
 assert.notEqual(different.fingerprint,first.fingerprint);
 assert.throws(()=>prepareSimulatorContract({...input,calculation:{...quote,scheduledTotal:434}}),/cronograma/);
 assert.throws(()=>prepareSimulatorContract({...input,calculation:{...quote,installmentList:quote.installmentList.map(row=>({...row,scheduledInterest:134}))}}),/cronograma/);
});

test('telefone selecionado conserva dígitos, DDD e números fixos', async () => {
 const {normalizePickedPhone}=await import('../../features/clients/normalizePickedPhone');
 assert.equal(normalizePickedPhone('+55 (92) 99999-1234'),'(92) 99999-1234');
 assert.equal(normalizePickedPhone('9233331234'),'(92) 3333-1234');
 assert.equal(normalizePickedPhone('5592999991234'),'(92) 99999-1234');
 assert.equal(normalizePickedPhone('99999-1234'),null);
 assert.equal(normalizePickedPhone('+1 555 123 4567'),null);
 assert.equal(normalizePickedPhone('92 99999-1234 ramal 2'),null);
 assert.equal(normalizePickedPhone(null),null);
});
