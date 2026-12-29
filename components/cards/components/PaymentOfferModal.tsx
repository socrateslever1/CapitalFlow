import { AppIcon } from '../../icons/AppIcons';
import React from 'react';
import { businessDateInManaus } from '../../../utils/businessDate';
import { Calendar, Check, ChevronDown, RefreshCcw } from 'lucide-react';
import { BrazilianCentsInput } from '../../forms/BrazilianCentsInput';
import { Modal, modalPrimaryActionClass } from '../../ui/Modal';
import type { Installment, Loan } from '../../../types';
import { formatMoney } from '../../../utils/formatters';
import {
  calculatePaymentOfferPreview,
  resolveSettlementTargetDiscount,
  isPaymentOfferActive,
  paymentOffersService,
  type PaymentOfferHistoryItem,
  type PaymentOfferInput,
} from '../../../services/paymentOffers.service';
import { serverErrorMessage } from '../../../i18n';

interface PaymentOfferModalProps {
  loan: Loan;
  installment: Installment;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

const dateKey = (value?: string) => value ? String(value).slice(0, 10) : '';

export const PaymentOfferModal: React.FC<PaymentOfferModalProps> = ({ loan, installment, onClose, onSaved }) => {
  const active = isPaymentOfferActive(installment);
  const currentMode: PaymentOfferInput['discountMode'] =
    !active ? 'NONE' : Number(installment.paymentOfferDiscountPercent || 0) > 0
      ? 'PERCENT'
      : Number(installment.paymentOfferDiscountValue || 0) > 0 ? 'VALUE' : 'NONE';
  const today = businessDateInManaus();
  const [form, setForm] = React.useState<PaymentOfferInput>({
    offerType: active && installment.paymentOfferType === 'INTEREST_RENEWAL' ? 'INTEREST_RENEWAL' : 'SETTLEMENT',
    agreedDate: (active && dateKey(installment.paymentOfferAgreedDate)) || today,
    validUntil: (active && dateKey(installment.paymentOfferValidUntil)) || today,
    discountMode: currentMode,
    discount: !active ? 0 : currentMode === 'PERCENT'
      ? Number(installment.paymentOfferDiscountPercent || 0)
      : Number(installment.paymentOfferDiscountValue || 0),
    waiveFine: active && (installment.paymentOfferWaiveFine ?? installment.paymentOfferWaiveLateFee ?? false),
    waiveDailyInterest: active && (installment.paymentOfferWaiveDailyInterest ?? installment.paymentOfferWaiveLateFee ?? false),
    note: active ? installment.paymentOfferNote || '' : '',
  });
  const [discountInput, setDiscountInput] = React.useState(() => {
    const currentDiscount = !active ? 0 : currentMode === 'PERCENT'
      ? Number(installment.paymentOfferDiscountPercent || 0)
      : Number(installment.paymentOfferDiscountValue || 0);
    return currentDiscount > 0 ? String(currentDiscount) : '';
  });
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const [history, setHistory] = React.useState<PaymentOfferHistoryItem[]>([]);
  const [historyError, setHistoryError] = React.useState('');
  const [targetAmount, setTargetAmount] = React.useState<string | null>(null);
  const subtotal = calculatePaymentOfferPreview(loan, installment, { ...form, discountMode: 'NONE', discount: 0 }).finalAmount;
  const targetDiscount = targetAmount === null ? null : resolveSettlementTargetDiscount(subtotal, targetAmount);
  const invalidTarget = form.offerType === 'SETTLEMENT' && targetAmount !== null && targetDiscount === null;
  const effectiveForm: PaymentOfferInput = form.offerType === 'SETTLEMENT' && targetDiscount !== null
    ? { ...form, discountMode: 'VALUE', discount: targetDiscount } : form;
  const preview = calculatePaymentOfferPreview(loan, installment, effectiveForm);
  const changeDiscount = (mode: PaymentOfferInput['discountMode'], value: string) => {
    setTargetAmount(null);
    setDiscountInput(value);
    setForm(current => ({ ...current, discountMode: mode, discount: value === '' ? 0 : Number(value) }));
  };
  const otherOpenInstallments = (loan.installments || []).filter(item =>
    item.id !== installment.id && !['PAID','PAGO','QUITADO','QUITADA','FINALIZADO'].includes(String(item.status || '').toUpperCase())
  ).length;
  const canRenewInterest = ['MONTHLY', 'BIWEEKLY', 'WEEKLY', 'GIRO', 'REVOLVING'].includes(String(loan.billingCycle || '').toUpperCase());
  const update = <K extends keyof PaymentOfferInput>(key: K, value: PaymentOfferInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  React.useEffect(() => {
    let alive = true;
    paymentOffersService.history(installment.id)
      .then((items) => {
        if (alive) setHistory(items);
      })
      .catch((reason: any) => {
        if (alive) setHistoryError(serverErrorMessage(reason, 'Nao foi possivel carregar o historico.'));
      });
    return () => {
      alive = false;
    };
  }, [installment.id]);

  const actionLabel = (action: string) => {
    const normalized = action.toUpperCase();
    if (normalized === 'CREATED') return 'Criada';
    if (normalized === 'REPLACED') return 'Alterada';
    if (normalized === 'CANCELLED') return 'Cancelada';
    if (normalized === 'USED') return 'Usada';
    if (normalized === 'PARTIAL') return 'Recebimento parcial';
    if (normalized === 'EXPIRED') return 'Vencida';
    return 'Movimentação registrada';
  };

  const submit = async () => {
    setError('');
    if (!form.agreedDate || !form.validUntil || form.agreedDate > form.validUntil || form.validUntil < today) {
      setError('Confira a data combinada e a validade.');
      return;
    }
    if (invalidTarget) { setError('Informe um valor válido até o saldo da parcela.'); return; }
    if (!Number.isFinite(effectiveForm.discount) || effectiveForm.discount < 0 || (effectiveForm.discountMode === 'PERCENT' && effectiveForm.discount > 100)) {
      setError('Informe um desconto válido.');
      return;
    }
    if (preview.finalAmount <= 0.05) {
      setError('O valor para receber precisa ser superior a cinco centavos. Reduza o desconto.');
      return;
    }
    if (form.offerType === 'INTEREST_RENEWAL' && !canRenewInterest) {
      setError('A renovação por juros está disponível somente para contratos mensais ou de giro.');
      return;
    }
    setIsSaving(true);
    try {
      await paymentOffersService.save(loan, installment, effectiveForm,
        form.offerType === 'SETTLEMENT' && targetAmount !== null
          ? { subtotal, amount: Number(targetAmount) } : undefined);
      await onSaved();
      onClose();
    } catch (reason: any) {
      setError(serverErrorMessage(reason, 'Não foi possível salvar a condição. Tente novamente.'));
    } finally {
      setIsSaving(false);
    }
  };

  const cancelOffer = async () => {
    setIsSaving(true);
    setError('');
    try {
      await paymentOffersService.cancel(loan, installment, 'Cancelada pelo operador');
      await onSaved();
      onClose();
    } catch (reason: any) {
      setError(serverErrorMessage(reason, 'Falha ao cancelar condição.'));
    } finally {
      setIsSaving(false);
    }
  };

  const ChargeToggle = ({ checked, onChange, title, amount }: {
    checked: boolean;
    onChange: (checked: boolean) => void;
    title: string;
    amount: number;
  }) => (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`flex min-h-14 items-center gap-3 rounded-md border px-3 py-2 text-left transition-colors ${
        checked ? 'border-emerald-500/60 bg-emerald-500/10' : 'border-slate-700 bg-slate-950 hover:border-slate-600'
      }`}
    >
      <span className={`grid h-5 w-5 shrink-0 place-items-center rounded border ${
        checked ? 'border-emerald-500 bg-emerald-500 text-slate-950' : 'border-slate-600'
      }`}>
        {checked && <Check size={13} strokeWidth={3} />}
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-black text-white">{title}</span>
        <span className={`block text-[11px] font-bold ${checked ? 'text-emerald-400' : 'text-slate-400'}`}>
          {checked ? 'Será retirado' : 'Manter cobrança'} · {formatMoney(amount)}
        </span>
      </span>
    </button>
  );

  return (
    <Modal onClose={onClose} guardUnsavedChanges title="Condição de recebimento" icon={<AppIcon name="offer" size={26} />} size="lg" busy={isSaving} variant="wallet"
      footerMode="custom"
      footer={<div className="grid w-full min-w-0 gap-2">
        <button type="button" onClick={submit} disabled={isSaving || invalidTarget || preview.finalAmount <= 0.05} className={modalPrimaryActionClass}>
          {isSaving ? 'Enviando…' : 'Enviar para o portal'}
        </button>
        {active && <button type="button" onClick={cancelOffer} disabled={isSaving}
          className="min-h-11 rounded-lg border border-rose-500/30 px-3 text-xs font-semibold text-rose-300 disabled:opacity-50">
          Cancelar condição ativa
        </button>}
      </div>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tipo de condição">
          <button type="button" aria-pressed={form.offerType === 'SETTLEMENT'} onClick={() => { setTargetAmount(null); update('offerType', 'SETTLEMENT'); }}
            className={`min-h-12 rounded-xl border px-3 text-sm font-bold ${form.offerType === 'SETTLEMENT' ? 'border-blue-500 bg-blue-500/10 text-blue-200' : 'border-slate-700 text-slate-300'}`}>Quitar parcela</button>
          <button type="button" aria-pressed={form.offerType === 'INTEREST_RENEWAL'} disabled={!canRenewInterest}
            onClick={() => { setTargetAmount(null); changeDiscount('NONE', ''); update('offerType', 'INTEREST_RENEWAL'); }}
            className={`flex min-h-12 items-center justify-center gap-1.5 rounded-xl border px-2 text-sm font-bold disabled:opacity-40 ${form.offerType === 'INTEREST_RENEWAL' ? 'border-blue-500 bg-blue-500/10 text-blue-200' : 'border-slate-700 text-slate-300'}`}><RefreshCcw size={14}/> Renovar juros</button>
        </div>
        {!canRenewInterest && <p role="status" data-modal-disabled-reason className="text-xs text-slate-400">Renovar juros não se aplica ao ciclo deste contrato.</p>}
        <section className="rounded-2xl border border-slate-700 bg-slate-950/65 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400"><span>Saldo atual</span><strong className="text-slate-200">{formatMoney(preview.originalAmount)}</strong></div>
          {form.offerType === 'SETTLEMENT' ? <>
            <label htmlFor="offer-target" className="mt-4 block text-xs font-semibold text-blue-300">Quitar por</label>
            <div className="mt-1 flex items-center gap-2 rounded-xl border border-blue-500/40 bg-slate-900 px-3 text-white focus-within:border-blue-400">
              <span className="text-sm text-slate-400">R$</span>
              <BrazilianCentsInput id="offer-target" aria-invalid={invalidTarget} value={targetAmount ?? preview.finalAmount.toFixed(2)}
                onValueChange={setTargetAmount} disabled={isSaving} className="min-h-14 w-full min-w-0 bg-transparent text-2xl font-black tabular-nums outline-none" />
            </div>
            {invalidTarget ? <p role="alert" className="mt-2 text-xs text-rose-300">Informe um valor entre R$ 0,06 e {formatMoney(subtotal)}.</p>
              : <div className="mt-3 flex justify-between text-xs font-semibold text-emerald-400"><span>Desconto total</span><span>{formatMoney(preview.originalAmount - preview.finalAmount)}</span></div>}
            {otherOpenInstallments > 0 && <p className="mt-2 text-xs text-amber-300">Somente esta parcela. Outras parcelas permanecem em aberto.</p>}
          </> : <div className="mt-3"><div className="flex items-center justify-between text-sm text-slate-300"><span>Juros e encargos</span><strong className="text-xl text-white">{formatMoney(preview.finalAmount)}</strong></div><p className="mt-1 text-xs text-slate-400">Capital mantido; próximo ciclo.</p></div>}
        </section>
        <details className="group rounded-xl border border-slate-700 bg-slate-950/40">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-3 text-sm font-semibold text-slate-200 [&::-webkit-details-marker]:hidden">Descontos e encargos <ChevronDown size={15} className="text-slate-400 group-open:rotate-180"/></summary>
          <div className="space-y-3 border-t border-slate-800 p-3">
            <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
              <ChargeToggle title="Multa" amount={preview.fine} checked={form.waiveFine} onChange={value => update('waiveFine', value)}/>
              <ChargeToggle title="Mora" amount={preview.dailyInterest} checked={form.waiveDailyInterest} onChange={value => update('waiveDailyInterest', value)}/>
            </div>
            {form.offerType === 'SETTLEMENT' && <>
              <div role="group" aria-label="Tipo de desconto" className="grid grid-cols-3 gap-1 rounded-lg bg-slate-900 p-1">
                {(['NONE','PERCENT','VALUE'] as const).map(mode => <button type="button" key={mode} aria-pressed={effectiveForm.discountMode === mode}
                  onClick={() => changeDiscount(mode, '')} className={`min-h-10 rounded-md text-xs font-bold ${effectiveForm.discountMode === mode ? 'bg-blue-500/20 text-blue-200' : 'text-slate-400'}`}>{mode === 'NONE' ? 'Sem desconto' : mode === 'PERCENT' ? '%' : 'R$'}</button>)}
              </div>
              {effectiveForm.discountMode === 'VALUE' && <BrazilianCentsInput aria-label="Desconto em reais" value={targetAmount !== null && targetDiscount !== null ? targetDiscount.toFixed(2) : discountInput}
                onValueChange={value => changeDiscount('VALUE', value)} className="min-h-12 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-white" />}
              {effectiveForm.discountMode === 'PERCENT' && <input aria-label="Desconto percentual" type="number" min="0" max="100" step="0.01" value={discountInput}
                onChange={event => changeDiscount('PERCENT', event.target.value)} className="min-h-12 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-white [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"/>}
            </>}
          </div>
        </details>
        <div className="grid grid-cols-2 gap-2">
          {([{key:'agreedDate',label:'Data combinada'},{key:'validUntil',label:'Válida até'}] as const).map(({key,label}) => <label key={key} className="min-w-0 text-xs font-semibold text-slate-400">{label}
            <span className="relative mt-1 block">
                <input type="date" value={form[key]} onChange={(event) => update(key, event.target.value)} className="h-11 w-full min-w-0 appearance-none rounded-md border border-slate-700 bg-slate-950 px-3 pr-10 text-xs font-bold text-white outline-none [color-scheme:dark] focus:border-blue-500 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0" />
                <Calendar size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-blue-400" />
            </span>
          </label>)}
        </div>
        <details className="group rounded-xl border border-slate-700">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-3 text-sm text-slate-300 [&::-webkit-details-marker]:hidden">Observações e histórico <ChevronDown size={15} className="group-open:rotate-180"/></summary>
          <div className="space-y-2 border-t border-slate-800 p-3">
            <textarea aria-label="Observação" placeholder="Observação (opcional)" maxLength={500} value={form.note || ''} onChange={event => update('note',event.target.value)} className="min-h-16 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm text-white"/>
            {historyError && <p className="text-xs text-rose-300">{historyError}</p>}
            {history.map(item => <div key={item.id} className="flex justify-between gap-2 border-b border-slate-800 py-2 text-xs text-slate-300"><span>{actionLabel(item.action)} · {String(item.createdAt || '').slice(0,10).split('-').reverse().join('/')}</span><strong>{formatMoney(item.offeredAmount)}</strong></div>)}
          </div>
        </details>
        {error && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{error}</p>}
      </div>
    </Modal>
  );
};
