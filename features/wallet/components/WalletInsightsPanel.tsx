import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, CalendarDays, CreditCard, Landmark, Wallet, ChartNoAxesCombined, Receipt, Repeat, TrendingUp, ChevronRight, Info, HandCoins } from 'lucide-react';
import { PrivateMoney, useFinancialPrivacy } from '../../../contexts/FinancialPrivacyContext';
import { formatMoney } from '../../../utils/formatters';
import { businessDateInManaus } from '../../../utils/businessDate';
import { WalletCardLogo, WalletAccountLogo } from '../../../components/wallet/WalletAccountLogo';
import { CategoryGaugeIcon } from '../../../components/wallet/CategoryGaugeIcon';
import { getEffectiveInvoiceCycles } from '../../../components/wallet/invoiceStatementDomain';
import { useWalletSnapshot } from '../hooks/useWalletSnapshot';
import { buildCategoryBreakdown } from '../domain/walletCategoryBreakdown';
import { getWalletCategoryVisual, normalizeCategoryKey } from '../domain/walletCategoryVisual';
import { getCardAvailablePresentation } from '../domain/cardAvailablePresentation';
import { buildWalletInvoiceCommitments, buildWalletMonthProjection } from '../domain/walletMonthView';
import { collectSummary, monthShift } from '../domain/walletInsights.mjs';
import type { WalletInsightScope } from './WalletInsightsButton';

const monthName = (month: string, short = false) => new Intl.DateTimeFormat('pt-BR', {
  month: short ? 'short' : 'long', year: short ? undefined : 'numeric', timeZone: 'UTC',
}).format(new Date(month + '-01T12:00:00Z')).replace('.', '');
const validMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && Number(value.slice(0,4)) >= 1900 && Number(value.slice(0,4)) <= 2100;
const panelClass = 'min-w-0 rounded-2xl border border-slate-700/70 bg-slate-950/45 p-4 sm:p-5';
const money = (amount: number) => <PrivateMoney value={formatMoney(amount)} />;
type Metric = { label: string; value: number; icon: typeof Wallet; tone: string };
const MetricCell = ({ label, value, icon: Icon, tone }: Metric) => <div className="min-w-0 py-2">
  <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-300"><Icon size={16} className={tone} aria-hidden="true"/>{label}</dt>
  <dd className="mt-1 break-words text-base font-bold tabular-nums text-slate-100 sm:text-lg">{money(value)}</dd>
</div>;
const sumMoney = (values: number[]) => values.reduce((total, value) => total + Math.round((Number.isFinite(value) ? value : 0) * 100), 0) / 100;

export function WalletInsightsPanel({ scope, initialMonth }: { scope: WalletInsightScope; initialMonth?: string | null }) {
  const { data, error, refresh } = useWalletSnapshot();
  const hidden = useFinancialPrivacy();
  const today = businessDateInManaus();
  const currentMonth = today.slice(0,7);
  const initial = String(initialMonth || currentMonth).slice(0,7);
  const [end, setEnd] = useState(validMonth(initial) ? initial : currentMonth);
  const [span, setSpan] = useState(1);
  const [showFlow, setShowFlow] = useState(scope.kind === 'account' || scope.kind === 'accounts');
  const [category, setCategory] = useState<string | null>(null);
  const [expandedRows, setExpandedRows] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [showFinance, setShowFinance] = useState(false);
  const summary = useMemo(() => data ? collectSummary(data, scope, end, span) : null, [data, scope, end, span]);
  const distribution = useMemo(() => buildCategoryBreakdown(summary?.rows.map(row => ({ category: row.category, cents: row.cents })) || []), [summary]);
  const cards = useMemo(() => (data?.cards || []).filter(c => c.status !== 'CANCELED' && (scope.kind !== 'card' || c.id === scope.cardId)), [data, scope]);
  const accounts = useMemo(() => (data?.accounts || []).filter(a => scope.kind !== 'account' || a.id === scope.accountId), [data, scope]);
  const withAccounts = scope.kind === 'overview' || scope.kind === 'accounts' || scope.kind === 'account';
  const withCards = scope.kind === 'overview' || scope.kind === 'cards' || scope.kind === 'card';
  const showInstitutionAccounts = withAccounts && scope.kind !== 'account';
  const showInstitutionCards = withCards && scope.kind !== 'card';
  const positions = useMemo(() => data && withCards ? cards.map(card => {
    const cycles = getEffectiveInvoiceCycles(card.id, data.expenses, data.installments);
    return { card, open: sumMoney(cycles.filter(c => c.dueMonth.slice(0,7) === end).map(c => c.amount)),
      future: sumMoney(cycles.filter(c => c.dueMonth.slice(0,7) > end).map(c => c.amount)),
      available: getCardAvailablePresentation(card, data.cardInvoiceFacts || [], data),
    };
  }) : [], [data, cards, end, withCards]);
  const projected = useMemo(() => data && withAccounts ? buildWalletMonthProjection({
    month: currentMonth, today, accounts: data.accounts,
    invoices: buildWalletInvoiceCommitments({ cards: data.cards, expenses: data.expenses, installments: data.installments, exactDueDates: data.cardInvoiceFacts || [] }),
    payables: data.payables, recurringIncomes: data.recurringIncomes, recurringReceipts: data.recurringReceipts, pendingOperations: data.pendingOperations || [],
  }) : null, [data, currentMonth, today, withAccounts]);
  if (!data || !summary) return <div role={error ? 'alert' : 'status'} className={panelClass}>
    <p className="text-sm text-slate-300">{error ? 'Não foi possível carregar os dados da Carteira.' : 'Carregando os lançamentos registrados…'}</p>
    {error && <button type="button" className="mt-3 min-h-11 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white" onClick={() => void refresh().catch(() => undefined)}>Tentar novamente</button>}
  </div>;
  if ((scope.kind === 'card' && !cards.length) || (scope.kind === 'account' && !accounts.length)) return <p role="status" className="p-4 text-sm text-slate-300">Este cartão ou conta não está mais disponível.</p>;

  const specificCard = scope.kind === 'card' ? cards[0] : null;
  const specificAccount = scope.kind === 'account' ? accounts[0] : null;
  const balance = sumMoney(accounts.map(a => Number(a.balance || 0)));
  const openInvoices = sumMoney(positions.map(p => p.open));
  const available = sumMoney(positions.map(p => p.available.amount));
  const allBank = positions.length > 0 && positions.every(p => p.available.origin === 'BANK');
  const future = sumMoney(positions.map(p => p.future));
  const metrics: Metric[] = [];
  if (withAccounts) metrics.push(
    {label:'Entradas registradas',value:summary.incoming,icon:ArrowDownLeft,tone:'text-emerald-300'},
    {label:'Saídas registradas',value:summary.outgoing,icon:ArrowUpRight,tone:'text-rose-300'},
    {label:'Fluxo líquido do período',value:sumMoney([summary.incoming,-summary.outgoing]),icon:ArrowLeftRight,tone:'text-sky-300'},
    {label:'Faturas pagas (movimentações)',value:summary.payments,icon:Receipt,tone:'text-indigo-300'});
  if (withCards) metrics.push(
    {label:'Limite total atual',value:sumMoney(cards.map(c => Number(c.credit_limit || 0))),icon:CreditCard,tone:'text-sky-300'},
    {label:allBank?'Disponível de referência bancária':'Disponível (inclui estimativas)',value:available,icon:Wallet,tone:'text-teal-300'},
    {label:'Saldo a pagar no mês final',value:openInvoices,icon:Receipt,tone:'text-amber-300'},
    {label:'Faturas posteriores registradas',value:future,icon:CalendarDays,tone:'text-violet-300'});
  const forecast = scope.kind === 'account' ? projected?.accountProjections.find(p => p.accountId === scope.accountId)?.projected : projected?.balance?.projectedBalance;
  const shown = showFinance ? summary.financeRows : summary.rows.filter(r => category && normalizeCategoryKey(r.category) === normalizeCategoryKey(category));
  const max = Math.max(1, ...summary.history.map(p => p.amount || 0));
  const flowMax = Math.max(1, ...summary.flowHistory.flatMap(p => [p.incoming || 0,p.outgoing || 0]));
  const accountIds = new Set(accounts.map(a=>a.id)), cardIds = new Set(cards.map(c=>c.id));
  const recurring = (data.recurringObligations || []).filter(o=>o.active && (o.origin_type==='CARD' ? withCards && cardIds.has(o.origin_card_id || '') : withAccounts && accountIds.has(o.origin_account_id || '')));
  const incomes = (data.recurringIncomes || []).filter(o=>o.active && withAccounts && accountIds.has(o.destination_account_id));
  const delta = summary.prior && summary.prior > 0 ? (summary.total / summary.prior - 1) * 100 : null;
  const changeMonth = (month: string) => { if (validMonth(month)) { setEnd(month); setCategory(null); setShowFinance(false); setExpandedRows(false); } };
  const chooseCategory = (name: string) => { setCategory(current => current === name ? null : name); setShowFinance(false); setExpandedRows(false); };
  return <div className="space-y-5 text-slate-100">
    {error && <p role="alert" className="text-xs text-amber-200">A atualização falhou; exibindo o último conjunto disponível. <button type="button" className="underline" onClick={() => void refresh().catch(() => undefined)}>Atualizar</button></p>}
    <div className="flex min-w-0 items-center gap-3">
      {specificCard ? <WalletCardLogo card={specificCard} accounts={data.accounts}/> : specificAccount ? <WalletAccountLogo account={specificAccount}/> :
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-teal-400/10 text-teal-300">{scope.kind === 'cards' ? <CreditCard size={24}/> : scope.kind === 'accounts' ? <Landmark size={24}/> : <ChartNoAxesCombined size={24}/>}</span>}
      <div className="min-w-0"><h3 className="break-words text-lg font-bold">{specificCard?.nickname || specificAccount?.nickname || (scope.kind === 'cards' ? 'Todos os cartões' : scope.kind === 'accounts' ? 'Todas as contas' : 'Minha Carteira')}</h3>
      <p className="text-sm text-slate-400">{monthName(summary.months[0])}{span > 1 && ' – ' + monthName(end)}</p></div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs text-slate-300">
        <CalendarDays size={17} className="shrink-0 text-teal-300"/><span className="sr-only">Mês final do período</span>
        <input type="month" value={end} min="1900-01" max={end > currentMonth ? end : currentMonth} onChange={e => changeMonth(e.target.value)} className="min-h-11 min-w-0 w-full bg-transparent text-sm text-slate-100 [color-scheme:dark]" />
      </label>
      <div role="group" aria-label="Período" className="flex gap-1 rounded-lg border border-slate-700 bg-slate-950 p-1">
        {[1,3,6,12].map(n => <button key={n} type="button" aria-pressed={span === n} onClick={() => {setSpan(n);setCategory(null);setShowFinance(false);setExpandedRows(false);}} className={`min-h-9 rounded-md px-2.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-teal-300 ${span === n ? 'bg-teal-400/15 text-teal-200' : 'text-slate-300 hover:bg-slate-800'}`}>{n} {n===1?'mês':'m'}</button>)}
      </div>
    </div>
    <section className="overflow-hidden rounded-2xl border border-teal-400/20 bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950/40 p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="text-sm font-medium text-slate-300">{withAccounts ? 'Saldo em contas hoje' : 'Saldo da fatura a pagar · mês final'}</p>
        <p className="mt-1 break-words text-3xl font-extrabold tracking-tight tabular-nums sm:text-4xl">{money(withAccounts ? balance : openInvoices)}</p></div>
        <Wallet size={28} className="shrink-0 text-teal-300" aria-hidden="true"/>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-slate-700/70 pt-2 sm:grid-cols-4">{metrics.map(m => <MetricCell key={m.label} {...m}/>)}</dl>
      {forecast != null && <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-700/70 pt-3 text-sm"><span className="flex items-center gap-2 text-slate-300"><TrendingUp size={17} className="text-teal-300"/> Previsto · próximos 30 dias</span><strong className="tabular-nums text-teal-200">{money(forecast)}</strong></div>}
      <p className="mt-3 text-xs leading-relaxed text-slate-400">Saldos e limites são atuais. Fluxos usam as movimentações registradas no período; não representam um extrato bancário completo. {scope.kind === 'account' ? 'Incluem transferências desta conta.' : 'Transferências internas e movimentos de capital não entram no fluxo consolidado.'}</p>
    </section>
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      <section className={`${panelClass} flex flex-col`}>
        <div className="flex items-center justify-between gap-3"><div><h4 className="font-bold">{showFlow ? 'Fluxo das contas' : 'Evolução dos gastos'}</h4><p className="mt-1 text-xs text-slate-400">{showFlow?'Entradas e saídas das movimentações registradas':'Compras e despesas identificadas, por mês de referência'}</p></div><ChartNoAxesCombined size={22} className="shrink-0 text-teal-300"/></div>
        {withAccounts && <div className="mt-3 flex gap-2" role="group" aria-label="Tipo de gráfico"><button type="button" aria-pressed={!showFlow} onClick={()=>setShowFlow(false)} className="min-h-10 rounded-lg border border-slate-700 px-3 text-xs font-semibold aria-pressed:bg-teal-400/15 aria-pressed:text-teal-200">Gastos</button><button type="button" aria-pressed={showFlow} onClick={()=>setShowFlow(true)} className="min-h-10 rounded-lg border border-slate-700 px-3 text-xs font-semibold aria-pressed:bg-teal-400/15 aria-pressed:text-teal-200">Fluxo</button></div>}
        {hidden ? <p className="my-8 flex-1 text-center text-sm text-slate-400">Gráfico oculto pelo modo privacidade.</p> : showFlow ? <div className="flex min-h-48 flex-1 flex-col"><div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-300"><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-emerald-400"/>Entradas</span><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-rose-400"/>Saídas</span></div><div role="group" aria-label="Histórico do fluxo; selecione um mês" className="mt-3 flex min-h-44 flex-1 items-end gap-1 sm:gap-2">{summary.flowHistory.map(p=><button type="button" key={p.month} aria-label={monthName(p.month)+': '+(p.incoming===null?'sem registros':formatMoney(p.incoming)+' de entradas e '+formatMoney(p.outgoing || 0)+' de saídas')} aria-pressed={end===p.month} onClick={()=>{changeMonth(p.month);setSpan(1);}} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-teal-300"><span className="flex min-h-0 w-full flex-1 items-end justify-center gap-0.5">{p.incoming===null?<span className="text-slate-500">—</span>:<><span className="w-[40%] max-w-5 rounded-t-sm bg-emerald-400" style={{height:(p.incoming/flowMax*100)+'%'}}/><span className="w-[40%] max-w-5 rounded-t-sm bg-rose-400" style={{height:((p.outgoing||0)/flowMax*100)+'%'}}/></>}</span><span className="text-[10px] text-slate-300">{monthName(p.month,true).slice(0,3)}</span></button>)}</div></div> : <div role="group" aria-label="Histórico de gastos; selecione um mês" className="mt-5 flex min-h-48 flex-1 items-end gap-1 sm:gap-2">
          {summary.history.map(p => <button type="button" key={p.month} aria-label={monthName(p.month)+': '+(p.amount === null?'sem registros':formatMoney(p.amount))} aria-pressed={end === p.month} onClick={() => {changeMonth(p.month);setSpan(1);}} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2 rounded-md px-0.5 focus-visible:outline-2 focus-visible:outline-teal-300">
            <span className="relative flex min-h-0 w-full flex-1 items-end justify-center">{p.amount === null ? <span className="mb-1 text-slate-500">—</span> : <span className={`w-full max-w-10 rounded-t-md ${p.month===end?'bg-teal-400':'bg-slate-600 hover:bg-slate-500'}`} style={{height:Math.max(3,p.amount/max*100)+'%'}}/>}</span>
            <span className={`text-[10px] font-semibold ${p.month===end?'text-teal-200':'text-slate-400'}`}>{monthName(p.month,true).slice(0,3)}{summary.history.length>6?<span className="block">{p.month.slice(2,4)}</span>:null}</span>
          </button>)}
        </div>}
        <div className="mt-4 border-t border-slate-800 pt-3"><p className="text-xs text-slate-400">Gastos classificados no período</p><strong className="text-xl tabular-nums">{money(summary.total)}</strong>
          {!hidden && delta !== null && <p className="mt-1 text-xs text-slate-300">{Math.abs(delta).toLocaleString('pt-BR',{maximumFractionDigits:1})}% {delta>=0?'acima':'abaixo'} do período anterior com registros.</p>}
          {!hidden && delta === null && <p className="mt-1 text-xs text-slate-400">Histórico anterior insuficiente para comparação.</p>}
        </div>
      </section>
      <section className={`${panelClass} flex flex-col`}>
        <h4 className="font-bold">Distribuição dos gastos</h4><p className="mt-1 text-xs text-slate-400">Toque em uma categoria para conferir os lançamentos.</p>
        {hidden ? <p className="py-8 text-sm text-slate-400">Distribuição oculta pelo modo privacidade.</p> : distribution.slices.length === 0 ? <p className="py-8 text-sm text-slate-400">Nenhuma despesa identificada no período.</p> : <>
          <div className="my-3 flex items-center gap-4">
            {!hidden && <svg viewBox="0 0 112 112" className="h-20 w-20 shrink-0" aria-hidden="true"><circle cx="56" cy="56" r="43" fill="none" stroke="#334155" strokeWidth="13"/>
              {distribution.slices.map((s,i) => <circle key={s.name} cx="56" cy="56" r="43" fill="none" stroke={getWalletCategoryVisual(s.name).color} strokeWidth="13" pathLength="100" strokeDasharray={`${Math.max(0,s.amount/distribution.total*100-0.7)} 100`} strokeDashoffset={-distribution.slices.slice(0,i).reduce((n,p)=>n+p.amount/distribution.total*100,0)} transform="rotate(-90 56 56)"/>)}
              <text x="56" y="60" textAnchor="middle" className="fill-slate-100 text-base font-bold">{distribution.slices[0].percentage}%</text></svg>}
            <div className="min-w-0"><p className="text-xs text-slate-400">Maior categoria</p><p className="break-words font-semibold">{distribution.slices[0].name}</p><p className="text-xl font-bold tabular-nums text-teal-200">{money(distribution.slices[0].amount)}</p></div>
          </div>
          <div className="divide-y divide-slate-800">{(showAllCategories ? distribution.slices : distribution.slices.slice(0, 4)).map(s => <button type="button" key={s.name} aria-pressed={category===s.name&&!showFinance} onClick={()=>chooseCategory(s.name)} className="flex min-h-12 w-full min-w-0 items-center gap-2.5 rounded-md py-1.5 text-left hover:bg-slate-800/50 focus-visible:outline-2 focus-visible:outline-teal-300">
            <CategoryGaugeIcon category={s.name} percentage={hidden?null:s.percentage} size={38}/>
            <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{s.name}</span>{!hidden && <span className="text-xs text-slate-400">{s.percentage}% · {s.count} lançamentos</span>}</span>
            <span className="shrink-0 text-right text-sm font-semibold tabular-nums">{money(s.amount)}</span><ChevronRight size={14} className="shrink-0 text-slate-400"/>
          </button>)}</div>
          {distribution.slices.length > 4 && (
            <button
              type="button"
              aria-expanded={showAllCategories}
              onClick={() => setShowAllCategories(v => !v)}
              className="mt-auto pt-2.5 flex min-h-10 w-full items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 py-2 text-xs font-semibold text-teal-200 transition-colors hover:border-slate-700 hover:bg-slate-800/80 focus-visible:outline-2 focus-visible:outline-teal-300"
            >
              {showAllCategories ? 'Mostrar menos categorias' : `Ver mais ${distribution.slices.length - 4} categorias`}
            </button>
          )}
        </>}
      </section>
    </div>
    {!hidden && summary.financeRows.length > 0 && <button type="button" aria-expanded={showFinance} onClick={()=>{setShowFinance(v=>!v);setCategory(null);setExpandedRows(false);}} className={panelClass+' flex w-full items-center gap-3 text-left hover:border-slate-500 focus-visible:outline-2 focus-visible:outline-teal-300'}>
      <HandCoins size={24} className="shrink-0 text-violet-300"/><span className="min-w-0 flex-1"><strong className="block">Operações financeiras</strong><span className="text-xs text-slate-400">Empréstimos, tarifas e encargos identificados por categoria</span></span><strong className="tabular-nums">{money(summary.finance)}</strong><ChevronRight size={16}/>
    </button>}
    {!hidden && (category || showFinance) && <section className={panelClass} aria-label="Lançamentos da categoria"><h4 className="font-bold">{showFinance?'Operações financeiras':category}</h4>
      {hidden ? <p className="mt-3 text-sm text-slate-400">Lançamentos ocultos pelo modo privacidade.</p> : <div className="mt-2 divide-y divide-slate-800">{shown.slice(0,expandedRows?shown.length:20).map(row=><div key={row.id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="break-words text-sm">{row.description}</p><p className="text-xs text-slate-400">{monthName(row.month)} · {row.source}</p></div><strong className="shrink-0 text-sm tabular-nums">{money(row.cents/100)}</strong></div>)}</div>}
      {!hidden && shown.length>20 && <button type="button" className="mt-2 min-h-11 text-sm font-semibold text-teal-200" onClick={()=>setExpandedRows(v=>!v)}>{expandedRows?'Mostrar menos':'Ver todos os lançamentos'}</button>}
    </section>}
    {(showInstitutionAccounts || showInstitutionCards) && (
      <section className={panelClass}>
        <h4 className="font-bold">Composição por instituição</h4>
        <div className={`mt-3 grid grid-cols-1 gap-4 ${showInstitutionAccounts && showInstitutionCards ? 'lg:grid-cols-2' : ''}`}>
          {showInstitutionAccounts && (
            <div className="min-w-0 space-y-2">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-300/90">Contas · Saldo atual ({accounts.length})</span>
                <span className="text-xs font-semibold tabular-nums text-slate-300">{money(balance)}</span>
              </div>
              <div className={`grid grid-cols-1 gap-2 ${showInstitutionCards ? 'sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
                {[...accounts].sort((a, b) => Number(b.balance || 0) - Number(a.balance || 0)).map(a => (
                  <div key={'a:' + a.id} className="flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-800/80 bg-slate-900/70 px-3 py-2">
                    <WalletAccountLogo account={a} />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-100">{a.nickname}</span>
                    <strong className={`shrink-0 text-sm tabular-nums ${Number(a.balance || 0) > 0 && !hidden ? 'text-emerald-300' : 'text-slate-300'}`}>
                      {money(Number(a.balance || 0))}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          )}
          {showInstitutionCards && (
            <div className="min-w-0 space-y-2">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-xs font-bold uppercase tracking-wider text-sky-300/90">Cartões · A pagar em {monthName(end)} ({positions.length})</span>
                <span className="text-xs font-semibold tabular-nums text-slate-300">{money(openInvoices)}</span>
              </div>
              <div className={`grid grid-cols-1 gap-2 ${showInstitutionAccounts ? 'sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
                {[...positions].sort((a, b) => b.open - a.open).map(p => (
                  <div key={'c:' + p.card.id} className="flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-800/80 bg-slate-900/70 px-3 py-2">
                    <WalletCardLogo card={p.card} accounts={data.accounts} />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-100">{p.card.nickname}</span>
                    <strong className={`shrink-0 text-sm tabular-nums ${p.open > 0 && !hidden ? 'text-amber-200' : 'text-slate-300'}`}>
                      {money(p.open)}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    )}
    {(recurring.length > 0 || incomes.length > 0) && <section className={panelClass}><div className="flex items-center gap-2"><Repeat size={20} className="text-violet-300"/><h4 className="font-bold">Recorrências cadastradas</h4></div><p className="mt-1 text-xs text-slate-400">Compromissos e receitas ativos na Carteira, não lançamentos inferidos.</p><div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">{recurring.map(o=><div key={'o:'+o.id} className="flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-800/80 bg-slate-900/70 px-3 py-2"><CategoryGaugeIcon category={o.category} size={32}/><span className="min-w-0 flex-1 truncate text-sm">{hidden?'Compromisso recorrente':o.description}</span><strong className="shrink-0 text-sm tabular-nums">{money(Number(o.amount))}</strong></div>)}{incomes.map(o=><div key={'i:'+o.id} className="flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-800/80 bg-slate-900/70 px-3 py-2"><ArrowDownLeft size={20} className="shrink-0 text-emerald-300"/><span className="min-w-0 flex-1 truncate text-sm">{hidden?'Receita recorrente':o.description}</span><strong className="shrink-0 text-sm tabular-nums text-emerald-300">{money(Number(o.amount))}</strong></div>)}</div></section>}
    <section className={panelClass}><div className="flex items-center gap-2"><Info size={20} className="text-sky-300"/><h4 className="font-bold">Leitura do período</h4></div>
      <p className="mt-2 text-sm leading-relaxed text-slate-300">{hidden?'Ative a visualização dos valores para consultar os indicadores.':distribution.slices.length ? distribution.slices[0].name+' representa '+distribution.slices[0].percentage+'% das despesas identificadas. Consulte a categoria para conferir os lançamentos que compõem esse valor.':'Ainda não há despesas detalhadas para analisar.'}</p>
      <p className="mt-2 text-xs leading-relaxed text-slate-400">Somente consulta. Compras no cartão são distribuídas pelo mês de vencimento das parcelas; despesas da conta, pela data da movimentação. Pagamentos de fatura, créditos, saldos de abertura e transferências não são novas despesas. Extratos não conciliados e registros legados sem vínculo podem não compor este resumo.</p>
    </section>
  </div>;
}
