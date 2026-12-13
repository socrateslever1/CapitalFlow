/**
 * Componente PaymentRegistrationForm.
 * Responsável por exibir o formulário de registro de pagamento do contrato,
 * com detecção automática do impacto do pagamento, campos de data,
 * opções de perdão de multa/mora, decisão de juros restantes e suporte
 * integrado a cobranças diárias flexíveis.
 */

import React, { useState, useEffect, useRef } from 'react';
import { Banknote, TrendingUp, ShieldCheck, CheckCircle2, Loader2, QrCode } from 'lucide-react';
import { Loan, Installment } from '../../types';
import { LateFeeWaiverOptions } from '../../components/modals/payment/LateFeeWaiverOptions';
import { formatMoney } from '../../utils/formatters';
import { BrazilianCentsInput } from '../../components/forms/BrazilianCentsInput';
import { ForgivenessMode, InterestHandling } from '../../components/modals/payment/hooks/usePaymentManagerState';
import { FlexibleDailyScreen } from '../../components/modals/payment/FlexibleDailyScreen';
import { isCapitalOnlyRecoveryLoan } from '../../utils/capitalOnlyRecovery';
import { hasActiveAgreement, isAgreementInstallmentPaid } from '../../domain/finance/calculations';

interface PaymentRegistrationFormProps {
    loan: Loan;
    installment: Installment;
    lateFeeForgiven: number;
    setLateFeeForgiven: (amount: number) => void;
    resolvedBillingCycle: string;
    avAmount: string;
    setAvAmount: (val: string) => void;
    manualDateStr: string;
    setManualDateStr: (val: string) => void;
    realPaymentDateStr: string;
    setRealPaymentDateStr: (val: string) => void;
    forgivenessMode: ForgivenessMode;
    setForgivenessMode: (mode: ForgivenessMode) => void;
    interestHandling: InterestHandling;
    setInterestHandling: (handling: InterestHandling) => void;
    debtBreakdown: any;
    subMode: 'DAYS' | 'AMORTIZE';
    setSubMode: (mode: 'DAYS' | 'AMORTIZE') => void;
    paymentType: any;
    setPaymentType: (type: any) => void;
    isProcessing: boolean;
    isStealthMode: boolean;
    showInterestDecision: boolean;
    totalInterestDue: number;
    safeParse: (val: string) => number;
    handleConfirm: () => void;
    onOpenPix?: () => void;
}

export const PaymentRegistrationForm: React.FC<PaymentRegistrationFormProps> = ({
    loan,
    installment,
    lateFeeForgiven,
    setLateFeeForgiven,
    resolvedBillingCycle,
    avAmount,
    setAvAmount,
    manualDateStr,
    setManualDateStr,
    realPaymentDateStr,
    setRealPaymentDateStr,
    forgivenessMode,
    setForgivenessMode,
    interestHandling,
    setInterestHandling,
    debtBreakdown,
    subMode,
    setSubMode,
    paymentType,
    setPaymentType,
    isProcessing,
    isStealthMode,
    showInterestDecision,
    totalInterestDue,
    safeParse,
    handleConfirm,
    onOpenPix
}) => {
    const isCapitalOnlyRecovery = isCapitalOnlyRecoveryLoan(loan);
    const [autoFillMode, setAutoFillMode] = useState<'NONE' | 'TOTAL' | 'INTEREST'>('TOTAL');
    const previousAutoFillRef = useRef<{ mode: 'NONE' | 'TOTAL'; amount: string } | null>(null);

    useEffect(() => {
        if (autoFillMode === 'TOTAL') {
            setAvAmount(debtBreakdown.total - lateFeeForgiven > 0 ? (debtBreakdown.total - lateFeeForgiven).toFixed(2) : '');
        } else if (autoFillMode === 'INTEREST') {
            setAvAmount(Math.max(0, totalInterestDue - lateFeeForgiven).toFixed(2));
        }
    }, [debtBreakdown.total, totalInterestDue, lateFeeForgiven, autoFillMode, setAvAmount]);
    const forgivesFine = forgivenessMode === 'FINE_ONLY' || forgivenessMode === 'FINE_AND_MORA' || forgivenessMode === 'BOTH' || forgivenessMode === 'TOTAL_CHARGES' || isCapitalOnlyRecovery;
    const forgivesMora = forgivenessMode === 'MORA_ONLY' || forgivenessMode === 'INTEREST_ONLY' || forgivenessMode === 'FINE_AND_MORA' || forgivenessMode === 'BOTH' || forgivenessMode === 'TOTAL_CHARGES' || isCapitalOnlyRecovery;

    const toggleFineForgiveness = () => {
        setLateFeeForgiven(0);
        if (forgivenessMode === 'FINE_ONLY') setForgivenessMode('NONE');
        else if (forgivenessMode === 'MORA_ONLY' || forgivenessMode === 'INTEREST_ONLY') setForgivenessMode('FINE_AND_MORA');
        else if (forgivenessMode === 'FINE_AND_MORA' || forgivenessMode === 'BOTH') setForgivenessMode('MORA_ONLY');
        else setForgivenessMode('FINE_ONLY');
    };

    const toggleMoraForgiveness = () => {
        setLateFeeForgiven(0);
        if (forgivenessMode === 'MORA_ONLY' || forgivenessMode === 'INTEREST_ONLY') setForgivenessMode('NONE');
        else if (forgivenessMode === 'FINE_ONLY') setForgivenessMode('FINE_AND_MORA');
        else if (forgivenessMode === 'FINE_AND_MORA' || forgivenessMode === 'BOTH') setForgivenessMode('FINE_ONLY');
        else setForgivenessMode('MORA_ONLY');
    };

    const toggleInterestAutoFill = () => {
        if (autoFillMode === 'INTEREST') {
            const previous = previousAutoFillRef.current;
            const nextMode = previous?.mode ?? 'TOTAL';
            setAutoFillMode(nextMode);
            if (nextMode === 'NONE') {
                setAvAmount(previous?.amount ?? '');
            } else {
                setAvAmount(debtBreakdown.total - lateFeeForgiven > 0 ? (debtBreakdown.total - lateFeeForgiven).toFixed(2) : '');
            }
            previousAutoFillRef.current = null;
            return;
        }

        previousAutoFillRef.current = { mode: autoFillMode, amount: avAmount || '' };
        setAutoFillMode('INTEREST');
        setAvAmount(Math.max(0, totalInterestDue - lateFeeForgiven).toFixed(2));
    };

    if (!hasActiveAgreement(loan) && (resolvedBillingCycle === 'DAILY_FREE' || resolvedBillingCycle === 'DAILY_FIXED_TERM')) {
        return (
            <FlexibleDailyScreen
                amount={avAmount}
                setAmount={setAvAmount}
                manualDateStr={manualDateStr}
                setManualDateStr={setManualDateStr}
                debt={debtBreakdown}
                loan={loan}
                subMode={subMode}
                setSetSubMode={setSubMode}
                paymentType={paymentType}
                setPaymentType={setPaymentType}
                onConfirmFull={() => setAvAmount(debtBreakdown.total.toFixed(2))}
            />
        );
    }

    return (
        <section data-receipt-registration aria-label="Registrar recebimento" className="min-w-0 rounded-xl border border-slate-800 bg-slate-900 p-3 sm:p-5">
            <div className="space-y-4">
                <header className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                        <Banknote size={18} className="shrink-0 text-blue-400" aria-hidden="true" />
                        Registrar recebimento
                    </h2>
                    <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                        <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                        Automático
                    </span>
                </header>
                <div className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 focus-within:border-blue-500">
                    <label htmlFor="contract-receipt-amount" className="block text-xs font-medium text-slate-300">Valor a receber</label>
                    <div className="mt-1 flex min-w-0 items-baseline gap-2">
                        <span className="shrink-0 text-xl font-semibold text-blue-400" aria-hidden="true">R$</span>
                        <BrazilianCentsInput
                            id="contract-receipt-amount"
                            value={avAmount || ''}
                            onValueChange={next => {
                                setAvAmount(next);
                                setAutoFillMode('NONE');
                                previousAutoFillRef.current = null;
                            }}
                            disabled={isProcessing}
                            className="w-full min-w-0 bg-transparent text-2xl font-semibold tabular-nums text-white outline-none placeholder:text-slate-500 sm:text-3xl"
                            placeholder="0,00"
                        />
                    </div>
                </div>

                {hasActiveAgreement(loan) ? (
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            aria-pressed={autoFillMode === 'TOTAL'}
                            onClick={() => {
                                setAutoFillMode('TOTAL');
                                setAvAmount(debtBreakdown.total - lateFeeForgiven > 0 ? (debtBreakdown.total - lateFeeForgiven).toFixed(2) : '');
                            }}
                            className={`min-h-11 min-w-[120px] flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                                autoFillMode === 'TOTAL'
                                    ? 'bg-blue-500/15 border-blue-500 text-blue-200'
                                    : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
                            }`}
                        >
                            <span>Total da Parcela ({formatMoney(Math.max(0, debtBreakdown.total - lateFeeForgiven), isStealthMode)})</span>
                        </button>
                        {totalInterestDue > 0 && (
                            <button
                                type="button"
                                aria-pressed={autoFillMode === 'INTEREST'}
                                onClick={toggleInterestAutoFill}
                                className={`min-h-11 min-w-[120px] flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                                    autoFillMode === 'INTEREST'
                                        ? 'bg-amber-500/15 border-amber-500 text-amber-200'
                                        : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-amber-500/60'
                                }`}
                            >
                                <span>Somente Atraso ({formatMoney(Math.max(0, totalInterestDue - lateFeeForgiven), isStealthMode)})</span>
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            aria-pressed={autoFillMode === 'INTEREST'}
                            onClick={toggleInterestAutoFill}
                            className={`min-h-11 min-w-[120px] flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                                autoFillMode === 'INTEREST'
                                    ? 'bg-amber-500/15 border-amber-500 text-amber-200'
                                    : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-amber-500/60'
                            }`}
                        >
                            <span>{autoFillMode === 'INTEREST' ? 'Juros e encargos selecionados' : 'Receber apenas juros e encargos'}</span>
                        </button>
                    </div>
                )}

                {safeParse(avAmount) > 0 && (
                    <div className="flex items-start gap-2.5 rounded-lg border border-blue-500/20 bg-blue-500/[0.06] px-3 py-3" aria-live="polite">
                            <TrendingUp size={18} className="mt-0.5 shrink-0 text-blue-400" aria-hidden="true" />
                            <div className="min-w-0">
                                <p className="mb-1 text-xs font-medium text-blue-300">Impacto do recebimento</p>
                                <p className="text-sm leading-relaxed text-slate-100">
                                    {(() => {
                                        const val = safeParse(avAmount);
                                        const totalDue = Math.max(0, debtBreakdown.total - lateFeeForgiven);
                                        const interestDue = Math.max(0, totalInterestDue - lateFeeForgiven);
                                        if (isCapitalOnlyRecovery) {
                                            if (val >= debtBreakdown.principal - 0.05) return 'Quitação sem juros: recebe apenas o capital e encerra os encargos.';
                                            return `Recebimento sem juros: abate ${formatMoney(val, isStealthMode)} diretamente do capital.`;
                                        }
                                        if (hasActiveAgreement(loan)) {
                                            const agreement = loan.activeAgreement;
                                            const openCount = agreement?.installments?.filter((i: any) => !isAgreementInstallmentPaid(i, loan.status)).length || 0;
                                            const isLastInstallment = openCount <= 1;
                                            const instNum = installment?.number || (agreement?.installments?.length ? agreement.installments.length - openCount + 1 : 1);
                                            if (val >= totalDue - 0.05) {
                                                if (isLastInstallment) {
                                                    return `Quitação do acordo: Recebimento da última parcela (${instNum}) e encerramento do contrato.`;
                                                }
                                                return `Recebimento da parcela ${instNum} do acordo. Restarão ${openCount - 1} parcela(s).`;
                                            }
                                            return `Recebimento parcial da parcela ${instNum} do acordo: abate ${formatMoney(val, isStealthMode)}.`;
                                        }
                                        if (val >= totalDue - 0.05) return 'Quitação total: O contrato será encerrado e arquivado.';
                                        if (val >= interestDue - 0.05) {
                                            const amort = val - interestDue;
                                            if (amort > 0.05) return `Encargos + Amortização: Quita os juros e abate ${formatMoney(amort, isStealthMode)} do capital principal.`;
                                            return 'Renovação: Quita os juros/multas do período e mantém o capital principal.';
                                        }
                                        return `Recebimento Parcial: Abate ${formatMoney(val, isStealthMode)} apenas dos juros/encargos acumulados.`;
                                    })()}
                                </p>
                            </div>
                    </div>
                )}

                <LateFeeWaiverOptions loan={loan} installment={installment} lateFee={debtBreakdown.fine + debtBreakdown.dailyMora} referenceDate={realPaymentDateStr} value={lateFeeForgiven} onChange={(amount) => { setForgivenessMode('NONE'); setLateFeeForgiven(amount); }} isStealthMode={isStealthMode} />

                <div className="space-y-2 border-t border-slate-800 pt-3">
                    <div className="flex items-center gap-2">
                        <ShieldCheck size={14} className="text-rose-500" />
                        <h3 className="text-sm font-semibold text-slate-200">Dispensa de encargos</h3>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        <button type="button" aria-pressed={forgivesFine && forgivenessMode !== 'TOTAL_CHARGES'} onClick={toggleFineForgiveness} className={`min-h-11 rounded-lg border px-2 py-2 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue-400 ${forgivesFine && forgivenessMode !== 'TOTAL_CHARGES' ? 'bg-rose-600 border-rose-500 text-white' : 'bg-slate-950 border-slate-700 text-slate-300'}`}>Perdoar Multa</button>
                        <button type="button" aria-pressed={forgivesMora && forgivenessMode !== 'TOTAL_CHARGES'} onClick={toggleMoraForgiveness} className={`min-h-11 rounded-lg border px-2 py-2 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue-400 ${forgivesMora && forgivenessMode !== 'TOTAL_CHARGES' ? 'bg-orange-600 border-orange-500 text-white' : 'bg-slate-950 border-slate-700 text-slate-300'}`}>Perdoar Mora</button>
                        <button type="button" aria-pressed={forgivenessMode === 'TOTAL_CHARGES'} onClick={() => { setLateFeeForgiven(0); setForgivenessMode(forgivenessMode === 'TOTAL_CHARGES' ? 'NONE' : 'TOTAL_CHARGES'); }} className={`col-span-2 min-h-11 rounded-lg border px-2 py-2 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue-400 ${forgivenessMode === 'TOTAL_CHARGES' ? 'bg-emerald-600 border-emerald-500 text-white' : 'bg-slate-950 border-slate-700 text-slate-300'}`}>Perdoar 100% dos Encargos</button>
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-1.5">
                        <label className="block text-xs font-medium text-slate-300">Data Recebimento</label>
                        <input type="date" value={realPaymentDateStr} onChange={(e) => setRealPaymentDateStr(e.target.value)} className="bg-transparent text-white font-bold text-sm outline-none w-full appearance-none cursor-pointer" />
                    </div>
                    <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-1.5">
                        <label className="block text-xs font-medium text-slate-300">
                            {hasActiveAgreement(loan) ? 'Vencimento da Parcela' : 'Próximo Vencimento'}
                        </label>
                        <input
                            type="date"
                            value={manualDateStr || ''}
                            onChange={(e) => setManualDateStr(e.target.value)}
                            disabled={hasActiveAgreement(loan)}
                            className={`bg-transparent text-white font-bold text-sm outline-none w-full appearance-none ${hasActiveAgreement(loan) ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                        />
                    </div>
                </div>

                {!hasActiveAgreement(loan) && showInterestDecision && (
                    <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-2">
                        <label className="block text-xs font-medium text-slate-300">Saldo de Juros Restante</label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <button onClick={() => setInterestHandling('KEEP_PENDING')} className={`p-3 rounded-lg border text-[10px] font-black uppercase transition-all ${interestHandling === 'KEEP_PENDING' ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-950 border-slate-700 text-slate-300'}`}>Continuar nesta parcela<br/><span className="normal-case opacity-70">mantém a data atual</span></button>
                            <button onClick={() => setInterestHandling('RENEW_KEEP_PENDING')} className={`p-3 rounded-lg border text-[10px] font-black uppercase transition-all ${interestHandling === 'RENEW_KEEP_PENDING' ? 'bg-amber-600 border-amber-500 text-white' : 'bg-slate-950 border-slate-700 text-slate-300'}`}>Criar novo vencimento<br/><span className="normal-case opacity-70">leva o saldo ao próximo ciclo</span></button>
                            <button onClick={() => setInterestHandling('CAPITALIZE')} className={`p-3 rounded-lg border text-[10px] font-black uppercase transition-all ${interestHandling === 'CAPITALIZE' ? 'bg-rose-600 border-rose-500 text-white' : 'bg-slate-950 border-slate-700 text-slate-300'}`}>Incorporar encargos<br/><span className="normal-case opacity-70">soma juros e atraso ao capital</span></button>
                        </div>
                    </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {onOpenPix && (
                        <button
                            type="button"
                            onClick={onOpenPix}
                            className="w-full py-4 bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-500/40 hover:border-cyan-400 text-cyan-300 rounded-lg font-black uppercase text-xs tracking-wider transition-all flex items-center justify-center gap-2"
                        >
                            <QrCode size={18} /> Gerar Cobrança Pix
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={handleConfirm}
                        disabled={isProcessing || !avAmount || safeParse(avAmount) <= 0}
                        className={`w-full min-h-12 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg font-semibold text-sm transition-colors flex items-center justify-center gap-2 focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-50 disabled:cursor-not-allowed ${!onOpenPix ? 'sm:col-span-2 py-5 text-sm' : ''}`}
                    >
                        {isProcessing ? <Loader2 className="animate-spin" size={18} /> : <><CheckCircle2 size={18} /> Confirmar Recebimento</>}
                    </button>
                </div>
            </div>
        </section>
    );
};
