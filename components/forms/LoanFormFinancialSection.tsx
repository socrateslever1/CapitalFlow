import { addCollectionDaysUTC, addDaysUTC, adjustToCollectionDayUTC, normalizeCollectionDaysMode, parseDateOnlyUTC, toISODateOnlyUTC } from '../../utils/dateHelpers';
import React, { useEffect, useMemo, useState } from 'react';
import { Wallet, CalendarX, Clock, CreditCard, Landmark, CalendarDays, ChevronDown, Plus, Trash2 } from 'lucide-react';
import { SelectOptionList } from '../ui/SelectOptionList';
import { BankLogo } from '../wallet/BankLogo';
import { CapitalSource, LoanBillingModality } from '../../types';
import { formatMoney, cleanNumberStr } from '../../utils/formatters';
import { LoanTotalPreview } from './LoanFormFinancialSection.preview';
import { LoanFundingCostFields } from './LoanFundingCostFields';
import { FinancialCalculatorInput } from './FinancialCalculatorInput';
import { CapitalAdvanceOriginFields } from './CapitalAdvanceOriginFields';
import type { CapitalAdvanceDraft } from '../../domain/finance/capitalAdvanceOrigins';
import { supabase } from '../../lib/supabase';
import { personalWalletService } from '../../services/personalWallet.service';
import { buildSourceReferenceDisplay } from '../../domain/sources/sourceReferenceDisplay';
import type { WalletReference } from '../../domain/sources/sourceWalletReference';
import { deriveFundingValues, FundingCalculationMode } from '../../domain/finance/installmentFunding';
import { usesSingleCardSource } from '../../features/loans/domain/cardFundingSource';

const MULTI_SOURCE_CREATION_ENABLED = false;

const parseFundingInput = (value: unknown) => parseFloat(String(value || '').replace(',', '.')) || 0;
const formatMoneyInput = (value: number) => value.toFixed(2);
const formatRateInput = (value: number) => value.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');

const getFundingSourceValue = (data: any, mode: FundingCalculationMode) => {
  if (mode === 'RATE') return String(data.fundingMonthlyRate || '');
  if (mode === 'INSTALLMENT') return String(data.fundingInstallmentValue || '');
  return String(data.fundingTotalPayable || '');
};

const synchronizeFundingValues = (
  current: any,
  mode: FundingCalculationMode,
  sourceValue: string,
  changes: Record<string, unknown> = {}
) => {
  const sourceField = mode === 'RATE'
    ? 'fundingMonthlyRate'
    : mode === 'INSTALLMENT'
      ? 'fundingInstallmentValue'
      : 'fundingTotalPayable';
  const next = { ...current, ...changes, fundingCalculationMode: mode, [sourceField]: sourceValue };
  if (sourceValue === '') return next;

  const values = deriveFundingValues(
    parseFundingInput(next.principal),
    parseFundingInput(next.fundingInstallmentsCount),
    mode,
    parseFundingInput(sourceValue)
  );

  return {
    ...next,
    fundingTotalPayable: mode === 'TOTAL' ? sourceValue : formatMoneyInput(values.total),
    fundingInstallmentValue: mode === 'INSTALLMENT' ? sourceValue : formatMoneyInput(values.installment),
    fundingMonthlyRate: mode === 'RATE' ? sourceValue : formatRateInput(values.monthlyRate),
  };
};

interface LoanFormFinancialSectionProps {
  sources: CapitalSource[];
  formData: any;
  setFormData: any;
  isDailyModality: boolean;
  fixedDuration: string;
  setFixedDuration: (v: string) => void;
  manualFirstDueDate: string;
  setManualFirstDueDate: (v: string) => void;
  isEditing?: boolean;
  /** Só na edição: origem e custo do aporte quando o capital aumenta. */
  capitalAdvance?: {
    profileId: string;
    currentPrincipal: number;
    loanSourceId?: string;
    fundingPaymentMethod?: string;
    draft: CapitalAdvanceDraft;
    onDraft: (next: CapitalAdvanceDraft) => void;
  };
}

export const LoanFormFinancialSection: React.FC<LoanFormFinancialSectionProps> = ({
  sources, formData, setFormData, isDailyModality, fixedDuration, setFixedDuration, manualFirstDueDate, setManualFirstDueDate, isEditing, capitalAdvance
}) => {
  const [editingCustomerInstallment, setEditingCustomerInstallment] = useState(false);
  const [customerInstallmentDraft, setCustomerInstallmentDraft] = useState('');
  // Crédito do cartão é informativo: nunca sobrescrever fontes.balance nem inferir disponibilidade.
  const [cardCreditBySource, setCardCreditBySource] = useState<Record<string, { amount: number | null; cardCount: number; linkCount: number }>>({});
  const [cardCreditStatus, setCardCreditStatus] = useState<'loading' | 'ready' | 'restricted' | 'error'>('loading');
  const [linkedCardIdentityBySource, setLinkedCardIdentityBySource] = useState<Record<string, { institution: string; nickname: string }>>({});
  const cardSourceIds = sources.filter(source => source.type === 'CARD' || source.type === 'MISTO').map(source => source.id);
  const cardSourceIdsKey = [...cardSourceIds].sort().join(',');

  useEffect(() => {
    let active = true;
    const ids = cardSourceIdsKey ? cardSourceIdsKey.split(',') : [];
    if (!ids.length) {
      setCardCreditBySource({});
      setLinkedCardIdentityBySource({});
      setCardCreditStatus('ready');
      return;
    }
    const refreshCredit = async () => {
      setCardCreditStatus('loading');
      try {
        const permission = await supabase.rpc('can_manage_capital_source_wallet_origins');
        if (permission.error) throw permission.error;
        if (permission.data !== true) {
          if (active) { setCardCreditBySource({}); setCardCreditStatus('restricted'); }
          return;
        }
        const [wallet, result] = await Promise.all([
          personalWalletService.loadOverview(),
          supabase.from('capital_source_wallet_references')
            .select('source_id,target_kind,target_id,allocated_amount').in('source_id', ids),
        ]);
        if (result.error) throw result.error;
        if (!active) return;
        const links = (result.data || []) as WalletReference[];
        const positions: Record<string, { amount: number | null; cardCount: number; linkCount: number }> = {};
        const identities: Record<string, { institution: string; nickname: string }> = {};
        for (const id of ids) {
          const sourceLinks = links.filter(link => link.source_id === id);
          if (sourceLinks.length === 1 && sourceLinks[0].target_kind === 'CARD') {
            const linkedCard = wallet.cards.find(card => card.id === sourceLinks[0].target_id);
            if (linkedCard) {
              identities[id] = {
                institution: linkedCard.institution_key || linkedCard.issuer || linkedCard.nickname,
                nickname: linkedCard.nickname,
              };
            }
          }
          const display = buildSourceReferenceDisplay(
            links.filter(link => link.source_id === id), wallet.accounts, wallet.cards,
          );
          const cardEntries = display?.entries.filter(entry => entry.kind === 'CARD') || [];
          if (!display) continue;
          const allAvailable = cardEntries.every(entry => entry.available !== null);
          positions[id] = {
            cardCount: cardEntries.length,
            linkCount: display.entries.length,
            amount: display.entries.length === 1 && cardEntries.length === 1 && allAvailable
              ? Math.round(cardEntries.reduce((total, entry) => total + (entry.available ?? 0), 0) * 100) / 100
              : null,
          };
        }
        setCardCreditBySource(positions);
        setLinkedCardIdentityBySource(identities);
        setCardCreditStatus('ready');
      } catch {
        if (active) { setCardCreditBySource({}); setLinkedCardIdentityBySource({}); setCardCreditStatus('error'); }
      }
    };
    void refreshCredit();
    window.addEventListener('capitalflow:wallet-updated', refreshCredit);
    window.addEventListener('capitalflow:source-origins-updated', refreshCredit);
    return () => {
      active = false;
      window.removeEventListener('capitalflow:wallet-updated', refreshCredit);
      window.removeEventListener('capitalflow:source-origins-updated', refreshCredit);
    };
  }, [cardSourceIdsKey]);

  const inputClass = "block w-full min-w-0 h-14 bg-slate-950/50 border border-slate-800/80 rounded-lg px-4 sm:px-5 text-white text-sm leading-none outline-none focus:border-blue-500/50 focus:ring-4 focus:ring-blue-500/10 transition-all";
  const strongInputClass = `${inputClass} font-bold`;
  const dateInputClass = `${inputClass} px-4 font-black text-base tabular-nums [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:opacity-70 [&::-webkit-calendar-picker-indicator]:ml-auto [&::-webkit-calendar-picker-indicator]:cursor-pointer`;

  const selectedSource = sources.find(s => s.id === formData.sourceId);
  const isCardSource = selectedSource?.type === 'CARD' || selectedSource?.type === 'MISTO';
  const selectedCardCredit = selectedSource ? cardCreditBySource[selectedSource.id] : undefined;
  const isInstallmentFixed = formData.billingCycle === 'INSTALLMENT_FIXED';
  const fundingPaymentMethod = formData.fundingPaymentMethod || 'CREDIT_CARD';
  const chargesLinkedCard = usesSingleCardSource(selectedSource?.type, fundingPaymentMethod, formData.fundingAllocations?.length || 0);
  const interestFreeInstallment = isInstallmentFixed && formData.interestFreeInstallment === true;
  const supportsCollectionDays = isDailyModality || formData.billingCycle === 'WEEKLY';
  const collectionDaysMode = normalizeCollectionDaysMode(formData.collectionDaysMode, !!formData.skipWeekends);
  const periodicRateLabel = formData.billingCycle === 'WEEKLY'
    ? 'Juros (%) semanal'
    : formData.billingCycle === 'BIWEEKLY'
      ? 'Juros (%) quinzenal'
      : formData.billingCycle === 'MONTHLY'
        ? 'Juros (%) mensal'
        : 'Taxa (%) mensal';
  const selectBillingCycle = (billingCycle: LoanBillingModality) => {
    const intervalDays = billingCycle === 'WEEKLY' ? 7 : billingCycle === 'BIWEEKLY' ? 15 : 30;
    setFormData({
      ...formData,
      billingCycle,
      ...(billingCycle === 'INSTALLMENT_FIXED' ? {
        fundingInstallmentsCount: formData.fundingInstallmentsCount || '1',
        customerMarginPercent: formData.customerMarginPercent || '30',
        interestFreeInstallment: formData.billingCycle === 'INSTALLMENT_FIXED' ? formData.interestFreeInstallment === true : false,
      } : {
        interestFreeInstallment: false,
      }),
    });
    if (formData.startDate) {
      if (billingCycle === 'DAILY_FREE') {
        setManualFirstDueDate(toISODateOnlyUTC(addCollectionDaysUTC(formData.startDate, 1, collectionDaysMode)));
      } else if (['MONTHLY', 'BIWEEKLY', 'WEEKLY'].includes(billingCycle)) {
        const rawDue = addDaysUTC(formData.startDate, intervalDays);
        const suggestedDue = billingCycle === 'WEEKLY'
          ? adjustToCollectionDayUTC(rawDue, collectionDaysMode)
          : rawDue;
        setManualFirstDueDate(toISODateOnlyUTC(suggestedDue));
      }
    }
  };
  const fundingAllocations = Array.isArray(formData.fundingAllocations) && formData.fundingAllocations.length > 0
    ? formData.fundingAllocations
    : [{ sourceId: formData.sourceId || sources[0]?.id || '', amount: '' }];
  const principalValue = parseFloat(String(formData.principal || '').replace(',', '.')) || 0;
  const distributedTotal = fundingAllocations.length === 1
    ? principalValue
    : fundingAllocations.reduce((sum: number, allocation: any) => sum + (parseFloat(String(allocation.amount || '').replace(',', '.')) || 0), 0);
  const hasMultipleSources = fundingAllocations.length > 1;


  const fixedInstallmentDisplay = useMemo(() => {
    const principal = parseFloat(formData.principal) || 0;
    const count = Math.max(1, parseInt(formData.fundingInstallmentsCount || '1', 10) || 1);
    const bankTotalInput = parseFloat(formData.fundingTotalPayable) || 0;
    const bankMonthlyRate = parseFloat(formData.fundingMonthlyRate) || 0;
    const bankInstallmentInput = parseFloat(formData.fundingInstallmentValue) || 0;
    const margin = parseFloat(formData.customerMarginPercent) || 0;
    const mode = formData.fundingCalculationMode || 'TOTAL';
    const monthlyRate = bankMonthlyRate / 100;
    const bankInstallment = fundingPaymentMethod === 'BANK_ACCOUNT_DEBIT'
      ? principal / count
      : mode === 'INSTALLMENT'
        ? bankInstallmentInput
        : mode === 'RATE'
          ? (monthlyRate > 0 ? principal * (monthlyRate / (1 - Math.pow(1 + monthlyRate, -count))) : principal / count)
          : (bankTotalInput > 0 ? bankTotalInput / count : principal / count);
    const bankTotal = bankInstallment * count;

    const absorbsInterest = formData.fundingOperatorAbsorbsInterest === true;
    const baseForClient = absorbsInterest ? (principal / count) : bankInstallment;

    const customerInstallment = interestFreeInstallment ? principal / count : baseForClient * (1 + margin / 100);
    const customerTotal = interestFreeInstallment ? principal : customerInstallment * count;
    return { count, baseForClient, bankInstallment, bankTotal, customerInstallment, customerTotal, profit: customerTotal - bankTotal };
  }, [formData.principal, formData.fundingInstallmentsCount, formData.fundingTotalPayable, formData.fundingMonthlyRate, formData.fundingInstallmentValue, formData.customerMarginPercent, formData.fundingCalculationMode, formData.fundingOperatorAbsorbsInterest, interestFreeInstallment, fundingPaymentMethod]);

  return (
    <div className="space-y-4 sm:space-y-6">
      <h3 className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[0.14em] text-purple-400"><Wallet className="h-3.5 w-3.5" /> Condições</h3>
      <div className="space-y-3">

        <div className="grid grid-cols-6 gap-1 rounded-lg border border-slate-800/80 bg-slate-950/45 p-1">
          {[
            { value: 'MONTHLY', label: 'Mensal', active: formData.billingCycle === 'MONTHLY', mobileSpan: 'col-span-2' },
            { value: 'BIWEEKLY', label: 'Quinzenal', active: formData.billingCycle === 'BIWEEKLY', mobileSpan: 'col-span-2' },
            { value: 'WEEKLY', label: 'Semanal', active: formData.billingCycle === 'WEEKLY', mobileSpan: 'col-span-2' },
            { value: 'INSTALLMENT_FIXED', label: 'Parcelado', active: isInstallmentFixed, mobileSpan: 'col-span-3' },
            { value: 'DAILY_FREE', label: 'Diário', active: isDailyModality, mobileSpan: 'col-span-3' },
          ].map(({ value, label, active, mobileSpan }) => (
            <button
              key={value}
              type="button"
              aria-pressed={active}
              onClick={() => selectBillingCycle(value as LoanBillingModality)}
              className={`${mobileSpan} flex h-9 min-h-0 min-w-0 items-center justify-center rounded-md border px-2 text-[9px] font-black uppercase tracking-wide whitespace-nowrap transition-all ${active ? 'border-purple-400/50 bg-purple-500/15 text-white ring-1 ring-purple-400/10' : 'border-transparent text-slate-500 hover:border-slate-800 hover:bg-slate-900/70 hover:text-slate-200'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {isInstallmentFixed && (!isEditing || interestFreeInstallment) && (
          <button
            type="button"
            disabled={!!isEditing}
            aria-pressed={interestFreeInstallment}
            onClick={() => {
              if (isEditing) return;
              setFormData((current: any) => {
                const enabled = current.interestFreeInstallment !== true;
                return {
                  ...current,
                  interestFreeInstallment: enabled,
                  interestRate: enabled ? '0' : current.interestRate,
                  finePercent: current.finePercent,
                  dailyInterestPercent: current.dailyInterestPercent,
                  customerMarginPercent: enabled ? '0' : (current.customerMarginPercent === '0' ? '30' : current.customerMarginPercent),
                  fundingOperatorAbsorbsInterest: enabled ? true : false,
                };
              });
            }}
            className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-all ${interestFreeInstallment ? 'border-emerald-500/35 bg-emerald-500/10' : 'border-slate-800 bg-slate-950/35 hover:border-slate-700'} ${isEditing ? 'cursor-default' : ''}`}
          >
            <div className="min-w-0">
              <p className={`text-[10px] font-black ${interestFreeInstallment ? 'text-emerald-300' : 'text-slate-300'}`}>Sem juros no parcelamento</p>
              <p className="mt-0.5 text-[8px] leading-tight text-slate-500">As parcelas não têm juros. Se atrasar, aplica a multa e a mora diária configuradas abaixo.</p>
            </div>
            <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${interestFreeInstallment ? 'bg-emerald-500' : 'bg-slate-800'}`}>
              <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${interestFreeInstallment ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </span>
          </button>
        )}

        {isDailyModality && (
          <div className="space-y-4 animate-in slide-in-from-top-2">
            <div className="space-y-2">
              <label className="text-[9px] text-purple-400 font-black uppercase ml-2">Tipo de Diária</label>
              <div className="relative group">
                <select
                  value={formData.billingCycle || ''}
                  onChange={(e) => {
                    const nextCycle = e.target.value as LoanBillingModality;
                    setFormData({ ...formData, billingCycle: nextCycle });
                    if (formData.startDate) {
                      const suggested = nextCycle === 'DAILY_FIXED_TERM'
                        ? addCollectionDaysUTC(formData.startDate, Math.max(1, Number(fixedDuration) || 1), collectionDaysMode)
                        : addCollectionDaysUTC(formData.startDate, 1, collectionDaysMode);
                      setManualFirstDueDate(toISODateOnlyUTC(suggested));
                    }
                  }}
                  className="w-full appearance-none bg-slate-950/50 border border-purple-500/30 rounded-lg px-4 py-3 pr-10 text-white text-xs outline-none focus:border-purple-500/50 focus:ring-4 focus:ring-purple-500/10 transition-all cursor-pointer"
                >
                  <option value="DAILY_FREE">Diária Livre (Somente Juros)</option>
                  <option value="DAILY_FIXED_TERM">Prazo Fixo (Parcela Fixa)</option>
                </select>
                <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-purple-500 pointer-events-none" size={16} />
              </div>
            </div>

            {formData.billingCycle === 'DAILY_FIXED_TERM' && (
              <div className="space-y-1 animate-in fade-in">
                <label className="text-[9px] text-slate-500 font-black uppercase ml-2 flex items-center gap-1"><Clock size={10} /> Prazo Total (Dias)</label>
                <input
                  type="number"
                  min="1"
                  value={fixedDuration || ''}
                  onChange={(e) => setFixedDuration(e.target.value)}
                  className="w-full bg-slate-950/50 border border-slate-800/80 rounded-lg px-5 py-4 text-white font-bold text-sm outline-none focus:border-blue-500/50 focus:ring-4 focus:ring-blue-500/10 transition-all"
                  placeholder="Ex: 30"
                />
              </div>
            )}
          </div>
        )}

        {supportsCollectionDays && (
          <div className="space-y-2 rounded-lg border border-slate-800/80 bg-slate-950/40 p-2.5">
            <div className="flex items-center gap-1.5 px-0.5">
              <CalendarX size={13} className="text-purple-400" />
              <p className="text-[9px] font-black tracking-wide text-slate-300">Receber em</p>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { value: 'ALL_DAYS', label: 'Todos os dias', detail: 'Seg–Dom' },
                { value: 'SKIP_SUNDAY', label: 'Seg. a sábado', detail: 'Domingo livre' },
                { value: 'SKIP_WEEKEND', label: 'Seg. a sexta', detail: 'Fim de semana livre' },
              ].map(({ value, label, detail }) => {
                const selected = collectionDaysMode === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setFormData((current: any) => ({ ...current, collectionDaysMode: value }));
                      if (!isEditing && formData.startDate) {
                        let suggested = parseDateOnlyUTC(formData.startDate);
                        if (formData.billingCycle === 'DAILY_FREE') {
                          suggested = addCollectionDaysUTC(formData.startDate, 1, value as any);
                        } else if (formData.billingCycle === 'DAILY_FIXED_TERM') {
                          suggested = addCollectionDaysUTC(formData.startDate, Math.max(1, Number(fixedDuration) || 1), value as any);
                        } else if (formData.billingCycle === 'WEEKLY') {
                          suggested = adjustToCollectionDayUTC(addDaysUTC(formData.startDate, 7), value as any);
                        }
                        setManualFirstDueDate(toISODateOnlyUTC(suggested));
                      }
                    }}
                    className={`flex h-[52px] min-h-0 flex-col items-center justify-center rounded-md border px-1.5 text-center transition-all ${selected ? 'border-purple-400/60 bg-purple-500/15 text-white ring-1 ring-purple-400/10' : 'border-slate-800 bg-slate-900/45 text-slate-400 hover:border-slate-700 hover:bg-slate-900/70'}`}
                  >
                    <span className="text-[9px] font-black leading-tight">{label}</span>
                    <span className={`mt-0.5 text-[7px] font-bold leading-tight ${selected ? 'text-purple-200' : 'text-slate-600'}`}>{detail}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className={`grid ${isInstallmentFixed ? 'grid-cols-1' : 'grid-cols-1 min-[360px]:grid-cols-2'} gap-3 sm:gap-4`}>
          <div className="min-w-0 space-y-1">
            <label className="ml-1 text-xs font-medium text-slate-300">{isEditing ? 'Capital atual' : 'Principal'}</label>
            <FinancialCalculatorInput required type="text" min="0.01" step="0.01" value={formData.principal || ''} onChange={e => {
              const principal = cleanNumberStr(e.target.value);
              setFormData((current: any) => {
                if (isEditing) return { ...current, principal };
                if (current.billingCycle === 'INSTALLMENT_FIXED' && (current.fundingPaymentMethod || 'CREDIT_CARD') === 'CREDIT_CARD') {
                  const mode = (current.fundingCalculationMode || 'TOTAL') as FundingCalculationMode;
                  return synchronizeFundingValues(current, mode, getFundingSourceValue(current, mode), { principal });
                }
                // Quando o capital muda, conserva o custo absoluto que o usuário informou.
                if (isCardSource && current.fundingTotalPayable !== '' && current.fundingTotalPayable != null) {
                  const oldPrincipal = parseFundingInput(current.principal);
                  const oldCost = Math.max(0, parseFundingInput(current.fundingTotalPayable) - oldPrincipal);
                  const newPrincipal = parseFundingInput(principal);
                  return {
                    ...current, principal,
                    fundingTotalPayable: formatMoneyInput(newPrincipal + oldCost),
                    fundingFeePercent: newPrincipal > 0 ? formatRateInput(oldCost / newPrincipal * 100) : '',
                  };
                }
                return { ...current, principal };
              });
            }} centsEntry currencyIndicator className="w-full border rounded-lg px-3 sm:px-5 py-4 font-bold tabular-nums outline-none transition-all bg-slate-950/50 border-slate-800/80 text-white focus:border-blue-500/50 focus:ring-4 focus:ring-blue-500/10" />
          </div>
          {!isInstallmentFixed && <div className="min-w-0 space-y-1">
            <label className="ml-1 text-xs font-medium text-slate-300">{periodicRateLabel}</label>
            <FinancialCalculatorInput rate required type="text" step="0.01" value={formData.interestRate || ''} onChange={e => setFormData({ ...formData, interestRate: cleanNumberStr(e.target.value) })} centsEntry className="w-full bg-slate-950/50 border border-slate-800/80 rounded-lg px-3 sm:px-5 py-4 text-white font-bold tabular-nums outline-none focus:border-blue-500/50 focus:ring-4 focus:ring-blue-500/10 transition-all" />
          </div>}
          {isEditing && <p className="col-span-full text-xs leading-relaxed text-slate-400">O aumento registra apenas a diferença como aporte. A redução preserva os recebimentos já registrados.</p>}
          {isEditing && capitalAdvance && capitalAdvance.profileId && (() => {
            const requested = Number(String(formData.principal || '').replace(',', '.')) || 0;
            const advanceAmount = Math.round((requested - capitalAdvance.currentPrincipal) * 100) / 100;
            return advanceAmount > 0 ? (
              <div className="col-span-full">
                <CapitalAdvanceOriginFields
                  profileId={capitalAdvance.profileId}
                  loanSourceId={capitalAdvance.loanSourceId}
                  fundingPaymentMethod={capitalAdvance.fundingPaymentMethod}
                  amount={advanceAmount}
                  draft={capitalAdvance.draft}
                  onDraft={capitalAdvance.onDraft}
                />
              </div>
            ) : null;
          })()}
        </div>

        {!isInstallmentFixed && <LoanTotalPreview formData={formData} setFormData={setFormData} />}

        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <div className="min-w-0 space-y-1">
            <label className="text-[9px] text-slate-500 font-black uppercase ml-2">Data Empréstimo</label>
            <input
              required
              type="date"
              value={formData.startDate || ''}
              onChange={e => {
                const startDate = e.target.value;
                setFormData((current: any) => ({ ...current, startDate }));
                if (startDate) {
                  let suggested = addDaysUTC(startDate, formData.billingCycle === 'WEEKLY' ? 7 : formData.billingCycle === 'BIWEEKLY' ? 15 : 30);
                  if (formData.billingCycle === 'DAILY_FREE') {
                    suggested = addCollectionDaysUTC(startDate, 1, collectionDaysMode);
                  } else if (formData.billingCycle === 'DAILY_FIXED_TERM') {
                    suggested = addCollectionDaysUTC(startDate, Math.max(1, Number(fixedDuration) || 1), collectionDaysMode);
                  } else if (formData.billingCycle === 'WEEKLY') {
                    suggested = adjustToCollectionDayUTC(suggested, collectionDaysMode);
                  }
                  setManualFirstDueDate(toISODateOnlyUTC(suggested));
                }
              }}
              className={dateInputClass}
            />
          </div>
          <div className="min-w-0 space-y-1">
            <label className="text-[9px] text-blue-400 font-black uppercase ml-2 flex items-center gap-1"><CalendarDays size={10} /> Vencimento (1º)</label>
            <input
              required
              type="date"
              value={manualFirstDueDate || ''}
              onChange={e => setManualFirstDueDate(e.target.value)}
              className={`${dateInputClass} border-blue-500/30 focus:border-blue-500/50`}
            />
          </div>
          <p className="col-span-2 ml-2 -mt-2 text-[10px] text-slate-500">Sugerido conforme a modalidade. Você pode alterar livremente o vencimento.</p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <div className="space-y-1">
            <label className="text-[9px] text-slate-500 font-black uppercase ml-2">Multa (%)</label>
            <FinancialCalculatorInput rate type="text" step="0.1" value={formData.finePercent || ''} onChange={e => setFormData({ ...formData, finePercent: cleanNumberStr(e.target.value) })} centsEntry className="w-full bg-slate-950/50 border border-slate-800/80 rounded-lg px-5 py-4 text-white text-sm outline-none focus:border-blue-500/50 focus:ring-4 focus:ring-blue-500/10 transition-all" />
          </div>
          <div className="space-y-1">
            <label className="text-[9px] text-slate-500 font-black uppercase ml-2">Mora Diária (%)</label>
            <FinancialCalculatorInput rate type="text" step="0.1" value={formData.dailyInterestPercent || ''} onChange={e => setFormData({ ...formData, dailyInterestPercent: cleanNumberStr(e.target.value) })} centsEntry className="w-full bg-slate-950/50 border border-slate-800/80 rounded-lg px-5 py-4 text-white text-sm outline-none focus:border-blue-500/50 focus:ring-4 focus:ring-blue-500/10 transition-all" />
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3"><label className="text-[9px] text-slate-500 font-black uppercase ml-2">Fonte de capital</label>{MULTI_SOURCE_CREATION_ENABLED && !isEditing && <button type="button" onClick={() => setFormData((current: any) => ({ ...current, fundingAllocations: [...(current.fundingAllocations || []), { sourceId: sources.find((source) => source.id !== current.sourceId)?.id || sources[0]?.id || '', amount: '' }] }))} className="flex items-center gap-1 rounded-md border border-purple-500/30 px-2 py-1.5 text-[9px] font-black uppercase text-purple-300"><Plus size={12} /> Adicionar fonte</button>}</div>
          <div className="space-y-2">
            {fundingAllocations.map((allocation: any, index: number) => <div key={`${allocation.sourceId}-${index}`} className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <SelectOptionList
                  ariaLabel={`Fonte de capital ${index + 1}`}
                  value={allocation.sourceId || ''}
                  placeholder="Selecione a fonte"
                  triggerIcon={<Landmark size={16} className="shrink-0 text-blue-300" />}
                  options={sources.map((source) => {
                    const isCard = source.type === 'CARD' || source.type === 'MISTO';
                    const linked = cardCreditBySource[source.id];
                    const detail = isCard && linked?.amount != null
                      ? { label: 'Crédito disponível', value: formatMoney(linked.amount) }
                      : isCard && linked?.linkCount > 1
                        ? { label: 'Vínculo', value: 'Revise os vínculos' }
                        : isCard && cardCreditStatus === 'loading'
                          ? { label: 'Crédito', value: 'Consultando…' }
                          : isCard && cardCreditStatus === 'restricted'
                            ? { label: 'Crédito', value: 'Sem permissão' }
                            : isCard && cardCreditStatus === 'error'
                              ? { label: 'Crédito', value: 'Indisponível' }
                              : isCard && linked?.cardCount
                                ? { label: 'Crédito', value: 'Não confirmado' }
                                : isCard && cardCreditStatus === 'ready'
                                  ? { label: 'Cartão', value: 'Sem cartão' }
                                  : { label: 'Saldo da fonte', value: formatMoney(source.balance) };
                    const linkedIdentity = linkedCardIdentityBySource[source.id];
                    return {
                      value: source.id,
                      label: source.name,
                      subtitle: detail.label,
                      rightValue: detail.value,
                      icon: source.type === 'CASH' || source.type === 'CAIXA' || source.type === 'Caixa'
                        ? <Wallet size={19} className="shrink-0 text-amber-300" />
                        : <BankLogo
                            name={linkedIdentity?.institution || source.name}
                            alternateName={linkedIdentity?.nickname || source.name}
                            customImage={source.logo_url || null}
                            size="sm"
                            variant={isCard ? 'card' : 'default'}
                          />,
                    };
                  })}
                  onChange={(selectedId) => {
                    setFormData((current: any) => {
                      const next = [...(current.fundingAllocations || fundingAllocations)];
                      next[index] = { ...next[index], sourceId: selectedId };
                      const chosen = sources.find((item) => item.id === selectedId);
                      const cardOrigin = chosen?.type === 'CARD' || chosen?.type === 'MISTO';
                      return {
                        ...current,
                        sourceId: index === 0 ? selectedId : current.sourceId,
                        fundingAllocations: next,
                        ...(index === 0 && chosen?.type === 'CARD' ? { fundingPaymentMethod: 'CREDIT_CARD' } : {}),
                        ...(index === 0 && !cardOrigin ? {
                          fundingPaymentMethod: 'BANK_ACCOUNT_DEBIT',
                          cardPurchaseAlreadyCharged: false,
                          cardPurchaseChargeDate: '',
                          cardPurchaseChargedAmount: '',
                          cardPurchaseBankReference: '',
                        } : {}),
                        ...(index === 0 && !cardOrigin && current.billingCycle !== 'INSTALLMENT_FIXED'
                          ? { fundingTotalPayable: '', fundingFeePercent: '' } : {}),
                      };
                    });
                  }}
                />
              </div>
              {hasMultipleSources && <div className="w-28 shrink-0"><FinancialCalculatorInput type="text" centsEntry min="0.01"
                value={allocation.amount || ''} onChange={(event) => setFormData((current: any) => {
                  const next = [...(current.fundingAllocations || fundingAllocations)];
                  next[index] = { ...next[index], amount: event.target.value };
                  return { ...current, fundingAllocations: next };
                })} placeholder="Valor" className="w-full rounded-lg border border-slate-800/80 bg-slate-950/50 px-2 py-3 text-xs font-bold text-white outline-none focus:border-purple-500/50" /></div>}
              {fundingAllocations.length > 1 && !isEditing && <button type="button" aria-label="Remover fonte" onClick={() => setFormData((current: any) => ({ ...current, fundingAllocations: (current.fundingAllocations || fundingAllocations).filter((_: any, itemIndex: number) => itemIndex !== index) }))} className="rounded-lg border border-rose-500/20 px-2 text-rose-300"><Trash2 size={15} /></button>}
            </div>)}
          </div>
          {!hasMultipleSources && isCardSource && <div className="rounded-lg border border-blue-500/25 bg-blue-950/20 p-3 text-xs text-blue-100" role="status">
            <strong className="block">
              {selectedCardCredit?.amount != null
                ? 'Crédito disponível no cartão vinculado: ' + formatMoney(selectedCardCredit.amount)
                : selectedCardCredit?.linkCount > 1 ? 'Esta fonte tem vários vínculos. Mantenha exatamente um cartão para financiar o contrato.'
                : cardCreditStatus === 'loading' ? 'Consultando crédito do cartão…'
                  : cardCreditStatus === 'restricted' ? 'Consulta de crédito não autorizada neste perfil.'
                    : cardCreditStatus === 'error' ? 'Não foi possível consultar o crédito. Atualize os dados antes de decidir.'
                      : selectedCardCredit?.cardCount ? 'Crédito vinculado indisponível ou não confirmado.'
                        : 'Nenhum cartão da Minha Carteira vinculado a esta fonte.'}
            </strong>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-300">Saldo operacional da fonte: {formatMoney(selectedSource?.balance)}. {chargesLinkedCard
              ? 'O total financiado será lançado no cartão vinculado e consumirá o crédito disponível após a confirmação.'
              : 'O método selecionado usa o saldo da fonte; o crédito do cartão vinculado não financia este contrato.'}</p>
          </div>}
          {!isEditing && !hasMultipleSources && chargesLinkedCard && (
            <div className="space-y-2 rounded-lg border border-slate-700/80 bg-slate-950/45 px-3 py-3">
              <label className="flex cursor-pointer items-start gap-3 text-xs font-medium text-slate-200">
                <input type="checkbox" checked={formData.cardPurchaseAlreadyCharged === true}
                  onChange={(event) => setFormData((current: any) => ({
                    ...current, cardPurchaseAlreadyCharged: event.target.checked,
                    ...(!event.target.checked ? {
                      cardPurchaseChargeDate: '', cardPurchaseChargedAmount: '', cardPurchaseBankReference: '',
                    } : {}),
                  }))}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-blue-500" />
                <span>Compra já realizada e cobrada pelo banco</span>
              </label>
              {formData.cardPurchaseAlreadyCharged === true && (
                <div className="grid grid-cols-2 gap-3 border-t border-slate-800 pt-3">
                  <label className="block min-w-0 space-y-1 text-xs text-slate-300">
                    <span>Data da compra</span>
                    <input type="date" required aria-label="Data da compra no cartão" value={formData.cardPurchaseChargeDate || ''}
                      max={toISODateOnlyUTC(new Date())}
                      onChange={(event) => setFormData((current: any) => ({ ...current, cardPurchaseChargeDate: event.target.value }))}
                      className={dateInputClass} />
                  </label>
                  <label className="block min-w-0 space-y-1 text-xs text-slate-300">
                    <span>Valor cobrado (R$)</span>
                    <FinancialCalculatorInput type="text" centsEntry required aria-label="Valor já cobrado pelo cartão (R$)"
                      value={formData.cardPurchaseChargedAmount || ''}
                      onChange={(event) => setFormData((current: any) => ({ ...current, cardPurchaseChargedAmount: event.target.value }))}
                      className={strongInputClass} placeholder="419,96" />
                  </label>
                  <label className="col-span-2 block space-y-1 text-xs text-slate-300">
                    <span>Identificação da compra no extrato</span>
                    <input type="text" required minLength={8} maxLength={160}
                      value={formData.cardPurchaseBankReference || ''}
                      onChange={(event) => setFormData((current: any) => ({ ...current, cardPurchaseBankReference: event.target.value }))}
                      className={inputClass} placeholder="RecargaPay 20/11 23:28" />
                  </label>
                  <p className="col-span-2 text-[11px] leading-relaxed text-amber-200">
                    Usar somente se a compra já foi autorizada pelo banco. O registro não solicitará novo crédito:
                    se o limite contábil estiver errado, a diferença continuará visível até ser conciliada.
                    Nenhum capital será debitado novamente da fonte vinculada.
                  </p>
                </div>
              )}
            </div>
          )}
          {!hasMultipleSources && !isCardSource && <p className="ml-2 text-[10px] text-slate-500">O valor do contrato será retirado desta fonte, mesmo que o saldo fique negativo.</p>}
          {hasMultipleSources && <div className={`rounded-lg border p-3 text-[10px] font-black uppercase ${Math.abs(distributedTotal - principalValue) < 0.005 ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-300' : 'border-amber-500/30 bg-amber-950/20 text-amber-300'}`}>Distribuído: R$ {distributedTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} · Capital: R$ {principalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} · {Math.abs(distributedTotal - principalValue) < 0.005 ? 'Fechado' : 'Ajuste os valores'}</div>}
        </div>

        {isInstallmentFixed && (
          <div className="space-y-2 rounded-lg border border-slate-800/80 bg-slate-950/45 p-3">
            <p className="text-[9px] font-black uppercase text-slate-500">Forma de lançamento</p>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-900/80 p-1">
              {[
                { value: 'CREDIT_CARD', label: 'Cartão de crédito', icon: CreditCard },
                { value: 'BANK_ACCOUNT_DEBIT', label: 'Débito em conta', icon: Landmark },
              ].map(({ value, label, icon: Icon }) => {
                const selected = fundingPaymentMethod === value;
                const disabled = value === 'BANK_ACCOUNT_DEBIT' && selectedSource?.type === 'CARD';
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    disabled={disabled}
                    onClick={() => setFormData((current: any) => ({
                      ...current,
                      fundingPaymentMethod: value,
                      ...(value === 'BANK_ACCOUNT_DEBIT' ? {
                        fundingCalculationMode: 'TOTAL',
                        fundingTotalPayable: current.principal || '',
                        fundingMonthlyRate: '0',
                        fundingOperatorAbsorbsInterest: true,
                      } : {
                        fundingOperatorAbsorbsInterest: current.interestFreeInstallment === true ? true : false,
                      }),
                    }))}
                    className={`flex min-h-10 items-center justify-center gap-2 rounded-md border px-2 text-[9px] font-black transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${selected ? 'border-blue-400/50 bg-blue-500/15 text-white' : 'border-transparent text-slate-500 hover:text-slate-200'}`}
                  >
                    <Icon size={14} /> {label}
                  </button>
                );
              })}
            </div>
            <p className="text-[9px] leading-relaxed text-slate-500">
              {fundingPaymentMethod === 'CREDIT_CARD'
                ? 'Se o cartão não cobrar juros, deixe a taxa ou o total em branco. Por padrão, a compra no cartão é lançada à vista (1x).'
                : 'O capital será debitado da conta selecionada, sem custo de captação adicional.'}
            </p>
            {fundingPaymentMethod === 'CREDIT_CARD' && (
              <div className="space-y-2 border-t border-slate-800/70 pt-2">
                <p className="text-[9px] font-black uppercase text-slate-500">Parcelamento da compra no cartão (origem)</p>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-900/80 p-1">
                  {[
                    { value: 'SINGLE', label: 'À vista (1x)' },
                    { value: 'INSTALLMENTS', label: 'Parcelar na fatura' },
                  ].map(({ value, label }) => {
                    const selectedMode = (formData.cardOriginInstallmentMode || 'SINGLE') === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={selectedMode}
                        onClick={() => setFormData((current: any) => ({
                          ...current,
                          cardOriginInstallmentMode: value,
                          cardPurchaseInstallmentsCount: value === 'SINGLE'
                            ? '1'
                            : (Number(current.cardPurchaseInstallmentsCount || 1) > 1 ? current.cardPurchaseInstallmentsCount : '2'),
                        }))}
                        className={`flex min-h-9 items-center justify-center rounded-md border px-2 text-[9px] font-black transition-colors ${selectedMode ? 'border-rose-400/50 bg-rose-500/15 text-white' : 'border-transparent text-slate-500 hover:text-slate-200'}`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                {(formData.cardOriginInstallmentMode || 'SINGLE') === 'INSTALLMENTS' && (
                  <div>
                    <label className="ml-1 text-[9px] font-black uppercase text-slate-500">Parcelas na fatura do cartão</label>
                    <input
                      type="number"
                      min="2"
                      max="120"
                      value={formData.cardPurchaseInstallmentsCount || '2'}
                      onChange={(e) => setFormData((current: any) => ({ ...current, cardPurchaseInstallmentsCount: e.target.value }))}
                      className={strongInputClass}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {interestFreeInstallment && (
          <div className="rounded-lg border border-emerald-500/20 bg-emerald-950/10 p-3 space-y-3">
            <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] sm:grid-cols-2 gap-3">
              <div>
                <label className="ml-1 text-[9px] font-black uppercase text-slate-500">Número de parcelas</label>
                <input type="number" min="1" value={formData.fundingInstallmentsCount || ''} onChange={e => setFormData((current: any) => {
                  const mode = (current.fundingCalculationMode || 'TOTAL') as FundingCalculationMode;
                  return synchronizeFundingValues(current, mode, getFundingSourceValue(current, mode), { fundingInstallmentsCount: e.target.value });
                })} className={strongInputClass} />
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
                <p className="text-[8px] font-black uppercase text-slate-500">Valor por parcela</p>
                <p className="mt-1 text-sm font-black text-emerald-300">{formatMoney(fixedInstallmentDisplay.customerInstallment)}</p>
              </div>
            </div>
            {fundingPaymentMethod === 'CREDIT_CARD' && (
              <div className="grid grid-cols-1 gap-3 border-t border-slate-800/70 pt-3 sm:grid-cols-2">
                <div className="grid grid-cols-3 rounded-lg border border-slate-800/60 bg-slate-900/80 p-1">
                  {(['TOTAL', 'INSTALLMENT', 'RATE'] as FundingCalculationMode[]).map((mode) => <button key={mode} type="button" onClick={() => setFormData((current: any) => {
                    const currentMode = (current.fundingCalculationMode || 'TOTAL') as FundingCalculationMode;
                    const synchronized = synchronizeFundingValues(current, currentMode, getFundingSourceValue(current, currentMode));
                    return { ...synchronized, fundingCalculationMode: mode };
                  })} className={`flex-1 rounded-md py-2 text-[9px] font-black ${formData.fundingCalculationMode === mode ? 'bg-slate-700 text-white' : 'text-slate-500'}`}>{mode === 'TOTAL' ? 'Valor final' : mode === 'INSTALLMENT' ? 'Parcela' : 'Taxa mensal'}</button>)}
                </div>
                {formData.fundingCalculationMode === 'RATE'
                  ? <div><label className="ml-1 text-[9px] font-black uppercase text-slate-500">Taxa do cartão (% a.m.)</label><FinancialCalculatorInput rate type="text" min="0" step="0.01" value={formData.fundingMonthlyRate || ''} onChange={e => { const value = cleanNumberStr(e.target.value); setFormData((current: any) => synchronizeFundingValues(current, 'RATE', value)); }} centsEntry className={strongInputClass} /></div>
                  : formData.fundingCalculationMode === 'INSTALLMENT'
                    ? <div><label className="ml-1 text-[9px] font-black uppercase text-slate-500">Valor da parcela do cartão</label><FinancialCalculatorInput type="text" min="0.01" step="0.01" value={formData.fundingInstallmentValue || ''} onChange={e => { const value = cleanNumberStr(e.target.value); setFormData((current: any) => synchronizeFundingValues(current, 'INSTALLMENT', value)); }} centsEntry className={strongInputClass} /></div>
                    : <div><label className="ml-1 text-[9px] font-black uppercase text-slate-500">Total cobrado pelo cartão</label><FinancialCalculatorInput type="text" min="0" step="0.01" value={formData.fundingTotalPayable || ''} onChange={e => { const value = cleanNumberStr(e.target.value); setFormData((current: any) => synchronizeFundingValues(current, 'TOTAL', value)); }} centsEntry className={strongInputClass} /></div>}
              </div>
            )}
            <div className="flex items-center justify-between border-t border-slate-800/70 pt-2 text-[9px]">
              <span className="font-bold text-slate-500">Total do contrato</span>
              <span className="font-black text-white">{formatMoney(principalValue)}</span>
            </div>
          </div>
        )}

        {!interestFreeInstallment && (isCardSource || isInstallmentFixed) && (
          <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-5 sm:p-6 space-y-6 shadow-2xl relative overflow-hidden transition-all duration-300 hover:border-slate-700/80 animate-in slide-in-from-right">
            <div className="absolute top-0 right-0 w-32 h-32 bg-rose-500/5 rounded-full blur-3xl pointer-events-none"></div>
            <div className="absolute bottom-0 left-0 w-32 h-32 bg-purple-500/5 rounded-full blur-3xl pointer-events-none"></div>

            <div className="flex items-center gap-2.5 text-rose-400 border-b border-slate-900 pb-3">
              {fundingPaymentMethod === 'BANK_ACCOUNT_DEBIT' ? <Landmark size={18} className="text-blue-400" /> : <CreditCard size={18} className="text-rose-500" />}
              <span className="text-xs font-black uppercase tracking-widest text-slate-200">Condições do parcelamento</span>
            </div>

            {isInstallmentFixed ? (
              <div className="space-y-5">
                {fundingPaymentMethod === 'CREDIT_CARD' && (
                  <>
                    <div className="grid grid-cols-3 bg-slate-900/80 p-1 rounded-lg border border-slate-800/60">
                      {(['TOTAL', 'INSTALLMENT', 'RATE'] as FundingCalculationMode[]).map((mode) => <button key={mode} type="button" onClick={() => setFormData((current: any) => {
                        const currentMode = (current.fundingCalculationMode || 'TOTAL') as FundingCalculationMode;
                        const synchronized = synchronizeFundingValues(current, currentMode, getFundingSourceValue(current, currentMode));
                        return { ...synchronized, fundingCalculationMode: mode };
                      })} className={`py-2.5 rounded-lg text-[9px] font-black uppercase tracking-wide transition-all duration-200 ${formData.fundingCalculationMode === mode ? 'bg-gradient-to-r from-rose-600 to-pink-600 text-white shadow-md shadow-rose-950/50' : 'text-slate-400 hover:text-slate-200'}`}>{mode === 'TOTAL' ? 'Valor final' : mode === 'INSTALLMENT' ? 'Parcela' : 'Taxa mensal'}</button>)}
                    </div>

                    <div className="space-y-1.5 rounded-lg border border-slate-800/80 bg-slate-900/45 p-2.5">
                      <p className="text-[9px] font-black uppercase tracking-wide text-slate-400">Ajuste dos juros do cartão no empréstimo</p>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <button
                          type="button"
                          aria-pressed={!formData.fundingOperatorAbsorbsInterest}
                          onClick={() => setFormData((current: any) => ({ ...current, fundingOperatorAbsorbsInterest: false }))}
                          className={`flex flex-col items-start rounded-md border px-3 py-2 text-left transition-all ${!formData.fundingOperatorAbsorbsInterest ? 'border-rose-500/50 bg-rose-500/15 text-white' : 'border-slate-800 bg-slate-950/50 text-slate-400 hover:text-slate-200'}`}
                        >
                          <span className="text-[9px] font-black uppercase">Repassar juros do cartão ao cliente</span>
                          <span className="mt-0.5 text-[8px] leading-tight text-slate-300">Sua margem (%) incide sobre a parcela já com a taxa do cartão.</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={formData.fundingOperatorAbsorbsInterest === true}
                          onClick={() => setFormData((current: any) => ({ ...current, fundingOperatorAbsorbsInterest: true }))}
                          className={`flex flex-col items-start rounded-md border px-3 py-2 text-left transition-all ${formData.fundingOperatorAbsorbsInterest === true ? 'border-purple-500/50 bg-purple-500/15 text-white' : 'border-slate-800 bg-slate-950/50 text-slate-400 hover:text-slate-200'}`}
                        >
                          <span className="text-[9px] font-black uppercase">Absorver juros do cartão no lucro</span>
                          <span className="mt-0.5 text-[8px] leading-tight text-slate-300">Sua margem (%) incide apenas sobre o principal emprestado.</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                  <div><label className="text-[9px] text-slate-500 font-black uppercase ml-2">Quantidade de parcelas</label><input type="number" min="1" value={formData.fundingInstallmentsCount || ''} onChange={e => setFormData((current: any) => {
                    const mode = (current.fundingCalculationMode || 'TOTAL') as FundingCalculationMode;
                    return synchronizeFundingValues(current, mode, getFundingSourceValue(current, mode), { fundingInstallmentsCount: e.target.value });
                  })} className={strongInputClass} /></div>
                  {fundingPaymentMethod === 'CREDIT_CARD' && (formData.fundingCalculationMode === 'RATE' ? <div><label className="text-[9px] text-slate-500 font-black uppercase ml-2">Taxa do cartão (% a.m.)</label><FinancialCalculatorInput rate type="text" step="0.01" value={formData.fundingMonthlyRate || ''} onChange={e => { const value = cleanNumberStr(e.target.value); setFormData((current: any) => synchronizeFundingValues(current, 'RATE', value)); }} centsEntry className={strongInputClass} /></div> : formData.fundingCalculationMode === 'INSTALLMENT' ? <div><label className="text-[9px] text-slate-500 font-black uppercase ml-2">Valor da parcela do cartão</label><FinancialCalculatorInput type="text" min="0.01" step="0.01" value={formData.fundingInstallmentValue || ''} onChange={e => { const value = cleanNumberStr(e.target.value); setFormData((current: any) => synchronizeFundingValues(current, 'INSTALLMENT', value)); }} centsEntry className={strongInputClass} /></div> : <div><label className="text-[9px] text-slate-500 font-black uppercase ml-2">Total cobrado pelo cartão</label><FinancialCalculatorInput type="text" step="0.01" value={formData.fundingTotalPayable || ''} onChange={e => { const value = cleanNumberStr(e.target.value); setFormData((current: any) => synchronizeFundingValues(current, 'TOTAL', value)); }} centsEntry className={strongInputClass} /></div>)}
                  <div><label className="text-[9px] text-slate-500 font-black uppercase ml-2">Juros do cliente (%)</label><FinancialCalculatorInput rate type="text" min="0" step="0.01" value={formData.customerMarginPercent || ''} onChange={e => setFormData({ ...formData, customerMarginPercent: cleanNumberStr(e.target.value) })} centsEntry className={strongInputClass} /></div>
                  <div>
                    <label className="text-[9px] text-emerald-400 font-black uppercase ml-2">Definir parcela do cliente (R$)</label>
                    <FinancialCalculatorInput
                      type="text"
                      placeholder="Ex.: 150,00"
                      value={editingCustomerInstallment ? customerInstallmentDraft : (fixedInstallmentDisplay.customerInstallment > 0 ? fixedInstallmentDisplay.customerInstallment.toFixed(2).replace('.', ',') : '')}
                      onFocus={() => {
                        setEditingCustomerInstallment(true);
                        setCustomerInstallmentDraft(fixedInstallmentDisplay.customerInstallment > 0 ? fixedInstallmentDisplay.customerInstallment.toFixed(2).replace('.', ',') : '');
                      }}
                      onBlur={() => setEditingCustomerInstallment(false)}
                      onChange={e => {
                        const raw = e.target.value.replace(/[^0-9.,]/g, '');
                        setCustomerInstallmentDraft(raw);
                        const targetInstallment = parseFloat(cleanNumberStr(raw));
                        const base = fixedInstallmentDisplay.baseForClient;
                        if (!Number.isFinite(targetInstallment) || targetInstallment <= 0 || base <= 0) return;
                        const nextMargin = Math.max(0, ((targetInstallment / base) - 1) * 100);
                        setFormData((current: any) => ({
                          ...current,
                          customerMarginPercent: formatRateInput(nextMargin),
                        }));
                      }}
                      centsEntry className={`${strongInputClass} border-emerald-500/30 focus:border-emerald-500/60`}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-3"><p className="text-[9px] uppercase font-black text-slate-500">{fundingPaymentMethod === 'CREDIT_CARD' ? 'Parcela do cartão' : 'Débito base'}</p><p className="font-black text-white mt-1 tabular-nums">{formatMoney(fixedInstallmentDisplay.bankInstallment)}</p></div>
                  <div className="grid grid-cols-2 rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                    <div className="min-w-0 pr-3">
                      <p className="text-[9px] font-black uppercase text-slate-500">Parcela cliente</p>
                      <p className="mt-1 font-black text-emerald-400 tabular-nums">{formatMoney(fixedInstallmentDisplay.customerInstallment)}</p>
                    </div>
                    <div className="min-w-0 border-l border-slate-800 pl-3">
                      <p className="text-[9px] font-black uppercase text-slate-500">Total cliente</p>
                      <p className="mt-1 font-black text-white tabular-nums">{formatMoney(fixedInstallmentDisplay.customerTotal)}</p>
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-3"><p className="text-[9px] uppercase font-black text-slate-500">Lucro previsto</p><p className={`font-black mt-1 tabular-nums ${fixedInstallmentDisplay.profit < 0 ? 'text-rose-400' : 'text-purple-400'}`}>{formatMoney(fixedInstallmentDisplay.profit)}</p></div>
                </div>
              </div>
            ) : (
              <LoanFundingCostFields
                principal={principalValue}
                totalPayable={String(formData.fundingTotalPayable ?? '')}
                feePercent={String(formData.fundingFeePercent ?? '')}
                customerRate={String(formData.interestRate ?? '')}
                disabled={isEditing || principalValue <= 0}
                onAdjustCustomerRate={(nextRate) => setFormData((current: any) => ({
                  ...current,
                  interestRate: nextRate,
                }))}
                onChange={(total, rate) => setFormData((current: any) => ({
                  ...current,
                  fundingTotalPayable: total,
                  fundingFeePercent: rate,
                  fundingPaymentMethod: 'CREDIT_CARD',
                  fundingCalculationMode: 'TOTAL',
                }))}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};
