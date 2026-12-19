import test from 'node:test';
import assert from 'node:assert/strict';
import { assemblePortalContracts } from './portalContractHydration';
import { mapLoanFromDB } from '../../../services/adapters/loanAdapter';
import { resolveDebtSummary } from './portalDebtRules';
const row = (loan_id: string, id: string, amount: number, number = 1, status = 'PENDING') => ({loan_id,id,amount,numero_parcela:number,due_date:'2099-12-20',principal_remaining:status==='PAID'?0:amount,interest_remaining:0,scheduled_principal:amount,paid_total:status==='PAID'?amount:0,status});
const header = (id: string, billing_cycle='MONTHLY') => ({id,billing_cycle,status:'PENDING',principal:1000,start_date:'2026-01-01',interest_rate:0,fine_percent:0,daily_interest_percent:0});
test('all four monthly cards own their individual installments, regardless of primary header', () => {
  const headers = ['a','b','c','d'].map(id=>header(id));
  const data=assemblePortalContracts(headers,headers[3],[row('a','p1',123),row('b','p2',456),row('c','p3',789),row('d','p4',321)],[],[]);
  assert.deepEqual(data.map(c=>c.installments.map((p:any)=>p.id)),[['p1'],['p2'],['p3'],['p4']]);
  const summaries=data.map(c=>{const l=mapLoanFromDB(c,c.installments);return resolveDebtSummary(l,l.installments);});
  assert.deepEqual(summaries.map(s=>s.totalDue),[123,456,789,321]);
  assert.equal(summaries.reduce((sum,s)=>sum+s.totalDue,0),1689);
});
test('fixed plans retain paid and open installments separately from other contracts',()=>{
  const headers=[header('a','INSTALLMENT_FIXED'),header('b','INSTALLMENT_FIXED')];
  const data=assemblePortalContracts(headers,headers[1],[row('b','p3',200,2),row('a','p1',300,1,'PAID'),row('a','p2',400,2),row('b','p4',100,1,'PAID')],[],[]);
  assert.deepEqual(data.map(c=>c.installments.map((p:any)=>p.id)),[['p1','p2'],['p4','p3']]);
  const summaries=data.map(c=>{const l=mapLoanFromDB(c,c.installments);return resolveDebtSummary(l,l.installments);});
  assert.deepEqual(summaries.map(s=>s.pendingCount),[1,1]);
  assert.deepEqual(summaries.map(s=>s.totalDue),[400,200]);
});
test('missing, duplicate or foreign installment cannot silently appear as paid',()=>{
  const h=[header('a'),header('b')];
  assert.throws(()=>assemblePortalContracts(h,h[1],[row('a','p1',50)],[],[]));
  assert.throws(()=>assemblePortalContracts(h,h[1],[row('a','p1',50),row('b','p1',10)],[],[]));
  assert.throws(()=>assemblePortalContracts(h,h[1],[row('x','p1',50)],[],[]));
});
test('agreement details stay with their matching header; missing agreement fails closed',()=>{
  const a={...header('a'),acordo_ativo_id:'agree'};
  const b=header('b');
  const primary={...a,acordo_ativo:{id:'agree',status:'ATIVO'},acordo_parcelas:[{id:'ap1',acordo_id:'agree',numero:1,amount:120,due_date:'2099-12-20'}]};
  const data=assemblePortalContracts([a,b],primary,[row('b','p2',50)],[],[]);
  assert.equal(data[0].parcelas_acordo[0].id,'ap1');
  assert.equal(data[1].parcelas_acordo.length,0);
  assert.throws(()=>assemblePortalContracts([a,b],b,[row('b','p2',50)],[],[]));
});

test('each monthly card keeps its own due date even with installments out of order', () => {
  const headers = ['a','b','c','d'].map(id=>header(id));
  const data = assemblePortalContracts(headers, headers[3], [
    {...row('d','p4',321), due_date:'2099-12-29'},
    {...row('b','p2',456), due_date:'2099-12-12'},
    {...row('a','p1',123), due_date:'2099-12-02'},
    {...row('c','p3',789), due_date:'2099-12-19'},
  ], [], []);
  assert.deepEqual(data.map(c=>[c.id,c.installments[0].due_date]), [
    ['a','2099-12-02'], ['b','2099-12-12'], ['c','2099-12-19'], ['d','2099-12-29'],
  ]);
});

import {togglePortalInstallmentPrefix, replacePortalInstallmentSelection, togglePortalNormalSelection, refreshPortalPaymentSelections, validatePortalCheckout} from './portalPaymentSelection';
test('prefix, deselection, contract switching and stale checkout selection',()=>{
 const headers=[header('a','INSTALLMENT_FIXED'),header('b')];
 const data=assemblePortalContracts(headers,headers[1],[row('a','a1',17),row('a','a2',23,2),row('b','b1',71)],[],[]);
 const loans=data.map(c=>mapLoanFromDB(c,c.installments));const [a,b]=loans;
 const prefix=togglePortalInstallmentPrefix(a,[],'a2')!;
 assert.deepEqual(prefix,{installmentIds:['a1','a2'],amount:40});
 assert.deepEqual(togglePortalInstallmentPrefix(a,prefix.installmentIds,'a1'),{installmentIds:[],amount:0});
 const fixed=replacePortalInstallmentSelection(a,prefix.installmentIds,prefix.amount);
 assert.equal(validatePortalCheckout(loans,fixed)?.[0].amount,40);
 const normal=togglePortalNormalSelection(fixed,b,'b1',71);
 assert.deepEqual(normal.map(s=>s.installmentIds),[['b1']]);
 assert.deepEqual(togglePortalNormalSelection(normal,b,'b1',71),[]);
 assert.deepEqual(refreshPortalPaymentSelections([b],fixed),[]);
 assert.equal(validatePortalCheckout([b],fixed),null);
 assert.equal(validatePortalCheckout(loans,[{...fixed[0],amount:39}]),null);
 assert.equal(validatePortalCheckout(loans,[{...fixed[0],installmentIds:['a2']}]),null);
});

test('two contracts with their own agreements keep installments and balances separate',()=>{
  const a={...header('a'),acordo_ativo_id:'agree-a',acordo_ativo:{id:'agree-a',status:'ATIVO'},acordo_parcelas:[{id:'aa1',acordo_id:'agree-a',numero:1,amount:111,due_date:'2099-12-20'}]};
  const b={...header('b'),acordo_ativo_id:'agree-b',acordo_ativo:{id:'agree-b',status:'ATIVO'},acordo_parcelas:[{id:'bb1',acordo_id:'agree-b',numero:1,amount:222,due_date:'2099-12-21'},{id:'bb2',acordo_id:'agree-b',numero:2,amount:333,due_date:'2099-12-22'}]};
  const data=assemblePortalContracts([a,b],a,[],[],[]);
  assert.deepEqual(data.map(c=>c.parcelas_acordo.map((p:any)=>p.id)),[['aa1'],['bb1','bb2']]);
  assert.deepEqual(data.map(c=>c.parcelas_acordo.reduce((sum:number,p:any)=>sum+p.amount,0)),[111,555]);
});
