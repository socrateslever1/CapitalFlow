import React,{useState,useEffect,useRef} from 'react';
import {Repeat,Plus,Check,CalendarDays,PauseCircle,PlayCircle} from 'lucide-react';
import {Modal,modalPrimaryActionClass} from '../ui/Modal';
import {CategoryPickerField} from './CategoryIconPicker';
import {personalWalletService,PersonalWalletAccount,PersonalWalletCard,WalletRecurringObligation} from '../../services/personalWallet.service';
import {formatMoney} from '../../utils/formatters';
import {FinancialCalculatorInput} from '../forms/FinancialCalculatorInput';
import {PrivateMoney} from '../../contexts/FinancialPrivacyContext';
import {businessDateInManaus} from '../../utils/businessDate';
import {parseWalletMoney} from '../../features/wallet/utils/parseWalletMoney';
import {SelectOptionList} from '../ui/SelectOptionList';
import {walletOriginOptions} from './WalletAccountLogo';

type Props={accounts:PersonalWalletAccount[];cards:PersonalWalletCard[];items:WalletRecurringObligation[];onSaved:()=>Promise<void>;showCreateButton?:boolean;createRequest?:number};
const field='mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-sm text-white';
const month=()=>businessDateInManaus().slice(0,7)+'-01';
const nextMonthStart=()=>{const [y,m]=businessDateInManaus().split('-').map(Number);return m===12?`${y+1}-01-01`:`${y}-${String(m+1).padStart(2,'0')}-01`;};
/** Dia de vencimento efetivo neste mês (dia 31 em mês de 30 dias vence no último dia). */
const dueDayThisMonth=(dueDay:number)=>{const [y,m]=businessDateInManaus().split('-').map(Number);return Math.min(dueDay,new Date(Date.UTC(y,m,0)).getUTCDate());};
/** O vencimento deste mês já passou? Hoje ainda não conta como atraso. */
export const dueDayAlreadyPassed=(dueDay:number,today:string=businessDateInManaus())=>{
 if(!Number.isInteger(dueDay)||dueDay<1||dueDay>31)return false;
 const [y,m,d]=today.split('-').map(Number);
 return Math.min(dueDay,new Date(Date.UTC(y,m,0)).getUTCDate())<d;
};
export const RecurringObligationsPanel:React.FC<Props>=({accounts,cards,items,onSaved,showCreateButton=true,createRequest})=>{
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const initialized=useRef(false);
 const [lateChoice,setLateChoice]=useState<'NEXT'|'NOW'>('NEXT');
 const [form,setForm]=useState({kind:'EXPENSE',description:'',creditor_name:'',creditor_type:'COMPANY',category:'Moradia',amount:'',due_day:'10',origin:''});
 const update=(key:keyof typeof form,value:string)=>setForm(old=>({...old,[key]:value}));
 const run=async(action:()=>Promise<unknown>,msg:string)=>{if(busy)return;setBusy(true);setError('');setNotice('');try{await action();await onSaved();setNotice(msg);}catch(e){setError(e instanceof Error?e.message:'Não foi possível concluir');}finally{setBusy(false);}};
 const submit=async(e:React.FormEvent)=>{e.preventDefault();const [origin_type,origin_id]=form.origin.split(':');await run(async()=>{
   if(!origin_id || !['ACCOUNT','CARD'].includes(origin_type))throw new Error('Escolha a origem do pagamento.');
   // Dia já passado: por padrão a recorrência começa no mês seguinte; só lança em atraso se a pessoa escolher.
   const startMonth=dueDayAlreadyPassed(Number(form.due_day))&&lateChoice==='NEXT'?nextMonthStart():month();
   await personalWalletService.createRecurringObligation({
    kind:form.kind as 'EXPENSE'|'DEBT',description:form.description,creditor_name:form.creditor_name,
    creditor_type:form.creditor_type as 'PERSON'|'COMPANY',category:form.category,
    amount:parseWalletMoney(form.amount,'valor mensal'),due_day:Number(form.due_day),origin_type:origin_type as 'ACCOUNT'|'CARD',
    origin_id,start_month:startMonth
   });
   await personalWalletService.generateRecurringObligations(startMonth,3);
   setOpen(false);setLateChoice('NEXT');setForm({kind:'EXPENSE',description:'',creditor_name:'',creditor_type:'COMPANY',category:'Moradia',amount:'',due_day:'10',origin:''});
  },'Recorrência cadastrada e próximos vencimentos gerados.');};
 useEffect(()=>{
   if(initialized.current || !items.some(x=>x.active))return;
   initialized.current=true;
   personalWalletService.generateRecurringObligations(month(),3)
     .then(n=>{if(n>0)onSaved().catch(()=>setError('Vencimentos criados; atualize a carteira para visualizar.'));})
     .catch(e=>setError(e instanceof Error?e.message:'Falha ao atualizar os vencimentos.'));
 },[items,onSaved]);
 useEffect(()=>{if(createRequest!==undefined)setOpen(true);},[createRequest]);
 const active=items.filter(x=>x.active);
 const monthly=active.reduce((sum,x)=>sum+Number(x.amount),0);
 return <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 space-y-3">
  <div className="flex items-center justify-between gap-2"><div><h3 className="flex items-center gap-2 text-sm font-bold text-white"><Repeat size={17} className="text-amber-300"/> Despesas recorrentes</h3><p className="text-xs text-slate-400">Vencimentos mensais sem débito automático</p></div>{showCreateButton && <button type="button" onClick={()=>setOpen(true)} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white"><Plus size={13} className="inline"/> Nova</button>}</div>
  <div className="flex items-center justify-between rounded-lg bg-slate-950 p-3 text-xs"><span className="text-slate-400">Compromissos mensais ativos</span><strong className="text-amber-300"><PrivateMoney value={formatMoney(monthly)} /></strong></div>
  <button type="button" disabled={busy||!active.length} onClick={()=>run(async()=>{await personalWalletService.generateRecurringObligations(month(),3);},'Vencimentos atualizados.')} className="w-full rounded-xl border border-blue-700 bg-blue-950/25 py-3 text-xs font-bold text-blue-200 disabled:opacity-40"><CalendarDays size={15} className="mr-1 inline"/> Gerar vencimentos dos próximos 3 meses</button>
  <p className="text-xs text-slate-400">A geração é idempotente: repetir a ação não duplica parcelas. A conta ou o cartão só será movimentado ao registrar o pagamento.</p>
  <div className="space-y-2">{items.map(item=><div key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-3"><div className="min-w-0"><strong className="block truncate text-sm text-slate-200">{item.description}</strong><p className="truncate text-xs text-slate-400">{item.creditor_name} · {item.kind==='EXPENSE'?'Despesa':'Dívida'} · dia {item.due_day}</p><strong className="text-xs text-amber-300"><PrivateMoney value={formatMoney(item.amount)} /></strong></div><button type="button" disabled={busy} aria-label={(item.active?'Pausar ':'Reativar ')+item.description} onClick={()=>run(()=>personalWalletService.setRecurringObligationActive(item.id,!item.active),item.active?'Recorrência pausada.':'Recorrência reativada.')} className="rounded-lg border border-slate-700 p-2 text-slate-300">{item.active?<PauseCircle size={19}/>:<PlayCircle size={19}/>}</button></div>)}</div>
  {notice&&<p role="status" className="text-xs text-emerald-300">{notice}</p>}
  {error&&<p role="alert" className="text-xs text-rose-300">{error}</p>}
  {open&&<Modal onClose={()=>setOpen(false)} title="Nova despesa ou dívida fixa" icon={<Repeat size={16}/>} size="lg" busy={busy}
   footer={<button type="submit" form="recurring-obligation-form" disabled={busy} className={modalPrimaryActionClass}><Check size={16}/>{busy?'Salvando...':'Salvar recorrência'}</button>}>
   <form id="recurring-obligation-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
    <div className="grid grid-cols-2 gap-3 sm:col-span-2">
     <div className="min-w-0 space-y-1 text-xs"><span className="block">Tipo</span><div className="cf-seg" role="group" aria-label="Tipo">{([['EXPENSE','Despesa fixa'],['DEBT','Dívida']] as const).map(([value,label])=><button key={value} type="button" data-active={form.kind===value} aria-pressed={form.kind===value} onClick={()=>update('kind',value)} className="cf-seg-tab flex-1">{label}</button>)}</div></div>
     <div className="min-w-0 space-y-1 text-xs"><span className="block">Credor</span><div className="cf-seg" role="group" aria-label="Credor">{([['PERSON','Pessoa'],['COMPANY','Empresa']] as const).map(([value,label])=><button key={value} type="button" data-active={form.creditor_type===value} aria-pressed={form.creditor_type===value} onClick={()=>update('creditor_type',value)} className="cf-seg-tab flex-1">{label}</button>)}</div></div>
    </div>
    <label className="text-xs">Descrição<input className={field} required maxLength={240} placeholder="Aluguel, internet, energia" value={form.description} onChange={e=>update('description',e.target.value)}/></label>
    <label className="text-xs">Nome do credor<input className={field} required maxLength={240} value={form.creditor_name} onChange={e=>update('creditor_name',e.target.value)}/></label>
    <CategoryPickerField value={form.category} onChange={value=>update('category',value)} className="sm:col-span-2" />
    <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-3 sm:col-span-2 sm:grid-cols-2">
     <label className="min-w-0 text-xs">Valor mensal (R$)<FinancialCalculatorInput className={field} required centsEntry value={form.amount} onChange={e=>update('amount',e.target.value)}/></label>
     <label className="min-w-0 text-xs">Vencimento (dia)<input className={field} required type="number" min="1" max="31" aria-label="Dia de vencimento" value={form.due_day} onChange={e=>update('due_day',e.target.value)}/></label>
    </div>
    <div className="space-y-1 text-xs sm:col-span-2"><span className="block">Origem do pagamento</span><SelectOptionList required ariaLabel="Origem do pagamento" value={form.origin} placeholder="Selecione" onChange={value=>update('origin',value)} options={walletOriginOptions({accounts,cards,accountValue:a=>'ACCOUNT:'+a.id,cardValue:c=>'CARD:'+c.id})}/></div>
    {dueDayAlreadyPassed(Number(form.due_day)) && <fieldset className="space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs sm:col-span-2">
     <legend className="px-1 font-semibold text-amber-200">O dia {String(dueDayThisMonth(Number(form.due_day))).padStart(2,'0')} deste mês já passou</legend>
     {([['NEXT','Começar no próximo mês'],['NOW','Lançar também o vencimento deste mês, em atraso']] as const).map(([value,label])=>
      <label key={value} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 ${lateChoice===value?'border-blue-500/70 bg-blue-500/10 text-white':'border-slate-700 text-slate-300'}`}>
       <input type="radio" name="late-start" className="accent-blue-500" checked={lateChoice===value} onChange={()=>setLateChoice(value)}/>{label}
      </label>)}
    </fieldset>}
    {error&&<p role="alert" className="text-xs text-rose-300 sm:col-span-2">{error}</p>}
   </form>
  </Modal>}
 </section>;
};
