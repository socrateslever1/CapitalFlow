
// src/components/modals/NewAporteModal.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, modalPrimaryActionClass } from '../ui/Modal';
import { SelectOptionList } from '../ui/SelectOptionList';
import { PlusCircle, Landmark, Wallet } from 'lucide-react';
import { BankLogo } from '../wallet/BankLogo';
import { advanceOriginKey, chooseAdvanceOrigin, validateAdvanceOrigin, type CapitalAdvanceOrigin } from '../../domain/finance/capitalAdvanceOrigins';
import { useFinancialPrivacy } from '../../contexts/FinancialPrivacyContext';
import { Loan, UserProfile, CapitalSource, Installment } from '../../types';
import { contractsService } from '../../services/contracts.service';
import { formatMoney, cleanNumberStr, parseCurrency } from '../../utils/formatters';
import { canReceiveCapitalAdvance } from '../../domain/finance/capitalAdvance';
import { notifyFinancialDataChanged } from '../../utils/appSyncEvents';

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
  const [amount, setAmount] = useState<string>('');
  const [originKey, setOriginKey] = useState('');
  const [origins, setOrigins] = useState<CapitalAdvanceOrigin[]>([]);
  const [originState, setOriginState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [cardTotalInput, setCardTotalInput] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);
  const submitting = useRef(false);
  const privacyHidden = useFinancialPrivacy() || Boolean(isStealthMode);
  const profileId = activeUser.supervisor_id || activeUser.id;
  useEffect(() => {
    if (!open) return;
    setOriginKey('');
    setCardTotalInput('');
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
  const [installmentId, setInstallmentId] = useState<string>('');
  const [notes, setNotes] = useState<string>('Novo aporte');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string>('');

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
  const projectedBalance = selectedOrigin?.available == null ? null : Math.round((selectedOrigin.available - cardTotal) * 100) / 100;
  const validationError = validateAdvanceOrigin(selectedOrigin, parsedAmount, cardTotal);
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
    if (!target) { setErr('Não encontrei parcela pendente para aplicar o aporte.'); return; }
    submitting.current = true;
    setLoading(true);
    try {
      await contractsService.addAporte({
        loanId: loan.id, amount: parsedAmount, originKind: selectedOrigin.kind, originId: selectedOrigin.origin_id,
        cardTotal: selectedOrigin.kind === 'CARD' ? cardTotal : undefined,
        installmentId: target, notes, activeUser,
      });
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Falha ao aplicar aporte.');
      submitting.current = false;
      setLoading(false);
      return;
    }
    // A falha de atualização visual não transforma uma operação já confirmada em novo aporte.
    try {
      notifyFinancialDataChanged({ wallet: true, capital: true });
      await onSuccess?.();
    } catch { console.warn('[Aporte] Atualização de dados pendente após registro confirmado.'); }
    finally { submitting.current = false; setLoading(false); onClose(); }
  };

  return (
    <Modal onClose={onClose} title="Novo Aporte" icon={<PlusCircle size={22} />} size="md"
      subtitle="Aumenta o capital do contrato e o saldo da parcela escolhida. Não depende da modalidade do contrato." busy={loading}
      footer={<button type="button" onClick={handleConfirm} disabled={loading || originState !== 'ready' || Boolean(validationError)} className={modalPrimaryActionClass}>{loading ? 'Aplicando...' : 'Confirmar Aporte'}</button>}>
      <div className="space-y-4">
          {/* Valor */}
          <div className="bg-slate-900/50 border border-slate-800 rounded-lg p-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">Valor do Aporte</p>
            <input
              value={amount || ''}
              onChange={(e) => setAmount(cleanNumberStr(e.target.value))}
              placeholder="Ex: 1000 ou 1000,50"
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-bold outline-none focus:border-blue-500 transition-colors"
            />
            <p className="text-[10px] text-slate-500 mt-2">
              Novo capital adicionado: <span className="text-slate-300 font-bold">{formatMoney(parsedAmount, privacyHidden)}</span>
            </p>
          </div>

          {/* Origem do aporte: saldo bancário, crédito e capital independente não se misturam. */}
          <div className="bg-slate-900/50 border border-slate-800 rounded-lg p-4 space-y-3">
            <p className="text-xs font-semibold text-slate-300">Origem do aporte</p>
            <SelectOptionList
              ariaLabel="Fonte de origem"
              value={originKey}
              placeholder={originState === 'loading' ? 'Consultando origens…' : 'Selecione uma origem'}
              options={originOptions}
              disabled={loading || originState !== 'ready'}
              triggerIcon={<Landmark size={17} className="text-blue-300 shrink-0" />}
              onChange={value => { setOriginKey(value); setCardTotalInput(''); setErr(''); }}
            />
            {originState === 'error' && <p className="text-xs text-rose-300" role="alert">Não foi possível consultar as origens. <button type="button" className="font-semibold underline" onClick={() => setRefreshVersion(v => v + 1)}>Tentar novamente</button></p>}
            {originState === 'ready' && !origins.length && <p className="text-xs text-slate-400">Nenhuma origem disponível para este perfil.</p>}
            {selectedOrigin?.kind === 'CARD' && <div className="space-y-1.5">
              <label htmlFor="advance-card-total" className="text-xs font-medium text-slate-300">Total cobrado no cartão (com taxas)</label>
              <input id="advance-card-total" inputMode="decimal" value={cardTotalInput} onChange={e => setCardTotalInput(cleanNumberStr(e.target.value))}
                placeholder="Mesmo valor do aporte" className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-bold outline-none focus:border-blue-500" />
              <p className="text-xs text-slate-400">Registra uma compra à vista no cartão; não desconta o saldo operacional da fonte.</p>
            </div>}
            {selectedOrigin && parsedAmount > 0 && projectedBalance != null && <p className={`text-xs leading-relaxed font-medium ${!privacyHidden && projectedBalance < 0 ? 'text-amber-300' : 'text-slate-400'}`}>
              {selectedOrigin.kind === 'CARD' ? 'Limite após o aporte: ' : selectedOrigin.kind === 'ACCOUNT' ? 'Saldo em conta após o aporte: ' : 'Saldo da fonte após o aporte: '}
              {formatMoney(projectedBalance, privacyHidden)}
              {!privacyHidden && selectedOrigin.kind === 'SOURCE' && projectedBalance < 0 ? ' — ficará negativo' : ''}
            </p>}
            {originState === 'ready' && selectedOrigin && parsedAmount > 0 && validationError && <p role="alert" className="text-xs text-rose-300">{validationError}</p>}
          </div>

          {/* Parcela alvo (opcional) */}
          <div className="bg-slate-900/50 border border-slate-800 rounded-lg p-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">Aplicar em qual parcela?</p>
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
          <div className="bg-slate-900/50 border border-slate-800 rounded-lg p-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">Observações</p>
            <input
              value={notes || ''}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Renovação, cliente pegou mais R$..."
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-bold outline-none focus:border-blue-500 transition-colors"
            />
          </div>

          {err ? (
            <div className="bg-rose-500/10 border border-rose-500/20 rounded-lg p-3">
              <p className="text-rose-300 text-xs font-bold">{err}</p>
            </div>
          ) : null}
        </div>

    </Modal>
  );
};
