import React, { useEffect, useRef, useState } from 'react';
import { AppIcon } from '../icons/AppIcons';
import { Modal, modalPrimaryActionClass } from '../ui/Modal';
import { LateFeeWaiverOptions } from './payment/LateFeeWaiverOptions';
import { Loader2, MessageSquare, DollarSign, Calendar, CalendarClock, AlertCircle, Banknote, CheckCircle2, TrendingUp, AlertTriangle, Clock, Receipt, ShieldCheck } from 'lucide-react';
import { Loan, Installment } from '../../types';
import { parseDateOnlyUTC, toISODateOnlyUTC } from '../../utils/dateHelpers';
import { FlexibleDailyScreen } from './payment/FlexibleDailyScreen';
import { usePaymentManagerState, ForgivenessMode } from './payment/hooks/usePaymentManagerState';
import { isCapitalOnlyRecoveryLoan } from '../../utils/capitalOnlyRecovery';
import { formatMoney, parseCurrency } from '../../utils/formatters';
import { resolveLiveBrazilianCentsChange, formatPastedBrazilianMoney } from '../../features/wallet/utils/liveBrazilianMoneyInput';
import { previewFinancialOperation, type FinancialOperationResult, type FinancialOperationType, type FinancialPaymentMethod } from '../../services/payments/paymentEngineV4';
import { resolveReceiptDecision, isRecurringReceiptCycle, type ReceiptBusinessAction } from '../../services/payments/receiptDecision';
import { matchBankNoticeAccount, suggestReceiptDescription } from '../../features/wallet/domain/bankNoticeReview';
import { WalletAccountLogo } from '../wallet/WalletAccountLogo';
import { businessDateInManaus } from '../../utils/businessDate';
import { ReceiptRemainderDecision } from './payment/ReceiptRemainderDecision';
import { useModal } from '../../contexts/ModalContext';
import { InstallmentPixCopyBox } from './payment/InstallmentPixCopyBox';
import type { PersonalWalletAccount } from '../../services/personalWallet.service';
import { walletRepository } from '../../features/wallet/services/walletRepository';
import { filterOperationalSources } from '../../utils/testSource';
import { ReceiptAccountDestinationList, ReceiptSourceDestinationList } from '../wallet/ReceiptDestinationSelector';
import { SelectOptionList } from '../ui/SelectOptionList';
import { FormErrorSummary } from '../forms/FieldError';
import { WalletOptionGlyph } from '../wallet/WalletAccountLogo';
import { serverErrorMessage } from '../../i18n';

export type PaymentManagerFooterState = {
    /** Rótulo curto do único botão primário (Revisar/Registrar). */
    label: string;
    saving: boolean;
    error: string;
};

interface PaymentManagerModalProps {
    data: {loan: Loan, inst: Installment, calculations: any,
        paymentDate?: string, initialAmount?: number | null} | null;
    onClose: () => void;
    isProcessing: boolean;
    paymentType: 'FULL' | 'RENEW_INTEREST' | 'RENEW_AV' | 'LEND_MORE' | 'CUSTOM' | 'PARTIAL_INTEREST';
    setPaymentType: (t: any) => void;
    avAmount: string;
    setAvAmount: (v: string) => void;
    onConfirm: (
        forgivePenalty: ForgivenessMode,
        manualDate?: Date | null,
        amountPaid?: number,
        realDate?: Date | null,
        interestHandling?: FinancialOperationType,
        paymentTypeOverride?: string,
        avAmountOverride?: string,
        contextOverride?: { loan: Loan; inst: Installment; calculations: any },
        lateFeeForgiven?: number,
        paymentMethod?: FinancialPaymentMethod,
        expectedPreview?: FinancialOperationResult,
        receiptDestinationAccountId?: string | null,
        receiptDestinationSourceId?: string | null,
        /** Descrição sugerida/editada na folha (gravada como motivo). */
        description?: string
    ) => void;
    onOpenMessage?: (loan: Loan) => void;
    /**
     * Embutido na folha de conferência/recebimento (item 39): mesmas
     * ferramentas e mesmo motor, sem sair para outra janela. O botão
     * primário mora no rodapé de quem envolve (um confirmar só) e é
     * disparado por `confirmRef`; modo/salvando/erro vão no
     * `onFooterStateChange`.
     */
    embedded?: boolean;
    /** Forma vinda do aviso (Pix recebido abre em Pix). */
    initialPaymentMethod?: FinancialPaymentMethod;
    /** Instituição do aviso: conta correspondente única pré-selecionada. */
    institution?: string;
    onFooterStateChange?: (state: PaymentManagerFooterState) => void;
    /** Quem mandou/cliente p/ a descrição sugerida editável. */
    descriptionContext?: {
        payer?: string | null; clientName?: string | null;
        installmentNumber?: number | null;
    };
    confirmRef?: React.MutableRefObject<(() => void) | null>;
}

export const PaymentManagerModal: React.FC<PaymentManagerModalProps> = ({
    data, onClose, isProcessing, paymentType, setPaymentType, avAmount, setAvAmount, onConfirm, onOpenMessage,
    embedded = false, initialPaymentMethod, institution, onFooterStateChange, confirmRef,
    descriptionContext
}) => {
    const { activeUser: modalActiveUser, sources: modalSources } = useModal();
    const [lateFeeForgiven, setLateFeeForgiven] = useState(0);
    const {
        manualDateStr, setManualDateStr, manualDateEdited,
        realPaymentDateStr, setRealPaymentDateStr,
        subMode, setSubMode,
        forgivenessMode, setForgivenessMode,
        debtBreakdown,
        resolvedBillingCycle
    } = usePaymentManagerState({ data, paymentType, setPaymentType, avAmount, setAvAmount, lateFeeForgiven });

    const [autoFillMode, setAutoFillMode] = useState<'NONE' | 'TOTAL' | 'INTEREST'>(
        data?.initialAmount ? 'NONE' : 'TOTAL');
    const [paymentMethod, setPaymentMethod] = useState<FinancialPaymentMethod>('OTHER');
    const [backendPreview, setBackendPreview] = useState<FinancialOperationResult | null>(null);
    const [previewError, setPreviewError] = useState('');
    const [isPreviewing, setIsPreviewing] = useState(false);
    const [walletAccounts, setWalletAccounts] = useState<PersonalWalletAccount[]>([]);
    const [walletAccountsLoaded, setWalletAccountsLoaded] = useState(false);
    const [isWalletReceiptAdmin, setIsWalletReceiptAdmin] = useState(false);
    const [receiptDestinationAccountId, setReceiptDestinationAccountId] = useState('');
    const [receiptDestinationSourceId, setReceiptDestinationSourceId] = useState('');
    const [walletAccountLoadError, setWalletAccountLoadError] = useState('');
    const [businessAction, setBusinessAction] = useState<ReceiptBusinessAction>('CAPITALIZE_REMAINDER');
    const [description, setDescription] = useState('');
    const descriptionDirtyRef = useRef(false);
    const previousAutoFillRef = useRef<{ mode: 'NONE' | 'TOTAL'; amount: string } | null>(null);
    const totalInterestDue = debtBreakdown.interest + debtBreakdown.fine + debtBreakdown.dailyMora;
    const payableTotal = Math.max(0, debtBreakdown.total - lateFeeForgiven);
    const payableInterestDue = Math.max(0, totalInterestDue - lateFeeForgiven);

    useEffect(() => { setLateFeeForgiven(0); }, [data?.loan?.id, data?.inst?.id]);
    useEffect(() => {
        if (initialPaymentMethod) { setPaymentMethod(initialPaymentMethod); return; }
        const preferred = String(data?.loan?.preferredPaymentMethod || 'OTHER').toUpperCase();
        const supported = ['PIX', 'CASH', 'BANK_TRANSFER', 'CREDIT_CARD', 'BOLETO', 'OTHER'];
        setPaymentMethod((supported.includes(preferred) ? preferred : 'OTHER') as FinancialPaymentMethod);
    }, [data?.loan?.id, data?.loan?.preferredPaymentMethod, initialPaymentMethod]);
    useEffect(() => {
        setBackendPreview(null);
        setPreviewError('');
    }, [data?.loan?.id, data?.inst?.id, avAmount, realPaymentDateStr, manualDateStr, forgivenessMode, lateFeeForgiven, paymentMethod, businessAction, receiptDestinationAccountId, receiptDestinationSourceId]);
    useEffect(() => {
        let active = true;
        setWalletAccountsLoaded(false);
        setIsWalletReceiptAdmin(true);
        setReceiptDestinationAccountId('');
        setReceiptDestinationSourceId('');
        setWalletAccountLoadError('');
        if (!data?.loan?.id) return () => { active = false; };
        void walletRepository.loadOverview()
            .then((snapshot) => {
                if (!active) return;
                setWalletAccounts(snapshot.accounts.filter(account => !account.archived_at));
            })
            .catch(() => {
                if (active) {
                    setWalletAccounts([]);
                    setWalletAccountLoadError('Contas indisponíveis. O recebimento padrão continua disponível.');
                }
            })
            .finally(() => {
                if (active) setWalletAccountsLoaded(true);
            });
        return () => { active = false; };
    }, [data?.loan?.id]);

    // Conta que recebeu o valor: a instituição do aviso já reconhecida
    // pré-seleciona a conta correspondente quando é única (trocável e
    // limpável; ambíguo não chuta). Sem seleção, destino padrão.
    const destinationTouchedRef = useRef(false);
    useEffect(() => { destinationTouchedRef.current = false; }, [data?.loan?.id, data?.inst?.id]);
    useEffect(() => {
        if (!embedded || !institution || destinationTouchedRef.current
            || receiptDestinationAccountId || !walletAccountsLoaded) return;
        const match = matchBankNoticeAccount(
            { institution, cents: 0, at: Date.now(), mode: 'ACCOUNT', direction: 'IN' },
            walletAccounts);
        if (match) setReceiptDestinationAccountId(match.id);
    }, [embedded, institution, walletAccounts, walletAccountsLoaded, receiptDestinationAccountId]);
    const chooseDestinationAccount = (id: string) => {
        destinationTouchedRef.current = true;
        setReceiptDestinationAccountId(id);
    };

    useEffect(() => {
        if (autoFillMode === 'TOTAL') setAvAmount(payableTotal > 0 ? payableTotal.toFixed(2) : '');
        else if (autoFillMode === 'INTEREST') setAvAmount(payableInterestDue.toFixed(2));
    }, [autoFillMode, payableTotal, payableInterestDue, setAvAmount]);

    if (!data) return null;

    const { loan, calculations } = data;
    const isCapitalOnlyRecovery = isCapitalOnlyRecoveryLoan(loan);
    const currentSource = modalSources.find((s: any) => s.id === loan.sourceId) || null;
    const destinationSources = filterOperationalSources(modalSources || []).filter(
        (source: any) => !source.archived_at && !source.archivedAt
    );

    const safeParse = (val: string) => parseCurrency(val);

    const amountEntering = safeParse(avAmount);
    const effectiveLateFeeDue = Math.max(0, debtBreakdown.fine + debtBreakdown.dailyMora - lateFeeForgiven);
    const missingInterest = Math.max(0, debtBreakdown.interest - amountEntering);
    const baseDecision = resolveReceiptDecision({
        amountReceived: amountEntering,
        principal: debtBreakdown.principal,
        interest: debtBreakdown.interest,
        lateFee: effectiveLateFeeDue,
        billingCycle: resolvedBillingCycle,
    });
    const showInterestDecision = baseDecision.needsBusinessChoice;
    const automaticDecision = showInterestDecision
        ? resolveReceiptDecision({
            amountReceived: amountEntering,
            principal: debtBreakdown.principal,
            interest: debtBreakdown.interest,
            lateFee: effectiveLateFeeDue,
            billingCycle: resolvedBillingCycle,
            businessAction,
        })
        : baseDecision;
    const effectiveOperation = automaticDecision.operationType;
    const effectiveManualDate = effectiveOperation === 'RENEW_KEEP_PENDING' || effectiveOperation === 'CAPITALIZE_RENEWAL' || effectiveOperation === 'DISCOUNT_RENEWAL'
        ? (manualDateStr && (manualDateEdited || effectiveOperation !== 'RENEW_KEEP_PENDING' || !['MONTHLY', 'GIRO', 'REVOLVING'].includes(String(resolvedBillingCycle))) ? parseDateOnlyUTC(manualDateStr) : null)
        : null;
    const effectiveForgivenessMode: ForgivenessMode = lateFeeForgiven > 0.05 && forgivenessMode === 'NONE'
        ? 'FINE_AND_MORA'
        : forgivenessMode;

    const handleConfirmWrapper = async () => {
        const val = safeParse(avAmount);
        if (val <= 0) { setPreviewError('Informe o valor recebido para continuar.'); return; }
        if (!realPaymentDateStr || realPaymentDateStr > businessDateInManaus()) {
            setPreviewError('Informe a data do recebimento (hoje ou uma data passada).');
            return;
        }
        // Destino opcional: sem seleção, preserva o retorno às fontes originais.
        if (receiptDestinationAccountId && (
            !isWalletReceiptAdmin || !walletAccountsLoaded ||
            !walletAccounts.some(account => account.id === receiptDestinationAccountId)
        )) {
            setPreviewError('Conta indisponível. Escolha outra ou mantenha o recebimento padrão.');
            return;
        }
        const chosenWalletAccount = receiptDestinationAccountId
            ? walletAccounts.find(account => account.id === receiptDestinationAccountId)
            : null;
        if (receiptDestinationSourceId && chosenWalletAccount?.capital_source_id && chosenWalletAccount.capital_source_id !== receiptDestinationSourceId) {
            setPreviewError('Esta conta da Carteira está vinculada a outra fonte de capital. Desmarque a conta ou escolha a fonte correspondente.');
            return;
        }
        if (receiptDestinationSourceId && !destinationSources.some(source => source.id === receiptDestinationSourceId)) {
            setPreviewError('Fonte de destino indisponível. Escolha outra ou mantenha o recebimento padrão.');
            return;
        }
        const realPaymentDate = realPaymentDateStr ? parseDateOnlyUTC(realPaymentDateStr) : new Date();
        if (!backendPreview) {
            setIsPreviewing(true);
            setPreviewError('');
            try {
                const preview = await previewFinancialOperation({
                    loanId: String(loan.id),
                    installmentId: String(data.inst.id),
                    operationType: effectiveOperation,
                    amountReceived: val,
                    paymentMethod,
                    paymentDate: toISODateOnlyUTC(realPaymentDate),
                    competenceDate: toISODateOnlyUTC(realPaymentDate),
                    forgivenessMode: effectiveForgivenessMode,
                    requestedLateFeeForgiven: lateFeeForgiven,
                    manualDueDate: effectiveManualDate
                        ? toISODateOnlyUTC(effectiveManualDate)
                        : null,
                });
                setBackendPreview(preview);
            } catch (error: any) {
                setPreviewError(serverErrorMessage(error, 'Não foi possível revisar este recebimento. Tente novamente.'));
            } finally {
                setIsPreviewing(false);
            }
            return;
        }
        onConfirm(effectiveForgivenessMode, effectiveManualDate, val, realPaymentDate, effectiveOperation, undefined, undefined, undefined, lateFeeForgiven, paymentMethod, backendPreview, isWalletReceiptAdmin ? (receiptDestinationAccountId || null) : null, receiptDestinationSourceId || null, description.trim() || undefined);
    };

    // Rodapé único de quem envolve a folha embutida: um confirmar só,
    // rótulo curto inteiro (Revisar -> Registrar), erro visível.
    const footerLabel = isProcessing || isPreviewing
        ? 'Confirmando...'
        : backendPreview ? 'Registrar recebimento' : 'Revisar recebimento';
    useEffect(() => {
        if (!embedded) return;
        onFooterStateChange?.({
            label: footerLabel,
            saving: isProcessing || isPreviewing,
            error: previewError,
        });
    }, [embedded, footerLabel, isProcessing, isPreviewing, previewError, onFooterStateChange]);
    useEffect(() => {
        if (confirmRef) confirmRef.current = () => { void handleConfirmWrapper(); };
    });

    const toggleInterestAutoFill = () => {
        if (autoFillMode === 'INTEREST') {
            const previous = previousAutoFillRef.current;
            const nextMode = previous?.mode ?? 'TOTAL';
            setAutoFillMode(nextMode);
            if (nextMode === 'NONE') setAvAmount(previous?.amount ?? '');
            else setAvAmount(payableTotal > 0 ? payableTotal.toFixed(2) : '');
            previousAutoFillRef.current = null;
            return;
        }
        previousAutoFillRef.current = { mode: autoFillMode, amount: avAmount || '' };
        setAutoFillMode('INTEREST');
        setAvAmount(payableInterestDue.toFixed(2));
    };

    const hasOriginalFine = (Number(calculations.lateFee) || 0) > 0 || debtBreakdown.fine > 0 || debtBreakdown.dailyMora > 0;
    const hasChargesToForgive = !isCapitalOnlyRecovery && ((Number(calculations.interest) || 0) > 0 || debtBreakdown.interest > 0 || hasOriginalFine);
    const forgivesFine = forgivenessMode === 'FINE_ONLY' || forgivenessMode === 'FINE_AND_MORA' || forgivenessMode === 'BOTH' || forgivenessMode === 'TOTAL_CHARGES' || isCapitalOnlyRecovery;
    const forgivesMora = forgivenessMode === 'MORA_ONLY' || forgivenessMode === 'INTEREST_ONLY' || forgivenessMode === 'FINE_AND_MORA' || forgivenessMode === 'BOTH' || forgivenessMode === 'TOTAL_CHARGES' || isCapitalOnlyRecovery;
    const forgivesInterest = forgivenessMode === 'TOTAL_CHARGES' || isCapitalOnlyRecovery;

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

    // Modalidade do recebimento (item 39, caso real: pagou só os juros
    // renovando o contrato). É leitura do valor sobre o mesmo motor:
    // integral = total; só juros em ciclo recorrente renova
    // (RENEW_KEEP_PENDING); juros+atraso quita encargos; outro valor é
    // parcial com a decisão do restante quando abaixo dos juros.
    const recurringCycle = isRecurringReceiptCycle(resolvedBillingCycle);
    const near = (a: number, b: number) => Math.abs(a - b) <= 0.05;
    const modality: 'FULL' | 'INTEREST' | 'INTEREST_LATE' | 'PARTIAL' =
        amountEntering > 0 && near(amountEntering, payableTotal) ? 'FULL'
        : amountEntering > 0 && debtBreakdown.interest > 0
            && near(amountEntering, debtBreakdown.interest) ? 'INTEREST'
        : amountEntering > 0 && effectiveLateFeeDue > 0.05
            && near(amountEntering, payableInterestDue) ? 'INTEREST_LATE'
        : 'PARTIAL';
    const chooseModality = (next: typeof modality) => {
        setPreviewError('');
        if (next === 'FULL') { setAutoFillMode('TOTAL'); setAvAmount(payableTotal.toFixed(2)); }
        else if (next === 'INTEREST') {
            setAutoFillMode('NONE'); previousAutoFillRef.current = null;
            setAvAmount(debtBreakdown.interest.toFixed(2));
        } else if (next === 'INTEREST_LATE') {
            setAutoFillMode('INTEREST'); setAvAmount(payableInterestDue.toFixed(2));
        } else {
            setAutoFillMode('NONE'); previousAutoFillRef.current = null;
            if (modality !== 'PARTIAL') setAvAmount('');
            document.getElementById('contract-receipt-amount')?.focus();
        }
    };
    const modalityImpact = (() => {
        if (amountEntering <= 0) return 'Informe o valor que entrou.';
        if (isCapitalOnlyRecovery) {
            return amountEntering >= debtBreakdown.principal - 0.05
                ? 'Quitação sem juros.' : `Abate ${formatMoney(amountEntering)} do capital.`;
        }
        if (amountEntering > payableTotal + 0.05) {
            return `Acima do total a receber (${formatMoney(payableTotal)}): confira o valor antes de registrar.`;
        }
        if (modality === 'FULL') return 'Integral: quita a parcela e encerra o contrato.';
        if (modality === 'INTEREST') {
            return recurringCycle
                ? 'Só os juros: renova o contrato para o próximo ciclo, capital intacto.'
                : 'Só os juros deste ciclo; o capital continua em aberto.';
        }
        if (modality === 'INTEREST_LATE') {
            return recurringCycle
                ? 'Juros e atraso quitados: renova o contrato para o próximo ciclo.'
                : 'Juros e atraso quitados; o capital continua em aberto.';
        }
        if (amountEntering >= payableInterestDue - 0.05) {
            const amort = amountEntering - payableInterestDue;
            return amort > 0.05
                ? `Parcial: quita encargos e abate ${formatMoney(amort)} do capital.`
                : 'Parcial: quita os encargos do período.';
        }
        return `Parcial abaixo dos juros: faltam ${formatMoney(Math.max(0, debtBreakdown.interest - amountEntering))} de juros — escolha o destino da diferença abaixo.`;
    })();
    const suggestedDescription = suggestReceiptDescription({
        isPix: paymentMethod === 'PIX',
        payer: descriptionContext?.payer,
        clientName: descriptionContext?.clientName || loan.debtorName,
        modality,
        installmentNumber: descriptionContext?.installmentNumber
            ?? (data.inst as { number?: number }).number ?? null,
        recurring: recurringCycle,
    });
    useEffect(() => {
        if (embedded && !descriptionDirtyRef.current) setDescription(suggestedDescription);
    }, [embedded, suggestedDescription]);

    const onAmountInput = (event: React.ChangeEvent<HTMLInputElement>) => {
        const next = resolveLiveBrazilianCentsChange(
            event.currentTarget.value, avAmount,
            (event.nativeEvent as InputEvent).inputType);
        if (next) {
            const input = event.currentTarget;
            input.setCustomValidity('');
            setAvAmount(next.value); setAutoFillMode('NONE'); previousAutoFillRef.current = null;
            requestAnimationFrame(() => {
                if (document.activeElement === input) input.setSelectionRange(next.caret, next.caret);
            });
        }
    };
    const onAmountPaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
        event.preventDefault();
        try {
            const formatted = formatPastedBrazilianMoney(event.clipboardData.getData('text'));
            const input = event.currentTarget;
            input.setCustomValidity('');
            setAvAmount(formatted); setAutoFillMode('NONE'); previousAutoFillRef.current = null;
            requestAnimationFrame(() => {
                if (document.activeElement === input) input.setSelectionRange(formatted.length, formatted.length);
            });
        } catch { event.currentTarget.setCustomValidity('Valor colado inválido.'); }
    };
    const paymentMethodOptions: Array<[FinancialPaymentMethod, string]> = [
        ['PIX', 'Pix'], ['CASH', 'Dinheiro'], ['BANK_TRANSFER', 'Transferência'],
        ['CREDIT_CARD', 'Cartão'], ['BOLETO', 'Boleto'], ['OTHER', 'Outro'],
    ];
    const forgivenessTools = hasChargesToForgive ? <div className="space-y-3">
        <LateFeeWaiverOptions loan={loan} installment={data.inst}
            lateFee={debtBreakdown.fine + debtBreakdown.dailyMora}
            referenceDate={realPaymentDateStr} value={lateFeeForgiven}
            onChange={(amount) => { setForgivenessMode('NONE'); setLateFeeForgiven(amount); }} />
        <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={toggleFineForgiveness} aria-pressed={forgivesFine && forgivenessMode !== 'TOTAL_CHARGES'}
                className={`min-h-11 rounded-full border px-3 py-2 text-[11px] font-bold ${forgivesFine && forgivenessMode !== 'TOTAL_CHARGES' ? 'border-rose-600 bg-rose-500 text-white' : 'border-slate-800 bg-slate-900 text-slate-300'}`}>Perdoar multa</button>
            <button type="button" onClick={toggleMoraForgiveness} aria-pressed={forgivesMora && forgivenessMode !== 'TOTAL_CHARGES'}
                className={`min-h-11 rounded-full border px-3 py-2 text-[11px] font-bold ${forgivesMora && forgivenessMode !== 'TOTAL_CHARGES' ? 'border-orange-500 bg-orange-500 text-white' : 'border-slate-800 bg-slate-900 text-slate-300'}`}>Perdoar mora</button>
            <button type="button" onClick={() => { setLateFeeForgiven(0); setForgivenessMode(forgivenessMode === 'TOTAL_CHARGES' ? 'NONE' : 'TOTAL_CHARGES'); }}
                aria-pressed={forgivenessMode === 'TOTAL_CHARGES'}
                className={`col-span-2 min-h-11 rounded-full border px-3 py-2 text-[11px] font-bold ${forgivenessMode === 'TOTAL_CHARGES' ? 'border-emerald-600 bg-emerald-500 text-white' : 'border-slate-800 bg-slate-900 text-slate-300'}`}>Perdoar 100% dos encargos</button>
        </div>
    </div> : null;
    const breakdownRows = <div className="space-y-1 text-xs">
        <div className="flex justify-between gap-3 py-1"><span className="text-slate-400">Capital</span><strong>{formatMoney(debtBreakdown.principal)}</strong></div>
        <div className={`flex justify-between gap-3 py-1 ${forgivesInterest ? 'line-through opacity-50' : ''}`}><span className="text-blue-300">Juros</span><strong className="text-blue-300">{formatMoney(debtBreakdown.interest)}</strong></div>
        {debtBreakdown.fine > 0 && <div className={`flex justify-between gap-3 py-1 ${forgivesFine ? 'line-through opacity-50' : ''}`}><span className="text-rose-300">Multa</span><strong className="text-rose-300">{formatMoney(debtBreakdown.fine)}</strong></div>}
        {debtBreakdown.dailyMora > 0 && <div className={`flex justify-between gap-3 py-1 ${forgivesMora ? 'line-through opacity-50' : ''}`}><span className="text-orange-300">Mora</span><strong className="text-orange-300">{formatMoney(debtBreakdown.dailyMora)}</strong></div>}
        <div className="flex justify-between gap-3 border-t border-slate-800 py-1.5 text-sm"><span>Total a receber</span><strong className="text-emerald-300">{formatMoney(payableTotal)}</strong></div>
    </div>;
    const previewBox = backendPreview ? <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-slate-200">
        <p className="font-black uppercase text-emerald-300">Confira o resultado</p>
        <p className="mt-1.5">Valor recebido: {formatMoney(backendPreview.amount_received)} · Capital abatido: {formatMoney(backendPreview.principal_paid)} · Encargos recebidos: {formatMoney(backendPreview.interest_paid + backendPreview.late_fee_paid)}</p>
        {(backendPreview.principal_forgiven + backendPreview.interest_forgiven + backendPreview.late_fee_forgiven) > 0.05 && <p className="mt-1 font-bold text-rose-200">Desconto aplicado: {formatMoney(backendPreview.principal_forgiven + backendPreview.interest_forgiven + backendPreview.late_fee_forgiven)}</p>}
        <p className="mt-1">Saldo restante: {formatMoney(Number(backendPreview.after?.total || 0))}</p>
        {backendPreview.after?.automatic_cycle_renewal === true && <p className="mt-1.5 font-bold text-emerald-300">Contrato renovado · novo vencimento: {String(backendPreview.after.due_date).split('-').reverse().join('/')} · Encargos pendentes: {formatMoney(Number(backendPreview.after.late_fee || 0))}</p>}
    </div> : null;

    if (embedded) {
        const dailyCycle = resolvedBillingCycle === 'DAILY_FREE' || resolvedBillingCycle === 'DAILY_FIXED_TERM';
        return <div className="space-y-4">
            <label className="block min-w-0 text-xs font-semibold text-slate-300">Descrição
                <input type="text" maxLength={240} aria-label="Descrição do recebimento"
                    value={description} disabled={isProcessing}
                    placeholder="Ex.: Pix recebido — juros, renovação do contrato"
                    onChange={e => {
                        descriptionDirtyRef.current = true;
                        setDescription(e.target.value);
                    }}
                    className="mt-1 w-full min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-blue-500"/>
            </label>
            {!dailyCycle && <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-300">Modalidade</span>
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Modalidade do recebimento">
                    {([
                        ['FULL', `Integral · ${formatMoney(payableTotal)}`],
                        ...(debtBreakdown.interest > 0 ? [[
                            'INTEREST',
                            recurringCycle
                                ? `Só juros · renovar · ${formatMoney(debtBreakdown.interest)}`
                                : `Só juros · ${formatMoney(debtBreakdown.interest)}`,
                        ] as const] : []),
                        ...(effectiveLateFeeDue > 0.05 ? [[
                            'INTEREST_LATE', `Juros + atraso · ${formatMoney(payableInterestDue)}`,
                        ] as const] : []),
                        ['PARTIAL', 'Parcial'],
                    ] as Array<[typeof modality, string]>).map(([value, label]) =>
                        <button key={value} type="button" role="radio" aria-checked={modality === value}
                            disabled={isProcessing} onClick={() => chooseModality(value)}
                            className={`min-h-11 rounded-full border px-3 py-2 text-xs font-semibold ${modality === value ? 'border-blue-500 bg-blue-600 text-white' : 'border-slate-700 bg-slate-950 text-slate-200'}`}>
                            {label}
                        </button>)}
                </div>
            </div>}
            {dailyCycle
                ? <FlexibleDailyScreen amount={avAmount} setAmount={setAvAmount} manualDateStr={manualDateStr} setManualDateStr={setManualDateStr} debt={debtBreakdown} loan={loan} subMode={subMode} setSetSubMode={setSubMode} paymentType={paymentType} setPaymentType={setPaymentType} onConfirmFull={() => setAvAmount(payableTotal.toFixed(2))}/>
                : <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-300" htmlFor="contract-receipt-amount">Valor recebido (R$)</label>
                    <div className="flex items-baseline gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 focus-within:border-blue-500">
                        <span className="text-xl font-black text-blue-500">R$</span>
                        <input id="contract-receipt-amount" type="text" inputMode="decimal"
                            aria-label="Valor recebido" value={avAmount || ''}
                            onChange={onAmountInput} onPaste={onAmountPaste}
                            className="min-w-0 w-full bg-transparent text-3xl font-black text-white outline-none placeholder:text-slate-700"
                            placeholder="0,00" disabled={isProcessing}/>
                    </div>
                    <p role="status" className="mt-1.5 text-xs leading-relaxed text-slate-300">{modalityImpact}</p>
                </div>}
            <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-300">Forma de recebimento</span>
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Forma de recebimento">
                    {paymentMethodOptions.map(([value, label]) =>
                        <button key={value} type="button" role="radio" aria-checked={paymentMethod === value}
                            disabled={isProcessing} onClick={() => setPaymentMethod(value)}
                            className={`min-h-11 rounded-full border px-3 py-2 text-xs font-semibold ${paymentMethod === value ? 'border-blue-500 bg-blue-600 text-white' : 'border-slate-700 bg-slate-950 text-slate-200'}`}>
                            {label}
                        </button>)}
                </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
                <div className="min-w-0">
                    <span className="mb-1.5 block text-xs font-semibold text-slate-300">Conta que recebeu</span>
                    <SelectOptionList ariaLabel="Conta que recebeu" value={receiptDestinationAccountId}
                        clearable disabled={!walletAccountsLoaded || isProcessing}
                        placeholder={walletAccountsLoaded ? 'Destino padrão do contrato' : 'Carregando contas...'}
                        options={walletAccounts.map(account => ({
                            value: account.id, label: account.nickname,
                            subtitle: account.bank_name || undefined,
                            rightValue: formatMoney(Number(account.balance || 0)),
                            icon: <WalletAccountLogo account={account}/>,
                        }))}
                        onChange={chooseDestinationAccount}/>
                    {walletAccountLoadError && <p className="mt-1 text-[11px] text-amber-300">{walletAccountLoadError}</p>}
                </div>
                <label className="block min-w-0 text-xs font-semibold text-slate-300">Data
                    <input type="date" aria-label="Data do recebimento" value={realPaymentDateStr}
                        max={businessDateInManaus()} disabled={isProcessing}
                        onChange={e => setRealPaymentDateStr(e.target.value)}
                        className="mt-1 w-full min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-blue-500 [color-scheme:dark]"/>
                </label>
            </div>
            {showInterestDecision && <ReceiptRemainderDecision
                remainingInterest={missingInterest} value={businessAction}
                onChange={setBusinessAction}
                isOnline={typeof navigator === 'undefined' || navigator.onLine}/>}
            {previewBox}
            <details className="rounded-xl border border-slate-800 bg-slate-900/50 px-3 py-2">
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-slate-200">
                    <span>Detalhamento</span><span className="text-emerald-300">{formatMoney(payableTotal)}</span>
                </summary>
                <div className="pb-2">{breakdownRows}</div>
            </details>
            {forgivenessTools && <details className="rounded-xl border border-slate-800 bg-slate-900/50 px-3 py-2"
                open={forgivenessMode !== 'NONE' || lateFeeForgiven > 0}>
                <summary className="flex min-h-11 cursor-pointer items-center text-xs font-semibold text-slate-200">
                    Encargos e perdão
                </summary>
                <div className="pb-2">{forgivenessTools}</div>
            </details>}
            <details className="rounded-xl border border-slate-800 bg-slate-900/50 px-3 py-2">
                <summary className="flex min-h-11 cursor-pointer items-center text-xs font-semibold text-slate-200">
                    Mais opções
                </summary>
                <div className="space-y-4 pb-2">
                    <ReceiptSourceDestinationList
                        label="Fonte de destino (opcional)" value={receiptDestinationSourceId}
                        onChange={setReceiptDestinationSourceId} sources={destinationSources}
                        contractSourceId={loan.sourceId} disabled={isProcessing}/>
                    <label className="block text-xs font-semibold text-slate-300">Próximo vencimento
                        <input type="date" aria-label="Próximo vencimento" value={manualDateStr || ''}
                            disabled={isProcessing} onChange={e => setManualDateStr(e.target.value)}
                            className="mt-1 w-full min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-blue-500 [color-scheme:dark]"/>
                    </label>
                    <InstallmentPixCopyBox loan={loan} installment={data.inst}
                        amount={amountEntering > 0 ? amountEntering : payableTotal}
                        activeUser={modalActiveUser} source={currentSource}
                        isPaymentMethodPix={paymentMethod === 'PIX'}
                        onSelectPixMethod={() => setPaymentMethod('PIX')}/>
                </div>
            </details>
        </div>;
    }

    return (
        <Modal onClose={onClose} title="Recebimento" subtitle={loan.debtorName} icon={<AppIcon name="receive" size={22} />} size="xl" busy={isProcessing} animateClose guardUnsavedChanges
          footer={<div className="min-w-0">
            <FormErrorSummary message={previewError}/>
            <div className="flex gap-2">
            <button type="button" aria-label="Abrir mensagem" onClick={() => onOpenMessage(loan)} disabled={isProcessing} className="min-h-11 shrink-0 rounded-lg border border-slate-700 px-3 text-slate-400"><MessageSquare size={18} /></button>
            <button type="button" onClick={handleConfirmWrapper} disabled={isProcessing || isPreviewing} className={modalPrimaryActionClass}>
              {isProcessing || isPreviewing ? <Loader2 className="animate-spin" size={18} /> : <><CheckCircle2 size={18} /> {backendPreview ? 'Registrar recebimento' : 'Revisar recebimento'}</>}
            </button>
            </div>
          </div>}>
                    <div className="flex flex-col md:flex-row min-h-full">
                        <div className="w-full md:w-[40%] bg-slate-900/50 border-b md:border-b-0 md:border-r border-slate-800 p-4 sm:p-6 shrink-0">
                            <div className="bg-slate-950 p-6 rounded-lg border border-slate-800 text-center relative overflow-hidden shadow-2xl mb-6">
                                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 via-purple-500 to-emerald-500"></div>
                                <p className="text-xs font-black uppercase text-slate-500 mb-2 tracking-widest">Total a Receber</p>
                                <p className="text-2xl sm:text-4xl break-words font-black text-white mb-2 tracking-tight">{formatMoney(payableTotal)}</p>
                                {forgivenessMode !== 'NONE' && <div className="inline-flex items-center gap-2 bg-rose-500/10 px-3 py-1 rounded-full border border-rose-500/20"><span className="text-[10px] text-rose-400 font-bold line-through decoration-rose-500/50">Original: R$ {calculations.total.toFixed(2)}</span></div>}
                            </div>

                            <div className="space-y-4">
                                <h3 className="text-[10px] font-black uppercase text-slate-500 tracking-widest flex items-center gap-2"><Receipt size={14}/> Detalhamento Contábil</h3>
                                <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-3">
                                    <div className="flex justify-between items-center text-xs border-b border-slate-800/50 pb-2"><span className="text-slate-400 font-bold uppercase">Capital Principal</span><span className="text-white font-bold">{formatMoney(debtBreakdown.principal)}</span></div>
                                    <div className={`flex justify-between items-center text-xs border-b border-slate-800/50 pb-2 ${forgivesInterest ? 'line-through opacity-50' : ''}`}><span className="text-blue-400 font-bold uppercase flex items-center gap-1"><TrendingUp size={12}/> Lucro (Juros)</span><span className="text-blue-400 font-bold">{formatMoney(debtBreakdown.interest)}</span></div>
                                    {(calculations.lateFee > 0) && <><div className={`flex justify-between items-center text-xs ${forgivesFine ? 'line-through opacity-50' : ''}`}><span className="text-rose-400 font-bold uppercase flex items-center gap-1"><AlertTriangle size={12}/> Multa Fixa</span><span className="text-rose-400 font-bold">{formatMoney(debtBreakdown.fine)}</span></div><div className={`flex justify-between items-center text-xs ${forgivesMora ? 'line-through opacity-50' : ''}`}><span className="text-orange-400 font-bold uppercase flex items-center gap-1"><Clock size={12}/> Juros Mora</span><span className="text-orange-400 font-bold">{formatMoney(debtBreakdown.dailyMora)}</span></div></>}
                                    <div className="flex justify-between items-center text-sm pt-1"><span className="text-slate-200 font-black uppercase">Total após ajustes</span><span className="text-emerald-400 font-black">{formatMoney(payableTotal)}</span></div>
                                </div>
                            </div>

                            <LateFeeWaiverOptions loan={loan} installment={data.inst} lateFee={debtBreakdown.fine + debtBreakdown.dailyMora} referenceDate={realPaymentDateStr} value={lateFeeForgiven} onChange={(amount) => { setForgivenessMode('NONE'); setLateFeeForgiven(amount); }} />

                            {hasChargesToForgive && paymentType !== 'FULL' && <div className="mt-6 space-y-3"><h3 className="text-[10px] font-black uppercase text-slate-500 tracking-widest flex items-center gap-2"><ShieldCheck size={14}/> Gestão de Perdão</h3><div className="grid grid-cols-2 gap-2"><button onClick={toggleFineForgiveness} className={`px-3 py-2 rounded-full text-[9px] font-bold uppercase border transition-all ${forgivesFine && forgivenessMode !== 'TOTAL_CHARGES' ? 'bg-rose-500 text-white border-rose-600' : 'bg-slate-900 text-slate-400 border-slate-800'}`}>Perdoar Multa</button><button onClick={toggleMoraForgiveness} className={`px-3 py-2 rounded-full text-[9px] font-bold uppercase border transition-all ${forgivesMora && forgivenessMode !== 'TOTAL_CHARGES' ? 'bg-orange-500 text-white border-orange-600' : 'bg-slate-900 text-slate-400 border-slate-800'}`}>Perdoar Mora</button><button onClick={() => { setLateFeeForgiven(0); setForgivenessMode(forgivenessMode === 'TOTAL_CHARGES' ? 'NONE' : 'TOTAL_CHARGES'); }} className={`col-span-2 px-3 py-2 rounded-full text-[9px] font-bold uppercase border transition-all ${forgivenessMode === 'TOTAL_CHARGES' ? 'bg-emerald-500 text-white border-emerald-600' : 'bg-slate-900 text-slate-400 border-slate-800'}`}>Perdoar 100% dos Encargos</button></div></div>}
                        </div>

                        <div className="flex-1 bg-slate-950 min-w-0">
                            <div className="p-4 sm:p-6 max-w-2xl mx-auto space-y-8 w-full pb-8">
                                <div className="bg-slate-900/50 p-4 rounded-lg border border-slate-800 flex items-center justify-between group focus-within:border-blue-500 transition-colors"><div><label className="text-[10px] font-black uppercase text-slate-500 block mb-1">Data do Recebimento (Auditoria)</label><input type="date" value={realPaymentDateStr} onChange={e => setRealPaymentDateStr(e.target.value)} onClick={(e) => { try { (e.target as any).showPicker(); } catch(e){} }} className="bg-transparent text-white font-bold text-sm outline-none w-full cursor-pointer [color-scheme:dark]"/></div><Calendar size={20} className="text-slate-500 group-focus-within:text-blue-500 transition-colors"/></div>

                                <div className="bg-slate-900/50 p-4 rounded-lg border border-slate-800">
                                    <span className="text-[10px] font-black uppercase text-slate-500 block mb-2">Meio de pagamento</span>
                                    <SelectOptionList ariaLabel="Meio de pagamento" value={paymentMethod} disabled={isProcessing}
                                        onChange={(value) => setPaymentMethod(value as FinancialPaymentMethod)}
                                        options={[
                                            { value: 'PIX', label: 'PIX', icon: <WalletOptionGlyph name="pix" /> },
                                            { value: 'CASH', label: 'Dinheiro', icon: <WalletOptionGlyph name="banknote" /> },
                                            { value: 'BANK_TRANSFER', label: 'Transferência', icon: <WalletOptionGlyph name="transfer" /> },
                                            { value: 'CREDIT_CARD', label: 'Cartão', icon: <WalletOptionGlyph name="wallet" /> },
                                            { value: 'BOLETO', label: 'Boleto', icon: <WalletOptionGlyph name="scroll" /> },
                                            { value: 'OTHER', label: 'Outro', icon: <WalletOptionGlyph name="details" /> },
                                        ]} />
                                </div>

                                <ReceiptSourceDestinationList
                                    label="Fonte de destino para recebimento (opcional)"
                                    value={receiptDestinationSourceId}
                                    onChange={setReceiptDestinationSourceId}
                                    sources={destinationSources}
                                    contractSourceId={loan.sourceId}
                                    disabled={isProcessing}
                                />

                                {isWalletReceiptAdmin && (
                                    <ReceiptAccountDestinationList
                                        label="Conta que recebeu o pagamento (opcional)"
                                        value={receiptDestinationAccountId}
                                        onChange={setReceiptDestinationAccountId}
                                        accounts={walletAccounts}
                                        disabled={!walletAccountsLoaded || isProcessing}
                                        errorMessage={walletAccountLoadError}
                                    />
                                )}

                                <InstallmentPixCopyBox
                                    loan={loan}
                                    installment={data.inst}
                                    amount={amountEntering > 0 ? amountEntering : payableTotal}
                                    activeUser={modalActiveUser}
                                    source={currentSource}
                                    isPaymentMethodPix={paymentMethod === 'PIX'}
                                    onSelectPixMethod={() => setPaymentMethod('PIX')}
                                />

                                {previewError && <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-bold text-rose-300">{previewError}</p>}
                                {backendPreview && <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-slate-200"><p className="font-black uppercase text-emerald-300">Confira o resultado</p><p className="mt-2">Valor recebido: {formatMoney(backendPreview.amount_received)} · Capital abatido: {formatMoney(backendPreview.principal_paid)} · Encargos recebidos: {formatMoney(backendPreview.interest_paid + backendPreview.late_fee_paid)}</p>{(backendPreview.principal_forgiven + backendPreview.interest_forgiven + backendPreview.late_fee_forgiven) > 0.05 && <p className="mt-1 font-bold text-rose-200">Desconto aplicado: {formatMoney(backendPreview.principal_forgiven + backendPreview.interest_forgiven + backendPreview.late_fee_forgiven)}</p>}<p className="mt-1">Saldo restante: {formatMoney(Number(backendPreview.after?.total || 0))}</p>{backendPreview.after?.automatic_cycle_renewal === true && <p className="mt-2 font-bold text-emerald-300">Novo vencimento: {String(backendPreview.after.due_date).split('-').reverse().join('/')} · Encargos pendentes: {formatMoney(Number(backendPreview.after.late_fee || 0))}</p>}</div>}

                                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
                                    {(resolvedBillingCycle === 'DAILY_FREE' || resolvedBillingCycle === 'DAILY_FIXED_TERM') ? (
                                        <FlexibleDailyScreen amount={avAmount} setAmount={setAvAmount} manualDateStr={manualDateStr} setManualDateStr={setManualDateStr} debt={debtBreakdown} loan={loan} subMode={subMode} setSetSubMode={setSubMode} paymentType={paymentType} setPaymentType={setPaymentType} onConfirmFull={() => setAvAmount(payableTotal.toFixed(2))}/>
                                    ) : (
                                        <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 sm:p-8 shadow-2xl relative overflow-hidden group focus-within:border-blue-500 transition-all">
                                            <div className="relative z-10">
                                                <div className="flex items-center justify-between mb-6"><h2 className="text-xs font-black uppercase tracking-[0.2em] text-slate-500 flex items-center gap-2"><Banknote size={16} className="text-blue-500"/> Registrar Recebimento</h2><span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Detecção Automática</span></div>
                                                <div className="flex items-baseline gap-3 mb-6"><span className="text-3xl sm:text-4xl font-black text-blue-500">R$</span><input type="text" inputMode="decimal" value={avAmount || ''} onChange={e => {
                                                    const next=resolveLiveBrazilianCentsChange(e.currentTarget.value,avAmount,(e.nativeEvent as InputEvent).inputType);
                                                    if(next){
                                                      const input=e.currentTarget;input.setCustomValidity('');
                                                      setAvAmount(next.value);setAutoFillMode('NONE');previousAutoFillRef.current=null;
                                                      requestAnimationFrame(()=>{if(document.activeElement===input)input.setSelectionRange(next.caret,next.caret);});
                                                    }
                                                }}
                                                onPaste={e=>{
                                                    e.preventDefault();
                                                    try {
                                                      const formatted=formatPastedBrazilianMoney(e.clipboardData.getData('text'));
                                                      const input=e.currentTarget;input.setCustomValidity('');
                                                      setAvAmount(formatted);setAutoFillMode('NONE');previousAutoFillRef.current=null;
                                                      requestAnimationFrame(()=>{if(document.activeElement===input)input.setSelectionRange(formatted.length,formatted.length);});
                                                    }
                                                    catch {e.currentTarget.setCustomValidity('Valor colado inválido.');}
                                                }} className="w-full bg-transparent text-5xl sm:text-6xl font-black text-white outline-none placeholder:text-slate-800 tracking-tighter min-w-0" placeholder="0,00" autoFocus/></div>
                                                 <button onClick={toggleInterestAutoFill} className={`w-full px-3 py-2 rounded-lg text-[10px] font-black uppercase border transition-all ${autoFillMode === 'INTEREST' ? 'bg-orange-600 border-orange-500 text-white' : 'border-orange-900/50 bg-orange-900/20 text-orange-400'}`}>
                                                    {effectiveLateFeeDue > 0.05 ? 'Juros + atraso' : 'Somente juros'}
                                                </button>
                                                {safeParse(avAmount) > 0 && <div className="mt-6 bg-slate-950/50 border border-slate-800/50 p-5 rounded-lg space-y-4"><p className="text-[10px] font-black text-blue-400 uppercase tracking-widest">Impacto do Recebimento</p><p className="text-sm text-slate-200 font-bold leading-relaxed">{(() => { const val = safeParse(avAmount); const totalDue = payableTotal; const interestDue = payableInterestDue; if (isCapitalOnlyRecovery) return val >= debtBreakdown.principal - 0.05 ? 'Quitação sem juros.' : `Abate ${formatMoney(val)} diretamente do capital.`; if (val >= totalDue - 0.05) return 'Quitação total: o contrato será encerrado.'; if (['MONTHLY', 'GIRO', 'REVOLVING'].includes(String(resolvedBillingCycle)) && debtBreakdown.interest > 0 && val >= debtBreakdown.interest - 0.005 && val < interestDue - 0.005) return `Juros do ciclo quitados: renovação automática. Encargos restantes: ${formatMoney(Math.max(0, interestDue - val))}.`; if (val >= interestDue - 0.05) { const amort = val - interestDue; return amort > 0.05 ? `Quita os encargos e abate ${formatMoney(amort)} do capital.` : 'Quita os encargos do período.'; } return `Pagamento parcial: ainda restam ${formatMoney(Math.max(0, interestDue - val))} em juros/encargos.`; })()}</p></div>}
                                            </div>
                                        </div>
                                    )}

                                    <div className="grid grid-cols-1 gap-4">
                                        <div className="bg-slate-900/50 p-5 rounded-lg border border-slate-800 space-y-3"><label className="text-[10px] font-black uppercase text-slate-500 block tracking-widest flex items-center gap-2"><CalendarClock size={14} className="text-blue-500"/> Próximo Vencimento</label><input type="date" className="bg-slate-950 border border-slate-800 rounded-full p-3 text-white font-bold text-sm outline-none w-full focus:border-blue-500 transition-all cursor-pointer [color-scheme:dark]" value={manualDateStr || ''} onChange={e => setManualDateStr(e.target.value)} onClick={(e) => { try { (e.target as any).showPicker(); } catch(e){} }}/></div>

                                        {showInterestDecision && (
                                            <ReceiptRemainderDecision
                                                remainingInterest={missingInterest}
                                                value={businessAction}
                                                onChange={setBusinessAction}
                                                isOnline={typeof navigator === 'undefined' || navigator.onLine}
                                            />
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
        </Modal>
    );
};
