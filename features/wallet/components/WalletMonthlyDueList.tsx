import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Clock3,
  CreditCard,
} from 'lucide-react';
import { formatMoney } from '../../../utils/formatters';
import { PrivateMoney, useFinancialPrivacy } from '../../../contexts/FinancialPrivacyContext';
import { BankLogo } from '../../../components/wallet/BankLogo';
import { CreditorLogo } from '../../../components/wallet/ServiceLogo';
import type { PersonalWalletCard, PersonalWalletPayable } from '../../../services/personalWallet.service';
import {
  walletMonthItemStatusLabel,
  walletMonthLabel,
  type WalletMonthItem,
} from '../domain/walletMonthView';

export type DueFilter = 'ALL' | 'OPEN' | 'PAID';

const DAY_MS = 86_400_000;

export function describeDueDate(dateIso: string, todayIso: string, status: WalletMonthItem['status']): string {
  const brDate = dateIso.split('-').reverse().join('/');
  if (status === 'PAID') return `Venc. ${brDate}`;
  const dueMs = Date.parse(`${dateIso}T12:00:00Z`);
  const todayMs = Date.parse(`${todayIso}T12:00:00Z`);
  if (!Number.isFinite(dueMs) || !Number.isFinite(todayMs)) return `Vence ${brDate}`;
  const diffDays = Math.round((dueMs - todayMs) / DAY_MS);
  if (diffDays === 0) return `Vence hoje · ${brDate}`;
  if (diffDays === 1) return `Vence amanhã · ${brDate}`;
  if (diffDays > 1 && diffDays <= 7) return `Vence em ${diffDays} dias · ${brDate}`;
  if (diffDays === -1) return `Venceu ontem · ${brDate}`;
  if (diffDays < -1) return `Venceu há ${Math.abs(diffDays)} dias · ${brDate}`;
  return `Vence ${brDate}`;
}

export function resolveMonthDueItemAction(item: WalletMonthItem): { kind: 'CARD' | 'PAYABLE' | 'ACCOUNT'; targetId?: string } | null {
  if (item.kind === 'INVOICE') return { kind: 'CARD' };
  if (item.kind === 'PAYABLE' && item.id.startsWith('payable:')) {
    return { kind: 'PAYABLE', targetId: item.id.slice('payable:'.length) };
  }
  if (item.kind === 'PENDING_OUT') return { kind: 'ACCOUNT' };
  return null;
}

export function extractCardIdFromMonthItem(item: WalletMonthItem): string | null {
  if (item.kind !== 'INVOICE') return null;
  if (item.id.startsWith('invoice-paid:')) {
    return item.id.slice('invoice-paid:'.length).split(':')[0] || null;
  }
  if (item.id.startsWith('invoice:')) {
    return item.id.slice('invoice:'.length).split(':')[0] || null;
  }
  return null;
}

export function extractPayableIdFromMonthItem(item: WalletMonthItem): string | null {
  if (item.kind !== 'PAYABLE' || !item.id.startsWith('payable:')) return null;
  return item.id.slice('payable:'.length) || null;
}

const kindMeta: Record<'INVOICE' | 'PAYABLE' | 'PENDING_OUT', { label: string; iconBg: string; iconColor: string; Icon: React.FC<{ size?: number; className?: string }> }> = {
  INVOICE: {
    label: 'Fatura',
    iconBg: 'bg-blue-500/15 border-blue-500/25',
    iconColor: 'text-blue-300',
    Icon: CreditCard,
  },
  PAYABLE: {
    label: 'Conta',
    iconBg: 'bg-amber-500/15 border-amber-500/25',
    iconColor: 'text-amber-300',
    Icon: ClipboardList,
  },
  PENDING_OUT: {
    label: 'Agendado',
    iconBg: 'bg-sky-500/15 border-sky-500/25',
    iconColor: 'text-sky-300',
    Icon: Clock3,
  },
};

interface WalletMonthlyDueListProps {
  month: string;
  today: string;
  items: WalletMonthItem[];
  cards?: PersonalWalletCard[];
  payables?: PersonalWalletPayable[];
  /** Quando a seção de Dívidas já está visível logo abaixo, evita repetir contas a pagar em aberto duas vezes na mesma página. */
  hideOpenPayables?: boolean;
  /** Quando true, oculta o grupo de Pagos deste bloco para exibi-lo no final da página via WalletMonthlyPaidSection. */
  hidePaidSection?: boolean;
  monthSelector: React.ReactNode;
  headerAction?: React.ReactNode;
  onSelectItem?: (item: WalletMonthItem) => void;
}

export const WalletMonthlyDueList: React.FC<WalletMonthlyDueListProps> = ({
  month,
  today,
  items,
  cards = [],
  payables = [],
  hideOpenPayables = false,
  hidePaidSection = false,
  monthSelector,
  headerAction,
  onSelectItem,
}) => {
  const privacyHidden = useFinancialPrivacy();
  const [filter, setFilter] = useState<DueFilter>('ALL');
  const [paidExpanded, setPaidExpanded] = useState(false);

  const cardsById = useMemo(() => new Map(cards.map(c => [c.id, c])), [cards]);
  const payablesById = useMemo(() => new Map(payables.map(p => [p.id, p])), [payables]);

  const {
    allOpenItems,
    displayOpenItems,
    paidItems,
    openTotal,
    paidTotal,
    grandTotal,
    paidPercent,
  } = useMemo(() => {
    const allOpen = items.filter(item => item.status === 'OPEN' || item.status === 'OVERDUE');
    const paid = items.filter(item => item.status === 'PAID');
    const displayOpen = hideOpenPayables
      ? allOpen.filter(item => item.kind !== 'PAYABLE')
      : allOpen;
    const openSum = allOpen.reduce((acc, item) => acc + item.amount, 0);
    const paidSum = paid.reduce((acc, item) => acc + item.amount, 0);
    const total = openSum + paidSum;
    const pct = total <= 0
      ? 0
      : openSum <= 0
        ? 100
        : Math.min(99, Math.floor((paidSum / total) * 100));
    return {
      allOpenItems: allOpen,
      displayOpenItems: displayOpen,
      paidItems: paid,
      openTotal: openSum,
      paidTotal: paidSum,
      grandTotal: total,
      paidPercent: pct,
    };
  }, [items, hideOpenPayables]);

  const monthTitle = walletMonthLabel(month).toLowerCase();
  const overdueCount = allOpenItems.filter(item => item.status === 'OVERDUE').length;
  const displayOpenTotal = displayOpenItems.reduce((acc, item) => acc + item.amount, 0);

  const renderItemLogo = (item: WalletMonthItem) => {
    if (item.kind === 'INVOICE') {
      const cardId = extractCardIdFromMonthItem(item);
      const card = cardId ? cardsById.get(cardId) : undefined;
      if (card) {
        const issuer = (card as any).bank_name || (card as any).institution || card.nickname;
        return <BankLogo name={issuer} alternateName={card.nickname} size="sm" />;
      }
      // Fallback: derive bank name from "Fatura <Nome>"
      const stripped = item.title.replace(/^Fatura\s+/i, '').replace(/\s*[·(].*$/, '').trim();
      if (stripped) {
        return <BankLogo name={stripped} size="sm" />;
      }
    }
    if (item.kind === 'PAYABLE') {
      const payableId = extractPayableIdFromMonthItem(item);
      const payable = payableId ? payablesById.get(payableId) : undefined;
      if (payable) {
        return <CreditorLogo name={payable.creditor_name} description={payable.description} type={payable.creditor_type} size="sm" />;
      }
      return <CreditorLogo name={item.title} type="COMPANY" size="sm" />;
    }
    const meta = kindMeta.PENDING_OUT;
    const Icon = meta.Icon;
    return (
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${meta.iconBg}`}>
        <Icon size={17} className={meta.iconColor} aria-hidden="true" />
      </span>
    );
  };

  const renderCard = (item: WalletMonthItem) => {
    const kindKey = (item.kind === 'INVOICE' || item.kind === 'PAYABLE' || item.kind === 'PENDING_OUT')
      ? item.kind
      : 'PAYABLE';
    const meta = kindMeta[kindKey];
    const isOverdue = item.status === 'OVERDUE';
    const isPaid = item.status === 'PAID';
    const action = resolveMonthDueItemAction(item);
    const clickable = Boolean(action && onSelectItem);
    const payableId = extractPayableIdFromMonthItem(item);
    const payable = payableId ? payablesById.get(payableId) : undefined;
    const primaryTitle = payable?.creditor_name || item.title;
    const secondaryTitle = payable?.creditor_name && payable.description && payable.description !== payable.creditor_name
      ? payable.description
      : null;

    const cardClasses = `group flex w-full min-h-14 items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
      isOverdue
        ? 'border-rose-500/35 bg-rose-950/20 hover:border-rose-400/50 hover:bg-rose-950/30'
        : isPaid
          ? 'border-slate-800/90 bg-slate-950/45 hover:border-slate-700 hover:bg-slate-900/80'
          : 'border-slate-700/80 bg-slate-900/90 hover:border-blue-500/40 hover:bg-slate-800/80'
    } ${clickable ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400' : ''}`;

    const content = (
      <>
        <span className="shrink-0">{renderItemLogo(item)}</span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className={`truncate text-sm font-semibold ${isPaid ? 'text-slate-200' : 'text-white'}`}>
              {primaryTitle}
            </p>
            <span className="hidden shrink-0 rounded-md border border-slate-700/70 bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300 sm:inline-flex">
              {meta.label}
            </span>
          </div>
          <p className={`mt-0.5 truncate text-xs ${isOverdue ? 'font-medium text-rose-300' : 'text-slate-400'}`}>
            {secondaryTitle ? `${secondaryTitle} · ` : ''}{describeDueDate(item.date, today, item.status)}
          </p>
        </div>

        <div className="shrink-0 text-right">
          <strong className={`block text-sm font-bold tabular-nums ${isOverdue && !privacyHidden ? 'text-rose-200' : isPaid ? 'text-slate-200' : 'text-white'}`}>
            <PrivateMoney value={formatMoney(item.amount)} />
          </strong>
          <span className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
            isOverdue
              ? 'border-rose-500/35 bg-rose-500/15 text-rose-200'
              : isPaid
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
          }`}>
            {isOverdue ? <AlertCircle size={11} aria-hidden="true" /> : isPaid ? <CheckCircle2 size={11} aria-hidden="true" /> : <Clock3 size={11} aria-hidden="true" />}
            {walletMonthItemStatusLabel[item.status]}
          </span>
        </div>

        {clickable && (
          <ChevronRight
            size={16}
            aria-hidden="true"
            className="shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-300"
          />
        )}
      </>
    );

    if (clickable) {
      return (
        <li key={item.id}>
          <button type="button" onClick={() => onSelectItem?.(item)} className={cardClasses}>
            {content}
          </button>
        </li>
      );
    }

    return <li key={item.id} className={cardClasses}>{content}</li>;
  };

  const showOpenGroup = (filter === 'ALL' || filter === 'OPEN') && displayOpenItems.length > 0;
  const showPaidGroup = !hidePaidSection && (filter === 'ALL' || filter === 'PAID') && paidItems.length > 0;
  const isPaidListVisible = filter === 'PAID' || paidExpanded || !hideOpenPayables;
  const visibleCount = (showOpenGroup ? displayOpenItems.length : 0) + (showPaidGroup ? paidItems.length : 0);

  return (
    <section
      aria-label={`Vencimentos de ${monthTitle}`}
      className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900/90 p-2.5 sm:space-y-4 sm:p-5"
    >
      {/* Header + Month Selector: compact on mobile so due items appear immediately above the fold */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="hidden min-w-0 sm:block">
          <h3 className="text-base font-bold text-white">Vencimentos de {monthTitle}</h3>
          <p className="mt-0.5 text-xs text-slate-400">
            {items.length === 0
              ? 'Nenhum compromisso previsto neste mês.'
              : allOpenItems.length === 0
                ? `Todos os ${items.length} compromissos deste mês estão pagos.`
                : `${allOpenItems.length} em aberto${overdueCount > 0 ? ` (${overdueCount} ${overdueCount === 1 ? 'vencido' : 'vencidos'})` : ''} · ${paidItems.length} ${paidItems.length === 1 ? 'pago' : 'pagos'}`}
          </p>
        </div>
        <div className="flex w-full items-center gap-1.5 sm:w-auto sm:gap-2">
          <div className="min-w-0 flex-1 sm:min-w-[260px]">
            {monthSelector}
          </div>
          {headerAction}
        </div>
      </div>

      {/* Mobile: single ultra-compact summary strip (~44px) so debts appear immediately */}
      <div className="rounded-xl border border-slate-800/90 bg-slate-950/55 px-2.5 py-2 sm:hidden">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <span className="text-slate-400">
              Aberto{' '}
              <strong className={`font-bold tabular-nums ${openTotal > 0 && !privacyHidden ? 'text-rose-300' : 'text-emerald-300'}`}>
                <PrivateMoney value={formatMoney(openTotal)} />
              </strong>
            </span>
            <span className="text-slate-400">
              Pago{' '}
              <strong className="font-bold tabular-nums text-emerald-300">
                <PrivateMoney value={formatMoney(paidTotal)} />
              </strong>
            </span>
          </div>
          {grandTotal > 0 && (
            <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
              {privacyHidden ? '••%' : `${paidPercent}%`}
            </span>
          )}
        </div>
        <div
          className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-800"
          role="progressbar"
          aria-label="Progresso de pagamento do mês"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={privacyHidden ? 0 : paidPercent}
        >
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${privacyHidden ? 0 : paidPercent}%` }}
          />
        </div>
      </div>

      {/* Desktop: clean 3-column KPI cards */}
      <div className="hidden sm:grid sm:grid-cols-3 sm:gap-2.5">
        <div className={`rounded-xl border p-3 ${openTotal > 0 ? 'border-rose-500/25 bg-rose-950/15' : 'border-emerald-500/20 bg-emerald-950/10'}`}>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Em aberto</span>
          <strong className={`mt-1 block truncate text-lg font-extrabold tabular-nums ${openTotal > 0 && !privacyHidden ? 'text-rose-300' : 'text-emerald-300'}`}>
            <PrivateMoney value={formatMoney(openTotal)} />
          </strong>
          <span className="mt-0.5 block text-[11px] text-slate-400">
            {allOpenItems.length === 0 ? 'Nada pendente' : `${allOpenItems.length} ${allOpenItems.length === 1 ? 'item a pagar' : 'itens a pagar'}`}
          </span>
        </div>

        <div className="rounded-xl border border-emerald-500/20 bg-slate-950/55 p-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Pago no mês</span>
          <strong className="mt-1 block truncate text-lg font-extrabold tabular-nums text-emerald-300">
            <PrivateMoney value={formatMoney(paidTotal)} />
          </strong>
          <span className="mt-0.5 block text-[11px] text-slate-400">
            {paidItems.length} {paidItems.length === 1 ? 'item quitado' : 'itens quitados'}
          </span>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/55 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Total do mês</span>
            {grandTotal > 0 && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                {privacyHidden ? '••%' : `${paidPercent}% pago`}
              </span>
            )}
          </div>
          <strong className="mt-1 block text-lg font-extrabold tabular-nums text-white">
            <PrivateMoney value={formatMoney(grandTotal)} />
          </strong>
          <div
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800"
            role="progressbar"
            aria-label="Progresso de pagamento do mês"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={privacyHidden ? 0 : paidPercent}
          >
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${privacyHidden ? 0 : paidPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Filter pills (only when paid items are rendered inline here) */}
      {!hidePaidSection && (displayOpenItems.length > 0 || paidItems.length > 0) && (
        <div role="group" aria-label="Filtrar vencimentos por situação" className="flex flex-wrap items-center gap-2">
          {([
            { id: 'ALL', label: `Todos (${displayOpenItems.length + paidItems.length})` },
            { id: 'OPEN', label: `Em aberto (${displayOpenItems.length})` },
            { id: 'PAID', label: `Pagos (${paidItems.length})` },
          ] as const).map(option => {
            const active = filter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(option.id)}
                className={`inline-flex min-h-9 items-center rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                  active
                    ? 'border-blue-500/60 bg-blue-600/20 text-blue-200'
                    : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/70'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Grouped responsive list */}
      {visibleCount === 0 ? (
        hidePaidSection && allOpenItems.length > 0 ? null : (
          <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-950/40 p-5 text-center">
            <p className="text-sm font-medium text-slate-300">
              {items.length === 0
                ? 'Nada vence neste mês.'
                : filter === 'OPEN'
                  ? (hideOpenPayables && allOpenItems.length > 0
                      ? 'Nenhuma fatura em aberto neste mês; contas a pagar aparecem na seção abaixo.'
                      : 'Nenhum compromisso em aberto neste mês.')
                  : 'Nenhum compromisso pago neste mês.'}
            </p>
          </div>
        )
      ) : (
        <div className="space-y-3.5">
          {showOpenGroup && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-rose-300">
                  {hideOpenPayables ? `Faturas a pagar (${displayOpenItems.length})` : `A pagar (${displayOpenItems.length})`}
                </h4>
                <span className="text-xs font-semibold tabular-nums text-slate-400">
                  <PrivateMoney value={formatMoney(displayOpenTotal)} />
                </span>
              </div>
              <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                {displayOpenItems.map(renderCard)}
              </ul>
            </div>
          )}

          {showPaidGroup && (
            <div className="space-y-2">
              {hideOpenPayables && filter === 'ALL' ? (
                <button
                  type="button"
                  aria-expanded={paidExpanded}
                  onClick={() => setPaidExpanded(v => !v)}
                  className="flex w-full min-h-10 items-center justify-between rounded-xl border border-slate-800 bg-slate-950/55 px-3 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:border-slate-700 hover:bg-slate-800/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <span className="flex items-center gap-1.5">
                    {paidExpanded ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
                    <span>Pagos no mês ({paidItems.length})</span>
                  </span>
                  <span className="tabular-nums text-slate-300">
                    <PrivateMoney value={formatMoney(paidTotal)} />
                  </span>
                </button>
              ) : (
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-300/90">
                    Pagos ({paidItems.length})
                  </h4>
                  <span className="text-xs font-semibold tabular-nums text-slate-400">
                    <PrivateMoney value={formatMoney(paidTotal)} />
                  </span>
                </div>
              )}
              {isPaidListVisible && (
                <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                  {paidItems.map(renderCard)}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

interface WalletMonthlyPaidSectionProps {
  month: string;
  items: WalletMonthItem[];
  cards?: PersonalWalletCard[];
  payables?: PersonalWalletPayable[];
  onSelectItem?: (item: WalletMonthItem) => void;
}

/** Seção recolhível de compromissos já pagos no mês, exibida no final da página de Compromissos. */
export const WalletMonthlyPaidSection: React.FC<WalletMonthlyPaidSectionProps> = ({
  month,
  items,
  cards = [],
  payables = [],
  onSelectItem,
}) => {
  const [expanded, setExpanded] = useState(false);
  const paidItems = useMemo(() => items.filter(item => item.status === 'PAID'), [items]);
  const cardsById = useMemo(() => new Map(cards.map(c => [c.id, c])), [cards]);
  const payablesById = useMemo(() => new Map(payables.map(p => [p.id, p])), [payables]);

  if (paidItems.length === 0) return null;

  const paidTotal = paidItems.reduce((sum, item) => sum + item.amount, 0);
  const monthTitle = walletMonthLabel(month).toLowerCase();

  return (
    <section aria-label={`Pagos em ${monthTitle}`} className="space-y-2.5 pt-1">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(v => !v)}
        className="flex w-full min-h-11 items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-900/60 px-3.5 py-2.5 text-left transition-colors hover:border-slate-700 hover:bg-slate-800/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
      >
        <span className="flex min-w-0 items-center gap-2">
          <CheckCircle2 size={16} className="shrink-0 text-emerald-400" aria-hidden="true" />
          <span className="truncate text-sm font-bold text-slate-200">
            Pagos em {monthTitle} ({paidItems.length})
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-xs font-semibold tabular-nums text-emerald-300">
          <PrivateMoney value={formatMoney(paidTotal)} />
          <span className="text-slate-400">
            {expanded ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
          </span>
        </span>
      </button>

      {expanded && (
        <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          {paidItems.map(item => {
            const cardId = extractCardIdFromMonthItem(item);
            const card = cardId ? cardsById.get(cardId) : undefined;
            const payableId = extractPayableIdFromMonthItem(item);
            const payable = payableId ? payablesById.get(payableId) : undefined;
            const action = resolveMonthDueItemAction(item);
            const clickable = Boolean(action && onSelectItem);
            const primaryTitle = payable?.creditor_name || item.title;
            const secondaryTitle = payable?.creditor_name && payable.description && payable.description !== payable.creditor_name
              ? payable.description
              : null;

            const logo = item.kind === 'INVOICE'
              ? card
                ? <BankLogo name={(card as any).bank_name || (card as any).institution || card.nickname} alternateName={card.nickname} size="sm" />
                : <BankLogo name={item.title.replace(/^Fatura\s+/i, '').replace(/\s*[·(].*$/, '').trim()} size="sm" />
              : item.kind === 'PAYABLE'
                ? payable
                  ? <CreditorLogo name={payable.creditor_name} description={payable.description} type={payable.creditor_type} size="sm" />
                  : <CreditorLogo name={item.title} type="COMPANY" size="sm" />
                : (
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-500/25 bg-sky-500/15">
                    <Clock3 size={17} className="text-sky-300" aria-hidden="true" />
                  </span>
                );

            const inner = (
              <>
                <span className="shrink-0">{logo}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-200">{primaryTitle}</p>
                  <p className="mt-0.5 truncate text-xs text-slate-400">
                    {secondaryTitle ? `${secondaryTitle} · ` : ''}Venc. {item.date.split('-').reverse().join('/')}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <strong className="block text-sm font-bold tabular-nums text-slate-200">
                    <PrivateMoney value={formatMoney(item.amount)} />
                  </strong>
                  <span className="mt-0.5 inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    <CheckCircle2 size={10} aria-hidden="true" />
                    Pago
                  </span>
                </div>
                {clickable && <ChevronRight size={15} aria-hidden="true" className="shrink-0 text-slate-500" />}
              </>
            );

            const rowClass = `flex w-full min-h-14 items-center gap-3 rounded-xl border border-slate-800/80 bg-slate-950/45 px-3 py-2.5 text-left transition-colors hover:border-slate-700 hover:bg-slate-900/75 ${clickable ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400' : ''}`;

            return clickable ? (
              <li key={item.id}>
                <button type="button" onClick={() => onSelectItem?.(item)} className={rowClass}>
                  {inner}
                </button>
              </li>
            ) : (
              <li key={item.id} className={rowClass}>{inner}</li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
