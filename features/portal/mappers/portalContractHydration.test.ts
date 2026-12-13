import test from 'node:test';
import assert from 'node:assert/strict';
import { assemblePortalContracts } from './portalContractHydration';
import { mapLoanFromDB } from '../../../services/adapters/loanAdapter';
import { resolveDebtSummary } from './portalDebtRules';
const row = (loan_id: string, id: string, amount: number, number = 1, status = 'PENDING') => ({loan_id,id,amount,numero_parcela:number,due_date:'2099-12-20',principal_remaining:status==='PAID'?0:amount,interest_remaining:0,scheduled_principal:amount,paid_total:status==='PAID'?amount:0,status});
const header = (id: string, billing_cycle='MONTHLY') => ({id,billing_cycle,status:'PENDING',principal:1000,start_date:'2026-01-01',interest_rate:0,fine_percent:0,daily_interest_percent:0});
test('all four monthly cards own their individual installments, regardless of primary header', () => {
  const headers = ['a','b','c','d'].map(id=>header(id));
  const data=assemblePortalContracts(headers,headers[3],[row('a','p1',910),row('b','p2',650),row('c','p3',260),row('d','p4',520)],[],[]);
  assert.deepEqual(data.map(c=>c.installments.map((p:any)=>p.id)),[['p1'],['p2'],['p3'],['p4']]);
  const summaries=data.map(c=>{const l=mapLoanFromDB(c,c.installments);return resolveDebtSummary(l,l.installments);});
  assert.deepEqual(summaries.map(s=>s.totalDue),[910,650,260,520]);
  assert.equal(summaries.reduce((sum,s)=>sum+s.totalDue,0),2340);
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
