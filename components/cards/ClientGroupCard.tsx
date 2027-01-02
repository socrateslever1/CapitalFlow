import React, { useState } from 'react';
import {
    AlertCircle,
    Archive,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    CalendarClock,
    Copy,
    Link as LinkIcon,
    Layers,
    MessageSquare,
    RefreshCcw,
    ShieldAlert,
    User,
    Wallet,
} from 'lucide-react';
import { ClientGroup, isLoanArchivedForDashboard } from '../../domain/dashboard/loanGrouping';
import { capitalizeName, formatMoney, formatShortName } from '../../utils/formatters';
import { parseDateOnlyUTC, todayDateOnlyUTC } from '../../utils/dateHelpers';
import { LoanCard } from './LoanCard';
import { ExtraTermModal } from './components/ExtraTermModal';
import { useStableExpandedCardFocus } from './hooks/useStableExpandedCardFocus';
import { useExpandedCardBack } from './hooks/useExpandedCardBack';

interface ClientGroupCardProps {
    group: ClientGroup;
    passThroughProps: any;
    isStealthMode: boolean;
    onOpenClient?: (clientId: string | null | undefined, clientName: string) => void;
}

export const ClientGroupCard: React.FC<ClientGroupCardProps> = ({ group, passThroughProps, isStealthMode, onOpenClient }) => {
    const { selectedLoanId, setSelectedLoanId } = passThroughProps;
    const hasSelectedLoan = selectedLoanId && group.loans.some(l => l.id === selectedLoanId);
    const isGroupSelected = selectedLoanId === 'GROUP_' + group.id;
    const isExpanded = hasSelectedLoan || isGroupSelected;
    const [showArchiveChoices, setShowArchiveChoices] = useState(false);
    const [billFilter, setBillFilter] = useState<'ALL' | 'OVERDUE' | null>(null);
    const [showUnifyChoices, setShowUnifyChoices] = useState(false);
    const [showPortalChoices, setShowPortalChoices] = useState(false);
    const [showExtraTermChoices, setShowExtraTermChoices] = useState(false);
    const [extraTermLoan, setExtraTermLoan] = useState<any>(null);

    const actionPanelFocusKey = `${showArchiveChoices}:${billFilter || ''}:${showUnifyChoices}:${showPortalChoices}:${showExtraTermChoices}`;
    const { ref: cardRef, focusCard, prepareForCollapse } = useStableExpandedCardFocus<HTMLDivElement>(
        isExpanded,
        actionPanelFocusKey
    );

    const getNextOpenDueDate = (loan: any) => {
        const hasActiveAgreement = !!loan.activeAgreement && ['ACTIVE', 'ATIVO'].includes(String(loan.activeAgreement.status).toUpperCase());
        const list = hasActiveAgreement && Array.isArray(loan.activeAgreement?.installments)
            ? loan.activeAgreement.installments
            : loan.installments;
        const next = list?.find((inst: any) => {
            const status = String(inst?.status || '').toUpperCase();
            if (['PAID', 'PAGO', 'QUITADO', 'RENEGOCIADO', 'CANCELADO'].includes(status)) return false;
            const open = hasActiveAgreement
                ? Math.max(0, Number(inst?.amount || 0) - Number(inst?.paidAmount || 0))
                : Number(inst?.principalRemaining || 0) +
                  Number(inst?.interestRemaining || 0) +
                  Number(inst?.lateFeeAccrued || 0);
            return open > 0.5;
        });
        return next?.dueDate ? parseDateOnlyUTC(next.dueDate) : null;
    };

    const today = todayDateOnlyUTC();
    const activeLoans = group.loans.filter((loan) => !isLoanArchivedForDashboard(loan));

    const overdueLoans = activeLoans.filter((loan) => {
        const due = getNextOpenDueDate(loan);
        return !!due && due.getTime() < today.getTime();
    });

    const getLoanOpenAmount = (loan: any) => {
        const installmentsTotal = (loan.installments || []).reduce((total: number, inst: any) => {
            const status = String(inst?.status || '').toUpperCase();
            if (['PAID', 'PAGO', 'QUITADO', 'CANCELADO', 'RENEGOCIADO'].includes(status)) return total;
            return total +
                Number(inst?.principalRemaining || 0) +
                Number(inst?.interestRemaining || 0) +
                Number(inst?.lateFeeAccrued || 0);
        }, 0);

        return installmentsTotal > 0.5
            ? installmentsTotal
            : Number(loan?.totalDebt || loan?.currentDebt || loan?.amount || 0);
    };

    const activeLoanIndicators = activeLoans
        .filter((loan) => getLoanOpenAmount(loan) > 0.5)
        .map((loan, index) => {
            const due = getNextOpenDueDate(loan);
            const diffDays = due ? Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) : null;
            const status = due && due.getTime() < today.getTime()
                ? 'OVERDUE'
                : diffDays !== null && diffDays >= 0 && diffDays <= 3
                    ? 'DUE_SOON'
                    : 'OK';
            const colorClass = status === 'OVERDUE'
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                : status === 'DUE_SOON'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                    : 'border-blue-500/40 bg-blue-500/10 text-blue-300';

            return {
                id: loan.id,
                label: formatMoney(getLoanOpenAmount(loan), isStealthMode),
                colorClass,
            };
        });
    const hasPendingPortalAction = group.loans.some((loan: any) => {
        const hasPaymentSignal = (loan.paymentSignals || []).some((signal: any) => {
            const status = String(signal?.status || '').toUpperCase();
            return ['PENDENTE', 'PENDING'].includes(status) || !!signal?.comprovante_url || !!signal?.comprovanteUrl;
        });
        const hasPortalFile = (loan.portalFiles || []).some((file: any) => {
            const status = String(file?.status || '').toUpperCase();
            return file?.direction === 'CLIENT_TO_OPERATOR' && ['PENDING', 'PENDENTE'].includes(status);
        });
        return hasPaymentSignal || hasPortalFile || Number(loan.supportUnreadCount || 0) > 0;
    });

    const handleRenegotiateAll = (e: React.MouseEvent) => {
        e.stopPropagation();
        keepGroupOpen();
        passThroughProps.onRenegotiate?.(activeLoans);
    };

    const handleBillLoan = async (e: React.MouseEvent, loan: any) => {
        e.stopPropagation();
        if (!loan) return;
        keepGroupOpen();
        try {
            await passThroughProps.onMarkAsBilled?.(loan);
        } catch {
            // O callback já exibe o erro e mantém o botão disponível para nova tentativa.
        }
    };

    const handleArchiveSelection = (e: React.MouseEvent, loans: any[]) => {
        e.stopPropagation();
        keepGroupOpen();
        loans.filter(Boolean).forEach((loan) => passThroughProps.onArchive?.(loan));
        setShowArchiveChoices(false);
    };

    const handlePortalSelection = (e: React.MouseEvent, loan: any) => {
        e.stopPropagation();
        if (!loan) return;
        keepGroupOpen();
        passThroughProps.onPortalLink?.(loan);
        setShowPortalChoices(false);
    };

    const closeActionPanels = () => {
        setBillFilter(null);
        setShowArchiveChoices(false);
        setShowUnifyChoices(false);
        setShowPortalChoices(false);
        setShowExtraTermChoices(false);
    };

    const hasGroupCard = !(group.isStandalone && group.loans.length === 1);
    const canCloseGroup = Boolean(hasGroupCard && isExpanded && setSelectedLoanId);
    const hasActionPanel = Boolean(billFilter || showArchiveChoices || showUnifyChoices || showPortalChoices || showExtraTermChoices);
    useExpandedCardBack(canCloseGroup && hasActionPanel, cardRef, closeActionPanels, 2);
    useExpandedCardBack(canCloseGroup, cardRef, () => {
        prepareForCollapse();
        closeActionPanels();
        setSelectedLoanId(null);
    });

    const keepGroupOpen = () => {
        if (!isExpanded && setSelectedLoanId) {
            setSelectedLoanId('GROUP_' + group.id);
        }
        window.setTimeout(() => focusCard(), 0);
    };

    const billChoices = billFilter === 'OVERDUE' ? overdueLoans : activeLoans;

    const billFilterLabel = billFilter === 'OVERDUE' ? 'Contratos vencidos' : 'Todos os contratos';

    if (group.isStandalone && group.loans.length === 1) {
        const loan = group.loans[0];
        return (
            <LoanCard
                loan={loan}
                {...passThroughProps}
                onNavigate={passThroughProps.onNavigate}
            />
        );
    }

    let borderLeftColor = 'border-l-blue-500';
    let icon = <User className="text-slate-400" size={20} />;
    let statusText = 'Regular';
    let statusTextColor = 'text-slate-400';

    if (group.hasCapitalOnlyRecovery) {
        borderLeftColor = 'border-l-rose-600';
        icon = <ShieldAlert className="text-rose-500" size={20} />;
        statusText = 'Somente Capital';
        statusTextColor = 'text-rose-500';
    } else if (group.status === 'CRITICAL') {
        borderLeftColor = 'border-l-rose-500 cf-overdue-card-pulse';
        icon = <ShieldAlert className="text-rose-500" size={20} />;
        statusText = 'Risco Crítico';
        statusTextColor = 'text-rose-500';
    } else if (group.status === 'LATE') {
        borderLeftColor = 'border-l-amber-500 cf-overdue-card-pulse';
        icon = <AlertCircle className="text-amber-500" size={20} />;
        statusText = 'Em Atraso';
        statusTextColor = 'text-amber-500';
    } else if (group.status === 'PAID') {
        borderLeftColor = 'border-l-emerald-500';
        icon = <CheckCircle2 className="text-emerald-500" size={20} />;
        statusText = 'Sem Pendências';
        statusTextColor = 'text-emerald-500';
    } else if (group.status === 'ARCHIVED') {
        borderLeftColor = 'border-l-amber-500';
        icon = <Archive className="text-amber-400" size={20} />;
        statusText = 'Arquivado';
        statusTextColor = 'text-amber-400';
    }

    const handleCardClick = () => {
        if (!isExpanded && setSelectedLoanId) {
            setSelectedLoanId('GROUP_' + group.id);
            window.setTimeout(() => focusCard(), 0);
        }
    };

    const handleToggleGroup = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (setSelectedLoanId) {
            if (isExpanded) {
                prepareForCollapse();
            }
            setSelectedLoanId(isExpanded ? null : 'GROUP_' + group.id);
            if (!isExpanded) {
                window.setTimeout(() => focusCard(), 0);
            }
        }
    };

    const handleOpenClient = (e: React.MouseEvent) => {
        if (!onOpenClient) return;
        e.stopPropagation();
        onOpenClient(group.clientId, group.clientName);
    };

    return (
        <div ref={cardRef} className={`responsive-card relative w-full scroll-mt-24 overflow-hidden transition-all duration-300 rounded-lg border border-slate-800 bg-slate-900 hover:border-slate-700 hover:shadow-xl hover:shadow-slate-900/50 group cursor-pointer border-l-4 ${borderLeftColor} ${hasPendingPortalAction ? 'cf-portal-action-pulse' : ''} ${isExpanded ? 'z-10 ring-2 ring-blue-400/70 shadow-[0_0_0_1px_rgba(96,165,250,0.2),0_20px_45px_rgba(2,6,23,0.65)]' : 'h-[7.25rem]'}`}>
            <div
                className="flex flex-col justify-between gap-2 relative h-full"
                onClick={handleCardClick}
            >
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                    <div
                        className="flex items-center gap-3 min-w-0 flex-1"
                    >
                        <div className="relative shrink-0">
                            {group.avatarUrl ? (
                                <img src={group.avatarUrl} className="w-11 h-11 rounded-lg object-cover border border-slate-700/50" alt={group.clientName} />
                            ) : (
                                <div className="w-11 h-11 rounded-lg bg-slate-800 flex items-center justify-center border border-slate-700/50 shadow-sm">
                                    {icon}
                                </div>
                            )}
                            <button
                                onClick={handleToggleGroup}
                                className="absolute -bottom-1 -right-1 bg-slate-900 rounded-md p-1 border border-slate-700 hover:bg-slate-800 transition-colors"
                            >
                                {isExpanded ? <ChevronUp size={14} className="text-white" /> : <ChevronDown size={14} className="text-white" />}
                            </button>
                        </div>

                        <div className="min-w-0 flex flex-col flex-1 justify-center">
                            <h3 title={capitalizeName(group.clientName)} className="client-name font-black text-white uppercase leading-tight truncate w-full">
                                {capitalizeName(group.clientName)}
                            </h3>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1 min-w-0">
                                <span className={`text-[7px] font-black uppercase px-1.5 py-0.5 rounded border bg-slate-950/50 ${statusTextColor} border-current opacity-80 whitespace-nowrap`}>
                                    {statusText}
                                </span>
                                {activeLoanIndicators.length > 0 && activeLoanIndicators.slice(0, 1).map((item) => (
                                    <span
                                        key={item.id}
                                        className={`min-w-0 max-w-[4.75rem] truncate rounded-md border px-1.5 py-0.5 text-[7px] font-black uppercase ${item.colorClass}`}
                                        title={item.label}
                                    >
                                        {item.label}
                                    </span>
                                ))}
                                {activeLoanIndicators.length > 1 && (
                                    <span className="rounded-md border border-slate-700 bg-slate-950/60 px-1.5 py-0.5 text-[7px] font-black uppercase text-slate-400">
                                        +{activeLoanIndicators.length - 1}
                                    </span>
                                )}
                                <span className="text-[7px] px-1.5 py-0.5 rounded border border-slate-800 bg-slate-950/30 text-slate-500 font-bold uppercase flex items-center gap-1 whitespace-nowrap">
                                    <Layers size={8} /> {group.contractCount}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>



                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 pt-2 border-t border-slate-800/30">
                    <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5 text-slate-500">
                            <Wallet size={10} className="opacity-50" />
                            <span className="text-[8px] font-black uppercase">Divida Total</span>
                        </div>
                    </div>
                    <div className="min-w-0 flex flex-col items-end">
                        <span className={`text-lg sm:text-xl font-black leading-none text-right transition-all ${group.totalDebt < 0.1 ? 'text-emerald-400' : 'text-white'}`}>
                            {formatMoney(group.totalDebt, isStealthMode)}
                        </span>
                    </div>
                </div>
            </div>

            {isExpanded && (
                <div className="bg-slate-950/50 p-3 sm:p-4 space-y-4 border-t border-slate-800 animate-in slide-in-from-top-2 duration-300">
                    <p className="text-[10px] text-slate-500 font-bold uppercase text-center mb-2">Detalhamento dos Contratos</p>
                    {group.loans.map(loan => (
                        <LoanCard
                            key={loan.id}
                            loan={loan}
                            {...passThroughProps}
                            isExpanded={selectedLoanId === loan.id}
                            onToggleExpand={() => {
                                if (!setSelectedLoanId) return;
                                setSelectedLoanId(
                                    selectedLoanId === loan.id
                                        ? 'GROUP_' + group.id
                                        : loan.id
                                );
                            }}
                            onNavigate={passThroughProps.onNavigate}
                        />
                    ))}

                    <div className="pt-3 border-t border-slate-800/60 space-y-3">
                        <div className="flex flex-wrap gap-2">
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    keepGroupOpen();
                                    handleOpenClient(e);
                                    closeActionPanels();
                                }}
                                className="flex min-h-[48px] min-w-0 flex-1 basis-[calc(25%-0.375rem)] flex-col items-center justify-center gap-[6px] rounded-lg border border-slate-800 bg-slate-900 px-[6px] py-[8px] text-slate-400 transition-all hover:bg-slate-800 hover:text-white"
                            >
                                <User size={15} className="shrink-0" />
                                <span className="break-words text-center text-[10px] font-black uppercase leading-tight">Cliente</span>
                            </button>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    keepGroupOpen();
                                    setShowPortalChoices((current) => !current);
                                    setBillFilter(null);
                                    setShowArchiveChoices(false);
                                    setShowUnifyChoices(false);
                                    setShowExtraTermChoices(false);
                                }}
                                className="flex min-h-[48px] min-w-0 flex-1 basis-[calc(25%-0.375rem)] flex-col items-center justify-center gap-[6px] rounded-lg border border-blue-500/20 bg-blue-600/10 px-[6px] py-[8px] text-blue-400 transition-all hover:bg-blue-600 hover:text-white"
                            >
                                <LinkIcon size={15} className="shrink-0" />
                                <span className="break-words text-center text-[10px] font-black uppercase leading-tight">Portal</span>
                            </button>
                            <button
                                type="button"
                                aria-pressed={billFilter === 'ALL'}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    keepGroupOpen();
                                    setBillFilter((current) => current === 'ALL' ? null : 'ALL');
                                    setShowArchiveChoices(false);
                                    setShowUnifyChoices(false);
                                    setShowPortalChoices(false);
                                    setShowExtraTermChoices(false);
                                }}
                                className={`flex min-h-[48px] min-w-0 flex-1 basis-[calc(25%-0.375rem)] flex-col items-center justify-center gap-[6px] rounded-lg border px-[6px] py-[8px] transition-all ${billFilter === 'ALL' ? 'border-emerald-400 bg-emerald-600 text-white' : 'border-emerald-500/20 bg-emerald-600/10 text-emerald-400 hover:bg-emerald-600 hover:text-white'}`}
                            >
                                <MessageSquare size={15} className="shrink-0" />
                                <span className="break-words text-center text-[10px] font-black uppercase leading-tight">Cobrar</span>
                            </button>
                            <button
                                type="button"
                                aria-pressed={billFilter === 'OVERDUE'}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    keepGroupOpen();
                                    setBillFilter((current) => current === 'OVERDUE' ? null : 'OVERDUE');
                                    setShowArchiveChoices(false);
                                    setShowUnifyChoices(false);
                                    setShowPortalChoices(false);
                                    setShowExtraTermChoices(false);
                                }}
                                className={`flex min-h-[48px] min-w-0 flex-1 basis-[calc(25%-0.375rem)] flex-col items-center justify-center gap-[6px] rounded-lg border px-[6px] py-[8px] transition-all ${billFilter === 'OVERDUE' ? 'border-rose-400 bg-rose-600 text-white' : 'border-rose-500/20 bg-rose-600/10 text-rose-400 hover:bg-rose-600 hover:text-white'}`}
                            >
                                <AlertCircle size={15} className="shrink-0" />
                                <span className="break-words text-center text-[10px] font-black uppercase leading-tight">
                                    Vencidas{overdueLoans.length > 0 ? ` (${overdueLoans.length})` : ''}
                                </span>
                            </button>
                            <button
                                type="button"
                                aria-pressed={showExtraTermChoices}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    keepGroupOpen();
                                    setBillFilter(null);
                                    setShowArchiveChoices(false);
                                    setShowUnifyChoices(false);
                                    setShowPortalChoices(false);
                                    if (activeLoans.length === 1) {
                                        setShowExtraTermChoices(false);
                                        setExtraTermLoan(activeLoans[0]);
                                    } else {
                                        setShowExtraTermChoices((current) => !current);
                                    }
                                }}
                                className={`flex min-h-[48px] min-w-0 flex-1 basis-[calc(25%-0.375rem)] flex-col items-center justify-center gap-[6px] rounded-lg border px-[6px] py-[8px] transition-all ${showExtraTermChoices ? 'border-sky-400 bg-sky-600 text-white' : 'border-sky-500/20 bg-sky-600/10 text-sky-400 hover:bg-sky-600 hover:text-white'}`}
                            >
                                <CalendarClock size={15} className="shrink-0" />
                                <span className="break-words text-center text-[10px] font-black uppercase leading-tight">Prazo extra</span>
                            </button>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    keepGroupOpen();
                                    setShowUnifyChoices((current) => !current);
                                    setBillFilter(null);
                                    setShowArchiveChoices(false);
                                    setShowPortalChoices(false);
                                    setShowExtraTermChoices(false);
                                }}
                                className="flex min-h-[48px] min-w-0 flex-1 basis-[calc(25%-0.375rem)] flex-col items-center justify-center gap-[6px] rounded-lg border border-indigo-500/20 bg-indigo-600/10 px-[6px] py-[8px] text-indigo-400 transition-all hover:bg-indigo-600 hover:text-white"
                            >
                                <RefreshCcw size={15} className="shrink-0" />
                                <span className="break-words text-center text-[10px] font-black uppercase leading-tight">Unificar</span>
                            </button>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    keepGroupOpen();
                                    setShowArchiveChoices((current) => !current);
                                    setBillFilter(null);
                                    setShowUnifyChoices(false);
                                    setShowPortalChoices(false);
                                    setShowExtraTermChoices(false);
                                }}
                                className="flex min-h-[48px] min-w-0 flex-1 basis-[calc(25%-0.375rem)] flex-col items-center justify-center gap-[6px] rounded-lg border border-slate-800 bg-slate-900 px-[6px] py-[8px] text-slate-400 transition-all hover:bg-slate-800 hover:text-amber-400"
                            >
                                <Archive size={15} className="shrink-0" />
                                <span className="break-words text-center text-[10px] font-black uppercase leading-tight">Arquivar</span>
                            </button>
                        </div>

                        {showExtraTermChoices && (
                            <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2 space-y-2">
                                <p className="px-1 text-[8px] font-black uppercase text-slate-500">Dar prazo extra em qual contrato?</p>
                                {activeLoans.length === 0 ? (
                                    <p className="px-3 py-2 text-[10px] font-semibold text-slate-400">Nenhum contrato ativo para prazo extra.</p>
                                ) : (
                                    <div className="grid gap-2">
                                        {activeLoans.map((loan) => {
                                            const nextDue = getNextOpenDueDate(loan);
                                            const dueLabel = nextDue
                                                ? nextDue.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
                                                : null;
                                            return (
                                                <button
                                                    key={loan.id}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        keepGroupOpen();
                                                        setShowExtraTermChoices(false);
                                                        setExtraTermLoan(loan);
                                                    }}
                                                    className="w-full px-3 py-2 rounded-md bg-slate-950 text-slate-300 border border-slate-800 text-left text-[9px] font-black uppercase truncate hover:text-sky-400 flex items-center justify-between gap-2"
                                                >
                                                    <span className="truncate">Prazo extra {formatShortName(loan.debtorName)} · #{loan.id.substring(0, 6)}</span>
                                                    {dueLabel && <span className="shrink-0 text-[9px] font-bold text-slate-400">Vence {dueLabel}</span>}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}

                        {showPortalChoices && (
                            <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2 space-y-2">
                                <p className="px-1 text-[8px] font-black uppercase text-slate-500">Copiar link do portal</p>
                                <button
                                    onClick={(e) => handlePortalSelection(e, group.loans[0])}
                                    className="w-full px-3 py-2 rounded-md bg-blue-600/10 text-blue-400 border border-blue-500/20 text-[8px] font-black uppercase hover:bg-blue-600 hover:text-white flex items-center justify-center gap-2"
                                >
                                    <Copy size={12} /> Copiar link principal
                                </button>
                                <div className="grid gap-2">
                                    {group.loans.map((loan) => (
                                        <button
                                            key={loan.id}
                                            onClick={(e) => handlePortalSelection(e, loan)}
                                            className="w-full px-3 py-2 rounded-md bg-slate-950 text-slate-300 border border-slate-800 text-left text-[9px] font-black uppercase truncate hover:text-blue-400"
                                        >
                                            Portal {formatShortName(loan.debtorName)} · #{loan.id.substring(0, 6)}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {billFilter && (
                            <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2 space-y-2">
                                <p className="px-1 text-[8px] font-black uppercase text-slate-500">{billFilterLabel}</p>
                                {billChoices.length === 0 ? (
                                    <p className="px-3 py-2 text-[10px] font-semibold text-slate-400">
                                        {billFilter === 'OVERDUE'
                                            ? 'Nenhum contrato vencido.'
                                            : 'Nenhum contrato disponível para cobrança.'}
                                    </p>
                                ) : (
                                    <div className="grid gap-2">
                                        {billChoices.map((loan) => {
                                            const nextDue = getNextOpenDueDate(loan);
                                            const dueLabel = nextDue
                                                ? nextDue.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
                                                : null;
                                            return (
                                                <button
                                                    key={loan.id}
                                                    type="button"
                                                    onClick={(e) => handleBillLoan(e, loan)}
                                                    className="w-full px-3 py-2 rounded-md bg-slate-950 text-slate-300 border border-slate-800 text-left text-[9px] font-black uppercase truncate hover:text-emerald-400 flex items-center justify-between gap-2"
                                                >
                                                    <span className="truncate">Cobrar {formatShortName(loan.debtorName)} · #{loan.id.substring(0, 6)}</span>
                                                    {dueLabel && <span className="shrink-0 text-[9px] font-bold text-slate-400">Vence {dueLabel}</span>}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}

                        {showUnifyChoices && (
                            <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2 space-y-2">
                                <button
                                    onClick={handleRenegotiateAll}
                                    className="w-full px-3 py-2 rounded-md bg-indigo-600/10 text-indigo-400 border border-indigo-500/20 text-[8px] font-black uppercase hover:bg-indigo-600 hover:text-white"
                                >
                                    Unificar todos os contratos
                                </button>
                                <div className="grid gap-2">
                                    {activeLoans.map((loan) => (
                                        <button
                                            key={loan.id}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                passThroughProps.onRenegotiate?.(loan);
                                            }}
                                            className="w-full px-3 py-2 rounded-md bg-slate-950 text-slate-300 border border-slate-800 text-left text-[9px] font-black uppercase truncate hover:text-indigo-400"
                                        >
                                            Renegociar {formatShortName(loan.debtorName)} · #{loan.id.substring(0, 6)}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                        {showArchiveChoices && (
                            <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2 space-y-2">
                                <button
                                    onClick={(e) => handleArchiveSelection(e, activeLoans)}
                                    disabled={activeLoans.length === 0}
                                    className="w-full px-3 py-2 rounded-md bg-amber-600/10 text-amber-400 border border-amber-500/20 text-[8px] font-black uppercase disabled:opacity-40"
                                >
                                    Arquivar todos
                                </button>
                                <div className="grid gap-2">
                                    {activeLoans.map((loan) => (
                                        <button
                                            key={loan.id}
                                            onClick={(e) => handleArchiveSelection(e, [loan])}
                                            className="w-full px-3 py-2 rounded-md bg-slate-950 text-slate-300 border border-slate-800 text-left text-[9px] font-black uppercase truncate hover:text-amber-400"
                                        >
                                            {formatShortName(loan.debtorName)} · #{loan.id.substring(0, 6)}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
            {extraTermLoan && (
                <ExtraTermModal
                    loan={extraTermLoan}
                    onClose={() => setExtraTermLoan(null)}
                    onSaved={async () => { await passThroughProps.onRefresh?.(); }}
                />
            )}
        </div>
    );
};
