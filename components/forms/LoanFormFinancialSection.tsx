import { addCollectionDaysUTC, addDaysUTC, adjustToCollectionDayUTC, normalizeCollectionDaysMode, parseDateOnlyUTC, toISODateOnlyUTC } from '../../utils/dateHelpers';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { AppIcon } from '../icons/AppIcons';
import { SelectOptionList } from '../ui/SelectOptionList';
import { BankLogo } from '../wallet/BankLogo';
import { CapitalSource, LoanBillingModality, type Loan } from '../../types';
import { formatMoney, cleanNumberStr } from '../../utils/formatters';
import { LoanTotalPreview } from './LoanFormFinancialSection.preview';
import { LoanFundingCostFields } from './LoanFundingCostFields';
import { FinancialCalculatorInput } from './FinancialCalculatorInput';
import { CapitalAdvanceOriginFields } from './CapitalAdvanceOriginFields';
import { advanceOriginKey, type CapitalAdvanceDraft, type CapitalAdvanceOrigin } from '../../domain/finance/capitalAdvanceOrigins';
import {
  choiceValueFor, DEFAULT_FUNDING_ORIGIN, encodeWalletChoice, isDirectWalletOrigin, isLegacyLinkedSource,
  isWalletOriginSelectable, originForSourceChoice, parseWalletChoice, projectedAvailability, walletOriginSubtitle,
} from '../../domain/finance/contractFundingOrigin';
import { contractsService } from '../../services/contracts.service';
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
  profileId?: string;
  formData: any;
  setFormData: any;
  isDailyModality: boolean;
  fixedDuration: string;
  setFixedDuration: (v: string) => void;
  manualFirstDueDate: string;
  setManualFirstDueDate: (v: string) => void;
  isEditing?: boolean;
  initialLoan?: Loan | null;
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
  sources, profileId, formData, setFormData, isDailyModality, fixedDuration, setFixedDuration, manualFirstDueDate, setManualFirstDueDate, isEditing, initialLoan, capitalAdvance
}) => {
  const [editingCustomerInstallment, setEditingCustomerInstallment] = useState(false);
  const [customerInstallmentDraft, setCustomerInstallmentDraft] = useState('');
  // Crédito do cartão é informativo: nunca sobrescrever fontes.balance nem inferir disponibilidade.
  const [cardCreditBySource, setCardCreditBySource] = useState<Record<string, { amount: number | null; cardCount: number; linkCount: number }>>({});
  const [cardCreditStatus, setCardCreditStatus] = useState<'loading' | 'ready' | 'restricted' | 'error'>('loading');
  const [linkedCardIdentityBySource, setLinkedCardIdentityBySource] = useState<Record<string, { institution: string; nickname: string }>>({});
  const [linkedAccountIdentityBySource, setLinkedAccountIdentityBySource] = useState<Record<string, { institution: string; nickname: string }>>({});
  const [walletCatalog, setWalletCatalog] = useState<{ profileId: string; status: 'loading' | 'ready' | 'error'; origins: CapitalAdvanceOrigin[]; mirroredAccountIds: ReadonlySet<string> | null }>({ profileId: '', status: 'loading', origins: [], mirroredAccountIds: null });
  const walletOriginState = walletCatalog.profileId === profileId ? walletCatalog.status : 'loading';
  const walletOrigins = walletCatalog.profileId === profileId && walletCatalog.status === 'ready' ? walletCatalog.origins : [];
  const allSourceIdsKey = [...sources.map(source => source.id)].sort().join(',');
  // Conta ligada a fonte arquivada ou inexistente não conta como espelhada: a fonte já não existe.
  const sourceIdsRef = useRef(new Set<string>());
  sourceIdsRef.current = new Set(sources.map(source => source.id));

  // Consultar o catálogo real, com autorização no servidor; não inferir conta a partir de fontes.
  useEffect(() => {
    let active = true, sequence = 0;
    if (!profileId) { setWalletCatalog({ profileId: '', status: 'error', origins: [], mirroredAccountIds: null }); return; }
    const refresh = async () => {
      const request = ++sequence;
      setWalletCatalog({ profileId, status: 'loading', origins: [], mirroredAccountIds: null });
      try {
        const [rows, mirrored] = await Promise.all([
          contractsService.listAporteOrigins(profileId),
          supabase.from('personal_wallet_accounts').select('id, capital_source_id').not('capital_source_id', 'is', null),
        ]);
        if (!active || request !== sequence) return;
        const byKey = new Map<string, CapitalAdvanceOrigin>();
        for (const row of rows) {
          const key = advanceOriginKey(row);
          const previous = byKey.get(key);
          if (!previous) byKey.set(key, row);
          else if (previous.source_id !== row.source_id || previous.available !== row.available) {
            byKey.set(key, { ...previous, source_id: null, available: null, selectable: false });
          }
        }
        setWalletCatalog({ profileId, status: 'ready', origins: [...byKey.values()], mirroredAccountIds: mirrored.error ? null : new Set((mirrored.data || []).filter((row: { id: string; capital_source_id: string }) => sourceIdsRef.current.has(row.capital_source_id)).map((row: { id: string }) => row.id)) });
      } catch {
        if (active && request === sequence) setWalletCatalog({ profileId, status: 'error', origins: [], mirroredAccountIds: null });
      }
    };
    void refresh();
    window.addEventListener('capitalflow:wallet-updated', refresh);
    window.addEventListener('capitalflow:source-origins-updated', refresh);
    return () => {
      active = false;
      window.removeEventListener('capitalflow:wallet-updated', refresh);
      window.removeEventListener('capitalflow:source-origins-updated', refresh);
    };
  }, [profileId]);

  useEffect(() => {
    let active = true;
    const ids = allSourceIdsKey ? allSourceIdsKey.split(',') : [];
    if (!ids.length) {
      setCardCreditBySource({});
      setLinkedCardIdentityBySource({});
      setLinkedAccountIdentityBySource({});
      setCardCreditStatus('ready');
      return;
    }
    const refreshCredit = async () => {
      setCardCreditStatus('loading');
      try {
        const permission = await supabase.rpc('can_manage_capital_source_wallet_origins');
        if (permission.error) throw permission.error;
        if (permission.data !== true) {
          if (active) {
            setCardCreditBySource({});
            setLinkedCardIdentityBySource({});
            setLinkedAccountIdentityBySource({});
            setCardCreditStatus('restricted');
          }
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
        const accountIdentities: Record<string, { institution: string; nickname: string }> = {};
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
          if (sourceLinks.length === 1 && sourceLinks[0].target_kind === 'ACCOUNT') {
            const linkedAccount = wallet.accounts.find(account => account.id === sourceLinks[0].target_id);
            if (linkedAccount) {
              accountIdentities[id] = {
                institution: linkedAccount.institution_key || linkedAccount.bank_name || linkedAccount.nickname,
                nickname: linkedAccount.nickname,
              };
            }
          }
          const display = buildSourceReferenceDisplay(
            sourceLinks, wallet.accounts, wallet.cards,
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
        setLinkedAccountIdentityBySource(accountIdentities);
        setCardCreditStatus('ready');
      } catch {
        if (active) {
          setCardCreditBySource({});
          setLinkedCardIdentityBySource({});
          setLinkedAccountIdentityBySource({});
          setCardCreditStatus('error');
        }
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
  }, [allSourceIdsKey]);

  const inputClass = "block w-full min-w-0 h-14 bg-slate-950/50 border border-slate-800/80 rounded-lg px-4 sm:px-5 text-white text-sm leading-none outline-none focus:border-blue-500/50 focus:ring-4 focus:ring-blue-500/10 transition-all";
  const strongInputClass = `${inputClass} font-bold`;
  const dateInputClass = `${inputClass} px-4 font-black text-base tabular-nums [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:opacity-70 [&::-webkit-calendar-picker-indicator]:ml-auto [&::-webkit-calendar-picker-indicator]:cursor-pointer`;

  const selectedSource = sources.find(s => s.id === formData.sourceId);
  const directOrigin = isDirectWalletOrigin(formData.fundingOrigin) ? formData.fundingOrigin : null;
  const isDirectCard = directOrigin?.kind === 'CARD';
  const directWalletOrigin = directOrigin ? walletOrigins.find(origin => origin.kind === directOrigin.kind && origin.origin_id === directOrigin.id) : undefined;
  const isCardSource = selectedSource?.type === 'CARD' || selectedSource?.type === 'MISTO' || isDirectCard;
  const selectedCardCredit = isDirectCard
    ? { amount: directWalletOrigin?.available ?? null, cardCount: 1, linkCount: 1 }
    : selectedSource ? cardCreditBySource[selectedSource.id] : undefined;
  // Mantém a disponibilidade usada no aviso contábil em sincronia com o catálogo, sem reiniciar o formulário.
  const directAvailable = directWalletOrigin?.available ?? null;
  useEffect(() => {
    if (!directOrigin || directAvailable === (formData.fundingOrigin as { available?: number | null }).available) return;
    setFormData((current: any) => current.fundingOrigin && isDirectWalletOrigin(current.fundingOrigin)
      ? { ...current, fundingOrigin: { ...current.fundingOrigin, available: directAvailable } } : current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [directAvailable, directOrigin?.kind, directOrigin?.id]);
  const isInstallmentFixed = formData.billingCycle === 'INSTALLMENT_FIXED';
  const fundingPaymentMethod = formData.fundingPaymentMethod || 'CREDIT_CARD';
  const chargesLinkedCard = isDirectCard || usesSingleCardSource(selectedSource?.type, fundingPaymentMethod, formData.fundingAllocations?.length || 0);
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
    : [{ sourceId: formData.sourceId || '', amount: '' }];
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
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100"><AppIcon name="calendar" size={22} /> Condições</h3>
      <div className="space-y-3">

        {/* Modalidade em bandeja escura com contraste nítido entre opções inativas e ativa. */}
        <div role="group" aria-label="Modalidade de cobrança" className="grid grid-cols-6 gap-1.5 rounded-xl border border-slate-800 bg-slate-950/90 p-1.5 shadow-inner shadow-black/40">
          {([
            { value: 'MONTHLY', label: 'Mensal', icon: 'calendar', active: formData.billingCycle === 'MONTHLY', mobileSpan: 'col-span-2' },
            { value: 'BIWEEKLY', label: 'Quinzenal', icon: 'clock', active: formData.billingCycle === 'BIWEEKLY', mobileSpan: 'col-span-2' },
            { value: 'WEEKLY', label: 'Semanal', icon: 'trend', active: formData.billingCycle === 'WEEKLY', mobileSpan: 'col-span-2' },
            { value: 'INSTALLMENT_FIXED', label: 'Parcelado', icon: 'contracts', active: isInstallmentFixed, mobileSpan: 'col-span-3' },
            { value: 'DAILY_FREE', label: 'Diário', icon: 'gauge', active: isDailyModality, mobileSpan: 'col-span-3' },
          ] as const).map(({ value, label, icon, active, mobileSpan }) => (
            <button
              key={value}
              type="button"
              aria-pressed={active}
              data-active={active}
              onClick={() => selectBillingCycle(value as LoanBillingModality)}
              className={`group ${mobileSpan} flex min-h-11 items-center justify-center gap-2 rounded-lg border px-2.5 py-2 text-xs sm:text-sm font-semibold transition-all duration-150 active:scale-[0.98] ${
                active
                  ? 'border-blue-400/70 bg-blue-600/25 text-white shadow-[0_0_0_1px_rgba(96,165,250,0.2),0_6px_14px_-6px_rgba(37,99,235,0.55)]'
                  : 'border-slate-700/45 bg-slate-800/55 text-slate-300 hover:border-slate-600/80 hover:bg-slate-800/90 hover:text-white'
              }`}
            >
              <span data-cf-icon-active={active} className={`inline-flex ${active ? '' : 'cf-icon-interactive'}`}><AppIcon name={icon} size={20} muted={!active} /></span>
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
              <label className="text-xs text-purple-400 font-medium ml-2">Tipo de diária</label>
              <SelectOptionList
                ariaLabel="Tipo de diária"
                value={formData.billingCycle || ''}
                options={[
                  { value: 'DAILY_FREE', label: 'Diária Livre', subtitle: 'Somente Juros' },
                  { value: 'DAILY_FIXED_TERM', label: 'Prazo Fixo', subtitle: 'Parcela Fixa' },
                ]}
                onChange={(selectedValue) => {
                  const nextCycle = selectedValue as LoanBillingModality;
                  setFormData({ ...formData, billingCycle: nextCycle });
                  if (formData.startDate) {
                    const suggested = nextCycle === 'DAILY_FIXED_TERM'
                      ? addCollectionDaysUTC(formData.startDate, Math.max(1, Number(fixedDuration) || 1), collectionDaysMode)
                      : addCollectionDaysUTC(formData.startDate, 1, collectionDaysMode);
                    setManualFirstDueDate(toISODateOnlyUTC(suggested));
                  }
                }}
              />
            </div>

            {formData.billingCycle === 'DAILY_FIXED_TERM' && (
              <div className="space-y-1 animate-in fade-in">
                <label className="text-xs text-slate-300 font-medium ml-2 flex items-center gap-1"><AppIcon name="clock" size={16} /> Prazo total (dias)</label>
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
              <AppIcon name="calendar" size={18} />
              <p className="text-xs font-medium text-slate-300">Receber em</p>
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
            <label className="ml-1 text-xs font-medium text-slate-300">{isEditing ? 'Capital cadastrado' : 'Principal'}</label>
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

        {!isInstallmentFixed && <LoanTotalPreview formData={formData} setFormData={setFormData} initialLoan={initialLoan} />}

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3"><label className="text-xs text-slate-300 font-medium ml-2">Origem dos recursos</label>{MULTI_SOURCE_CREATION_ENABLED && !isEditing && <button type="button" onClick={() => setFormData((current: any) => ({ ...current, fundingAllocations: [...(current.fundingAllocations || []), { sourceId: sources.find((source) => source.id !== current.sourceId)?.id || sources[0]?.id || '', amount: '' }] }))} className="flex items-center gap-1 rounded-md border border-purple-500/30 px-2 py-1.5 text-xs font-medium text-purple-300"><Plus size={12} /> Adicionar fonte</button>}</div>
          <div className="space-y-2">
            {fundingAllocations.map((allocation: any, index: number) => <div key={`${allocation.sourceId}-${index}`} className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <SelectOptionList
                  ariaLabel={`Origem dos recursos ${index + 1}`}
                  value={index === 0 ? choiceValueFor(formData.fundingOrigin, allocation.sourceId) : (allocation.sourceId || '')}
                  placeholder="Selecione a origem"
                  triggerIcon={<AppIcon name="bank" size={20} className="shrink-0" />}
                  options={(() => {
                    const groupLabel = {
                      ACCOUNT: 'Contas',
                      CARD: 'Cartões de crédito',
                      SOURCE: 'Fontes de capital independentes',
                      LEGACY: 'Fontes com vínculo anterior',
                    } as const;
                    const tone = (amount: number | null) => amount == null || amount === 0
                      ? 'slate' as const : amount < 0 ? 'rose' as const : 'emerald' as const;
                    const money = (value: unknown) => value == null || !Number.isFinite(Number(value)) ? null : Number(value);
                    // Conta e cartão são recursos próprios: o valor do seletor leva o tipo (ACCOUNT:/CARD:), nunca o id de uma fonte.
                    const walletOptions = walletOrigins
                      .filter(origin => origin.kind === 'ACCOUNT' || origin.kind === 'CARD')
                      .sort((a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label, 'pt-BR'))
                      .map(origin => {
                        const kind = origin.kind as 'ACCOUNT' | 'CARD';
                        const selectable = isWalletOriginSelectable(origin, walletCatalog.mirroredAccountIds);
                        const available = money(origin.available);
                        const detail = { value: available == null ? 'Indisponível' : formatMoney(available), tone: tone(available) };
                        return {
                          value: encodeWalletChoice(kind, origin.origin_id),
                          label: origin.label || origin.institution || (kind === 'CARD' ? 'Cartão' : 'Conta'),
                          subtitle: walletOriginSubtitle(origin, selectable),
                          rightValue: detail.value, rightTone: detail.tone,
                          group: groupLabel[kind], disabled: !selectable,
                          icon: <BankLogo name={origin.institution || origin.label} alternateName={origin.label} customImage={origin.logo_url} size="sm" variant={kind === 'CARD' ? 'card' : 'default'} />,
                        };
                      });
                    const visibleLegacyCardIds = new Set<string>();
                    const mappedSources = [...sources]
                      .filter(source => !visibleLegacyCardIds.has(source.id))
                      // Sem grupos duplicados: a fonte que só espelha uma conta/cartão já selecionável diretamente não é listada de novo.
                      .filter(source => !walletOptions.some(option => !option.disabled && walletOrigins.some(origin => origin.source_id === source.id && encodeWalletChoice(origin.kind as 'ACCOUNT' | 'CARD', origin.origin_id) === option.value)))
                      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
                      .map(source => {
                        const linked = cardCreditBySource[source.id];
                        const linkedIdentity = linkedCardIdentityBySource[source.id] || linkedAccountIdentityBySource[source.id];
                        const legacy = Boolean(linkedCardIdentityBySource[source.id] || linkedAccountIdentityBySource[source.id]
                          || walletOrigins.some(origin => origin.kind !== 'SOURCE' && origin.source_id === source.id)
                          || source.type === 'CARD');
                        const amount = money(source.balance);
                        const detail = { value: amount == null ? 'Indisponível' : formatMoney(amount), tone: tone(amount) };
                        return {
                          value: source.id, label: source.name,
                          subtitle: legacy ? (linked?.amount != null ? 'Fonte de cartão · fluxo anterior' : 'Saldo da fonte · fluxo anterior') : 'Saldo da fonte',
                          rightValue: detail.value, rightTone: detail.tone,
                          group: legacy ? groupLabel.LEGACY : groupLabel.SOURCE,
                          icon: source.type === 'CASH' || source.type === 'CAIXA' || source.type === 'Caixa'
                            ? <AppIcon name="wallet" size={22} className="shrink-0 text-amber-300" />
                            : <BankLogo name={linkedIdentity?.institution || source.name} alternateName={linkedIdentity?.nickname || source.name} customImage={source.logo_url || null} size="sm" variant={source.type === 'CARD' ? 'card' : 'default'} />,
                        };
                      });
                    const defaultCapitalOption = {
                      value: '', label: 'Capital padrão',
                      subtitle: 'Usado quando não há uma origem escolhida',
                      rightValue: 'Saldo contábil', rightTone: 'slate' as const,
                      group: groupLabel.SOURCE,
                      icon: <AppIcon name="wallet" size={22} className="shrink-0" />,
                    };
                    return [...walletOptions, defaultCapitalOption,
                      ...mappedSources.filter(option => option.group === groupLabel.SOURCE),
                      ...mappedSources.filter(option => option.group === groupLabel.LEGACY)];
                  })()}
                  onChange={(selectedId) => {
                    const walletChoice = parseWalletChoice(selectedId);
                    if (walletChoice) {
                      const chosen = walletOrigins.find(origin => origin.kind === walletChoice.kind && origin.origin_id === walletChoice.id);
                      if (!chosen || !isWalletOriginSelectable(chosen, walletCatalog.mirroredAccountIds)) return;
                      setFormData((current: any) => ({
                        ...current,
                        sourceId: '',
                        fundingOrigin: { kind: walletChoice.kind, id: walletChoice.id, available: chosen.available },
                        fundingAllocations: [{ sourceId: '', amount: current.fundingAllocations?.[0]?.amount || '' }],
                        fundingPaymentMethod: walletChoice.kind === 'CARD' ? 'CREDIT_CARD' : 'BANK_ACCOUNT_DEBIT',
                        cardPurchaseAlreadyCharged: false, cardPurchaseChargeDate: '', cardPurchaseChargedAmount: '', cardPurchaseBankReference: '',
                        ...(walletChoice.kind === 'ACCOUNT' && current.billingCycle !== 'INSTALLMENT_FIXED' ? { fundingTotalPayable: '', fundingFeePercent: '' } : {}),
                      }));
                      return;
                    }
                    if (selectedId && !sources.some(source => source.id === selectedId)) return;
                    const pickedSource = sources.find(source => source.id === selectedId);
                    const legacySource = pickedSource ? isLegacyLinkedSource(pickedSource, {
                      cardSourceIds: new Set(Object.keys(linkedCardIdentityBySource)),
                      accountSourceIds: new Set(Object.keys(linkedAccountIdentityBySource)),
                      walletOriginSourceIds: new Set(walletOrigins.filter(origin => origin.kind !== 'SOURCE' && origin.source_id).map(origin => origin.source_id as string)),
                    }) : false;
                    const nextOrigin = originForSourceChoice(selectedId, legacySource);
                    setFormData((current: any) => {
                      const next = [...(current.fundingAllocations || fundingAllocations)];
                      next[index] = { ...next[index], sourceId: selectedId };
                      const chosen = sources.find((item) => item.id === selectedId);
                      const cardOrigin = chosen?.type === 'CARD' || chosen?.type === 'MISTO';
                      return {
                        ...current,
                        sourceId: index === 0 ? selectedId : current.sourceId,
                        fundingOrigin: index === 0 ? (nextOrigin ?? undefined) : current.fundingOrigin,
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
          {walletOriginState === 'loading' && <p role="status" className="text-xs text-slate-400">Consultando contas e cartões da Carteira…</p>}
          {walletOriginState === 'error' && <p role="alert" className="text-xs text-rose-300">Não foi possível consultar os recursos da Carteira.</p>}
          {walletOriginState === 'ready' && walletOrigins.some(origin => origin.kind !== 'SOURCE') && <p className="text-xs text-slate-400">Contas e cartões da Minha Carteira financiam o contrato diretamente, sem fonte intermediária. Saldo ou disponibilidade negativos são aceitos, com aviso na confirmação.</p>}
          {!hasMultipleSources && isCardSource && <div className="rounded-lg border border-blue-500/25 bg-blue-950/20 p-3 text-xs text-blue-100" role="status">
            <strong className="block">
              {selectedCardCredit?.amount != null
                ? (isDirectCard ? 'Disponibilidade do cartão: ' : 'Crédito disponível no cartão vinculado: ') + formatMoney(selectedCardCredit.amount)
                : selectedCardCredit?.linkCount > 1 ? 'Esta fonte tem vários vínculos. Mantenha exatamente um cartão para financiar o contrato.'
                : cardCreditStatus === 'loading' ? 'Consultando crédito do cartão…'
                  : cardCreditStatus === 'restricted' ? 'Consulta de crédito não autorizada neste perfil.'
                    : cardCreditStatus === 'error' ? 'Não foi possível consultar o crédito. Atualize os dados antes de decidir.'
                      : selectedCardCredit?.cardCount ? 'Crédito vinculado indisponível ou não confirmado.'
                        : 'Nenhum cartão da Minha Carteira vinculado a esta fonte.'}
            </strong>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
              {chargesLinkedCard
                ? (isDirectCard ? 'O total financiado será lançado no cartão escolhido e consumirá a disponibilidade; se ela ficar negativa, a operação é registrada com aviso.' : 'O total financiado será lançado no cartão vinculado e consumirá o crédito disponível após a confirmação.')
                : `Saldo operacional da fonte: ${formatMoney(selectedSource?.balance)}. O método selecionado usa o saldo da fonte; o crédito do cartão vinculado não financia este contrato.`}
            </p>
          </div>}
          {!isEditing && !hasMultipleSources && chargesLinkedCard && !isDirectCard && (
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
          {!hasMultipleSources && directOrigin?.kind === 'ACCOUNT' && <p className="ml-2 text-[10px] text-slate-500">O valor do contrato será debitado da conta escolhida, mesmo que o saldo fique negativo.</p>}
          {!hasMultipleSources && !isCardSource && !directOrigin && <p className="ml-2 text-[10px] text-slate-500">O valor do contrato será retirado desta fonte, mesmo que o saldo fique negativo.</p>}
          {hasMultipleSources && <div className={`rounded-lg border p-3 text-[10px] font-black uppercase ${Math.abs(distributedTotal - principalValue) < 0.005 ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-300' : 'border-amber-500/30 bg-amber-950/20 text-amber-300'}`}>Distribuído: R$ {distributedTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} · Capital: R$ {principalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} · {Math.abs(distributedTotal - principalValue) < 0.005 ? 'Fechado' : 'Ajuste os valores'}</div>}
        </div>

        <div className="grid grid-cols-2 items-end gap-3 sm:gap-4">
          <div className="min-w-0 space-y-1">
            <label className="flex min-h-5 items-center gap-1.5 ml-2 text-xs text-slate-300 font-medium">Data do empréstimo</label>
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
            <label className="flex min-h-5 items-center gap-1.5 ml-2 text-xs text-blue-400 font-medium"><AppIcon name="calendar" size={15} /> Vencimento (1º)</label>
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
            <label className="text-xs text-slate-300 font-medium ml-2">Multa (%)</label>
            <FinancialCalculatorInput rate type="text" step="0.1" value={formData.finePercent || ''} onChange={e => setFormData({ ...formData, finePercent: cleanNumberStr(e.target.value) })} centsEntry className="w-full bg-slate-950/50 border border-slate-800/80 rounded-lg px-5 py-4 text-white text-sm outline-none focus:border-blue-500/50 focus:ring-4 focus:ring-blue-500/10 transition-all" />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-slate-300 font-medium ml-2">Mora diária (%)</label>
            <FinancialCalculatorInput rate type="text" step="0.1" value={formData.dailyInterestPercent || ''} onChange={e => setFormData({ ...formData, dailyInterestPercent: cleanNumberStr(e.target.value) })} centsEntry className="w-full bg-slate-950/50 border border-slate-800/80 rounded-lg px-5 py-4 text-white text-sm outline-none focus:border-blue-500/50 focus:ring-4 focus:ring-blue-500/10 transition-all" />
          </div>
        </div>

        {isInstallmentFixed && (
          <div className="space-y-2 rounded-lg border border-slate-800/80 bg-slate-950/45 p-3">
            <p className="text-xs font-medium text-slate-300">Forma de lançamento</p>
            <div className="cf-seg">
              {([
                { value: 'CREDIT_CARD', label: 'Cartão de crédito', icon: 'payments' },
                { value: 'BANK_ACCOUNT_DEBIT', label: 'Débito em conta', icon: 'bank' },
              ] as const).map(({ value, label, icon }) => {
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
                    data-active={selected}
                  className="cf-seg-tab disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <AppIcon name={icon} size={20} muted={!selected} /> {label}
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
                <p className="text-xs font-medium text-slate-300">Parcelamento da compra no cartão (origem)</p>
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
                    <label className="ml-1 text-xs font-medium text-slate-300">Parcelas na fatura do cartão</label>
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
                <label className="ml-1 text-xs font-medium text-slate-300">Número de parcelas</label>
                <input type="number" min="1" value={formData.fundingInstallmentsCount || ''} onChange={e => setFormData((current: any) => {
                  const mode = (current.fundingCalculationMode || 'TOTAL') as FundingCalculationMode;
                  return synchronizeFundingValues(current, mode, getFundingSourceValue(current, mode), { fundingInstallmentsCount: e.target.value });
                })} className={strongInputClass} />
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
                <p className="text-xs font-medium text-slate-300">Valor por parcela</p>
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
                  ? <div><label className="ml-1 text-xs font-medium text-slate-300">Taxa do cartão (% a.m.)</label><FinancialCalculatorInput rate type="text" min="0" step="0.01" value={formData.fundingMonthlyRate || ''} onChange={e => { const value = cleanNumberStr(e.target.value); setFormData((current: any) => synchronizeFundingValues(current, 'RATE', value)); }} centsEntry className={strongInputClass} /></div>
                  : formData.fundingCalculationMode === 'INSTALLMENT'
                    ? <div><label className="ml-1 text-xs font-medium text-slate-300">Valor da parcela do cartão</label><FinancialCalculatorInput type="text" min="0.01" step="0.01" value={formData.fundingInstallmentValue || ''} onChange={e => { const value = cleanNumberStr(e.target.value); setFormData((current: any) => synchronizeFundingValues(current, 'INSTALLMENT', value)); }} centsEntry className={strongInputClass} /></div>
                    : <div><label className="ml-1 text-xs font-medium text-slate-300">Total cobrado pelo cartão</label><FinancialCalculatorInput type="text" min="0" step="0.01" value={formData.fundingTotalPayable || ''} onChange={e => { const value = cleanNumberStr(e.target.value); setFormData((current: any) => synchronizeFundingValues(current, 'TOTAL', value)); }} centsEntry className={strongInputClass} /></div>}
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
              <AppIcon name={fundingPaymentMethod === 'BANK_ACCOUNT_DEBIT' ? 'bank' : 'payments'} size={22} />
              <span className="text-sm font-semibold text-slate-100">Condições do parcelamento</span>
            </div>

            {isInstallmentFixed ? (
              <div className="space-y-5">
                {fundingPaymentMethod === 'CREDIT_CARD' && (
                  <>
                    <div className="cf-seg">
                      {(['TOTAL', 'INSTALLMENT', 'RATE'] as FundingCalculationMode[]).map((mode) => <button key={mode} type="button" onClick={() => setFormData((current: any) => {
                        const currentMode = (current.fundingCalculationMode || 'TOTAL') as FundingCalculationMode;
                        const synchronized = synchronizeFundingValues(current, currentMode, getFundingSourceValue(current, currentMode));
                        return { ...synchronized, fundingCalculationMode: mode };
                      })} data-active={formData.fundingCalculationMode === mode} className="cf-seg-tab">{mode === 'TOTAL' ? 'Valor final' : mode === 'INSTALLMENT' ? 'Parcela' : 'Taxa mensal'}</button>)}
                    </div>

                    <div className="space-y-1.5 rounded-lg border border-slate-800/80 bg-slate-900/45 p-2.5">
                      <p className="text-xs font-medium text-slate-400">Ajuste dos juros do cartão no empréstimo</p>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <button
                          type="button"
                          aria-pressed={!formData.fundingOperatorAbsorbsInterest}
                          onClick={() => setFormData((current: any) => ({ ...current, fundingOperatorAbsorbsInterest: false }))}
                          className={`flex flex-col items-start rounded-md border px-3 py-2 text-left transition-all ${!formData.fundingOperatorAbsorbsInterest ? 'border-rose-500/50 bg-rose-500/15 text-white' : 'border-slate-800 bg-slate-950/50 text-slate-400 hover:text-slate-200'}`}
                        >
                          <span className="text-xs font-medium">Repassar juros do cartão ao cliente</span>
                          <span className="mt-0.5 text-[8px] leading-tight text-slate-300">Sua margem (%) incide sobre a parcela já com a taxa do cartão.</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={formData.fundingOperatorAbsorbsInterest === true}
                          onClick={() => setFormData((current: any) => ({ ...current, fundingOperatorAbsorbsInterest: true }))}
                          className={`flex flex-col items-start rounded-md border px-3 py-2 text-left transition-all ${formData.fundingOperatorAbsorbsInterest === true ? 'border-purple-500/50 bg-purple-500/15 text-white' : 'border-slate-800 bg-slate-950/50 text-slate-400 hover:text-slate-200'}`}
                        >
                          <span className="text-xs font-medium">Absorver juros do cartão no lucro</span>
                          <span className="mt-0.5 text-[8px] leading-tight text-slate-300">Sua margem (%) incide apenas sobre o principal emprestado.</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                  <div><label className="text-xs text-slate-300 font-medium ml-2">Quantidade de parcelas</label><input type="number" min="1" value={formData.fundingInstallmentsCount || ''} onChange={e => setFormData((current: any) => {
                    const mode = (current.fundingCalculationMode || 'TOTAL') as FundingCalculationMode;
                    return synchronizeFundingValues(current, mode, getFundingSourceValue(current, mode), { fundingInstallmentsCount: e.target.value });
                  })} className={strongInputClass} /></div>
                  {fundingPaymentMethod === 'CREDIT_CARD' && (formData.fundingCalculationMode === 'RATE' ? <div><label className="text-xs text-slate-300 font-medium ml-2">Taxa do cartão (% a.m.)</label><FinancialCalculatorInput rate type="text" step="0.01" value={formData.fundingMonthlyRate || ''} onChange={e => { const value = cleanNumberStr(e.target.value); setFormData((current: any) => synchronizeFundingValues(current, 'RATE', value)); }} centsEntry className={strongInputClass} /></div> : formData.fundingCalculationMode === 'INSTALLMENT' ? <div><label className="text-xs text-slate-300 font-medium ml-2">Valor da parcela do cartão</label><FinancialCalculatorInput type="text" min="0.01" step="0.01" value={formData.fundingInstallmentValue || ''} onChange={e => { const value = cleanNumberStr(e.target.value); setFormData((current: any) => synchronizeFundingValues(current, 'INSTALLMENT', value)); }} centsEntry className={strongInputClass} /></div> : <div><label className="text-xs text-slate-300 font-medium ml-2">Total cobrado pelo cartão</label><FinancialCalculatorInput type="text" step="0.01" value={formData.fundingTotalPayable || ''} onChange={e => { const value = cleanNumberStr(e.target.value); setFormData((current: any) => synchronizeFundingValues(current, 'TOTAL', value)); }} centsEntry className={strongInputClass} /></div>)}
                  <div><label className="text-xs text-slate-300 font-medium ml-2">Juros do cliente (%)</label><FinancialCalculatorInput rate type="text" min="0" step="0.01" value={formData.customerMarginPercent || ''} onChange={e => setFormData({ ...formData, customerMarginPercent: cleanNumberStr(e.target.value) })} centsEntry className={strongInputClass} /></div>
                  <div>
                    <label className="text-xs text-emerald-400 font-medium ml-2">Definir parcela do cliente (R$)</label>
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
                      <p className="text-xs font-medium text-slate-300">Parcela cliente</p>
                      <p className="mt-1 font-black text-emerald-400 tabular-nums">{formatMoney(fixedInstallmentDisplay.customerInstallment)}</p>
                    </div>
                    <div className="min-w-0 border-l border-slate-800 pl-3">
                      <p className="text-xs font-medium text-slate-300">Total cliente</p>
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
