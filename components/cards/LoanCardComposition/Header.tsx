import { AppIcon } from '../../../components/icons/AppIcons';
import { isLoanArchived } from '../../../utils/loanFilterResolver';
import React from 'react';
import {
  Archive,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  CalendarClock,
  Handshake,
  ChevronDown,
  Wallet,
  Hash,
  ShieldAlert,
  ShieldCheck,
  ShieldX
} from 'lucide-react';
import { Loan } from '../../../types';
import { RiskProfile } from '../../../domain/finance/riskAnalysis';
import { formatMoney, formatShortName } from '../../../utils/formatters';
import { getDueBadgeLabel, getDueBadgeStyle } from './helpers';
import { translateBillingCycle } from '../../../utils/translationHelpers';
import { rebuildLoanStateFromLedger, ZERO_BALANCE_THRESHOLD } from '../../../domain/finance/calculations';
import { getDisplayedLoanBalance } from '../../../domain/finance/displayedBalance';
import { isPaymentOfferActive } from '../../../services/paymentOffers.service';
import { formatBRDate } from '../../../utils/dateHelpers';
import { extraTermBadgeLabel, getExtraTerm } from '../../../domain/finance/extraTerm';

interface HeaderProps {
  loan: Loan;
  debtorNameSafe: string;
  isFullyFinalized: boolean;
  isLate: boolean;
  hasActiveAgreement: boolean;
  daysUntilDue: number; // regra: >0 faltam dias, 0 hoje, <0 vencido
  nextDueDate: string | null | undefined;
  iconStyle: string;
  isStealthMode?: boolean;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onNavigate?: (id: string) => void;
  onMarkAsBilled?: (loan: Loan) => void | Promise<void>;
  riskProfile?: RiskProfile;
  isCapitalOnlyRecovery?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  loan,
  debtorNameSafe,
  isFullyFinalized,
  isLate,
  hasActiveAgreement,
  daysUntilDue,
  nextDueDate,
  iconStyle,
  isStealthMode,
  isExpanded,
  onToggleExpand,
  onNavigate,
  onMarkAsBilled,
  riskProfile,
  isCapitalOnlyRecovery
}) => {
  const isOverdueByDays = daysUntilDue < 0;
  const isDueSoon = !isFullyFinalized && daysUntilDue >= 0 && daysUntilDue <= 3;

  // Lógica de 24h e Countdown
  const [timeLeft, setTimeLeft] = React.useState<string | null>(null);

  const checkIsLocked = React.useCallback((lastBilledAt: string | null | undefined) => {
    if (!lastBilledAt || lastBilledAt === '') return false;
    const lastBilled = new Date(lastBilledAt).getTime();
    if (isNaN(lastBilled)) return false;
    const now = new Date().getTime();
    const diff = now - lastBilled;
    const twentyFourHours = 24 * 60 * 60 * 1000;
    return diff > 0 && diff < twentyFourHours;
  }, []);

  const [isLocked, setIsLocked] = React.useState(() => checkIsLocked(loan.last_billed_at));
  const [localLastBilledAt, setLocalLastBilledAt] = React.useState<string | null>(null);
  const lastClickedRef = React.useRef<number>(0);
  const effectiveLastBilledAt = localLastBilledAt || loan.last_billed_at;

  React.useEffect(() => {
    const now = Date.now();
    if (now - lastClickedRef.current > 3000) {
      setIsLocked(checkIsLocked(effectiveLastBilledAt));
    }

    if (!effectiveLastBilledAt) {
      setIsLocked(false);
      setTimeLeft(null);
      return;
    }

    const timer = setInterval(() => {
      const nowTs = Date.now();
      if (nowTs - lastClickedRef.current < 3000) return;

      const lastBilled = new Date(effectiveLastBilledAt).getTime();
      const now = new Date().getTime();
      const diff = now - lastBilled;
      const twentyFourHours = 24 * 60 * 60 * 1000;

      if (diff < twentyFourHours) {
        const remaining = twentyFourHours - diff;
        const hours = Math.floor(remaining / (1000 * 60 * 60));
        const minutes = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));
        setTimeLeft(`${hours}h ${minutes}m`);
        setIsLocked(true);
      } else {
        setTimeLeft(null);
        setIsLocked(false);
        setLocalLastBilledAt(null);
      }
    }, 60_000);

    return () => clearInterval(timer);
  }, [effectiveLastBilledAt, checkIsLocked]);

  const clientAvatarUrl = String(loan.clientAvatarUrl || '').trim();
  // Saldo em aberto e sua composição usam o mesmo estado reconciliado.
  const amountBreakdown = React.useMemo(() => {
    const balance = getDisplayedLoanBalance(rebuildLoanStateFromLedger(loan));
    const capital = Math.max(0, Number(balance.principalRemaining) || 0);
    const juros = Math.max(0, (Number(balance.interestRemaining) || 0) + (Number(balance.lateFeeRemaining) || 0));
    const total = Math.max(0, Number(balance.totalRemaining) || 0);
    return { capital, juros, total, shouldShow: total > ZERO_BALANCE_THRESHOLD };
  }, [loan]);
  const activePaymentOffer = (loan.installments || []).find((installment) =>
    isPaymentOfferActive(installment)
  );
  // Uma condição de pagamento vigente substitui o valor cobrado na parcela,
  // sem alterar a decomposição contábil de capital e juros.
  const displayAmount = activePaymentOffer && loan.installments.length === 1
    ? Math.max(0, Number(activePaymentOffer.paymentOfferAmount || 0))
    : amountBreakdown.total;

  const shortDueDate = nextDueDate ? formatBRDate(nextDueDate).slice(0, 5) : null;
  const archived = isLoanArchived(loan);
  const extraTerm = getExtraTerm(loan);
  const extraTermLabel = !archived && !isFullyFinalized ? extraTermBadgeLabel(loan) : null;
  const dueHeadline = React.useMemo(() => {
    if (archived) return 'Arquivado';
    if (isFullyFinalized) return 'Quitado';
    if (extraTermLabel) return extraTermLabel;
    const statusLabel = daysUntilDue > 3
      ? `Em ${daysUntilDue}d`
      : getDueBadgeLabel(daysUntilDue);
    if (shortDueDate) {
      return daysUntilDue > 3
        ? `Vence ${shortDueDate} • ${statusLabel}`
        : `${statusLabel} • ${shortDueDate}`;
    }
    return statusLabel;
  }, [daysUntilDue, isFullyFinalized, archived, shortDueDate, extraTermLabel]);

  const amountSummaryLabel = React.useMemo(() => {
    if (isFullyFinalized) return 'Contrato finalizado';
    if (activePaymentOffer && loan.installments.length === 1) {
      return `Condição • Cap ${formatMoney(amountBreakdown.capital, isStealthMode)}`;
    }
    return `Cap ${formatMoney(amountBreakdown.capital, isStealthMode)} • Juros ${formatMoney(amountBreakdown.juros, isStealthMode)}`;
  }, [activePaymentOffer, amountBreakdown.capital, amountBreakdown.juros, isFullyFinalized, isStealthMode, loan.installments.length]);

  const activeOfferLabel = activePaymentOffer
    ? Number(activePaymentOffer.paymentOfferDiscountPercent || 0) > 0
      ? `Desconto ${Number(activePaymentOffer.paymentOfferDiscountPercent).toLocaleString('pt-BR')}% |`
      : Number(activePaymentOffer.paymentOfferDiscountValue || activePaymentOffer.paymentOfferDiscountApplied || 0) > 0
        ? `${formatMoney(
            Number(activePaymentOffer.paymentOfferDiscountValue || activePaymentOffer.paymentOfferDiscountApplied),
            isStealthMode
          )} |`
        : ''
    : '';

  // Badges refinados
  let Badge = null;
  if (archived) {
    Badge = (
      <div className="flex min-w-0 max-w-full items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-amber-400">
        <Archive size={8} />
        <span className="truncate text-[7px] font-black uppercase">Arquivado</span>
      </div>
    );
  } else if (isCapitalOnlyRecovery && !isFullyFinalized) {
    Badge = (
      <div className="flex min-w-0 max-w-full items-center gap-1 rounded-md border border-rose-600/40 bg-rose-600/20 px-1.5 py-0.5 text-rose-500">
        <ShieldAlert size={8} />
        <span className="truncate text-[7px] font-black uppercase">Somente Capital</span>
      </div>
    );
  } else if (isFullyFinalized) {
    Badge = (
      <div className="flex min-w-0 max-w-full items-center gap-1 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-500">
        <CheckCircle2 size={8} />
        <span className="truncate text-[7px] font-black uppercase">Finalizado</span>
      </div>
    );
  } else if (extraTermLabel) {
    Badge = (
      <div className="flex min-w-0 max-w-full items-center gap-1 rounded-md border border-sky-500/30 bg-sky-500/15 px-1.5 py-0.5 text-sky-400">
        <CalendarClock size={8} />
        <span className="truncate text-[7px] font-black uppercase">{extraTermLabel}</span>
      </div>
    );
  } else if (hasActiveAgreement) {
    Badge = (
      <div className="flex min-w-0 max-w-full items-center gap-1 rounded-md border border-indigo-500/20 bg-indigo-500/10 px-1.5 py-0.5 text-indigo-400">
        <Handshake size={8} />
        <span className="truncate text-[7px] font-black uppercase">Renegociado</span>
      </div>
    );
  } else if (isOverdueByDays) {
    const { cls } = getDueBadgeStyle(daysUntilDue);
    Badge = (
      <div className={`flex min-w-0 max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 ${cls}`}>
        <AlertTriangle size={8} />
        <span className="truncate text-[7px] font-black uppercase">Atrasado</span>
      </div>
    );
  } else if (isDueSoon) {
    const { cls } = getDueBadgeStyle(daysUntilDue);
    Badge = (
      <div className={`flex min-w-0 max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 ${cls}`}>
        <CalendarClock size={8} />
        <span className="truncate text-[7px] font-black uppercase">{getDueBadgeLabel(daysUntilDue)}</span>
      </div>
    );
  }

  // Risk Badge logic
  let RiskBadge = null;
  if (riskProfile && !isFullyFinalized && !isCapitalOnlyRecovery && !archived) {
    const { level, flags, isPotentialDefaulter, category, label } = riskProfile;

    let config = { icon: ShieldCheck, color: 'text-slate-500', bg: 'bg-slate-500/10', border: 'border-slate-500/20', label: 'Risco Baixo' };

    if (isPotentialDefaulter) {
       config = { icon: ShieldX, color: 'text-rose-600', bg: 'bg-rose-600/20', border: 'border-rose-600/40', label };
    } else if (category === 'DOCUMENTAL') {
       config = { icon: ShieldAlert, color: 'text-sky-400', bg: 'bg-sky-500/10', border: 'border-sky-500/20', label };
    } else if (category === 'HISTORICO' && level === 'BAIXO') {
       config = { icon: ShieldAlert, color: 'text-violet-400', bg: 'bg-violet-500/10', border: 'border-violet-500/20', label };
    } else if (category === 'COBRANCA' && level === 'BAIXO') {
       config = { icon: ShieldAlert, color: 'text-amber-400', bg: 'bg-amber-500/10', border: 'border-amber-500/20', label };
    } else if (level === 'CRITICO') {
       config = { icon: ShieldX, color: 'text-rose-500', bg: 'bg-rose-500/10', border: 'border-rose-500/20', label };
    } else if (level === 'ALTO') {
       config = { icon: ShieldAlert, color: 'text-orange-500', bg: 'bg-orange-500/10', border: 'border-orange-500/20', label };
    } else if (level === 'MODERADO') {
       config = { icon: ShieldAlert, color: 'text-amber-500', bg: 'bg-amber-500/10', border: 'border-amber-500/20', label };
    }

    if (level !== 'BAIXO' || category !== 'REGULAR' || isPotentialDefaulter) {
      RiskBadge = (
        <div
          className={`flex min-w-0 max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 ${config.bg} ${config.color} ${config.border}`}
          title={flags.join('\n')}
        >
          <config.icon size={8} />
          <span className="truncate text-[7px] font-black uppercase">{config.label}</span>
        </div>
      );
    }
  }

  const compactBadges: Array<{ key: string; label: string; node: React.ReactNode }> = [];
  if (RiskBadge) compactBadges.push({ key: 'risk', label: riskProfile?.label || 'Risco', node: RiskBadge });
  if (Badge) compactBadges.push({ key: 'status', label: extraTermLabel || getDueBadgeLabel(daysUntilDue), node: Badge });
  // Com prazo extra vigente o selo do prazo já explica a pausa (e, congelado,
  // a condição por parcela é a trava interna do valor, não uma oferta à parte).
  if (activePaymentOffer && !extraTerm.active) {
    const offerLabel = `${activeOfferLabel} ${activePaymentOffer.paymentOfferType === 'INTEREST_RENEWAL' ? 'Renovação' : 'Condição'} até ${formatBRDate(activePaymentOffer.paymentOfferValidUntil)}`;
    compactBadges.push({
      key: 'offer',
      label: offerLabel,
      node: (
        <div className="flex min-w-0 max-w-full items-center gap-1 rounded-md border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-amber-400">
          <CalendarClock size={8} className="shrink-0" />
          <span className="truncate text-[7px] font-black uppercase">{offerLabel}</span>
        </div>
      ),
    });
  }
  const billingCycleLabel = translateBillingCycle(loan.billingCycle);
  compactBadges.push({
    key: 'cycle',
    label: billingCycleLabel,
    node: <span className="shrink-0 rounded-sm border border-slate-700/50 bg-slate-800/50 px-1.5 py-0.5 text-[7px] font-black uppercase text-slate-500">{billingCycleLabel}</span>,
  });
  const primaryBadge = compactBadges[0];
  const hiddenBadges = compactBadges.slice(1);

  return (
    <div className="relative flex w-full h-full flex-col justify-between gap-2">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="relative shrink-0">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onNavigate?.(loan.id);
              }}
              className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 shadow-sm transition-all hover:scale-105 active:scale-95 border border-slate-700/50 ${clientAvatarUrl ? iconStyle : 'bg-slate-900'}`}
              title="Abrir Contrato"
            >
              {clientAvatarUrl ? (
                <img
                  src={clientAvatarUrl}
                  alt={debtorNameSafe}
                  className="w-full h-full rounded-lg object-cover"
                />
              ) : (
                isFullyFinalized ? <AppIcon name="contractDone" size={26} /> : archived ? <AppIcon name="archived" size={26} /> : isCapitalOnlyRecovery ? <AppIcon name="contractCapital" size={26} /> : (isOverdueByDays || isLate) ? <AppIcon name="contractLate" size={26} /> : <AppIcon name="calendar" size={26} />
              )}
            </button>
          </div>

          <div className="min-w-0 flex flex-col flex-1 justify-center">
            <h3 className="client-name font-black text-white uppercase leading-tight w-full truncate">
              {formatShortName(debtorNameSafe)}
            </h3>

            <div className="mt-1 flex min-w-0 max-w-full flex-nowrap items-center gap-1.5 overflow-hidden pr-1">
              <div className="min-w-0 overflow-hidden">{primaryBadge?.node}</div>
              {hiddenBadges.length > 0 && (
                <span
                  className="shrink-0 rounded-md border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[7px] font-black text-slate-300"
                  title={hiddenBadges.map((item) => item.label).join(' • ')}
                  aria-label={`Mais ${hiddenBadges.length} informações: ${hiddenBadges.map((item) => item.label).join(', ')}`}
                >
                  +{hiddenBadges.length}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="shrink-0 flex items-center justify-end gap-1 max-w-[9.5rem] sm:max-w-none">
          {!archived && isOverdueByDays && !isFullyFinalized && (
             <div className="animate-in fade-in zoom-in duration-300 flex items-center justify-end gap-1.5 flex-wrap">
                {(loan.billing_count || 0) > 0 && (
                    <div className="px-1.5 py-0.5 bg-slate-800 text-slate-400 rounded-md border border-slate-700 font-black text-[7px] uppercase">
                    Int: {loan.billing_count}
                  </div>
                )}

                {isLocked ? (
                  <div className="flex flex-col items-end">
                    <div className="flex items-center gap-1 px-2 py-1 bg-emerald-500/10 text-emerald-500 rounded-md border border-emerald-500/20">
                      <span className="text-[8px] font-black uppercase">Cobrado</span>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      lastClickedRef.current = Date.now();
                      setLocalLastBilledAt(new Date(lastClickedRef.current).toISOString());
                      setIsLocked(true);
                      try {
                        await onMarkAsBilled?.(loan);
                      } catch {
                        lastClickedRef.current = 0;
                        setLocalLastBilledAt(null);
                        setIsLocked(false);
                      }
                    }}
                    className="flex items-center gap-1 px-2 py-1 bg-rose-500 hover:bg-rose-600 text-white rounded-md border border-rose-400 shadow-sm shadow-rose-500/20 transition-all active:scale-95 animate-pulse"
                  >
                    <span className="text-[8px] font-black uppercase">Cobrar</span>
                  </button>
                )}
             </div>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand?.();
            }}
            aria-expanded={Boolean(isExpanded)}
            aria-label={isExpanded ? 'Recolher detalhes do contrato' : 'Ver detalhes do contrato'}
            title={isExpanded ? 'Recolher contrato' : 'Expandir contrato'}
            className="group/expand inline-flex size-11 shrink-0 touch-manipulation items-center justify-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400"
          >
            <span aria-hidden="true" className={`inline-flex size-6 items-center justify-center rounded-md transition-colors group-hover/expand:bg-slate-800 group-active/expand:bg-slate-700 ${isExpanded ? 'bg-blue-500/15 text-blue-300' : 'text-slate-300 group-hover/expand:text-white'}`}>
              <ChevronDown size={18} strokeWidth={2} className={`motion-safe:transition-transform motion-safe:duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
            </span>
          </button>
        </div>
      </div>

      <div className="border-t border-slate-800/30 pt-2 space-y-2">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <div className="flex shrink-0 items-center gap-0.5 rounded-sm border border-slate-800/50 bg-slate-950/30 px-1.5 py-0.5 text-[8px] font-bold uppercase text-slate-400">
                <Hash size={8} />
                <span>{loan.id.substring(0, 6)}</span>
              </div>
              {!(isExpanded && amountBreakdown.shouldShow) && (
                <div className="flex min-w-0 items-center gap-1 text-slate-400">
                  <Wallet size={10} className="shrink-0 opacity-60" />
                  <span className="text-[8px] font-black uppercase leading-tight">{amountSummaryLabel}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end justify-end">
            {!isFullyFinalized && (
              <span className={`mb-0.5 whitespace-nowrap text-[8px] font-black uppercase leading-none sm:text-[9px] ${
                archived
                  ? 'text-amber-400'
                  : isOverdueByDays
                  ? 'text-rose-500/80'
                  : isDueSoon
                    ? daysUntilDue <= 1
                      ? 'font-black text-amber-300 drop-shadow-[0_0_5px_rgba(251,191,36,0.35)]'
                      : 'text-amber-400'
                    : 'text-slate-400'
              }`}>
                {dueHeadline}
              </span>
            )}
            <span className={`whitespace-nowrap text-lg sm:text-xl font-black leading-none text-right tabular-nums transition-all ${
              archived && !isFullyFinalized
                ? 'text-slate-100'
                : (isOverdueByDays || (isLate && !hasActiveAgreement))
                ? 'text-rose-500 drop-shadow-[0_0_8px_rgba(244,63,94,0.3)]'
                : isFullyFinalized
                  ? 'text-emerald-400'
                  : 'text-white'
            }`}>
              {formatMoney(displayAmount, isStealthMode)}
            </span>
            {!isFullyFinalized && isExpanded && (
              <span className="mt-1 text-[9px] font-semibold text-slate-400">{activePaymentOffer && loan.installments.length === 1 ? 'Valor negociado' : 'Saldo em aberto'}</span>
            )}
          </div>
        </div>

        {isExpanded && amountBreakdown.shouldShow && (
          <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-800/70 bg-slate-950/60 px-2.5 py-2">
            <div className="min-w-0">
              <span className="block text-[9px] font-semibold uppercase tracking-wide text-slate-400">Capital em aberto</span>
              <strong className="mt-0.5 block break-words text-[11px] font-bold tabular-nums text-slate-200 sm:text-xs">
                {formatMoney(amountBreakdown.capital, isStealthMode)}
              </strong>
            </div>
            <div className="min-w-0 text-center">
              <span className="block text-[9px] font-semibold uppercase tracking-wide text-slate-400">Juros e encargos</span>
              <strong className={`mt-0.5 block break-words text-[11px] font-bold tabular-nums sm:text-xs ${amountBreakdown.juros > ZERO_BALANCE_THRESHOLD ? 'text-rose-400' : 'text-slate-300'}`}>
                {formatMoney(amountBreakdown.juros, isStealthMode)}
              </strong>
            </div>
            <div className="min-w-0 text-right">
              <span className="block text-[9px] font-semibold uppercase tracking-wide text-slate-400">Saldo em aberto</span>
              <strong className="mt-0.5 block break-words text-[11px] font-bold tabular-nums text-slate-200 sm:text-xs">
                {formatMoney(amountBreakdown.total, isStealthMode)}
              </strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
