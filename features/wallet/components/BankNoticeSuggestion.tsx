import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BankLogo } from '../../../components/wallet/BankLogo';
import { ArrowDownToLine, ArrowUpFromLine, CheckCircle2, CreditCard, Landmark } from 'lucide-react';
import { PrivateMoney } from '../../../contexts/FinancialPrivacyContext';
import { formatMoney } from '../../../utils/formatters';
import { businessDateInManaus } from '../../../utils/businessDate';
import { QuickIncomeForm } from './QuickIncomeModal';
import { useWalletSnapshot } from '../hooks/useWalletSnapshot';
import {
  resolveBankNotice, type CapturedBankNotice,
} from '../bankNotificationsBridge';
import {
  BANK_NOTICE_ACCOUNT_SUFFIX, collectExistingWalletEntries, findBankNoticeDuplicate,
  findCrossSourceDuplicate, bankNoticeOriginNote,
  type BankNoticeDuplicateMatch,
} from '../domain/bankNoticeDuplicates';
import {
  BANK_NOTICE_STATUS_LABEL, bankNoticePrefillAmountText, flipBankNoticeDirection,
  matchBankNoticeAccount, matchBankNoticeCard, normalizeBankNoticeStatus,
  suggestInvoicePayment, type InvoiceCycleOption,
} from '../domain/bankNoticeReview';
import { categoryFitsDirection } from '../domain/walletCategories';
import { suggestWalletAccountCategory } from '../domain/suggestWalletAccountCategory';
import { parseWalletMoney } from '../utils/parseWalletMoney';
import {
  getEffectiveInvoiceCycles, resolvePurchaseInvoiceMonth,
} from '../../../components/wallet/invoiceStatementDomain';
import { personalWalletService } from '../../../services/personalWallet.service';
import { Modal, modalPrimaryActionClass, modalSecondaryActionClass } from '../../../components/ui/Modal';
import { SelectOptionList } from '../../../components/ui/SelectOptionList';
import { CategoryPickerField } from '../../../components/wallet/CategoryIconPicker';
import { FinancialCalculatorInput } from '../../../components/forms/FinancialCalculatorInput';
import { WalletAccountLogo, WalletCardLogo, WalletOptionGlyph } from '../../../components/wallet/WalletAccountLogo';
import { notifyFinancialDataChanged } from '../../../utils/appSyncEvents';

/**
 * Peças compartilhadas do radar de notificações: o cartão de sugestão com
 * veredito (já existe lançamento igual / provável duplicidade / novo) e a
 * conferência pré-preenchida. A página do radar, o histórico e a folha
 * automática mobile usam exatamente o mesmo componente — nenhuma regra
 * duplicada e nada lança/baixa sozinho: só o formulário confirmado
 * escreve, pela RPC oficial de cada fluxo.
 *
 * Conferência em UMA janela suspensa (23/12/2026, pedido do Sócrates):
 * direção (Recebimento/Pagamento), classificação (Despesa/Pagamento de
 * fatura), conta/cartão, categoria, valor, data e descrição na mesma
 * folha, confirmar direto — sem passo "Continuar" para outra janela.
 * O valor da notificação abre sempre pré-preenchido e editável.
 * Categorias filtradas pela direção: receita só de receita, despesa só
 * de despesa (empréstimo concedido é saída). Saída que casa com fatura
 * do mesmo banco classifica "Pagamento de fatura" com cartão/fatura
 * pré-selecionados, baixa parcial pela RPC oficial sem despesa nova;
 * recebimento oferece entrada comum ou cliente/contrato/acordo com
 * pagador pré-sugerido, na mesma folha. Desfecho vira estado no
 * histórico persistido (confirmada/ignorada/vinculada), nunca some nem
 * reoferece confirmado. Idempotência: o request_id deriva da
 * notificação e não muda ao editar — confirmar de novo não duplica.
 */

const notificationRequestId = (id: string) => {
  const hex = id.slice(0, 32);
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-4' + hex.slice(13, 16) +
    '-a' + hex.slice(17, 20) + '-' + hex.slice(20, 32);
};

const localIsoDate = (timestamp: number): string => businessDateInManaus(new Date(timestamp));

export type BankNoticeVerdict = {
  duplicate: BankNoticeDuplicateMatch | null;
  cross: CapturedBankNotice | null;
};

/**
 * Veredito por sugestão a partir da fonte comum (Supabase): lançamento
 * confirmado em qualquer app marca "já existe"; mesma compra notificada
 * por duas fontes marca "provável duplicidade". Sem snapshot (leitura
 * falhou), tudo cai em "novo" e nunca bloqueia conferir/lançar.
 */
export function useBankNoticeVerdicts(
  items: CapturedBankNotice[],
  snapshot: Parameters<typeof collectExistingWalletEntries>[0] | null | undefined,
): Map<string, BankNoticeVerdict> {
  const existingEntries = useMemo(
    () => (snapshot ? collectExistingWalletEntries(snapshot) : []), [snapshot]);
  return useMemo(() => new Map(items.map(item => {
    const duplicate = findBankNoticeDuplicate(item, existingEntries);
    return [item.id, {
      duplicate,
      cross: duplicate ? null : findCrossSourceDuplicate(item, items),
    }] as const;
  })), [items, existingEntries]);
}

const inputClass = 'mt-1 w-full min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-blue-500';
const labelClass = 'block min-w-0 text-xs font-semibold text-slate-300';

const Segmented = <T extends string,>({ label, value, options, onChange }: {
  label: string; value: T;
  options: readonly (readonly [T, string, React.ReactNode?])[];
  onChange: (next: T) => void;
}) => (
  <div>
    <span className="mb-1.5 block text-xs font-semibold text-slate-300">{label}</span>
    <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950 p-1" role="tablist" aria-label={label}>
      {options.map(([optionValue, optionLabel, icon]) =>
        <button key={optionValue} type="button" role="tab" aria-selected={value === optionValue}
          onClick={() => onChange(optionValue)}
          className={'flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold '
            + (value === optionValue ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800')}>
          {icon}{optionLabel}
        </button>)}
    </div>
  </div>
);

export const BankNoticeReview: React.FC<{
  item: CapturedBankNotice; onClose: () => void; onRecorded: () => Promise<void>;
}> = ({ item, onClose, onRecorded }) => {
  const { data, loading, error, refresh } = useWalletSnapshot();
  const [direction, setDirection] = useState<'IN' | 'OUT'>(item.direction || 'OUT');
  const [classification, setClassification] = useState<'EXPENSE' | 'INVOICE'>('EXPENSE');
  const [paymentMode, setPaymentMode] = useState<'CARD' | 'ACCOUNT'>(item.mode || 'ACCOUNT');
  const [awaitingClientPayment, setAwaitingClientPayment] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  // Valor, data e descrição da notificação já preenchidos ao abrir.
  const [amountText, setAmountText] = useState(() => bankNoticePrefillAmountText(item.cents));
  const [date, setDate] = useState(() => localIsoDate(item.at));
  const [description, setDescription] = useState(
    () => item.merchant || 'Despesa identificada por notificação do ' + item.institution);
  const [category, setCategory] = useState(() => {
    if (['Uber', '99 (corridas)'].includes(item.institution)) return 'Transporte';
    const suggested = suggestWalletAccountCategory(item.merchant || '', false);
    return suggested && categoryFitsDirection(suggested, 'OUT') ? suggested : 'Outros';
  });
  const [installmentCount, setInstallmentCount] = useState('1');
  const [expenseAccountId, setExpenseAccountId] = useState('');
  const [expenseCardId, setExpenseCardId] = useState('');
  const [invoiceCardId, setInvoiceCardId] = useState('');
  const [dueMonth, setDueMonth] = useState('');
  const [invoiceAccountId, setInvoiceAccountId] = useState('MANUAL');
  const recordedRef = useRef(false);
  const requestId = useMemo(() => notificationRequestId(item.id), [item.id]);

  const effective = useMemo<CapturedBankNotice>(() => direction === (item.direction || 'OUT')
    ? item : flipBankNoticeDirection(item), [item, direction]);

  const cycles = useMemo<InvoiceCycleOption[]>(() => {
    if (!data) return [];
    return data.cards.flatMap(card =>
      getEffectiveInvoiceCycles(card.id, data.expenses, data.installments)
        .filter(cycle => cycle.amount > 0)
        .map(cycle => ({
          cardId: card.id, dueMonth: cycle.dueMonth,
          amountCents: Math.round(cycle.amount * 100),
        })));
  }, [data]);

  const invoiceSuggestion = useMemo(
    () => suggestInvoicePayment(effective, data?.cards || [], cycles),
    [effective, data?.cards, cycles]);

  // Classificação automática ao abrir/trocar direção; escolha manual vence
  // até a direção mudar de novo.
  useEffect(() => {
    setClassification(invoiceSuggestion.classified ? 'INVOICE' : 'EXPENSE');
    setInvoiceCardId(invoiceSuggestion.cardId || '');
    setDueMonth(invoiceSuggestion.dueMonth || '');
    const suggestedCard = data?.cards.find(card => card.id === invoiceSuggestion.cardId);
    setInvoiceAccountId(suggestedCard?.account_id
      || (data ? matchBankNoticeAccount(item, data.accounts)?.id : undefined) || 'MANUAL');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direction, invoiceSuggestion.classified]);

  // Conta/cartão do mesmo banco pré-selecionados quando o casamento é
  // único; carteira intermediária (Samsung Pay) deixa a escolha visível.
  useEffect(() => {
    if (!data) return;
    setExpenseAccountId(current => current || matchBankNoticeAccount(item, data.accounts)?.id || '');
    setExpenseCardId(current => current || matchBankNoticeCard(item, data.cards)?.id || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const verdicts = useBankNoticeVerdicts([effective], data);
  const verdict = verdicts.get(effective.id) || { duplicate: null, cross: null };

  const finishConfirmed = async () => {
    if (recordedRef.current) return;
    recordedRef.current = true;
    try {
      await resolveBankNotice(item.id, 'CONFIRMED');
      await onRecorded();
    } catch (cause) {
      // Baixa já gravada é idempotente (mesmo request_id); liberar a
      // trava permite concluir o registro do estado numa nova tentativa.
      recordedRef.current = false;
      throw cause;
    }
  };
  const finishAndClose = async () => { await finishConfirmed(); onClose(); };

  // Baixa de parcela de contrato acontece no PaymentManagerModal oficial;
  // o evento de pagamento gravado conclui esta conferência como
  // confirmada (não reoferece). Cancelar lá mantém a sugestão pendente.
  useEffect(() => {
    if (!awaitingClientPayment) return;
    const onPaymentRecorded = () => { void finishAndClose(); };
    window.addEventListener('capitalflow:payment-recorded', onPaymentRecorded);
    return () => window.removeEventListener('capitalflow:payment-recorded', onPaymentRecorded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awaitingClientPayment]);

  if (loading && !data) return <div role="status" className="fixed inset-0 z-[2200] grid place-items-center bg-slate-950/85 text-white">
    Preparando conferência...
  </div>;
  if (!data || error) return <div role="alert" className="fixed inset-0 z-[2200] grid place-items-center bg-slate-950/90 p-4">
    <div className="w-full max-w-sm rounded-xl bg-slate-900 p-4 text-sm text-rose-200">
      Não foi possível carregar as contas e cartões.
      <div className="mt-3 flex gap-2">
        <button type="button" className="rounded-lg border border-slate-600 px-4 py-2" onClick={onClose}>Fechar</button>
        <button type="button" className="rounded-lg bg-blue-600 px-4 py-2 text-white" onClick={() => void refresh()}>Tentar novamente</button>
      </div>
    </div>
  </div>;

  const activeCards = data.cards.filter(card => String(card.status || '').toUpperCase() !== 'ARCHIVED');
  const amount = (() => { try { return parseWalletMoney(amountText); } catch { return NaN; } })();
  const amountCents = Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : item.cents;
  const cardCycles = cycles.filter(cycle => cycle.cardId === invoiceCardId)
    .sort((a, b) => a.dueMonth.localeCompare(b.dueMonth));
  const selectedCycle = cardCycles.find(cycle => cycle.dueMonth === dueMonth) || null;
  const aboveInvoice = Boolean(selectedCycle && amountCents > selectedCycle.amountCents);
  const invoiceReady = classification !== 'INVOICE'
    || Boolean(invoiceCardId && selectedCycle && !aboveInvoice);

  const confirmOut = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setFormError('');
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('Confira o valor: ele precisa ser maior que R$ 0,00.');
      return;
    }
    if (!date) { setFormError('Informe a data do lançamento.'); return; }
    setSaving(true);
    try {
      if (classification === 'INVOICE') {
        if (!invoiceCardId || !selectedCycle) {
          setFormError('Escolha o cartão e a fatura desta baixa.');
          return;
        }
        if (aboveInvoice) {
          setFormError('O valor é maior que o saldo desta fatura. Confira cartão e fatura.');
          return;
        }
        await personalWalletService.payInvoicePartial(
          invoiceCardId, selectedCycle.dueMonth,
          invoiceAccountId === 'MANUAL' ? null : invoiceAccountId, amount, requestId, date);
      } else if (paymentMode === 'ACCOUNT') {
        if (!expenseAccountId) { setFormError('Escolha a conta de onde saiu o valor.'); return; }
        const clean = description.trim() || 'Despesa identificada por notificação do ' + item.institution;
        await personalWalletService.recordAccountOperation({
          type: 'EXPENSE',
          fromAccountId: expenseAccountId,
          toAccountId: null,
          amount,
          // A operação em conta não tem campo de observação na RPC atual:
          // a origem da notificação vai como sufixo visível na descrição,
          // para o outro app reconhecer o lançamento como já feito.
          description: clean.includes(BANK_NOTICE_ACCOUNT_SUFFIX)
            ? clean : `${clean} ${BANK_NOTICE_ACCOUNT_SUFFIX}`,
          category,
          date,
          requestId,
        });
      } else {
        const card = activeCards.find(entry => entry.id === expenseCardId);
        if (!card) { setFormError('Escolha o cartão da compra.'); return; }
        const installments = Math.min(48, Math.max(1, Math.trunc(Number(installmentCount) || 1)));
        await personalWalletService.createExpense({
          description: description.trim() || 'Despesa identificada por notificação do ' + item.institution,
          amount,
          category,
          expense_date: date,
          due_date: resolvePurchaseInvoiceMonth({
            purchaseDate: date, today: businessDateInManaus(),
            closingDay: card.closing_day ?? null, dueDay: card.due_day ?? null, card,
          }),
          account_id: null,
          card_id: card.id,
          status: 'PENDING',
          installment_count: installments,
          notes: bankNoticeOriginNote(item.institution),
          requestId,
        });
      }
      notifyFinancialDataChanged({ wallet: true, capital: paymentMode === 'ACCOUNT' });
      await finishAndClose();
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Não foi possível confirmar o lançamento.');
    } finally {
      setSaving(false);
    }
  };

  const accountOptions = data.accounts.filter(account => !account.archived_at).map(account => ({
    value: account.id,
    label: account.nickname,
    subtitle: 'Saldo disponível',
    rightValue: formatMoney(Number(account.balance || 0)),
    icon: <WalletAccountLogo account={account} />,
  }));
  const cardOptions = activeCards.map(card => ({
    value: card.id,
    label: `${card.nickname}${card.last_four ? ` •••• ${card.last_four}` : ''}`,
    subtitle: card.issuer || undefined,
    icon: <WalletCardLogo card={card} accounts={data.accounts} />,
  }));

  return <Modal onClose={onClose} title="Conferir notificação"
    subtitle={`${item.institution} · ${localIsoDate(item.at).split('-').reverse().join('/')}`}
    icon={<BankLogo name={item.institution} size="sm"/>} size="lg" busy={saving}
    guardUnsavedChanges footerMode="custom"
    footer={<div className="grid min-w-0 grid-cols-2 gap-2">
      <button type="button" onClick={onClose} disabled={saving}
        className={modalSecondaryActionClass + ' min-w-0 px-2'}>
        Agora não
      </button>
      {direction === 'OUT'
        ? <button type="submit" form="bank-notice-review-form" disabled={saving || !invoiceReady}
            className={modalPrimaryActionClass + ' min-w-0 px-2 disabled:opacity-50'}>
            <ArrowUpFromLine size={16}/>{saving ? 'Confirmando...' : 'Confirmar lançamento'}
          </button>
        : <span className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-emerald-600/15 px-2 text-xs font-semibold text-emerald-200">
            <ArrowDownToLine size={16}/>Confirme no formulário
          </span>}
    </div>}>
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-sm font-semibold text-white">
          {item.payer || item.merchant || item.institution}
        </p>
        <strong className="shrink-0 text-base text-white">
          <PrivateMoney value={formatMoney(item.cents / 100)}/>
        </strong>
      </div>
      <p className="text-xs leading-relaxed text-slate-300">
        {verdict.duplicate
          ? <>Veredito: <strong className="text-emerald-300">já existe lançamento igual</strong> ({verdict.duplicate.entry.description}). Lançar mesmo assim continua possível.</>
          : verdict.cross
            ? <>Veredito: <strong className="text-amber-300">provável duplicidade</strong> de outra fonte no radar.</>
            : <>Veredito: <strong className="text-blue-300">novo</strong> — nenhum lançamento igual encontrado.</>}
      </p>
      <Segmented label="Direção" value={direction}
        options={[
          ['IN', 'Recebimento', <ArrowDownToLine key="in" size={15}/>],
          ['OUT', 'Pagamento', <ArrowUpFromLine key="out" size={15}/>],
        ] as const}
        onChange={next => {
          setDirection(next); setFormError('');
          // Pagamento invertido de recebimento é débito/Pix em conta.
          if (next === 'OUT') setPaymentMode(next === (item.direction || 'OUT') ? item.mode : 'ACCOUNT');
        }} />
      <p className="-mt-2 text-[11px] text-slate-400">
        Se a notificação abriu trocada, inverta aqui: veredito, categorias e contas recalculam na mesma janela.
      </p>

      {direction === 'IN' ? <>
        <QuickIncomeForm
          key={item.id + direction}
          notificationPrefill={{
            amountCents,
            description: (item.payer || item.merchant
              || 'Recebimento identificado por notificação do ' + item.institution)
              + ' ' + BANK_NOTICE_ACCOUNT_SUFFIX,
            date,
            requestId,
            institution: item.institution,
            cardLastFour: item.cardLastFour,
            payer: item.payer || item.merchant,
          }}
          onClose={() => undefined}
          onSaved={finishAndClose}
          onClientPaymentOpened={() => setAwaitingClientPayment(true)}
        />
        {awaitingClientPayment && <p role="status" className="rounded-lg border border-blue-800/50 bg-blue-950/20 px-3 py-2 text-xs text-blue-200">
          Aguardando a baixa do contrato na tela oficial. Se cancelar lá, esta
          sugestão continua pendente no radar.
        </p>}
      </> : <form id="bank-notice-review-form" onSubmit={confirmOut} className="space-y-4">
        <Segmented label="Classificação" value={classification}
          options={[
            ['EXPENSE', 'Despesa', <ArrowUpFromLine key="expense" size={15}/>],
            ['INVOICE', 'Pagamento de fatura', <CreditCard key="invoice" size={15}/>],
          ] as const}
          onChange={next => { setClassification(next); setFormError(''); }} />
        {invoiceSuggestion.classified && classification === 'INVOICE' && <p className="-mt-2 text-[11px] text-blue-200">
          {invoiceSuggestion.reason === 'exact-amount'
            ? 'Valor igual ao de uma fatura do mesmo banco.'
            : 'O texto da notificação indica pagamento de fatura.'}
          {invoiceSuggestion.ambiguous ? ' Há mais de uma fatura com esse valor — confira a escolhida.' : ''}
        </p>}

        <div className="grid grid-cols-2 gap-3">
          <label className={labelClass}>Valor (R$)
            <FinancialCalculatorInput required centsEntry autoComplete="off"
              className={inputClass} value={amountText} fieldLabel="valor da notificação"
              placeholder="0,00" disabled={saving}
              onCommit={next => { setAmountText(next); setFormError(''); }} />
          </label>
          <label className={labelClass}>{classification === 'INVOICE' ? 'Data do pagamento' : 'Data'}
            <input required type="date" max={businessDateInManaus()} aria-label={classification === 'INVOICE' ? 'Data do pagamento' : 'Data do lançamento'}
              className={inputClass} value={date} disabled={saving}
              onChange={event => { setDate(event.target.value); setFormError(''); }} />
          </label>
        </div>

        {classification === 'INVOICE' ? <>
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-300">Cartão</span>
            <SelectOptionList ariaLabel="Cartão da fatura" value={invoiceCardId}
              placeholder="Selecione o cartão" options={cardOptions}
              onChange={next => {
                setInvoiceCardId(next);
                const nextCycles = cycles.filter(cycle => cycle.cardId === next)
                  .sort((a, b) => a.dueMonth.localeCompare(b.dueMonth));
                const exactCycle = nextCycles.find(cycle => cycle.amountCents === amountCents);
                setDueMonth((exactCycle || nextCycles[0])?.dueMonth || '');
                const card = activeCards.find(entry => entry.id === next);
                if (card?.account_id) setInvoiceAccountId(card.account_id);
              }}/>
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-300">Fatura</span>
            <SelectOptionList ariaLabel="Fatura" value={dueMonth}
              placeholder={invoiceCardId ? 'Selecione a fatura' : 'Escolha o cartão antes'}
              disabled={!invoiceCardId || !cardCycles.length}
              options={cardCycles.map(cycle => ({
                value: cycle.dueMonth,
                label: `Vencimento ${cycle.dueMonth.slice(0, 7).split('-').reverse().join('/')}`,
                rightValue: formatMoney(cycle.amountCents / 100),
              }))}
              onChange={setDueMonth}/>
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-300">Origem do pagamento</span>
            <SelectOptionList ariaLabel="Origem do pagamento" value={invoiceAccountId}
              placeholder="Selecione a origem"
              options={[
                { value: 'MANUAL', label: 'Pagamento já realizado (registro manual)', subtitle: 'Sem débito em conta', icon: <WalletOptionGlyph name="notes" /> },
                ...accountOptions,
              ]}
              onChange={setInvoiceAccountId}/>
          </div>
          {aboveInvoice && <p role="alert" className="rounded-lg border border-amber-500/50 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
            O valor é maior que o saldo desta fatura. Confira cartão e fatura —
            a baixa não passa do saldo em aberto.
          </p>}
          <p className="text-[11px] leading-relaxed text-slate-400">
            A baixa usa o pagamento de fatura oficial, libera limite e não cria despesa nova.
            Valor menor que a fatura é baixa parcial. Nada baixa sem você confirmar.
          </p>
        </> : <>
          <Segmented label="Saiu de" value={paymentMode}
            options={[
              ['CARD', 'Cartão de crédito', <CreditCard key="card" size={15}/>],
              ['ACCOUNT', 'Conta / Pix', <Landmark key="account" size={15}/>],
            ] as const}
            onChange={next => { setPaymentMode(next); setFormError(''); }} />
          {paymentMode === 'CARD' ? <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
            <div className="min-w-0">
              <span className="mb-1.5 block text-xs font-semibold text-slate-300">Cartão</span>
              <SelectOptionList ariaLabel="Cartão da compra" value={expenseCardId}
                placeholder="Selecione o cartão" options={cardOptions}
                onChange={next => { setExpenseCardId(next); setFormError(''); }}/>
            </div>
            <label className={labelClass}>Parcelas
              <input type="number" min={1} max={48} inputMode="numeric"
                aria-label="Quantidade de parcelas" className={inputClass}
                value={installmentCount} disabled={saving}
                onChange={event => setInstallmentCount(event.target.value)} />
            </label>
          </div> : <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-300">Conta de origem</span>
            <SelectOptionList ariaLabel="Conta de origem" value={expenseAccountId}
              placeholder="Selecione a conta" options={accountOptions}
              onChange={next => { setExpenseAccountId(next); setFormError(''); }}/>
          </div>}
          <label className={labelClass}>Descrição
            <input required maxLength={240} className={inputClass} value={description}
              disabled={saving} placeholder="Ex.: Compra identificada na notificação"
              onChange={event => { setDescription(event.target.value); setFormError(''); }} />
          </label>
          <CategoryPickerField value={category} onChange={setCategory} />
        </>}
        {formError && <p role="alert" className="rounded-lg border border-rose-800/40 bg-rose-950/30 p-3 text-xs text-rose-200">{formError}</p>}
      </form>}
    </div>
  </Modal>;
};

const datetime = (timestamp: number) => new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
}).format(new Date(timestamp));

export const BankNoticeSuggestionCard: React.FC<{
  item: CapturedBankNotice;
  verdict: BankNoticeVerdict;
  busy?: boolean;
  /** Mostra o selo de estado (histórico). */
  showStatus?: boolean;
  onReview: (item: CapturedBankNotice) => void;
  /** Ignorar: sai dos pendentes e fica no histórico como ignorada. */
  onIgnore: (item: CapturedBankNotice) => void;
  /** Vincular ao existente/outra sugestão: fica no histórico como vinculada. */
  onLink: (item: CapturedBankNotice) => void;
  /** Descartar do histórico (só na tela de histórico). */
  onDiscard?: (item: CapturedBankNotice) => void;
}> = ({ item, verdict, busy = false, showStatus = false, onReview, onIgnore, onLink, onDiscard }) => {
  const { duplicate, cross } = verdict;
  const status = normalizeBankNoticeStatus(item.status);
  const canReview = status === 'PENDING' || status === 'IGNORED';
  return <article className="rounded-xl border border-slate-700 bg-slate-950 p-3">
    <div className="flex min-w-0 items-center justify-between gap-2">
      <BankLogo name={item.institution} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-white">
          {item.payer || item.merchant || item.institution}
          {showStatus && <span className="ml-2 rounded-full bg-slate-700/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-200">{BANK_NOTICE_STATUS_LABEL[status]}</span>}
          {duplicate && <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">Já existe lançamento igual</span>}
          {cross && <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">Provável duplicidade</span>}
          {!duplicate && !cross && <span className="ml-2 rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-300">Novo</span>}
        </p>
        <p className="text-xs text-slate-400">{item.institution} · {datetime(item.at)} · {item.direction === 'IN' ? 'Possível recebimento' : item.invoiceHint ? 'Possível pagamento de fatura' : item.mode === 'CARD' ? 'Possível compra no cartão' : 'Possível débito ou Pix'}{item.cardLastFour ? ` final ${item.cardLastFour}` : ''}</p>
      </div>
      <strong className="shrink-0 text-sm text-white"><PrivateMoney value={formatMoney(item.cents / 100)}/></strong>
    </div>
    {duplicate ? <>
      <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-emerald-200">
        <CheckCircle2 size={14} className="mt-px shrink-0"/>
        <span>
          Parece já lançado: <strong>{duplicate.entry.description}</strong>
          {' · '}<PrivateMoney value={formatMoney(duplicate.entry.amountCents / 100)}/>
          {' · '}{duplicate.entry.dateIso.split('-').reverse().join('/')}
          {' '}({duplicate.reasons.join(', ')}). Se foi outra compra igual, lance mesmo assim.
        </span>
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {canReview && <button type="button" disabled={busy}
          onClick={() => onLink(item)}
          className="min-h-11 flex-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white disabled:opacity-50">
          Vincular ao existente
        </button>}
        {canReview && <button type="button" onClick={() => onReview(item)}
          className="min-h-11 flex-1 rounded-lg border border-slate-600 px-3 text-xs font-semibold text-slate-200">
          Lançar mesmo assim
        </button>}
        {status === 'PENDING' && <button type="button" disabled={busy}
          onClick={() => onIgnore(item)}
          className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 disabled:opacity-50">Ignorar</button>}
        {onDiscard && <button type="button" disabled={busy}
          onClick={() => onDiscard(item)}
          className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 disabled:opacity-50">Descartar</button>}
      </div>
    </> : <>
      {cross
        ? <p className="mt-2 text-[11px] leading-relaxed text-amber-200">
            Provável duplicidade: a mesma compra também foi notificada pelo <strong>{cross.institution}</strong> e está no radar. Confirme uma só — vincule esta à outra sugestão para não lançar duas vezes.
          </p>
        : <p className="mt-2 text-[11px] text-slate-300">Novo: nenhum lançamento igual encontrado. Confira no banco antes de registrar — a notificação não comprova o lançamento.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {canReview && <button type="button" onClick={() => onReview(item)}
          className="min-h-11 flex-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white">
          Conferir e confirmar lançamento
        </button>}
        {cross && canReview && <button type="button" disabled={busy}
          onClick={() => onLink(item)}
          className="min-h-11 flex-1 rounded-lg border border-amber-500/60 px-3 text-xs font-semibold text-amber-200 disabled:opacity-50">
          Vincular à sugestão do {cross.institution}
        </button>}
        {status === 'IGNORED' && canReview && <button type="button" disabled={busy}
          onClick={() => onLink(item)}
          className="min-h-11 rounded-lg border border-slate-600 px-3 text-xs font-semibold text-slate-200 disabled:opacity-50">Vincular</button>}
        {status === 'PENDING' && <button type="button" disabled={busy}
          onClick={() => onIgnore(item)}
          className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 disabled:opacity-50">Ignorar</button>}
        {onDiscard && <button type="button" disabled={busy}
          onClick={() => onDiscard(item)}
          className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 disabled:opacity-50">Descartar</button>}
      </div>
    </>}
  </article>;
};
