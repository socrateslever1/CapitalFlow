import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectSummary, monthShift } from '../../features/wallet/domain/walletInsights.mjs';
const fixture = () => ({
 accounts:[{id:'a'},{id:'b'}],cards:[{id:'c',status:'ACTIVE'},{id:'d',status:'ACTIVE'}],
 // Gasto canônico: valor total na data da compra (parcelas não mandam mais).
 expenses:[{id:'e',card_id:'c',status:'PAID',category:'Mercado',description:'Compra fictícia',amount:100.12,expense_date:'2026-12-04'},
 {id:'f',card_id:'c',status:'PENDING',category:'Empréstimos',amount:70,expense_date:'2026-12-05'},
 {id:'g',card_id:'c',status:'PENDING',is_invoice_credit:true,amount:50,expense_date:'2026-12-05'},
 {id:'h',card_id:'c',status:'PENDING',entry_type:'INVOICE_OVERRIDE',amount:999,expense_date:'2026-12-05'},
 {id:'j',card_id:'d',status:'PAID',category:'Saúde',amount:40,expense_date:'2026-11-10'}],
 installments:[
 {id:'1',expense_id:'e',due_month:'2026-12-01',amount:100.12,status:'PAID'},
 {id:'2',expense_id:'f',due_month:'2026-12-01',amount:70,status:'PENDING'},
 {id:'3',expense_id:'g',due_month:'2026-12-01',amount:50,status:'PENDING'},
 {id:'4',expense_id:'h',due_month:'2026-12-01',amount:999,status:'PENDING'},
 {id:'5',expense_id:'j',due_month:'2026-11-01',amount:40,status:'PAID'}],
 accountOperations:[
 {id:'1',operation_type:'EXPENSE',from_account_id:'a',amount:20.23,operation_date:'2026-12-03',category:'Mercado'},
 {id:'2',operation_type:'PAYMENT',from_account_id:'a',amount:100,operation_date:'2026-12-03'},
 {id:'3',operation_type:'TRANSFER',from_account_id:'a',to_account_id:'b',amount:500,operation_date:'2026-12-03'},
 {id:'4',operation_type:'EXPENSE',from_account_id:'a',amount:900,operation_date:'2026-12-03'},
 {id:'5',operation_type:'INCOME',to_account_id:'a',amount:900,operation_date:'2026-12-03',voids_operation_id:'4'},
 {id:'6',operation_type:'INCOME',to_account_id:'a',amount:150,operation_date:'2026-12-03'}],
});
test('all five scopes preserve cent-level totals and do not duplicate invoice payments',()=>{
 const f=fixture(), run=scope=>collectSummary(f,scope,'2026-12',1);
 assert.equal(run({kind:'overview'}).total,290.35); // encargos + PAYMENT sem categoria (consumo sinalizado) dentro do total
 assert.equal(run({kind:'overview'}).unclassified,100);
 assert.equal(run({kind:'overview'}).finance,70);
 assert.equal(run({kind:'cards'}).total,170.12);
 assert.equal(run({kind:'card',cardId:'c'}).total,170.12);
 assert.equal(run({kind:'card',cardId:'d'}).total,0);
 assert.equal(run({kind:'accounts'}).total,120.23);
 assert.equal(run({kind:'account',accountId:'a'}).total,120.23);
 assert.equal(run({kind:'account',accountId:'b'}).total,0);
 assert.equal(run({kind:'account',accountId:'missing'}).total,0);
});
test('individual cash flow sees internal transfers, consolidated does not',()=>{
 const f=fixture(), a=collectSummary(f,{kind:'account',accountId:'a'},'2026-12',1), all=collectSummary(f,{kind:'accounts'},'2026-12',1);
 assert.equal(a.outgoing,620.23); assert.equal(all.outgoing,120.23);
 assert.equal(all.incoming,150); assert.equal(all.payments,100);
 assert.equal(collectSummary(f,{kind:'account',accountId:'b'},'2026-12',1).incoming,500);
 assert.equal(all.flowHistory.at(-1).outgoing,120.23);
});
test('history is not fabricated and calendar boundaries are consistent',()=>{
 const f=fixture(), a=collectSummary(f,{kind:'overview'},'2026-12',3);
 assert.equal(a.total,330.35); assert.equal(a.prior,null);
 assert.equal(a.history[0].amount,null);
 assert.equal(monthShift('2026-01',-1),'2025-12');
 assert.throws(()=>collectSummary(f,{kind:'overview'},'2026-13',1),RangeError);
 assert.throws(()=>collectSummary(f,{kind:'overview'},'2026-12',999),RangeError);
});
test('duplicate identities, reversed operations and card-funded accounting mirrors are excluded',()=>{
 const f=fixture(); f.installments.push({...f.installments[0]});
 f.accountOperations.push({...f.accountOperations[0]});
 f.cardFundedLoanIds=['contract'];
 f.accountOperations.push({id:'7',contract_id:'contract',operation_type:'LOAN_DISBURSEMENT',from_account_id:'a',amount:70,operation_date:'2026-12-03'});
 const a=collectSummary(f,{kind:'overview'},'2026-12',1);
 assert.equal(a.total,290.35); assert.equal(a.outgoing,120.23);assert.equal(a.finance,70);
});
test('all five screens render the analytics inline after their operational content',()=>{
 const read=p=>readFileSync(p,'utf8');
 const overview=read('features/wallet/pages/WalletOverviewPage.tsx');
 assert.match(overview,/WalletInsightsSection scope=\{\{ kind: 'overview'/);
 assert.ok(overview.indexOf('<WalletInsightsSection') > overview.indexOf('Compromissos próximos'));
 assert.match(read('features/wallet/pages/WalletAccountsPage.tsx'),/kind:'account',accountId:selected.id.*kind:'accounts'/);
 const cards=read('features/wallet/pages/WalletCardsPage.tsx');
 assert.match(cards,/kind: 'cards'/);assert.match(cards,/kind:'card',cardId:selected.id/);
 const panel=read('features/wallet/components/WalletInsightsPanel.tsx');
 for(const name of ['getEffectiveInvoiceCycles','getCardAvailablePresentation','buildWalletMonthProjection','PrivateMoney','useFinancialPrivacy','CategoryGaugeIcon','collectSummary']) assert.ok(panel.includes(name),name);
 assert.doesNotMatch(panel,/supabase\.|personalWalletService\.|fetch\(/);
 assert.match(read('features/wallet/components/WalletInsightsButton.tsx'),/lazy\(\(\) => import/);
 const section=read('features/wallet/components/WalletInsightsButton.tsx');
 assert.doesNotMatch(section,/<Modal |aria-haspopup|<button/);
 assert.match(section,/IntersectionObserver/);
 assert.ok(cards.indexOf('<WalletInsightsSection') > cards.indexOf('<CardInvoiceStatement'));
 const accounts=read('features/wallet/pages/WalletAccountsPage.tsx');
 assert.ok(accounts.indexOf('<WalletInsightsSection') > accounts.indexOf('Extrato geral das contas'));
});

test('regra canônica: dívida paga e PIX entram, empréstimo concedido e futuro não',()=>{
 const f=fixture();
 f.accountOperations.push(
  {id:'20',operation_type:'PAYMENT',category:'Contas a pagar',from_account_id:'a',amount:30,operation_date:'2026-12-06'},
  {id:'21',operation_type:'EXTERNAL_TRANSFER',from_account_id:'a',amount:10,operation_date:'2026-12-06'},
  {id:'22',operation_type:'LOAN_DISBURSEMENT',from_account_id:'a',amount:500,operation_date:'2026-12-06'},
  {id:'23',operation_type:'EXPENSE',from_account_id:'a',amount:999,operation_date:'2026-12-25'});
 const a=collectSummary(f,{kind:'overview'},'2026-12',1,'2026-12-20');
 assert.equal(a.total,330.35);
 assert.equal(a.finance,70);
 assert.equal(a.prior,40); // mesmos dias do mês anterior (saúde 10/11)
});
