import { FieldError, FormErrorSummary, invalidFieldClass, useFieldErrorId } from '../forms/FieldError';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { localDiagnostics } from '../../services/localDiagnostics';
import { createPortal } from 'react-dom';
import { AlertTriangle, Calendar, CheckCircle2, ChevronLeft, ChevronRight, CreditCard, Landmark, Loader2, Receipt, Tag, Wallet, X } from 'lucide-react';
import {
  PersonalWalletAccount,
  PersonalWalletCard,
  personalWalletService,
} from '../../services/personalWallet.service';
import { formatMoney } from '../../utils/formatters';
import { businessDateInManaus } from '../../utils/businessDate';
import { generateUUID } from '../../utils/generators';
import { parseWalletMoney } from '../../features/wallet/utils/parseWalletMoney';
import { FinancialCalculatorInput } from '../forms/FinancialCalculatorInput';
import { SelectOptionList } from '../ui/SelectOptionList';
import { BankLogo } from './BankLogo';
import { notifyFinancialDataChanged } from '../../utils/appSyncEvents';
import { useModal } from '../../contexts/ModalContext';
import {
  loadCustomExpenseCategories,
  normalizeCategoryName,
  saveCustomExpenseCategory,
} from '../../features/wallet/utils/walletCustomCategories';
import { categoriesForDirection, categoryFitsDirection } from '../../features/wallet/domain/walletCategories';
import { CategoryIconPicker } from './CategoryIconPicker';
import { getInvoiceCycleDates, getPurchaseInvoiceMonth, resolvePurchaseInvoiceMonth, type CardCycleSource } from './invoiceStatementDomain';
import {
  buildCardExpenseNotes,
  resolveCardInstallmentPlan,
  type CardExpenseAmountMode,
} from '../../features/wallet/utils/cardInstallmentPlan';
import {
  checkClosedOrPaidInvoiceWarning,
  getQuickDateTag,
  resolveQuickDateShortcuts,
  stepInvoiceMonth,
} from '../../features/wallet/utils/minhasFinancasWalletTools';
import { suggestWalletAccountCategory } from '../../features/wallet/domain/suggestWalletAccountCategory';
import { BANK_NOTICE_ACCOUNT_SUFFIX } from '../../features/wallet/domain/bankNoticeDuplicates';
import {
  accountInstitutionLabel, cardInstitutionLabel, parseInstallmentText,
} from '../../features/wallet/domain/installmentRecognition';
import { walletRepository } from '../../features/wallet/services/walletRepository';
import { UnsavedChangesConfirm, useBackdropCloseHandlers, useGuardedSheetClose, useUnsavedCloseGuard } from '../ui/unsavedChangesGuard';

export function resolveQuickExpenseDescription(
  rawDescription: string,
  effectiveCategory: string,
  paymentMode: 'CARD' | 'ACCOUNT',
): string {
  const trimmed = rawDescription.trim();
  if (trimmed) return trimmed;
  const cat = effectiveCategory.trim();
  if (cat && cat.toLowerCase() !== 'outros') return cat;
  return paymentMode === 'CARD' ? 'Despesa no cartão' : 'Despesa em conta';
}

export interface QuickExpenseModalProps {
  accounts: PersonalWalletAccount[];
  cards: PersonalWalletCard[];
  initialMode?: 'CARD' | 'ACCOUNT';
  defaultMethod?: 'CARD' | 'ACCOUNT';
  initialCardId?: string | null;
  defaultCardId?: string | null;
  lockCardSelection?: boolean;
  initialAccountId?: string | null;
  defaultAccountId?: string | null;
  initialDueMonth?: string | null;
  notificationPrefill?: {
    amountCents: number;
    description: string;
    date: string;
    requestId: string;
    /** Marca de origem da notificação: observações no cartão, sufixo na conta. */
    originNote?: string;
    category?: string;
  };
  requireExplicitDestination?: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const todayIso = () => businessDateInManaus();

const parseSafeMoney = (raw: string): number => {
  if (!raw.trim()) return 0;
  try { return parseWalletMoney(raw); } catch { return 0; }
};

const formatMonthLabel = (dueDateIso: string): string => {
  const [yyyy, mm] = dueDateIso.slice(0, 7).split('-').map(Number);
  if (!yyyy || !mm) return dueDateIso;
  const target = new Date(yyyy, mm - 1, 1);
  return new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric' })
    .format(target)
    .replace('.', '');
};

export const resolveFirstInstallmentMonthLabel = (
  expenseDate: string,
  closingDay?: number | null,
  dueDay?: number | null,
  explicitMonth?: string | null,
  referenceToday: string = todayIso(),
  card?: CardCycleSource | null,
): { dueDateIso: string; monthInputValue: string; label: string } => {
  // Mesma regra da RPC: fatura pela data da compra; fatura vencida volta para a aberta.
  const dueDateIso = explicitMonth && /^\d{4}-(0[1-9]|1[0-2])/.test(explicitMonth)
    ? explicitMonth.slice(0, 7) + '-01'
    : resolvePurchaseInvoiceMonth({
      purchaseDate: expenseDate, today: referenceToday,
      closingDay: closingDay ?? null, dueDay: dueDay ?? null, card,
    });
  return { dueDateIso, monthInputValue: dueDateIso.slice(0, 7), label: formatMonthLabel(dueDateIso) };
};

/** Logotipo bancário cadastrado; não mostra fotografia do cartão. */
const QuickCardLogo: React.FC<{ card: PersonalWalletCard; accounts: PersonalWalletAccount[] }> = ({ card, accounts }) => {
  const linkedAccount = accounts.find(account => account.id === card.account_id);
  return <BankLogo name={card.institution_key || linkedAccount?.bank_name || card.issuer || card.nickname}
    alternateName={card.issuer || card.nickname} variant="card" size="sm" />;
};

const QuickAccountLogo: React.FC<{ account: PersonalWalletAccount }> = ({ account }) =>
  account.account_type === 'CASH' ? (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800">
      <Wallet size={17} className="text-amber-300" />
    </span>
  ) : (
    <BankLogo name={account.institution_key || account.bank_name} alternateName={account.nickname}
      customImage={account.image_url} size="sm" />
  );

export const QuickExpenseModal: React.FC<QuickExpenseModalProps> = ({
  accounts,
  cards,
  initialMode,
  defaultMethod,
  initialCardId,
  defaultCardId,
  lockCardSelection = false,
  initialAccountId,
  defaultAccountId,
  initialDueMonth,
  notificationPrefill,
  requireExplicitDestination = false,
  onClose,
  onSaved,
}) => {
  const profileId = useModal().activeUser?.id;
  const activeCards = useMemo(() => cards.filter((c) => c.status === 'ACTIVE'), [cards]);
  const resolvedCardId = initialCardId ?? defaultCardId ?? null;
  const resolvedAccountId = initialAccountId ?? defaultAccountId ?? null;
  const defaultMode: 'CARD' | 'ACCOUNT' =
    initialMode || defaultMethod || (resolvedAccountId ? 'ACCOUNT' : activeCards.length > 0 ? 'CARD' : 'ACCOUNT');

  const [paymentMode, setPaymentMode] = useState<'CARD' | 'ACCOUNT'>(defaultMode);
  const [amountFormatted, setAmountFormatted] = useState<string>(
    notificationPrefill
      ? (notificationPrefill.amountCents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : '',
  );
  const [amountMode, setAmountMode] = useState<CardExpenseAmountMode>('INSTALLMENT');
  const [description, setDescription] = useState<string>(notificationPrefill?.description || '');
  const [expenseDate, setExpenseDate] = useState<string>(notificationPrefill?.date || todayIso);
  const [category, setCategory] = useState<string>(notificationPrefill?.category || 'Outros');
  const [categoryManuallySelected, setCategoryManuallySelected] = useState<boolean>(false);
  const suggestedCategory = useMemo(() => {
    const candidate = suggestWalletAccountCategory(description, categoryManuallySelected);
    return candidate && categoryFitsDirection(candidate, 'OUT') ? candidate : null;
  }, [description, categoryManuallySelected]);
  const effectiveCategory = suggestedCategory ?? category;
  const [customCategoryState, setCustomCategoryState] = useState(() => ({
    profileId, categories: loadCustomExpenseCategories(profileId),
  }));
  const customCategories = customCategoryState.profileId === profileId
    ? customCategoryState.categories : loadCustomExpenseCategories(profileId);
  const profileSeenRef = useRef(profileId);
  useEffect(() => {
    setCustomCategoryState({ profileId, categories: loadCustomExpenseCategories(profileId) });
    // Só troca de perfil de verdade reinicia a categoria; a chegada do
    // perfil após montar não pode apagar o pré-preenchimento da
    // notificação (categoria/valor conferidos na folha única).
    if (profileSeenRef.current && profileId && profileSeenRef.current !== profileId) {
      setCategory(notificationPrefill?.category || 'Outros');
      setCategoryManuallySelected(false);
    }
    if (profileId) profileSeenRef.current = profileId;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId]);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [newCategoryDraft, setNewCategoryDraft] = useState('');
  // Grade só de despesa, sem repetição: canônicas + próprias do usuário.
  const allCategories = useMemo(
    () => categoriesForDirection('OUT', [...customCategories, suggestedCategory, category]),
    [customCategories, suggestedCategory, category],
  );
  const handleAddCustomCategory = () => {
    const clean = normalizeCategoryName(newCategoryDraft);
    if (!clean) return;
    const next = saveCustomExpenseCategory(clean, profileId);
    setCustomCategoryState({ profileId, categories: next });
    resetIdempotencyKey();
    setCategory(clean);
    setCategoryManuallySelected(true);
    setNewCategoryDraft('');
    setCreatingCategory(false);
  };
  const [selectedCardId, setSelectedCardId] = useState<string>(
    requireExplicitDestination ? '' : resolvedCardId || activeCards[0]?.id || '',
  );
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    requireExplicitDestination ? '' : resolvedAccountId || accounts[0]?.id || '',
  );
  const [conditionMode, setConditionMode] = useState<'CASH' | 'INSTALLMENTS'>('CASH');
  const [startInstallment, setStartInstallment] = useState<string>('1');
  const [installmentCount, setInstallmentCount] = useState<string>('2');
  // Reconhecimento de parcela na descrição (item 32): pré-preenche
  // condição/início/total/sentido do valor até o usuário mexer nos
  // campos de parcela — ajuste manual sempre vence o reconhecimento.
  const installmentTouchedRef = useRef(false);
  const recognizedInstallment = useMemo(
    () => paymentMode === 'CARD' ? parseInstallmentText(description, 'manual') : null,
    [description, paymentMode]);
  const installmentAppliedRef = useRef(false);
  useEffect(() => {
    if (installmentTouchedRef.current) return;
    // Ambíguo só sinaliza no aviso abaixo; não pré-preenche parcela.
    // Apagar o padrão da descrição desfaz o que o reconhecimento pôs.
    if (!recognizedInstallment || recognizedInstallment.ambiguous) {
      if (installmentAppliedRef.current) {
        installmentAppliedRef.current = false;
        setConditionMode('CASH');
        setStartInstallment('1');
        setInstallmentCount('2');
        setAmountMode('INSTALLMENT');
      }
      return;
    }
    installmentAppliedRef.current = true;
    setConditionMode('INSTALLMENTS');
    setStartInstallment(String(recognizedInstallment.number));
    setInstallmentCount(String(recognizedInstallment.total));
    if (recognizedInstallment.amountKind !== 'AMBIGUOUS') {
      setAmountMode(recognizedInstallment.amountKind === 'TOTAL' ? 'TOTAL' : 'INSTALLMENT');
    }
  }, [recognizedInstallment]);
  // A month chosen by the user overrides the cycle; an inherited closed month does not.
  const [firstInvoiceMonth, setFirstInvoiceMonth] = useState<string>('');
  const [notes, setNotes] = useState<string>(notificationPrefill?.originNote || '');
  // A marca de origem vale só para o lançamento desta notificação; salvar e
  // continuar um lançamento manual não herda a origem.
  const [originPending, setOriginPending] = useState<boolean>(Boolean(notificationPrefill?.originNote));
  const [saveAndContinue, setSaveAndContinue] = useState<boolean>(false);
  const [batchFeedback, setBatchFeedback] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [persisted, setPersisted] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [amountError,setAmountError]=useState('');
  const [descriptionError,setDescriptionError]=useState('');
  const descriptionErrorId=useFieldErrorId();
  const requestIdRef = useRef<string>(notificationPrefill?.requestId || generateUUID());
  // Anti-fechar acidental: as abas cartão/conta trocam os campos do DOM,
  // então o sujo é explícito contra o estado inicial (pré-preenchimento de
  // notificação e pré-seleções não contam; salvar e continuar reinicia).
  const formSnapshot = (overrides: Partial<Record<string, string | boolean>> = {}) => JSON.stringify({
    amountFormatted, description, expenseDate, category, categoryManuallySelected,
    selectedCardId, selectedAccountId, conditionMode, amountMode, startInstallment,
    installmentCount, firstInvoiceMonth, notes, newCategoryDraft, ...overrides,
  });
  const initialFormRef = useRef<string | null>(null);
  if (initialFormRef.current === null) initialFormRef.current = formSnapshot();
  const guard = useUnsavedCloseGuard({
    enabled: true, busy: saving,
    unsavedChanges: formSnapshot() !== initialFormRef.current,
  });
  const requestClose = useGuardedSheetClose(guard, onClose);
  const backdropHandlers = useBackdropCloseHandlers(requestClose);

  const resetIdempotencyKey = () => {
    requestIdRef.current = generateUUID();
  };

  const quickDates = useMemo(() => resolveQuickDateShortcuts(), []);
  const dateTag = useMemo(() => getQuickDateTag(expenseDate), [expenseDate]);
  const amountValue = useMemo(() => parseSafeMoney(amountFormatted), [amountFormatted]);
  const selectedCard = useMemo(
    () => activeCards.find((card) => card.id === selectedCardId) || null,
    [activeCards, selectedCardId],
  );
  const selectedAccount = useMemo(
    () => accounts.find((acc) => acc.id === selectedAccountId) || null,
    [accounts, selectedAccountId],
  );

  const resolvedCycle = useMemo(() => {
    const today = todayIso();
    const currentOpenMonth = getPurchaseInvoiceMonth(
      today,
      selectedCard?.closing_day ?? null,
      selectedCard?.due_day ?? null,
      selectedCard,
    );
    const effectiveCycleDate =
      expenseDate && /^\d{4}-\d{2}-\d{2}$/.test(expenseDate) && expenseDate > today
        ? expenseDate
        : today;
    let inheritedMonth: string | null = null;
    if (
      initialDueMonth &&
      /^\d{4}-(0[1-9]|1[0-2])/.test(initialDueMonth) &&
      (!resolvedCardId || selectedCardId === resolvedCardId)
    ) {
      const candidate = initialDueMonth.slice(0, 7) + '-01';
      if (candidate >= currentOpenMonth) {
        if (selectedCard?.closing_day && selectedCard?.due_day) {
          const dates = getInvoiceCycleDates(candidate, selectedCard.closing_day, selectedCard.due_day, null, selectedCard);
          if (effectiveCycleDate < dates.closingDate) inheritedMonth = candidate;
        } else {
          inheritedMonth = candidate;
        }
      }
    }
    return resolveFirstInstallmentMonthLabel(
      expenseDate || today,
      selectedCard?.closing_day,
      selectedCard?.due_day,
      firstInvoiceMonth || inheritedMonth,
      today,
      selectedCard,
    );
  }, [expenseDate, selectedCard, selectedCard?.closing_day, selectedCard?.due_day, firstInvoiceMonth, initialDueMonth, resolvedCardId, selectedCardId]);

  const closedInvoiceWarning = useMemo(() => {
    if (paymentMode !== 'CARD' || !selectedCard) return null;
    return checkClosedOrPaidInvoiceWarning({
      dueMonth: resolvedCycle.dueDateIso,
      closingDay: selectedCard.closing_day,
      dueDay: selectedCard.due_day,
      expenseDate,
      outstanding: Number(selectedCard.current_bill || 0) || 1,
      card: selectedCard,
    });
  }, [paymentMode, selectedCard, resolvedCycle.dueDateIso, expenseDate]);

  const installmentPlan = useMemo(() => {
    const total = paymentMode === 'CARD' && conditionMode === 'INSTALLMENTS'
      ? Math.min(48, Math.max(2, Math.trunc(Number(installmentCount) || 2)))
      : 1;
    const start = paymentMode === 'CARD' && conditionMode === 'INSTALLMENTS'
      ? Math.min(total, Math.max(1, Math.trunc(Number(startInstallment) || 1)))
      : 1;
    const mode: CardExpenseAmountMode =
      paymentMode === 'CARD' && conditionMode === 'INSTALLMENTS' ? amountMode : 'TOTAL';

    return resolveCardInstallmentPlan({
      inputAmount: amountValue,
      amountMode: mode,
      startInstallment: start,
      totalInstallments: total,
    });
  }, [paymentMode, conditionMode, installmentCount, startInstallment, amountValue, amountMode]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || persisted) return;

    setError('');setAmountError('');setDescriptionError('');
    const cleanDescription = resolveQuickExpenseDescription(description, effectiveCategory, paymentMode);
    if (amountValue <= 0 || installmentPlan.remainingTotalAmount <= 0) {
      setAmountError('Informe um valor válido maior que R$ 0,00.');
      setError('Informe um valor válido maior que R$ 0,00.');
      return;
    }
    // Sem conta/cartão: erro visível no rodapé fixo + campo destacado,
    // antes de qualquer escrita otimista (nunca silencioso).
    if (paymentMode === 'ACCOUNT' && !selectedAccountId) {
      setError('Selecione a conta bancária ou carteira de origem.');
      return;
    }
    if (paymentMode === 'CARD' && !selectedCardId) {
      setError('Selecione o cartão de crédito utilizado.');
      return;
    }
    if (paymentMode === 'CARD' && closedInvoiceWarning?.shouldWarn && closedInvoiceWarning.isDateAfterClosing) {
      const closingBr = `${closedInvoiceWarning.lastPurchaseDate.slice(8, 10)}/${closedInvoiceWarning.lastPurchaseDate.slice(5, 7)}/${closedInvoiceWarning.lastPurchaseDate.slice(0, 4)}`;
      setError(`Data fora desta fatura. Ajuste a data até ${closingBr} ou selecione a próxima fatura.`);
      return;
    }

    setSaving(true);
    setError('');
    setBatchFeedback('');
    const activeRequestId = requestIdRef.current;
    let optimisticHandle: { userId: string; sessionEpoch: number } | null = null;
    try {
      if (paymentMode === 'ACCOUNT') {
        if (!selectedAccountId) {
          throw new Error('Selecione a conta bancária ou carteira de origem.');
        }
        optimisticHandle = walletRepository.beginOptimisticExpense({
          requestId: activeRequestId,
          kind: 'ACCOUNT_EXPENSE',
          amount: amountValue,
          accountId: selectedAccountId,
          description: cleanDescription,
        });
        await personalWalletService.recordAccountOperation({
          type: 'EXPENSE',
          fromAccountId: selectedAccountId,
          toAccountId: null,
          amount: amountValue,
          // A operação em conta não tem campo de observação na RPC atual:
          // a origem da notificação vai como sufixo visível na descrição,
          // para o outro app reconhecer o lançamento como já feito.
          description: originPending
            && !cleanDescription.includes(BANK_NOTICE_ACCOUNT_SUFFIX)
            ? `${cleanDescription} ${BANK_NOTICE_ACCOUNT_SUFFIX}` : cleanDescription,
          category: effectiveCategory,
          date: expenseDate || todayIso(),
          requestId: activeRequestId,
        });
      } else {
        if (!selectedCardId) {
          throw new Error('Selecione o cartão de crédito utilizado.');
        }
        optimisticHandle = walletRepository.beginOptimisticExpense({
          requestId: activeRequestId,
          kind: 'CARD_EXPENSE',
          amount: installmentPlan.remainingTotalAmount,
          cardId: selectedCardId,
          description: cleanDescription,
        });
        await personalWalletService.createExpense({
          description: cleanDescription,
          amount: installmentPlan.remainingTotalAmount,
          category: effectiveCategory,
          expense_date: expenseDate || todayIso(),
          due_date: resolvedCycle.dueDateIso,
          account_id: null,
          card_id: selectedCardId,
          status: 'PENDING',
          installment_count: installmentPlan.remainingInstallments,
          notes: buildCardExpenseNotes(notes, installmentPlan),
          requestId: activeRequestId,
        });
      }

      if (optimisticHandle) {
        walletRepository.confirmOptimisticExpense(activeRequestId, optimisticHandle.sessionEpoch);
      }
      setPersisted(true);
      setOriginPending(false);
      notifyFinancialDataChanged({ wallet: true, capital: paymentMode === 'ACCOUNT' });
      void Promise.resolve(onSaved()).catch(() => undefined);
      if (saveAndContinue) {
        setPersisted(false);
        resetIdempotencyKey();
        setAmountFormatted('');
        setDescription('');
        setCategory('Outros');
        setCategoryManuallySelected(false);
        setNotes('');
        initialFormRef.current = formSnapshot({
          amountFormatted: '', description: '', category: 'Outros',
          categoryManuallySelected: false, notes: '',
        });
        setBatchFeedback(`"${cleanDescription}" registrado! Preencha o próximo lançamento.`);
      } else {
        onClose();
      }
    } catch (cause) {
      if (optimisticHandle) {
        walletRepository.rollbackOptimisticExpense(activeRequestId);
      }
      localDiagnostics.record('interface', cause);
      setError(cause instanceof Error ? cause.message : 'Não foi possível registrar a despesa.');
    } finally {
      setSaving(false);
    }
  };

  const fieldClass =
    'mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none transition-colors focus:border-blue-500';
  const labelClass = 'block text-[11px] font-bold uppercase tracking-wider text-slate-400';

  const isCardInstallments = paymentMode === 'CARD' && conditionMode === 'INSTALLMENTS';


  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-expense-modal-title"
      className="fixed inset-0 z-[2400] flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm sm:p-4 animate-in fade-in"
      {...backdropHandlers}
    >
      <form
        noValidate
        onSubmit={handleSubmit}
        className="flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-700 bg-slate-900 shadow-2xl"
      >
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between border-b border-slate-800 p-4 sm:px-5">
          <div className="flex items-center gap-2.5">
            {paymentMode === 'CARD' && selectedCard ? (
              <QuickCardLogo card={selectedCard} accounts={accounts} />
            ) : paymentMode === 'ACCOUNT' && selectedAccount ? (
              <QuickAccountLogo account={selectedAccount} />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-400">
                <Receipt size={18} />
              </span>
            )}
            <div>
              <h2 id="quick-expense-modal-title" className="text-sm font-black uppercase tracking-wider text-white">
                Lançamento Rápido de Despesa
              </h2>
              <p className="text-[11px] text-slate-400">
                Débito imediato em conta ou compra à vista/parcelada no cartão
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={requestClose}
            aria-label="Fechar"
            className="flex min-h-10 min-w-10 items-center justify-center rounded-full bg-slate-800 p-2 text-slate-400 hover:text-white"
          >
            <X size={16} />
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 space-y-4 overflow-y-auto p-4 sm:p-5 overscroll-contain touch-pan-y [-webkit-overflow-scrolling:touch]">
          {/* Segmented Control */}
          <div
            role="tablist"
            aria-label="Forma de pagamento"
            className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-800 bg-slate-950 p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={paymentMode === 'CARD'}
              onClick={() => {
                resetIdempotencyKey();
                setPaymentMode('CARD');
              }}
              className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold transition-all ${
                paymentMode === 'CARD'
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-950/50'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-white'
              }`}
            >
              <CreditCard size={15} />
              <span>Cartão de Crédito</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={paymentMode === 'ACCOUNT'}
              onClick={() => {
                resetIdempotencyKey();
                setPaymentMode('ACCOUNT');
              }}
              className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold transition-all ${
                paymentMode === 'ACCOUNT'
                  ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950/50'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-white'
              }`}
            >
              <Landmark size={15} />
              <span>Conta Bancária / PIX</span>
            </button>
          </div>

          {/* Valor Monetário Destacado */}
          <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
            {isCardInstallments && (
              <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Como informar o valor?
                </span>
                <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      resetIdempotencyKey();
                      installmentTouchedRef.current = true;
                      setAmountMode('INSTALLMENT');
                    }}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                      amountMode === 'INSTALLMENT'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Valor da parcela
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetIdempotencyKey();
                      installmentTouchedRef.current = true;
                      setAmountMode('TOTAL');
                    }}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                      amountMode === 'TOTAL'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Valor total
                  </button>
                </div>
              </div>
            )}
            <label className="block">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                {isCardInstallments
                  ? amountMode === 'INSTALLMENT'
                    ? 'Valor de cada parcela (R$)'
                    : 'Valor total da compra (R$)'
                  : 'Valor da Despesa (R$)'}
              </span>
              <div className="mt-1.5 flex min-h-14 items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/60 px-3 focus-within:border-blue-500">
                <span className="shrink-0 text-lg font-bold text-slate-400">R$</span>
                <FinancialCalculatorInput required centsEntry autoComplete="off" spellCheck={false}
                  value={amountFormatted} onCommit={value => { resetIdempotencyKey(); setAmountFormatted(value); setAmountError(''); setError(''); }}
                  fieldLabel="valor da despesa" fieldError={amountError} placeholder="0,00" aria-label="Valor; aceita cálculos digitados"
                  className="min-w-0 flex-1 border-0 bg-transparent py-2 text-2xl font-bold tracking-tight text-white outline-none placeholder:text-slate-600"
                />
              </div>
              {/[+\-×÷*/%()]/.test(amountFormatted) && amountValue > 0 && (
                <p role="status" className="mt-1.5 text-right text-xs font-semibold tabular-nums text-emerald-300">
                  = {formatMoney(amountValue)}
                </p>
              )}
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Descrição */}
            <label className="sm:col-span-2">
              <span className={labelClass}>Descrição da Despesa</span>
              <input
                type="text"
                maxLength={180}
                value={description}
                onChange={(e) => {
                  resetIdempotencyKey();
                  setDescription(e.target.value);setDescriptionError('');
                }}
                placeholder={`Opcional — usará "${resolveQuickExpenseDescription('', effectiveCategory, paymentMode)}"`}
                aria-invalid={Boolean(descriptionError)} aria-describedby={descriptionError?descriptionErrorId:undefined}
                className={invalidFieldClass(fieldClass,Boolean(descriptionError))}
              />
              <FieldError id={descriptionErrorId} message={descriptionError}/>
              {recognizedInstallment && (
                <p role="status" className={`mt-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] leading-snug ${recognizedInstallment.ambiguous ? 'border-amber-500/50 bg-amber-950/30 text-amber-200' : 'border-cyan-800/50 bg-cyan-950/20 text-cyan-100'}`}>
                  Compra parcelada reconhecida: parcela {recognizedInstallment.number} de {recognizedInstallment.total}
                  {recognizedInstallment.ambiguous
                    ? <> — {recognizedInstallment.reason}</>
                    : recognizedInstallment.amountKind === 'TOTAL'
                      ? ' — o valor informado é o total da compra.'
                      : ' — o valor informado é o de cada parcela.'}
                  {' '}Confira e ajuste nos campos de parcela se precisar.
                </p>
              )}
            </label>

            {/* Categoria */}
            <div className="min-w-0 sm:col-span-2">
              <div className="flex min-h-6 items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <Tag size={11} className="mr-1 inline text-blue-400" />
                  Categoria
                </span>
                <button
                  type="button"
                  onClick={() => setCreatingCategory((current) => !current)}
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition ${
                    creatingCategory
                      ? 'border-blue-500/60 bg-blue-500/20 text-blue-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {creatingCategory ? 'Fechar' : '+ Nova'}
                </button>
              </div>
              <div className="mt-1.5">
                {/* Categoria por ícones; '+ Nova' acima continua criando categorias próprias. */}
                <CategoryIconPicker
                  ariaLabel="Categoria"
                  value={effectiveCategory}
                  categories={allCategories}
                  onChange={(next) => {
                    resetIdempotencyKey();
                    setCategory(next);
                    setCategoryManuallySelected(true);
                    setCreatingCategory(false);
                  }}
                />
              </div>
              {creatingCategory && (
                <div className="mt-2 flex items-center gap-1.5">
                  <input
                    type="text"
                    maxLength={48}
                    value={newCategoryDraft}
                    onChange={(e) => setNewCategoryDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomCategory();
                      }
                    }}
                    placeholder="Ex: Pet, Carro, Academia"
                    className="min-h-10 min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs text-white outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomCategory}
                    disabled={!normalizeCategoryName(newCategoryDraft)}
                    className="min-h-10 shrink-0 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white transition hover:bg-blue-500 disabled:opacity-40"
                  >
                    Salvar
                  </button>
                </div>
              )}
            </div>

            {/* Fluxo Condicional: Cartão vs Conta */}
            {paymentMode === 'CARD' ? (
              <>
                <div className="sm:col-span-2">
                  <span className={labelClass}>Cartão de Crédito</span>
                  {lockCardSelection ? (
                    <div className={`${fieldClass} flex min-w-0 items-center gap-2.5`} aria-label="Cartão selecionado">
                      {selectedCard ? (
                        <>
                          <QuickCardLogo card={selectedCard} accounts={accounts} />
                          <span className="min-w-0 flex-1 truncate">
                            {cardInstitutionLabel(selectedCard) || selectedCard.nickname} · Livre: {formatMoney(Math.max(0, Number(selectedCard.credit_limit || 0) - Number(selectedCard.used_limit || 0)))}
                          </span>
                        </>
                      ) : 'Cartão selecionado indisponível'}
                    </div>
                  ) : (
                    <div className="mt-1">
                      <SelectOptionList
                        ariaLabel="Cartão de Crédito"
                        error={!selectedCardId && error === 'Selecione o cartão de crédito utilizado.' ? error : undefined}
                        value={selectedCardId}
                        placeholder="Selecione o cartão ativo"
                        triggerIcon={<CreditCard size={16} className="shrink-0 text-blue-300" />}
                        options={activeCards.map((card) => {
                          const available = Math.max(
                            0,
                            Number(card.credit_limit || 0) - Number(card.used_limit || 0),
                          );
                          return {
                            value: card.id,
                            label: `${card.nickname}${card.last_four ? ` •••• ${card.last_four}` : ''}`,
                            subtitle: cardInstitutionLabel(card) || 'Limite disponível',
                            rightValue: formatMoney(available),
                            icon: <QuickCardLogo card={card} accounts={accounts} />,
                          };
                        })}
                        onChange={(next) => {
                          resetIdempotencyKey();
                          setSelectedCardId(next);
                        }}
                      />
                    </div>
                  )}
                </div>

                <div className="sm:col-span-2 space-y-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={labelClass}>Fatura do cartão</span>
                    {/* Seletor rápido de fatura < Mês/Ano > (inspirado no InvoiceMonthField do Minhas Finanças) */}
                    <div className="flex max-w-full items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 px-1 py-1">
                      <button type="button" aria-label="Fatura anterior" onClick={() => {
                        resetIdempotencyKey();
                        setFirstInvoiceMonth(stepInvoiceMonth(resolvedCycle.monthInputValue, -1).monthInputValue);
                      }} className="shrink-0 rounded-lg p-1.5 text-slate-300 hover:bg-slate-800">
                        <ChevronLeft size={15}/>
                      </button>
                      <label className="relative min-w-0 flex-1 cursor-pointer rounded-md px-1 text-center focus-within:ring-2 focus-within:ring-blue-400">
                        <span className="block truncate text-xs font-bold text-cyan-200">{resolvedCycle.label}</span>
                        <input type="month" aria-label="Selecionar mês de pagamento da fatura"
                          value={resolvedCycle.monthInputValue}
                          onChange={event => {
                            resetIdempotencyKey();
                            setFirstInvoiceMonth(event.target.value);
                          }}
                          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        />
                      </label>
                      <button type="button" aria-label="Próxima fatura" onClick={() => {
                        resetIdempotencyKey();
                        setFirstInvoiceMonth(stepInvoiceMonth(resolvedCycle.monthInputValue, 1).monthInputValue);
                      }} className="shrink-0 rounded-lg p-1.5 text-slate-300 hover:bg-slate-800">
                        <ChevronRight size={15}/>
                      </button>
                    </div>
                  </div>
                  {selectedCard && (
                    <p className="text-[11px] text-slate-400">
                      Fecha {getInvoiceCycleDates(resolvedCycle.dueDateIso, selectedCard.closing_day, selectedCard.due_day, null, selectedCard).closingDate.slice(8, 10)}/{getInvoiceCycleDates(resolvedCycle.dueDateIso, selectedCard.closing_day, selectedCard.due_day, null, selectedCard).closingDate.slice(5, 7)}
                      {' · '}Vence {getInvoiceCycleDates(resolvedCycle.dueDateIso, selectedCard.closing_day, selectedCard.due_day, null, selectedCard).dueDate.slice(8, 10)}/{getInvoiceCycleDates(resolvedCycle.dueDateIso, selectedCard.closing_day, selectedCard.due_day, null, selectedCard).dueDate.slice(5, 7)}
                    </p>
                  )}

                  {closedInvoiceWarning?.shouldWarn && (
                    <div
                      role={closedInvoiceWarning.isDateAfterClosing ? 'alert' : 'status'}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                        closedInvoiceWarning.isDateAfterClosing
                          ? 'border-rose-500/40 bg-rose-950/35 text-rose-200'
                          : 'border-amber-500/30 bg-amber-950/30 text-amber-200'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <AlertTriangle
                          size={14}
                          className={`shrink-0 ${
                            closedInvoiceWarning.isDateAfterClosing ? 'text-rose-400' : 'text-amber-400'
                          }`}
                        />
                        <span className="font-medium">{closedInvoiceWarning.shortMessage}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          resetIdempotencyKey();
                          setFirstInvoiceMonth(closedInvoiceWarning.nextOpenMonthInput);
                          setError('');
                        }}
                        className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                          closedInvoiceWarning.isDateAfterClosing
                            ? 'border-rose-400/50 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
                            : 'border-amber-400/50 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
                        }`}
                      >
                        Selecionar próxima fatura
                      </button>
                    </div>
                  )}

                  <div className="min-w-0 pt-0.5">
                    <div className="flex min-h-6 items-center justify-between gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <Calendar size={11} className="mr-1 inline text-emerald-400" />
                        Data da Compra
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={Boolean(closedInvoiceWarning?.shouldWarn && quickDates.today > closedInvoiceWarning.lastPurchaseDate)}
                          onClick={() => {
                            resetIdempotencyKey();
                            setExpenseDate(quickDates.today);
                            setError('');
                          }}
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition disabled:cursor-not-allowed disabled:opacity-35 ${
                            dateTag === 'TODAY'
                              ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                              : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                          }`}
                        >
                          Hoje
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(closedInvoiceWarning?.shouldWarn && quickDates.yesterday > closedInvoiceWarning.lastPurchaseDate)}
                          onClick={() => {
                            resetIdempotencyKey();
                            setExpenseDate(quickDates.yesterday);
                            setError('');
                          }}
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition disabled:cursor-not-allowed disabled:opacity-35 ${
                            dateTag === 'YESTERDAY'
                              ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                              : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                          }`}
                        >
                          Ontem
                        </button>
                      </div>
                    </div>
                    <input
                      type="date"
                      required
                      aria-label="Data da Compra"
                      max={closedInvoiceWarning?.shouldWarn ? closedInvoiceWarning.lastPurchaseDate : undefined}
                      value={expenseDate}
                      onChange={(e) => {
                        resetIdempotencyKey();
                        setExpenseDate(e.target.value);
                        setError('');
                      }}
                      className={`mt-1.5 min-h-11 w-full rounded-lg border bg-slate-900 px-3 py-2 text-sm font-semibold text-white outline-none focus:border-blue-500 ${
                        closedInvoiceWarning?.isDateAfterClosing ? 'border-rose-500/70' : 'border-slate-700'
                      }`}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        resetIdempotencyKey();
                        installmentTouchedRef.current = true;
                        setConditionMode('CASH');
                        setStartInstallment('1');
                      }}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition-all ${
                        conditionMode === 'CASH'
                          ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      À vista (1x)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetIdempotencyKey();
                        installmentTouchedRef.current = true;
                        setConditionMode('INSTALLMENTS');
                      }}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition-all ${
                        conditionMode === 'INSTALLMENTS'
                          ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      Parcelado (2x a 48x)
                    </button>
                  </div>

                  {conditionMode === 'INSTALLMENTS' && (
                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <label className="block min-w-0">
                        <span className="block truncate text-[11px] font-bold text-slate-300">
                          Iniciar na parcela
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={Math.max(2, Number(installmentCount) || 2)}
                          required
                          value={startInstallment}
                          onChange={(e) => {
                            resetIdempotencyKey();
                            installmentTouchedRef.current = true;
                            const nextStart = e.target.value;
                            setStartInstallment(nextStart);
                            const parsedStart = Number(nextStart);
                            const parsedTotal = Number(installmentCount) || 2;
                            if (parsedStart > parsedTotal) {
                              setInstallmentCount(String(Math.min(48, parsedStart)));
                            }
                          }}
                          className={fieldClass}
                        />
                        <span className="mt-1 block text-[10px] text-slate-500">
                          Ex.: 3 (se já pagou a 1 e 2)
                        </span>
                      </label>

                      <label className="block min-w-0">
                        <span className="block truncate text-[11px] font-bold text-slate-300">
                          De (Total de parcelas)
                        </span>
                        <input
                          type="number"
                          min={2}
                          max={48}
                          required
                          value={installmentCount}
                          onChange={(e) => {
                            resetIdempotencyKey();
                            installmentTouchedRef.current = true;
                            setInstallmentCount(e.target.value);
                          }}
                          className={fieldClass}
                        />
                        <span className="mt-1 block text-[10px] text-slate-500">
                          Total da compra (2x a 48x)
                        </span>
                      </label>
                    </div>
                  )}

                  {amountValue > 0 && (
                    <div className="rounded-xl border border-blue-500/20 bg-blue-950/20 px-3 py-2.5 text-xs text-blue-200 space-y-1">
                      <div>
                        <strong>{installmentPlan.installmentRangeLabel}</strong>{' '}
                        de <strong>{formatMoney(installmentPlan.perInstallmentAmount)}</strong>{' '}
                        a partir de <span className="capitalize font-semibold">{resolvedCycle.label}</span>
                      </div>
                      {installmentPlan.totalInstallments > 1 && (
                        <div className="text-[11px] text-slate-300">
                          {installmentPlan.isMidStream ? (
                            <>
                              Saldo restante lançado no cartão:{' '}
                              <strong className="text-emerald-300">
                                {formatMoney(installmentPlan.remainingTotalAmount)}
                              </strong>{' '}
                              <span className="text-slate-400">
                                (parcelas anteriores 1 a {installmentPlan.startInstallment - 1} ignoradas · total original{' '}
                                {formatMoney(installmentPlan.originalTotalAmount)})
                              </span>
                            </>
                          ) : (
                            <>
                              Total comprometido no cartão:{' '}
                              <strong className="text-white">
                                {formatMoney(installmentPlan.remainingTotalAmount)}
                              </strong>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)] gap-2.5 sm:col-span-2 sm:grid-cols-[minmax(0,11.5rem)_minmax(0,1fr)] sm:gap-3">
                <div className="min-w-0">
                  <div className="flex min-h-6 items-center justify-between gap-1">
                    <span className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <Calendar size={11} className="mr-1 inline text-emerald-400" />
                      Data
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          resetIdempotencyKey();
                          setExpenseDate(quickDates.today);
                          setError('');
                        }}
                        className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition ${
                          dateTag === 'TODAY'
                            ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                        }`}
                      >
                        Hoje
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          resetIdempotencyKey();
                          setExpenseDate(quickDates.yesterday);
                          setError('');
                        }}
                        className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition ${
                          dateTag === 'YESTERDAY'
                            ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                        }`}
                      >
                        Ontem
                      </button>
                    </div>
                  </div>
                  <input
                    type="date"
                    required
                    aria-label="Data da Compra"
                    value={expenseDate}
                    onChange={(e) => {
                      resetIdempotencyKey();
                      setExpenseDate(e.target.value);
                      setError('');
                    }}
                    className="mt-1.5 min-h-12 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs sm:text-sm font-semibold text-white outline-none focus:border-blue-500"
                  />
                </div>

                <div className="min-w-0">
                  <div className="flex min-h-6 items-center">
                    <span className={`${labelClass} truncate`}>Conta de Origem</span>
                  </div>
                  <div className="mt-1.5">
                    <SelectOptionList
                      ariaLabel="Conta Bancária / Carteira de Origem"
                      error={!selectedAccountId && error === 'Selecione a conta bancária ou carteira de origem.' ? error : undefined}
                      value={selectedAccountId}
                      placeholder="Selecione a conta"
                      triggerIcon={<Landmark size={16} className="shrink-0 text-blue-300" />}
                      options={accounts.map((acc) => ({
                        value: acc.id,
                        label: acc.nickname,
                        subtitle: accountInstitutionLabel(acc) || 'Saldo disponível',
                        rightValue: formatMoney(Number(acc.balance || 0)),
                        icon: <QuickAccountLogo account={acc} />,
                      }))}
                      onChange={(next) => {
                        resetIdempotencyKey();
                        setSelectedAccountId(next);
                      }}
                    />
                  </div>
                </div>
                {selectedAccount && amountValue > Number(selectedAccount.balance || 0) && (
                  <span className="col-span-2 -mt-1 block text-[11px] font-semibold text-amber-300">
                    Atenção: o valor excede o saldo disponível na conta ({formatMoney(Number(selectedAccount.balance || 0))}).
                  </span>
                )}
              </div>
            )}

            <label className="sm:col-span-2">
              <span className={labelClass}>Detalhe da despesa (opcional)</span>
              <input
                type="text"
                maxLength={240}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: material escolar ou motivo da compra"
                className={fieldClass}
              />
            </label>
          </div>

          {batchFeedback && (
            <p
              role="status"
              className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200"
            >
              {batchFeedback}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
            >
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <footer className="shrink-0 border-t border-slate-800 bg-slate-900 p-3 sm:p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <FormErrorSummary message={error || amountError}/>
          <div className="flex flex-wrap items-center gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300 select-none">
            <input
              type="checkbox"
              checked={saveAndContinue}
              onChange={(e) => setSaveAndContinue(e.target.checked)}
              className="h-4 w-4 rounded accent-blue-600"
            />
            <span>Salvar e continuar</span>
          </label>
          <div data-expense-confirm-actions className="ml-auto flex shrink-0 items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={requestClose}
              className="rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-bold text-slate-300 hover:text-white"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || persisted}
              className="flex min-h-11 items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2.5 text-xs font-bold text-white hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-50 sm:px-4"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
              {persisted ? 'Registrada' : saving ? 'Confirmando...' : 'Confirmar'}
            </button>
          </div>
          </div>
        </footer>
      </form>
      <UnsavedChangesConfirm open={guard.confirmOpen} onContinue={guard.continueEditing} onDiscard={guard.discard} />
    </div>,
    document.body,
  );
};

export default QuickExpenseModal;
