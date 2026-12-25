// Read-only analytics. No RPC, cache writes, balances or mutations.
// Gasto segue a definição canônica única (walletSpendingCanonical.mjs), a
// mesma do cartão "Gasto por período" e da reflexão: compra no cartão pelo
// valor total na data da compra, despesa paga da conta, dívida paga e
// PIX/TED. Aqui a janela é mês-calendário (1/3/6/12 meses até o mês final,
// sem lançamentos futuros quando `today` é informado); lá, dias corridos
// até hoje. Encargos/tarifas são subconjunto do total (financeRows), não
// exclusão. Fluxo (entradas/saídas) é outra leitura: movimentações da conta.
import { collectNatureEntries, collectSpendingEntries } from './walletSpendingCanonical.mjs';
function monthShift(month,delta){const [y,m]=String(month).slice(0,7).split("-").map(Number);return new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7)}
function normalize(value){return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()}
function cents(value){const n=Math.round(Number(value)*100);return Number.isSafeInteger(n)&&n>0?n:0}
const SOURCE={card:"Cartão",account:"Conta",payable:"Dívida paga",external:"PIX/TED"};
/** @param {{accounts: Array<any>, cards: Array<any>, expenses: Array<any>, installments: Array<any>, accountOperations?: Array<any>, cardFundedLoanIds?: Array<string>}} data @param {{kind:string, accountId?:string, cardId?:string}} scope @param {string} end @param {number} span @param {string} [today] hoje em America/Manaus; lançamentos futuros ficam fora */
export function collectSummary(data,scope,end,span,today){
 const validEnd = /^\d{4}-(0[1-9]|1[0-2])$/.test(end) && Number(end.slice(0,4)) >= 1900 && Number(end.slice(0,4)) <= 2100;
 const safeSpan = [1,3,6,12].includes(span);
 if (!validEnd || !safeSpan) throw new RangeError('Período inválido.');
 const months=Array.from({length:span},(_,i)=>monthShift(end,i-span+1));
 const previous=Array.from({length:span},(_,i)=>monthShift(end,i-2*span+1));
 const history=Array.from({length:Math.max(6,span)},(_,i)=>monthShift(end,i-Math.max(6,span)+1));
 const accounts=new Set(data.accounts.filter(a=>!scope.accountId||a.id===scope.accountId).map(a=>a.id));
 const includeAccounts=scope.kind==="overview"||scope.kind==="accounts"||scope.kind==="account";
 const ops=data.accountOperations||[];
 const voided=new Set(ops.map(o=>o.voids_operation_id).filter(Boolean));
 const funded=new Set(data.cardFundedLoanIds||[]);
 const entryScope=scope.kind==="overview"?{kind:"all"}:scope.kind==="account"?{kind:"account",accountId:scope.accountId}:scope.kind==="card"?{kind:"card",cardId:scope.cardId}:scope.kind==="cards"?{kind:"cards"}:{kind:"accounts"};
 const rows=collectSpendingEntries(data.expenses||[],ops,entryScope)
   .filter(entry=>!today||entry.date<=today)
   .map(entry=>({id:entry.id,date:entry.date,month:entry.month,category:entry.category,description:entry.description,cents:entry.cents,source:SOURCE[entry.kind],finance:entry.finance}));
 const natureRows=collectNatureEntries(data.expenses||[],ops,{...entryScope,cardFundedLoanIds:data.cardFundedLoanIds||[]})
   .filter(entry=>!today||entry.date<=today);
 let incoming=0,outgoing=0,internal=0,payments=0;
 const flowByMonth=new Map();
 if(includeAccounts){
   const opSeen=new Set();
   for(const o of ops){
     if(opSeen.has(o.id)||o.voided_at||o.voids_operation_id||voided.has(o.id))continue;
     opSeen.add(o.id);
     if(o.contract_id&&funded.has(o.contract_id)&&(o.operation_type==="LOAN_DISBURSEMENT"||(o.operation_type==="INCOME"&&o.category==="Auditoria"&&normalize(o.description).includes("estorno: emprestimo financiado no cartao"))))continue;
     const from=accounts.has(o.from_account_id),to=accounts.has(o.to_account_id);
     const m=String(o.operation_date||"").slice(0,7), amount=cents(o.amount);
     if(!amount||(!from&&!to))continue;
     if(o.operation_type==='SAVINGS_DEPOSIT'||o.operation_type==='SAVINGS_WITHDRAW')continue; // cofrinho: nem gasto/receita nem fluxo
     if(o.operation_type==="INCOME"&&normalize(o.category)==="saldo inicial")continue;
     if(["TRANSFER","CAPITAL_TRANSFER","CAPITAL_SYNC"].includes(o.operation_type)){
       if(months.includes(m))internal+=amount;
       if(scope.kind!=="account")continue;
     }
     const flow=flowByMonth.get(m)||{incoming:0,outgoing:0};
     if(from&&!to)flow.outgoing+=amount;
     if(to&&!from)flow.incoming+=amount;
     flowByMonth.set(m,flow);
     if(!months.includes(m))continue;
     if(from&&!to)outgoing+=amount;
     if(to&&!from)incoming+=amount;
     if(from&&o.operation_type==="PAYMENT")payments+=amount;
   }
 }
 const selected=rows.filter(r=>months.includes(r.month)).sort((a,b)=>b.month.localeCompare(a.month)||a.id.localeCompare(b.id));
 const sum=(list)=>list.reduce((n,r)=>n+r.cents,0);
 const financeRows=selected.filter(r=>r.finance);
 const priorAll=rows.filter(r=>previous.includes(r.month));
 const hasPrior=previous.every(m=>priorAll.some(r=>r.month===m));
 // Mês corrente parcial não compara com mês anterior cheio: o anterior é
 // cortado nos mesmos dias (igual à reflexão), senão o % mente para baixo.
 let priorRows=priorAll;
 if(today&&end===today.slice(0,7)){
   const capMonth=monthShift(end,-span);
   const [cy,cm]=capMonth.split("-").map(Number);
   const capDay=Math.min(Number(today.slice(8,10)),new Date(Date.UTC(cy,cm,0)).getUTCDate());
   const cap=`${capMonth}-${String(capDay).padStart(2,"0")}`;
   priorRows=priorAll.filter(r=>r.month!==capMonth||r.date<=cap);
 }
 const returnableRows=natureRows.filter(r=>months.includes(r.month)&&r.direction==='out'&&r.nature==='returnable');
 const returnedRows=natureRows.filter(r=>months.includes(r.month)&&r.direction==='in'&&r.nature==='returnable');
 const transferRows=natureRows.filter(r=>months.includes(r.month)&&r.direction==='out'&&r.nature==='transfer');
 const ambiguousRows=natureRows.filter(r=>months.includes(r.month)&&r.direction==='out'&&r.nature==='consumption'&&r.ambiguous&&!r.unclassified);
 const unclassifiedRows=natureRows.filter(r=>months.includes(r.month)&&r.direction==='out'&&r.unclassified);
 return {months,rows:selected,financeRows,total:sum(selected)/100,finance:sum(financeRows)/100,returnable:sum(returnableRows)/100,returned:sum(returnedRows)/100,transfer:sum(transferRows)/100,ambiguous:sum(ambiguousRows)/100,unclassified:sum(unclassifiedRows)/100,incoming:incoming/100,outgoing:outgoing/100,internal:internal/100,payments:payments/100,prior:hasPrior?sum(priorRows)/100:null,flowHistory:history.map(month=>{const flow=flowByMonth.get(month);return {month,incoming:flow?flow.incoming/100:null,outgoing:flow?flow.outgoing/100:null}}),history:history.map(month=>{const list=rows.filter(r=>r.month===month);return {month,amount:list.length?sum(list)/100:null}})};
}
export { monthShift };
