import React from 'react';
import { ArrowLeft, ChevronRight, Plus } from 'lucide-react';
import { AppIcon, type AppIconName } from '../../../components/icons/AppIcons';
import { Link } from 'react-router-dom';
import { walletPayablesTabs, walletPayablesEntryParams, type WalletPayablesTab } from '../domain/walletPayablesNavigation';

const icons: Record<Exclude<WalletPayablesTab,'inicio'>,AppIconName>={vencimentos:'calendar',dividas:'notes',recorrentes:'renegotiated',timeline:'clock'};
const tile='flex min-w-0 min-h-[88px] items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-left transition-colors hover:border-blue-500/60 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 motion-reduce:transition-none sm:p-3';

export function WalletCommitmentsNavigation({activeTab,searchParams,onCreate}:{activeTab:WalletPayablesTab;searchParams:URLSearchParams;onCreate:()=>void}) {
  const current=walletPayablesTabs.find(tab=>tab.id===activeTab);
  const home=activeTab==='inicio';
  return <div className="space-y-2.5">
    {home?<section className="relative isolate overflow-hidden rounded-xl border border-blue-500/25 bg-gradient-to-br from-slate-900 to-blue-950/50 p-3 sm:p-4">
      <div aria-hidden="true" className="pointer-events-none absolute -right-6 -top-12 -z-10 h-36 w-36 rounded-full bg-blue-500/10 blur-2xl"/>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-500/20 bg-blue-950/50"><AppIcon name="notes" size={25}/></span>
        <div className="min-w-0"><h2 className="text-lg font-bold tracking-tight text-white">Compromissos</h2><p className="text-xs leading-snug text-slate-400">Contas a pagar e despesas recorrentes.</p></div>
      </div>
      <button type="button" onClick={onCreate} className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"><Plus size={18} aria-hidden="true"/>Novo compromisso</button>
    </section>:<header className="flex items-center justify-between gap-2">
      <Link to={{search:'?'+walletPayablesEntryParams(searchParams,'inicio').toString()}} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-blue-300 hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-blue-400"><ArrowLeft size={17} aria-hidden="true"/>Início</Link>
      <h2 className="flex min-w-0 flex-1 items-center justify-center gap-1.5 text-center text-sm font-bold text-white">{current&&<AppIcon name={icons[current.id]} size={19}/>}<span>{current?.label}</span></h2>
      <button type="button" onClick={onCreate} aria-label="Novo compromisso" title="Novo compromisso" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-500 focus-visible:ring-2 focus-visible:ring-blue-400"><Plus size={20} aria-hidden="true"/></button>
    </header>}
    {home&&<nav aria-label="Seções de Compromissos" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {walletPayablesTabs.map(tab=><Link key={tab.id} to={{search:'?'+walletPayablesEntryParams(searchParams,tab.id).toString()}} className={tile}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700/60 bg-slate-800/60"><AppIcon name={icons[tab.id]} size={23}/></span>
        <span className="min-w-0 flex-1"><span className="block text-xs font-bold leading-tight text-white sm:text-sm">{tab.label}</span><span className="mt-1 block text-[11px] leading-tight text-slate-400">{tab.description}</span></span>
        <ChevronRight size={13} className="hidden shrink-0 text-slate-500 sm:block" aria-hidden="true"/>
      </Link>)}
    </nav>}
  </div>;
}
