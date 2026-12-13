import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, CalendarClock, FilePlus2, MessageSquare, Plus } from 'lucide-react';

interface Props {
  onNewLoan: ()=>void;
  onReminders: ()=>void;
  onSupport?: ()=>void;
  reminderCount: number;
  overdueCount: number;
  totalUnread: number;
}

/** Shared mobile/desktop speed dial; AppShell retains visibility and positioning. */
export function GlobalQuickActions({onNewLoan,onReminders,onSupport,reminderCount,overdueCount,totalUnread}:Props) {
  const [expanded,setExpanded]=useState(false);
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const id=useId();
  useEffect(()=>{
    if (!expanded) return;
    const outside=(event:PointerEvent)=>{
      if (event.target instanceof Node && !root.current?.contains(event.target)) setExpanded(false);
    };
    const escape=(event:KeyboardEvent)=>{
      if (event.key==='Escape') {event.preventDefault();setExpanded(false);trigger.current?.focus();}
    };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
  },[expanded]);
  const run=(action?:()=>void)=>{setExpanded(false);action?.();};
  const items=[
    {label:'Novo contrato',description:'Registrar empréstimo',Icon:FilePlus2,color:'bg-blue-500/15 text-blue-300',action:onNewLoan,count:0},
    {label:'Lembretes',description:'Prazos e tarefas',Icon:CalendarClock,color:'bg-amber-500/15 text-amber-300',action:onReminders,count:reminderCount},
    {label:'Atendimento',description:'Conversas com clientes',Icon:MessageSquare,color:'bg-emerald-500/15 text-emerald-300',action:onSupport,count:totalUnread},
  ];
  const count=totalUnread+overdueCount;
  return <div ref={root} className="flex flex-col items-end gap-2">
    {expanded && <div id={id} role="group" aria-label="Ações rápidas" className="flex w-[min(17rem,calc(100vw-2.5rem))] flex-col gap-1.5">
      {items.map(({label,description,Icon,color,action,count})=><button key={label} type="button" onClick={()=>run(action)}
        className="group flex min-h-14 w-full items-center gap-3 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-left shadow-lg shadow-black/20 transition-colors hover:border-blue-400/50 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-blue-400">
        <span className={'flex size-10 shrink-0 items-center justify-center rounded-lg '+color}><Icon size={21} strokeWidth={1.8} aria-hidden="true"/></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold leading-tight text-slate-100">{label}</span><span className="mt-0.5 block text-[11px] leading-tight text-slate-400">{description}</span></span>
        {count>0?<span className="shrink-0 rounded-md bg-slate-800 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-slate-100">{count>99?'99+':count}</span>:<ArrowUpRight size={15} aria-hidden="true" className="shrink-0 text-slate-500 group-hover:text-blue-300"/>}
      </button>)}
    </div>}
    <button ref={trigger} type="button" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded} aria-controls={expanded?id:undefined}
      aria-label={expanded?'Fechar ações rápidas':'Abrir ações rápidas'}
      className={'cf-motion-press relative flex size-14 items-center justify-center rounded-2xl border text-white shadow-lg transition-colors focus-visible:outline-2 focus-visible:outline-blue-400 '+(expanded?'border-slate-600 bg-slate-800 hover:bg-slate-700':'border-blue-400/30 bg-blue-600 hover:bg-blue-500')}>
      <Plus size={27} strokeWidth={2} aria-hidden="true" className={'motion-safe:transition-transform motion-safe:duration-200 '+(expanded?'rotate-45':'')}/>
      {!expanded&&count>0&&<span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold tabular-nums text-white ring-2 ring-slate-950">{count>99?'99+':count}</span>}
    </button>
  </div>;
}
