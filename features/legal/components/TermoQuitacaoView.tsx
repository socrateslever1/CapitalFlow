
import React, { useMemo, useState } from 'react';
import { sanitizePrintableDocument } from '../../../utils/safeDocument';
import { Download, FileCheck, Search, CalendarCheck2, MessageCircle, Copy } from 'lucide-react';
import { SystemBackButton } from '../../../components/ui/SystemBackButton';
import { PageHeader } from '../../../components/ui/PageHeader';
import { AppIcon } from '../../../components/icons/AppIcons';
import { Loan, UserProfile } from '../../../types';
import { formatMoney } from '../../../utils/formatters';
import { DocumentTemplates } from '../templates/DocumentTemplates';
import { resolveLoanVisualClassification } from '../../../utils/loanFilterResolver';
import { rebuildLoanStateFromLedger } from '../../../domain/finance/calculations';
import { formatBRDate, parseDateOnlyUTC } from '../../../utils/dateHelpers';

interface TermoQuitacaoViewProps {
    loans: Loan[];
    activeUser: UserProfile | null;
    onBack: () => void;
    showToast: (msg: string, type?: any) => void;
    isStealthMode?: boolean;
}

interface PaidLoanEntry {
    loan: Loan;
    totalPaid: number;
    settledDate: string | null;
    installmentCount: number;
    settledViaAgreement: boolean;
}

const roundMoney = (value: number) => Math.round((Number(value) || 0) * 100) / 100;

const formatDisplayName = (name: string) =>
    name
        .trim()
        .toLowerCase()
        .replace(/(^|\s)\S/g, letter => letter.toUpperCase());

const toValidTimestamp = (dateStr?: string | null): number => {
    if (!dateStr) return 0;
    const parsed = parseDateOnlyUTC(dateStr).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
};

const buildPaidLoanEntry = (loanRaw: Loan): PaidLoanEntry | null => {
    const loan = rebuildLoanStateFromLedger(loanRaw);
    if (resolveLoanVisualClassification(loan) !== 'QUITADO') return null;

    const agreement = loan.activeAgreement;
    const agreementInstallments = Array.isArray(agreement?.installments) ? agreement.installments : [];
    const settledViaAgreement =
        !!agreement &&
        (['PAID', 'PAGO', 'FINALIZADO'].includes(String(agreement.status || '').toUpperCase()) ||
            agreementInstallments.length > 0);

    const installmentsPaid = (loan.installments || []).reduce(
        (acc, inst) => acc + Math.max(0, Number(inst.paidTotal || 0)),
        0
    );
    const agreementPaid = agreementInstallments.reduce(
        (acc, inst) => acc + Math.max(0, Number(inst.paidAmount || 0)),
        0
    );
    const ledgerPaid = (loan.ledger || []).reduce((acc, tx) => {
        const type = String(tx.type || '').toUpperCase();
        if (type.startsWith('PAYMENT') || type === 'AGREEMENT_PAYMENT') {
            return acc + Math.max(0, Number(tx.amount || 0));
        }
        return acc;
    }, 0);

    const totalPaid = roundMoney(
        settledViaAgreement && agreementPaid > 0
            ? agreementPaid
            : installmentsPaid > 0
                ? installmentsPaid
                : ledgerPaid > 0
                    ? ledgerPaid
                    : Number(loan.totalToReceive || loan.principal || 0)
    );

    const candidateDates: string[] = [];
    for (const inst of loan.installments || []) {
        if (inst.paidDate) candidateDates.push(inst.paidDate);
        if (inst.lastPaymentDate) candidateDates.push(inst.lastPaymentDate);
    }
    for (const inst of agreementInstallments) {
        if (inst.paidDate) candidateDates.push(inst.paidDate);
    }
    for (const tx of loan.ledger || []) {
        const type = String(tx.type || '').toUpperCase();
        if ((type.startsWith('PAYMENT') || type === 'AGREEMENT_PAYMENT') && tx.date) {
            candidateDates.push(tx.date);
        }
    }

    const settledDate =
        candidateDates
            .filter(d => toValidTimestamp(d) > 0)
            .sort((a, b) => toValidTimestamp(b) - toValidTimestamp(a))[0] || null;

    const installmentCount = settledViaAgreement && agreementInstallments.length > 0
        ? agreementInstallments.length
        : (loan.installments || []).length;

    return {
        loan,
        totalPaid,
        settledDate,
        installmentCount,
        settledViaAgreement,
    };
};

const buildSettlementMessage = (entry: PaidLoanEntry, creditorName: string) => {
    const { loan, totalPaid, settledDate, settledViaAgreement } = entry;
    const contractRef = loan.id.substring(0, 8).toUpperCase();
    const dateLabel = settledDate ? ` em ${formatBRDate(settledDate)}` : '';
    return `✅ *CONFIRMAÇÃO DE QUITAÇÃO*\n\nOlá *${loan.debtorName}*,\n\nConfirmamos a liquidação integral do seu ${settledViaAgreement ? 'acordo vinculado ao contrato' : 'contrato'} *${contractRef}*${dateLabel}, no valor total de *${formatMoney(totalPaid)}*.\n\nO Termo de Quitação formal (Art. 320 CC) está disponível com ${creditorName}. Obrigado pela confiança!`;
};

export const TermoQuitacaoView: React.FC<TermoQuitacaoViewProps> = ({
    loans,
    activeUser,
    onBack,
    showToast,
    isStealthMode,
}) => {
    const [searchTerm, setSearchTerm] = useState('');

    const paidEntries = useMemo(() => {
        return loans
            .map(buildPaidLoanEntry)
            .filter((entry): entry is PaidLoanEntry => entry !== null)
            .sort((a, b) => toValidTimestamp(b.settledDate) - toValidTimestamp(a.settledDate));
    }, [loans]);

    const filteredEntries = useMemo(() => {
        const query = searchTerm.trim().toLowerCase();
        if (!query) return paidEntries;
        return paidEntries.filter(entry =>
            entry.loan.debtorName.toLowerCase().includes(query) ||
            entry.loan.id.toLowerCase().includes(query)
        );
    }, [paidEntries, searchTerm]);

    const totalSettledAmount = useMemo(
        () => roundMoney(filteredEntries.reduce((sum, item) => sum + item.totalPaid, 0)),
        [filteredEntries]
    );

    const creditorDisplayName = activeUser?.fullName || activeUser?.businessName || activeUser?.name || 'o credor';

    const handleGenerateReceipt = (entry: PaidLoanEntry) => {
        if (!activeUser) return;
        const { loan, totalPaid, settledDate, settledViaAgreement } = entry;

        const html = DocumentTemplates.quitacao({
            creditorName: creditorDisplayName,
            creditorDoc: activeUser.document,
            debtorName: loan.debtorName,
            debtorDoc: loan.debtorDocument,
            totalPaid,
            settledDate,
            settledViaAgreement,
            loanId: loan.id,
            city: [activeUser.city, activeUser.state].filter(Boolean).join(' - '),
        });

        const win = window.open('', '_blank');
        win?.document.write(sanitizePrintableDocument(html));
        win?.document.close();
        setTimeout(() => win?.print(), 500);
        showToast('Termo de Quitação gerado!', 'success');
    };

    const handleWhatsAppConfirmation = (entry: PaidLoanEntry) => {
        const num = (entry.loan.debtorPhone || '').replace(/\D/g, '');
        if (!num) {
            showToast('Cliente sem telefone cadastrado para WhatsApp.', 'error');
            return;
        }
        const waPhone = num.startsWith('55') ? num : `55${num}`;
        const text = buildSettlementMessage(entry, creditorDisplayName);
        window.open(`https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`, '_blank');
    };

    const handleCopyConfirmation = async (entry: PaidLoanEntry) => {
        const text = buildSettlementMessage(entry, creditorDisplayName);
        try {
            await navigator.clipboard.writeText(text);
            showToast('Confirmação de quitação copiada.', 'success');
        } catch {
            showToast('Não foi possível copiar o texto.', 'error');
        }
    };

    return (
        <div className="space-y-5 animate-in slide-in-from-right duration-300">
            <div className="space-y-3">
                <SystemBackButton onClick={onBack} />
                <PageHeader
                    icon={<AppIcon name="shieldCheck" size={26} />}
                    iconClassName="border-slate-700/70 bg-slate-900 shadow-black/30"
                    title={<>Termos <span className="text-blue-400">de Quitação</span></>}
                    subtitle="Prova plena de pagamento (Art. 320 CC)"
                />
            </div>

            {paidEntries.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-md">
                        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            placeholder="Buscar cliente quitado..."
                            className="w-full rounded-xl border border-slate-800 bg-slate-900/90 pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 outline-none focus:border-blue-500/70 transition-colors"
                        />
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-400">
                        <span>
                            <strong className="font-semibold text-white tabular-nums">{filteredEntries.length}</strong>{' '}
                            {filteredEntries.length === 1 ? 'contrato quitado' : 'contratos quitados'}
                        </span>
                        <span className="text-slate-700">•</span>
                        <span>
                            Total liquidado:{' '}
                            <strong className="font-semibold text-emerald-400 tabular-nums">
                                {formatMoney(totalSettledAmount, isStealthMode)}
                            </strong>
                        </span>
                    </div>
                </div>
            )}

            {filteredEntries.length === 0 ? (
                <div className="text-center py-16 bg-slate-900/40 rounded-xl border border-slate-800 flex flex-col items-center">
                    <FileCheck size={40} className="text-slate-700 mb-3" />
                    <p className="text-slate-400 font-medium text-sm">
                        {paidEntries.length === 0
                            ? 'Nenhum contrato quitado disponível para emissão.'
                            : 'Nenhum cliente encontrado para essa busca.'}
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
                    {filteredEntries.map(entry => {
                        const { loan, totalPaid, settledDate, installmentCount, settledViaAgreement } = entry;
                        return (
                            <div
                                key={loan.id}
                                className="flex h-full flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900 p-4 hover:border-slate-700 transition-colors"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                                            <h4
                                                className="font-semibold text-white text-sm sm:text-[15px] truncate"
                                                title={loan.debtorName}
                                            >
                                                {formatDisplayName(loan.debtorName)}
                                            </h4>
                                        </div>
                                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                                            {settledDate && (
                                                <>
                                                    <span className="inline-flex items-center gap-1 text-emerald-400/90 font-medium tabular-nums">
                                                        <CalendarCheck2 size={12} />
                                                        Quitado em {formatBRDate(settledDate)}
                                                    </span>
                                                    <span className="text-slate-700">•</span>
                                                </>
                                            )}
                                            <span className="tabular-nums">Ref. {loan.id.substring(0, 8).toUpperCase()}</span>
                                            {settledViaAgreement && (
                                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                                                    Acordo
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="text-right shrink-0">
                                        <p className="text-base sm:text-lg font-bold text-emerald-400 tabular-nums leading-tight">
                                            {formatMoney(totalPaid, isStealthMode)}
                                        </p>
                                        <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                                            {installmentCount > 0
                                                ? `${installmentCount} ${installmentCount === 1 ? 'parcela' : 'parcelas'}`
                                                : 'Liquidado'}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 pt-3 border-t border-slate-800/80">
                                    <button
                                        type="button"
                                        onClick={() => handleGenerateReceipt(entry)}
                                        className="flex-1 px-3 py-2 bg-slate-950/70 hover:bg-emerald-500/15 text-slate-200 hover:text-emerald-300 border border-slate-800 hover:border-emerald-500/30 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5"
                                    >
                                        <Download size={13} className="text-emerald-400 shrink-0" />
                                        <span>Baixar termo</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleWhatsAppConfirmation(entry)}
                                        className="flex-1 px-3 py-2 bg-slate-950/70 hover:bg-blue-500/15 text-slate-200 hover:text-blue-300 border border-slate-800 hover:border-blue-500/30 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5"
                                    >
                                        <MessageCircle size={13} className="text-blue-400 shrink-0" />
                                        <span>Enviar no Zap</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => void handleCopyConfirmation(entry)}
                                        title="Copiar confirmação de quitação"
                                        aria-label={`Copiar confirmação de quitação de ${loan.debtorName}`}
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
