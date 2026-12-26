import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BankNoticeSourceIcon } from '../../../components/wallet/BankNoticeSourceIcon';
import {
  ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, CheckCircle2, ChevronRight, CreditCard,
  HandCoins, Landmark, Link2, Trash2, X,
} from 'lucide-react';
import { PrivateMoney } from '../../../contexts/FinancialPrivacyContext';
import { formatMoney } from '../../../utils/formatters';
import { businessDateInManaus } from '../../../utils/businessDate';
import { QuickIncomeForm, type QuickIncomeFooterState } from './QuickIncomeModal';
import { FormErrorSummary } from '../../../components/forms/FieldError';
import { GuardedCloseButton } from '../../../components/ui/unsavedChangesGuard';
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
  groupBankNoticesByDay,
  matchBankNoticeAccount, matchBankNoticeAccountCandidates, matchBankNoticeCard,
  normalizeBankNoticeStatus,
  suggestInvoicePayment, type InvoiceCycleOption,
} from '../domain/bankNoticeReview';
import { categoryFitsDirection } from '../domain/walletCategories';
import {
  bankNoticeIsWallet, bankNoticeKindLabel,
  bankNoticeRecognitionParts, probableBankNoticeCategory,
} from '../domain/bankNoticeRecognition';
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
import {
  accountInstitutionLabel, cardInstitutionLabel, installmentHintLabel,
  resolveInstallmentAmounts, type InstallmentAmountKind,
} from '../domain/installmentRecognition';
import {
  buildCardExpenseNotes, resolveCardInstallmentPlan,
} from '../utils/cardInstallmentPlan';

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
          className={'flex min-h-11 min-w-0 items-center justify-center gap-1 overflow-hidden rounded-lg px-1 text-[11px] font-semibold sm:gap-1.5 sm:px-2 sm:text-xs '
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
  const [classification, setClassification] = useState<'EXPENSE' | 'RETURNABLE' | 'TRANSFER' | 'INVOICE'>('EXPENSE');
  const [paymentMode, setPaymentMode] = useState<'CARD' | 'ACCOUNT'>(item.mode || 'ACCOUNT');
  const [awaitingClientPayment, setAwaitingClientPayment] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  // Valor, data e descrição da notificação já preenchidos ao abrir.
  const [amountText, setAmountText] = useState(() => bankNoticePrefillAmountText(item.cents));
  const [date, setDate] = useState(() => localIsoDate(item.at));
  const [description, setDescription] = useState(
    () => item.merchant
      || (item.counterparty ? `${bankNoticeKindLabel(item)} para ${item.counterparty}` : '')
      || 'Despesa identificada por notificação do ' + item.institution);
  const probableCategory = probableBankNoticeCategory(item);
  const [category, setCategory] = useState(() => {
    if (probableCategory && categoryFitsDirection(probableCategory.category, 'OUT')) {
      return probableCategory.category;
    }
    if (['Uber', '99 (corridas)'].includes(item.institution)) return 'Transporte';
    const suggested = suggestWalletAccountCategory(item.merchant || '', false);
    return suggested && categoryFitsDirection(suggested, 'OUT') ? suggested : 'Outros';
  });
  // Compra parcelada reconhecida no aviso (item 32): número/total e o
  // sentido do valor abrem pré-preenchidos e corrigíveis; ambíguo vem
  // sinalizado, nunca chutado em silêncio.
  const recognizedInstallment = item.installmentTotal && item.installmentTotal >= 2
    ? {
      number: Math.min(item.installmentTotal, Math.max(1, item.installmentNumber || 1)),
      total: item.installmentTotal,
      amountKind: (item.installmentAmountKind || 'AMBIGUOUS') as InstallmentAmountKind,
      ambiguous: Boolean(item.installmentAmbiguous || item.installmentAmountKind === 'AMBIGUOUS'),
    } : null;
  const [installmentCount, setInstallmentCount] = useState(
    () => String(recognizedInstallment?.total || 1));
  const [installmentStart, setInstallmentStart] = useState(
    () => String(recognizedInstallment?.number || 1));
  const [installmentAmountKind, setInstallmentAmountKind] = useState<'PER_INSTALLMENT' | 'TOTAL'>(
    () => recognizedInstallment?.amountKind === 'TOTAL' ? 'TOTAL' : 'PER_INSTALLMENT');
  // Ambíguo não confirma sem a pessoa escolher o sentido do valor:
  // pré-seleção visual não é decisão (revisão independente item 32).
  const [installmentKindChosen, setInstallmentKindChosen] = useState(
    () => !recognizedInstallment?.ambiguous);
  // Ambíguo (ex.: "10x" solto) também exige confirmar a parcela atual,
  // que pode ter sido presumida como 1.
  const [installmentStartConfirmed, setInstallmentStartConfirmed] = useState(
    () => !recognizedInstallment?.ambiguous);
  const [expenseAccountId, setExpenseAccountId] = useState('');
  const [expenseCardId, setExpenseCardId] = useState('');
  const [invoiceCardId, setInvoiceCardId] = useState('');
  const [dueMonth, setDueMonth] = useState('');
  const [invoiceAccountId, setInvoiceAccountId] = useState('MANUAL');
  const [transferToAccountId, setTransferToAccountId] = useState('');
  // Campo faltante destacado ao confirmar sem conta/cartão/fatura.
  const [missingField, setMissingField] = useState('');
  // Rodapé fixo único também no recebimento: o formulário espelha
  // modo/salvando/erro e a ação da aba Cliente é disparada daqui.
  const [incomeFooter, setIncomeFooter] = useState<QuickIncomeFooterState>({
    mode: 'COMMON', saving: false, error: '', clientActionLabel: '',
  });
  const clientActionRef = useRef<(() => void) | null>(null);
  const onIncomeFooterChange = React.useCallback((next: QuickIncomeFooterState) => {
    setIncomeFooter(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
  }, []);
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
  // Origem identificada do aviso (banco/cartão), para a linha de origem
  // e para ordenar as candidatas primeiro quando há ambiguidade.
  const accountCandidates = matchBankNoticeAccountCandidates(item, data.accounts);
  const identifiedAccount = matchBankNoticeAccount(item, data.accounts);
  const identifiedCard = matchBankNoticeCard(item, data.cards);
  const missing = (field: string, value: string, message: string) =>
    missingField === field && !value ? message : undefined;

  const confirmOut = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setFormError(''); setMissingField('');
    const fail = (field: string, message: string) => {
      setMissingField(field); setFormError(message);
    };
    if (!Number.isFinite(amount) || amount <= 0) {
      fail('amount', 'Confira o valor: ele precisa ser maior que R$ 0,00.');
      return;
    }
    if (!date) { fail('date', 'Informe a data do lançamento.'); return; }
    if (classification === 'INVOICE') {
      if (!invoiceCardId) { fail('invoiceCard', 'Escolha o cartão desta baixa de fatura.'); return; }
      if (!selectedCycle) { fail('invoice', 'Escolha a fatura desta baixa.'); return; }
      if (aboveInvoice) {
        fail('invoice', 'O valor é maior que o saldo desta fatura. Confira cartão e fatura.');
        return;
      }
    } else if (classification === 'TRANSFER') {
      if (!expenseAccountId) { fail('transferFrom', 'Escolha a conta de origem da transferência.'); return; }
      if (!transferToAccountId) { fail('transferTo', 'Escolha a conta de destino da transferência.'); return; }
      if (expenseAccountId === transferToAccountId) {
        fail('transferTo', 'Origem e destino precisam ser contas diferentes.'); return;
      }
    } else if (paymentMode === 'ACCOUNT' && !expenseAccountId) {
      fail('account', accountCandidates.length > 1
        ? `Há ${accountCandidates.length} contas do ${item.institution} — escolha de qual saiu o valor.`
        : 'Escolha a conta de onde saiu o valor.');
      return;
    } else if (paymentMode === 'CARD' && !activeCards.some(entry => entry.id === expenseCardId)) {
      fail('card', 'Escolha o cartão da compra.'); return;
    }
    if (classification !== 'INVOICE' && classification !== 'TRANSFER'
      && paymentMode === 'CARD') {
      const total = Number(installmentCount) || 0;
      const start = Number(installmentStart) || 0;
      if (!Number.isInteger(total) || !Number.isInteger(start)
        || total < 1 || total > 48 || start < 1 || start > total) {
        fail('installments', 'Confira as parcelas: número atual entre 1 e o total (máx. 48).');
        return;
      }
      if (total > 1 && recognizedInstallment?.ambiguous && !installmentKindChosen) {
        fail('installments', 'Reconhecimento ambíguo: escolha se o valor é o da parcela ou o total da compra.');
        return;
      }
      if (total > 1 && recognizedInstallment?.ambiguous && !installmentStartConfirmed) {
        fail('installments', 'Reconhecimento ambíguo: confirme a parcela atual antes de lançar.');
        return;
      }
    }
    setSaving(true);
    try {
      if (classification === 'INVOICE') {
        await personalWalletService.payInvoicePartial(
          invoiceCardId, selectedCycle.dueMonth,
          invoiceAccountId === 'MANUAL' ? null : invoiceAccountId, amount, requestId, date);
      } else if (classification === 'TRANSFER') {
        await personalWalletService.recordAccountOperation({
          type: 'TRANSFER',
          fromAccountId: expenseAccountId,
          toAccountId: transferToAccountId,
          amount,
          description: description.trim() || 'Transferência entre contas',
          category: 'Transferência',
          date,
          requestId,
        });
      } else if (paymentMode === 'ACCOUNT') {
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
          // Retornável: categoria explícita classifica fora do consumo
          // (a RPC manual não aceita LOAN_DISBURSEMENT; a natureza é derivada).
          category: classification === 'RETURNABLE' ? 'Empréstimo concedido' : category,
          date,
          requestId,
        });
      } else {
        const card = activeCards.find(entry => entry.id === expenseCardId)!;
        const installments = Math.min(48, Math.max(1, Math.trunc(Number(installmentCount) || 1)));
        const start = Math.min(installments,
          Math.max(1, Math.trunc(Number(installmentStart) || 1)));
        // Uma despesa só: total restante + parcelas futuras vinculadas
        // pela RPC; consumo conta uma vez, sem repetir o total por mês.
        const plan = resolveCardInstallmentPlan({
          inputAmount: amount,
          amountMode: installments > 1 && installmentAmountKind === 'PER_INSTALLMENT'
            ? 'INSTALLMENT' : 'TOTAL',
          startInstallment: installments > 1 ? start : 1,
          totalInstallments: installments,
        });
        await personalWalletService.createExpense({
          description: description.trim() || 'Despesa identificada por notificação do ' + item.institution,
          amount: plan.remainingTotalAmount,
          category: classification === 'RETURNABLE' ? 'Empréstimo concedido' : category,
          expense_date: date,
          due_date: resolvePurchaseInvoiceMonth({
            purchaseDate: date, today: businessDateInManaus(),
            closingDay: card.closing_day ?? null, dueDay: card.due_day ?? null, card,
          }),
          account_id: null,
          card_id: card.id,
          status: 'PENDING',
          installment_count: plan.remainingInstallments,
          notes: buildCardExpenseNotes(bankNoticeOriginNote(item.institution), plan),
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

  const orderedAccounts = accountCandidates.length > 1
    ? [...accountCandidates,
      ...data.accounts.filter(account => !account.archived_at
        && !accountCandidates.some(candidate => candidate.id === account.id))]
    : data.accounts.filter(account => !account.archived_at);
  const accountOptions = orderedAccounts.map(account => ({
    value: account.id,
    label: account.nickname,
    subtitle: accountInstitutionLabel(account) || 'Saldo disponível',
    rightValue: formatMoney(Number(account.balance || 0)),
    icon: <WalletAccountLogo account={account} />,
  }));
  const cardOptions = activeCards.map(card => ({
    value: card.id,
    label: `${card.nickname}${card.last_four ? ` •••• ${card.last_four}` : ''}`,
    subtitle: cardInstitutionLabel(card) || card.issuer || undefined,
    icon: <WalletCardLogo card={card} accounts={data.accounts} />,
  }));

  return <Modal onClose={onClose} title="Conferir notificação"
    subtitle={`${item.institution} · ${localIsoDate(item.at).split('-').reverse().join('/')}`}
    icon={<BankNoticeSourceIcon institution={item.institution} size="sm"/>} size="lg" busy={saving}
    guardUnsavedChanges footerMode="custom"
    footer={<div className="min-w-0">
      <FormErrorSummary message={direction === 'OUT' ? formError : incomeFooter.error}/>
      <div className="grid min-w-0 grid-cols-2 gap-2">
        <GuardedCloseButton disabled={saving || incomeFooter.saving}
          className={modalSecondaryActionClass + ' min-w-0 px-2'}>
          Agora não
        </GuardedCloseButton>
        {direction === 'OUT'
          ? <button type="submit" form="bank-notice-review-form" disabled={saving}
              className={modalPrimaryActionClass + ' min-w-0 px-2'}>
              <ArrowUpFromLine size={16}/>{saving ? 'Confirmando...' : 'Confirmar'}
            </button>
          : incomeFooter.mode === 'COMMON'
            ? <button type="submit" form="wallet-quick-income-form" disabled={incomeFooter.saving}
                className={modalPrimaryActionClass + ' min-w-0 px-2'}>
                <ArrowDownToLine size={16}/>{incomeFooter.saving ? 'Confirmando...' : 'Confirmar'}
              </button>
            : <button type="button" disabled={incomeFooter.saving}
                onClick={() => clientActionRef.current?.()}
                className={modalPrimaryActionClass + ' min-w-0 px-2'}>
                <HandCoins size={16}/>
                <span className="min-w-0 truncate">{incomeFooter.clientActionLabel}</span>
              </button>}
      </div>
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
      <p role="status" className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] leading-snug text-slate-300">
        Reconhecido: <strong className="text-white">{bankNoticeKindLabel(item)}</strong>
        {(item.counterparty || item.payer) && <>
          {' '}{direction === 'IN' ? 'de' : 'para'}{' '}
          <strong className="text-white">{item.counterparty || item.payer}</strong>
        </>}
        {probableCategory && direction === 'OUT' && classification === 'EXPENSE' && <>
          {' '}· categoria provável <strong className="text-white">{probableCategory.category}</strong>
          {' '}({probableCategory.reason}; dá para trocar abaixo)
        </>}
        {item.modeKnown === false && direction === 'OUT' && classification === 'EXPENSE' && <>
          {' '}· <strong className="text-amber-300">
            {bankNoticeIsWallet(item)
              ? 'cartão da carteira: o banco não veio no aviso, confira o cartão'
              : 'conta ou cartão não veio explícito no aviso: confira em "Saiu de"'}
          </strong>
        </>}
        <br/>
        Origem do aviso: <strong className="text-white">{item.institution}</strong>
        {item.cardLastFour ? <> · cartão final <strong className="text-white">{item.cardLastFour}</strong></> : null}
        {identifiedCard
          ? <> — cartão correspondente: <strong className="text-white">{identifiedCard.nickname}</strong>.</>
          : identifiedAccount
            ? <> — conta correspondente: <strong className="text-white">{identifiedAccount.nickname}</strong> (confira a escolha abaixo).</>
            : accountCandidates.length > 1
              ? <> — há {accountCandidates.length} contas desse banco; escolha a certa abaixo (vêm primeiro na lista).</>
              : <> — nenhuma conta/cartão correspondente encontrado; escolha abaixo.</>}
        {recognizedInstallment && direction === 'OUT' && <>
          {' '}Compra parcelada reconhecida: <strong className="text-white">
            parcela {recognizedInstallment.number} de {recognizedInstallment.total}
          </strong>
          {recognizedInstallment.ambiguous
            ? <> — <strong className="text-amber-300">confira</strong> se o valor é o da parcela ou o total da compra.</>
            : recognizedInstallment.amountKind === 'TOTAL'
              ? <> — o valor do aviso é o total da compra.</>
              : <> — o valor do aviso é o de cada parcela.</>}
        </>}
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
          onFooterStateChange={onIncomeFooterChange}
          clientActionRef={clientActionRef}
        />
        {awaitingClientPayment && <p role="status" className="rounded-lg border border-blue-800/50 bg-blue-950/20 px-3 py-2 text-xs text-blue-200">
          Aguardando a baixa do contrato na tela oficial. Se cancelar lá, esta
          sugestão continua pendente no radar.
        </p>}
      </> : <form id="bank-notice-review-form" noValidate onSubmit={confirmOut} className="space-y-4">
        <Segmented label="Classificação (natureza da saída)" value={classification}
          options={[
            ['EXPENSE', 'Consumo', <ArrowUpFromLine key="expense" size={15}/>],
            ['RETURNABLE', 'Retornável', <HandCoins key="returnable" size={15}/>],
            ['TRANSFER', 'Transferência', <ArrowLeftRight key="transfer" size={15}/>],
            ['INVOICE', 'Fatura', <CreditCard key="invoice" size={15}/>],
          ] as const}
          onChange={next => { setClassification(next); setFormError(''); }} />
        <p className="-mt-2 text-[11px] leading-relaxed text-slate-400">
          {classification === 'RETURNABLE'
            ? 'Empréstimo/capital a cliente: sai da carteira como a receber e volta com juros — não entra no seu gasto de consumo.'
            : classification === 'TRANSFER'
              ? 'Entre suas contas: não é gasto novo.'
              : classification === 'INVOICE'
                ? 'Pagamento de fatura: a compra já contou como consumo quando foi feita.'
                : 'Gasto de fato: entra no consumo do período e no teto.'}
        </p>
        {invoiceSuggestion.classified && classification === 'INVOICE' && <p className="-mt-2 text-[11px] text-blue-200">
          {invoiceSuggestion.reason === 'exact-amount'
            ? 'Valor igual ao de uma fatura do mesmo banco.'
            : invoiceSuggestion.reason === 'invoice-notice'
              ? 'Isto é um aviso de fatura (fechou/vence), ainda não é pagamento. Confirmar aqui baixa a fatura pelo valor acima; se já pagou por outro caminho, ignore a sugestão.'
              : 'O texto da notificação indica pagamento de fatura.'}
          {invoiceSuggestion.ambiguous ? ' Há mais de uma fatura com esse valor — confira a escolhida.' : ''}
        </p>}

        <div className="grid grid-cols-2 gap-3">
          <label className={labelClass}>Valor (R$)
            <FinancialCalculatorInput required centsEntry autoComplete="off"
              fieldError={missingField === 'amount' ? formError : undefined}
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
              error={missing('invoiceCard', invoiceCardId, 'Escolha o cartão desta baixa de fatura.')}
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
              error={missingField === 'invoice' && !selectedCycle ? 'Escolha a fatura desta baixa.' : undefined}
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
        </> : classification === 'TRANSFER' ? <>
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-300">Conta de origem</span>
            <SelectOptionList ariaLabel="Conta de origem da transferência" value={expenseAccountId}
              error={missing('transferFrom', expenseAccountId, 'Escolha a conta de origem da transferência.')}
              placeholder="Selecione a conta" options={accountOptions}
              onChange={next => { setExpenseAccountId(next); setFormError(''); }}/>
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-300">Conta de destino</span>
            <SelectOptionList ariaLabel="Conta de destino da transferência" value={transferToAccountId}
              error={missing('transferTo', transferToAccountId, 'Escolha a conta de destino da transferência.')}
              placeholder="Selecione a conta"
              options={accountOptions.filter(option => option.value !== expenseAccountId)}
              onChange={next => { setTransferToAccountId(next); setFormError(''); }}/>
          </div>
          <label className={labelClass}>Descrição
            <input maxLength={240} className={inputClass} value={description}
              disabled={saving} placeholder="Ex.: Transferência entre contas"
              onChange={event => { setDescription(event.target.value); setFormError(''); }} />
          </label>
        </> : <>
          <Segmented label="Saiu de" value={paymentMode}
            options={[
              ['CARD', 'Cartão de crédito', <CreditCard key="card" size={15}/>],
              ['ACCOUNT', 'Conta / Pix', <Landmark key="account" size={15}/>],
            ] as const}
            onChange={next => { setPaymentMode(next); setFormError(''); }} />
          {paymentMode === 'CARD' ? <><div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
            <div className="min-w-0">
              <span className="mb-1.5 block text-xs font-semibold text-slate-300">Cartão</span>
              <SelectOptionList ariaLabel="Cartão da compra" value={expenseCardId}
                error={missing('card', expenseCardId, 'Escolha o cartão da compra.')}
                placeholder="Selecione o cartão" options={cardOptions}
                onChange={next => { setExpenseCardId(next); setFormError(''); }}/>
            </div>
            <label className={labelClass}>Parcelas (total)
              <input type="number" min={1} max={48} inputMode="numeric"
                aria-label="Quantidade total de parcelas" className={inputClass}
                value={installmentCount} disabled={saving}
                onChange={event => { setInstallmentCount(event.target.value); setFormError(''); }} />
            </label>
          </div>
          {Number(installmentCount) > 1 && <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <label className={labelClass}>Parcela atual
                <input type="number" min={1} max={48} inputMode="numeric"
                  aria-label="Número da parcela atual" className={inputClass}
                  value={installmentStart} disabled={saving}
                  onChange={event => { setInstallmentStart(event.target.value); setInstallmentStartConfirmed(true); setFormError(''); }} />
              </label>
              <div>
                <Segmented label="O valor acima é" value={installmentAmountKind}
                  options={[
                    ['PER_INSTALLMENT', 'Da parcela'],
                    ['TOTAL', 'Total da compra'],
                  ] as const}
                  onChange={next => { setInstallmentAmountKind(next); setInstallmentKindChosen(true); setFormError(''); }} />
              </div>
            </div>
            {recognizedInstallment?.ambiguous && !installmentStartConfirmed && (
              <button type="button" disabled={saving}
                onClick={() => { setInstallmentStartConfirmed(true); setFormError(''); }}
                className="w-full rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-left text-xs font-semibold text-amber-100">
                Confirmar parcela atual {installmentStart} de {installmentCount}
              </button>
            )}
            {(() => {
              const total = Math.min(48, Math.max(2, Math.trunc(Number(installmentCount) || 2)));
              const start = Math.min(total, Math.max(1, Math.trunc(Number(installmentStart) || 1)));
              const derived = resolveInstallmentAmounts(amountCents, { number: start, total }, installmentAmountKind);
              return <p role="status" className="rounded-lg border border-cyan-800/50 bg-cyan-950/20 px-3 py-2 text-[11px] leading-relaxed text-cyan-100">
                Parcela {start} de {total}: <strong><PrivateMoney value={formatMoney(derived.perInstallmentCents / 100)}/></strong>
                {' '}· total da compra <strong><PrivateMoney value={formatMoney(derived.totalCents / 100)}/></strong>
                {' '}· {derived.remaining} parcela(s) restante(s) vinculadas à mesma compra
                (<PrivateMoney value={formatMoney(derived.remainingCents / 100)}/>).
                O gasto conta uma vez; as parcelas futuras entram nas faturas sem repetir o total.
                {recognizedInstallment?.ambiguous && ' Reconhecimento ambíguo: confira número, total e sentido do valor antes de confirmar.'}
              </p>;
            })()}
          </div>}</> : <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-300">Conta de origem</span>
            <SelectOptionList ariaLabel="Conta de origem" value={expenseAccountId}
              error={missing('account', expenseAccountId, 'Escolha a conta de onde saiu o valor.')}
              placeholder="Selecione a conta" options={accountOptions}
              onChange={next => { setExpenseAccountId(next); setFormError(''); }}/>
          </div>}
          <label className={labelClass}>Descrição
            <input required maxLength={240} className={inputClass} value={description}
              disabled={saving} placeholder="Ex.: Compra identificada na notificação"
              onChange={event => { setDescription(event.target.value); setFormError(''); }} />
          </label>
          {classification === 'RETURNABLE'
            ? <p className="rounded-lg border border-violet-800/50 bg-violet-950/20 px-3 py-2 text-xs text-violet-200">
                Categoria: Empréstimo concedido (retornável). Se houver contrato, vincule depois
                no contrato — aqui o valor já fica fora do consumo.
              </p>
            : <CategoryPickerField value={category} onChange={setCategory} />}
        </>}
      </form>}
    </div>
  </Modal>;
};

const timeManaus = (timestamp: number) => new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Manaus', hour: '2-digit', minute: '2-digit',
}).format(new Date(timestamp));

const dateManaus = (timestamp: number) => new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Manaus', day: '2-digit', month: '2-digit',
}).format(new Date(timestamp));

export type BankNoticeCardHandlers = {
  busy?: boolean;
  /** Mostra o selo de estado (histórico tratado). */
  showStatus?: boolean;
  onReview: (item: CapturedBankNotice) => void;
  /** Ignorar: sai dos pendentes e fica no histórico como ignorada. */
  onIgnore: (item: CapturedBankNotice) => void;
  /** Vincular ao existente/outra sugestão: fica no histórico como vinculada. */
  onLink: (item: CapturedBankNotice) => void;
  /** Descartar do histórico (só na tela de histórico). */
  onDiscard?: (item: CapturedBankNotice) => void;
};

/**
 * Linha compacta da sugestão (redesenho denso 25/12/2026, print do
 * proprietário com 7 itens: "ainda estou achando bem fraca essa tela"):
 * uma linha por item — ícone da fonte, descrição/fonte UMA vez, valor
 * com sinal em destaque e hora curta. Tocar na linha abre a conferência
 * (sem botão "Conferir" gigante repetido); ignorar/vincular/descartar
 * são ações secundárias compactas de 48px com ícone + rótulo curto, sem
 * esconder função. Veredito só aparece quando há o que alertar (já
 * existe lançamento igual / provável duplicidade). Estado só no
 * histórico tratado. A mesma linha serve radar, histórico e folha
 * automática — nenhuma regra duplicada.
 */
export const BankNoticeSuggestionCard: React.FC<{
  item: CapturedBankNotice;
  verdict: BankNoticeVerdict;
  /** Agrupado por dia: hora basta. Sem grupo (folha): data + hora. */
  grouped?: boolean;
} & BankNoticeCardHandlers> = ({
  item, verdict, busy = false, showStatus = false, grouped = false,
  onReview, onIgnore, onLink, onDiscard,
}) => {
  const { duplicate, cross } = verdict;
  const status = normalizeBankNoticeStatus(item.status);
  const canReview = status === 'PENDING' || status === 'IGNORED';
  const incoming = item.direction === 'IN';
  const title = item.payer || item.merchant || item.counterparty || item.institution;
  const recognition = bankNoticeRecognitionParts(item);
  // Fonte uma vez só: se o título já é a fonte, a meta não repete.
  const installmentLabel = item.installmentTotal && item.installmentTotal >= 2
    ? installmentHintLabel({
      number: item.installmentNumber || 1, total: item.installmentTotal,
      ambiguous: Boolean(item.installmentAmbiguous || item.installmentAmountKind === 'AMBIGUOUS'),
    }) : null;
  const installmentTotalCents = installmentLabel && item.installmentAmountKind === 'PER_INSTALLMENT'
    ? item.cents * (item.installmentTotal || 1) : null;
  const metaParts: React.ReactNode[] = [
    ...(title === item.institution ? [] : [item.institution]),
    ...(item.cardLastFour ? [`final ${item.cardLastFour}`] : []),
    ...(installmentLabel ? [installmentLabel] : []),
    ...(installmentTotalCents ? [
      <>total <PrivateMoney value={formatMoney(installmentTotalCents / 100).replace(/,00$/, '')}/></>,
    ] : []),
    // Reconhecimento (item 37): tipo, de/para quem, conta×cartão a
    // conferir e categoria provável — sem repetir título/fonte.
    ...recognition.filter(part =>
      !(item.counterparty && part.endsWith(item.counterparty)
        && title === item.counterparty)),
  ];
  const when = grouped ? timeManaus(item.at)
    : `${dateManaus(item.at)} ${timeManaus(item.at)}`;
  const actionClass = 'flex min-h-[56px] w-12 shrink-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] font-medium leading-none disabled:opacity-50';
  const main = <>
    <BankNoticeSourceIcon institution={item.institution} size="sm" />
    <span className="min-w-0 flex-1">
      <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold leading-tight text-white">
        <span className="min-w-0 truncate">{title}</span>
        {showStatus && status !== 'PENDING' && <span className="shrink-0 rounded-full bg-slate-700/60 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-slate-200">{BANK_NOTICE_STATUS_LABEL[status]}</span>}
      </span>
      <span className="block break-words text-[11px] leading-tight text-slate-400">
        {metaParts.map((part, index) => (
          <React.Fragment key={index}>{index > 0 ? ' · ' : ''}{part}</React.Fragment>
        ))}
      </span>
      {duplicate && <span className="mt-0.5 flex items-start gap-1 text-[11px] leading-snug text-emerald-200">
        <CheckCircle2 size={12} className="mt-px shrink-0"/>
        <span className="min-w-0 break-words">
          Já existe lançamento igual: <strong>{duplicate.entry.description}</strong>
          {' · '}{duplicate.entry.dateIso.split('-').reverse().join('/')}
          {' '}({duplicate.reasons.join(', ')}).
        </span>
      </span>}
      {!duplicate && cross && <span className="mt-0.5 block break-words text-[11px] leading-snug text-amber-200">
        Provável duplicidade: também avisado pelo <strong>{cross.institution}</strong> — confirme uma só.
      </span>}
    </span>
    <span className="shrink-0 text-right">
      <strong className={`block text-sm font-bold leading-tight ${incoming ? 'text-emerald-300' : 'text-white'}`}>
        {incoming ? '+ ' : '− '}<PrivateMoney value={formatMoney(item.cents / 100)}/>
      </strong>
      <span className="block text-[11px] leading-tight text-slate-500">{when}</span>
    </span>
    {canReview && <ChevronRight size={16} className="shrink-0 text-slate-500" aria-hidden="true"/>}
  </>;
  const mainClass = 'flex min-h-[56px] min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left';
  return <article className="flex min-w-0 items-stretch">
    {canReview
      ? <button type="button" onClick={() => onReview(item)} className={mainClass + ' active:bg-slate-800/60'}
          aria-label={duplicate
            ? `Lançar mesmo assim: ${title}, ${formatMoney(item.cents / 100)}`
            : `Conferir: ${title}, ${formatMoney(item.cents / 100)}`}>
          {main}
        </button>
      : <div className={mainClass}>{main}</div>}
    {(duplicate || cross || status === 'IGNORED') && canReview && <button type="button" disabled={busy}
      onClick={() => onLink(item)}
      aria-label={duplicate ? 'Vincular ao existente' : cross
        ? `Vincular à sugestão do ${cross.institution}` : 'Vincular'}
      title={duplicate ? 'Vincular ao existente' : 'Vincular'}
      className={actionClass + (duplicate
        ? ' font-semibold text-emerald-300 active:bg-emerald-950/40'
        : ' text-amber-200 active:bg-amber-950/40')}>
      <Link2 size={16} aria-hidden="true"/>Vincular
    </button>}
    {status === 'PENDING' && <button type="button" disabled={busy}
      onClick={() => onIgnore(item)} aria-label={`Ignorar: ${title}`} title="Ignorar"
      className={actionClass + ' text-slate-400 active:bg-slate-800/60'}>
      <X size={16} aria-hidden="true"/>Ignorar
    </button>}
    {onDiscard && <button type="button" disabled={busy}
      onClick={() => onDiscard(item)} aria-label={`Descartar do histórico: ${title}`}
      title="Descartar"
      className={actionClass + ' text-slate-500 active:bg-slate-800/60'}>
      <Trash2 size={16} aria-hidden="true"/>Descartar
    </button>}
  </article>;
};

/**
 * Lista densa do radar/histórico: agrupada por dia (Hoje/Ontem/data)
 * com contagem e total líquido do dia no cabeçalho enxuto do grupo,
 * linhas divididas sem cartão repetido. Sem agrupar (folha automática),
 * uma lista só com data + hora em cada linha.
 */
export const BankNoticeList: React.FC<{
  items: CapturedBankNotice[];
  verdicts: Map<string, BankNoticeVerdict>;
  grouped?: boolean;
} & BankNoticeCardHandlers> = ({ items, verdicts, grouped = true, ...handlers }) => {
  const row = (item: CapturedBankNotice) => <BankNoticeSuggestionCard key={item.id}
    item={item} grouped={grouped}
    verdict={verdicts.get(item.id) || { duplicate: null, cross: null }}
    {...handlers}/>;
  if (!grouped) {
    return <div className="divide-y divide-slate-800/70 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/60">
      {items.map(row)}
    </div>;
  }
  return <div>
    {groupBankNoticesByDay(items).map(group => <div key={group.day}>
      <div className="flex min-w-0 items-baseline justify-between gap-2 bg-slate-950/50 px-3 pb-1 pt-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{group.label}</h4>
        <span className="shrink-0 text-[11px] text-slate-500">
          {group.items.length} {group.items.length === 1 ? 'item' : 'itens'}
          {' · '}<span className={group.netCents > 0 ? 'font-semibold text-emerald-300' : 'font-semibold text-slate-300'}>
            {group.netCents > 0 ? '+ ' : group.netCents < 0 ? '− ' : ''}
            <PrivateMoney value={formatMoney(Math.abs(group.netCents) / 100)}/>
          </span>
        </span>
      </div>
      <div className="divide-y divide-slate-800/70">{group.items.map(row)}</div>
    </div>)}
  </div>;
};
