
// src/components/modals/NewAporteModal.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, modalPrimaryActionClass } from '../ui/Modal';
import { SelectOptionList } from '../ui/SelectOptionList';
import { Landmark, Wallet } from 'lucide-react';
import { AppIcon } from '../icons/AppIcons';
import { BankLogo } from '../wallet/BankLogo';
import { FinancialCalculatorInput } from '../forms/FinancialCalculatorInput';
import { LoanFundingCostFields } from '../forms/LoanFundingCostFields';
import { advanceOriginKey, chooseAdvanceOrigin, validateAdvanceOrigin, type CapitalAdvanceOrigin } from '../../domain/finance/capitalAdvanceOrigins';
import { useFinancialPrivacy } from '../../contexts/FinancialPrivacyContext';
import { Loan, UserProfile, CapitalSource, Installment } from '../../types';
import { contractsService } from '../../services/contracts.service';
import { formatMoney, cleanNumberStr, parseCurrency } from '../../utils/formatters';
import { canReceiveCapitalAdvance, calculateAdvanceCycleInterest } from '../../domain/finance/capitalAdvance';
import { notifyFinancialDataChanged } from '../../utils/appSyncEvents';
import { businessDateInManaus } from '../../utils/businessDate';
import { serverErrorMessage } from '../../i18n';

type Props = {
  open: boolean;
  onClose: () => void;
  loan: Loan;
  activeUser: UserProfile;
  sources: CapitalSource[];
  installments: Installment[];
  onSuccess?: () => void | Promise<void>;
  isStealthMode?: boolean;
};

export const NewAporteModal: React.FC<Props> = ({
  open,
  onClose,
  loan,
  activeUser,
  installments,
  onSuccess,
  isStealthMode,
}) => {
  const todayManaus = businessDateInManaus();
  const [amount, setAmount] = useState<string>('');
  const [operationDate, setOperationDate] = useState<string>(() => businessDateInManaus());
  const [originKey, setOriginKey] = useState('');
  const [origins, setOrigins] = useState<CapitalAdvanceOrigin[]>([]);
  const [originState, setOriginState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [cardTotalInput, setCardTotalInput] = useState('');
  const [cardFeePercent, setCardFeePercent] = useState('');
  const [cardInstallmentMode, setCardInstallmentMode] = useState<'SINGLE' | 'INSTALLMENTS'>('SINGLE');
  const [cardInstallmentsCount, setCardInstallmentsCount] = useState('2');
  const [passCardFeeToClient, setPassCardFeeToClient] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const submitting = useRef(false);
  const privacyHidden = useFinancialPrivacy() || Boolean(isStealthMode);
  const profileId = activeUser.supervisor_id || activeUser.id;
  const [installmentId, setInstallmentId] = useState<string>('');
  const [notes, setNotes] = useState<string>('Novo aporte');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string>('');
  useEffect(() => {
    if (!open) return;
    setAmount('');
    setOperationDate(businessDateInManaus());
    setOriginKey('');
    setCardTotalInput('');
    setCardFeePercent('');
    setCardInstallmentMode('SINGLE');
    setCardInstallmentsCount('2');
    setPassCardFeeToClient(false);
    setInstallmentId('');
    setNotes('Novo aporte');
    setErr('');
  }, [open, loan.id, profileId]);
  useEffect(() => {
    if (!open) return;
    let active = true, sequence = 0;
    const refresh = async () => {
      const request = ++sequence;
      setOriginState('loading');
      try {
        const rows = await contractsService.listAporteOrigins(profileId);
        if (!active || request !== sequence) return;
        setOrigins(rows);
        setOriginKey(current => current
          ? (rows.some(o => advanceOriginKey(o) === current && o.selectable) ? current : '')
          : chooseAdvanceOrigin(rows, loan.sourceId, loan.fundingPaymentMethod));
        setOriginState('ready');
      } catch {
        if (active && request === sequence) { setOriginState('error'); setOrigins([]); }
      }
    };
    void refresh();
    window.addEventListener('capitalflow:wallet-updated', refresh);
    window.addEventListener('capitalflow:source-origins-updated', refresh);
    return () => { active = false; window.removeEventListener('capitalflow:wallet-updated', refresh); window.removeEventListener('capitalflow:source-origins-updated', refresh); };
  }, [open, profileId, loan.id, loan.sourceId, loan.fundingPaymentMethod, refreshVersion]);

  const pendingInstallments = useMemo(() => {
    return (installments || []).filter((i: any) => {
      const status = String(i.status || '').toUpperCase();
      const open =
        Number(i.principalRemaining ?? i.principal_remaining ?? 0) +
        Number(i.interestRemaining ?? i.interest_remaining ?? 0) +
        Number(i.lateFeeAccrued ?? i.late_fee_accrued ?? 0);
      return canReceiveCapitalAdvance(status, open);
    });
  }, [installments]);

  const defaultTargetInstallmentId = useMemo(() => {
    const sorted = [...pendingInstallments].sort((a: any, b: any) => {
      const an = Number(a.numero_parcela ?? a.number ?? 999999);
      const bn = Number(b.numero_parcela ?? b.number ?? 999999);
      if (an !== bn) return an - bn;
      const ad = String(a.data_vencimento ?? a.dueDate ?? '');
      const bd = String(b.data_vencimento ?? b.dueDate ?? '');
      return ad.localeCompare(bd);
    });
    return sorted?.[0]?.id || '';
  }, [pendingInstallments]);

  const parsedAmount = useMemo(() => {
    const raw = amount.trim();
    if (!raw) return 0;
    const val = parseCurrency(raw);
    return Number.isFinite(val) ? val : 0;
  }, [amount]);
  const selectedOrigin = origins.find(origin => advanceOriginKey(origin) === originKey);
  const cardTotal = selectedOrigin?.kind === 'CARD' && cardTotalInput.trim() ? parseCurrency(cardTotalInput) : parsedAmount;
  const cardFeeAmount = selectedOrigin?.kind === 'CARD' ? Math.max(0, Math.round((cardTotal - parsedAmount) * 100) / 100) : 0;
  const resolvedCardInstallments = selectedOrigin?.kind === 'CARD' && cardInstallmentMode === 'INSTALLMENTS'
    ? Math.trunc(Number(cardInstallmentsCount) || 0)
    : 1;
  const effectivePassFee = selectedOrigin?.kind === 'CARD' && cardFeeAmount > 0 && passCardFeeToClient;
  const cycleInterest = calculateAdvanceCycleInterest(parsedAmount, Number(loan.interestRate), loan.billingCycle, loan.capitalOnlyRecovery === true, loan.interestFreeInstallment === true);
  const debtIncrease = Math.round((parsedAmount + cycleInterest + (effectivePassFee ? cardFeeAmount : 0)) * 100) / 100;
  const projectedBalance = selectedOrigin?.available == null ? null : Math.round((selectedOrigin.available - cardTotal) * 100) / 100;
  const validationError = validateAdvanceOrigin(selectedOrigin, parsedAmount, cardTotal, {
    operationDate,
    maxDate: todayManaus,
    cardInstallments: resolvedCardInstallments,
    passCardFeeToClient: effectivePassFee,
  });
  const originOptions = [...origins].sort((a, b) => ['ACCOUNT', 'CARD', 'SOURCE'].indexOf(a.kind) - ['ACCOUNT', 'CARD', 'SOURCE'].indexOf(b.kind) || a.label.localeCompare(b.label, 'pt-BR')).map(origin => ({
    value: advanceOriginKey(origin), label: origin.label, subtitle: origin.detail,
    group: origin.kind === 'ACCOUNT' ? 'Contas da Carteira' : origin.kind === 'CARD' ? 'Cartões de crédito' : 'Fontes independentes',
    disabled: !origin.selectable,
    rightValue: origin.available == null ? 'Indisponível' : formatMoney(origin.available, privacyHidden),
    rightTone: origin.available == null || privacyHidden || origin.available === 0 ? 'slate' as const : origin.available < 0 ? 'rose' as const : 'emerald' as const,
    icon: origin.kind === 'SOURCE' && /^(caixa|carteira)/i.test(origin.label) ? <Wallet size={19} className="shrink-0 text-amber-300" /> : <BankLogo name={origin.institution || origin.label} alternateName={origin.label} customImage={origin.logo_url} size="sm" variant={origin.kind === 'CARD' ? 'card' : 'default'} />,
  }));

  if (!open) return null;

  const handleConfirm = async () => {
    if (submitting.current) return;
    setErr('');
    if (originState !== 'ready' || validationError || !selectedOrigin) {
      setErr(validationError || 'Atualize as origens antes de confirmar.');
      return;
    }
    const target = installmentId || defaultTargetInstallmentId;
    if (!target || !pendingInstallments.some(i => i.id === target)) { setErr('Não encontrei parcela pendente para aplicar o aporte. Atualize o contrato.'); return; }
    submitting.current = true;
    setLoading(true);
    try {
      await contractsService.addAporte({
        loanId: loan.id, amount: parsedAmount, originKind: selectedOrigin.kind, originId: selectedOrigin.origin_id,
        cardTotal: selectedOrigin.kind === 'CARD' ? cardTotal : undefined,
        operationDate: operationDate && operationDate !== todayManaus ? operationDate : undefined,
        cardInstallments: selectedOrigin.kind === 'CARD' ? resolvedCardInstallments : 1,
        passCardFeeToClient: effectivePassFee,
        installmentId: target, notes, activeUser,
      });
    } catch (e: unknown) {
      setErr(serverErrorMessage(e, 'Falha ao aplicar aporte.'));
      submitting.current = false;
      setLoading(false);
      return;
    }
    // A falha de atualização visual não transforma uma operação já confirmada em novo aporte.
    // Fecha o modal imediatamente após a confirmação no servidor e sincroniza a tela em segundo plano.
    submitting.current = false;
    setLoading(false);
    onClose();
    notifyFinancialDataChanged({ wallet: true, capital: true });
    void Promise.resolve(onSuccess?.()).catch(() => {
      console.warn('[Aporte] Atualização de dados pendente após registro confirmado.');
    });
  };

  return (
    <Modal onClose={onClose} guardUnsavedChanges title="Novo Aporte" icon={<AppIcon name="capital" size={24} className="cf-icon-header-in" />} size="md"
      subtitle="Adiciona capital ao contrato com escolha de conta, cartão, taxas e parcela alvo." busy={loading}
      footer={
        <div className="w-full space-y-2">
          {err ? (
            <div role="alert" className="rounded-lg border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-left">
              <p className="text-xs font-semibold text-rose-200">{err}</p>
            </div>
          ) : null}
          <button
            type="button"
            onClick={handleConfirm}
            disabled={loading}
            className={`${modalPrimaryActionClass} ${originState !== 'ready' || validationError ? 'opacity-80' : ''}`}
          >
            {loading ? 'Aplicando...' : 'Confirmar Aporte'}
          </button>
        </div>
      }>
      <div className="space-y-4">
          {/* Valor e Data */}
          <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 space-y-2">
            <div className="grid grid-cols-[minmax(0,1fr)_9.5rem] sm:grid-cols-[minmax(0,1fr)_11rem] gap-3">
              <div className="min-w-0 space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">Valor do aporte</label>
                <FinancialCalculatorInput
                  centsEntry
                  currencyIndicator
                  value={amount || ''}
                  onChange={(e) => {
                    setAmount(cleanNumberStr(e.target.value));
                    setCardTotalInput('');
                    setCardFeePercent('');
                  }}
                  placeholder="0,00"
                  fieldLabel="valor do aporte"
                  className="w-full h-12 bg-slate-950 border border-slate-800 rounded-lg px-3.5 text-white font-bold tabular-nums outline-none focus:border-blue-500 transition-colors"
                />
              </div>
              <div className="min-w-0 space-y-1.5">
                <label htmlFor="aporte-operation-date" className="block text-xs font-semibold text-slate-300">Data do aporte</label>
                <input
                  id="aporte-operation-date"
                  type="date"
                  max={todayManaus}
                  value={operationDate}
                  onChange={(e) => setOperationDate(e.target.value)}
                  className="w-full h-12 bg-slate-950 border border-slate-800 rounded-lg px-2.5 text-xs sm:text-sm font-semibold text-white tabular-nums outline-none focus:border-blue-500 [color-scheme:dark]"
                />
              </div>
            </div>
            <p className="text-xs text-slate-400">
              Novo capital adicionado: <span className="text-slate-200 font-semibold tabular-nums">{formatMoney(parsedAmount, privacyHidden)}</span>
              {effectivePassFee && cardFeeAmount > 0 ? <> + <span className="text-amber-300 font-semibold tabular-nums">{formatMoney(cardFeeAmount, privacyHidden)}</span> (taxa repassada)</> : null}
            </p>
            {cycleInterest > 0 && <p className="text-xs text-slate-300">Juros do aporte no ciclo vigente: <strong>{formatMoney(cycleInterest, privacyHidden)}</strong></p>}
            {parsedAmount > 0 && <p className="text-xs text-emerald-300">Aumento do saldo do contrato: <strong>{formatMoney(debtIncrease, privacyHidden)}</strong></p>}
          </div>

          {/* Origem do aporte: saldo bancário, crédito e capital independente não se misturam. */}
          <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 space-y-3">
            <p className="text-xs font-semibold text-slate-300">Origem do aporte</p>
            <SelectOptionList
              ariaLabel="Fonte de origem"
              value={originKey}
              placeholder={originState === 'loading' ? 'Consultando origens…' : 'Selecione uma origem'}
              options={originOptions}
              disabled={loading || originState !== 'ready'}
              triggerIcon={<Landmark size={17} className="text-blue-300 shrink-0" />}
              onChange={value => {
                setOriginKey(value);
                setCardTotalInput('');
                setCardFeePercent('');
                setCardInstallmentMode('SINGLE');
                setCardInstallmentsCount('2');
                setPassCardFeeToClient(false);
                setErr('');
              }}
            />
            {originState === 'error' && <p className="text-xs text-rose-300" role="alert">Não foi possível consultar as origens. <button type="button" className="font-semibold underline" onClick={() => setRefreshVersion(v => v + 1)}>Tentar novamente</button></p>}
            {originState === 'ready' && !origins.length && <p className="text-xs text-slate-400">Nenhuma origem disponível para este perfil.</p>}
            {selectedOrigin?.kind === 'CARD' && (
              <div className="space-y-3 rounded-lg border border-blue-500/20 bg-blue-950/10 p-3">
                <LoanFundingCostFields
                  principal={parsedAmount}
                  totalPayable={cardTotalInput}
                  feePercent={cardFeePercent}
                  disabled={loading || parsedAmount <= 0}
                  onChange={(nextTotal, nextFee) => {
                    setCardTotalInput(nextTotal);
                    setCardFeePercent(nextFee);
                  }}
                />

                {/* Parcelamento na fatura do cartão */}
                <div className="space-y-2 border-t border-slate-800/70 pt-2.5">
                  <p className="text-xs font-semibold text-slate-300">Parcelamento na fatura do cartão</p>
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-800 bg-slate-950/90 p-1">
                    {([
                      ['SINGLE', 'À vista (1x)'],
                      ['INSTALLMENTS', 'Parcelar na fatura'],
                    ] as const).map(([modeValue, label]) => {
                      const active = cardInstallmentMode === modeValue;
                      return (
                        <button
                          key={modeValue}
                          type="button"
                          aria-pressed={active}
                          disabled={loading}
                          onClick={() => setCardInstallmentMode(modeValue)}
                          className={`min-h-9 rounded-md border px-2 text-xs font-semibold transition-all ${
                            active
                              ? 'border-blue-400/70 bg-blue-600/25 text-white'
                              : 'border-slate-700/45 bg-slate-800/55 text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  {cardInstallmentMode === 'INSTALLMENTS' && (
                    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2.5 items-end">
                      <label className="min-w-0 space-y-1 text-xs text-slate-300">
                        <span>Parcelas</span>
                        <input
                          type="number"
                          min={2}
                          max={48}
                          inputMode="numeric"
                          aria-label="Parcelas na fatura do cartão"
                          value={cardInstallmentsCount}
                          onChange={(e) => setCardInstallmentsCount(e.target.value.replace(/\D/g, '').slice(0, 2))}
                          className="w-full h-10 bg-slate-950 border border-slate-800 rounded-lg px-3 text-sm font-bold text-white tabular-nums outline-none focus:border-blue-500"
                        />
                      </label>
                      <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-300">
                        <span className="block text-[10px] text-slate-400">Estimativa na fatura</span>
                        <strong className="tabular-nums text-white">
                          {resolvedCardInstallments >= 2
                            ? `${resolvedCardInstallments}x de ${formatMoney(cardTotal / resolvedCardInstallments, privacyHidden)}`
                            : 'Informe de 2 a 48x'}
                        </strong>
                      </div>
                    </div>
                  )}
                </div>

                {/* Repasse opcional da taxa do cartão ao cliente */}
                {cardFeeAmount > 0 && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={passCardFeeToClient}
                      disabled={loading}
                      onChange={(e) => setPassCardFeeToClient(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-blue-500"
                    />
                    <span className="min-w-0 leading-relaxed">
                      <strong className="block text-slate-100">Repassar taxa do cartão ({formatMoney(cardFeeAmount, privacyHidden)}) ao cliente</strong>
                      <span className="text-[11px] text-slate-400">
                        {passCardFeeToClient
                          ? 'A taxa entra como encargo na parcela escolhida; o capital principal permanece igual ao valor do aporte.'
                          : 'Desmarcado: você absorve o custo do cartão e o cliente paga apenas o capital aportado.'}
                      </span>
                    </span>
                  </label>
                )}

                <p className="text-[11px] text-slate-300">
                  No contrato: <strong className="tabular-nums text-white">+{formatMoney(parsedAmount, privacyHidden)}</strong>
                  {effectivePassFee && cardFeeAmount > 0 ? <> + <strong className="tabular-nums text-amber-300">{formatMoney(cardFeeAmount, privacyHidden)}</strong> taxa</> : null}
                  {' · '}No cartão: <strong className="tabular-nums text-white">{formatMoney(cardTotal, privacyHidden)}</strong>
                  {resolvedCardInstallments > 1 ? <> ({resolvedCardInstallments}x)</> : ' (à vista)'}
                </p>
              </div>
            )}
            {selectedOrigin && parsedAmount > 0 && projectedBalance != null && <p className={`text-xs leading-relaxed font-medium ${!privacyHidden && projectedBalance < 0 ? 'text-amber-300' : 'text-slate-400'}`}>
              {selectedOrigin.kind === 'CARD' ? 'Limite após o aporte: ' : selectedOrigin.kind === 'ACCOUNT' ? 'Saldo em conta após o aporte: ' : 'Saldo da fonte após o aporte: '}
              {formatMoney(projectedBalance, privacyHidden)}
              {!privacyHidden && selectedOrigin.kind === 'SOURCE' && projectedBalance < 0 ? ' — ficará negativo' : ''}
            </p>}
            {originState === 'ready' && selectedOrigin && parsedAmount > 0 && validationError && <p role="alert" className="text-xs text-rose-300">{validationError}</p>}
          </div>

          {/* Parcela alvo (opcional) */}
          <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 space-y-2">
            <p className="text-xs font-semibold text-slate-300">Aplicar em qual parcela?</p>
            <SelectOptionList
              ariaLabel="Aplicar em qual parcela"
              value={installmentId || ''}
              placeholder="Automático (próxima pendente)"
              clearable
              emptyHint="Sem seleção: o aporte será incluído na próxima parcela em aberto."
              options={pendingInstallments.map((i: any) => {
                const n = i.numero_parcela ?? i.number ?? '?';
                const due = i.data_vencimento ?? i.due_date ?? i.dueDate ?? '';
                const val = i.valor_parcela ?? i.amount ?? 0;
                return {
                  value: i.id,
                  label: `Parcela ${n}`,
                  subtitle: `Vencimento ${String(due).slice(0, 10)}`,
                  rightValue: formatMoney(Number(val || 0), privacyHidden),
                };
              })}
              onChange={setInstallmentId}
            />
          </div>

          {/* Observações */}
          <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 space-y-2">
            <label className="block text-xs font-semibold text-slate-300">Observações</label>
            <input
              value={notes || ''}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Renovação, cliente pegou mais R$..."
              className="w-full h-11 bg-slate-950 border border-slate-800 rounded-lg px-3.5 text-sm text-white outline-none focus:border-blue-500 transition-colors"
            />
          </div>
        </div>

    </Modal>
  );
};
