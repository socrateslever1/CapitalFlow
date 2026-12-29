import { PrivateMoney } from '../../contexts/FinancialPrivacyContext';
import React,{useState} from 'react';
import {AppIcon} from '../icons/AppIcons';
import {CalendarDays,CheckCircle2,Plus,Repeat,Save,Trash2} from 'lucide-react';
import {Modal,modalPrimaryActionClass} from '../ui/Modal';
import {PersonalWalletAccount,WalletRecurringIncome,personalWalletService} from '../../services/personalWallet.service';
import {formatMoney} from '../../utils/formatters';
import {generateUUID} from '../../utils/generators';
import {formatWalletMoneyInput,parseWalletMoney} from '../../features/wallet/utils/parseWalletMoney';
import { resolveLiveBrazilianCentsChange } from '../../features/wallet/utils/liveBrazilianMoneyInput';
import {WalletMetricStrip} from './WalletMetricStrip';
import {CategoryPickerField} from './CategoryIconPicker';
import {SelectOptionList} from '../ui/SelectOptionList';
import {walletOriginOptions} from './WalletAccountLogo';
import {businessDateInManaus} from '../../utils/businessDate';
import { serverErrorMessage } from '../../i18n';
type Props={accounts:PersonalWalletAccount[];incomes:WalletRecurringIncome[];receivedIds:Set<string>;onSaved:()=>Promise<void>;showCreateButton?:boolean};
const field='mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-white';
const month=()=>businessDateInManaus().slice(0,7)+'-01';
export const RecurringIncomePanel:React.FC<Props>=({accounts,incomes,receivedIds,onSaved,showCreateButton=true})=>{
 const [open,setOpen]=useState(false);
 const closeCreate = () => setOpen(false);
 const [busy,setBusy]=useState(false);
 const [receiptDate,setReceiptDate]=useState(()=>businessDateInManaus());
 const [error,setError]=useState('');
 const [form,setForm]=useState({description:'',category:'Salário',amount:'',receipt_day:'5',destination_account_id:accounts[0]?.id||''});
 const update=(k:keyof typeof form,v:string)=>setForm(old=>({...old,[k]:v}));
 const save=async(e:React.FormEvent)=>{e.preventDefault();if(busy)return;setBusy(true);setError('');
  try{await personalWalletService.createRecurringIncome({
   description:form.description,category:form.category,amount:parseWalletMoney(form.amount,'valor mensal'),receipt_day:Number(form.receipt_day),destination_account_id:form.destination_account_id
  });await onSaved();closeCreate();setForm({description:'',category:'Salário',amount:'',receipt_day:'5',destination_account_id:accounts[0]?.id||''});}
  catch(reason){setError(serverErrorMessage(reason, 'Erro ao cadastrar'));}finally{setBusy(false);}
 };
 const perform=async(action:()=>Promise<unknown>)=>{if(busy)return;setBusy(true);setError('');try{await action();await onSaved();}catch(reason){setError(serverErrorMessage(reason, 'Falha na operação'));}finally{setBusy(false);}};
 const active=incomes.filter(x=>x.active);
 const projected=active.reduce((sum,x)=>sum+Number(x.amount),0);
 const received=active.filter(x=>receivedIds.has(x.id)).reduce((sum,x)=>sum+Number(x.amount),0);
 return <section className="space-y-5">
  <header className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 text-base font-semibold text-white"><Repeat size={18} className="text-blue-400"/>Receitas fixas</h2><p className="mt-1 text-sm text-slate-300">Projeção mensal, sem lançamento automático.</p></div>{showCreateButton && <button type="button" onClick={()=>setOpen(true)} className="flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"><Plus size={17}/>Receita fixa</button>}</header>
  {active.length > 0 && <WalletMetricStrip items={[
    {label:'Previsto/mês',value:formatMoney(projected)},
    {label:'Confirmado neste mês',value:formatMoney(received),tone:'positive'},
    {label:'A receber neste mês',value:formatMoney(projected-received)},
  ]}/>}
  {active.length>0&&<label className="block max-w-xs text-xs font-semibold text-slate-300">Data do recebimento<input required type="date" max={businessDateInManaus()} aria-label="Data do recebimento" value={receiptDate} onChange={e=>setReceiptDate(e.target.value)} className={field+' [color-scheme:dark]'}/></label>}
  {!active.length?<p className="rounded-xl border border-dashed border-slate-700 p-4 text-sm text-slate-300">Cadastre salário, aluguel recebido ou outro rendimento recorrente.</p>:<div className="divide-y divide-slate-800">{active.map(x=><div key={x.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
   <div className="min-w-0 flex-1"><strong className="block truncate text-sm font-semibold text-white">{x.description}</strong><p className="mt-0.5 text-xs sm:text-sm text-slate-300">{x.category} · dia {x.receipt_day} · {accounts.find(a=>a.id===x.destination_account_id)?.nickname||'Conta'}</p></div>
   <div className="ml-auto flex shrink-0 items-center gap-3">
    <strong className="text-right text-sm sm:text-base font-bold tabular-nums text-emerald-300"><PrivateMoney value={formatMoney(x.amount)} /></strong>
    <button type="button" disabled={busy||receivedIds.has(x.id)} onClick={()=>perform(()=>personalWalletService.postRecurringIncome(x.id,month(),generateUUID(),receiptDate))}
      className="flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-600/50 bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-900/40 disabled:opacity-50"><CheckCircle2 size={14}/>{receivedIds.has(x.id)?'Recebido':'Receber'}</button>
    <button type="button" disabled={busy} onClick={()=>perform(()=>personalWalletService.deactivateRecurringIncome(x.id))} aria-label={'Desativar '+x.description} className="rounded-lg p-2 text-slate-400 hover:text-rose-300"><Trash2 size={16}/></button>
   </div>
  </div>)}</div>}
  {error&&<p role="alert" className="text-xs text-rose-300">{error}</p>}
  {open&&<Modal onClose={closeCreate} guardUnsavedChanges title="Cadastrar receita fixa" icon={<AppIcon name="calendar" size={18}/>} size="md" busy={busy}
   footer={<button type="submit" form="recurring-income-form" disabled={busy} className={modalPrimaryActionClass}><Save size={15}/>Salvar</button>}>
   <form id="recurring-income-form" onSubmit={save} className="grid gap-3 sm:grid-cols-2">
     <label className="text-xs text-slate-300 sm:col-span-2">Descrição<input required maxLength={240} value={form.description} onChange={e=>update('description',e.target.value)} className={field} placeholder="Salário, aluguel recebido..."/></label>
     <CategoryPickerField income value={form.category} onChange={value=>update('category',value)} className="sm:col-span-2" />
     <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-3 sm:col-span-2 sm:grid-cols-2">
       <label className="min-w-0 text-xs text-slate-300">Valor mensal<input required inputMode="decimal" type="text" placeholder="Ex.: 1.250,50" value={form.amount} onChange={e=>{const next=resolveLiveBrazilianCentsChange(e.currentTarget.value,form.amount,(e.nativeEvent as InputEvent).inputType);if(next)update('amount',next.value);}} onBlur={e=>{try{update('amount',formatWalletMoneyInput(e.target.value));}catch{}}} className={field}/></label>
       <label className="min-w-0 text-xs text-slate-300">Dia do mês<input required type="number" min="1" max="31" aria-label="Dia de recebimento" value={form.receipt_day} onChange={e=>update('receipt_day',e.target.value)} className={field}/></label>
     </div>
     <div className="space-y-1 text-xs text-slate-300 sm:col-span-2"><span className="block">Conta de destino</span><SelectOptionList required ariaLabel="Conta de destino" value={form.destination_account_id} placeholder="Selecione" onChange={value=>update('destination_account_id',value)} options={walletOriginOptions({accounts,accountValue:a=>a.id})}/></div>
     <p className="flex items-center gap-2 text-xs text-slate-300 sm:col-span-2"><CalendarDays size={15}/> O saldo será creditado somente ao tocar em Receber. O mesmo mês não é lançado duas vezes.</p>
     {error&&<p role="alert" className="text-xs text-rose-300 sm:col-span-2">{error}</p>}
   </form>
  </Modal>}
 </section>;
};
