import { PrivateMoney, useFinancialPrivacy } from '../../../contexts/FinancialPrivacyContext';
import { CHAT_INTEGRATION_ENABLED } from '../../../src/constants/featureFlags';
import { AppIcon } from '../../../components/icons/AppIcons';
import { businessDateInManaus } from '../../../utils/businessDate';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, CalendarClock, ChevronDown,
  Scale, TrendingDown, TrendingUp, AlertCircle,
} from 'lucide-react';
import type { UserProfile } from '../../../types';
import type {
  PersonalWalletAccount, PersonalWalletCard, PersonalWalletPayable,
} from '../../../services/personalWallet.service';
import { formatMoney } from '../../../utils/formatters';
import { BankLogo } from '../../../components/wallet/BankLogo';
import { CreditorLogo } from '../../../components/wallet/ServiceLogo';
import { buildWalletInvoiceCommitments, buildWalletMonthProjection, describeWalletMonthHorizon, listWalletMonthItems, walletMonthItemStatusLabel, walletMonthLabel, type WalletMonthItem } from '../domain/walletMonthView';
import { WalletMonthSelector } from '../components/WalletMonthSelector';
import { WalletInsightsSection } from '../components/WalletInsightsButton';
import { useWalletSelectedMonth } from '../hooks/useWalletSelectedMonth';
import { getBankVisual, getCreditSummary } from '../../../components/wallet/walletPresentation';
import { walletRepository, type WalletOverviewSnapshot } from '../services/walletRepository';
import { WalletOverviewSummary } from '../components/WalletOverviewSummary';
import { WalletSpendingGuide } from '../components/WalletSpendingGuide';
import { getWalletSpendingOverview } from '../domain/walletSpendingInsights';
import { buildWalletTimeline, type WalletTimelineEvent } from '../domain/walletTimeline';
import { QuickWalletActionsModal, type QuickActionMode } from '../components/QuickWalletActionsModal';
import { CreateAccountModal } from '../components/CreateAccountModal';

type Props = {
  activeUser?: UserProfile | null;
  onNavigate: (path: string) => void;
};
type Commitment = {
  id: string;
  title: string;
  institution: string;
  dueDate: string;
  amount: number;
  accountLabel: string;
  category: 'CARD' | 'PAYABLE';
};

const money = (value: number) => formatMoney(Number.isFinite(value) ? value : 0);
const sum = <T,>(items: T[], getter: (item: T) => number) =>
  items.reduce((total, item) => total + (Number(getter(item)) || 0), 0);
const dayKey = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Manaus', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const year = parts.find(part => part.type === 'year')?.value;
  const month = parts.find(part => part.type === 'month')?.value;
  const day = parts.find(part => part.type === 'day')?.value;
  return `${year}-${month}-${day}`;
};
const dateLabel = (value: string) => {
  const [year, month, day] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: 'short', year: 'numeric',
  }).format(new Date(year, month - 1, day));
};
const sourceAccount = (
  accounts: PersonalWalletAccount[],
  cards: PersonalWalletCard[],
  accountId?: string | null,
  cardId?: string | null,
) => {
  const card = cardId ? cards.find(item => item.id === cardId) : null;
  const account = accounts.find(item => item.id === (accountId || card?.account_id));
  if (account) return account.nickname;
  return card ? 'Origem: ' + card.nickname : 'Conta de pagamento não definida';
};
const isOpenPayable = (payable: PersonalWalletPayable) =>
  !['PAID', 'CANCELED'].includes(payable.status) && Number(payable.outstanding_balance) > 0;

const deriveOverview = (snapshot: WalletOverviewSnapshot, today: string, selectedMonth: string = today.slice(0, 7)) => {
  const month = today.slice(0, 7);
  const accounts = snapshot.accounts;
  const cards = snapshot.cards.filter(card => card.status !== 'CANCELED');
  const accountBalance = sum(accounts, account => Number(account.balance));
  const institutionKeys = new Set(accounts.map(account =>
    getBankVisual(account.institution_key || account.bank_name || account.nickname).key,
  ));
  const credit = getCreditSummary(cards);
  const spending = getWalletSpendingOverview(snapshot.expenses, month, 4, snapshot.spendingOperations || [], {
    cards: Object.fromEntries(cards.map(card => [card.id, card.nickname])),
    accounts: Object.fromEntries(accounts.map(account => [account.id, account.nickname])),
  });
  const invoiceCommitments = buildWalletInvoiceCommitments({
    cards, expenses: snapshot.expenses, installments: snapshot.installments,
    exactDueDates: snapshot.cardInvoiceDates || [],
  });
  const invoiceList: Commitment[] = invoiceCommitments.map(invoice => ({
    id: invoice.id,
    title: invoice.title,
    institution: invoice.institution,
    dueDate: invoice.dueDate,
    amount: invoice.amount,
    accountLabel: sourceAccount(accounts, cards, invoice.accountId),
    category: 'CARD' as const,
  }));
  // Mês atual: próximos 30 dias + vencidos. Mês futuro: acumulado até o fim do mês escolhido.
  // Mês passado: sem previsão (balance null). Mesmos cálculos de saldo, só muda a data limite.
  const projection = buildWalletMonthProjection({
    month: selectedMonth, today, accounts,
    invoices: invoiceCommitments,
    payables: snapshot.payables,
    recurringIncomes: snapshot.recurringIncomes,
    recurringReceipts: snapshot.recurringReceipts,
    pendingOperations: snapshot.pendingOperations || [],
  });
  // Resumo do topo e indicadores de hoje continuam no horizonte do mês atual.
  const currentProjection = selectedMonth === month ? projection : buildWalletMonthProjection({
    month, today, accounts,
    invoices: invoiceCommitments,
    payables: snapshot.payables,
    recurringIncomes: snapshot.recurringIncomes,
    recurringReceipts: snapshot.recurringReceipts,
    pendingOperations: snapshot.pendingOperations || [],
  });
  const currentInvoiceTotal = sum(currentProjection.invoicesInHorizon, invoice => invoice.amount);
  const balance = projection.balance;
  const accountProjections = projection.accountProjections;
  const monthItems: WalletMonthItem[] = selectedMonth === month ? [] : listWalletMonthItems({
    month: selectedMonth, today, cards,
    invoices: invoiceCommitments,
    invoicePayments: snapshot.invoicePayments || [],
    exactDueDates: snapshot.cardInvoiceDates || [],
    payables: snapshot.payables,
    recurringIncomes: snapshot.recurringIncomes,
    recurringReceipts: snapshot.recurringReceipts,
    pendingOperations: snapshot.pendingOperations || [],
  });

  const openPayables: Commitment[] = snapshot.payables.filter(isOpenPayable)
    .filter(payable => Boolean(payable.due_date))
    .map((payable: PersonalWalletPayable) => ({
      id: 'payable:' + payable.id,
      title: payable.description || payable.creditor_name,
      institution: payable.creditor_name,
      dueDate: payable.due_date!,
      amount: Math.max(0, Number(payable.outstanding_balance || 0)),
      accountLabel: sourceAccount(
        accounts, cards, payable.origin_account_id, payable.origin_card_id,
      ),
      category: 'PAYABLE',
    }));
  const limit = new Date(today + 'T12:00:00');
  limit.setDate(limit.getDate() + 45);
  const limitDate = dayKey(limit);
  const allUpcoming = [...invoiceList, ...openPayables]
    .filter(item => item.dueDate <= limitDate)
    .sort((first, second) =>
      first.dueDate.localeCompare(second.dueDate) || first.title.localeCompare(second.title),
    );
  // Outstanding card invoices and unpaid personal obligations have different
  // legal/accounting meanings: do not label an invoice as a creditor's debt.
  const overdueCount = openPayables.filter(item => item.dueDate < today).length;
  const overdueInvoiceCount = invoiceList.filter(item => item.dueDate < today).length;
  const weekEnd = new Date(today + 'T12:00:00');
  weekEnd.setDate(weekEnd.getDate() + 7);
  const weekLimit = dayKey(weekEnd);
  const dueSoonCount = allUpcoming.filter(item => item.dueDate >= today && item.dueDate <= weekLimit).length;
  const upcoming = allUpcoming.slice(0, 8);
  const timelineEvents = buildWalletTimeline({
    referenceDate: today,
    operations: [],
    expenses: snapshot.expenses,
    installments: snapshot.installments,
    payables: snapshot.payables,
    invoicePayments: snapshot.invoicePayments,
    cards: snapshot.cards,
    cardInvoiceDates: snapshot.cardInvoiceDates,
    limit: 8,
  });

  return {
    accounts, cards, invoiceList, bankAvailableReferences: snapshot.bankAvailableReferences || [],
    cardMovements: { expenses: snapshot.expenses },
    accountBalance, institutionCount: institutionKeys.size,
    credit, currentInvoiceTotal, balance, currentBalance: currentProjection.balance!, accountProjections, upcoming, spending, overdueCount, overdueInvoiceCount, dueSoonCount,
    timelineEvents, selectedMonth, relation: projection.relation, monthItems,
  };
};

export const WalletOverviewPage: React.FC<Props> = ({ activeUser, onNavigate }) => {
  const privacyHidden = useFinancialPrivacy();
  const [snapshot, setSnapshot] = useState<WalletOverviewSnapshot | null>(() =>
    typeof walletRepository.peekSyncOverview === 'function' ? walletRepository.peekSyncOverview() : null
  );
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [today, setToday] = useState(() => businessDateInManaus());
  const [selectedMonth, setSelectedMonth] = useWalletSelectedMonth();
  const [quickModal, setQuickModal] = useState<{
    mode: QuickActionMode;
    cardId?: string | null;
    accountId?: string | null;
  } | null>(null);
  const refreshGeneration = useRef(0);
  const mountedRef = useRef(true);
  const refresh = useCallback(async () => {
    const generation = ++refreshGeneration.current;
    try {
      const result = await walletRepository.loadOverview({ force: true });
      if (mountedRef.current && generation === refreshGeneration.current) {
        setSnapshot(result);
        setToday(businessDateInManaus());
        setError('');
      }
    } catch (reason) {
      if (mountedRef.current && generation === refreshGeneration.current) {
        setError('Falha ao atualizar. Os valores apresentados podem estar desatualizados.');
      }
      throw reason;
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    mountedRef.current = true;
    const generation = refreshGeneration.current + 1;
    void walletRepository.peekCachedOverview().then(cached => {
      if (mounted && generation === refreshGeneration.current && cached) {
        setSnapshot(current => current ?? cached);
        setToday(businessDateInManaus());
      }
    });
    // Revalidar sem substituir um resultado mais novo por uma cópia atrasada.
    void refresh().catch(() => undefined);
    const onChange = () => { void refresh().catch(() => undefined); };
    window.addEventListener('capitalflow:wallet-updated', onChange);
    window.addEventListener('online', onChange);
    return () => {
      mounted = false;
      mountedRef.current = false;
      refreshGeneration.current += 1;
      window.removeEventListener('capitalflow:wallet-updated', onChange);
      window.removeEventListener('online', onChange);
    };
  }, [refresh]);

  const overview = useMemo(
    () => snapshot ? deriveOverview(snapshot, today, selectedMonth) : null,
    [snapshot, today, selectedMonth],
  );
  const retry = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try { await refresh(); }
    catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível atualizar.');
    } finally { setRefreshing(false); }
  };
  const go = (route: 'contas' | 'cartoes' | 'dividas') => onNavigate(route);
  if (!overview) {
    return <section className="w-full min-w-0">
      {error ? <div role="alert" className="rounded-2xl border border-rose-500/30 bg-slate-900 p-6 text-sm text-rose-200">
        <AlertCircle className="mb-2" size={24}/> {error}
        <button type="button" onClick={() => void retry()}
          className="mt-4 block rounded-lg bg-blue-600 px-4 py-2 text-white">
          Tentar novamente
        </button>
      </div> : <div aria-label="Carregando visão geral" className="grid animate-pulse gap-4 lg:grid-cols-2">
        <div className="h-64 rounded-2xl bg-slate-900"/>
        <div className="h-64 rounded-2xl bg-slate-900"/>
      </div>}
    </section>;
  }

  const { accounts, cards, accountBalance, balance, currentBalance, credit, upcoming, accountProjections, relation, monthItems } = overview;
  const deficit = Boolean(balance && balance.projectedBalance < 0);
  const monthTitle = walletMonthLabel(selectedMonth);
  const horizonEnd = relation === 'FUTURE' && balance ? selectedMonth : null;
  const statusTone = (item: WalletMonthItem) => item.status === 'OVERDUE' ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
    : item.status === 'PAID' || item.status === 'RECEIVED' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
      : 'border-slate-700 bg-slate-950 text-slate-300';
  const monthItemList = <div className="mt-2 divide-y divide-slate-800">
    {monthItems.length ? monthItems.map(item => {
      const incoming = item.kind === 'INCOME' || item.kind === 'PENDING_IN';
      return <div key={item.id} className="flex items-center justify-between gap-2.5 py-2">
        <div className="min-w-0">
          <p className="truncate text-xs sm:text-sm font-semibold text-white">{item.title}</p>
          <p className="truncate text-[11px] text-slate-400">{dateLabel(item.date)}{item.accountId ? ' · ' + sourceAccount(accounts, cards, item.accountId) : ''}</p>
        </div>
        <div className="shrink-0 text-right">
          <strong className={`block text-xs sm:text-sm font-bold tabular-nums ${incoming ? 'text-emerald-300' : 'text-white'}`}>
            {incoming ? '+ ' : ''}<PrivateMoney value={money(item.amount)} />
          </strong>
          <span className={`mt-0.5 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusTone(item)}`}>
            {walletMonthItemStatusLabel[item.status]}
          </span>
        </div>
      </div>;
    }) : <p className="rounded-xl border border-dashed border-slate-700 p-4 text-center text-xs text-slate-300">
      Nada vence ou entra em {monthTitle.toLowerCase()}.
    </p>}
  </div>;

  return <section aria-label="Visão geral da carteira"
    className="w-full min-w-0 space-y-4 pb-24 lg:pb-8">
    {error && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-3 text-xs text-rose-200">{error}</div>}

    <WalletOverviewSummary accounts={accounts} cards={cards}
      bankAvailableReferences={overview.bankAvailableReferences}
      cardMovements={overview.cardMovements}
      accountBalance={overview.accountBalance}
      currentInvoiceTotal={overview.currentInvoiceTotal} credit={credit} onNavigate={onNavigate}/>

    <WalletSpendingGuide projectedBalance={currentBalance.projectedBalance} creditPercent={credit.percentage}
      cardCount={cards.length} pendingCount={upcoming.length}
      overdueCount={overview.overdueCount} overdueInvoiceCount={overview.overdueInvoiceCount}
      dueSoonCount={overview.dueSoonCount}
      pendingIncome={currentBalance.pendingRecurringIncome} spending={overview.spending} onNavigate={onNavigate}/>

    <div className="grid min-w-0 gap-2.5 lg:grid-cols-[minmax(18rem,0.8fr)_minmax(0,1.2fr)]">
      <WalletMonthSelector month={selectedMonth} today={today} onChange={setSelectedMonth} />
      <section aria-label="Saldo atual e previsto" className="min-w-0 rounded-xl border border-emerald-500/20 bg-slate-900/90 p-2.5 sm:p-3">
        <dl className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
              <AppIcon name="bank" size={14} className="text-emerald-300" /> Saldo atual (hoje)
            </dt>
            <dd className="mt-0.5 break-words text-base font-bold tabular-nums text-emerald-300 sm:text-lg">
              <PrivateMoney value={money(accountBalance)} />
            </dd>
          </div>
          <div className="min-w-0 border-l border-slate-800 pl-3">
            <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
              <TrendingUp size={14} className="text-sky-300" /> Previsto (30 dias)
            </dt>
            <dd className={`mt-0.5 break-words text-base font-bold tabular-nums sm:text-lg ${privacyHidden ? 'text-slate-300' : currentBalance.projectedBalance < 0 ? 'text-rose-300' : 'text-sky-300'}`}>
              <PrivateMoney value={money(currentBalance.projectedBalance)} />
            </dd>
          </div>
        </dl>
      </section>
    </div>

    {/* 1. SEÇÃO BALANÇO DO MÊS */}
    <article className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base sm:text-lg font-bold text-white">
            <Scale size={18} className="text-blue-400"/> Balanço de {monthTitle.toLowerCase()}
          </h3>
          <p className="mt-1 text-xs sm:text-sm text-slate-300">
            {relation === 'PAST'
              ? 'O que venceu ou entrou neste mês e a situação de hoje.'
              : 'Saldo atual e previsão do mês. Não confunda receitas esperadas com dinheiro já recebido.'}
          </p>
        </div>
        <span className={'inline-flex h-7 items-center rounded-md border px-2.5 text-[11px] font-semibold ' +
          (privacyHidden || !balance ? 'border-slate-700 bg-slate-950/50 text-slate-300' :
           deficit ? 'border-rose-500/30 bg-rose-500/10 text-rose-300' :
             'border-emerald-500/30 bg-emerald-500/10 text-emerald-300')}>
          {!balance ? 'Mês encerrado' : privacyHidden ? 'Indicador oculto' : deficit ? 'Falta prevista' : 'Sobra prevista'}
        </span>
      </div>

      {!balance && (() => {
        const incoming = (item: WalletMonthItem) => item.kind === 'INCOME' || item.kind === 'PENDING_IN';
        const total = (filter: (item: WalletMonthItem) => boolean) => sum(monthItems.filter(filter), item => item.amount);
        const received = total(item => incoming(item) && item.status === 'RECEIVED');
        const paid = total(item => !incoming(item) && item.status === 'PAID');
        const open = total(item => !incoming(item) && (item.status === 'OPEN' || item.status === 'OVERDUE'));
        return <dl className="mt-4 grid min-w-0 grid-cols-2 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/60 sm:grid-cols-3">
          <div className="min-w-0 border-r border-slate-800 p-3 sm:p-4">
            <dt className="text-xs font-medium text-slate-300">Receitas recebidas</dt>
            <dd className="mt-1 break-words text-base font-bold tabular-nums text-emerald-300 sm:text-lg"><PrivateMoney value={money(received)} /></dd>
          </div>
          <div className="min-w-0 p-3 sm:border-r sm:border-slate-800 sm:p-4">
            <dt className="text-xs font-medium text-slate-300">Pago no mês</dt>
            <dd className="mt-1 break-words text-base font-bold tabular-nums text-slate-100 sm:text-lg"><PrivateMoney value={money(paid)} /></dd>
          </div>
          <div className="col-span-2 min-w-0 border-t border-slate-800 p-3 sm:col-span-1 sm:border-t-0 sm:p-4">
            <dt className="text-xs font-semibold text-white">Ainda em aberto</dt>
            <dd className={`mt-1 break-words text-lg font-bold tabular-nums ${open > 0 && !privacyHidden ? 'text-rose-300' : 'text-slate-200'}`}><PrivateMoney value={money(open)} /></dd>
          </div>
        </dl>;
      })()}
      {!balance && <p className="mt-2 text-[11px] text-slate-500">{describeWalletMonthHorizon(selectedMonth, today)}</p>}
      {/* Resumo compacto: valores do domínio sem nova lógica financeira. */}
      {balance && <dl className="mt-4 grid min-w-0 grid-cols-2 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/60 sm:grid-cols-3">
        <div className="min-w-0 border-r border-slate-800 p-3 sm:p-4">
          <dt className="text-xs font-medium text-slate-300">{horizonEnd ? 'Recursos até ' + walletMonthLabel(horizonEnd).toLowerCase() : 'Recursos do mês'}</dt>
          <dd className="mt-1 break-words text-base font-bold tabular-nums text-sky-300 sm:text-lg"><PrivateMoney value={money(balance.totalResources)} /></dd>
        </div>
        <div className="min-w-0 p-3 sm:border-r sm:border-slate-800 sm:p-4">
          <dt className="text-xs font-medium text-slate-300">{horizonEnd ? 'Compromissos até ' + walletMonthLabel(horizonEnd).toLowerCase() : 'Compromissos (próx. 30 dias)'}</dt>
          <dd className="mt-1 break-words text-base font-bold tabular-nums text-rose-300 sm:text-lg"><PrivateMoney value={money(balance.totalLiabilities)} /></dd>
        </div>
        <div className={`col-span-2 min-w-0 border-t border-slate-800 p-3 sm:col-span-1 sm:border-t-0 sm:p-4 ${privacyHidden ? 'bg-slate-950/30' : deficit ? 'bg-rose-950/15' : 'bg-emerald-950/10'}`}>
          <dt className="text-xs font-semibold text-white">Sobra prevista após compromissos</dt>
          <dd className={`mt-1 break-words text-lg font-bold tabular-nums ${privacyHidden ? 'text-slate-300' : deficit ? 'text-rose-300' : 'text-emerald-300'}`}><PrivateMoney value={money(balance.projectedBalance)} /></dd>
        </div>
      </dl>}
      {accountProjections.length > 0 && <details className="mt-3 rounded-xl border border-slate-800 bg-slate-950/40">
        <summary className="cursor-pointer px-3 py-2.5 text-xs font-semibold text-blue-200">Saldo previsto por conta</summary>
        <ul className="divide-y divide-slate-800 border-t border-slate-800">
          {accountProjections.map(item => <li key={item.accountId || 'none'} className="px-3 py-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="min-w-0 truncate font-semibold text-slate-100">{item.name}</span>
              <span className={`shrink-0 font-bold tabular-nums ${item.projected < 0 ? 'text-rose-300' : 'text-emerald-300'}`}><PrivateMoney value={money(item.projected)} /></span>
            </div>
            <dl className="mt-1 space-y-0.5 text-[11px] text-slate-400">
              {item.accountId && <div className="flex justify-between gap-2"><dt>Saldo atual</dt><dd className="tabular-nums"><PrivateMoney value={money(item.balance)} /></dd></div>}
              {item.lines.map(line => <div key={line.label} className="flex justify-between gap-2"><dt>{line.label}</dt>
                <dd className={`tabular-nums ${line.amount < 0 ? 'text-rose-300/90' : 'text-emerald-300/90'}`}>{line.amount < 0 ? '− ' : '+ '}<PrivateMoney value={money(Math.abs(line.amount))} /></dd></div>)}
            </dl>
          </li>)}
        </ul>
        <p className="border-t border-slate-800 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
          {describeWalletMonthHorizon(selectedMonth, today)} Faturas entram na conta vinculada ao cartão.
        </p>
      </details>}
    </article>

    {/* 2. SEÇÃO COMPROMISSOS PRÓXIMOS */}
    <article className="rounded-xl border border-slate-800 bg-slate-900 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm sm:text-base font-bold text-white"><AppIcon name="calendar" size={20} /> {relation === 'CURRENT' ? 'Compromissos próximos' : 'Vencimentos de ' + monthTitle.toLowerCase()}</h2>
        <button type="button" onClick={() => go('dividas')} className="flex min-h-9 items-center gap-1 text-xs font-semibold text-blue-300 transition-colors hover:text-blue-200">
          <span>Ver contas a pagar</span> <ArrowRight size={14}/>
        </button>
      </div>
      {privacyHidden ? <p className="mt-2.5 rounded-lg border border-slate-800 bg-slate-950/40 p-2.5 text-xs text-slate-300">
        Detalhes e vencimentos ocultos pelo controle de privacidade.
      </p> : relation !== 'CURRENT' ? monthItemList : <div className="mt-2 divide-y divide-slate-800">
        {upcoming.length ? upcoming.map(item => {
          const overdue = item.dueDate < today;
          const subtitle = item.accountLabel && item.accountLabel !== item.institution
            ? `${item.institution} · ${item.accountLabel}`
            : item.institution;
          return (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2.5 py-2"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                {item.category === 'PAYABLE'
                  ? <CreditorLogo name={item.institution} description={item.title} size="sm" />
                  : <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-950 text-slate-200">
                    <BankLogo name={item.institution} alternateName={item.title} size="sm" />
                  </div>}
                <div className="min-w-0">
                  <p className="truncate text-xs sm:text-sm font-semibold text-white">{item.title}</p>
                  <p className="truncate text-[11px] text-slate-400">{subtitle}</p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <strong className="block text-xs sm:text-sm font-bold text-white tracking-tight tabular-nums">
                  <PrivateMoney value={money(item.amount)} />
                </strong>
                <span className={`mt-0.5 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                  overdue
                    ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                    : 'border-slate-700 bg-slate-950 text-slate-300'
                }`}>
                  {overdue ? 'Vencido · ' : ''}{dateLabel(item.dueDate)}
                </span>
              </div>
            </div>
          );
        }) : <p className="rounded-xl border border-dashed border-slate-700 p-4 text-center text-xs text-slate-300">
          Nenhum compromisso previsto nos próximos 45 dias.
        </p>}
      </div>}
    </article>

    <WalletInsightsSection scope={{ kind: 'overview' }} month={selectedMonth}/>

    {quickModal?.mode === 'CASH_WALLET' && (
      <CreateAccountModal
        activeUser={activeUser}
        existingCards={cards}
        onClose={() => setQuickModal(null)}
        onSaved={async () => {
          await refresh();
        }}
      />
    )}

    {quickModal?.mode === 'CARD_OPENING' && (
      <QuickWalletActionsModal
        mode="CARD_OPENING"
        accounts={accounts}
        cards={cards}
        expenses={snapshot?.expenses || []}
        installments={snapshot?.installments || []}
        invoicePayments={snapshot?.invoicePayments || []}
        initialCardId={quickModal.cardId}
        initialAccountId={quickModal.accountId}
        onClose={() => setQuickModal(null)}
        onSaved={async () => {
          await refresh();
        }}
      />
    )}
    {CHAT_INTEGRATION_ENABLED && <button type="button" onClick={() => onNavigate('integracoes')}
      className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 px-4 text-left text-sm text-slate-200 hover:bg-slate-800/70">
      <span className="flex items-center gap-2"><AppIcon name="ai" size={20} className="shrink-0" />Lance gastos conversando com o Claude ou o ChatGPT</span>
      <span className="shrink-0 text-xs font-semibold text-blue-300">Conectar</span>
    </button>}
  </section>;
};

export const OverviewPage = WalletOverviewPage;
export default WalletOverviewPage;

// Reutilizado pelo relatório da Carteira sem duplicar as regras financeiras.
export { deriveOverview };
