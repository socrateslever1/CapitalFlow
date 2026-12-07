import React, { forwardRef, useRef, type ReactNode } from 'react';
import { Pencil, Trash2, History, Settings2, MoreVertical } from 'lucide-react';
import { CreditorLogo } from './ServiceLogo';

type Action = { label: string; onClick: () => void; disabled?: boolean; title?: string; describedBy?: string };
type Props = {
  creditor: string; description: string; creditorType?: 'PERSON' | 'COMPANY';
  status: ReactNode; amountLabel: string; amount: ReactNode; amountClass: string;
  detail?: ReactNode; secondary?: ReactNode; highlighted?: boolean; help?: { id: string; text: string };
  edit?: Action; remove?: Action; history?: Action;
  primary?: Action & { kind: 'pay' | 'manage' };
};
const iconAction = 'flex min-h-11 min-w-11 items-center justify-start gap-2 rounded-lg px-2 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50';

function IconAction({ action, icon, tone }: {action:Action;icon:ReactNode;tone:string}) {
  return <button type="button" aria-label={action.label} title={action.title || action.label}
    aria-describedby={action.describedBy} disabled={action.disabled} onClick={action.onClick}
    className={iconAction+' '+tone}>{icon}</button>;
}

/** Shared visual structure only. Each owner supplies its existing domain callbacks. */
export const CommitmentCard = forwardRef<HTMLElement, Props>(function CommitmentCard({
  creditor, description, creditorType, status, amountLabel, amount, amountClass, detail, secondary, highlighted, help, edit, remove, history, primary,
}, ref) {
  const actionsRef=useRef<HTMLDetailsElement>(null);
  const closeAfter=(action:Action):Action=>({...action,onClick:()=>{if(actionsRef.current)actionsRef.current.open=false;action.onClick();}});
  return <article ref={ref} className={'rounded-xl border bg-slate-900 p-3 '+(highlighted?'border-blue-400 ring-2 ring-blue-500/40':'border-slate-800')}>
    <div className="flex items-start justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <CreditorLogo size="sm" name={creditor} description={description} type={creditorType}/>
        <div className="min-w-0"><strong className="block truncate text-sm text-white">{creditor}</strong><span className="block truncate text-xs text-slate-400">{description}</span></div>
      </div>
      <div className="max-w-[45%] shrink-0 rounded-md border border-slate-700/60 bg-slate-950/40 px-2 py-1 text-right text-[10px] font-bold">{status}</div>
    </div>
    {secondary}
    <div className="mt-2 flex items-end justify-between gap-2">
      <div className="min-w-0"><span className="block text-xs text-slate-400">{amountLabel}</span><strong className={'text-base tabular-nums '+amountClass}>{amount}</strong></div>
      {detail&&<div className="min-w-0 text-right text-xs text-slate-400">{detail}</div>}
    </div>
    {(edit||remove||history||primary)&&<div className="mt-2 flex flex-wrap items-center gap-1 border-t border-slate-800 pt-1">
      {(edit||remove||history)&&<details ref={actionsRef} className="group relative" onKeyDown={event=>{if(event.key==='Escape'&&actionsRef.current?.open){event.stopPropagation();actionsRef.current.open=false;actionsRef.current.querySelector('summary')?.focus();}}}>
        <summary aria-label="Opções do compromisso" title="Opções do compromisso" className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-lg border border-slate-700/60 text-slate-300 hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-blue-400 [&::-webkit-details-marker]:hidden"><MoreVertical size={19} aria-hidden="true"/></summary>
        <div className="absolute left-0 top-full z-20 mt-1 grid min-w-[132px] gap-1 rounded-xl border border-slate-700 bg-slate-950 p-1 shadow-lg shadow-black/30">
          {edit&&<IconAction action={closeAfter(edit)} tone="text-blue-300" icon={<><Pencil size={17} aria-hidden="true"/><span className="text-xs">Editar</span></>}/>}
          {remove&&<IconAction action={closeAfter(remove)} tone="text-rose-300" icon={<><Trash2 size={17} aria-hidden="true"/><span className="text-xs">Excluir</span></>}/>}
          {history&&<IconAction action={closeAfter(history)} tone="text-slate-300" icon={<><History size={17} aria-hidden="true"/><span className="text-xs">Histórico</span></>}/>}
        </div>
      </details>}
      {primary&&<button type="button" aria-label={primary.label} title={primary.title||primary.label} disabled={primary.disabled} onClick={primary.onClick}
        className={primary.kind==='pay'?'ml-auto min-h-11 rounded-lg bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-50':'ml-auto flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50'}>
        {primary.kind==='pay'?'Pagar':<><Settings2 size={16} aria-hidden="true"/>Gerenciar</>}
      </button>}
    </div>}
    {help&&<p id={help.id} className="mt-1 text-xs text-slate-400">{help.text}</p>}
  </article>;
});
