import { PrivateMoney, useFinancialPrivacy } from '../../contexts/FinancialPrivacyContext';
import React,{useEffect,useMemo,useState,useRef} from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { WalletRecurringObligation } from '../../services/personalWallet.service';
import {FileUp,Plus,X,Undo2} from 'lucide-react';
import {CommitmentCard} from './CommitmentCard';
import {personalWalletService,PersonalWalletAccount,PersonalWalletCard,PersonalWalletPayable,PersonalWalletPayablePayment,PersonalWalletPayablePaymentSource} from '../../services/personalWallet.service';
import {formatMoney} from '../../utils/formatters';
import {generateUUID} from '../../utils/generators';
import {derivePayableStatus,summarizePayables} from './payablesDomain';
import {splitPayablesByRadar,PAYABLE_RADAR_DAYS} from '../../features/wallet/domain/payableRadar';
import {businessDateInManaus as radarToday} from '../../utils/businessDate';
import {FinancialCalculatorInput} from '../forms/FinancialCalculatorInput';
import {parseWalletMoney} from '../../features/wallet/utils/parseWalletMoney';
import {SelectOptionList} from '../ui/SelectOptionList';
import {FormErrorSummary} from '../forms/FieldError';
import {walletOriginOptions} from './WalletAccountLogo';
import {Modal,modalPrimaryActionClass} from '../ui/Modal';
import {CategoryPickerField} from './CategoryIconPicker';
import {UnsavedChangesConfirm,useBackdropCloseHandlers,useGuardedSheetClose,useUnsavedCloseGuard} from '../ui/unsavedChangesGuard';
import { serverErrorMessage } from '../../i18n';
type Props={
 payables:PersonalWalletPayable[];accounts:PersonalWalletAccount[];cards:PersonalWalletCard[];
 recurringObligationsByPayable?:ReadonlyMap<string,WalletRecurringObligation>;
 recurringTabSearch?:string;
 payments?:PersonalWalletPayablePayment[]; paymentSources?:PersonalWalletPayablePaymentSource[];
 onReversePayment?:(paymentId:string)=>Promise<void>;
 onRevise?:(input: {payableId:string; action:'EDIT'|'CANCEL'; expectedUpdatedAt:string; requestId:string; patch?: {creditor_name:string; description:string; category:string; total_amount:number; due_date:string|null}})=>Promise<void>;
 highlightedPayableId?:string|null; saving:boolean;onCreate?:()=>void;showCreateButton?:boolean;onPay:(input:{
 payableId:string;accountId:string|null;cardId:string|null;amount:number;receipt:File|null;requestId:string;paymentDate?:string;
 split?: {sources:Array<{kind:'ACCOUNT'|'CARD';id:string;amount:number;interestRate:number}>};
 })=>Promise<void>;
 onSchedulePayable?:(input:{
  payableId:string;accountId:string;amount:number;expectedDate:string;description:string;category:string;requestId:string;
 })=>Promise<void>;
};
type PaymentSource={kind:'ACCOUNT'|'CARD';id:string;amount:string;interestRate:string};
export const WalletPayablesPanel:React.FC<Props>=({payables,accounts,cards,saving,onCreate,showCreateButton=true,onPay,onSchedulePayable,highlightedPayableId,payments=[],paymentSources=[],onReversePayment,onRevise,recurringObligationsByPayable,recurringTabSearch})=>{
 const hideFinancialValues = useFinancialPrivacy();
 const summary=useMemo(()=>summarizePayables(payables),[payables]);
 const [listMode,setListMode]=useState<'open'|'history'>('open');
 const activePayables=useMemo(()=>payables.filter(p=>!['PAID','CANCELED'].includes(derivePayableStatus(p))),[payables]);
 const historicalPayables=useMemo(()=>payables.filter(p=>['PAID','CANCELED'].includes(derivePayableStatus(p)))
   .sort((a,b)=>String(b.paid_at||b.due_date||'').localeCompare(String(a.paid_at||a.due_date||''))),[payables]);
 const [showUpcoming,setShowUpcoming]=useState(false);
 const radarSplit=useMemo(()=>splitPayablesByRadar(activePayables,radarToday()),[activePayables]);
 const visiblePayables=listMode==='open'?(showUpcoming?[...radarSplit.radar,...radarSplit.upcoming]:radarSplit.radar):historicalPayables;
 const hasUpcoming=listMode==='open'&&radarSplit.upcoming.length>0;
 const emptyMessage=visiblePayables.length===0
  ?listMode==='history'?'Nenhum compromisso liquidado ou cancelado no histórico.'
   :hasUpcoming?`Nada vence nos próximos ${PAYABLE_RADAR_DAYS} dias.`:'Nenhuma conta a pagar em aberto.'
  :null;
 const highlightedRef=useRef<HTMLElement|null>(null);
 const targetPayable=payables.find(p=>p.id===highlightedPayableId);
 const targetStatus=targetPayable?derivePayableStatus(targetPayable):null;
 useEffect(()=>{
  if(!targetStatus)return;
  setListMode(['PAID','CANCELED'].includes(targetStatus)?'history':'open');
  setShowUpcoming(true);
 },[highlightedPayableId,targetStatus]);
 useEffect(()=>{
  if(!highlightedPayableId||!highlightedRef.current)return;
  const frame=requestAnimationFrame(()=>highlightedRef.current?.scrollIntoView({block:'center',behavior:'auto'}));
  return()=>cancelAnimationFrame(frame);
 },[highlightedPayableId,listMode,showUpcoming,targetStatus]);
 const [historyPayableId,setHistoryPayableId]=useState<string|null>(null);
 const [reversePaymentId,setReversePaymentId]=useState<string|null>(null);
 const [historyBusy,setHistoryBusy]=useState(false);
 const [historyError,setHistoryError]=useState('');
 const [historySuccess,setHistorySuccess]=useState('');
 const historyLock=useRef(false);
 const historyPayable=payables.find(p=>p.id===historyPayableId);
 const historyPayments=payments.filter(p=>p.payable_id===historyPayableId);
 const openHistory=(id:string)=>{setHistoryPayableId(id);setReversePaymentId(null);setHistoryError('');setHistorySuccess('');};
 const confirmReversePayment=async()=>{
  if(!reversePaymentId||!historyPayable||!onReversePayment||historyLock.current||saving||
   !historyPayments.some(p=>p.id===reversePaymentId&&!p.reversed_at))return;
  historyLock.current=true;setHistoryBusy(true);setHistoryError('');setHistorySuccess('');
  try{await onReversePayment(reversePaymentId);setReversePaymentId(null);setHistorySuccess('Pagamento estornado.');}
  catch(cause){setHistoryError(serverErrorMessage(cause, 'Não foi possível confirmar o estorno.'));}
  finally{historyLock.current=false;setHistoryBusy(false);}
 };
 const revisionSupported=Boolean(onRevise);
 const [revisionAvailable,setRevisionAvailable]=useState(false);
 useEffect(()=>{
  let active=true;
  setRevisionAvailable(false);
  if(revisionSupported){
   void personalWalletService.payableRevisionAvailable()
    .then(available=>{if(active)setRevisionAvailable(available);})
    .catch(()=>{if(active)setRevisionAvailable(false);});
  }
  return()=>{active=false;};
 },[revisionSupported]);
 const [revision,setRevision]=useState<{payable:PersonalWalletPayable;action:'EDIT'|'CANCEL';requestId:string}|null>(null);
 const [editForm,setEditForm]=useState({creditor_name:'',description:'',category:'Outros',total_amount:'',due_date:''});
 const [revisionBusy,setRevisionBusy]=useState(false);
 const [revisionError,setRevisionError]=useState('');
 const revisionLock=useRef(false);
 const beginRevision=(p:PersonalWalletPayable,action:'EDIT'|'CANCEL')=>{
  if(!onRevise||!revisionAvailable||!p.updated_at)return;
  setRevision({payable:p,action,requestId:generateUUID()});setRevisionError('');
  setEditForm({creditor_name:p.creditor_name,description:p.description,category:p.category||'Outros',total_amount:String(p.total_amount),due_date:p.due_date?.slice(0,10)||''});
 };
 const closeRevision=()=>{if(!revisionLock.current){setRevision(null);setRevisionError('');}};
 const submitRevision=async(event:React.FormEvent)=>{
  event.preventDefault();if(!revision||!onRevise||!revisionAvailable||revisionLock.current||saving)return;
  revisionLock.current=true;setRevisionBusy(true);setRevisionError('');
  try{
   const p=revision.payable;
   if(!p.updated_at)throw new Error('Atualize a página antes de modificar a dívida.');
   const patch=revision.action==='EDIT'?{...editForm,total_amount:parseWalletMoney(editForm.total_amount,'valor do compromisso'),due_date:editForm.due_date||null}:undefined;
   if(patch&&(!Number.isFinite(patch.total_amount)||patch.total_amount<=Number(p.total_amount)-Number(p.outstanding_balance)))throw new Error('O novo total deve ser maior que o valor já pago.');
   await onRevise({payableId:p.id,action:revision.action,expectedUpdatedAt:p.updated_at,requestId:revision.requestId,patch});
   setRevision(null);
  }catch(cause){setRevisionError(serverErrorMessage(cause, 'Não foi possível confirmar a alteração.'));}
  finally{revisionLock.current=false;setRevisionBusy(false);}
 };
 const [selected,setSelected]=useState<PersonalWalletPayable|null>(null);
 const [value,setValue]=useState('');
 const [paymentDate,setPaymentDate]=useState(()=>radarToday());
 const [source,setSource]=useState('');
 const [accountSource,setAccountSource]=useState('');
 const [cardSource,setCardSource]=useState('');
 const [splitMode,setSplitMode]=useState(false);
 const [accountAmount,setAccountAmount]=useState('');
 const [cardAmount,setCardAmount]=useState('');
 const [cardInterestRate,setCardInterestRate]=useState('');
 const [paymentTotal,setPaymentTotal]=useState('');
 const [splitSources,setSplitSources]=useState<PaymentSource[]>([]);
 const [receipt,setReceipt]=useState<File|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const request=useRef(generateUUID());
 const activateSplit=(checked:boolean)=>{
  setSplitMode(checked);setError('');
  if (!checked || !selected) return;
  setPaymentTotal(Number(selected.outstanding_balance).toFixed(2));
  const preferred=accountSource.replace(/^account:/,'') || accounts[0]?.id || '';
  const account=accounts.find(item=>item.id===preferred);
  const accountPart=Math.min(Number(selected.outstanding_balance),Math.max(0,Number(account?.balance || 0)));
  const cardPart=Math.max(0,Number(selected.outstanding_balance)-accountPart);
  setSplitSources([{kind:'ACCOUNT',id:preferred,amount:accountPart.toFixed(2),interestRate:''},{kind:'CARD',id:cardSource.replace(/^card:/,'') || cards.find(c=>c.status==='ACTIVE')?.id || '',amount:cardPart.toFixed(2),interestRate:''}]);
 };
 const changeAccountPart=(next:string)=>{
  setAccountAmount(next);
  if (!selected) return;
  try { setCardAmount(Math.max(0,Number(selected.outstanding_balance)-parseWalletMoney(next || '0')).toFixed(2)); } catch { setCardAmount(''); }
 };
 const splitDistributed=splitSources.reduce((sum,line)=>{try{return sum+parseWalletMoney(line.amount||'0');}catch{return sum;}},0);
 const splitRemaining=Math.max(0,parseWalletMoney(paymentTotal||'0')-splitDistributed);
 const todayDate=radarToday();
 const isFutureDate=Boolean(paymentDate&&paymentDate>todayDate);
 const isPastDate=Boolean(paymentDate&&paymentDate<todayDate);
 const reset=()=>{setSelected(null);setValue('');setPaymentDate(radarToday());setSource('');setAccountSource('');setCardSource('');setSplitMode(false);setAccountAmount('');setCardAmount('');setCardInterestRate('');setPaymentTotal('');setSplitSources([]);setReceipt(null);setError('');request.current=generateUUID();};
 const payGuard=useUnsavedCloseGuard({enabled:Boolean(selected),busy:busy||saving,resetKey:selected?.id});
 const requestPayClose=useGuardedSheetClose(payGuard,reset,Boolean(selected));
 const payBackdropHandlers=useBackdropCloseHandlers(requestPayClose);
 const start=(p:PersonalWalletPayable)=>{
  setSelected(p);setValue(String(p.outstanding_balance));setPaymentDate(radarToday());setPaymentTotal(String(p.outstanding_balance));setAccountAmount('');setCardAmount('');setCardInterestRate('');setAccountSource(p.origin_type==='ACCOUNT'&&p.origin_account_id?'account:'+p.origin_account_id:'');setCardSource(p.origin_type==='CARD'&&p.origin_card_id?'card:'+p.origin_card_id:'');setSplitSources([{kind:'ACCOUNT',id:p.origin_account_id||'',amount:'',interestRate:''},{kind:'CARD',id:p.origin_card_id||'',amount:'',interestRate:''}]);setSplitMode(false);setError('');
  request.current=generateUUID();
  setSource(p.origin_type==='ACCOUNT'&&p.origin_account_id?'account:'+p.origin_account_id:
            p.origin_type==='CARD'&&p.origin_card_id?'card:'+p.origin_card_id:'');
 };
 const submit=async(event:React.FormEvent)=>{
  event.preventDefault();if(!selected||busy||saving)return;
  const [kind,id]=source.split(':');
  if (!paymentDate) { setError('Informe a data do pagamento.'); return; }
  if (isFutureDate) {
   if (!onSchedulePayable) { setError('Agendamento de pagamento indisponível nesta tela.'); return; }
   if (splitMode || kind !== 'account' || !id) { setError('Para agendar um pagamento futuro, escolha uma conta bancária (sem dividir e sem cartão).'); return; }
   const amount = parseWalletMoney(value);
   if (!Number.isFinite(amount) || amount <= 0 || amount > selected.outstanding_balance) { setError('Valor inválido.'); return; }
   setBusy(true); setError('');
   try {
    await onSchedulePayable({
     payableId: selected.id,
     accountId: id,
     amount,
     expectedDate: paymentDate,
     description: `Pagamento agendado: ${selected.creditor_name}`.slice(0, 240),
     category: selected.category || 'Contas a pagar',
     requestId: request.current,
    });
    reset();
   } catch (reason) {
    setError(serverErrorMessage(reason, 'Falha ao agendar pagamento.'));
   } finally { setBusy(false); }
   return;
  }
  if (!splitMode && (!id||(kind!=='account'&&kind!=='card'))){setError('Escolha uma conta ou cartão para realizar o pagamento.');return;}
  const amount=splitMode ? parseWalletMoney(paymentTotal || '0') : parseWalletMoney(value);
  if(!Number.isFinite(amount)||amount<=0||amount>selected.outstanding_balance){setError('Valor inválido.');return;}
  const split = splitMode ? splitSources.map(item => ({kind:item.kind,id:item.id,amount:parseWalletMoney(item.amount || '0'),interestRate:Number(String(item.interestRate || '0').replace(',','.'))})).filter(item => item.amount > 0) : undefined;
  if (splitMode && (!split?.length || Math.abs(split.reduce((sum,item)=>sum+item.amount,0)-amount)>0.009)) { setError('Distribua exatamente o total entre as fontes.'); return; }
  if (splitMode && split?.some(item=>!item.id || !Number.isFinite(item.interestRate) || item.interestRate<0 || item.interestRate>100)) { setError('Confira as fontes e as taxas informadas.'); return; }
  setBusy(true);setError('');
  try{
   await onPay({payableId:selected.id,accountId:splitMode ? null : (kind==='account'?id:null),cardId:splitMode ? null : (kind==='card'?id:null),amount,receipt,requestId:request.current,paymentDate,split: split ? {sources:split} : undefined});
   reset();
  }catch(reason){setError(serverErrorMessage(reason, 'Falha ao registrar pagamento.'));}
  finally{setBusy(false);}
 };
 return <div className="space-y-2">
  {showCreateButton && <div className="flex justify-end"><button type="button" onClick={onCreate} className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-rose-300"><Plus size={14}/>Nova</button></div>}
  <div className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-center text-xs text-slate-300 sm:text-sm">
    <span>Passivo aberto <strong className="font-bold tabular-nums text-white"><PrivateMoney value={formatMoney(summary.total)} /></strong></span>
    <span aria-hidden="true" className="mx-1.5 text-slate-500">·</span>
    <span>Vencido <strong className={`font-bold tabular-nums ${summary.overdue > 0 && !hideFinancialValues ? 'text-rose-300' : 'text-white'}`}><PrivateMoney value={formatMoney(summary.overdue)} /></strong></span>
  </div>
  <div role="group" aria-label="Situação das contas a pagar" className="flex gap-2">
    <button type="button" onClick={()=>setListMode('open')} aria-pressed={listMode==='open'}
      className={'min-h-10 rounded-lg border px-3 text-xs font-semibold '+(listMode==='open'?'border-blue-500 bg-blue-950/40 text-blue-200':'border-slate-700 text-slate-300')}>
      Em aberto ({activePayables.length})
    </button>
    <button type="button" onClick={()=>setListMode('history')} aria-pressed={listMode==='history'}
      className={'min-h-10 rounded-lg border px-3 text-xs font-semibold '+(listMode==='history'?'border-emerald-500 bg-emerald-950/30 text-emerald-200':'border-slate-700 text-slate-300')}>
      Histórico ({historicalPayables.length})
    </button>
  </div>
  {highlightedPayableId&&!targetPayable&&<p role="status" className="text-xs text-slate-400">Compromisso não encontrado nesta carteira.</p>}
  {(emptyMessage||hasUpcoming)&&<div data-testid="payables-radar-summary" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
    {emptyMessage&&<p role="status" className="min-w-0 flex-1 basis-32 py-1 text-xs leading-snug text-slate-300">{emptyMessage}</p>}
    {hasUpcoming&&<button type="button" aria-expanded={showUpcoming} onClick={()=>setShowUpcoming(value=>!value)}
      className="ml-auto inline-flex min-h-11 max-w-full items-center rounded-lg border border-slate-700 px-3 py-1.5 text-left text-xs font-semibold text-blue-300 hover:bg-slate-900 focus-visible:outline-2 focus-visible:outline-blue-400">{showUpcoming?'Ocultar próximos vencimentos':`Próximos vencimentos (${radarSplit.upcoming.length})`}</button>}
  </div>}
  {visiblePayables.length>0&&<div className="grid gap-2 sm:grid-cols-2">{visiblePayables.map(p=>{
   const recurringObligation=recurringObligationsByPayable?.get(p.id);
   const status=derivePayableStatus(p);
   const showOpenActions=listMode==='open'&&!['PAID','CANCELED'].includes(status);
   let revisionHelp='';
   if(!onRevise)revisionHelp='Edição e exclusão indisponíveis nesta tela.';
   else if(!revisionAvailable)revisionHelp='Edição e exclusão indisponíveis. O suporte do banco ainda não foi confirmado.';
   else if(!p.updated_at)revisionHelp='Atualize a página para editar ou excluir esta dívida.';
   const revisionHelpId=revisionHelp?'payable-revision-help-'+p.id:undefined;
   const revisionDisabled=saving||Boolean(revisionHelp);
   const dueDetail = <>Venc. {p.due_date?String(p.due_date).slice(0,10).split('-').reverse().join('/'):'não informado'}</>;
   const detail = status==='PAID'
    ? <span className="text-emerald-300">Quitado em {String(p.paid_at||'').slice(0,10).split('-').reverse().join('/')}</span>
    : status==='CANCELED'
     ? <span className="text-slate-400">Cancelado · {dueDetail}</span>
     : status==='OVERDUE'
      ? <span className="text-rose-300">Atrasado · {dueDetail}</span>
      : status==='PARTIAL'
       ? <><div className="text-blue-300">Parcial · Total <PrivateMoney value={formatMoney(p.total_amount)} /></div><div>{dueDetail}</div></>
       : dueDetail;
   return <CommitmentCard key={p.id} ref={p.id===highlightedPayableId?highlightedRef:undefined} highlighted={p.id===highlightedPayableId}
    creditor={p.creditor_name} description={p.description} creditorType={p.creditor_type}
    secondary={recurringObligation && recurringTabSearch && (
      <Link to={{ search: recurringTabSearch }} className="inline-flex min-h-11 max-w-full items-center rounded-md focus-visible:outline-2 focus-visible:outline-blue-400">
        <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 underline underline-offset-2">
          Recorrente · dia {recurringObligation.due_day}
        </span>
      </Link>
    )}
    amountClass={status==='PAID'?'text-emerald-300':status==='CANCELED'?'text-slate-400':'text-rose-300'}
    amount={<PrivateMoney value={formatMoney(status==='PAID'?p.total_amount:p.outstanding_balance)} />}
    detail={detail}
    edit={showOpenActions?{label:'Editar dívida',title:revisionHelp||'Editar dívida',describedBy:revisionHelpId,disabled:revisionDisabled,onClick:()=>beginRevision(p,'EDIT')}:undefined}
    remove={showOpenActions?{label:'Excluir dívida',title:revisionHelp||'Excluir dívida',describedBy:revisionHelpId,disabled:revisionDisabled,onClick:()=>beginRevision(p,'CANCEL')}:undefined}
    history={onReversePayment?{label:'Ver pagamentos',onClick:()=>openHistory(p.id)}:undefined}
    primary={showOpenActions?{kind:'pay',label:'Pagar dívida',disabled:saving,onClick:()=>start(p)}:undefined}
    help={showOpenActions&&revisionHelp&&revisionHelpId?{id:revisionHelpId,text:revisionHelp}:undefined}
   />;
  })}</div>}
  {revision && <Modal variant="wallet" compact title={revision.action==='EDIT'?'Editar dívida':'Excluir dívida?'} busy={revisionBusy} guardUnsavedChanges={revision.action==='EDIT'} guardResetKey={revision.payable?.id || revision.action} onClose={closeRevision}
    footer={<button form="revise-payable-form" type="submit" disabled={revisionBusy||saving} className={revision.action==='EDIT'?modalPrimaryActionClass:'min-h-11 w-full rounded-lg bg-rose-700 text-sm font-bold text-white disabled:opacity-50'}>{revisionBusy?'Salvando...':revision.action==='EDIT'?'Salvar alterações':'Confirmar exclusão'}</button>}>
    <form id="revise-payable-form" onSubmit={submitRevision} className="grid gap-3 sm:grid-cols-2">
     {revision.action==='EDIT'?<>
      <label className="block text-xs text-slate-300">Credor<input required maxLength={160} value={editForm.creditor_name} onChange={e=>setEditForm(f=>({...f,creditor_name:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-white"/></label>
      <label className="block text-xs text-slate-300">Descrição<input required maxLength={240} value={editForm.description} onChange={e=>setEditForm(f=>({...f,description:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-white"/></label>
      <CategoryPickerField className="sm:col-span-2" value={editForm.category} onChange={category=>setEditForm(f=>({...f,category}))}/>
      <label className="block text-xs text-slate-300">Valor total<FinancialCalculatorInput required value={editForm.total_amount} onCommit={total_amount=>setEditForm(f=>({...f,total_amount}))} fieldLabel="valor total da dívida" className="mt-1 min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-white"/></label>
      <label className="block text-xs text-slate-300">Vencimento<input type="date" value={editForm.due_date} onChange={e=>setEditForm(f=>({...f,due_date:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-white"/></label>
      {Number(revision.payable.total_amount)>Number(revision.payable.outstanding_balance)&&<p className="text-xs text-slate-400 sm:col-span-2">Já pago: <PrivateMoney value={formatMoney(Number(revision.payable.total_amount)-Number(revision.payable.outstanding_balance))}/>. O pagamento será preservado.</p>}
     </>:<div className="sm:col-span-2"><p className="text-sm text-slate-300">A dívida de {revision.payable.creditor_name} sairá dos compromissos em aberto e ficará no histórico como cancelada. Pagamentos existentes precisam ser estornados antes. Nenhum dinheiro será movimentado.</p></div>}
     {revisionError&&<p role="alert" className="text-xs text-rose-300 sm:col-span-2">{revisionError}</p>}
    </form>
  </Modal>}
  {historyPayable && <Modal variant="wallet" title="Pagamentos da dívida" subtitle={historyPayable.creditor_name} busy={historyBusy}
    onClose={()=>{if(!historyLock.current){setHistoryPayableId(null);setReversePaymentId(null);}}}>
    <div className="space-y-3">
      <p className="text-sm text-slate-200 break-words">{historyPayable.description}</p>
      <div className="flex justify-between gap-3 rounded-lg bg-slate-950 p-3 text-sm text-slate-300">
        <span>Saldo devedor</span><strong className="text-white"><PrivateMoney value={formatMoney(historyPayable.outstanding_balance)}/></strong>
      </div>
      {historyPayments.length===0 && <p className="text-sm text-slate-400">Nenhum pagamento registrado nesta dívida.</p>}
      {historyPayments.map(payment=>{
        const origins=paymentSources.filter(s=>s.payment_id===payment.id);
        return <div key={payment.id} className="rounded-lg border border-slate-700 p-3 space-y-2">
          <div className="flex justify-between gap-2 text-sm">
            <span className="text-slate-300">{String(payment.paid_at).slice(0,10).split('-').reverse().join('/')}</span>
            <strong className="text-white"><PrivateMoney value={formatMoney(payment.amount)}/></strong>
          </div>
          {origins.map(origin=><div key={origin.id} className="flex justify-between gap-2 text-xs text-slate-400">
            <span>{origin.source_kind==='CARD'?cards.find(c=>c.id===origin.card_id)?.nickname||'Cartão':accounts.find(a=>a.id===origin.account_id)?.nickname||'Conta'}</span>
            <span><PrivateMoney value={formatMoney(origin.principal_amount)}/>{Number(origin.interest_amount)>0&&<> + <PrivateMoney value={formatMoney(origin.interest_amount)}/> de juros</>}</span>
          </div>)}
          {!origins.length && <p className="text-xs text-slate-400">{[accounts.find(a=>a.id===payment.account_id)?.nickname,cards.find(c=>c.id===payment.card_id)?.nickname].filter(Boolean).join(' + ')||'Origem registrada no histórico'}</p>}
          {payment.reversed_at ? <p className="text-xs text-slate-400">Estornado em {String(payment.reversed_at).slice(0,10).split('-').reverse().join('/')}</p>
          : reversePaymentId===payment.id ? <div className="space-y-2 rounded-lg border border-rose-700/50 p-2 text-xs text-slate-300">
             <p>Estornar este pagamento por inteiro? A dívida será reaberta e os valores retornarão às origens, inclusive ao cartão quando possível. Esta ação não solicita devolução bancária.</p>
             <div className="flex gap-2">
              <button type="button" disabled={historyBusy} className="min-h-10 flex-1 rounded-lg border border-slate-700" onClick={()=>setReversePaymentId(null)}>Cancelar</button>
              <button type="button" disabled={historyBusy||saving} className="min-h-10 flex-1 rounded-lg bg-rose-700 text-white font-semibold disabled:opacity-50" onClick={()=>void confirmReversePayment()}>{historyBusy?'Estornando...':'Confirmar estorno'}</button>
             </div>
            </div>
          : historyPayable.status!=='CANCELED' && onReversePayment && <button type="button" disabled={historyBusy||saving} onClick={()=>{setReversePaymentId(payment.id);setHistoryError('');setHistorySuccess('');}}
            className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-rose-300 disabled:opacity-50"><Undo2 size={14}/> Estornar pagamento</button>}
        </div>;
      })}
      {historyError&&<p role="alert" className="text-xs text-rose-300">{historyError}</p>}
      {historySuccess&&<p role="status" className="text-xs text-emerald-300">{historySuccess}</p>}
    </div>
  </Modal>}
  {selected&&createPortal(<div role="dialog" aria-modal="true" aria-label="Pagar dívida" className="fixed inset-0 z-[2400] flex items-end justify-center bg-slate-950/85 sm:items-center sm:p-4" {...payBackdropHandlers}><UnsavedChangesConfirm open={payGuard.confirmOpen} onContinue={payGuard.continueEditing} onDiscard={payGuard.discard}/>
   <form ref={payGuard.containerRef} noValidate onSubmit={submit} className="flex max-h-[calc(100dvh-1rem)] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-slate-700 bg-slate-900 text-white sm:max-h-[calc(100dvh-2rem)] sm:rounded-3xl">
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-5">
    <header className="flex items-center justify-between"><div><span className={`text-xs ${isFutureDate?'text-blue-400':'text-emerald-400'}`}>{isFutureDate?'Agendar pagamento':'Registrar pagamento'}</span><h3 className="text-lg font-bold">{selected.creditor_name}</h3></div><button type="button" aria-label="Fechar" onClick={requestPayClose}><X size={18}/></button></header>
    <p className="text-xs text-slate-400">Saldo devedor: <PrivateMoney value={formatMoney(selected.outstanding_balance)} /></p>
    {!isFutureDate && <label className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-slate-200"><input type="checkbox" checked={splitMode} onChange={e=>activateSplit(e.target.checked)} className="h-4 w-4 accent-emerald-500"/> Dividir entre conta e cartão</label>}
    {!splitMode ? <label className="block text-xs text-slate-300">Valor pago<FinancialCalculatorInput required value={value} onCommit={setValue} fieldLabel="valor pago" placeholder="0,00" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white"/></label> : <div className="space-y-3">
      <div className="rounded-2xl border border-blue-500/30 bg-blue-950/25 p-4">
        <div className="flex items-end justify-between gap-3"><label className="min-w-0 flex-1 text-[11px] font-semibold uppercase tracking-wide text-blue-200">Total necessário<FinancialCalculatorInput required value={paymentTotal} onCommit={setPaymentTotal} fieldLabel="total necessário" placeholder="0,00" className="mt-1 w-full border-blue-500/40 bg-slate-950 p-2 text-lg font-bold text-white"/></label><div className="text-right text-xs text-slate-400"><span className="block">Distribuído</span><strong className="text-emerald-300"><PrivateMoney value={formatMoney(splitDistributed)} /></strong></div></div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className={`h-full rounded-full ${splitRemaining===0?'bg-emerald-400':'bg-amber-400'}`} style={{width:`${Math.min(100,splitDistributed/Math.max(0.01,parseWalletMoney(paymentTotal||'0'))*100)}%`}}/></div>
        <div className="mt-1 text-right text-[11px] text-slate-400">{splitRemaining>0?<>Falta distribuir <PrivateMoney value={formatMoney(splitRemaining)} /></>:'Total distribuído'}</div>
      </div>
      <div className="space-y-2">
      {splitSources.map((line,index)=>{ const base=parseWalletMoney(line.amount||'0'); const rate=Number(String(line.interestRate||'0').replace(',','.')); const charge=line.kind==='CARD'&&Number.isFinite(rate)?base+base*rate/100:base; return <div key={index} className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
        <div className="flex items-center gap-2"><div className="cf-seg flex-1" role="group" aria-label={`Tipo da fonte ${index+1}`}>{(['ACCOUNT','CARD'] as const).map(kind=><button key={kind} type="button" data-active={line.kind===kind} aria-pressed={line.kind===kind} onClick={()=>setSplitSources(rows=>rows.map((row,i)=>i===index?{...row,kind,id:row.kind===kind?row.id:'',interestRate:kind==='CARD'?row.interestRate:''}:row))} className="cf-seg-tab">{kind==='ACCOUNT'?'Conta':'Cartão'}</button>)}</div>{splitSources.length>1&&<button type="button" onClick={()=>setSplitSources(rows=>rows.filter((_,i)=>i!==index))} className="flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-md p-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-950/30" aria-label={`Remover fonte ${index+1}`}>×</button>}</div>
        <div className="mt-2"><SelectOptionList ariaLabel={`Fonte ${index+1}`} value={line.id} placeholder="Escolha a fonte" error={!line.id && /fonte/i.test(error) ? 'Escolha a fonte desta parte.' : undefined} onChange={next=>setSplitSources(rows=>rows.map((row,i)=>i===index?{...row,id:next}:row))}
          options={line.kind==='ACCOUNT'?walletOriginOptions({accounts,accountValue:a=>a.id}):walletOriginOptions({accounts:[],cards,accountValue:a=>a.id,cardValue:c=>c.id})}/></div>
        <div className="mt-2 grid min-w-0 grid-cols-[minmax(0,1fr)_6.5rem] gap-2 sm:grid-cols-2"><label className="min-w-0 text-[11px] text-slate-400">Valor<FinancialCalculatorInput value={line.amount} onCommit={next=>setSplitSources(rows=>rows.map((row,i)=>i===index?{...row,amount:next}:row))} fieldLabel="parte do pagamento" placeholder="0,00" className="mt-1 w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 p-2 text-white"/></label>{line.kind==='CARD'?<label className="min-w-0 text-[11px] text-slate-400">Juros (%)<FinancialCalculatorInput rate value={line.interestRate} onCommit={next=>setSplitSources(rows=>rows.map((row,i)=>i===index?{...row,interestRate:next}:row))} fieldLabel="juros do cartão" placeholder="0,00" className="mt-1 w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs text-white"/></label>:<div className="self-end rounded-lg border border-slate-800 bg-slate-900 p-2 text-xs text-slate-400">Sem juros</div>}</div>
        {line.kind==='CARD'&&<div className="mt-2 flex items-center justify-between rounded-lg bg-amber-950/30 px-2 py-1.5 text-xs text-amber-200"><span>Total na fatura</span><strong><PrivateMoney value={formatMoney(charge)} /></strong></div>}
      </div>; })}
      </div>
      {splitSources.length<4&&<button type="button" onClick={()=>setSplitSources(rows=>[...rows,{kind:'ACCOUNT',id:'',amount:'',interestRate:''}])} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-700 p-2 text-xs font-semibold text-blue-300 transition-colors hover:border-blue-500/50 hover:bg-slate-900"><Plus size={14} className="shrink-0"/><span>Adicionar outra conta/cartão</span></button>}
    </div>}
    <label className="block text-xs text-slate-300">Data do pagamento
     <input type="date" required value={paymentDate} onChange={e=>{const next=e.target.value;setPaymentDate(next);if(next>todayDate){setSplitMode(false);if(source.startsWith('card:'))setSource('');}setError('');request.current=generateUUID();}} className="mt-1 min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white"/>
    </label>
    {isPastDate && <p className="rounded-lg border border-sky-500/30 bg-sky-950/25 p-2.5 text-xs text-sky-200">Data retroativa: o pagamento será registrado na data escolhida.</p>}
    {isFutureDate && <p className="rounded-lg border border-blue-500/40 bg-blue-950/30 p-2.5 text-xs text-blue-200">Data futura: o pagamento será agendado na conta escolhida sem debitar seu saldo nem quitar a dívida hoje.</p>}
    {!splitMode && <div className="block space-y-1 text-xs text-slate-300"><span className="block">Origem do pagamento</span>
     <SelectOptionList required ariaLabel="Origem do pagamento" value={source} error={!source && error ? 'Escolha uma conta ou cartão para realizar o pagamento.' : undefined} placeholder={isFutureDate?'Selecione a conta bancária':'Selecione conta ou cartão'}
      onChange={next=>{setSource(next);request.current=generateUUID();}}
      options={isFutureDate
        ? walletOriginOptions({accounts,accountValue:a=>'account:'+a.id})
        : walletOriginOptions({accounts,cards,accountValue:a=>'account:'+a.id,cardValue:c=>'card:'+c.id})}/>
    </div>}
    {!splitMode && !isFutureDate && source.startsWith('card:')&&<p className="rounded-lg border border-amber-600/30 bg-amber-950/20 p-3 text-xs text-amber-200">A parte do pagamento será lançada na fatura do cartão. Ela representa crédito, não uma retirada da conta bancária.</p>}
    {!isFutureDate && <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-700 p-3 text-xs text-slate-300"><FileUp size={16}/><span className="flex-1 truncate">{receipt?.name||'Comprovante (opcional)'}</span><input type="file" accept=".pdf,image/jpeg,image/png,image/webp" className="sr-only" onChange={e=>setReceipt(e.target.files?.[0]||null)}/></label>}
    </div>
    <footer className="shrink-0 border-t border-slate-800 bg-slate-950/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
     <FormErrorSummary message={error}/>
     <button type="submit" disabled={busy||saving} className={`min-h-11 w-full rounded-lg p-3 text-sm font-bold text-white disabled:opacity-40 ${isFutureDate?'bg-blue-600 hover:bg-blue-500':'bg-emerald-600 hover:bg-emerald-500'}`}>{busy||saving?(isFutureDate?'Agendando...':'Registrando...'):(isFutureDate?'Agendar pagamento':'Confirmar pagamento')}</button>
    </footer>
   </form>
  </div>,document.body)}
 </div>;
};
