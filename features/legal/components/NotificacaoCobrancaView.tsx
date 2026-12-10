
import React, { useMemo, useState } from 'react';
import { sanitizePrintableDocument } from '../../../utils/safeDocument';
import { MessageCircle, AlertTriangle, FileText, UserX, Search, CalendarClock, Copy, ArrowUpDown } from 'lucide-react';
import { SystemBackButton } from '../../../components/ui/SystemBackButton';
import { PageHeader } from '../../../components/ui/PageHeader';
import { AppIcon } from '../../../components/icons/AppIcons';
import { Loan, UserProfile } from '../../../types';
import { formatMoney } from '../../../utils/formatters';
import { DocumentTemplates } from '../templates/DocumentTemplates';
import {
    calculateAgreementInstallmentLateFee,
    hasActiveAgreement,
    isAgreementInstallmentPaid,
    rebuildLoanStateFromLedger,
    ZERO_BALANCE_THRESHOLD,
} from '../../../domain/finance/calculations';
import { getDisplayedInstallmentDebt } from '../../../domain/finance/displayedBalance';
import { resolveLoanVisualClassification } from '../../../utils/loanFilterResolver';
import { formatBRDate, getDaysDiff, parseDateOnlyUTC } from '../../../utils/dateHelpers';
import { isInstallmentOpen } from '../../../utils/loanStatus';

interface NotificacaoCobrancaViewProps {
    loans: Loan[];
    activeUser: UserProfile | null;
    onBack: () => void;
    showToast: (msg: string, type?: any) => void;
    isStealthMode?: boolean;
}

type SectorTab = 'ACTIVE' | 'AGREEMENT' | 'ALL';
type SortOption = 'DAYS' | 'AMOUNT' | 'NAME';

interface OverdueEntry {
    loan: Loan;
    totalOverdue: number;
    lateFeeAccrued: number;
    oldestDueDate: string;
    daysLate: number;
    overdueCount: number;
    isAgreement: boolean;
    isCritical: boolean;
}

const roundMoney = (value: number) => Math.round((Number(value) || 0) * 100) / 100;

const getOverdueEntry = (loanRaw: Loan): OverdueEntry | null => {
    const loan = rebuildLoanStateFromLedger(loanRaw);
    const classification = resolveLoanVisualClassification(loan);
    if (classification !== 'ATRASADO' && classification !== 'CRITICO') return null;

    if (hasActiveAgreement(loan)) {
        const overdueAgreement = [...(loan.activeAgreement?.installments || [])]
            .filter(i => !isAgreementInstallmentPaid(i, loan.status) && getDaysDiff(i.dueDate) > 0)
            .sort((a, b) => parseDateOnlyUTC(a.dueDate).getTime() - parseDateOnlyUTC(b.dueDate).getTime());

        if (overdueAgreement.length === 0) return null;

        let totalPrincipal = 0;
        let totalLateFee = 0;

        for (const inst of overdueAgreement) {
            const principal = Math.max(0, Number(inst.amount || 0) - Number(inst.paidAmount || 0));
            const lateFee = calculateAgreementInstallmentLateFee(inst);
            totalPrincipal += principal;
            totalLateFee += lateFee;
        }

        const totalOverdue = roundMoney(totalPrincipal + totalLateFee);
        if (totalOverdue <= ZERO_BALANCE_THRESHOLD) return null;

        const oldest = overdueAgreement[0];
        const daysLate = Math.max(1, getDaysDiff(oldest.dueDate));
        return {
            loan,
            totalOverdue,
            lateFeeAccrued: roundMoney(totalLateFee),
            oldestDueDate: oldest.dueDate,
            daysLate,
            overdueCount: overdueAgreement.length,
            isAgreement: true,
            isCritical: daysLate >= 30,
        };
    }

    const overdueInstallments = [...(loan.installments || [])]
        .filter(i => isInstallmentOpen(i) && getDaysDiff(i.dueDate) > 0)
        .sort((a, b) => parseDateOnlyUTC(a.dueDate).getTime() - parseDateOnlyUTC(b.dueDate).getTime());

    if (overdueInstallments.length === 0) return null;

    let totalOverdue = 0;
    let totalLateFee = 0;

    for (const inst of overdueInstallments) {
        const { debt } = getDisplayedInstallmentDebt(loan, inst);
        totalOverdue += Math.max(0, Number(debt.total || 0));
        totalLateFee += Math.max(0, Number(debt.lateFee || 0));
    }

    totalOverdue = roundMoney(totalOverdue);
    if (totalOverdue <= ZERO_BALANCE_THRESHOLD) return null;

    const oldest = overdueInstallments[0];
    const daysLate = Math.max(1, getDaysDiff(oldest.dueDate));
    return {
        loan,
        totalOverdue,
        lateFeeAccrued: roundMoney(totalLateFee),
        oldestDueDate: oldest.dueDate,
        daysLate,
        overdueCount: overdueInstallments.length,
        isAgreement: false,
        isCritical: daysLate >= 30,
    };
};

const formatDisplayName = (name: string) =>
    name
        .trim()
        .toLowerCase()
        .replace(/(^|\s)\S/g, letter => letter.toUpperCase());

const buildCollectionMessage = (entry: OverdueEntry, type: 'AMIGAVEL' | 'EXTRA') => {
    const { loan, totalOverdue, oldestDueDate, daysLate, overdueCount, isAgreement } = entry;
    const dueDateText = formatBRDate(oldestDueDate);
    const daysLabel = `${daysLate} ${daysLate === 1 ? 'dia' : 'dias'}`;
    const periodLabel = overdueCount > 1
        ? `${overdueCount} parcelas vencidas desde ${dueDateText}`
        : `vencida em ${dueDateText}`;

    return type === 'AMIGAVEL'
        ? `Olá *${loan.debtorName}*, identificamos pendência em aberto referente ao seu ${isAgreement ? 'acordo' : 'contrato'} (${periodLabel}, ${daysLabel} de atraso), no valor atualizado de *${formatMoney(totalOverdue)}*. Podemos combinar a regularização?`
        : `⚠️ *NOTIFICAÇÃO EXTRAJUDICIAL*\n\nPrezado(a) *${loan.debtorName}*,\n\nInformamos que seu débito referente ao ${isAgreement ? 'acordo do contrato' : 'contrato'} ${loan.id.substring(0, 8).toUpperCase()} (${periodLabel}, ${daysLabel} em atraso) encontra-se em aberto no valor atualizado de *${formatMoney(totalOverdue)}*. Solicitamos retorno imediato em até 48 horas para regularização e evitar medidas jurídicas cabíveis.`;
};

export const NotificacaoCobrancaView: React.FC<NotificacaoCobrancaViewProps> = ({
    loans,
    activeUser,
    onBack,
    showToast,
    isStealthMode,
}) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [sector, setSector] = useState<SectorTab>('ACTIVE');
    const [sortBy, setSortBy] = useState<SortOption>('DAYS');

    const overdueEntries = useMemo(() => {
        return loans
            .map(getOverdueEntry)
            .filter((entry): entry is OverdueEntry => entry !== null);
    }, [loans]);

    const activeCount = useMemo(
        () => overdueEntries.filter(entry => !entry.isAgreement).length,
        [overdueEntries]
    );
    const agreementCount = useMemo(
        () => overdueEntries.filter(entry => entry.isAgreement).length,
        [overdueEntries]
    );

    const sectorEntries = useMemo(() => {
        if (sector === 'ACTIVE') return overdueEntries.filter(entry => !entry.isAgreement);
        if (sector === 'AGREEMENT') return overdueEntries.filter(entry => entry.isAgreement);
        return overdueEntries;
    }, [overdueEntries, sector]);

    const filteredEntries = useMemo(() => {
        const query = searchTerm.trim().toLowerCase();
        const base = !query
            ? [...sectorEntries]
            : sectorEntries.filter(entry =>
                entry.loan.debtorName.toLowerCase().includes(query) ||
                entry.loan.id.toLowerCase().includes(query)
            );

        base.sort((a, b) => {
            if (sortBy === 'AMOUNT') return b.totalOverdue - a.totalOverdue || b.daysLate - a.daysLate;
            if (sortBy === 'NAME') return a.loan.debtorName.localeCompare(b.loan.debtorName, 'pt-BR');
            return b.daysLate - a.daysLate || b.totalOverdue - a.totalOverdue;
        });

        return base;
    }, [sectorEntries, searchTerm, sortBy]);

    const totalOverduePortfolio = useMemo(
        () => roundMoney(filteredEntries.reduce((sum, item) => sum + item.totalOverdue, 0)),
        [filteredEntries]
    );

    const handlePrintNotification = (entry: OverdueEntry) => {
        if (!activeUser) return;
        const { loan, totalOverdue, lateFeeAccrued, oldestDueDate, daysLate, overdueCount, isAgreement } = entry;

        const html = DocumentTemplates.notificacao({
            city: [activeUser.city, activeUser.state].filter(Boolean).join(' - '),
            debtorName: loan.debtorName,
            debtorDoc: loan.debtorDocument,
            loanId: loan.id,
            totalDue: totalOverdue,
            lateFeeAccrued,
            daysLate,
            overdueCount,
            isAgreement,
            dueDate: oldestDueDate,
            creditorName: activeUser.fullName || activeUser.businessName || activeUser.name,
            creditorDoc: activeUser.document,
        });

        const win = window.open('', '_blank');
        win?.document.write(sanitizePrintableDocument(html));
        win?.document.close();
        setTimeout(() => win?.print(), 500);
    };

    const handleWhatsApp = (entry: OverdueEntry, type: 'AMIGAVEL' | 'EXTRA') => {
        const num = (entry.loan.debtorPhone || '').replace(/\D/g, '');
        if (!num) {
            showToast('Cliente sem telefone cadastrado para WhatsApp.', 'error');
            return;
        }

        const waPhone = num.startsWith('55') ? num : `55${num}`;
        const text = buildCollectionMessage(entry, type);
        window.open(`https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`, '_blank');
    };

    const handleCopyMessage = async (entry: OverdueEntry) => {
        const type = entry.isCritical ? 'EXTRA' : 'AMIGAVEL';
        const text = buildCollectionMessage(entry, type);
        try {
            await navigator.clipboard.writeText(text);
            showToast(
                type === 'EXTRA'
                    ? 'Mensagem extrajudicial copiada.'
                    : 'Mensagem amigável copiada.',
                'success'
            );
        } catch {
            showToast('Não foi possível copiar a mensagem.', 'error');
        }
    };

    return (
        <div className="space-y-5 animate-in slide-in-from-right duration-300">
            <div className="space-y-3">
                <SystemBackButton onClick={onBack} />
                <PageHeader
                    icon={<AppIcon name="bell" size={26} />}
                    iconClassName="border-slate-700/70 bg-slate-900 shadow-black/30"
                    title={<>Notificações <span className="text-blue-400">de Cobrança</span></>}
                    subtitle="Recuperação e gestão de mora"
                />
            </div>

            {overdueEntries.length > 0 && (
                <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-1">
                            <button
                                type="button"
                                onClick={() => setSector('ACTIVE')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                    sector === 'ACTIVE'
                                        ? 'bg-blue-600 text-white'
                                        : 'text-slate-400 hover:text-white'
                                }`}
                            >
                                Contratos ativos <span className="tabular-nums opacity-80">({activeCount})</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setSector('AGREEMENT')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                    sector === 'AGREEMENT'
                                        ? 'bg-blue-600 text-white'
                                        : 'text-slate-400 hover:text-white'
                                }`}
                            >
                                Acordos <span className="tabular-nums opacity-80">({agreementCount})</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setSector('ALL')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                    sector === 'ALL'
                                        ? 'bg-blue-600 text-white'
                                        : 'text-slate-400 hover:text-white'
                                }`}
                            >
                                Todos <span className="tabular-nums opacity-80">({overdueEntries.length})</span>
                            </button>
                        </div>

                        <div className="flex items-center gap-3 text-xs text-slate-400">
                            <span>
                                <strong className="font-semibold text-white tabular-nums">{filteredEntries.length}</strong>{' '}
                                {filteredEntries.length === 1 ? 'contrato em atraso' : 'contratos em atraso'}
                            </span>
                            <span className="text-slate-700">•</span>
                            <span>
                                Valor corrido:{' '}
                                <strong className="font-semibold text-rose-400 tabular-nums">
                                    {formatMoney(totalOverduePortfolio, isStealthMode)}
                                </strong>
                            </span>
                        </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                        <div className="relative flex-1 max-w-md">
                            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                            <input
                                type="text"
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                                placeholder="Buscar cliente em atraso..."
                                className="w-full rounded-xl border border-slate-800 bg-slate-900/90 pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 outline-none focus:border-blue-500/70 transition-colors"
                            />
                        </div>
                        <div className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-400">
                            <ArrowUpDown size={13} className="text-slate-500 shrink-0" />
                            <label htmlFor="collection-sort" className="sr-only">Ordenar por</label>
                            <select
                                id="collection-sort"
                                value={sortBy}
                                onChange={e => setSortBy(e.target.value as SortOption)}
                                className="bg-transparent text-xs font-medium text-slate-200 outline-none cursor-pointer"
                            >
                                <option value="DAYS" className="bg-slate-900">Mais atrasados</option>
                                <option value="AMOUNT" className="bg-slate-900">Maior valor</option>
                                <option value="NAME" className="bg-slate-900">Nome (A–Z)</option>
                            </select>
                        </div>
                    </div>
                </div>
            )}

            {filteredEntries.length === 0 ? (
                <div className="text-center py-16 bg-slate-900/40 rounded-xl border border-slate-800 flex flex-col items-center">
                    <UserX className="text-slate-700 mb-3" size={40} />
                    <p className="text-slate-400 font-medium text-sm">
                        {overdueEntries.length === 0
                            ? 'Nenhum contrato em atraso para notificação.'
                            : sectorEntries.length === 0
                                ? sector === 'ACTIVE'
                                    ? 'Nenhum contrato ativo em atraso.'
                                    : 'Nenhum acordo em atraso.'
                                : 'Nenhum cliente encontrado para essa busca.'}
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
                    {filteredEntries.map(entry => {
                        const { loan, totalOverdue, lateFeeAccrued, oldestDueDate, daysLate, overdueCount, isAgreement, isCritical } = entry;
                        return (
                            <div
                                key={loan.id}
                                className="flex h-full flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900 p-4 hover:border-slate-700 transition-colors"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span
                                                className={`h-2 w-2 shrink-0 rounded-full ${isCritical ? 'bg-rose-500' : 'bg-amber-400'}`}
                                            />
                                            <h4
                                                className="font-semibold text-white text-sm sm:text-[15px] truncate"
                                                title={loan.debtorName}
                                            >
                                                {formatDisplayName(loan.debtorName)}
                                            </h4>
                                            {isCritical && (
                                                <span className="shrink-0 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
                                                    Crítico
                                                </span>
                                            )}
                                        </div>
                                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                                            <span className={`inline-flex items-center gap-1 font-medium tabular-nums ${isCritical ? 'text-rose-400/90' : 'text-amber-300/90'}`}>
                                                <CalendarClock size={12} />
                                                {daysLate} {daysLate === 1 ? 'dia em atraso' : 'dias em atraso'}
                                            </span>
                                            <span className="text-slate-700">•</span>
                                            <span className="tabular-nums">Venc. {formatBRDate(oldestDueDate)}</span>
                                            {overdueCount > 1 && (
                                                <>
                                                    <span className="text-slate-700">•</span>
                                                    <span className="tabular-nums">{overdueCount} parcelas</span>
                                                </>
                                            )}
                                            {isAgreement && (
                                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                                                    Acordo
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="text-right shrink-0">
                                        <p className="text-base sm:text-lg font-bold text-rose-400 tabular-nums leading-tight">
                                            {formatMoney(totalOverdue, isStealthMode)}
                                        </p>
                                        <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                                            {lateFeeAccrued > ZERO_BALANCE_THRESHOLD
                                                ? `Inclui ${formatMoney(lateFeeAccrued, isStealthMode)} de encargos`
                                                : 'Valor atualizado'}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 pt-3 border-t border-slate-800/80">
                                    <div className="grid flex-1 grid-cols-3 gap-2">
                                        <button
                                            type="button"
                                            onClick={() => handleWhatsApp(entry, 'AMIGAVEL')}
                                            className="px-2.5 py-2 bg-slate-950/70 hover:bg-amber-500/15 text-slate-200 hover:text-amber-300 border border-slate-800 hover:border-amber-500/30 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5"
                                        >
                                            <MessageCircle size={13} className="text-amber-400 shrink-0" />
                                            <span className="truncate">Amigável</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handlePrintNotification(entry)}
                                            className="px-2.5 py-2 bg-slate-950/70 hover:bg-blue-500/15 text-slate-200 hover:text-blue-300 border border-slate-800 hover:border-blue-500/30 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5"
                                        >
                                            <FileText size={13} className="text-blue-400 shrink-0" />
                                            <span className="truncate">PDF formal</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleWhatsApp(entry, 'EXTRA')}
                                            className="px-2.5 py-2 bg-slate-950/70 hover:bg-rose-500/15 text-slate-200 hover:text-rose-300 border border-slate-800 hover:border-rose-500/30 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5"
                                        >
                                            <AlertTriangle size={13} className="text-rose-400 shrink-0" />
                                            <span className="truncate">Extrajudicial</span>
                                        </button>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => void handleCopyMessage(entry)}
                                        title={isCritical ? 'Copiar texto extrajudicial' : 'Copiar texto amigável'}
                                        aria-label={`Copiar mensagem de cobrança para ${loan.debtorName}`}
                                        className="p-2 bg-slate-950/70 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 rounded-lg transition-colors shrink-0"
                                    >
                                        <Copy size={14} />
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};
