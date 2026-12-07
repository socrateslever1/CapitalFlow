import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Repeat } from 'lucide-react';
import { WalletCommitmentsNavigation } from '../components/WalletCommitmentsNavigation';
import { AppIcon } from '../../../components/icons/AppIcons';
import { Link, useSearchParams } from 'react-router-dom';
import type { UserProfile } from '../../../types';
import { WalletPayablesPanel } from '../../../components/wallet/WalletPayablesPanel';
import { RecurringObligationsPanel } from '../../../components/wallet/RecurringObligationsPanel';
import { CategoryPickerField } from '../../../components/wallet/CategoryIconPicker';
import { personalWalletService, type WalletRecurringObligation } from '../../../services/personalWallet.service';
import { notifyFinancialDataChanged } from '../../../utils/appSyncEvents';
import { useWalletSnapshot } from '../hooks/useWalletSnapshot';
import { WalletPageFrame } from '../components/WalletPageFrame';
import { Modal, modalPrimaryActionClass } from '../../../components/ui/Modal';
import { parseWalletMoney } from '../utils/parseWalletMoney';
import { formatMoney } from '../../../utils/formatters';
import { PrivateMoney, useFinancialPrivacy } from '../../../contexts/FinancialPrivacyContext';
import { buildWalletTimeline } from '../domain/walletTimeline';
import { FinancialCalculatorInput } from '../../../components/forms/FinancialCalculatorInput';
import { SelectOptionList } from '../../../components/ui/SelectOptionList';
import { walletOriginOptions } from '../../../components/wallet/WalletAccountLogo';
import { useWalletDraft } from '../hooks/useWalletDraft';
import { businessDateInManaus } from '../../../utils/businessDate';
import { buildWalletInvoiceCommitments, listWalletMonthItems, walletMonthItemStatusLabel, walletMonthLabel } from '../domain/walletMonthView';
import { WalletMonthSelector } from '../components/WalletMonthSelector';
import { useWalletSelectedMonth } from '../hooks/useWalletSelectedMonth';
import { resolveWalletPayablesTab, walletPayablesTabParams } from '../domain/walletPayablesNavigation';

const emptyPayableForm = {
  description: '', creditor_name: '', creditor_type: 'COMPANY' as 'COMPANY' | 'PERSON',
  category: 'Despesas', total_amount: '', due_date: '', origin: '',
};

export const WalletPayablesPage: React.FC<{ activeUser?: UserProfile | null; onNavigate: (path: string) => void }> = ({ activeUser }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data, loading, error, refresh } = useWalletSnapshot();
  const [creating, setCreating] = useState(false);
  const [createChooserOpen, setCreateChooserOpen] = useState(false);
  const [recurringCreateRequest, setRecurringCreateRequest] = useState<number | undefined>();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [form, setForm, clearFormDraft] = useWalletDraft('payables:new', emptyPayableForm, activeUser?.id);

  const [selectedMonth, setSelectedMonth] = useWalletSelectedMonth();
  const activeTab = resolveWalletPayablesTab(searchParams);
  const highlightedPayableId = searchParams.get('divida');
  const avulsaOnly = searchParams.get('tipo') === 'avulsa' && !highlightedPayableId && Array.isArray(data?.recurringObligationIssues);
  const recurringPayableIds = useMemo(()=>new Set((data?.recurringObligationIssues ?? []).map(issue=>issue.payable_id)),[data?.recurringObligationIssues]);
  const visiblePayables = useMemo(()=> (data?.payables ?? []).filter(payable=>!avulsaOnly||!recurringPayableIds.has(payable.id)),[data?.payables,avulsaOnly,recurringPayableIds]);
  const debtScopeSearch=(onlyAvulsas:boolean)=>{const next=walletPayablesTabParams(searchParams,'dividas');next.delete('divida');if(onlyAvulsas)next.set('tipo','avulsa');else next.delete('tipo');return '?'+next.toString();};
  const recurringObligationsByPayable = useMemo(() => {
    const byPayable = new Map<string, WalletRecurringObligation>();
    const byId = new Map(data?.recurringObligations.map(obligation => [obligation.id, obligation]));
    for (const issue of data?.recurringObligationIssues ?? []) {
      const obligation = byId.get(issue.obligation_id);
      if (obligation) byPayable.set(issue.payable_id, obligation);
    }
    return byPayable;
  }, [data]);
  const notificationMonth = searchParams.get('mes');
  useEffect(() => {
    if (notificationMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(notificationMonth)) setSelectedMonth(notificationMonth);
  }, [notificationMonth, setSelectedMonth]);
  const changeMonth = (month: string) => {
    setSelectedMonth(month);
    if (!searchParams.has('mes')) return;
    const next = new URLSearchParams(searchParams);
    next.set('mes', month);
    setSearchParams(next, { replace: true });
  };
  const privacyHidden = useFinancialPrivacy();
  const today = businessDateInManaus();
  // Saídas que vencem no mês escolhido (faturas, contas e saídas pendentes), com a situação de hoje.
  const monthDue = useMemo(() => data ? listWalletMonthItems({
    month: selectedMonth, today, cards: data.cards,
    invoices: buildWalletInvoiceCommitments({
      cards: data.cards, expenses: data.expenses, installments: data.installments,
      exactDueDates: data.cardInvoiceFacts || [],
    }),
    invoicePayments: data.invoicePayments || [], payables: data.payables,
    exactDueDates: data.cardInvoiceFacts || [],
    recurringIncomes: [], recurringReceipts: [], pendingOperations: data.pendingOperations || [],
  }).filter(item => item.kind === 'INVOICE' || item.kind === 'PAYABLE' || item.kind === 'PENDING_OUT') : [], [data, selectedMonth, today]);
  const monthOpen = monthDue.filter(item => item.status === 'OPEN' || item.status === 'OVERDUE').reduce((total, item) => total + item.amount, 0);
  const monthPaid = monthDue.filter(item => item.status === 'PAID').reduce((total, item) => total + item.amount, 0);
  const timelineEvents = useMemo(() => {
    if (!data) return [];
    return buildWalletTimeline({
      referenceDate: businessDateInManaus(),
      operations: data.accountOperations || [],
      expenses: data.expenses || [],
      installments: data.installments || [],
      payables: data.payables || [],
      payablePayments: data.payablePayments || [],
      payablePaymentSources: data.payablePaymentSources || [],
      invoicePayments: data.invoicePayments || [],
      accounts: data.accounts || [],
      cards: data.cards || [],
      limit: 15,
    });
  }, [data]);
  useEffect(() => {
    if (searchParams.get('acao') !== 'novo-compromisso') return;
    setCreateChooserOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete('acao');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
  const create = async (event: React.FormEvent) => {
    event.preventDefault(); if (saving) return;
    setSaving(true); setNotice('');
    const [source, id] = form.origin.split(':');
    try {
      const parsedAmount = parseWalletMoney(form.total_amount, 'valor do compromisso');
      if (parsedAmount <= 0) throw new Error('Informe um valor maior que zero para o compromisso.');
      const payable = await personalWalletService.createPayable({
        description: form.description, creditor_name: form.creditor_name,
        creditor_type: form.creditor_type, category: form.category,
        total_amount: parsedAmount, due_date: form.due_date || null,
        origin_type: source === 'ACCOUNT' || source === 'CARD' ? source : 'CASH',
        origin_account_id: source === 'ACCOUNT' ? id : null,
        origin_card_id: source === 'CARD' ? id : null,
      });
      await refresh();
      setCreating(false);
      clearFormDraft();
      const next = walletPayablesTabParams(searchParams, 'dividas');
      next.delete('tipo');
      next.set('divida', payable.id);
      setSearchParams(next);
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : 'Falha ao cadastrar compromisso.'); }
    finally { setSaving(false); }
  };
  return <WalletPageFrame title="Compromissos" description="Contas a pagar e despesas recorrentes."
    loading={loading} error={error || notice} onRefresh={() => { void refresh().catch(() => { }); }}>
    {data && <div className="space-y-5">
      <WalletCommitmentsNavigation activeTab={activeTab} searchParams={searchParams} onCreate={()=>setCreateChooserOpen(true)} />
      {activeTab === 'inicio' && <WalletMonthSelector month={selectedMonth} today={today} onChange={changeMonth} className="border-blue-500/35" />}
      {activeTab === 'vencimentos' && <div className="space-y-2.5">
        <WalletMonthSelector month={selectedMonth} today={today} onChange={changeMonth} />
        <section aria-label={'Vencimentos de ' + walletMonthLabel(selectedMonth).toLowerCase()} className="rounded-xl border border-slate-800 bg-slate-900 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">Vencimentos de {walletMonthLabel(selectedMonth).toLowerCase()}</h3>
            <span className="text-xs text-slate-400">{monthDue.length} {monthDue.length === 1 ? 'item' : 'itens'}</span>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-3 rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
            <div><dt className="text-[11px] text-slate-400">Em aberto</dt>
              <dd className={`text-sm font-bold tabular-nums ${monthOpen > 0 && !privacyHidden ? 'text-rose-300' : 'text-slate-200'}`}><PrivateMoney value={formatMoney(monthOpen)} /></dd></div>
            <div className="border-l border-slate-800 pl-3"><dt className="text-[11px] text-slate-400">Pago</dt>
              <dd className="text-sm font-bold tabular-nums text-emerald-300"><PrivateMoney value={formatMoney(monthPaid)} /></dd></div>
          </dl>
          {monthDue.length ? <ul className="mt-1 divide-y divide-slate-800">
            {monthDue.map(item => <li key={item.id} className="flex items-center justify-between gap-2.5 py-2">
              <div className="min-w-0">
                <p className="truncate text-xs sm:text-sm font-semibold text-white">{item.title}</p>
                <p className="text-[11px] text-slate-400">Vence {item.date.split('-').reverse().join('/')}</p>
              </div>
              <div className="shrink-0 text-right">
                <strong className="block text-xs sm:text-sm font-bold tabular-nums text-white"><PrivateMoney value={formatMoney(item.amount)} /></strong>
                <span className={`mt-0.5 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${item.status === 'OVERDUE' ? 'border-rose-500/30 bg-rose-500/10 text-rose-300' : item.status === 'PAID' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-slate-700 bg-slate-950 text-slate-300'}`}>
                  {walletMonthItemStatusLabel[item.status]}
                </span>
              </div>
            </li>)}
          </ul> : <p className="mt-2 rounded-lg border border-dashed border-slate-700 p-3 text-center text-xs text-slate-400">Nada vence neste mês.</p>}
          <p className="mt-2 text-[11px] text-slate-500">Faturas, contas a pagar e saídas pendentes do mês. Uma conta gerada por recorrência aparece aqui e em Dívidas como o mesmo lançamento.</p>
        </section>
      </div>}
      {activeTab === 'dividas' && (<>
        <div role="group" aria-label="Tipo de dívida a pagar" className="flex flex-wrap gap-2">
          <Link to={{search:debtScopeSearch(true)}} aria-current={avulsaOnly?'page':undefined} className="min-h-11 rounded-xl border border-slate-700 px-3 py-3 text-xs font-semibold text-slate-300 aria-[current=page]:border-blue-400 aria-[current=page]:bg-blue-950">Avulsas</Link>
          <Link to={{search:debtScopeSearch(false)}} aria-current={!avulsaOnly?'page':undefined} className="min-h-11 rounded-xl border border-slate-700 px-3 py-3 text-xs font-semibold text-slate-300 aria-[current=page]:border-blue-400 aria-[current=page]:bg-blue-950">Todas a pagar</Link>
        </div>
        <p className="text-xs text-slate-400">{avulsaOnly?'Compromissos sem recorrência. Em Todas a pagar, consulte também os vencimentos gerados pelas dívidas fixas.':'Contas avulsas e vencimentos já gerados pelas dívidas fixas. Cada lançamento é pago apenas uma vez.'}</p>
        <WalletPayablesPanel highlightedPayableId={highlightedPayableId} payables={visiblePayables} accounts={data.accounts} cards={data.cards}
          recurringObligationsByPayable={recurringObligationsByPayable}
          recurringTabSearch={'?' + walletPayablesTabParams(searchParams, 'recorrentes').toString()}
          saving={saving} showCreateButton={false} payments={data.payablePayments} paymentSources={data.payablePaymentSources}
          onRevise={async input => {
            setSaving(true);setNotice('');
            try {
              await personalWalletService.revisePayable(input);
              notifyFinancialDataChanged({wallet:true});
              try { await refresh(); } catch { setNotice('Alteração confirmada. Atualize a página para consultar os valores.'); }
            } finally { setSaving(false); }
          }}
          onReversePayment={async paymentId => {
            setSaving(true);setNotice('');
            try {
              await personalWalletService.reversePayablePayment(paymentId);
              notifyFinancialDataChanged({wallet:true,capital:true});
              try { await refresh(); }
              catch { setNotice('Estorno confirmado. Atualize a página para consultar os valores atualizados.'); }
            } finally { setSaving(false); }
          }}
          onPay={async input => {
            setSaving(true); setNotice('');
            try {
              await personalWalletService.payPayable(input);
              await refresh();
            } catch (cause) {
              setNotice(cause instanceof Error ? cause.message : 'Pagamento não realizado.');
              throw cause;
            } finally { setSaving(false); }
          }} />
      </>)}
      <RecurringObligationsPanel accounts={data.accounts} cards={data.cards}
        visible={activeTab === 'recorrentes'} items={data.recurringObligations}
        showCreateButton={false} createRequest={recurringCreateRequest}
        onSaved={async () => { await refresh(); }} />
      {activeTab === 'timeline' && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AppIcon name="calendar" size={20} />
              <h3 className="text-sm font-semibold text-white">Linha do Tempo de Compromissos e Eventos</h3>
            </div>
            <span className="text-xs text-slate-400">{timelineEvents.length} eventos cronológicos</span>
          </div>
          {timelineEvents.length === 0 && <p className="text-xs text-slate-400">Nenhum evento para mostrar.</p>}
          <div className="divide-y divide-slate-800/80">
            {timelineEvents.map(event => (
              <div key={event.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 shrink-0 rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-300">
                    {event.date.slice(8, 10) + '/' + event.date.slice(5, 7) + '/' + event.date.slice(0, 4)}
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-100">{event.label}</span>
                      <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider bg-slate-800 text-slate-300">
                        {event.kind === 'PAYABLE' ? 'Conta a Pagar' :
                         event.kind === 'PAYABLE_PAYMENT' ? 'Quitação' :
                         event.kind === 'INSTALLMENT' ? 'Parcela' :
                         (event.kind === 'INVOICE_PAYMENT' || event.kind === 'CARD_INVOICE') ? 'Fatura' :
                         event.kind === 'TRANSFER' ? 'Transferência interna' : 'Operação'}
                      </span>
                    </div>
                    {event.kind === 'PAYABLE_PAYMENT' && event.sources && (
                      <ul aria-label="Origens do pagamento" className="mt-2 space-y-1 text-xs text-slate-300">
                        {event.sources.map((source, index) => (
                          <li key={index} className="flex flex-wrap items-baseline gap-1.5">
                            <span>{source.label}:</span>
                            <span><PrivateMoney value={formatMoney(source.principal)}/></span>
                            {source.cardInterest > 0 && (
                              <span className="text-slate-400">
                                (juros na fatura: <PrivateMoney value={formatMoney(source.cardInterest)}/>)
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {(event.installmentNumber || event.dueMonth) && (
                      <p className="text-xs text-slate-400">
                        {event.installmentNumber ? `Parcela ${event.installmentNumber}` : ''}
                        {event.installmentNumber && event.dueMonth ? ' · ' : ''}
                        {event.dueMonth ? `Ciclo ${event.dueMonth}` : ''}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <span className={`text-xs font-medium ${
                    event.status === 'PAID' ? 'text-emerald-400' :
                    event.status === 'OVERDUE' ? 'text-rose-400' :
                    event.status === 'RECORDED' ? 'text-slate-300' :
                    event.status === 'SCHEDULED' ? 'text-sky-300' : 'text-amber-300'
                  }`}>
                    {event.status === 'PAID' ? 'Pago' :
                     event.status === 'OVERDUE' ? 'Atrasado' :
                     event.status === 'RECORDED' ? 'Registrado' :
                     event.status === 'SCHEDULED' ? 'Agendado' : 'Pendente'}
                  </span>
                  <span className="font-mono text-sm font-semibold text-white">
                    <PrivateMoney value={formatMoney(event.amount)}/>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {createChooserOpen && <Modal compact title="Novo compromisso" subtitle="Escolha o tipo de obrigação" icon={<AppIcon name="notes" size={18} />} onClose={() => setCreateChooserOpen(false)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => { setCreateChooserOpen(false); setCreating(true); }}
            className="group rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-left transition hover:border-emerald-400/40 hover:bg-emerald-500/10">
            <span className="flex items-center gap-2 text-sm font-bold text-white"><ClipboardList size={18} className="text-emerald-300" /> Dívida avulsa</span>
            <span className="mt-2 block text-xs text-slate-400">Dívidas, parcelas e obrigações pontuais.</span>
          </button>
          <button type="button" onClick={() => {
            setCreateChooserOpen(false);
            setSearchParams(walletPayablesTabParams(searchParams, 'recorrentes'));
            setRecurringCreateRequest(value => (value ?? 0) + 1);
          }}
            className="group rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-left transition hover:border-emerald-400/40 hover:bg-emerald-500/10">
            <span className="flex items-center gap-2 text-sm font-bold text-white"><Repeat size={18} className="text-emerald-300" /> Dívida fixa</span>
            <span className="mt-2 block text-xs text-slate-400">Vencimentos mensais sem débito automático.</span>
          </button>
        </div>
      </Modal>}
      {creating && <Modal title="Nova conta a pagar" subtitle="Dívida, parcela ou obrigação pontual" icon={<AppIcon name="notes" size={18} />} panelClassName="sm:rounded-xl" onClose={() => setCreating(false)} busy={saving}
        footer={<button type="submit" form="new-payable-form" disabled={saving} className={modalPrimaryActionClass}>{saving ? 'Salvando...' : 'Salvar compromisso'}</button>}>
        <form id="new-payable-form" onSubmit={event => { void create(event); }} className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs text-slate-300">Descrição
            <input required value={form.description} onChange={e => setForm(v => ({ ...v, description: e.target.value }))}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-white" /></label>
          <label className="space-y-1 text-xs text-slate-300">Credor
            <input required value={form.creditor_name} onChange={e => setForm(v => ({ ...v, creditor_name: e.target.value }))}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-white" /></label>
          <div className="space-y-1 text-xs text-slate-300">Tipo de credor
            <div className="cf-seg" role="group" aria-label="Tipo de credor">
              {([['COMPANY', 'Pessoa jurídica'], ['PERSON', 'Pessoa física']] as const).map(([value, label]) => (
                <button key={value} type="button" data-active={form.creditor_type === value} aria-pressed={form.creditor_type === value}
                  onClick={() => setForm(v => ({ ...v, creditor_type: value }))} className="cf-seg-tab flex-1">{label}</button>
              ))}
            </div></div>
          <CategoryPickerField value={form.category} onChange={category => setForm(v => ({ ...v, category }))} className="sm:col-span-2" />
          <div className="grid grid-cols-2 gap-3 sm:col-span-2">
            <label className="min-w-0 space-y-1 text-xs text-slate-300">Valor (R$)
              <FinancialCalculatorInput required placeholder="0,00" value={form.total_amount}
                onCommit={value => setForm(v => ({ ...v, total_amount: value }))}
                fieldLabel="valor do compromisso"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-white" /></label>
            <label className="min-w-0 space-y-1 text-xs text-slate-300">Vencimento
              <input type="date" value={form.due_date} onChange={e => setForm(v => ({ ...v, due_date: e.target.value }))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-white" /></label>
          </div>
          <div className="space-y-1 text-xs text-slate-300">Origem do pagamento
            <SelectOptionList ariaLabel="Origem do pagamento" value={form.origin} placeholder="A definir" clearable
              onChange={value => setForm(v => ({ ...v, origin: value }))}
              options={walletOriginOptions({ accounts: data.accounts, cards: data.cards, accountValue: account => 'ACCOUNT:' + account.id, cardValue: card => 'CARD:' + card.id, cardFilter: () => true })} /></div>
        </form>
      </Modal>}
    </div>}
  </WalletPageFrame>;
};
