import React from 'react';
import { ArrowLeft, CalendarDays, CalendarCheck, ChevronRight, Clock3, Plus, Repeat, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { walletPayablesTabs, walletPayablesEntryParams, type WalletPayablesTab } from '../domain/walletPayablesNavigation';

const icons={vencimentos:CalendarDays,dividas:Wallet,recorrentes:Repeat,timeline:Clock3};
const tile='relative isolate flex min-w-0 min-h-[116px] flex-col items-start gap-2 overflow-hidden rounded-2xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 sm:min-h-[136px] sm:p-4';
const blue='border-blue-500/35 bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950/70 hover:border-blue-400';
const green='border-emerald-500/35 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/60 hover:border-emerald-400';

export function WalletCommitmentsNavigation({activeTab,searchParams,onCreate}:{activeTab:WalletPayablesTab;searchParams:URLSearchParams;onCreate:()=>void}) {
  const current=walletPayablesTabs.find(tab=>tab.id===activeTab);
  const home=activeTab==='inicio';
  return <div className="space-y-3">
    {home?<section className="relative isolate overflow-hidden rounded-2xl border border-blue-500/25 bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950 p-4 sm:p-5">
      <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-14 -z-10 h-44 w-44 rounded-full bg-cyan-500/10 blur-2xl"/>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><h3 className="text-base font-bold text-white sm:text-lg">Organize seus compromissos</h3><p className="mt-1 text-xs leading-snug text-slate-400">Contas, dívidas e pagamentos em um só lugar.</p></div>
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-cyan-400/30 bg-blue-950/80 text-cyan-300 shadow-lg shadow-blue-950"><CalendarCheck size={29} aria-hidden="true"/></div>
      </div>
      <button type="button" onClick={onCreate} className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-blue-400/50 bg-gradient-to-r from-blue-600 to-blue-700 px-3 text-sm font-bold text-white shadow-lg shadow-blue-950/50 hover:from-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"><Plus size={19} aria-hidden="true"/>Novo compromisso</button>
    </section>:<header className="flex flex-wrap items-center justify-between gap-2">
      <Link to={{search:'?'+walletPayablesEntryParams(searchParams,'inicio').toString()}} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-blue-300 hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-blue-400"><ArrowLeft size={17} aria-hidden="true"/>Início</Link>
      <h3 className="min-w-0 flex-1 text-center text-sm font-bold text-white">{current?.label}</h3>
      <button type="button" onClick={onCreate} aria-label="Novo compromisso" title="Novo compromisso" className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-500 focus-visible:ring-2 focus-visible:ring-blue-400"><Plus size={20} aria-hidden="true"/></button>
    </header>}
    {home&&<nav aria-label="Seções de Compromissos" className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
      {walletPayablesTabs.map(tab=>{
        const Icon=icons[tab.id];const debt=tab.id==='dividas'||tab.id==='recorrentes';
        return <Link key={tab.id} to={{search:'?'+walletPayablesEntryParams(searchParams,tab.id).toString()}} className={tile+' '+(debt?green:blue)}>
          <span className={'pointer-events-none absolute -right-8 -top-12 -z-10 h-28 w-28 rounded-full blur-2xl '+(debt?'bg-emerald-500/15':'bg-blue-500/20')} aria-hidden="true"/>
          <span className={'flex h-10 w-10 items-center justify-center rounded-xl border '+(debt?'border-emerald-500/30 bg-emerald-950/80 text-emerald-300':'border-blue-500/30 bg-blue-950/80 text-cyan-300')}><Icon size={22} aria-hidden="true"/></span>
          <span className="flex w-full min-w-0 items-center justify-between gap-1 text-sm font-bold leading-snug text-white">{tab.label}<ChevronRight size={15} className="shrink-0 text-slate-400" aria-hidden="true"/></span>
          <span className="text-[11px] leading-snug text-slate-400">{tab.description}</span>
        </Link>;
      })}
    </nav>}
  </div>;
}
