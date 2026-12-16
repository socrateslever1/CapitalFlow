import type { AgreementReceiptDestination } from '../features/agreements/components/AgreementReceiptDestinationDialog';
/**
 * Componente de Página ContractDetailsPage.
 * Exibe os detalhes de um empréstimo/contrato ativo no CapitalFlow.
 * Esta página permite visualizar o saldo restante, detalhamento de atrasos,
 * gerenciar acordos de renegociação ativos, executar ações rápidas (editar,
 * arquivar, WhatsApp, gerar documento, extrato) e registrar novos recebimentos/pagamentos
 * de forma automatizada com base na modalidade financeira selecionada.
 *
 * Refatorado para melhor legibilidade através da modularização do estado (useContractDetailsState)
 * e subcomponentes dedicados (LedgerTimeline e PaymentRegistrationForm).
 */

import React from 'react';
import { SystemBackButton } from '../components/ui/SystemBackButton';
import { resolveAuthenticatedStorageUrl } from '../utils/storageUrl';
import {
    TrendingUp, AlertTriangle, MessageSquare, ShieldCheck, Handshake,
    FileText, Download, RefreshCcw, Loader2, User, FileEdit, History, ArrowLeft, QrCode, Coins, Percent
} from 'lucide-react';
import { Loan, LedgerEntry, UserProfile, CapitalSource } from '../types';
import { formatMoney } from '../utils/formatters';
import { formatBRDate } from '../utils/dateHelpers';
import { ForgivenessMode, InterestHandling } from '../components/modals/payment/hooks/usePaymentManagerState';
import { AgreementView } from '../features/agreements/components/AgreementView';
import { ScopedCollectionAutomation } from '../features/collections/components/ScopedCollectionAutomation';
import { supabase } from '../lib/supabase';
import { safeUUID } from '../utils/uuid';
import { InstallmentPixModal } from '../components/modals/InstallmentPixModal';
import { ExtraTermModal } from '../components/cards/components/ExtraTermModal';
import { extraTermBadgeLabel } from '../domain/finance/extraTerm';
import { ContractNegotiationModal } from '../features/agreements/components/ContractNegotiationModal';
import { PaymentOfferModal } from '../components/cards/components/PaymentOfferModal';

// Subcomponentes e Hooks Refatorados
import { useContractDetailsState } from './ContractDetails/useContractDetailsState';
import { LedgerTimeline } from './ContractDetails/LedgerTimeline';
import { PaymentRegistrationForm } from './ContractDetails/PaymentRegistrationForm';

type QuickActionTone = 'collection' | 'pix' | 'edit' | 'statement';

const quickActionIconTone: Record<QuickActionTone, string> = {
    collection: 'bg-emerald-500/10 text-emerald-400',
    pix: 'bg-cyan-500/10 text-cyan-400',
    edit: 'bg-blue-500/10 text-blue-400',
    statement: 'bg-slate-800 text-slate-300',
};

interface ContractQuickActionProps {
    icon: typeof MessageSquare;
    label: string;
    tone: QuickActionTone;
    disabled?: boolean;
    onClick: () => void;
}

function ContractQuickAction({ icon: Icon, label, tone, disabled = false, onClick }: ContractQuickActionProps) {
    return (
        <button type="button" disabled={disabled} onClick={onClick}
            className="flex min-h-14 min-w-0 items-center gap-2 rounded-xl border border-slate-700/70 bg-slate-950 px-2.5 py-2 text-left text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800 active:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-slate-700/70 disabled:hover:bg-slate-950 motion-reduce:transition-none sm:gap-3 sm:px-3">
            <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${quickActionIconTone[tone]}`}><Icon size={18} aria-hidden="true" /></span>
            <span className="min-w-0 break-words leading-tight">{label}</span>
        </button>
    );
}

interface ContractDetailsPageProps {
    loanId: string;
    loans: Loan[];
    sources: CapitalSource[];
    activeUser: UserProfile | null;
    showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
    onBack: () => void;
    onNavigate?: (path: string) => void;
    onPayment: (
        forgivePenalty: ForgivenessMode,
        manualDate?: Date | null,
        amountPaid?: number,
        realDate?: Date | null,
        interestHandling?: InterestHandling,
        contextOverride?: { loan: Loan; inst: any; calculations: any },
        lateFeeForgiven?: number
    ) => Promise<void>;
    isProcessing: boolean;
    onOpenMessage: (loan: Loan) => void;
    onRenegotiate: (loan: Loan) => void;
    onOpenLegalDocument: (loan: Loan) => void;
    onExportExtrato: (loan: Loan) => void;
    onEdit: (loan: Loan) => void;
    onArchive: (loan: Loan) => void;
    onRestore: (loan: Loan) => void;
    onDelete: (loan: Loan) => void;
    onActivate: (loan: Loan) => void;
    onReverseTransaction: (transaction: LedgerEntry, loan: Loan) => void;
    onOpenReceipt?: (transaction: LedgerEntry, loan: Loan) => void;
    onAgreementPayment?: (loan: Loan, agreement: any, inst: any, amount?: number, forgiveLateFee?: boolean, destination?: AgreementReceiptDestination) => boolean | void | Promise<boolean | void>;
    onReverseAgreementPayment?: (loan: Loan, agreement: any, inst: any) => void;
    onRefresh?: () => void;
    isStealthMode: boolean;
}

export const ContractDetailsPage: React.FC<ContractDetailsPageProps> = ({
    loanId, loans, sources, activeUser, showToast, onBack, onPayment, isProcessing,
    onOpenMessage, onRenegotiate, onOpenLegalDocument, onExportExtrato,
    onEdit, onArchive, onRestore, onDelete, onActivate, onReverseTransaction, onOpenReceipt,
    onAgreementPayment, onReverseAgreementPayment, onRefresh, isStealthMode, onNavigate
}) => {
    const {
        loan,
        summaryBalance,
        avAmount,
        setAvAmount,
        lateFeeForgiven,
        setLateFeeForgiven,
        data,
        paymentType,
        setPaymentType,
        delayDetails,
        groupedLedger,
        manualDateStr,
        setManualDateStr,
        realPaymentDateStr,
        setRealPaymentDateStr,
        forgivenessMode,
        setForgivenessMode,
        interestHandling,
        setInterestHandling,
        debtBreakdown,
        resolvedBillingCycle,
        subMode,
        setSubMode,
        safeParse,
        totalInterestDue,
        showInterestDecision,
        handleConfirm,
        status,
        statusColor,
        nextDueDateDisplay
    } = useContractDetailsState({ loanId, loans, onPayment, onAgreementPayment });

    const [isPixModalOpen, setIsPixModalOpen] = React.useState(false);
    const [isExtraTermOpen, setIsExtraTermOpen] = React.useState(false);
    const [isNegotiationOpen, setIsNegotiationOpen] = React.useState(false);
    const [isPaymentOfferOpen, setIsPaymentOfferOpen] = React.useState(false);

    if (!loan) {
        return (
            <div className="flex flex-col items-center justify-center py-20 text-center">
                <div className="w-16 h-16 bg-slate-900 rounded-lg flex items-center justify-center mb-4 border border-slate-800">
                    <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
                </div>
                <h3 className="text-white font-black uppercase tracking-tight">Carregando contrato...</h3>
            </div>
        );
    }

    const portalFiles = Array.isArray((loan as any).portalFiles) ? (loan as any).portalFiles : [];
    const clientPortalFiles = portalFiles.filter((file: any) => file.direction === 'CLIENT_TO_OPERATOR');
    const clientVisibleFiles = [
        ...portalFiles.filter((file: any) => file.direction === 'OPERATOR_TO_CLIENT' && ['VISIBLE', 'APPROVED'].includes(String(file.status || '').toUpperCase())),
        ...(loan.customDocuments || []).filter((doc: any) => doc.visibleToClient).map((doc: any) => ({
            id: doc.id,
            file_name: doc.name,
            file_url: doc.url,
            status: 'VISIBLE',
        })),
    ];
    const openPortalFile = async (url?: string | null) => {
        if (!url) return;
        const fileWindow = window.open('', '_blank');
        if (fileWindow) fileWindow.opener = null;
        const authorizedUrl = await resolveAuthenticatedStorageUrl(url);
        if (authorizedUrl && fileWindow) fileWindow.location.href = authorizedUrl;
        else fileWindow?.close();
    };

    // Desfazer unificação normal não existe no banco: a unificação não guarda o estado anterior dos contratos e das parcelas,
    // então nenhuma reversão fiel é possível. O botão fica oculto até a unificação passar a registrar um retrato do estado anterior.

    return (
        <div className="flex flex-col gap-3 animate-in fade-in duration-500 pb-24 md:pb-6">
            <div className="flex items-center">
                <SystemBackButton onClick={onBack} label="Fechar" />
            </div>

            <div className="bg-slate-950/90 backdrop-blur-md py-3 -mx-4 px-4 border-b border-slate-800/50 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-full bg-gradient-to-br flex items-center justify-center text-white shrink-0 shadow-lg ${status === 'PAID' ? 'from-emerald-500 to-emerald-600 shadow-emerald-900/20' : status === 'OVERDUE' ? 'from-rose-500 to-rose-600 shadow-rose-900/20' : 'from-blue-500 to-blue-600 shadow-blue-900/20'}`}>
                        <FileText size={16} />
                    </div>
                    <div>
                        <div className="flex items-center gap-2 mb-0.5">
                            <h1 className="text-base font-semibold text-white uppercase tracking-tight">{loan.debtorName}</h1>
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-black text-white uppercase tracking-widest ${statusColor}`}>{String(loan.status).toUpperCase() === 'RENEGOCIADO' && status === 'PAID' ? 'Renegociado' : status === 'OVERDUE' ? 'Atrasado' : status === 'PAID' ? 'Quitado' : 'Ativo'}</span>
                            {extraTermBadgeLabel(loan) && (
                                <span className="px-2 py-0.5 bg-sky-500/15 border border-sky-500/40 text-sky-300 rounded-full text-[9px] font-black uppercase tracking-widest">{extraTermBadgeLabel(loan)}</span>
                            )}
                            {loan.last_billed_at && new Date(loan.last_billed_at).toDateString() === new Date().toDateString() && (
                                <span className="px-2 py-0.5 bg-emerald-500 rounded-full text-[9px] font-black text-white uppercase tracking-widest animate-in fade-in zoom-in duration-300">Cobrado Hoje</span>
                            )}
                        </div>
                        <div className="flex items-center gap-3">
                            <p className="text-[10px] text-slate-500 font-medium uppercase tracking-widest flex items-center gap-1"><User size={10}/> {loan.debtorPhone}</p>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-2 md:flex items-center gap-3 md:gap-6">
                    <div className="space-y-0.5"><p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Valor Principal</p><p className="text-sm font-black text-white">{formatMoney(loan.principal, isStealthMode)}</p></div>
                    <div className="space-y-0.5 text-right md:text-left"><p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Próximo Vencimento</p><p className="text-sm font-black text-blue-400">{nextDueDateDisplay}</p></div>
                </div>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
                <div className="min-w-0 space-y-4 lg:space-y-6">
                    {loan.activeAgreement ? (
                        <div className="space-y-4">
                            <h3 className="text-xs font-black uppercase text-indigo-400 tracking-widest flex items-center gap-2"><History size={16} /> Acordo Ativo</h3>
                            <AgreementView agreement={loan.activeAgreement} loan={loan} activeUser={activeUser} onUpdate={onRefresh || (() => {})} onPayment={(inst, amount, forgiveLateFee, destination) => onAgreementPayment?.(loan, loan.activeAgreement!, inst, amount, forgiveLateFee, destination)} onReversePayment={(inst) => onReverseAgreementPayment?.(loan, loan.activeAgreement!, inst)} isStealthMode={isStealthMode} onNavigate={onNavigate} />
                        </div>
                    ) : (
                        <section aria-label="Resumo financeiro" className="min-w-0 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
                            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-100"><TrendingUp size={18} className="shrink-0 text-blue-400" aria-hidden="true" /> Resumo financeiro</h3>
                            <div data-contract-balance-total className="rounded-xl bg-slate-950 px-4 py-3.5">
                                <p className="text-xs font-medium text-slate-300">Total atual</p>
                                <p className="mt-1 break-words text-2xl font-semibold leading-tight tracking-tight text-emerald-400 tabular-nums sm:text-3xl">{formatMoney(summaryBalance.totalRemaining, isStealthMode)}</p>
                            </div>
                            <dl className="mt-2 divide-y divide-slate-800">
                                <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3">
                                    <dt className="flex min-w-0 items-center gap-2.5 text-sm font-medium text-slate-300"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-300"><Coins size={17} aria-hidden="true" /></span>Principal restante</dt>
                                    <dd className="ml-auto min-w-0 break-words text-right text-base font-semibold text-slate-100 tabular-nums">{formatMoney(summaryBalance.principalRemaining, isStealthMode)}</dd>
                                </div>
                                <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3">
                                    <dt className="flex min-w-0 items-center gap-2.5 text-sm font-medium text-slate-300"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-400"><Percent size={17} aria-hidden="true" /></span>Juros acumulados</dt>
                                    <dd className="ml-auto min-w-0 break-words text-right text-base font-semibold text-blue-400 tabular-nums">{formatMoney(summaryBalance.interestRemaining, isStealthMode)}</dd>
                                </div>
                                <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-3">
                                    <dt className="flex min-w-0 items-center gap-2.5 text-sm font-medium text-slate-300"><span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${!isStealthMode && summaryBalance.lateFeeRemaining > 0 ? 'bg-rose-500/10 text-rose-400' : 'bg-slate-800 text-slate-400'}`}><AlertTriangle size={17} aria-hidden="true" /></span>Multa/Mora</dt>
                                    <dd className={`ml-auto min-w-0 break-words text-right text-base font-semibold tabular-nums ${!isStealthMode && summaryBalance.lateFeeRemaining > 0 ? 'text-rose-400' : 'text-slate-200'}`}>{formatMoney(summaryBalance.lateFeeRemaining, isStealthMode)}</dd>
                                </div>
                            </dl>
                            {delayDetails && (
                                <div className="mt-6 pt-6 border-t border-slate-800 animate-in fade-in slide-in-from-top-2 duration-500">
                                    <div className="flex items-center justify-between mb-4"><h4 className="text-[10px] font-black uppercase text-rose-500 tracking-widest flex items-center gap-2"><AlertTriangle size={12} /> Detalhamento de Atraso</h4><span className="px-2 py-0.5 bg-rose-500/10 text-rose-500 text-[9px] font-bold rounded-full border border-rose-500/20">{delayDetails.totalDaysLate} {delayDetails.totalDaysLate === 1 ? 'dia' : 'dias'} em atraso</span></div>
                                    <div className="space-y-3">{delayDetails.items.map((item, idx) => <div key={idx} className="flex items-center justify-between p-3 bg-slate-950/50 border border-slate-800 rounded-lg group hover:border-rose-500/30 transition-all"><div className="flex flex-col"><span className="text-[8px] font-black text-slate-500 uppercase tracking-widest mb-1">Parcela {item.number} • {formatBRDate(item.dueDate)}</span><span className="text-[11px] font-black text-white uppercase leading-none italic">Vencimento {formatBRDate(item.dueDate)}</span></div><div className="text-right"><p className="text-sm font-black text-rose-400">{formatMoney(item.total, isStealthMode)}</p><p className="text-[9px] font-bold text-slate-600 uppercase tracking-tighter">Prin: {formatMoney(item.principal, isStealthMode)} + Enc: {formatMoney(item.interest, isStealthMode)}</p></div></div>)}</div>
                                </div>
                            )}
                        </section>
                    )}

                    <section data-contract-quick-actions aria-label="Ações rápidas" className="min-w-0 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
                        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-100"><ShieldCheck size={18} className="shrink-0 text-violet-400" aria-hidden="true" /> Ações rápidas</h3>
                        <div className="grid grid-cols-2 gap-2">
                            <ContractQuickAction icon={MessageSquare} label="Cobrar" tone="collection" disabled={!data} onClick={() => onOpenMessage(loan)} />
                            <ContractQuickAction icon={QrCode} label="Pix" tone="pix" disabled={!data} onClick={() => setIsPixModalOpen(true)} />
                            <ContractQuickAction icon={FileEdit} label="Editar" tone="edit" onClick={() => onEdit(loan)} />
                            <ContractQuickAction icon={Download} label="Extrato" tone="statement" onClick={() => onExportExtrato(loan)} />
                            {!loan.isArchived && status !== 'PAID' && <ContractQuickAction icon={Handshake} label="Renegociar" tone="edit" onClick={() => setIsNegotiationOpen(true)} />}
                        </div>
                    </section>

                    {(clientPortalFiles.length > 0 || clientVisibleFiles.length > 0) && (
                        <div className="bg-slate-900 border border-slate-800 rounded-lg p-6 space-y-4"><h3 className="text-xs font-black uppercase text-slate-500 tracking-widest flex items-center gap-2"><FileText size={16}/> Arquivos do Portal</h3><div className="grid gap-2">{[...clientPortalFiles, ...clientVisibleFiles].map((file: any) => <button key={file.id} onClick={() => void openPortalFile(file.file_url)} className="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-left hover:border-emerald-500/40 transition-colors"><span className="text-[10px] font-bold text-white truncate">{file.file_name || 'Documento'}</span><Download size={12} className="shrink-0 text-slate-500" /></button>)}</div></div>
                    )}

                    <ScopedCollectionAutomation
                        profileId={safeUUID((loan as any).profile_id) || safeUUID(activeUser?.id) || ''}
                        scope="LOAN"
                        scopeId={String(loan.id)}
                        label={loan.debtorName || 'contrato'}
                        showToast={showToast}
                    />

                    <LedgerTimeline loan={loan} groupedLedger={groupedLedger} isStealthMode={isStealthMode} onOpenReceipt={onOpenReceipt} onReverseTransaction={onReverseTransaction} />
                </div>

                <div className="space-y-6">
                    {data ? <PaymentRegistrationForm
                        loan={loan}
                        installment={data?.inst || loan.installments[0]}
                        lateFeeForgiven={lateFeeForgiven}
                        setLateFeeForgiven={setLateFeeForgiven}
                        resolvedBillingCycle={resolvedBillingCycle}
                        avAmount={avAmount}
                        setAvAmount={setAvAmount}
                        manualDateStr={manualDateStr}
                        setManualDateStr={setManualDateStr}
                        realPaymentDateStr={realPaymentDateStr}
                        setRealPaymentDateStr={setRealPaymentDateStr}
                        forgivenessMode={forgivenessMode}
                        setForgivenessMode={setForgivenessMode}
                        interestHandling={interestHandling}
                        setInterestHandling={setInterestHandling}
                        debtBreakdown={debtBreakdown}
                        subMode={subMode}
                        setSubMode={setSubMode}
                        paymentType={paymentType}
                        setPaymentType={setPaymentType}
                        isProcessing={isProcessing}
                        isStealthMode={isStealthMode}
                        showInterestDecision={showInterestDecision}
                        totalInterestDue={totalInterestDue}
                        safeParse={safeParse}
                        handleConfirm={handleConfirm}
                        onOpenPix={() => setIsPixModalOpen(true)}
                    /> : <p className="rounded-lg border border-slate-800 p-4 text-sm text-slate-400">Nenhuma parcela disponível para recebimento. Confira o histórico do contrato.</p>}

                    <div className="md:hidden grid grid-cols-1 gap-4"><button disabled={!data} onClick={() => onOpenMessage(loan)} className="flex items-center justify-center gap-2 p-4 bg-slate-900 border border-slate-800 rounded-lg text-[10px] font-black uppercase text-slate-400"><MessageSquare size={16}/> Cobrar</button></div>
                </div>
            </div>

            {isExtraTermOpen && (
                <ExtraTermModal
                    loan={loan}
                    onClose={() => setIsExtraTermOpen(false)}
                    onSaved={async () => { await onRefresh?.(); }}
                />
            )}

            {isNegotiationOpen && (
                <ContractNegotiationModal
                    loan={loan}
                    onClose={() => setIsNegotiationOpen(false)}
                    onRenegotiate={!loan.activeAgreement ? () => onRenegotiate(loan) : undefined}
                    onExtraTerm={() => setIsExtraTermOpen(true)}
                    onPaymentOffer={data?.inst || loan.installments?.[0] ? () => setIsPaymentOfferOpen(true) : undefined}
                    extraTermActive={Boolean(extraTermBadgeLabel(loan))}
                />
            )}

            {isPaymentOfferOpen && (data?.inst || loan.installments?.[0]) && (
                <PaymentOfferModal
                    loan={loan}
                    installment={data?.inst || loan.installments[0]}
                    onClose={() => setIsPaymentOfferOpen(false)}
                    onSaved={async () => { await onRefresh?.(); }}
                />
            )}

            {isPixModalOpen && data && (
                <InstallmentPixModal
                    isOpen={isPixModalOpen}
                    onClose={() => setIsPixModalOpen(false)}
                    loan={loan}
                    installment={data?.inst || loan.installments[0]}
                    debt={debtBreakdown}
                    activeUser={activeUser}
                    sources={sources}
                />
            )}
        </div>
    );
};
