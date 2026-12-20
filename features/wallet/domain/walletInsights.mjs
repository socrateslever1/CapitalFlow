// Read-only analytics. No RPC, cache writes, balances or mutations.
function monthShift(month,delta){const [y,m]=String(month).slice(0,7).split("-").map(Number);return new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7)}
function normalize(value){return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()}
function cents(value){const n=Math.round(Number(value)*100);return Number.isSafeInteger(n)&&n>0?n:0}
function financialCategory(category){return /^(emprestimos?|emprestimo concedido|financiamentos?|parcelamento de fatura|juros e encargos|juros|encargos|tarifas?)$/.test(normalize(category))}
/** @param {{accounts: Array<any>, cards: Array<any>, expenses: Array<any>, installments: Array<any>, accountOperations?: Array<any>, cardFundedLoanIds?: Array<string>}} data @param {{kind:string, accountId?:string, cardId?:string}} scope @param {string} end @param {number} span */
export function collectSummary(data,scope,end,span){
 const validEnd = /^\d{4}-(0[1-9]|1[0-2])$/.test(end) && Number(end.slice(0,4)) >= 1900 && Number(end.slice(0,4)) <= 2100;
 const safeSpan = [1,3,6,12].includes(span);
 if (!validEnd || !safeSpan) throw new RangeError('Período inválido.');
 const months=Array.from({length:span},(_,i)=>monthShift(end,i-span+1));
 const previous=Array.from({length:span},(_,i)=>monthShift(end,i-2*span+1));
 const history=Array.from({length:Math.max(6,span)},(_,i)=>monthShift(end,i-Math.max(6,span)+1));
 const accounts=new Set(data.accounts.filter(a=>!scope.accountId||a.id===scope.accountId).map(a=>a.id));
 const cards=new Set(data.cards.filter(c=>c.status!=="CANCELED"&&(!scope.cardId||c.id===scope.cardId)).map(c=>c.id));
 const includeAccounts=scope.kind==="overview"||scope.kind==="accounts"||scope.kind==="account";
 const includeCards=scope.kind==="overview"||scope.kind==="cards"||scope.kind==="card";
 const ops=data.accountOperations||[];
 const voided=new Set(ops.map(o=>o.voids_operation_id).filter(Boolean));
 const funded=new Set(data.cardFundedLoanIds||[]);
 const seen=new Set();
 const rows=[];
 let incoming=0,outgoing=0,internal=0,payments=0;
 const flowByMonth=new Map();
 const push=(id,month,category,description,amount,source,finance)=>{
  if(!amount||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||seen.has(id))return;
  seen.add(id);rows.push({id,month,category:String(category||"").trim()||"Sem categoria",description:String(description||"Lançamento"),cents:amount,source,finance});
 };
 const byExpense=new Map(data.expenses.filter(e=>!["CANCELED","CANCELLED","DELETED"].includes(String(e.status).toUpperCase())&&e.entry_type!=="INVOICE_OVERRIDE"&&!e.is_invoice_credit&&!e.is_opening_summary).map(e=>[e.id,e]));
 if(includeCards)for(const i of data.installments){
   const e=byExpense.get(i.expense_id);
   if(!e||!cards.has(e.card_id)||i.status==="CANCELED")continue;
   push("card:"+i.id,String(e.invoice_due_month||i.due_month).slice(0,7),e.category,e.description,cents(i.amount),"Cartão",financialCategory(e.category));
 }
 if(includeAccounts){
   const opSeen=new Set();
   for(const o of ops){
     if(opSeen.has(o.id)||o.voided_at||o.voids_operation_id||voided.has(o.id))continue;
     opSeen.add(o.id);
     if(o.contract_id&&funded.has(o.contract_id)&&(o.operation_type==="LOAN_DISBURSEMENT"||(o.operation_type==="INCOME"&&o.category==="Auditoria"&&normalize(o.description).includes("estorno: emprestimo financiado no cartao"))))continue;
     const from=accounts.has(o.from_account_id),to=accounts.has(o.to_account_id);
     const m=String(o.operation_date||"").slice(0,7), amount=cents(o.amount);
     if(!amount||(!from&&!to))continue;
     if(o.operation_type==="EXPENSE"&&from)push("account:"+o.id,m,o.category,o.description,amount,"Conta",financialCategory(o.category));
     if(o.operation_type==='LOAN_DISBURSEMENT'&&from)push('loan:'+o.id,m,'Empréstimos',o.description,amount,'Conta',true);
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
 const personal=selected.filter(r=>!r.finance);
 const priorRows=rows.filter(r=>previous.includes(r.month)&&!r.finance);
 const hasPrior=previous.every(m=>priorRows.some(r=>r.month===m));
 return {months,rows:personal,financeRows:selected.filter(r=>r.finance),total:sum(personal)/100,finance:sum(selected.filter(r=>r.finance))/100,incoming:incoming/100,outgoing:outgoing/100,internal:internal/100,payments:payments/100,prior:hasPrior?sum(priorRows)/100:null,flowHistory:history.map(month=>{const flow=flowByMonth.get(month);return {month,incoming:flow?flow.incoming/100:null,outgoing:flow?flow.outgoing/100:null}}),history:history.map(month=>{const list=rows.filter(r=>r.month===month&&!r.finance);return {month,amount:list.length?sum(list)/100:null}})};
}
export { monthShift };
