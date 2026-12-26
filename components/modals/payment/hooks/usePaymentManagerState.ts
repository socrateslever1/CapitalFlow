import { useState, useMemo, useEffect } from 'react';
import { Loan, Installment } from '../../../../types';
import { parseDateOnlyUTC, addDaysUTC, addMonthsUTC, todayDateOnlyUTC, toISODateOnlyUTC, getDaysDiff } from '../../../../utils/dateHelpers';
import { suggestRenewalDueDate } from '../../../../services/payments/paymentRenewalPlan';
import { paymentModalityDispatcher } from '../../../../features/payments/modality/index';
import { modalityRegistry } from '../../../../domain/finance/modalities/registry';
import { formatMoney } from '../../../../utils/formatters';
import { calculateTotalDue } from '../../../../domain/finance/calculations';
import { businessDateInManaus } from '../../../../utils/businessDate';

interface UsePaymentManagerProps {
    data: {loan: Loan, inst: Installment, calculations: any, paymentDate?: string,
        /** Valor que já entrou (notificação): abre nele, não no total. */
        initialAmount?: number | null} | null;
    paymentType: string;
    setPaymentType: (t: any) => void;
    avAmount: string;
    setAvAmount: (v: string) => void;
    lateFeeForgiven?: number;
}

export type ForgivenessMode =
    | 'NONE'
    | 'FINE_ONLY'
    | 'MORA_ONLY'
    | 'FINE_AND_MORA'
    | 'TOTAL_CHARGES'
    | 'CAPITAL_ONLY'
    | 'INTEREST_ONLY'
    | 'BOTH';

export type InterestHandling = 'CAPITALIZE' | 'KEEP_PENDING' | 'RENEW_KEEP_PENDING';

export const usePaymentManagerState = ({ data, paymentType, setPaymentType, avAmount, setAvAmount, lateFeeForgiven = 0 }: UsePaymentManagerProps) => {
    const [customAmount, setCustomAmount] = useState('');
    const [manualDateStr, setSuggestedManualDateStr] = useState('');
    const [manualDateEdited, setManualDateEdited] = useState(false);
    const setManualDateStr = (value: string) => { setManualDateEdited(Boolean(value)); setSuggestedManualDateStr(value); };
    // Hoje é o dia civil de Manaus (não UTC); data vinda da conferência
    // (notificação) pré-preenche e continua editável na folha.
    const [realPaymentDateStr, setRealPaymentDateStr] = useState(data?.paymentDate || businessDateInManaus());
    useEffect(() => {
        setRealPaymentDateStr(data?.paymentDate || businessDateInManaus());
    }, [data?.loan?.id, data?.inst?.id, data?.paymentDate]);
    const [subMode, setSubMode] = useState<'DAYS' | 'AMORTIZE'>('DAYS');
    const [forgivenessMode, setForgivenessMode] = useState<ForgivenessMode>('NONE');
    const [interestHandling, setInterestHandling] = useState<InterestHandling>('KEEP_PENDING');

    const resolvedBillingCycle = useMemo(() => {
        if (!data?.loan) return null;
        return modalityRegistry.get(data.loan.billingCycle).key;
    }, [data?.loan?.billingCycle]);

    const debtBreakdown = useMemo(() => {
        if (!data) return { principal: 0, interest: 0, fine: 0, dailyMora: 0, total: 0 };
        const freshCalc = calculateTotalDue(data.loan, data.inst, realPaymentDateStr);
        let finalFine = freshCalc.finePart || 0;
        let finalMora = freshCalc.moraPart || 0;
        if (finalFine === 0 && finalMora === 0 && freshCalc.lateFee > 0) finalFine = freshCalc.lateFee;
        if (forgivenessMode === 'CAPITAL_ONLY' || forgivenessMode === 'TOTAL_CHARGES') {
            freshCalc.interest = 0; finalFine = 0; finalMora = 0;
        } else if (forgivenessMode === 'FINE_ONLY') finalFine = 0;
        else if (forgivenessMode === 'MORA_ONLY' || forgivenessMode === 'INTEREST_ONLY') finalMora = 0;
        else if (forgivenessMode === 'FINE_AND_MORA' || forgivenessMode === 'BOTH') { finalFine = 0; finalMora = 0; }
        return {
            principal: freshCalc.principal,
            interest: freshCalc.interest,
            fine: finalFine,
            dailyMora: finalMora,
            total: (freshCalc.principal || 0) + (freshCalc.interest || 0) + finalFine + finalMora
        };
    }, [data, forgivenessMode, realPaymentDateStr]);

    const virtualSchedule = useMemo(() => {
        if (!data) return [];
        const { inst, loan } = data;
        const dueDate = parseDateOnlyUTC(inst.dueDate);
        const currentInterestDebt = Number(inst.interestRemaining);
        const fullMonthlyInterest = (Number(inst.scheduledPrincipal) * Number(loan.interestRate)) / 100;
        const realDaysLate = Math.max(0, getDaysDiff(inst.dueDate));
        const schedule = [];
        for (let i = 0; i < 3; i++) {
            const date = addMonthsUTC(dueDate, i);
            let label = '';
            let status = 'OPEN';
            const monthName = date.toLocaleDateString('pt-BR', { month: 'long' });
            const year = date.getFullYear();
            const dateStr = `${monthName}/${year}`;
            const fullDate = date.toLocaleDateString('pt-BR');
            if (i === 0) {
                label = `[30 Dias Contrato]`;
                status = realDaysLate > 0 ? 'LATE' : 'OPEN';
                const isPartial = currentInterestDebt < (fullMonthlyInterest - 1) && currentInterestDebt > 0.1;
                if (isPartial) { label += ` • Restam ${formatMoney(currentInterestDebt)}`; status = 'PARTIAL'; }
            } else if (i === 1) {
                if (realDaysLate > 0) { label = `[${realDaysLate} Dias Atraso]`; status = 'LATE'; }
                else { label = `[em aberto]`; status = 'FUTURE'; }
            } else { label = `[em aberto]`; status = 'FUTURE'; }
            schedule.push({ dateStr, label, fullDate, status, originalDate: date });
        }
        return schedule;
    }, [data?.inst?.dueDate, data?.inst?.interestRemaining, data?.inst?.principalRemaining, data?.inst?.paidLateFee]);

    const fixedTermData = useMemo(() => {
        if (data?.loan?.billingCycle === 'DAILY_FIXED_TERM' && data.inst) {
            try {
                const start = parseDateOnlyUTC(data.loan.startDate);
                const due = parseDateOnlyUTC(data.inst.dueDate);
                const days = Math.round((due.getTime() - start.getTime()) / 86400000);
                const safeDays = days > 0 ? days : 1;
                const dailyVal = (data.loan.totalToReceive || 0) / safeDays;
                const currentDebt = (Number(data.inst.principalRemaining) || 0) + (Number(data.inst.interestRemaining) || 0);
                const amountPaid = Math.max(0, (data.loan.totalToReceive || 0) - currentDebt);
                const paidDays = dailyVal > 0 ? Math.floor((amountPaid + 0.1) / dailyVal) : 0;
                const paidUntil = addDaysUTC(start, paidDays);
                return { dailyVal, paidUntil, totalDays: safeDays, paidDays, currentDebt };
            } catch (e) { console.error(e); }
        }
        return { dailyVal: 0, paidUntil: todayDateOnlyUTC(), totalDays: 0, paidDays: 0, currentDebt: 0 };
    }, [data?.loan?.id, data?.inst?.id]);

    useEffect(() => {
        if (!data) return;
        setForgivenessMode('NONE');
        setInterestHandling('KEEP_PENDING');
        setManualDateEdited(false);
        // Data da notificação/conferência vence "hoje" (item 39).
        setRealPaymentDateStr(data.paymentDate || businessDateInManaus());
        if (resolvedBillingCycle === 'DAILY_FREE') {
            setPaymentType('CUSTOM'); setSubMode('DAYS');
        } else if (resolvedBillingCycle === 'DAILY_FIXED_TERM') {
            setPaymentType('RENEW_AV');
            const start = parseDateOnlyUTC(data.loan.startDate);
            const due = parseDateOnlyUTC(data.inst.dueDate);
            const days = Math.max(1, Math.round((due.getTime() - start.getTime()) / 86400000));
            const dailyVal = (data.loan.totalToReceive || 0) / days;
            if (dailyVal > 0) setAvAmount(dailyVal.toFixed(2));
        } else setPaymentType(paymentModalityDispatcher.getConfig(data.loan).defaultAction);
        setCustomAmount('');
    }, [data?.loan?.id, data?.inst?.id, resolvedBillingCycle]);

    useEffect(() => {
        if (!data) return;
        if (resolvedBillingCycle === 'DAILY_FREE' || resolvedBillingCycle === 'DAILY_FIXED_TERM') return;
        // Valor da notificação (ex.: só os juros) abre como veio; sem
        // ele, o total da parcela. Nunca sobrescrever em silêncio.
        const initial = Number(data.initialAmount || 0);
        const nextAmount = initial > 0 ? initial : Number(debtBreakdown.total || 0);
        setAvAmount(nextAmount > 0 ? nextAmount.toFixed(2) : '');
    }, [data?.loan?.id, data?.inst?.id, data?.initialAmount, resolvedBillingCycle]);

    useEffect(() => {
        if (data && data.inst?.dueDate && realPaymentDateStr) {
            const paymentDate = parseDateOnlyUTC(realPaymentDateStr);
            const dueDate = parseDateOnlyUTC(data.inst.dueDate);
            const overdue = paymentDate > dueDate;
            const preservesOriginalCycle = !['MONTHLY', 'GIRO', 'REVOLVING'].includes(String(resolvedBillingCycle)) && overdue && (forgivenessMode !== 'NONE' || lateFeeForgiven > 0.05);
            const nextDate = suggestRenewalDueDate({
                loan: data.loan,
                inst: data.inst,
                paymentDate,
                preserveOriginalCycle: preservesOriginalCycle,
            });
            if (!manualDateEdited && nextDate) setSuggestedManualDateStr(toISODateOnlyUTC(nextDate));
        }
    }, [data?.loan?.id, data?.inst?.id, data?.inst?.dueDate, resolvedBillingCycle, realPaymentDateStr, forgivenessMode, lateFeeForgiven, manualDateEdited]);

    return {
        customAmount, setCustomAmount,
        manualDateStr, setManualDateStr, manualDateEdited,
        realPaymentDateStr, setRealPaymentDateStr,
        subMode, setSubMode,
        fixedTermData,
        forgivenessMode, setForgivenessMode,
        interestHandling, setInterestHandling,
        debtBreakdown,
        virtualSchedule,
        resolvedBillingCycle
    };
};
