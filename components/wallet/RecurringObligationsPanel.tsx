import React,{useState,useEffect,useRef} from 'react';
import {Repeat,Plus,Check,CalendarDays,PauseCircle,PlayCircle,Pencil,Trash2,Archive,ArchiveRestore,CalendarX2,Settings2} from 'lucide-react';
import {Modal,modalPrimaryActionClass} from '../ui/Modal';
import {GuardedCloseButton} from '../ui/unsavedChangesGuard';
import {AppIcon} from '../icons/AppIcons';
import {CommitmentCard} from './CommitmentCard';
import {CategoryPickerField} from './CategoryIconPicker';
import {personalWalletService,PersonalWalletAccount,PersonalWalletCard,WalletRecurringObligation,WalletRecurringIssue} from '../../services/personalWallet.service';
import {formatMoney} from '../../utils/formatters';
import {FinancialCalculatorInput} from '../forms/FinancialCalculatorInput';
import {PrivateMoney} from '../../contexts/FinancialPrivacyContext';
import {businessDateInManaus} from '../../utils/businessDate';
import {parseWalletMoney} from '../../features/wallet/utils/parseWalletMoney';
import {SelectOptionList} from '../ui/SelectOptionList';
import {walletOriginOptions} from './WalletAccountLogo';
import { serverErrorMessage } from '../../i18n';
import { MonthSelectPt } from '../ui/MonthSelectPt';

type Props={accounts:PersonalWalletAccount[];cards:PersonalWalletCard[];items:WalletRecurringObligation[];onSaved:()=>Promise<void>;showCreateButton?:boolean;createRequest?:number;visible?:boolean;compactHeader?:boolean;monthStatusById?:ReadonlyMap<string,'PAID'|'OPEN'|'OVERDUE'>};
const field='mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-sm text-white';
const month=()=>businessDateInManaus().slice(0,7)+'-01';
const monthLabel=(value:string)=>`${value.slice(5,7)}/${value.slice(0,4)}`;
const nextMonthStart=()=>{const [y,m]=businessDateInManaus().split('-').map(Number);return m===12?`${y+1}-01-01`:`${y}-${String(m+1).padStart(2,'0')}-01`;};
/** Dia de vencimento efetivo neste mês (dia 31 em mês de 30 dias vence no último dia). */
const dueDayThisMonth=(dueDay:number)=>{const [y,m]=businessDateInManaus().split('-').map(Number);return Math.min(dueDay,new Date(Date.UTC(y,m,0)).getUTCDate());};
/** O vencimento deste mês já passou? Hoje ainda não conta como atraso. */
export const dueDayAlreadyPassed=(dueDay:number,today:string=businessDateInManaus())=>{
 if(!Number.isInteger(dueDay)||dueDay<1||dueDay>31)return false;
 const [y,m,d]=today.split('-').map(Number);
 return Math.min(dueDay,new Date(Date.UTC(y,m,0)).getUTCDate())<d;
};
export const RecurringObligationsPanel:React.FC<Props>=({accounts,cards,items,onSaved,showCreateButton=true,createRequest,visible=true,compactHeader=false,monthStatusById})=>{
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const initialized=useRef(false);
 const [lateChoice,setLateChoice]=useState<'NEXT'|'NOW'>('NEXT');
 const [editingId,setEditingId]=useState<string|null>(null),[manageId,setManageId]=useState<string|null>(null);
 const [confirmDelete,setConfirmDelete]=useState(false),[endingOpen,setEndingOpen]=useState(false),[endMonthDraft,setEndMonthDraft]=useState(''),[showArchived,setShowArchived]=useState(false);
 const [issues,setIssues]=useState<WalletRecurringIssue[]>([]),[issuesLoading,setIssuesLoading]=useState(false);
 const [form,setForm]=useState({kind:'EXPENSE',description:'',creditor_name:'',creditor_type:'COMPANY',category:'Moradia',amount:'',due_day:'10',origin:''});
 const update=(key:keyof typeof form,value:string)=>setForm(old=>({...old,[key]:value}));
 const run=async(action:()=>Promise<unknown>,msg:string)=>{if(busy)return;setBusy(true);setError('');setNotice('');try{await action();await onSaved();setNotice(msg);}catch(e){setError(serverErrorMessage(e, 'Não foi possível concluir'));}finally{setBusy(false);}};
 const emptyForm={kind:'EXPENSE',description:'',creditor_name:'',creditor_type:'COMPANY',category:'Moradia',amount:'',due_day:'10',origin:''};
 const closeForm=()=>{setOpen(false);setEditingId(null);setLateChoice('NEXT');setForm(emptyForm);};
 const startEdit=(item:WalletRecurringObligation)=>{
  setForm({kind:item.kind,description:item.description,creditor_name:item.creditor_name,creditor_type:item.creditor_type,category:item.category,
   amount:Number(item.amount).toFixed(2).replace('.',','),due_day:String(item.due_day),origin:`${item.origin_type}:${item.origin_type==='ACCOUNT'?item.origin_account_id:item.origin_card_id}`});
  setEditingId(item.id);setManageId(null);setOpen(true);
 };
 const submit=async(e:React.FormEvent)=>{e.preventDefault();const [origin_type,origin_id]=form.origin.split(':');await run(async()=>{
   if(!origin_id || !['ACCOUNT','CARD'].includes(origin_type))throw new Error('Escolha a origem do pagamento.');
   if(editingId){
    await personalWalletService.updateRecurringObligation(editingId,{description:form.description,creditor_name:form.creditor_name,
     creditor_type:form.creditor_type as 'PERSON'|'COMPANY',category:form.category,amount:parseWalletMoney(form.amount,'valor mensal'),
     due_day:Number(form.due_day),origin_type:origin_type as 'ACCOUNT'|'CARD',origin_id});
    closeForm();
    return;
   }
   // Dia já passado: por padrão a recorrência começa no mês seguinte; só lança em atraso se a pessoa escolher.
   const startMonth=dueDayAlreadyPassed(Number(form.due_day))&&lateChoice==='NEXT'?nextMonthStart():month();
   await personalWalletService.createRecurringObligation({
    kind:form.kind as 'EXPENSE'|'DEBT',description:form.description,creditor_name:form.creditor_name,
    creditor_type:form.creditor_type as 'PERSON'|'COMPANY',category:form.category,
    amount:parseWalletMoney(form.amount,'valor mensal'),due_day:Number(form.due_day),origin_type:origin_type as 'ACCOUNT'|'CARD',
    origin_id,start_month:startMonth
   });
   await personalWalletService.generateRecurringObligations(startMonth,3);
   closeForm();
  },editingId?'Recorrência atualizada, inclusive os vencimentos futuros ainda sem pagamento.':'Recorrência cadastrada e próximos vencimentos gerados.');};
 useEffect(()=>{
   if(initialized.current || !items.some(x=>x.active))return;
   initialized.current=true;
   personalWalletService.generateRecurringObligations(month(),3)
     .then(n=>{if(n>0)onSaved().catch(()=>setError('Vencimentos criados; atualize a carteira para visualizar.'));})
     .catch(e=>setError(serverErrorMessage(e, 'Falha ao atualizar os vencimentos.')));
 },[items,onSaved]);
 useEffect(()=>{if(createRequest!==undefined)setOpen(true);},[createRequest]);
 const visibleItems=items.filter(x=>!x.archived_at||showArchived);
 const archivedItems=items.filter(x=>x.archived_at);
 const managed=items.find(x=>x.id===manageId)||null;
 const openManage=(id:string,{confirmDelete=false}:{confirmDelete?:boolean}={})=>{setManageId(id);setConfirmDelete(confirmDelete);setEndingOpen(false);setEndMonthDraft('');setIssues([]);setIssuesLoading(true);
  personalWalletService.listRecurringObligationIssues(id).then(setIssues).catch(e=>setError(serverErrorMessage(e, 'Não foi possível listar os vencimentos.'))).finally(()=>setIssuesLoading(false));};
 const reloadIssues=(id:string)=>personalWalletService.listRecurringObligationIssues(id).then(setIssues);
 // Mantém a geração inicial mesmo quando outra aba de Compromissos está aberta.
 if(!visible)return null;
 const currentMonth=month();
 const active=items.filter(x=>x.active&&!x.archived_at&&(!x.end_month||x.end_month>=currentMonth));
 const monthly=active.reduce((sum,x)=>sum+Number(x.amount),0);
 return <section className="space-y-3">
  {!compactHeader && <div className="flex items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-sm font-bold text-white"><Repeat size={17} className="text-amber-300"/> Despesas recorrentes</h3>{showCreateButton && <button type="button" onClick={()=>setOpen(true)} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white"><Plus size={13} className="inline"/> Nova</button>}</div>}
  {compactHeader ? (
   <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-slate-400">
    <span>Modelos mensais ativos</span>
    <div className="flex items-center gap-2">
     <button type="button" disabled={busy||!active.length} aria-label="Gerar vencimentos dos próximos 3 meses" title="Gerar vencimentos dos próximos 3 meses" onClick={()=>run(async()=>{await personalWalletService.generateRecurringObligations(month(),3);},'Vencimentos atualizados.')} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 text-xs font-semibold text-blue-300 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-40"><CalendarDays size={15} aria-hidden="true"/><span>Gerar 3 meses</span></button>
     <button type="button" onClick={()=>setOpen(true)} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-amber-600/90 px-2.5 text-xs font-bold text-white hover:bg-amber-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"><Plus size={14} aria-hidden="true"/><span>Nova recorrência</span></button>
    </div>
   </div>
  ) : (
   <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs sm:text-sm">
    <div className="min-w-0 truncate text-slate-300">Compromissos mensais ativos <strong className="font-bold tabular-nums text-amber-300"><PrivateMoney value={formatMoney(monthly)} /></strong></div>
    <button type="button" disabled={busy||!active.length} aria-label="Gerar vencimentos dos próximos 3 meses" title="Gerar vencimentos dos próximos 3 meses" onClick={()=>run(async()=>{await personalWalletService.generateRecurringObligations(month(),3);},'Vencimentos atualizados.')} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-blue-300 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-40"><CalendarDays size={17} aria-hidden="true"/></button>
   </div>
  )}
  <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">{visibleItems.map(item=>{
   const ended=Boolean(item.end_month)&&item.end_month!<currentMonth;
   const badge=item.archived_at?'Arquivada':ended?`Encerrada em ${monthLabel(item.end_month!)}`:item.end_month?`Termina em ${monthLabel(item.end_month)}`:!item.active?'Pausada':null;
   const monthStatus=monthStatusById?.get(item.id);
   const statusPill=monthStatus==='PAID'
    ?<span className="inline-flex rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">Pago no mês</span>
    :monthStatus==='OVERDUE'
     ?<span className="inline-flex rounded-md border border-rose-500/35 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200">Em atraso</span>
     :monthStatus==='OPEN'
      ?<span className="inline-flex rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">Em aberto</span>
      :null;
   return <CommitmentCard key={item.id}
    creditor={item.creditor_name} description={item.description} creditorType={item.creditor_type}
    secondary={<><span className={`inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${badge?'border-slate-700 bg-slate-950 text-slate-300':'border-amber-500/30 bg-amber-500/10 text-amber-300'}`}>{badge||'Recorrente'}</span>{statusPill}</>}
    amountClass={monthStatus==='PAID'?'text-emerald-300':monthStatus==='OVERDUE'?'text-rose-300':'text-amber-300'} amount={<PrivateMoney value={formatMoney(item.amount)} />}
    detail={<>{item.kind==='EXPENSE'?'Despesa':'Dívida'} · dia {item.due_day}</>}
    edit={{label:'Editar recorrência',disabled:busy,onClick:()=>startEdit(item)}}
    remove={{label:'Excluir recorrência',disabled:busy,onClick:()=>openManage(item.id, { confirmDelete: true })}}
    primary={{kind:'manage',label:'Gerenciar '+item.description,disabled:busy,onClick:()=>openManage(item.id)}}
   />;})}
   {archivedItems.length>0&&<button type="button" aria-expanded={showArchived} onClick={()=>setShowArchived(value=>!value)} className="w-full rounded-lg border border-dashed border-slate-700 py-2 text-xs font-semibold text-slate-400 lg:col-span-2">{showArchived?'Ocultar arquivadas':`Arquivadas (${archivedItems.length})`}</button>}</div>
  {notice&&<p role="status" className="text-xs text-emerald-300">{notice}</p>}
  {error&&<p role="alert" className="text-xs text-rose-300">{error}</p>}
  {open&&<Modal onClose={closeForm} guardUnsavedChanges guardResetKey={editingId || 'new'} title={editingId?'Editar despesa ou dívida fixa':'Nova despesa ou dívida fixa'} icon={<AppIcon name="calendar" size={18}/>} size="lg" busy={busy}
   footer={<button type="submit" form="recurring-obligation-form" disabled={busy} className={modalPrimaryActionClass}><Check size={16}/>{busy?'Salvando...':editingId?'Salvar alterações':'Salvar recorrência'}</button>}>
   <form id="recurring-obligation-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
    <div className="grid grid-cols-2 gap-3 sm:col-span-2">
     {!editingId?<div className="min-w-0 space-y-1 text-xs"><span className="block">Tipo</span><div className="cf-seg" role="group" aria-label="Tipo">{([['EXPENSE','Despesa fixa'],['DEBT','Dívida']] as const).map(([value,label])=><button key={value} type="button" data-active={form.kind===value} aria-pressed={form.kind===value} onClick={()=>update('kind',value)} className="cf-seg-tab flex-1">{label}</button>)}</div></div>:<div/>}<div className="min-w-0 space-y-1 text-xs"><span className="block">Credor</span><div className="cf-seg" role="group" aria-label="Credor">{([['PERSON','Pessoa'],['COMPANY','Empresa']] as const).map(([value,label])=><button key={value} type="button" data-active={form.creditor_type===value} aria-pressed={form.creditor_type===value} onClick={()=>update('creditor_type',value)} className="cf-seg-tab flex-1">{label}</button>)}</div></div>
    </div>
    <label className="text-xs">Descrição<input className={field} required maxLength={240} placeholder="Aluguel, internet, energia" value={form.description} onChange={e=>update('description',e.target.value)}/></label>
    <label className="text-xs">Nome do credor<input className={field} required maxLength={240} value={form.creditor_name} onChange={e=>update('creditor_name',e.target.value)}/></label>
    <CategoryPickerField value={form.category} onChange={value=>update('category',value)} className="sm:col-span-2" />
    <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-3 sm:col-span-2 sm:grid-cols-2">
     <label className="min-w-0 text-xs">Valor mensal (R$)<FinancialCalculatorInput className={field} required centsEntry value={form.amount} onChange={e=>update('amount',e.target.value)}/></label>
     <label className="min-w-0 text-xs">Vencimento (dia)<input className={field} required type="number" min="1" max="31" aria-label="Dia de vencimento" value={form.due_day} onChange={e=>update('due_day',e.target.value)}/></label>
    </div>
    <div className="space-y-1 text-xs sm:col-span-2"><span className="block">Origem do pagamento</span><SelectOptionList required ariaLabel="Origem do pagamento" value={form.origin} placeholder="Selecione" onChange={value=>update('origin',value)} options={walletOriginOptions({accounts,cards,accountValue:a=>'ACCOUNT:'+a.id,cardValue:c=>'CARD:'+c.id})}/></div>
    {!editingId && dueDayAlreadyPassed(Number(form.due_day)) && <fieldset className="space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs sm:col-span-2">
     <legend className="px-1 font-semibold text-amber-200">O dia {String(dueDayThisMonth(Number(form.due_day))).padStart(2,'0')} deste mês já passou</legend>
     {([['NEXT','Começar no próximo mês'],['NOW','Lançar também o vencimento deste mês, em atraso']] as const).map(([value,label])=>
      <label key={value} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 ${lateChoice===value?'border-blue-500/70 bg-blue-500/10 text-white':'border-slate-700 text-slate-300'}`}>
       <input type="radio" name="late-start" className="accent-blue-500" checked={lateChoice===value} onChange={()=>setLateChoice(value)}/>{label}
      </label>)}
    </fieldset>}
    {error&&<p role="alert" className="text-xs text-rose-300 sm:col-span-2">{error}</p>}
   </form>
  </Modal>}
  {managed&&<Modal compact guardUnsavedChanges guardResetKey={managed.id} onClose={()=>setManageId(null)} title={managed.description} subtitle={`${managed.creditor_name} · dia ${managed.due_day}`} icon={<Settings2 size={16}/>} busy={busy} footerMode="custom"
   footer={<GuardedCloseButton className="min-h-11 rounded-xl border border-slate-700 px-4 text-sm font-semibold text-slate-200">Fechar</GuardedCloseButton>}>
   <div className="grid gap-2">
    <button type="button" disabled={busy} onClick={()=>startEdit(managed)} className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 px-3 text-left text-sm font-semibold text-white"><Pencil size={17} className="text-blue-300"/>Editar valor, dia, credor ou origem</button>
    <button type="button" disabled={busy||Boolean(managed.archived_at)} onClick={()=>run(()=>personalWalletService.setRecurringObligationActive(managed.id,!managed.active),managed.active?'Recorrência pausada.':'Recorrência reativada.')} className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 px-3 text-left text-sm font-semibold text-white disabled:opacity-50">{managed.active?<PauseCircle size={17} className="text-amber-300"/>:<PlayCircle size={17} className="text-emerald-300"/>}{managed.active?'Pausar (não gera novos vencimentos)':'Reativar'}</button>
    <button type="button" disabled={busy} onClick={()=>setEndingOpen(value=>!value)} aria-expanded={endingOpen} className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 px-3 text-left text-sm font-semibold text-white"><CalendarX2 size={17} className="text-rose-300"/>{managed.end_month?`Encerrar serviço (hoje: até ${monthLabel(managed.end_month)})`:'Encerrar serviço'}</button>
    {endingOpen&&<div className="space-y-2 rounded-xl border border-slate-700 bg-slate-950/60 p-3 text-xs">
     <label className="block">Último mês a cobrar<MonthSelectPt ariaLabel="Último mês a cobrar" className={field} value={endMonthDraft} min={month().slice(0,7)} onChange={setEndMonthDraft}/></label>
     {!endMonthDraft&&<p role="status" data-modal-disabled-reason className="text-xs font-medium text-amber-200">Informe o último mês a cobrar para encerrar.</p>}
     <div className="flex gap-2"><button type="button" disabled={busy||!endMonthDraft} onClick={()=>run(async()=>{const removed=await personalWalletService.endRecurringObligation(managed.id,endMonthDraft+'-01');setEndingOpen(false);await reloadIssues(managed.id);if(removed>=0)setNotice(removed>0?`Serviço encerrado; ${removed} vencimento(s) futuro(s) sem pagamento removido(s).`:'Serviço encerrado.');},'')} className="flex-1 rounded-lg bg-rose-600 px-3 py-2 font-bold text-white disabled:opacity-50">Encerrar</button>
     {managed.end_month&&<button type="button" disabled={busy} onClick={()=>run(async()=>{await personalWalletService.endRecurringObligation(managed.id,null);setEndingOpen(false);},'Serviço reaberto.')} className="rounded-lg border border-slate-600 px-3 py-2 font-semibold text-slate-200">Reabrir</button>}</div></div>}
    <button type="button" disabled={busy} onClick={()=>run(async()=>{await personalWalletService.archiveRecurringObligation(managed.id,!managed.archived_at);setManageId(null);},managed.archived_at?'Recorrência desarquivada.':'Recorrência arquivada.')} className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 px-3 text-left text-sm font-semibold text-white">{managed.archived_at?<ArchiveRestore size={17} className="text-emerald-300"/>:<Archive size={17} className="text-slate-300"/>}{managed.archived_at?'Desarquivar':'Arquivar (pausa e esconde da lista)'}</button>
    {!confirmDelete?<button type="button" disabled={busy} onClick={()=>setConfirmDelete(true)} className="flex min-h-12 items-center gap-3 rounded-xl border border-rose-500/40 bg-rose-500/5 px-3 text-left text-sm font-semibold text-rose-200"><Trash2 size={17}/>Excluir</button>
     :<div role="alertdialog" className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-100"><p>Excluir <strong>{managed.description}</strong> e os vencimentos sem pagamento? Se houver pagamento registrado, o app recusa e você pode arquivar ou encerrar.</p>
      <div className="flex gap-2"><button type="button" disabled={busy} onClick={()=>run(async()=>{await personalWalletService.deleteRecurringObligation(managed.id);setManageId(null);},'Recorrência excluída.')} className="flex-1 rounded-lg bg-rose-600 px-3 py-2 font-bold text-white">Excluir definitivamente</button><button type="button" onClick={()=>setConfirmDelete(false)} className="rounded-lg border border-slate-600 px-3 py-2 font-semibold text-slate-200">Voltar</button></div></div>}
   </div>
   <div className="mt-4 space-y-1.5"><h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Vencimentos</h4>
    {issuesLoading?<p className="text-xs text-slate-400">Carregando…</p>:issues.length===0?<p className="text-xs text-slate-400">Nenhum vencimento gerado ainda.</p>:issues.map(issue=>{
     const canceled=issue.status==='CANCELED';
     const dueLabel=issue.due_date?issue.due_date.split('-').reverse().join('/'):monthLabel(issue.reference_month);
     const late=!canceled&&!issue.paid&&issue.due_date!==null&&issue.due_date<businessDateInManaus();
     return <div key={issue.payable_id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"><span className={canceled?'text-slate-500 line-through':'text-slate-200'}>{dueLabel}</span>
      <span className="flex items-center gap-2"><span className={late?'text-rose-300':'text-slate-400'}>{canceled?'Removido':issue.paid?'Pago':late?'Em atraso':'Pendente'}</span>
      {!canceled&&!issue.paid&&<button type="button" disabled={busy} aria-label={`Remover vencimento de ${dueLabel}`} onClick={()=>run(async()=>{await personalWalletService.skipRecurringIssue(managed.id,issue.reference_month);await reloadIssues(managed.id);},'Vencimento removido.')} className="rounded-md border border-slate-600 px-2 py-1 font-semibold text-slate-200 hover:bg-slate-800">Remover</button>}</span></div>;})}
   </div>
  </Modal>}
 </section>;
};
