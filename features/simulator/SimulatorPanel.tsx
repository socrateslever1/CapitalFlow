import { AppIcon } from '../../components/icons/AppIcons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PaymentDateComparison } from './PaymentDateComparison';
import { useNumericDraft } from './useNumericDraft';
import { normalizeNumericDraft } from './numericDraft';
import { inspectSimulatorSchedule, resolveReversePrincipal, isLegacySimulatorModality, toCents, projectSimulatorBalance } from './simulatorIntegrity';
import { addCivilDays, civilDaysBetween, resolveMonthlyNegotiatedTerm, formatSimulatorPercent } from './dateProjection';
import { businessDateInManaus } from '../../utils/businessDate';
import { formatBRDate, toISODateOnlyUTC, addDaysUTC } from '../../utils/dateHelpers';
import { deriveFundingValues } from '../../domain/finance/installmentFunding';
import { quoteFixedInstallmentTerms } from '../../domain/finance/modalities/installmentFixed';
import { ChevronDown, Loader2, ArrowRightLeft, ArrowRight, CalendarDays, CalendarRange, CalendarClock, ListChecks, Wallet, SlidersHorizontal } from 'lucide-react';
import { Calendar as CalendarIcon, CheckCircle2, Clock3, Coins, Percent, UserRound } from '../../components/icons/brandIcons';
import { formatMoney } from '../../utils/formatters';
import { modalityRegistry } from '../../domain/finance/modalities/registry';
import { mapFormToLoan, type LoanFormState } from '../loans/domain/loanForm.mapper';
import { LoanBillingModality, type CollectionDaysMode, type Loan } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { SelectOptionList, type SelectOptionItem } from '../../components/ui/SelectOptionList';
import { BankLogo } from '../../components/wallet/BankLogo';
import { contractsService } from '../../services/contracts.service';
import { supabase } from '../../lib/supabase';
import { safeUUID } from '../../utils/uuid';
import { advanceOriginKey, type CapitalAdvanceOrigin } from '../../domain/finance/capitalAdvanceOrigins';
import { encodeWalletChoice, parseWalletChoice, isWalletOriginSelectable, walletOriginSubtitle, projectedAvailability, type ContractFundingOrigin } from '../../domain/finance/contractFundingOrigin';

interface SimulatorPanelProps {
  onClose: () => void;
  activeUser: any;
  clients: any[];
  sources: any[];
  showToast: (msg: string, type?: 'success' | 'error') => void;
  fetchFullData: (id: string) => Promise<void>;
  isStealthMode?: boolean;
}

export const SimulatorPanel: React.FC<SimulatorPanelProps> = ({
  onClose,
  activeUser,
  clients,
  sources,
  showToast,
  fetchFullData,
  isStealthMode,
}) => {
  const [selectedClientId, setSelectedClientId] = useState('');
  const [originChoice, setOriginChoice] = useState('');
  const profileId = safeUUID(activeUser?.supervisor_id) || safeUUID(activeUser?.id);
  const [catalog, setCatalog] = useState<{ profileId: string | null; status: 'loading' | 'ready' | 'error'; rows: CapitalAdvanceOrigin[]; mirrored: ReadonlySet<string> | null }>({profileId:null,status:'loading',rows:[],mirrored:null});
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  useEffect(() => { setSelectedClientId(''); }, [profileId]);
  const activeSourceIds = useMemo(() => new Set<string>(sources.map(source => source.id)), [sources]);
  const sourceIdsRef = useRef(activeSourceIds);
  sourceIdsRef.current = activeSourceIds;
  useEffect(() => {
    let alive = true, sequence = 0;
    setOriginChoice('');
    if (!profileId) { setCatalog({profileId:null,status:'error',rows:[],mirrored:null}); return; }
    const load = async () => {
      const request = ++sequence;
      setCatalog({profileId,status:'loading',rows:[],mirrored:null});
      try {
        const [rows, mirrors] = await Promise.all([
          contractsService.listAporteOrigins(profileId),
          supabase.from('personal_wallet_accounts').select('id, capital_source_id').not('capital_source_id','is',null),
        ]);
        if (!alive || sequence !== request) return;
        const unique = new Map<string, CapitalAdvanceOrigin>();
        for (const row of rows) {
          if (!safeUUID(row.origin_id) || !['ACCOUNT','CARD','SOURCE'].includes(row.kind)) continue;
          const key = advanceOriginKey(row);
          const previous = unique.get(key);
          if (!previous) unique.set(key,row);
          else if (previous.source_id !== row.source_id || previous.available !== row.available || previous.selectable !== row.selectable) unique.set(key,{...previous,available:null,selectable:false});
        }
        setCatalog({profileId,status:'ready',rows:[...unique.values()],mirrored:mirrors.error ? null : new Set((mirrors.data || []).filter(row=>sourceIdsRef.current.has(row.capital_source_id)).map(row=>row.id))});
      } catch {
        if (alive && sequence === request) setCatalog({profileId,status:'error',rows:[],mirrored:null});
      }
    };
    void load();
    window.addEventListener('capitalflow:wallet-updated',load);
    window.addEventListener('capitalflow:source-origins-updated',load);
    return () => { alive=false; window.removeEventListener('capitalflow:wallet-updated',load); window.removeEventListener('capitalflow:source-origins-updated',load); };
  }, [profileId,catalogAttempt]);
  const catalogStatus = catalog.profileId === profileId ? catalog.status : 'loading';
  const walletRows = catalogStatus === 'ready' ? catalog.rows : [];
  const walletChoice = parseWalletChoice(originChoice);
  const selectedWallet = walletChoice ? walletRows.find(row=>row.kind===walletChoice.kind && row.origin_id===walletChoice.id && isWalletOriginSelectable(row,catalog.mirrored)) : undefined;
  const selectedSourceId = originChoice && originChoice !== 'DEFAULT' && !walletChoice ? originChoice : '';
  const selectedSource = sources.find(item=>item.id===selectedSourceId && !walletRows.some(row=>row.source_id===item.id&&isWalletOriginSelectable(row,catalog.mirrored)));
  const originValid = Boolean(profileId) && (originChoice === 'DEFAULT' || (catalogStatus === 'ready' && Boolean(selectedWallet || selectedSource)));
  const [previewCard, setPreviewCard] = useState(false);
  const cardOrigin = selectedWallet?.kind === 'CARD' || selectedSource?.type === 'CARD' || selectedSource?.type === 'MISTO' || (!originChoice && previewCard);
  const cashOrigin = !cardOrigin;
  const [cardPurchaseCount, setCardPurchaseCount, cardPurchaseCountDraft, changeCardPurchaseCountDraft] = useNumericDraft('1', true);
  const [cardChargeCost, , cardChargeCostDraft, changeCardChargeCostDraft] = useNumericDraft('');
  const originOptions: SelectOptionItem[] = [
    ...walletRows.filter(row=>row.kind==='ACCOUNT'||row.kind==='CARD').sort((a,b)=>a.kind.localeCompare(b.kind)||a.label.localeCompare(b.label,'pt-BR')).map(row=>{
      const selectable=isWalletOriginSelectable(row,catalog.mirrored);
      const available=row.available;
      return {value:encodeWalletChoice(row.kind as 'ACCOUNT'|'CARD',row.origin_id),label:row.label||row.institution,group:row.kind==='CARD'?'Cartões de crédito':'Contas bancárias',subtitle:walletOriginSubtitle(row,selectable),disabled:!selectable,rightValue:available==null?'Indisponível':formatMoney(available,isStealthMode),rightTone:available==null?'slate' as const:available<0?'rose' as const:'emerald' as const,icon:<BankLogo name={row.institution} alternateName={row.label} customImage={row.logo_url} size="sm" variant={row.kind==='CARD'?'card':'default'}/>};
    }),
    {value:'DEFAULT',label:'Capital padrão',group:'Fontes de capital',subtitle:'Origem contábil padrão',icon:<Wallet size={20} className="shrink-0 text-blue-300"/>},
    ...sources.filter(source=>!walletRows.some(row=>row.source_id===source.id&&isWalletOriginSelectable(row,catalog.mirrored))).map(source=>({value:source.id,label:source.name,group:'Fontes de capital',rightValue:formatMoney(source.balance,isStealthMode),rightTone:Number(source.balance)<0?'rose' as const:'emerald' as const,icon:<BankLogo name={source.name} customImage={source.logo_url} size="sm"/>})),
  ];
  const selectOrigin = (choice:string) => {
    if (!originOptions.some(option=>option.value===choice&&!option.disabled)) return;
    setOriginChoice(choice);
    changeCardChargeCostDraft(''); setCardPurchaseCount(1);
  };
  const [selectedModality, setSelectedModality] = useState<LoanBillingModality>('MONTHLY');
  const [startDateStr, setStartDateStr] = useState(() => businessDateInManaus());
  const [principal, setPrincipal, principalDraft, changePrincipalDraft] = useNumericDraft('');
  const [interestRate, setInterestRate, interestRateDraft, changeInterestRateDraft] = useNumericDraft('30');
  const [fixedDuration, setFixedDuration] = useState('30');
  const [collectionDaysMode, setCollectionDaysMode] = useState<CollectionDaysMode>('ALL_DAYS');
  const skipWeekends = collectionDaysMode === 'SKIP_WEEKEND';
  const [manualDueDate, setManualDueDate] = useState('');
  const [dailyProjectionDate, setDailyProjectionDate] = useState('');
  const [balanceProjectionDate,setBalanceProjectionDate] = useState('');
  const [finePercent, , finePercentDraft, changeFinePercentDraft] = useNumericDraft('2');
  const [dailyInterestPercent, , dailyInterestPercentDraft, changeDailyInterestPercentDraft] = useNumericDraft('0.1');
  const supportsManualDate = selectedModality === 'MONTHLY' || selectedModality === 'DAILY_FIXED_TERM';
  const dailyReference = dailyProjectionDate || (() => { try { return addCivilDays(startDateStr,30); } catch { return ''; } })();
  const [calculationMode, setCalculationMode] = useState<'NORMAL' | 'REVERSE'>('NORMAL');
  const [targetInstallment, , targetInstallmentDraft, changeTargetInstallmentDraft] = useNumericDraft('');
  const [fundingCalculationMode, setFundingCalculationMode] = useState<'TOTAL' | 'RATE' | 'INSTALLMENT'>('TOTAL');
  const [fundingInstallmentsCount, , fundingInstallmentsCountDraft, changeFundingInstallmentsCountDraft] = useNumericDraft('10', true);
  const [customerMarginPercent, , customerMarginPercentDraft, changeCustomerMarginPercentDraft] = useNumericDraft('30');
  const [fundingTotalPayable, , fundingTotalPayableDraft, changeFundingTotalPayableDraft] = useNumericDraft('');
  const [fundingMonthlyRate, , fundingMonthlyRateDraft, changeFundingMonthlyRateDraft] = useNumericDraft('4.49');
  const [fundingInstallmentValue, , fundingInstallmentValueDraft, changeFundingInstallmentValueDraft] = useNumericDraft('');
  const [operatorAbsorbsInterest, setOperatorAbsorbsInterest] = useState(false);
  const [interestFreeInstallment, setInterestFreeInstallment] = useState(false);
  const savingRef = useRef(false);
  const pendingIssue = useRef<{ fingerprint: string; loan: Loan } | null>(null);
  const [issueUncertain, setIssueUncertain] = useState(false);
  const [issueCommitted, setIssueCommitted] = useState(false);
  const [isSavingContract, setIsSavingContract] = useState(false);

  const calculation = useMemo(() => {
    let effectivePrincipal = principal;
    try {
      const term = selectedModality === 'MONTHLY'
        ? resolveMonthlyNegotiatedTerm(startDateStr, manualDueDate, interestRate)
        : null;
      const extended = term?.extended === true;
      const contractModality: LoanBillingModality = extended ? 'DAILY_FIXED_TERM' : selectedModality;
      const contractRate = extended ? term.totalRate : interestRate;
      const contractDuration = extended ? String(term.days) : selectedModality === 'DAILY_FIXED_TERM' && manualDueDate ? String(civilDaysBetween(startDateStr,manualDueDate)) : fixedDuration;
      const contractCollectionDaysMode: CollectionDaysMode = extended || (selectedModality === 'DAILY_FIXED_TERM' && manualDueDate) ? 'ALL_DAYS' : collectionDaysMode;
      if (selectedModality==='INSTALLMENT_FIXED' && (!Number.isSafeInteger(fundingInstallmentsCount) || fundingInstallmentsCount<1 || fundingInstallmentsCount>(cardOrigin?120:1200))) throw new Error('Quantidade de parcelas inválida.');
      if (calculationMode === 'REVERSE') {
        if (selectedModality === 'INSTALLMENT_FIXED') {
          const max = !cashOrigin && fundingCalculationMode==='TOTAL' && fundingTotalPayableDraft!=='' ? fundingTotalPayable
            : !cashOrigin && fundingCalculationMode==='INSTALLMENT' ? fundingInstallmentValue*fundingInstallmentsCount : undefined;
          const quote=(capital:number)=>quoteFixedInstallmentTerms({
            principal:capital,rate:interestRate,startDate:startDateStr,fundingInstallmentsCount,
            fundingTotalPayable:cashOrigin || fundingTotalPayableDraft==='' ? capital : fundingTotalPayable,
            fundingCalculationMode:cashOrigin?'TOTAL':fundingCalculationMode,
            fundingMonthlyRate:cashOrigin?0:fundingMonthlyRate,
            fundingInstallmentValue:cashOrigin?0:fundingInstallmentValue,
            customerMarginPercent,operatorAbsorbsInterest:cashOrigin||operatorAbsorbsInterest||interestFreeInstallment,interestFreeInstallment,
          }).totalToReceive;
          effectivePrincipal=resolveReversePrincipal(targetInstallment,quote,{min:fundingInstallmentsCount/100,max});
        } else if (selectedModality === 'DAILY_FREE') {
          if (civilDaysBetween(startDateStr,dailyReference)<1) throw new Error('Data de projeção inválida');
          const daily = modalityRegistry.get('DAILY_FREE');
          const first = daily.generateInstallments({principal:1,rate:interestRate,startDate:startDateStr,initialData:{collectionDaysMode}}).installments[0];
          if (!first) throw new Error('Cronograma diário indisponível');
          effectivePrincipal = resolveReversePrincipal(targetInstallment, capital =>
            daily.calculate({principal:capital,interestRate} as Loan,
              {...first,principalRemaining:capital,scheduledPrincipal:capital,amount:capital},
              {interestRate,finePercent,dailyInterestPercent},dailyReference).total);
        } else {
          const engine = modalityRegistry.get(contractModality);
          effectivePrincipal = resolveReversePrincipal(targetInstallment, capital =>
            engine.generateInstallments({principal:capital,rate:contractRate,startDate:startDateStr,fixedDuration:contractDuration,initialData:{collectionDaysMode:contractCollectionDaysMode}}).installments.reduce((sum,row)=>sum+toCents(row.amount),0)/100);
        }
      }

      if (!Number.isFinite(contractRate) || contractRate > 1000) throw new Error('Taxa total fora do limite da simulação');
      if (!Number.isFinite(effectivePrincipal) || effectivePrincipal <= 0 || !Number.isFinite(interestRate) || interestRate < 0 || interestRate > 1000 || effectivePrincipal > 1e9 || !startDateStr || (selectedModality === 'DAILY_FIXED_TERM' && (!Number.isSafeInteger(Number(contractDuration)) || Number(contractDuration) < 1 || Number(contractDuration) > 36500)) || (selectedModality === 'INSTALLMENT_FIXED' && (!Number.isSafeInteger(fundingInstallmentsCount) || fundingInstallmentsCount < 1 || fundingInstallmentsCount > (cardOrigin ? 120 : 1200)))) throw new Error('Parâmetros inválidos');
      if (civilDaysBetween(startDateStr,startDateStr) !== 0 || [finePercent,dailyInterestPercent].some(n=>!Number.isFinite(n)||n<0||n>1000)) throw new Error('Data ou encargos inválidos');
      if (supportsManualDate && manualDueDate && civilDaysBetween(startDateStr,manualDueDate) <= 0) throw new Error('Vencimento inválido');
      effectivePrincipal = Math.round(effectivePrincipal*100)/100;
      if (effectivePrincipal<=0) throw new Error('Capital inválido');
      const effectiveFundingTotal = fundingTotalPayableDraft === '' ? effectivePrincipal : fundingTotalPayable;
      if (selectedModality === 'INSTALLMENT_FIXED' && !cashOrigin) {
        const selectedCost = fundingCalculationMode==='TOTAL' ? effectiveFundingTotal : fundingCalculationMode==='INSTALLMENT' ? fundingInstallmentValue : fundingMonthlyRate;
        if (!Number.isFinite(selectedCost) || selectedCost < 0 || (fundingCalculationMode==='TOTAL' && effectiveFundingTotal<effectivePrincipal) || (fundingCalculationMode==='INSTALLMENT' && toCents(fundingInstallmentValue*fundingInstallmentsCount)<toCents(effectivePrincipal)) || (fundingCalculationMode==='RATE' && selectedCost>1000)) throw new Error('Revise o custo da captação');
      }
      if (selectedModality==='INSTALLMENT_FIXED' && toCents(effectivePrincipal)<fundingInstallmentsCount) throw new Error('O capital é insuficiente para a quantidade de parcelas.');
      if (selectedModality === 'INSTALLMENT_FIXED' && (!Number.isFinite(customerMarginPercent) || customerMarginPercent < 0 || customerMarginPercent > 1000)) throw new Error('Margem inválida');
      const strategy = modalityRegistry.get(contractModality);
      const { installments: generated } = strategy.generateInstallments({
        principal: effectivePrincipal,
        rate: contractRate,
        startDate: startDateStr,
        fixedDuration: contractDuration,
        fundingTotalPayable: cashOrigin ? effectivePrincipal : effectiveFundingTotal,
        fundingInstallmentsCount,
        fundingMonthlyRate: cashOrigin ? 0 : fundingMonthlyRate,
        fundingCalculationMode: cashOrigin ? 'TOTAL' : fundingCalculationMode,
        customerMarginPercent,
        fundingInstallmentValue: cashOrigin ? 0 : fundingInstallmentValue,
        operatorAbsorbsInterest: cashOrigin || operatorAbsorbsInterest || interestFreeInstallment,
        interestFreeInstallment,
        initialData: { skipWeekends: contractCollectionDaysMode === 'SKIP_WEEKEND', collectionDaysMode: contractCollectionDaysMode },
      });

      const installmentList = supportsManualDate && manualDueDate ? generated.map((item,index)=>({...item,dueDate:index===0?manualDueDate:toISODateOnlyUTC(addDaysUTC(item.dueDate,civilDaysBetween(toISODateOnlyUTC(generated[0].dueDate),manualDueDate)))})) : generated;
      const schedule = inspectSimulatorSchedule(installmentList,effectivePrincipal,startDateStr);
      const projected = selectedModality==='DAILY_FREE' && installmentList[0] ? strategy.calculate({principal:effectivePrincipal,interestRate} as Loan,installmentList[0],{interestRate,finePercent,dailyInterestPercent},dailyReference) : null;
      if (projected && (civilDaysBetween(startDateStr,dailyReference)<1 || civilDaysBetween(startDateStr,dailyReference)>36500)) throw new Error('Data de projeção inválida');
      const actualTotal = projected?.total ?? schedule.total;
      if (!Number.isSafeInteger(toCents(actualTotal)) || actualTotal < effectivePrincipal) throw new Error('Total projetado fora do limite.');
      if (calculationMode==='REVERSE' && toCents(actualTotal)>toCents(targetInstallment)) throw new Error('O pagamento calculado ultrapassa o valor desejado.');
      const totalInterest = (toCents(actualTotal)-toCents(effectivePrincipal))/100;
      const dueDateStr = installmentList[installmentList.length - 1]?.dueDate || startDateStr;
      const dueDate = new Date(/^\d{4}-\d{2}-\d{2}$/.test(dueDateStr) ? `${dueDateStr}T12:00:00` : dueDateStr);
      if (!Number.isFinite(dueDate.getTime()) || !Number.isFinite(actualTotal) || !Number.isFinite(effectivePrincipal) || effectivePrincipal <= 0 || !installmentList.length || installmentList.some(item => !Number.isFinite(item.amount) || item.amount < 0)) throw new Error('Simulação inválida');

      return {
        installmentList,
        scheduledTotal: schedule.total,
        effectiveFundingTotal,
        error: '',
        total: actualTotal,
        principal: effectivePrincipal,
        interest: totalInterest,
        cet: effectivePrincipal > 0 ? (totalInterest / effectivePrincipal) * 100 : 0,
        monthlyRate: interestRate,
        contractModality, contractRate, contractDuration, contractCollectionDaysMode,
        extensionDays: extended ? term.days - 30 : 0,
        baseInterest: extended ? Math.round(effectivePrincipal * interestRate) / 100 : totalInterest,
        dueDate,
        valid: true,
        installmentValue: installmentList[0]?.amount || 0,
      };
    } catch (error) {
      return {
        installmentList: [],
        scheduledTotal: 0,
        effectiveFundingTotal: 0,
        error: error instanceof Error ? error.message : 'Simulação inválida.',
        total: 0,
        principal: effectivePrincipal,
        interest: 0,
        cet: 0,
        monthlyRate: 0,
        contractModality: selectedModality, contractRate: 0, contractDuration: fixedDuration, contractCollectionDaysMode: collectionDaysMode,
        extensionDays: 0, baseInterest: 0,
        dueDate: new Date(),
        valid: false,
        installmentValue: 0,
      };
    }
  }, [
    selectedModality,
    principal,
    interestRate,
    startDateStr,
    fixedDuration,
    fundingTotalPayable, fundingTotalPayableDraft,
    fundingInstallmentsCount,
    fundingMonthlyRate,
    fundingCalculationMode,
    customerMarginPercent,
    skipWeekends,
    calculationMode,
    targetInstallment, collectionDaysMode, manualDueDate, supportsManualDate, dailyReference, finePercent, dailyInterestPercent, fundingInstallmentValue, operatorAbsorbsInterest, interestFreeInstallment, cashOrigin, cardOrigin,
  ]);

  const handleCreateContract = async () => {
    if (!calculation.valid) return showToast('Revise os parâmetros da simulação.', 'error');
    if (!activeUser) return showToast('Você precisa estar logado para criar um contrato.', 'error');
    if (!selectedClient || !safeUUID(selectedClient.id) || !String(selectedClient.name || '').trim()) return showToast('Selecione um cliente para criar o contrato.', 'error');
    if (!originValid) return showToast('Selecione uma conta, cartão ou fonte disponível.', 'error');
    if (!cardTermsValid) return showToast('Revise o custo e o parcelamento do cartão.', 'error');

    if (isLegacySimulatorModality(selectedModality)) return showToast('Modalidade disponível apenas para simulação de contratos legados.', 'error');
    if (savingRef.current || issueCommitted) return;
    savingRef.current = true;
    setIsSavingContract(true);
    let committed = false;
    try {
      const fundingOrigin: ContractFundingOrigin | undefined = selectedWallet
        ? {kind:selectedWallet.kind as 'ACCOUNT'|'CARD',id:selectedWallet.origin_id}
        : originChoice==='DEFAULT' ? {kind:'DEFAULT'} : undefined;
      // Source-based issuance retains the existing legacy-safe path. Direct wallet resources use V2.
      const available = selectedWallet?.available ?? (selectedSource && Number.isFinite(Number(selectedSource.balance)) ? Number(selectedSource.balance) : null);
      const projected = projectedAvailability(available,cardOrigin ? actualFundingTotal : calculation.principal);
      if (projected != null && projected < 0 && !window.confirm('A disponibilidade da origem ficará negativa. O registro é contábil e não autoriza crédito bancário. Deseja continuar?')) return;
      const client = clients.find((item) => item.id === selectedClientId);
      const formState: LoanFormState = {
        clientId: selectedClientId,
        debtorName: client?.name || '',
        debtorPhone: client?.phone || '',
        debtorDocument: client?.document || '',
        debtorAddress: client?.address || '',
        sourceId: selectedSourceId,
        fundingOrigin,
        preferredPaymentMethod: 'PIX',
        pixKey: activeUser?.pixKey || '',
        principal: String(calculation.principal),
        interestRate: String(selectedModality === 'INSTALLMENT_FIXED' ? (interestFreeInstallment ? 0 : customerMarginPercent) : calculation.contractRate),
        finePercent: String(finePercent),
        dailyInterestPercent: String(dailyInterestPercent),
        billingCycle: calculation.contractModality,
        notes: calculation.extensionDays > 0 ? `Gerado via Simulador Financeiro. Prazo negociado: 30 dias + ${calculation.extensionDays} dias; taxa-base de ${formatSimulatorPercent(interestRate)} por 30 dias; juros simples proporcionais.` : 'Gerado via Simulador Financeiro',
        guaranteeDescription: '',
        startDate: startDateStr,
        skipWeekends: calculation.contractCollectionDaysMode === 'SKIP_WEEKEND',
        collectionDaysMode: calculation.contractCollectionDaysMode,
        fundingPaymentMethod: cardOrigin ? 'CREDIT_CARD' : 'BANK_ACCOUNT_DEBIT',
        cardOriginInstallmentMode: cardOrigin && actualCardCount > 1 ? 'INSTALLMENTS' : 'SINGLE',
        cardPurchaseInstallmentsCount: String(actualCardCount),
        fundingInstallmentValue: String(cashOrigin ? 0 : fundingInstallmentValue),
        fundingOperatorAbsorbsInterest: cashOrigin || operatorAbsorbsInterest,
        interestFreeInstallment: selectedModality === 'INSTALLMENT_FIXED' && interestFreeInstallment,
        fundingTotalPayable:
          selectedModality === 'INSTALLMENT_FIXED' ? (cashOrigin ? String(calculation.principal) : fundingCalculationMode === 'TOTAL' ? String(calculation.effectiveFundingTotal) : undefined) : cardOrigin ? String(actualFundingTotal) : undefined,
        fundingProvider: selectedWallet?.label || selectedSource?.name || undefined,
        fundingCalculationMode:
          selectedModality === 'INSTALLMENT_FIXED' ? (cashOrigin ? 'TOTAL' : fundingCalculationMode) : undefined,
        fundingInstallmentsCount:
          selectedModality === 'INSTALLMENT_FIXED' ? String(fundingInstallmentsCount) : undefined,
        fundingMonthlyRate:
          selectedModality === 'INSTALLMENT_FIXED' ? String(cashOrigin ? 0 : fundingMonthlyRate) : undefined,
        customerMarginPercent:
          selectedModality === 'INSTALLMENT_FIXED' ? String(customerMarginPercent) : undefined,
      };

      const candidate = mapFormToLoan(
        formState,
        calculation.contractDuration,
        null,
        [],
        [],
        [],
        profileId || '',
        supportsManualDate ? manualDueDate || undefined : undefined,
      );

      const cents = toCents;
      const scheduleMatches = cents(candidate.totalToReceive) === cents(calculation.scheduledTotal) && candidate.installments.length === calculation.installmentList.length &&
        candidate.installments.every((row,index)=>{
          const expected = calculation.installmentList[index];
          return toISODateOnlyUTC(row.dueDate) === toISODateOnlyUTC(expected.dueDate) &&
            cents(row.amount) === cents(expected.amount) &&
            cents(Number(row.scheduledPrincipal)) === cents(Number(expected.scheduledPrincipal)) &&
            cents(Number(row.scheduledInterest)) === cents(Number(expected.scheduledInterest));
        });
      if (!scheduleMatches) throw new Error('O cronograma do contrato difere da simulação.');
      if (cardOrigin && cents(candidate.fundingTotalPayable ?? 0) !== cents(actualFundingTotal)) throw new Error('O custo da origem difere da simulação.');
      const fingerprint = JSON.stringify([profileId,formState,calculation.contractDuration,calculation.installmentList.map(row=>[row.dueDate,row.amount,row.scheduledPrincipal,row.scheduledInterest])]);
      if (pendingIssue.current && pendingIssue.current.fingerprint !== fingerprint) throw new Error('Há uma emissão sem confirmação. Confira os contratos antes de iniciar outra.');
      const loanPayload = pendingIssue.current?.loan ?? candidate;
      pendingIssue.current = {fingerprint,loan:loanPayload};
      await contractsService.saveLoan(loanPayload, activeUser, sources, null);
      committed = true;
      setIssueCommitted(true);
      setIssueUncertain(false);
      showToast('Contrato criado com sucesso!', 'success');
      try { await fetchFullData(activeUser.id); } catch { showToast('Contrato registrado. Atualize o painel para consultar.', 'success'); }
      onClose();
    } catch (error: any) {
      console.error('Falha ao criar contrato', error);
      if (committed) return;
      if (pendingIssue.current) setIssueUncertain(true);
      showToast(pendingIssue.current ? 'Não foi possível confirmar a emissão. Confira seus contratos; repetir os mesmos dados reutiliza o identificador.' : error instanceof Error ? error.message : 'Não foi possível concluir a operação.', 'error');
    } finally {
      savingRef.current = false;
      setIsSavingContract(false);
    }
  };

  const inputClass =
    'w-full min-w-0 h-11 rounded-lg border border-slate-700 bg-slate-950 px-3 text-base font-medium text-white outline-none focus-visible:border-blue-400 focus-visible:ring-2 focus-visible:ring-blue-400/30';
  const labelClass = 'mb-1.5 block text-xs font-medium text-slate-300';
  const selectedClient = clients.find((item) => item.id === selectedClientId);
  const installmentCount = calculation.installmentList.length;
  const rateLabel = selectedModality==='WEEKLY'?'Taxa (%) por semana':selectedModality==='BIWEEKLY'?'Taxa (%) por quinzena':selectedModality==='DAILY_FIXED_TERM'?'Taxa (%) pelo prazo total':'Taxa (%) por 30 dias';
  const funding = selectedModality==='INSTALLMENT_FIXED' && calculation.valid
    ? deriveFundingValues(calculation.principal,fundingInstallmentsCount,cashOrigin?'TOTAL':fundingCalculationMode,cashOrigin?calculation.principal:fundingCalculationMode==='TOTAL'?calculation.effectiveFundingTotal:fundingCalculationMode==='INSTALLMENT'?fundingInstallmentValue:fundingMonthlyRate) : null;
  const actualCardCount = cardOrigin ? (selectedModality==='INSTALLMENT_FIXED' ? fundingInstallmentsCount : cardPurchaseCount) : 1;
  const actualFundingTotal = funding?.total ?? Math.round((calculation.principal+(cardOrigin?cardChargeCost:0))*100)/100;
  const cardTermsValid = !cardOrigin || (Number.isSafeInteger(actualCardCount)&&actualCardCount>=1&&actualCardCount<=120&&Number.isFinite(actualFundingTotal)&&actualFundingTotal>=calculation.principal&&actualFundingTotal<=999999999999.99&&Number.isFinite(cardChargeCost)&&cardChargeCost>=0);
  const reverseDifference = calculationMode === 'REVERSE' && calculation.valid ? (toCents(targetInstallment)-toCents(calculation.total))/100 : 0;
  const remainingAvailability = selectedWallet && calculation.valid && cardTermsValid ? projectedAvailability(selectedWallet.available,cardOrigin?actualFundingTotal:calculation.principal) : null;

  const summaryRows = [
    ['Capital liberado',formatMoney(calculation.principal,isStealthMode)],
    ...(calculation.extensionDays > 0 ? [['Juros dos 30 dias',formatMoney(calculation.baseInterest,isStealthMode)], [`Juros dos ${calculation.extensionDays} dias adicionais`,formatMoney(Math.max(0,calculation.interest-calculation.baseInterest),isStealthMode)]] : []),
    ['Juros totais',formatMoney(calculation.interest,isStealthMode)],
    ...(selectedModality === 'INSTALLMENT_FIXED' ? [['Primeira parcela',formatMoney(calculation.installmentValue,isStealthMode)]] : []),
    ...((funding || cardOrigin) ? [['Custo da captação',formatMoney(actualFundingTotal-calculation.principal,isStealthMode)],['Resultado após custo',formatMoney(calculation.total-actualFundingTotal,isStealthMode)]] : []),
  ];
  const lastDue = calculation.installmentList[calculation.installmentList.length-1]?.dueDate;
  const lateProjection = useMemo(() => {
    if (!calculation.valid || !balanceProjectionDate || selectedModality==='DAILY_FREE') return null;
    try { return projectSimulatorBalance(calculation.contractModality,calculation.installmentList,calculation.principal,{interestRate:calculation.contractRate,finePercent,dailyInterestPercent},startDateStr,balanceProjectionDate,selectedModality==='INSTALLMENT_FIXED'&&interestFreeInstallment); }
    catch { return null; }
  },[calculation,balanceProjectionDate,selectedModality,finePercent,dailyInterestPercent,startDateStr,interestFreeInstallment]);
  const [showDateComparison,setShowDateComparison] = useState(false);
  return (
    <div className="pb-28 font-sans">
      <PageHeader iconClassName="border-slate-700/70 bg-slate-900 shadow-black/30"
        icon={<AppIcon name="simulator" size={28} />}
        title="Simulador financeiro"
        subtitle="Calcule e compare condições de crédito"
      />

      <div className="grid gap-4 min-w-0 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-start">
        <section className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/40 p-3 sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-100"><SlidersHorizontal size={18} /> Condições do empréstimo</h2>

          {(
            <div className="mb-4">
              <p className={labelClass}>Tipo de simulação</p>
              <div className="grid grid-cols-2 gap-2">
                {(['NORMAL', 'REVERSE'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={calculationMode === mode}
                    onClick={() => setCalculationMode(mode)}
                    className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-2 text-xs font-semibold transition ${
                      calculationMode === mode
                        ? 'border-blue-400/60 bg-blue-500/15 text-blue-200'
                        : 'border-slate-800 bg-slate-950 text-slate-300'
                    }`}
                  >
                    {mode === 'NORMAL' ? <ArrowRight size={17} /> : <ArrowRightLeft size={17} />}
                    {mode === 'NORMAL' ? 'Normal' : 'Reversa'}
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className={labelClass}>Modalidade do empréstimo</p>
          <div className="mb-4 grid grid-cols-2 gap-2">
            {[
              { value: 'MONTHLY', label: 'Mensal', Icon: CalendarDays, description: 'Cobrança mensal' },
              { value: 'INSTALLMENT_FIXED', label: 'Parcelado', Icon: ListChecks, description: 'Parcelas programadas' },
              { value: 'DAILY_FREE', label: 'Diário livre', Icon: CalendarRange, description: 'Cobrança diária' },
              { value: 'DAILY_FIXED_TERM', label: 'Prazo fixo', Icon: CalendarClock, description: 'Duração definida' },
              { value: 'WEEKLY', label: 'Semanal', Icon: CalendarDays, description: 'Ciclo de 7 dias' },
              { value: 'BIWEEKLY', label: 'Quinzenal', Icon: CalendarRange, description: 'Ciclo de 15 dias' },
              { value: 'DAILY_30_INTEREST', label: 'Ciclo 30 · saldo total', Icon: Clock3, description: 'Encargos sobre capital e juros' },
              { value: 'DAILY_30_CAPITAL', label: 'Ciclo 30 · capital', Icon: Coins, description: 'Encargos somente sobre capital' },
            ].map(({value, label, Icon, description}) => (
              <button
                key={value}
                type="button"
                aria-pressed={selectedModality === value} title={description}
                onClick={() => {
                  setSelectedModality(value as LoanBillingModality);
                  setManualDueDate('');
                  setBalanceProjectionDate('');
                }}
                className={`flex min-h-11 min-w-0 touch-manipulation items-center gap-2 rounded-lg border px-2 py-2 text-left active:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400 ${
                  selectedModality === value
                    ? 'border-blue-400/60 bg-blue-500/15 text-blue-200'
                    : 'border-slate-800 bg-slate-950 text-slate-300'
                }`}
              >
                <Icon size={17} className="shrink-0" />
                <span className="min-w-0 text-xs font-semibold leading-snug">{label}</span>
              </button>
            ))}
          </div>

          <div className="space-y-3">
            <div>
              <label className={labelClass}>Data do contrato</label>
              <div className="relative">
                <CalendarIcon className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-blue-500" size={17} />
                <input
                  type="date"
                  value={startDateStr}
                  onChange={(event) => setStartDateStr(event.target.value)}
                  className={`${inputClass} pl-11`}
                />
              </div>
            </div>

            {selectedModality !== 'INSTALLMENT_FIXED' ? (
              <>
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label className={labelClass}>
                      {calculationMode === 'REVERSE' ? ('Pagamento desejado (R$)') : 'Valor do capital (R$)'}
                    </label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-blue-500">R$</span>
                      <input
                        type="text" inputMode="decimal"
                        placeholder="Informe o valor" value={calculationMode === 'REVERSE' ? targetInstallmentDraft : principalDraft}
                        onChange={(event) => {
                          calculationMode === 'REVERSE' ? changeTargetInstallmentDraft(event.target.value) : changePrincipalDraft(event.target.value);
                        }}
                        className={`${inputClass} pl-11 text-base`}
                      />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <label className={labelClass}>
                      {rateLabel}
                    </label>
                    <div className="relative">
                      <Percent className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-blue-500" size={16} />
                      <input
                        type="text" inputMode="decimal"
                        value={interestRateDraft}
                        onChange={(event) => changeInterestRateDraft(event.target.value)}
                        className={`${inputClass} pl-10 text-base`}
                      />
                    </div>
                  </div>
                </div>

                {calculationMode === 'REVERSE' && (
                  <div>
                    <label className={labelClass}>Capital que pode ser liberado</label>
                    <div className="rounded-lg border border-blue-500/20 bg-blue-500/5 px-4 py-3 text-base font-semibold text-blue-400">
                      {calculation.valid ? formatMoney(calculation.principal, isStealthMode) : '—'}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className={labelClass}>{calculationMode === 'REVERSE' ? 'Pagamento total desejado (R$)' : 'Valor do capital (R$)'}</label>
                  <input
                    type="text" inputMode="decimal"
                    placeholder="Informe o valor" value={calculationMode === 'REVERSE' ? targetInstallmentDraft : principalDraft}
                    onChange={(event) => calculationMode === 'REVERSE' ? changeTargetInstallmentDraft(event.target.value) : changePrincipalDraft(event.target.value)}
                    className={inputClass}
                  />
                </div>
                {!originChoice && <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={previewCard} onChange={e=>setPreviewCard(e.target.checked)}/> Simular captação por cartão</label>}
                <div className="grid grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className={labelClass}>Margem do cliente (%)</label>
                    <input
                      type="text" inputMode="decimal"
                      value={interestFreeInstallment ? '0' : customerMarginPercentDraft} disabled={interestFreeInstallment}
                      onChange={(event) => changeCustomerMarginPercentDraft(event.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div className="min-w-0">
                    <label className={labelClass}>{cashOrigin?'Parcelas do cliente':'Parcelas do banco e do cliente'}</label>
                    <input
                      type="text" inputMode="numeric"
                      value={fundingInstallmentsCountDraft}
                      onChange={(event) => changeFundingInstallmentsCountDraft(event.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>
                {!cashOrigin && <>
                <div className="grid grid-cols-2 gap-2">
                  {(['TOTAL', 'INSTALLMENT', 'RATE'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={fundingCalculationMode === mode}
                      onClick={() => setFundingCalculationMode(mode)}
                      className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border text-xs font-semibold ${
                        fundingCalculationMode === mode
                          ? 'border-blue-400/60 bg-blue-500/15 text-blue-200'
                          : 'border-slate-800 bg-slate-950 text-slate-300'
                      }`}
                    >
                      {mode === 'TOTAL' ? <Wallet size={16} /> : <Percent size={16} />}
                      {mode === 'TOTAL' ? 'Valor final' : mode === 'INSTALLMENT' ? 'Valor da parcela' : 'Taxa mensal'}
                    </button>
                  ))}
                </div>
                {fundingCalculationMode === 'RATE' ? (
                  <div>
                    <label className={labelClass}>Juros do banco (% ao mês)</label>
                    <input
                      type="text" inputMode="decimal"
                      value={fundingMonthlyRateDraft}
                      onChange={(event) => changeFundingMonthlyRateDraft(event.target.value)}
                      className={inputClass}
                    />
                  </div>
                ) : fundingCalculationMode === 'INSTALLMENT' ? (
                  <div><label className={labelClass}>Valor de cada parcela do banco</label><input type="text" inputMode="decimal" step="0.01" value={fundingInstallmentValueDraft} onChange={e=>changeFundingInstallmentValueDraft(e.target.value)} className={inputClass}/></div>
                ) : (
                  <div>
                    <label className={labelClass}>Total a pagar ao banco</label>
                    <input
                      type="text" inputMode="decimal"
                      placeholder="Sem custo adicional" value={fundingTotalPayableDraft}
                      onChange={(event) => changeFundingTotalPayableDraft(event.target.value)}
                      className={inputClass}
                    />
                  </div>
                )}
                <label className="flex gap-2 text-xs text-slate-300"><input type="checkbox" checked={operatorAbsorbsInterest} onChange={e=>setOperatorAbsorbsInterest(e.target.checked)}/> Operador absorve juros do banco</label>
                </>}
                <label className="flex gap-2 text-xs text-slate-300"><input type="checkbox" checked={interestFreeInstallment} onChange={e=>setInterestFreeInstallment(e.target.checked)}/> Cliente paga sem juros</label>
              </div>
            )}
            {selectedModality !== 'DAILY_FREE' && <details className="rounded-lg border border-slate-800 px-3 py-2"><summary className="flex min-h-10 cursor-pointer items-center text-sm font-medium text-slate-300">Encargos por atraso</summary><div className="grid grid-cols-2 gap-2 pb-2"><label className={labelClass}>Multa (%)<input className={inputClass} type="text" inputMode="decimal" step="0.01" value={finePercentDraft} onChange={e=>changeFinePercentDraft(e.target.value)}/></label><label className={labelClass}>Mora diária (%)<input className={inputClass} type="text" inputMode="decimal" step="0.01" value={dailyInterestPercentDraft} onChange={e=>changeDailyInterestPercentDraft(e.target.value)}/></label></div></details>}
            {supportsManualDate && <label className="block"><span className={labelClass}>Vencimento negociado (opcional)</span><input type="date" value={manualDueDate} onChange={e=>setManualDueDate(e.target.value)} className={inputClass}/><span className="mt-1 block text-xs text-slate-400">{selectedModality === 'MONTHLY' ? 'Após 30 dias, os juros são proporcionais aos dias adicionais. Para negociar taxa fixa ou adicional diferente, use Comparar outra data.' : 'A data escolhida prevalece sobre os dias de cobrança. A taxa informada é a taxa total do prazo.'}</span></label>}
            {selectedModality==='DAILY_FREE' && <label className="block"><span className={labelClass}>Data estimada de pagamento</span><input type="date" value={dailyReference} onChange={e=>setDailyProjectionDate(e.target.value)} className={inputClass}/><span className="mt-1 block text-xs text-slate-400">Projeção pelo motor de diária livre; não altera o primeiro vencimento.</span></label>}

            {selectedModality === 'DAILY_FIXED_TERM' && !manualDueDate && (
              <div>
                <label className={labelClass}>Prazo total (dias)</label>
                <input
                  type="text" inputMode="numeric"
                  value={fixedDuration}
                  onChange={(event) => setFixedDuration(previous => normalizeNumericDraft(event.target.value, previous, true))}
                  className={inputClass}
                />
              </div>
            )}

            {(selectedModality === 'DAILY_FREE' || (selectedModality === 'DAILY_FIXED_TERM' && !manualDueDate) || selectedModality==='WEEKLY') && (
              <label className="block"><span className={labelClass}>Dias de cobrança</span><SelectOptionList ariaLabel="Dias de cobrança" value={collectionDaysMode} options={[{value:"ALL_DAYS",label:"Todos os dias"},{value:"SKIP_SUNDAY",label:"Exceto domingo"},{value:"SKIP_WEEKEND",label:"Exceto sábado e domingo"}]} onChange={value=>setCollectionDaysMode(value as CollectionDaysMode)}/></label>
            )}
          </div>
        </section>

        <section className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/40 p-4 sm:p-5">
          <h2 className="text-base font-semibold text-slate-100">Resultado da simulação</h2>
          {!calculation.valid ? <p role="alert" className="mt-3 text-sm text-amber-300">{calculation.error || 'Revise os valores e as datas.'}</p> : <>
            <div className="mt-4" aria-live="polite">
              <p className="text-sm text-slate-400">{selectedModality === 'DAILY_FREE' ? 'Total projetado' : 'Total a receber'}</p>
              <p className="mt-1 break-words text-3xl font-bold tracking-tight text-white tabular-nums">{formatMoney(calculation.total,isStealthMode)}</p>
            </div>
            <dl className="mt-4 divide-y divide-slate-800 border-t border-slate-800">
              {summaryRows.map(([label,value])=><div key={label} className="flex items-baseline justify-between gap-3 py-2.5 text-sm"><dt className="text-slate-400">{label}</dt><dd className="text-right font-medium tabular-nums text-slate-100">{value}</dd></div>)}
              <div className="flex items-baseline justify-between gap-3 py-2.5 text-sm"><dt className="text-slate-400">Juros sobre o capital</dt><dd className="font-medium tabular-nums text-slate-100">{formatSimulatorPercent(calculation.cet)}</dd></div>
              <div className="flex items-baseline justify-between gap-3 py-2.5 text-sm"><dt className="text-slate-400">{selectedModality === 'DAILY_FREE' ? 'Primeira cobrança' : 'Vencimento final'}</dt><dd className="font-medium tabular-nums text-slate-100">{lastDue?formatBRDate(lastDue):'—'}</dd></div>
              <div className="flex items-baseline justify-between gap-3 py-2.5 text-sm"><dt className="text-slate-400">Prazo</dt><dd className="font-medium text-slate-100">{selectedModality === 'INSTALLMENT_FIXED' ? installmentCount+' parcelas' : lastDue?civilDaysBetween(startDateStr,toISODateOnlyUTC(lastDue))+' dias corridos':'—'}</dd></div>
            </dl>
            {reverseDifference > 0 && <p className="mt-2 text-xs text-slate-400">Diferença por arredondamento: {formatMoney(reverseDifference,isStealthMode)} abaixo do pagamento desejado.</p>}
            {selectedModality === 'DAILY_FREE' && <p className="mt-2 text-xs text-slate-400">Projeção em {formatBRDate(dailyReference)}. O saldo inicial registrado é {formatMoney(calculation.scheduledTotal,isStealthMode)}; os juros evoluem conforme o motor da diária livre.</p>}
            {calculation.installmentList.length > 1 && <details className="mt-3"><summary className="min-h-11 cursor-pointer text-sm font-semibold text-slate-200">Cronograma · {calculation.installmentList.length} parcelas</summary><div className="divide-y divide-slate-800">{calculation.installmentList.map((row,index)=><div key={row.id} className="flex justify-between gap-2 py-2 text-xs"><span>{index+1}. {formatBRDate(row.dueDate)}</span><span className="tabular-nums">{formatMoney(row.amount,isStealthMode)}</span></div>)}</div></details>}
            {selectedModality !== 'DAILY_FREE' && <details className="mt-3 rounded-lg border border-slate-800 px-3 py-2"><summary className="min-h-11 cursor-pointer text-sm font-semibold text-slate-200 flex items-center">Projetar pagamento em outra data</summary><label className={labelClass}>Data estimada de pagamento<input type="date" className={inputClass} min={startDateStr} value={balanceProjectionDate} onChange={e=>setBalanceProjectionDate(e.target.value)}/></label>{balanceProjectionDate && (lateProjection ? <div className="space-y-1.5 text-xs text-slate-300"><p>Sem pagamentos intermediários.</p><div className="flex justify-between gap-2"><span>Vencido ou a vencer na data</span><strong>{formatMoney(lateProjection.due,isStealthMode)}</strong></div><div className="flex justify-between gap-2"><span>Parcelas futuras</span><strong>{formatMoney(lateProjection.future,isStealthMode)}</strong></div><div className="flex justify-between gap-2"><span>Juros das parcelas exigíveis</span><strong>{formatMoney(lateProjection.interest,isStealthMode)}</strong></div><div className="flex justify-between gap-2"><span>Multa</span><strong>{formatMoney(lateProjection.fine,isStealthMode)}</strong></div><div className="flex justify-between gap-2"><span>Mora</span><strong>{formatMoney(lateProjection.mora,isStealthMode)}</strong></div><div className="flex justify-between gap-2 border-t border-slate-800 pt-2"><span>Saldo total projetado</span><strong>{formatMoney(lateProjection.total,isStealthMode)}</strong></div><p className="text-slate-400">Projeção informativa; não altera o contrato emitido.</p></div> : <p role="alert" className="text-xs text-amber-300">Confira a data da projeção.</p>)}</details>}
            {calculation.extensionDays > 0 && <p className="mt-3 text-xs leading-relaxed text-slate-400">Prazo negociado: emissão em prazo fixo, com taxa total de {formatSimulatorPercent(calculation.contractRate)}. Multa e mora somente após o vencimento escolhido.</p>}
          </>}
          {selectedModality === 'MONTHLY' && <button type="button" aria-expanded={showDateComparison} onClick={()=>setShowDateComparison(v=>!v)} className="mt-3 flex min-h-11 w-full touch-manipulation items-center justify-between gap-2 rounded-lg bg-slate-800 px-3 text-sm font-semibold text-slate-100 active:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400"><span className="flex items-center gap-2"><CalendarClock size={17}/> Comparar outra data</span><ChevronDown size={17} className={showDateComparison?'rotate-180':''}/></button>}
        </section>
      </div>

      {selectedModality === 'MONTHLY' && showDateComparison && <PaymentDateComparison principal={calculation.principal} monthlyRate={interestRate} startDate={startDateStr} initialPaymentDate={manualDueDate} finePercent={finePercentDraft} dailyInterestPercent={dailyInterestPercentDraft} onFineChange={changeFinePercentDraft} onDailyInterestChange={changeDailyInterestPercentDraft} stealth={isStealthMode} onUseNegotiated={(date,days,capital,interest)=>{
        const rate = interest / capital * 100;
        if (!Number.isFinite(rate) || rate < 0 || rate > 1000) { showToast('Taxa total fora do limite da simulação.', 'error'); return; }
        setCalculationMode('NORMAL'); setPrincipal(capital); setInterestRate(rate);
        setSelectedModality('DAILY_FIXED_TERM'); setCollectionDaysMode('ALL_DAYS');
        setFixedDuration(String(days)); setManualDueDate(date); setShowDateComparison(false);
        showToast('Prazo e juros negociados aplicados. Confira o resumo antes de gerar o contrato.', 'success');
      }}/>}
      <section className="mt-4 rounded-xl border border-slate-800 bg-slate-900/40 p-3 sm:p-5">
        <h2 className="mb-1 text-base font-semibold text-slate-100">Criar contrato</h2>
        <p className="mb-3 text-xs text-slate-400">Vincule cliente e origem somente para registrar.</p>
        <div className="mb-4 grid gap-3 sm:grid-cols-2">            <div>
              <label className={labelClass}>Vincular ao cliente</label>
              <SelectOptionList ariaLabel="Vincular ao cliente" value={selectedClientId} options={clients.filter(client=>safeUUID(client.id)).map(client=>({value:client.id,label:client.name}))} onChange={setSelectedClientId} placeholder="Selecione um cliente" disabled={isSavingContract} clearable triggerIcon={<UserRound size={17} className="text-blue-500"/>}/>
            </div>

            <div className="min-w-0">
              <label className={labelClass}>Origem dos recursos</label>
              <SelectOptionList ariaLabel="Origem dos recursos" value={originChoice} options={originOptions} onChange={selectOrigin}
                placeholder="Selecione conta, cartão ou fonte" triggerIcon={<Wallet size={20} className="shrink-0 text-blue-300"/>} disabled={isSavingContract}/>
              {catalogStatus==='loading' && <p role="status" className="mt-2 text-xs text-slate-400">Consultando contas e cartões…</p>}
              {catalogStatus==='error' && <div role="alert" className="mt-2 text-xs text-amber-300">Não foi possível consultar a Carteira.<button type="button" className="block min-h-11 text-blue-300" onClick={()=>setCatalogAttempt(n=>n+1)}>Tentar novamente</button></div>}
              {catalogStatus==='ready' && !walletRows.some(row=>row.kind==='ACCOUNT'||row.kind==='CARD') && <p className="mt-2 text-xs text-slate-400">Nenhuma conta ou cartão autorizado neste perfil.</p>}
              {cardOrigin && selectedModality!=='INSTALLMENT_FIXED' && <div className="mt-3 grid grid-cols-2 gap-2">
                <label className={labelClass}>Parcelas na fatura<input className={inputClass} type="text" inputMode="numeric" max="120" value={cardPurchaseCountDraft} onChange={e=>changeCardPurchaseCountDraft(e.target.value)}/></label>
                <label className={labelClass}>Custo do cartão (R$)<input className={inputClass} type="text" inputMode="decimal" step="0.01" placeholder="Sem custo" value={cardChargeCostDraft} onChange={e=>changeCardChargeCostDraft(e.target.value)}/></label>
              </div>}
              {cardOrigin && !cardTermsValid && <p role="alert" className="mt-2 text-xs text-amber-300">Confira o custo e o número de parcelas (1 a 120).</p>}
              {remainingAvailability !== null && <p className="mt-2 text-xs text-slate-400">Disponibilidade após emissão: {formatMoney(remainingAvailability,isStealthMode)}</p>}
            </div>

</div>
        {isLegacySimulatorModality(selectedModality) && <p className="mb-2 text-xs text-slate-400">Ciclo legado: disponível para simulação, não para novos contratos.</p>}
        {issueUncertain && <p role="alert" className="mb-2 text-sm text-amber-300">Emissão sem confirmação. Consulte os contratos antes de repetir. Os mesmos dados reutilizam a operação original nesta tela.</p>}
        <button
          type="button"
          onClick={handleCreateContract}
          disabled={!calculation.valid || isSavingContract || !selectedClient || !originValid || !cardTermsValid || !activeUser || issueCommitted || isLegacySimulatorModality(selectedModality)}
          className="flex min-h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-lg bg-blue-600 text-sm font-semibold text-white active:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {isSavingContract ? <Loader2 size={21} className="animate-spin" /> : <CheckCircle2 size={21} />}
          {isSavingContract ? 'Gerando contrato...' : 'Criar contrato'}
        </button>

      </section>
    </div>
  );
};
