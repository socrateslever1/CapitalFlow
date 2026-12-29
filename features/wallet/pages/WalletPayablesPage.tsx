import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, ClipboardList, Clock3, Plus, Repeat } from 'lucide-react';
import { AppIcon } from '../../../components/icons/AppIcons';
import { useSearchParams } from 'react-router-dom';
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
import { PrivateMoney } from '../../../contexts/FinancialPrivacyContext';
import { buildWalletTimeline } from '../domain/walletTimeline';
import { FinancialCalculatorInput } from '../../../components/forms/FinancialCalculatorInput';
import { SelectOptionList } from '../../../components/ui/SelectOptionList';
import { walletOriginOptions } from '../../../components/wallet/WalletAccountLogo';
import { useWalletDraft } from '../hooks/useWalletDraft';
import { businessDateInManaus } from '../../../utils/businessDate';
import { buildWalletInvoiceCommitments, listWalletMonthItems, type WalletMonthItem } from '../domain/walletMonthView';
import { WalletMonthSelector } from '../components/WalletMonthSelector';
import { WalletMonthlyDueList, WalletMonthlyPaidSection, resolveMonthDueItemAction } from '../components/WalletMonthlyDueList';
import { useWalletSelectedMonth } from '../hooks/useWalletSelectedMonth';
import { resolveWalletPayablesTab, walletPayablesTabParams } from '../domain/walletPayablesNavigation';
import { serverErrorMessage } from '../../../i18n';

const emptyPayableForm = {
  description: '', creditor_name: '', creditor_type: 'COMPANY' as 'COMPANY' | 'PERSON',
  category: 'Despesas', total_amount: '', due_date: '', origin: '',
};

export const WalletPayablesPage: React.FC<{ activeUser?: UserProfile | null; onNavigate: (path: string) => void }> = ({ activeUser, onNavigate }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data, loading, error, refresh, patchData } = useWalletSnapshot();
  const [creating, setCreating] = useState(false);
  const [createChooserOpen, setCreateChooserOpen] = useState(false);
  const [recurringCreateRequest, setRecurringCreateRequest] = useState<number | undefined>();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [form, setForm, clearFormDraft] = useWalletDraft('payables:new', emptyPayableForm, activeUser?.id);

  const [selectedMonth, setSelectedMonth] = useWalletSelectedMonth();
  const activeTab = resolveWalletPayablesTab(searchParams);
  const highlightedPayableId = searchParams.get('divida');
  const [timelineOpen, setTimelineOpen] = useState(() => activeTab === 'timeline');
  const [recurringOpen, setRecurringOpen] = useState(true);
  const debtsSectionRef = useRef<HTMLElement | null>(null);
  const recurringSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (activeTab === 'timeline') {
      setTimelineOpen(true);
      return;
    }
    if (activeTab === 'recorrentes') {
      setRecurringOpen(true);
      requestAnimationFrame(() => recurringSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      return;
    }
    if (activeTab === 'dividas' || highlightedPayableId) {
      debtsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [activeTab, highlightedPayableId]);

  const recurringMonthStatus = useMemo(() => {
    const statusById = new Map<string, 'PAID' | 'OPEN' | 'OVERDUE'>();
    const payablesById = new Map((data?.payables ?? []).map(p => [p.id, p]));
    const todayIso = businessDateInManaus();
    for (const issue of data?.recurringObligationIssues ?? []) {
      if (String(issue.reference_month || '').slice(0, 7) !== selectedMonth) continue;
      const payable = payablesById.get(issue.payable_id);
      if (!payable || payable.status === 'CANCELED') continue;
      if (payable.status === 'PAID') {
        statusById.set(issue.obligation_id, 'PAID');
      } else {
        const dueIso = String(payable.due_date || '').slice(0, 10);
        statusById.set(issue.obligation_id, dueIso && dueIso < todayIso ? 'OVERDUE' : 'OPEN');
      }
    }
    return statusById;
  }, [data?.payables, data?.recurringObligationIssues, selectedMonth]);

  const activeRecurringSummary = useMemo(() => {
    const currentMonth = businessDateInManaus().slice(0, 7) + '-01';
    const active = (data?.recurringObligations ?? []).filter(
      item => item.active && !item.archived_at && (!item.end_month || item.end_month >= currentMonth)
    );
    const paidCount = active.filter(item => recurringMonthStatus.get(item.id) === 'PAID').length;
    return {
      count: active.length,
      paidCount,
      total: active.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    };
  }, [data?.recurringObligations, recurringMonthStatus]);

  const closeTimeline = () => {
    setTimelineOpen(false);
    if (searchParams.get('aba') === 'timeline') {
      const next = new URLSearchParams(searchParams);
      next.delete('aba');
      setSearchParams(next, { replace: true });
    }
  };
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
  const handleSelectMonthDueItem = (item: WalletMonthItem) => {
    const action = resolveMonthDueItemAction(item);
    if (!action) return;
    if (action.kind === 'CARD') {
      onNavigate('cartoes');
      return;
    }
    if (action.kind === 'ACCOUNT') {
      onNavigate('contas');
      return;
    }
    if (action.kind === 'PAYABLE' && action.targetId) {
      const next = walletPayablesTabParams(searchParams, 'dividas');
      next.set('divida', action.targetId);
      setSearchParams(next);
    }
  };
  const timelineEvents = useMemo(() => {
    if (!data || !timelineOpen) return [];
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
  }, [timelineOpen, data]);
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
      next.set('divida', payable.id);
      setSearchParams(next);
    } catch (cause) { setNotice(serverErrorMessage(cause, 'Falha ao cadastrar compromisso.')); }
    finally { setSaving(false); }
  };
  return <WalletPageFrame loading={loading} error={error || notice} onRefresh={() => { void refresh().catch(() => { }); }}>
    {data && <div className="space-y-4 pb-10 sm:space-y-5">
      <WalletMonthlyDueList
        month={selectedMonth}
        today={today}
        items={monthDue}
        cards={data.cards}
        payables={data.payables}
        hideOpenPayables
        hidePaidSection
        onSelectItem={handleSelectMonthDueItem}
        monthSelector={<WalletMonthSelector month={selectedMonth} today={today} onChange={changeMonth} />}
        headerAction={
          <button
            type="button"
            onClick={() => setTimelineOpen(true)}
            aria-label="Linha do tempo"
            title="Linha do tempo"
            className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/70 text-slate-300 transition-colors hover:border-blue-500/40 hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <Clock3 size={17} aria-hidden="true" />
          </button>
        }
      />

      <section
        id="secao-dividas"
        ref={debtsSectionRef}
        aria-label="Contas a pagar e dívidas"
        className="space-y-3 pt-1"
      >
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2">
            <ClipboardList size={16} className="shrink-0 text-rose-300" aria-hidden="true" />
            <h3 className="text-sm font-bold text-white">Dívidas e contas a pagar</h3>
          </div>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <Plus size={14} aria-hidden="true" />
            <span>Nova dívida</span>
          </button>
        </div>
        <WalletPayablesPanel highlightedPayableId={highlightedPayableId} payables={data.payables} accounts={data.accounts} cards={data.cards}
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
          onSchedulePayable={async input => {
            setSaving(true); setNotice('');
            try {
              await personalWalletService.createPendingOperation({
                accountId: input.accountId,
                direction: 'OUT',
                amount: input.amount,
                description: input.description,
                category: input.category,
                expectedDate: input.expectedDate,
                requestId: input.requestId,
              });
              notifyFinancialDataChanged({ wallet: true });
              try {
                await refresh();
              } catch {
                setNotice('Pagamento agendado. Atualize a página para consultar os valores atualizados.');
              }
            } catch (cause) {
              setNotice(serverErrorMessage(cause, 'Não foi possível agendar o pagamento.'));
              throw cause;
            } finally { setSaving(false); }
          }}
          onPay={async input => {
            setSaving(true); setNotice('');
            try {
              await personalWalletService.payPayable(input);
              const paidIso = input.paymentDate || businessDateInManaus();
              // Atualização imediata pós-confirmação da RPC: remove o atraso visual entre o fechamento do modal e o recarregamento completo.
              patchData(current => ({
                ...current,
                payables: current.payables.map(item => {
                  if (item.id !== input.payableId) return item;
                  const nextBalance = Math.max(0, Math.round((Number(item.outstanding_balance) - Number(input.amount)) * 100) / 100);
                  return {
                    ...item,
                    outstanding_balance: nextBalance,
                    status: nextBalance <= 0.009 ? 'PAID' : 'PARTIAL',
                    paid_at: nextBalance <= 0.009 ? paidIso : item.paid_at,
                  };
                }),
              }));
              notifyFinancialDataChanged({ wallet: true });
              try {
                await refresh();
              } catch {
                setNotice('Pagamento confirmado. Atualize a página para consultar os valores atualizados.');
              }
            } catch (cause) {
              setNotice(serverErrorMessage(cause, 'Pagamento não realizado.'));
              throw cause;
            } finally { setSaving(false); }
          }} />
      </section>

      <section
        id="secao-recorrentes"
        ref={recurringSectionRef}
        aria-label="Despesas recorrentes"
        className="space-y-3 pt-1"
      >
        <button
          type="button"
          aria-expanded={recurringOpen}
          onClick={() => setRecurringOpen(v => !v)}
          className="flex w-full min-h-11 items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/75 px-3.5 py-2.5 text-left transition-colors hover:border-slate-700 hover:bg-slate-800/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Repeat size={16} className="shrink-0 text-amber-300" aria-hidden="true" />
            <span className="truncate text-sm font-bold text-white">
              Despesas recorrentes ({activeRecurringSummary.count})
            </span>
            {activeRecurringSummary.count > 0 && (
              <span className="hidden shrink-0 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 sm:inline-flex">
                {activeRecurringSummary.paidCount}/{activeRecurringSummary.count} pagos no mês
              </span>
            )}
          </span>
          <span className="flex shrink-0 items-center gap-2 text-xs font-semibold tabular-nums text-amber-300">
            <PrivateMoney value={formatMoney(activeRecurringSummary.total)} />
            <span className="text-slate-400">
              {recurringOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
            </span>
          </span>
        </button>
        <RecurringObligationsPanel accounts={data.accounts} cards={data.cards}
          visible={recurringOpen}
          compactHeader
          monthStatusById={recurringMonthStatus}
          items={data.recurringObligations}
          showCreateButton={false} createRequest={recurringCreateRequest}
          onSaved={async () => { await refresh(); }} />
      </section>

      <WalletMonthlyPaidSection
        month={selectedMonth}
        items={monthDue}
        cards={data.cards}
        payables={data.payables}
        onSelectItem={handleSelectMonthDueItem}
      />

      {timelineOpen && (
        <Modal
          title="Linha do Tempo"
          subtitle={`${timelineEvents.length} eventos cronológicos recentes`}
          icon={<AppIcon name="calendar" size={18} />}
          size="lg"
          onClose={closeTimeline}
          footer={
            <button
              type="button"
              onClick={closeTimeline}
              className="min-h-11 rounded-xl border border-slate-700 px-4 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-800"
            >
              Fechar
            </button>
          }
        >
          {timelineEvents.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">Nenhum evento para mostrar.</p>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {timelineEvents.map(event => (
                <div key={event.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 shrink-0 rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-300">
                      {event.date.slice(8, 10) + '/' + event.date.slice(5, 7) + '/' + event.date.slice(0, 4)}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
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
                      {(event.institutionLabel || event.installmentNumber || event.dueMonth) && (
                        <p className="text-xs text-slate-400">
                          {[event.institutionLabel,
                            event.installmentNumber ? `Parcela ${event.installmentNumber}` : null,
                            event.dueMonth ? `Ciclo ${event.dueMonth}` : null,
                          ].filter(Boolean).join(' · ')}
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
          )}
        </Modal>
      )}
      {createChooserOpen && <Modal compact title="Novo compromisso" subtitle="Escolha o tipo de obrigação" icon={<AppIcon name="notes" size={18} />} onClose={() => setCreateChooserOpen(false)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => { setCreateChooserOpen(false); setCreating(true); }}
            className="group rounded-2xl border border-rose-500/20 bg-rose-500/5 p-4 text-left transition hover:border-rose-400/40 hover:bg-rose-500/10">
            <span className="flex items-center gap-2 text-sm font-bold text-white"><ClipboardList size={18} className="text-rose-300" /> Conta a pagar</span>
            <span className="mt-2 block text-xs text-slate-400">Dívidas, parcelas e obrigações pontuais.</span>
          </button>
          <button type="button" onClick={() => {
            setCreateChooserOpen(false);
            setRecurringOpen(true);
            setSearchParams(walletPayablesTabParams(searchParams, 'recorrentes'));
            setRecurringCreateRequest(value => (value ?? 0) + 1);
          }}
            className="group rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4 text-left transition hover:border-amber-400/40 hover:bg-amber-500/10">
            <span className="flex items-center gap-2 text-sm font-bold text-white"><Repeat size={18} className="text-amber-300" /> Despesa recorrente</span>
            <span className="mt-2 block text-xs text-slate-400">Vencimentos mensais sem débito automático.</span>
          </button>
        </div>
      </Modal>}
      {creating && <Modal title="Nova conta a pagar" subtitle="Dívida, parcela ou obrigação pontual" icon={<AppIcon name="notes" size={18} />} panelClassName="sm:rounded-xl" onClose={() => setCreating(false)} busy={saving} guardUnsavedChanges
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
