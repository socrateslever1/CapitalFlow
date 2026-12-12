import { AppIcon } from '../../components/icons/AppIcons';
import React, { useMemo, useRef, useState } from 'react';
import { PaymentDateComparison } from './PaymentDateComparison';
import { addCivilDays, civilDaysBetween } from './dateProjection';
import { businessDateInManaus } from '../../utils/businessDate';
import { formatBRDate, toISODateOnlyUTC, addDaysUTC } from '../../utils/dateHelpers';
import { deriveFundingValues } from '../../domain/finance/installmentFunding';
import { CalendarX, ChevronDown, Loader2, ArrowRightLeft, ArrowRight, CalendarDays, CalendarRange, CalendarClock, ListChecks, Wallet, SlidersHorizontal } from 'lucide-react';
import { Building2, Calculator, Calendar as CalendarIcon, CheckCircle2, Clock3, Coins, CreditCard, Percent, TrendingUp, UserRound } from '../../components/icons/brandIcons';
import { formatMoney } from '../../utils/formatters';
import { modalityRegistry } from '../../domain/finance/modalities/registry';
import { mapFormToLoan } from '../loans/domain/loanForm.mapper';
import { LoanBillingModality, type CollectionDaysMode } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';

interface SimulatorPanelProps {
  onClose: () => void;
  activeUser: any;
  clients: any[];
  sources: any[];
  showToast: (msg: string, type?: 'success' | 'error') => void;
  fetchFullData: (id: string) => Promise<void>;
  isStealthMode?: boolean;
}

const cleanNumberInput = (value: string): number => {
  let raw = value;
  if (raw.length > 1 && raw.startsWith('0') && !raw.startsWith('0.')) raw = raw.replace(/^0+/, '');
  return raw === '' ? 0 : Number(raw);
};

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
  const [selectedSourceId, setSelectedSourceId] = useState('');
  const [selectedModality, setSelectedModality] = useState<LoanBillingModality>('MONTHLY');
  const [startDateStr, setStartDateStr] = useState(() => businessDateInManaus());
  const [principal, setPrincipal] = useState(1000);
  const [interestRate, setInterestRate] = useState(30);
  const [fixedDuration, setFixedDuration] = useState('30');
  const [collectionDaysMode, setCollectionDaysMode] = useState<CollectionDaysMode>('ALL_DAYS');
  const skipWeekends = collectionDaysMode === 'SKIP_WEEKEND';
  const [manualDueDate, setManualDueDate] = useState('');
  const [dailyProjectionDate, setDailyProjectionDate] = useState('');
  const [finePercent, setFinePercent] = useState(2);
  const [dailyInterestPercent, setDailyInterestPercent] = useState(0.1);
  const supportsManualDate = selectedModality === 'MONTHLY' || selectedModality === 'DAILY_FIXED_TERM';
  const dailyReference = dailyProjectionDate || (() => { try { return addCivilDays(startDateStr,30); } catch { return ''; } })();
  const [calculationMode, setCalculationMode] = useState<'NORMAL' | 'REVERSE'>('NORMAL');
  const [targetInstallment, setTargetInstallment] = useState(1300);
  const [fundingCalculationMode, setFundingCalculationMode] = useState<'TOTAL' | 'RATE' | 'INSTALLMENT'>('TOTAL');
  const [fundingInstallmentsCount, setFundingInstallmentsCount] = useState(10);
  const [customerMarginPercent, setCustomerMarginPercent] = useState(30);
  const [fundingTotalPayable, setFundingTotalPayable] = useState(1200);
  const [fundingMonthlyRate, setFundingMonthlyRate] = useState(4.49);
  const [fundingInstallmentValue, setFundingInstallmentValue] = useState(120);
  const [operatorAbsorbsInterest, setOperatorAbsorbsInterest] = useState(false);
  const [interestFreeInstallment, setInterestFreeInstallment] = useState(false);
  const savingRef = useRef(false);
  const [isSavingContract, setIsSavingContract] = useState(false);

  const calculation = useMemo(() => {
    let effectivePrincipal = principal;
    if (calculationMode === 'REVERSE' && selectedModality !== 'INSTALLMENT_FIXED') {
      if (selectedModality !== 'DAILY_FREE') {
        effectivePrincipal = targetInstallment / (1 + interestRate / 100);
      } else if (selectedModality === 'DAILY_FREE') {
        effectivePrincipal = targetInstallment;
      }
    }

    try {
      if (!Number.isFinite(effectivePrincipal) || effectivePrincipal <= 0 || !Number.isFinite(interestRate) || interestRate < 0 || interestRate > 1000 || effectivePrincipal > 1e9 || !startDateStr || (selectedModality === 'DAILY_FIXED_TERM' && (!Number.isSafeInteger(Number(fixedDuration)) || Number(fixedDuration) < 1 || Number(fixedDuration) > 36500)) || (selectedModality === 'INSTALLMENT_FIXED' && (!Number.isSafeInteger(fundingInstallmentsCount) || fundingInstallmentsCount < 1 || fundingInstallmentsCount > 1200))) throw new Error('Parâmetros inválidos');
      if (civilDaysBetween(startDateStr,startDateStr) !== 0 || [finePercent,dailyInterestPercent].some(n=>!Number.isFinite(n)||n<0||n>1000)) throw new Error('Data ou encargos inválidos');
      if (supportsManualDate && manualDueDate && civilDaysBetween(startDateStr,manualDueDate) <= 0) throw new Error('Vencimento inválido');
      if (selectedModality === 'INSTALLMENT_FIXED' && ([customerMarginPercent,fundingMonthlyRate,fundingTotalPayable,fundingInstallmentValue].some(n=>!Number.isFinite(n)||n<0) || (fundingCalculationMode==='TOTAL' && fundingTotalPayable<effectivePrincipal) || (fundingCalculationMode==='INSTALLMENT' && fundingInstallmentValue*fundingInstallmentsCount<effectivePrincipal))) throw new Error('Origem do capital inválida');
      effectivePrincipal = Math.round(effectivePrincipal*100)/100;
      if (effectivePrincipal<=0) throw new Error('Capital inválido');
      const strategy = modalityRegistry.get(selectedModality);
      const { installments: generated, totalToReceive } = strategy.generateInstallments({
        principal: effectivePrincipal,
        rate: interestRate,
        startDate: startDateStr,
        fixedDuration,
        fundingTotalPayable,
        fundingInstallmentsCount,
        fundingMonthlyRate,
        fundingCalculationMode,
        customerMarginPercent,
        fundingInstallmentValue,
        operatorAbsorbsInterest: operatorAbsorbsInterest || interestFreeInstallment,
        interestFreeInstallment,
        initialData: { skipWeekends, collectionDaysMode },
      });

      const installmentList = supportsManualDate && manualDueDate ? generated.map((item,index)=>({...item,dueDate:index===0?manualDueDate:toISODateOnlyUTC(addDaysUTC(item.dueDate,civilDaysBetween(toISODateOnlyUTC(generated[0].dueDate),manualDueDate)))})) : generated;
      if (installmentList.some(item=>Number(item.scheduledInterest)<0 || Number(item.scheduledPrincipal)<0)) throw new Error('Composição negativa');
      const projected = selectedModality==='DAILY_FREE' && installmentList[0] ? strategy.calculate({principal:effectivePrincipal,interestRate} as any,installmentList[0],{interestRate,finePercent,dailyInterestPercent},dailyReference) : null;
      if (projected && civilDaysBetween(startDateStr,dailyReference)<1) throw new Error('Data de projeção inválida');
      const actualTotal = Math.round((projected?.total ?? totalToReceive)*100)/100;
      const totalInterest = Math.max(0, actualTotal - effectivePrincipal);
      const dueDateStr = installmentList[installmentList.length - 1]?.dueDate || startDateStr;
      const dueDate = new Date(/^\d{4}-\d{2}-\d{2}$/.test(dueDateStr) ? `${dueDateStr}T12:00:00` : dueDateStr);
      if (!Number.isFinite(dueDate.getTime()) || !Number.isFinite(actualTotal) || !Number.isFinite(effectivePrincipal) || effectivePrincipal <= 0 || !installmentList.length || installmentList.some(item => !Number.isFinite(item.amount) || item.amount < 0)) throw new Error('Simulação inválida');

      return {
        installmentList,
        total: actualTotal,
        principal: effectivePrincipal,
        interest: totalInterest,
        cet: effectivePrincipal > 0 ? (totalInterest / effectivePrincipal) * 100 : 0,
        monthlyRate: interestRate,
        dueDate,
        valid: true,
        installmentValue: installmentList[0]?.amount || 0,
      };
    } catch (error) {
      console.error(error);
      return {
        installmentList: [],
        total: 0,
        principal: effectivePrincipal,
        interest: 0,
        cet: 0,
        monthlyRate: 0,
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
    fundingTotalPayable,
    fundingInstallmentsCount,
    fundingMonthlyRate,
    fundingCalculationMode,
    customerMarginPercent,
    skipWeekends,
    calculationMode,
    targetInstallment, collectionDaysMode, manualDueDate, supportsManualDate, dailyReference, finePercent, dailyInterestPercent, fundingInstallmentValue, operatorAbsorbsInterest, interestFreeInstallment,
  ]);

  const handleCreateContract = async () => {
    if (!calculation.valid) return showToast('Revise os parâmetros da simulação.', 'error');
    if (!activeUser) return showToast('Você precisa estar logado para criar um contrato.', 'error');
    if (!selectedClientId) return showToast('Selecione um cliente para criar o contrato.', 'error');
    if (!selectedSourceId) return showToast('Selecione uma fonte de capital.', 'error');

    if (savingRef.current) return;
    savingRef.current = true;
    setIsSavingContract(true);
    try {
      const { contractsService } = await import('../../services/contracts.service');
      const client = clients.find((item) => item.id === selectedClientId);
      const formState: any = {
        clientId: selectedClientId,
        debtorName: client?.name || '',
        debtorPhone: client?.phone || '',
        debtorDocument: client?.document || '',
        debtorAddress: client?.address || '',
        sourceId: selectedSourceId,
        preferredPaymentMethod: 'PIX',
        pixKey: activeUser?.pixKey || '',
        principal: String(calculation.principal),
        interestRate: String(interestRate),
        finePercent: String(finePercent),
        dailyInterestPercent: String(dailyInterestPercent),
        billingCycle: selectedModality,
        notes: 'Gerado via Simulador Financeiro',
        guaranteeDescription: '',
        startDate: startDateStr,
        skipWeekends,
        collectionDaysMode,
        fundingPaymentMethod: selectedModality === 'INSTALLMENT_FIXED' ? 'CREDIT_CARD' : undefined,
        fundingInstallmentValue: String(fundingInstallmentValue),
        fundingOperatorAbsorbsInterest: operatorAbsorbsInterest,
        interestFreeInstallment,
        fundingTotalPayable:
          selectedModality === 'INSTALLMENT_FIXED' && fundingCalculationMode === 'TOTAL' ? String(fundingTotalPayable) : undefined,
        fundingProvider: selectedModality === 'INSTALLMENT_FIXED' ? 'Simulador' : undefined,
        fundingCalculationMode:
          selectedModality === 'INSTALLMENT_FIXED' ? fundingCalculationMode : undefined,
        fundingInstallmentsCount:
          selectedModality === 'INSTALLMENT_FIXED' ? String(fundingInstallmentsCount) : undefined,
        fundingMonthlyRate:
          selectedModality === 'INSTALLMENT_FIXED' ? String(fundingMonthlyRate) : undefined,
        customerMarginPercent:
          selectedModality === 'INSTALLMENT_FIXED' ? String(customerMarginPercent) : undefined,
      };

      const loanPayload = mapFormToLoan(
        formState,
        fixedDuration,
        null,
        [],
        [],
        [],
        activeUser?.profile_id || activeUser?.id || '',
        supportsManualDate ? manualDueDate || undefined : undefined,
      );

      const cents = (n:number) => Math.round(n*100);
      const scheduleMatches = loanPayload.installments.length === calculation.installmentList.length &&
        loanPayload.installments.every((row,index)=>{
          const expected = calculation.installmentList[index];
          return toISODateOnlyUTC(row.dueDate) === toISODateOnlyUTC(expected.dueDate) &&
            cents(row.amount) === cents(expected.amount) &&
            cents(Number(row.scheduledPrincipal)) === cents(Number(expected.scheduledPrincipal)) &&
            cents(Number(row.scheduledInterest)) === cents(Number(expected.scheduledInterest));
        });
      if (!scheduleMatches) throw new Error('O cronograma do contrato difere da simulação.');
      await contractsService.saveLoan(loanPayload, activeUser, sources, null);
      showToast('Contrato criado com sucesso!', 'success');
      await fetchFullData(activeUser.id);
      onClose();
    } catch (error: any) {
      console.error('Falha ao criar contrato', error);
      showToast('Não foi possível concluir a operação. Confira seus contratos antes de tentar novamente.', 'error');
    } finally {
      savingRef.current = false;
      setIsSavingContract(false);
    }
  };

  const inputClass =
    'w-full h-12 rounded-lg border border-slate-800 bg-[#050b18] px-4 text-sm font-bold text-white outline-none transition focus:border-blue-500/80 focus:ring-2 focus:ring-blue-500/10';
  const labelClass = 'mb-2 block text-[10px] font-black uppercase tracking-[0.16em] text-slate-500';
  const selectedClient = clients.find((item) => item.id === selectedClientId);
  const selectedSource = sources.find((item) => item.id === selectedSourceId);
  const installmentCount = calculation.installmentList.length;
  const modalityLabels: Partial<Record<LoanBillingModality,string>> = { MONTHLY:'Mensal', WEEKLY:'Semanal', BIWEEKLY:'Quinzenal', INSTALLMENT_FIXED:'Parcelado', DAILY_FREE:'Diário livre', DAILY_FIXED_TERM:'Prazo fixo', DAILY_30_INTEREST:'Ciclo 30 · saldo total', DAILY_30_CAPITAL:'Ciclo 30 · capital' };
  const modalityLabel = modalityLabels[selectedModality] || selectedModality;
  const rateLabel = selectedModality==='WEEKLY'?'Taxa (%) por semana':selectedModality==='BIWEEKLY'?'Taxa (%) por quinzena':selectedModality==='DAILY_FIXED_TERM'?'Taxa (%) pelo prazo total':'Taxa (%) por 30 dias';
  const funding = selectedModality==='INSTALLMENT_FIXED' && calculation.valid ? deriveFundingValues(principal,fundingInstallmentsCount,fundingCalculationMode,fundingCalculationMode==='TOTAL'?fundingTotalPayable:fundingCalculationMode==='INSTALLMENT'?fundingInstallmentValue:fundingMonthlyRate) : null;

  const MetricRow = ({
    icon,
    label,
    value,
    tone,
  }: {
    icon: React.ReactNode;
    label: string;
    value: string;
    tone: string;
  }) => (
    <div className="flex items-center gap-4 border-b border-slate-800/70 py-4 last:border-b-0">
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border ${tone}`}>{icon}</div>
      <div className="min-w-0">
        <p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-500">{label}</p>
        <p className="mt-1 truncate text-lg font-black text-white">{value}</p>
      </div>
    </div>
  );

  return (
    <div className="animate-in fade-in pb-28 font-sans duration-300">
      <PageHeader iconClassName="border-slate-700/70 bg-slate-900 shadow-black/30"
        icon={<AppIcon name="simulator" size={28} />}
        title={<>Simulador <span className="text-blue-500">Financeiro</span></>}
        subtitle="Cálculos e projeções"
      />

      <div className="grid gap-3 min-w-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/40 p-4 sm:p-5">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-blue-400"><SlidersHorizontal size={18} /> Parâmetros do empréstimo</h2>

          {selectedModality !== 'INSTALLMENT_FIXED' && (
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
                        ? 'border-blue-500 bg-blue-600 text-white shadow-[0_0_18px_rgba(37,99,235,0.22)]'
                        : 'border-slate-700 bg-[#050b18] text-slate-300'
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
                aria-pressed={selectedModality === value}
                onClick={() => {
                  setSelectedModality(value as LoanBillingModality);
                  setManualDueDate('');
                  if (value === 'INSTALLMENT_FIXED') setCalculationMode('NORMAL');
                }}
                className={`flex min-h-[64px] min-w-0 items-center gap-2 rounded-xl border p-2.5 text-left transition ${
                  selectedModality === value
                    ? 'border-blue-500 bg-blue-600 text-white shadow-[0_0_18px_rgba(37,99,235,0.22)]'
                    : 'border-slate-700 bg-[#050b18] text-slate-300'
                }`}
              >
                <Icon size={20} className="shrink-0" />
                <span className="min-w-0"><span className="block text-xs font-bold">{label}</span><span className="block text-[10px] opacity-80">{description}</span></span>
              </button>
            ))}
          </div>

          <div className="space-y-4">
            <div>
              <label className={labelClass}>Vincular ao cliente</label>
              <div className="relative">
                <UserRound className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-blue-500" size={17} />
                <select
                  value={selectedClientId}
                  onChange={(event) => setSelectedClientId(event.target.value)}
                  className={`${inputClass} appearance-none pl-11 pr-10`}
                >
                  <option value="">Selecione um cliente...</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>{client.name}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-slate-500" size={17} />
              </div>
            </div>

            <div>
              <label className={labelClass}>Fonte de capital</label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-blue-500" size={17} />
                <select
                  value={selectedSourceId}
                  onChange={(event) => setSelectedSourceId(event.target.value)}
                  className={`${inputClass} appearance-none pl-11 pr-10`}
                >
                  <option value="">Selecione uma fonte...</option>
                  {sources.map((source) => (
                    <option key={source.id} value={source.id}>
                      {source.name} ({formatMoney(source.balance, isStealthMode)})
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-slate-500" size={17} />
              </div>
            </div>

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
                      {calculationMode === 'REVERSE' ? (selectedModality==='DAILY_FREE'?'Capital desejado (R$)':'Pagamento desejado (R$)') : 'Valor do capital (R$)'}
                    </label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-black text-blue-500">R$</span>
                      <input
                        type="number"
                        value={calculationMode === 'REVERSE' ? targetInstallment : principal}
                        onChange={(event) => {
                          const value = cleanNumberInput(event.target.value);
                          calculationMode === 'REVERSE' ? setTargetInstallment(value) : setPrincipal(value);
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
                        type="number"
                        step="0.01"
                        value={interestRate}
                        onChange={(event) => setInterestRate(cleanNumberInput(event.target.value))}
                        className={`${inputClass} pl-10 text-base`}
                      />
                    </div>
                  </div>
                </div>

                {calculationMode === 'REVERSE' && (
                  <div>
                    <label className={labelClass}>Capital que pode ser liberado</label>
                    <div className="rounded-lg border border-blue-500/20 bg-blue-500/5 px-4 py-3 text-base font-black text-blue-400">
                      {formatMoney(calculation.principal, isStealthMode)}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-5 border-t border-slate-800/70 pt-5">
                <div>
                  <label className={labelClass}>Valor do capital (R$)</label>
                  <input
                    type="number"
                    value={principal}
                    onChange={(event) => setPrincipal(cleanNumberInput(event.target.value))}
                    className={inputClass}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className={labelClass}>Margem do cliente (%)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={customerMarginPercent}
                      onChange={(event) => setCustomerMarginPercent(cleanNumberInput(event.target.value))}
                      className={inputClass}
                    />
                  </div>
                  <div className="min-w-0">
                    <label className={labelClass}>Parcelas do banco</label>
                    <input
                      type="number"
                      min="1"
                      value={fundingInstallmentsCount}
                      onChange={(event) => setFundingInstallmentsCount(cleanNumberInput(event.target.value))}
                      className={inputClass}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['TOTAL', 'INSTALLMENT', 'RATE'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={fundingCalculationMode === mode}
                      onClick={() => setFundingCalculationMode(mode)}
                      className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border text-xs font-semibold ${
                        fundingCalculationMode === mode
                          ? 'border-fuchsia-500/50 bg-fuchsia-500/15 text-fuchsia-300'
                          : 'border-slate-700 bg-[#050b18] text-slate-300'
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
                      type="number"
                      step="0.01"
                      value={fundingMonthlyRate}
                      onChange={(event) => setFundingMonthlyRate(cleanNumberInput(event.target.value))}
                      className={inputClass}
                    />
                  </div>
                ) : fundingCalculationMode === 'INSTALLMENT' ? (
                  <div><label className={labelClass}>Valor de cada parcela do banco</label><input type="number" min="0" step="0.01" value={fundingInstallmentValue} onChange={e=>setFundingInstallmentValue(cleanNumberInput(e.target.value))} className={inputClass}/></div>
                ) : (
                  <div>
                    <label className={labelClass}>Total a pagar ao banco</label>
                    <input
                      type="number"
                      step="0.01"
                      value={fundingTotalPayable}
                      onChange={(event) => setFundingTotalPayable(cleanNumberInput(event.target.value))}
                      className={inputClass}
                    />
                  </div>
                )}
                <label className="flex gap-2 text-xs text-slate-300"><input type="checkbox" checked={operatorAbsorbsInterest} onChange={e=>setOperatorAbsorbsInterest(e.target.checked)}/> Operador absorve juros do banco</label>
                <label className="flex gap-2 text-xs text-slate-300"><input type="checkbox" checked={interestFreeInstallment} onChange={e=>setInterestFreeInstallment(e.target.checked)}/> Cliente paga sem juros</label>
              </div>
            )}
            {supportsManualDate && <label className="block"><span className={labelClass}>Vencimento negociado (opcional)</span><input type="date" value={manualDueDate} onChange={e=>setManualDueDate(e.target.value)} className={inputClass}/><span className="mt-1 block text-xs text-slate-400">A data escolhida será o vencimento real do contrato. A taxa informada permanece fixa.</span></label>}
            {selectedModality==='DAILY_FREE' && <label className="block"><span className={labelClass}>Data estimada de pagamento</span><input type="date" value={dailyReference} onChange={e=>setDailyProjectionDate(e.target.value)} className={inputClass}/><span className="mt-1 block text-xs text-slate-400">Projeção pelo motor de diária livre; não altera o primeiro vencimento.</span></label>}

            {selectedModality === 'DAILY_FIXED_TERM' && (
              <div>
                <label className={labelClass}>Prazo total (dias)</label>
                <input
                  type="number"
                  min="1"
                  value={fixedDuration}
                  onChange={(event) => setFixedDuration(String(cleanNumberInput(event.target.value)))}
                  className={inputClass}
                />
              </div>
            )}

            {(selectedModality === 'DAILY_FREE' || selectedModality === 'DAILY_FIXED_TERM' || selectedModality==='WEEKLY') && (
              <label className="block"><span className={labelClass}>Dias de cobrança</span><select value={collectionDaysMode} onChange={e=>setCollectionDaysMode(e.target.value as CollectionDaysMode)} className={inputClass}><option value="ALL_DAYS">Todos os dias</option><option value="SKIP_SUNDAY">Exceto domingo</option><option value="SKIP_WEEKEND">Exceto sábado e domingo</option></select></label>
            )}
          </div>
        </section>

        <section className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/40 p-4 sm:p-5">
          <h2 className="mb-3 text-xs font-black uppercase tracking-[0.08em] text-blue-500">2. Resumo do cálculo</h2>
          {!calculation.valid && <p role="alert" className="mb-3 text-sm text-amber-300">Revise os parâmetros para obter uma simulação válida.</p>}

          <div>
            <MetricRow
              icon={<Coins size={20} />}
              label="Capital base"
              value={formatMoney(calculation.principal, isStealthMode)}
              tone="border-blue-500/25 bg-blue-500/10 text-blue-400"
            />
            <MetricRow
              icon={<Percent size={20} />}
              label="Juros totais"
              value={formatMoney(calculation.interest, isStealthMode)}
              tone="border-violet-500/25 bg-violet-500/10 text-violet-400"
            />
            <MetricRow
              icon={<Calculator size={20} />}
              label={selectedModality === 'INSTALLMENT_FIXED' ? 'Valor da primeira parcela' : selectedModality==='DAILY_FREE'?'Capital inicial':'Valor no vencimento'}
              value={formatMoney(calculation.installmentValue || calculation.total, isStealthMode)}
              tone="border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
            />
            <MetricRow
              icon={<TrendingUp size={20} />}
              label={selectedModality==='INSTALLMENT_FIXED'?'Taxa mensal do banco':'Taxa contratada'}
              value={`${(funding?.monthlyRate ?? calculation.monthlyRate).toFixed(2)}%`}
              tone="border-amber-500/25 bg-amber-500/10 text-amber-400"
            />
            <MetricRow
              icon={<TrendingUp size={20} />}
              label="Juros totais sobre o capital"
              value={`+${calculation.cet.toFixed(1)}%`}
              tone="border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
            />
          </div>

          <div className="mt-6 rounded-lg border border-blue-500/60 bg-blue-500/[0.04] px-5 py-5 text-center shadow-[inset_0_0_28px_rgba(37,99,235,0.05)]">
            <p className="text-[10px] font-black uppercase tracking-[0.12em] text-blue-500">Valor final total</p>
            <p className="mt-2 text-3xl font-black text-white">{formatMoney(calculation.total, isStealthMode)}</p>
          </div>

          <div className="mt-5 grid grid-cols-2 divide-x divide-slate-800 rounded-lg border border-slate-800 bg-[#050b18]">
            <div className="flex items-center gap-3 px-4 py-4">
              <CalendarIcon size={18} className="text-blue-500" />
              <div>
                <p className="text-[9px] font-black uppercase tracking-wider text-slate-500">Vencimento final</p>
                <p className="mt-1 text-xs font-black text-white">{calculation.valid ? formatBRDate(calculation.installmentList[calculation.installmentList.length-1]?.dueDate) : '—'}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 px-4 py-4">
              <Clock3 size={18} className="text-blue-500" />
              <div>
                <p className="text-[9px] font-black uppercase tracking-wider text-slate-500">Prazo</p>
                <p className="mt-1 text-xs font-black text-white">
                  {selectedModality === 'INSTALLMENT_FIXED'
                    ? `${installmentCount} parcelas`
                    : calculation.valid ? `${civilDaysBetween(startDateStr,toISODateOnlyUTC(calculation.installmentList[calculation.installmentList.length-1].dueDate))} dias corridos` : '—'}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-2 border-t border-slate-800/70 pt-5 text-[10px] font-bold text-slate-500">
            <div className="flex justify-between gap-4"><span>Modalidade</span><span className="text-slate-300">{modalityLabel}</span></div>
            <div className="flex justify-between gap-4"><span>Cliente</span><span className="truncate text-slate-300">{selectedClient?.name || 'Não selecionado'}</span></div>
            <div className="flex justify-between gap-4"><span>Fonte</span><span className="truncate text-slate-300">{selectedSource?.name || 'Não selecionada'}</span></div>
            {funding && <><div className="flex justify-between gap-4"><span>Custo bancário</span><span className="text-fuchsia-300">{formatMoney(funding.total-principal,isStealthMode)}</span></div><div className="flex justify-between gap-4"><span>Resultado após custo bancário</span><span className="text-slate-300">{formatMoney(calculation.total-funding.total,isStealthMode)}</span></div></>}
          </div>
        </section>
      </div>

      {selectedModality === 'MONTHLY' && <PaymentDateComparison principal={calculation.principal} monthlyRate={interestRate} startDate={startDateStr} finePercent={finePercent} dailyInterestPercent={dailyInterestPercent} onFineChange={setFinePercent} onDailyInterestChange={setDailyInterestPercent} stealth={isStealthMode} onUseNegotiated={(date,days,capital,interest)=>{
        const rate = interest / capital * 100;
        if (!Number.isFinite(rate) || rate < 0 || rate > 1000) { showToast('Taxa total fora do limite da simulação.', 'error'); return; }
        setCalculationMode('NORMAL'); setPrincipal(capital); setInterestRate(rate);
        setSelectedModality('DAILY_FIXED_TERM'); setCollectionDaysMode('ALL_DAYS');
        setFixedDuration(String(days)); setManualDueDate(date);
        showToast('Prazo e juros negociados aplicados. Confira o resumo antes de gerar o contrato.', 'success');
      }}/>}
      <section className="border-b border-slate-800/70 px-3 py-7 sm:px-5">
        <h2 className="mb-5 text-xs font-black uppercase tracking-[0.08em] text-blue-500">3. Finalizar operação</h2>
        <button
          type="button"
          onClick={handleCreateContract}
          disabled={!calculation.valid || isSavingContract || !selectedClient || !selectedSource || !activeUser}
          className="flex min-h-12 w-full items-center justify-center gap-3 rounded-lg border border-emerald-400/60 bg-gradient-to-r from-emerald-700 to-emerald-600 text-sm font-black uppercase tracking-[0.05em] text-white shadow-[0_0_28px_rgba(5,150,105,0.2)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {isSavingContract ? <Loader2 size={21} className="animate-spin" /> : <CheckCircle2 size={21} />}
          {isSavingContract ? 'Gerando contrato...' : 'Gerar contrato real'}
        </button>
        <p className="mt-3 text-center text-[9px] font-bold uppercase tracking-wider text-slate-600">
          Selecione cliente e fonte para habilitar a criação do contrato
        </p>
      </section>
    </div>
  );
};
