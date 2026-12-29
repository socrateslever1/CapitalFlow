import { FieldError, FormErrorSummary, invalidFieldClass, useFieldErrorId } from '../forms/FieldError';
import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle2, Loader2, Check } from 'lucide-react';
import { PersonalWalletCard, PersonalWalletAccount } from '../../services/personalWallet.service';
import { formatMoney } from '../../utils/formatters';
import { generateUUID } from '../../utils/generators';
import { formatWalletMoneyInput, parseWalletMoney } from '../../features/wallet/utils/parseWalletMoney';
import { resolveLiveBrazilianCentsChange } from '../../features/wallet/utils/liveBrazilianMoneyInput';
import { stepInvoiceMonth } from '../../features/wallet/utils/minhasFinancasWalletTools';
import { businessDateInManaus, businessMonthInManaus } from '../../utils/businessDate';
import { SelectOptionList } from '../ui/SelectOptionList';
import { AppIcon, type AppIconName } from '../icons/AppIcons';
import { WalletAccountLogo, WalletOptionGlyph } from './WalletAccountLogo';
import { UnsavedChangesConfirm, useBackdropCloseHandlers, useGuardedSheetClose, useUnsavedCloseGuard } from '../ui/unsavedChangesGuard';
import { serverErrorMessage } from '../../i18n';

export type InvoiceRemainderAction =
  | { mode: 'KEEP_IN_CURRENT' }
  | { mode: 'ROLL_TO_NEXT'; nextDueMonth: string; remainderAmount: number }
  | {
      mode: 'INSTALLMENT_PLAN';
      nextDueMonth: string;
      installmentCount: number;
      installmentAmount: number;
      totalFinancedAmount: number;
      remainderPrincipal: number;
    };

export interface PayInvoiceModalProps {
  card: PersonalWalletCard;
  accounts: PersonalWalletAccount[];
  invoiceAmount?: number;
  minimumPayment?: number | null;
  dueMonth?: string;
  dueDate?: string | null;
  /** Valor já pago identificado (ex.: notificação), pré-preenchido e editável. */
  initialAmountCents?: number;
  /** Idempotência externa (ex.: id da notificação): reabrir não baixa de novo. */
  initialRequestId?: string;
  /** Data do pagamento pré-preenchida (ex.: data da notificação); padrão hoje em America/Manaus. */
  initialDate?: string;
  onClose: () => void;
  onPay: (cardId: string, dueMonth: string, accountId: string | null, amount: number, requestId: string, paymentDate: string) => Promise<void>;
  onHandleRemainder?: (action: InvoiceRemainderAction, requestId: string) => Promise<void>;
}

export const PayInvoiceModal: React.FC<PayInvoiceModalProps> = ({
  card,
  accounts,
  invoiceAmount = 0,
  minimumPayment = null,
  dueMonth,
  dueDate,
  initialAmountCents,
  initialRequestId,
  initialDate,
  onClose,
  onPay,
  onHandleRemainder,
}) => {
  const remaining = Math.max(0, Math.round(Number(invoiceAmount ?? card.current_bill ?? 0) * 100) / 100);
  const [accountId, setAccountId] = useState<string>(card.account_id || accounts[0]?.id || 'MANUAL');
  const [paymentText, setPaymentText] = useState(
    initialAmountCents && initialAmountCents > 0
      ? (initialAmountCents / 100).toFixed(2).replace('.', ',') : '');
  const [paymentDate, setPaymentDate] = useState(initialDate || businessDateInManaus());
  const [dateError, setDateError] = useState('');
  const [remainderMode, setRemainderMode] = useState<'KEEP_IN_CURRENT' | 'ROLL_TO_NEXT' | 'INSTALLMENT_PLAN'>('KEEP_IN_CURRENT');
  const [planInstallments, setPlanInstallments] = useState<string>('3');
  const [planInstallmentValue, setPlanInstallmentValue] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [amountError,setAmountError]=useState('');
  const [planError,setPlanError]=useState('');
  const fieldId=useFieldErrorId();
  // Reuse request ID after a network failure; changing the payment creates a new operation.
  const operation = useRef({ signature: '', id: initialRequestId || generateUUID() });
  const guard = useUnsavedCloseGuard({ enabled: true, busy: loading, resetKey: card.id });
  const requestClose = useGuardedSheetClose(guard, onClose);
  const backdropHandlers = useBackdropCloseHandlers(requestClose);
  const amount = (() => { try { return parseWalletMoney(paymentText); } catch { return Number.NaN; } })();
  const isValid = paymentText.trim() !== '' && Number.isFinite(amount)
    && amount > 0 && Math.abs(amount * 100 - Math.round(amount * 100)) < 0.000001
    && amount <= remaining;

  const remainderAmount = isValid ? Math.max(0, Math.round((remaining - amount) * 100) / 100) : 0;
  const isPartialPayment = isValid && remainderAmount > 0;
  const activeMonth = dueMonth || `${businessMonthInManaus()}-01`;
  const nextCycle = useMemo(() => stepInvoiceMonth(activeMonth, 1), [activeMonth]);

  const parsedPlanCount = Math.min(24, Math.max(2, Math.trunc(Number(planInstallments) || 2)));
  const defaultPerInstallment = remainderAmount > 0
    ? Math.round((remainderAmount / parsedPlanCount) * 100) / 100
    : 0;
  const effectivePlanInstallmentAmount = useMemo(() => {
    if (!planInstallmentValue.trim()) return defaultPerInstallment;
    try {
      const parsed = parseWalletMoney(planInstallmentValue);
      return parsed > 0 ? parsed : defaultPerInstallment;
    } catch {
      return defaultPerInstallment;
    }
  }, [planInstallmentValue, defaultPerInstallment]);
  const totalFinancedAmount = Math.round(effectivePlanInstallmentAmount * parsedPlanCount * 100) / 100;

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setError('');setAmountError('');setPlanError('');setDateError('');
    if (!paymentDate || paymentDate > businessDateInManaus()) {
      setDateError('Informe a data do pagamento (hoje ou uma data passada).');
      return;
    }
    if (!isValid) {
      setAmountError('Informe um valor maior que zero e menor ou igual ao saldo da fatura.');
      return;
    }
    if (isPartialPayment && remainderMode === 'INSTALLMENT_PLAN' && totalFinancedAmount < remainderAmount) {
      setPlanError(`O total parcelado (${formatMoney(totalFinancedAmount)}) não pode ser menor que o saldo restante (${formatMoney(remainderAmount)}).`);
      return;
    }
    const account = accountId === 'MANUAL' ? null : accountId;
    const signature = [card.id, activeMonth, account || 'MANUAL', amount.toFixed(2), paymentDate, remainderMode, parsedPlanCount, totalFinancedAmount.toFixed(2)].join(':');
    if (operation.current.signature !== signature) {
      operation.current = { signature, id: initialRequestId || generateUUID() };
    }
    setError('');
    setLoading(true);
    try {
      await onPay(card.id, activeMonth, account, amount, operation.current.id, paymentDate);
      if (isPartialPayment && onHandleRemainder && remainderMode !== 'KEEP_IN_CURRENT') {
        if (remainderMode === 'ROLL_TO_NEXT') {
          await onHandleRemainder(
            {
              mode: 'ROLL_TO_NEXT',
              nextDueMonth: nextCycle.dueMonthIso,
              remainderAmount,
            },
            operation.current.id,
          );
        } else if (remainderMode === 'INSTALLMENT_PLAN') {
          await onHandleRemainder(
            {
              mode: 'INSTALLMENT_PLAN',
              nextDueMonth: nextCycle.dueMonthIso,
              installmentCount: parsedPlanCount,
              installmentAmount: effectivePlanInstallmentAmount,
              totalFinancedAmount,
              remainderPrincipal: remainderAmount,
            },
            operation.current.id,
          );
        }
      }
      onClose();
    } catch (cause: any) {
      setError(serverErrorMessage(cause, 'Não foi possível registrar o pagamento.'));
    } finally {
      setLoading(false);
    }
  };

  return createPortal((
    <div role="dialog" aria-modal="true" data-modal-open="true"
      className="fixed inset-0 z-[2000] flex flex-col justify-end sm:justify-center sm:items-center bg-slate-950/85 sm:p-4 backdrop-blur-sm overflow-hidden"
      {...backdropHandlers}>
      <div ref={guard.containerRef} className="flex max-h-[100dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-800 bg-slate-900 shadow-2xl sm:max-h-[92dvh] sm:max-w-md sm:rounded-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 p-4">
          <div className="flex gap-2 items-center">
            <AppIcon name="paid" size={24} />
            <div>
              <h2 className="text-sm font-bold text-white">Pagamento de fatura</h2>
              <p className="text-xs text-slate-400">{card.nickname} •••• {card.last_four || '----'}</p>
            </div>
          </div>
          <button type="button" onClick={requestClose} aria-label="Fechar" disabled={loading} className="cf-motion-press rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"><X size={18} /></button>
        </div>
        <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-5">
          <div className="text-center rounded-xl border border-slate-800 bg-slate-950 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Saldo da fatura ainda em aberto</p>
            <strong className="block text-2xl font-black text-emerald-400">{formatMoney(remaining)}</strong>
            <p className="text-xs text-slate-500 mt-1">
              Vencimento: {dueDate ? dueDate.split('-').reverse().join('/') : 'Não informado'}
              {minimumPayment != null && Number(minimumPayment) > 0 && ` · Mínimo: ${formatMoney(Number(minimumPayment))}`}
            </p>
          </div>
          <label className="block space-y-1.5">
            <span className="block text-[11px] font-bold uppercase text-slate-300">Quanto foi pago?</span>
            <div className="flex gap-2">
              <input required inputMode="decimal" autoComplete="off" value={paymentText}
                onChange={event => {
                  const input = event.currentTarget;
                  const next = resolveLiveBrazilianCentsChange(input.value, paymentText, (event.nativeEvent as InputEvent).inputType);
                  if (!next) return;
                  setPaymentText(next.value); setAmountError(''); setPlanError(''); setError('');
                  requestAnimationFrame(() => {
                    if (document.activeElement === input) input.setSelectionRange(next.caret, next.caret);
                  });
                }}
                onBlur={(event) => { try { setPaymentText(formatWalletMoneyInput(event.target.value)); } catch {} }}
                placeholder="0,00" aria-label="Valor do pagamento parcial"
                aria-invalid={Boolean(amountError)} aria-describedby={amountError?fieldId+'-amount':undefined}
                className={invalidFieldClass("min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-base text-white outline-none focus:border-emerald-500",Boolean(amountError))} />
              {minimumPayment != null && Number(minimumPayment) > 0 && Number(minimumPayment) < remaining && (
                <button
                  type="button"
                  onClick={() => {setPaymentText(Number(minimumPayment).toFixed(2).replace('.', ','));setAmountError('');setPlanError('');}}
                  className="cf-motion-press rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:bg-slate-800"
                >
                  Mínimo
                </button>
              )}
              <button type="button" onClick={() => {setPaymentText(remaining.toFixed(2).replace('.', ','));setAmountError('');setPlanError('');}}
                className="cf-motion-press rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:bg-slate-800">Total</button>
            </div>
            <FieldError id={fieldId+'-amount'} message={amountError}/>
          </label>
          <label className="block space-y-1.5">
            <span className="block text-[11px] font-bold uppercase text-slate-300">Data do pagamento</span>
            <input required type="date" max={businessDateInManaus()} value={paymentDate}
              aria-label="Data do pagamento"
              aria-invalid={Boolean(dateError)} aria-describedby={dateError?fieldId+'-date':undefined}
              onChange={event => { setPaymentDate(event.target.value); setDateError(''); setError(''); }}
              className={invalidFieldClass("w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-base text-white outline-none focus:border-emerald-500 [color-scheme:dark]",Boolean(dateError))} />
            <FieldError id={fieldId+'-date'} message={dateError}/>
          </label>
          <div className="block space-y-1.5">
            <span className="block text-[11px] font-bold uppercase text-slate-300">Origem do pagamento</span>
            <SelectOptionList
              ariaLabel="Origem do pagamento"
              value={accountId}
              placeholder="Selecione a origem"
              options={[
                { value: 'MANUAL', label: 'Pagamento já realizado (registro manual)', subtitle: 'Sem débito em conta', icon: <WalletOptionGlyph name="notes" /> },
                ...accounts.map((account) => ({
                  value: account.id,
                  label: account.nickname,
                  subtitle: 'Saldo disponível',
                  rightValue: formatMoney(account.balance),
                  icon: <WalletAccountLogo account={account} />,
                })),
              ]}
              onChange={setAccountId}
            />
          </div>
          {accountId === 'MANUAL'
            ? <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                Use somente para registrar um pagamento realmente realizado. Nenhuma conta bancária será debitada no CapitalFlow.
              </p>
            : <p className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-slate-400">
                O pagamento será abatido da conta selecionada e liberará o mesmo valor do limite utilizado do cartão.
              </p>}

          {/* Destino do saldo restante (pagamento parcial / parcelamento de fatura — estilo Minhas Finanças) */}
          {isPartialPayment && onHandleRemainder && (
            <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-300">Saldo restante: {formatMoney(remainderAmount)}</span>
                <span className="text-[11px] text-slate-400">O que fazer com o restante?</span>
              </div>
              <div role="radiogroup" aria-label="O que fazer com o restante" className="grid grid-cols-1 gap-1.5">
                {([
                  { mode: 'KEEP_IN_CURRENT', icon: 'clock', label: 'Manter restante em aberto nesta fatura' },
                  { mode: 'ROLL_TO_NEXT', icon: 'transfer', label: `Mover restante para a próxima fatura (${nextCycle.label})` },
                  { mode: 'INSTALLMENT_PLAN', icon: 'calendar', label: `Parcelar fatura restante a partir de ${nextCycle.label}` },
                ] as { mode: typeof remainderMode; icon: AppIconName; label: string }[]).map(option => {
                  const selected = remainderMode === option.mode;
                  return (
                    <button key={option.mode} type="button" role="radio" aria-checked={selected}
                      onClick={() => setRemainderMode(option.mode)}
                      className={`cf-motion-press flex min-h-11 w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-blue-400 ${
                        selected ? 'border-blue-500/70 bg-blue-500/15 text-white' : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600'
                      }`}>
                      <WalletOptionGlyph name={option.icon} />
                      <span className="min-w-0 flex-1">{option.label}</span>
                      {selected && <Check size={15} className="shrink-0 text-blue-300" />}
                    </button>
                  );
                })}
              </div>

              {remainderMode === 'INSTALLMENT_PLAN' && (
                <div className="grid grid-cols-2 gap-2 border-t border-slate-800 pt-2.5 text-xs">
                  <label className="space-y-1 text-slate-300">
                    <span className="block text-[11px] font-semibold">Nº de parcelas</span>
                    <input
                      type="number"
                      min={2}
                      max={24}
                      value={planInstallments}
                      onChange={(e) => {setPlanInstallments(e.target.value);setPlanError('');}}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
                    />
                  </label>
                  <label className="space-y-1 text-slate-300">
                    <span className="block text-[11px] font-semibold">Valor de cada parcela (R$)</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={planInstallmentValue}
                      onChange={event => {
                         const input = event.currentTarget;
                         const next = resolveLiveBrazilianCentsChange(input.value, planInstallmentValue, (event.nativeEvent as InputEvent).inputType);
                         if (!next) return;
                         setPlanInstallmentValue(next.value);setPlanError('');
                         requestAnimationFrame(() => {
                           if (document.activeElement === input) input.setSelectionRange(next.caret, next.caret);
                         });
                       }}
                      onBlur={(e) => {
                        try { setPlanInstallmentValue(formatWalletMoneyInput(e.target.value)); } catch {}
                      }}
                      placeholder={defaultPerInstallment.toFixed(2).replace('.', ',')}
                      aria-invalid={Boolean(planError)} aria-describedby={planError?fieldId+'-plan':undefined}
                      className={invalidFieldClass("w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white",Boolean(planError))}
                    />
                    <FieldError id={fieldId+'-plan'} message={planError}/>
                  </label>
                  <p className="col-span-2 text-[11px] text-amber-200/90">
                    Serão lançadas <strong>{parsedPlanCount}x de {formatMoney(effectivePlanInstallmentAmount)}</strong> (total {formatMoney(totalFinancedAmount)}) a partir de <span className="capitalize">{nextCycle.label}</span>.
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between text-xs border-t border-slate-800 pt-3">
            <span className="text-slate-400">Restante após registrar</span>
            <strong className="text-white">{formatMoney(isValid ? remaining - amount : remaining)}</strong>
          </div>
          </div>
          <footer className="shrink-0 border-t border-slate-800 bg-slate-950/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <FormErrorSummary message={error || amountError || dateError || planError}/>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={requestClose} disabled={loading} className="cf-motion-press min-h-11 rounded-lg bg-slate-800 px-3 py-3 text-xs font-semibold text-slate-200 hover:bg-slate-700">Cancelar</button>
              <button type="submit" disabled={loading}
                className="cf-motion-press flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-3 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40">
                {loading ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                {loading ? 'Confirmando...' : 'Confirmar'}
              </button>
            </div>
          </footer>
        </form>
      </div>
      <UnsavedChangesConfirm open={guard.confirmOpen} onContinue={guard.continueEditing} onDiscard={guard.discard} />
    </div>
  ), document.body);
};
