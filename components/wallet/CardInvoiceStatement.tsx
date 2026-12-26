import { PrivateMoney } from '../../contexts/FinancialPrivacyContext';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CalendarDays, Check, FastForward, Pencil, ReceiptText, Search, Tag, Trash2, X } from 'lucide-react';
import type { PersonalWalletExpense, PersonalWalletExpenseInstallment, UpdatePersonalWalletExpense } from '../../services/personalWallet.service';
import { formatMoney } from '../../utils/formatters';
import { generateUUID } from '../../utils/generators';
import { ExpenseEditModal } from './ExpenseEditModal';
import { getCardInvoiceEntries, getInvoiceOpeningBreakdown, type InvoiceCycleDates } from './invoiceStatementDomain';
import { Modal, modalPrimaryActionClass, modalSecondaryActionClass } from '../ui/Modal';
import { GuardedCloseButton } from '../ui/unsavedChangesGuard';
import { formatInstallmentBadgeLabel, parseInstallmentTag } from '../../features/wallet/utils/cardInstallmentPlan';
import { formatWalletMoneyInput, parseWalletMoney } from '../../features/wallet/utils/parseWalletMoney';
import { resolveLiveBrazilianCentsChange } from '../../features/wallet/utils/liveBrazilianMoneyInput';
import { calculateInstallmentAdvancement } from '../../features/wallet/utils/minhasFinancasWalletTools';
import { createFinancialSearchMatcher } from '../../features/wallet/utils/financialSearch';

export type InstallmentDeleteScope = 'ALL' | 'CURRENT_AND_NEXT' | 'ONLY_CURRENT';

type CardInvoiceStatementProps = {
  cardId: string;
  /** Instituição do cartão (emissor · apelido •••• final) p/ cada lançamento. */
  institutionLabel?: string | null;
  dueMonth?: string | null;
  expenses: PersonalWalletExpense[];
  installments: PersonalWalletExpenseInstallment[];
  onEdit: (input: UpdatePersonalWalletExpense, requestId: string) => Promise<void>;
  onDelete: (expenseId: string, requestId: string) => Promise<void>;
  /** Excluir vários de uma vez (uma única operação no banco). */
  onDeleteMany?: (expenseIds: string[], requestId: string) => Promise<void>;
  onScopedInstallmentDelete?: (
    expense: PersonalWalletExpense,
    installment: PersonalWalletExpenseInstallment,
    scope: InstallmentDeleteScope,
    requestId: string,
  ) => Promise<void>;
  onAdvanceInstallments?: (
    expense: PersonalWalletExpense,
    currentDueMonth: string,
    countToAdvance: number,
    discountAmount: number,
    requestId: string,
  ) => Promise<void>;
  onCancelConsolidation?: (dueMonth: string, requestId: string) => Promise<void>;
  /** "Considerar no limite do cartão?" — a compra continua na fatura. */
  onToggleAffectsLimit?: (expense: PersonalWalletExpense, affectsLimit: boolean) => Promise<void>;
  headerAction?: React.ReactNode;
  cycleDates?: InvoiceCycleDates;
  className?: string;
  openingBalance?: number;
};

export const CardInvoiceStatement: React.FC<CardInvoiceStatementProps> = ({
  cardId,
  institutionLabel,
  dueMonth,
  expenses,
  installments,
  onEdit,
  onDelete,
  onDeleteMany,
  onScopedInstallmentDelete,
  onAdvanceInstallments,
  onToggleAffectsLimit,
  onCancelConsolidation,
  headerAction,
  cycleDates,
  openingBalance = 0,
  className = '',
}) => {
  const [editing, setEditing] = useState<PersonalWalletExpense | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState<PersonalWalletExpense | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmingMany, setConfirmingMany] = useState(false);
  const [deletingMany, setDeletingMany] = useState(false);
  const manyRequest = useRef<{ key: string; id: string } | null>(null);
  // Trocar de mês ou de cartão limpa a seleção: nunca excluir o que não está na tela.
  useEffect(() => { setSelecting(false); setSelectedIds(new Set()); setConfirmingMany(false); }, [dueMonth, cardId]);
  const [confirmingDeleteInstallment, setConfirmingDeleteInstallment] = useState<PersonalWalletExpenseInstallment | null>(null);
  const [deleteScope, setDeleteScope] = useState<InstallmentDeleteScope>('ALL');
  const [advancingExpense, setAdvancingExpense] = useState<PersonalWalletExpense | null>(null);
  const [advanceCount, setAdvanceCount] = useState<string>('1');
  const [advanceDiscount, setAdvanceDiscount] = useState<string>('');
  const [advancingBusy, setAdvancingBusy] = useState(false);
  const [confirmingConsolidation, setConfirmingConsolidation] = useState<PersonalWalletExpense | null>(null);
  const [cancelingConsolidation, setCancelingConsolidation] = useState(false);
  const consolidationRequests = useRef(new Map<string, string>());
  const advanceRequestIds = useRef(new Map<string, string>());
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [limitBusyId, setLimitBusyId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState('');
  const deleteRequestIds = useRef(new Map<string, string>());
  const entries = useMemo(() => getCardInvoiceEntries(cardId, dueMonth, expenses, installments), [cardId, dueMonth, expenses, installments]);
  const openingBreakdown = useMemo(
    () => getInvoiceOpeningBreakdown(cardId, dueMonth, expenses, installments),
    [cardId, dueMonth, expenses, installments],
  );
  const [showInitialDetails, setShowInitialDetails] = useState(false);
  useEffect(() => { setShowInitialDetails(false); }, [cardId, dueMonth]);

  const normalizedQuery = searchQuery.trim();
  const searchMatches = useMemo(() => createFinancialSearchMatcher(searchQuery), [searchQuery]);

  const visibleEntries = useMemo(() => entries.filter(({ expense, installment }) => {
    const remaining = Number(installment.amount) - Number(installment.paid_amount || 0);
    return searchMatches({
      texts: [
        expense.entry_type === 'INVOICE_OVERRIDE' ? 'Fatura consolidada' : expense.description,
        expense.category,
        expense.notes,
        formatInstallmentBadgeLabel(expense, installment),
        institutionLabel,
        expense.is_invoice_credit ? 'Crédito Estorno' : 'Compra',
        String(installment.installment_number),
        String(expense.installment_count),
      ],
      amounts: [
        expense.is_invoice_credit ? -remaining : remaining,
        Number(expense.amount),
        Number(installment.amount),
        Number(installment.paid_amount || 0),
      ],
      dates: [expense.expense_date, installment.due_month],
    });
  }), [entries, searchMatches]);

  const filteredTotal = useMemo(
    () =>
      visibleEntries.reduce(
        (sum, { expense, installment }) => {
          const remaining = Math.max(0, Number(installment.amount) - Number(installment.paid_amount || 0));
          return sum + (expense.is_invoice_credit ? -remaining : remaining);
        },
        0,
      ),
    [visibleEntries],
  );

  const futureInstallmentsByExpenseId = useMemo(() => {
    const map = new Map<string, PersonalWalletExpenseInstallment[]>();
    if (!dueMonth) return map;
    const normalizedMonth = dueMonth.slice(0, 10);
    for (const inst of installments) {
      if (inst.status === 'PENDING' && inst.due_month.slice(0, 10) > normalizedMonth && Number(inst.amount) - Number(inst.paid_amount || 0) > 0) {
        const list = map.get(inst.expense_id) || [];
        list.push(inst);
        map.set(inst.expense_id, list);
      }
    }
    return map;
  }, [installments, dueMonth]);

  const advancePreview = useMemo(() => {
    if (!advancingExpense || !dueMonth) return null;
    let parsedDiscount = 0;
    try {
      parsedDiscount = advanceDiscount.trim() ? parseWalletMoney(advanceDiscount) : 0;
    } catch {
      parsedDiscount = 0;
    }
    return calculateInstallmentAdvancement({
      expense: advancingExpense,
      allInstallments: installments,
      currentDueMonth: dueMonth,
      countToAdvance: Number(advanceCount) || 1,
      discountAmount: parsedDiscount,
    });
  }, [advancingExpense, installments, dueMonth, advanceCount, advanceDiscount]);

  const remove = async (expense: PersonalWalletExpense) => {
    setDeletingId(expense.id);
    const targetInstallment = confirmingDeleteInstallment;
    const chosenScope = deleteScope;
    setConfirmingDelete(null);
    setConfirmingDeleteInstallment(null);
    setError('');
    const deleteKey = `${expense.id}:${targetInstallment?.id || 'all'}:${chosenScope}`;
    const requestId = deleteRequestIds.current.get(deleteKey) || generateUUID();
    deleteRequestIds.current.set(deleteKey, requestId);
    try {
      if (
        onScopedInstallmentDelete &&
        targetInstallment &&
        Number(expense.installment_count || 1) > 1 &&
        chosenScope !== 'ALL'
      ) {
        await onScopedInstallmentDelete(expense, targetInstallment, chosenScope, requestId);
      } else {
        await onDelete(expense.id, requestId);
      }
      deleteRequestIds.current.delete(deleteKey);
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível excluir o lançamento.'); }
    finally { setDeletingId(null); }
  };

  const confirmAdvance = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!advancingExpense || !dueMonth || !onAdvanceInstallments || advancingBusy || !advancePreview) return;
    setAdvancingBusy(true);
    setError('');
    const key = `${advancingExpense.id}:${dueMonth}:${advancePreview.selectedInstallments.length}:${advancePreview.discountAmount.toFixed(2)}`;
    const requestId = advanceRequestIds.current.get(key) || generateUUID();
    advanceRequestIds.current.set(key, requestId);
    try {
      await onAdvanceInstallments(
        advancingExpense,
        dueMonth,
        advancePreview.selectedInstallments.length,
        advancePreview.discountAmount,
        requestId,
      );
      advanceRequestIds.current.delete(key);
      setAdvancingExpense(null);
      setAdvanceDiscount('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível antecipar as parcelas.');
    } finally {
      setAdvancingBusy(false);
    }
  };

  const cancelConsolidation = async (expense: PersonalWalletExpense) => {
    if (!onCancelConsolidation || !expense.invoice_due_month || cancelingConsolidation) return;
    setCancelingConsolidation(true);
    setError('');
    const month = expense.invoice_due_month.slice(0, 7) + '-01';
    const requestId = consolidationRequests.current.get(month) || generateUUID();
    consolidationRequests.current.set(month, requestId);
    try {
      await onCancelConsolidation(month, requestId);
      consolidationRequests.current.delete(month);
      setConfirmingConsolidation(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível cancelar a consolidação.');
      setConfirmingConsolidation(null);
    } finally { setCancelingConsolidation(false); }
  };

  return (
    <section aria-labelledby="invoice-statement-title" className={className || 'mx-2 mb-2 rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 sm:p-3'}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <h3 id="invoice-statement-title" className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
            <ReceiptText size={15} className="shrink-0 text-cyan-400" />
            <span>Lançamentos</span>
          </h3>
          <p className="text-[11px] text-slate-400">
            {cycleDates ? `Fecha ${cycleDates.closingDate.slice(8, 10)}/${cycleDates.closingDate.slice(5, 7)}` : dueMonth ? `Ciclo ${dueMonth.slice(5, 7)}/${dueMonth.slice(0, 4)}` : 'Nenhuma fatura'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onDeleteMany && (
            <button type="button" aria-pressed={selecting}
              onClick={() => { setSelecting(value => !value); setSelectedIds(new Set()); setError(''); }}
              className="min-h-9 rounded-md px-2 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-blue-400">
              {selecting ? 'Cancelar seleção' : 'Selecionar'}
            </button>
          )}
          {(openingBreakdown || openingBalance > 0) && (
            <button type="button" aria-expanded={showInitialDetails}
              aria-controls="invoice-initial-details" onClick={() => setShowInitialDetails(value => !value)}
              className="min-h-9 rounded-md px-2 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-blue-400">
              {showInitialDetails ? 'Ocultar detalhes' : 'Detalhes'}
            </button>
          )}
          {headerAction}
          <span className="text-xs tabular-nums text-slate-400">{entries.length}</span>
        </div>
      </header>

      {showInitialDetails && (openingBreakdown || openingBalance > 0) && (
        <div id="invoice-initial-details" className="mt-2 space-y-2 rounded-lg border border-slate-800 bg-slate-900/65 p-3 text-xs">
          {openingBreakdown && (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-300">Saldo inicial</span>
                <strong className="tabular-nums text-slate-100"><PrivateMoney value={formatMoney(openingBreakdown.opening)} /></strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-300">Após abertura</span>
                <strong className="tabular-nums text-slate-100"><PrivateMoney value={formatMoney(openingBreakdown.subsequent)} /></strong>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-slate-700 pt-2 font-semibold">
                <span>Total pendente</span>
                <strong className="tabular-nums text-emerald-300"><PrivateMoney value={formatMoney(openingBreakdown.current)} /></strong>
              </div>
            </>
          )}
          {openingBalance > 0 && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300">Saldo inicial fora deste ciclo</span>
              <strong className="tabular-nums text-amber-200"><PrivateMoney value={formatMoney(openingBalance)} /></strong>
            </div>
          )}
        </div>
      )}

      {!entries.length ? <p className="mt-2 rounded-lg border border-dashed border-slate-800 px-3 py-3 text-center text-xs text-slate-400">Nenhum lançamento ativo nesta fatura.</p> : (
        <>
          <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)_auto] items-stretch gap-2">
            <label className="relative flex min-h-10 min-w-0 items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-2.5 sm:px-3 text-slate-400 transition-colors focus-within:border-cyan-500/70 focus-within:ring-2 focus-within:ring-cyan-500/15">
              <Search size={14} className="shrink-0" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                aria-label="Buscar no extrato da fatura por nome, data, valor, categoria ou parcela"
                placeholder="Buscar compra, valor, data, categoria ou parcela…"
                className="min-w-0 flex-1 bg-transparent py-1.5 text-xs text-white outline-none placeholder:text-slate-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpar busca"
                  className="shrink-0 rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                >
                  <X size={13} />
                </button>
              )}
            </label>

            <div className="flex min-h-10 shrink-0 flex-col items-end justify-center rounded-xl bg-slate-900/70 px-2.5 py-1 ring-1 ring-inset ring-slate-800/90 sm:flex-row sm:items-center sm:gap-3 sm:px-3.5">
              <span className="text-[9px] font-semibold uppercase tracking-wide text-slate-400 sm:text-[11px] sm:normal-case sm:tracking-normal">
                {normalizedQuery ? `${visibleEntries.length}/${entries.length}` : 'Total lançado'}
              </span>
              <strong className={`whitespace-nowrap text-xs sm:text-sm font-extrabold tabular-nums tracking-tight leading-tight ${filteredTotal < 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                <PrivateMoney value={filteredTotal < 0 ? `− ${formatMoney(Math.abs(filteredTotal))}` : formatMoney(filteredTotal)} />
              </strong>
            </div>
          </div>

          {!visibleEntries.length ? (
            <p className="mt-2 rounded-lg border border-dashed border-slate-800 px-3 py-4 text-center text-xs text-slate-400">
              Nenhum lançamento encontrado para "{searchQuery.trim()}".
            </p>
          ) : (
            <div className="mt-2 divide-y divide-slate-800/70">
              {visibleEntries.map(({ expense, installment }) => {
            const installmentBadge = formatInstallmentBadgeLabel(expense, installment);
            const futurePending = futureInstallmentsByExpenseId.get(expense.id) || [];
            const isCredit = Boolean(expense.is_invoice_credit);
            const canAdvance = Boolean(onAdvanceInstallments && futurePending.length > 0 && expense.entry_type !== 'INVOICE_OVERRIDE' && !isCredit);
            const isOverride = expense.entry_type === 'INVOICE_OVERRIDE';
            const remainingAmount = Number(installment.amount) - Number(installment.paid_amount || 0);
            return (
              <article key={installment.id} className={`relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 py-1.5 lg:grid-cols-[minmax(0,1fr)_auto_auto] ${isOverride ? 'my-1 rounded-lg border border-amber-500/30 bg-amber-950/20 px-2.5' : ''} ${selecting && !isOverride ? 'pl-9' : ''}`}>
                {selecting && !isOverride && (
                  <input type="checkbox" aria-label={`Selecionar ${expense.description}`}
                    checked={selectedIds.has(expense.id)}
                    onChange={event => setSelectedIds(current => {
                      const next = new Set(current);
                      if (event.target.checked) next.add(expense.id); else next.delete(expense.id);
                      return next;
                    })}
                    className="absolute left-1.5 top-2 h-5 w-5 accent-rose-500" />
                )}
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className={`flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm font-semibold ${isOverride ? 'text-amber-200' : isCredit ? 'text-emerald-200' : 'text-slate-100'}`}>
                      <span className="min-w-0 break-words">{isOverride && expense.is_opening_summary ? 'Saldo inicial registrado' : isOverride ? 'Ajuste consolidado da fatura' : expense.description}</span>
                      {isCredit && <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">Crédito / Estorno</span>}
                      {installmentBadge && <span className="shrink-0 text-[11px] font-medium text-cyan-300">Parcela {installmentBadge}</span>}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-400">
                      <CalendarDays size={12} aria-hidden="true" />{expense.expense_date.split('-').reverse().join('/')}
                      <span aria-hidden="true">·</span><Tag size={12} aria-hidden="true" />{expense.category}
                      {institutionLabel && <><span aria-hidden="true">·</span><span>{institutionLabel}</span></>}
                      {installmentBadge && (() => {
                        const tag = parseInstallmentTag(expense);
                        if (tag.totalInstallments <= 1) return null;
                        // Total exato = soma das parcelas gravadas (centavos
                        // distribuídos); no meio do caminho as anteriores
                        // não estão no banco, então o total é aproximado.
                        const recordedCents = installments
                          .filter(item => item.expense_id === expense.id)
                          .reduce((sum, item) => sum + Math.round(Number(item.amount || 0) * 100), 0);
                        const perCents = Math.round(Number(installment.amount || 0) * 100);
                        const totalCents = tag.startInstallment === 1 && recordedCents > 0
                          ? recordedCents : perCents * tag.totalInstallments;
                        if (totalCents <= 0) return null;
                        return <span>· total da compra {tag.startInstallment > 1 ? '≈ ' : ''}
                          <PrivateMoney value={formatMoney(totalCents / 100)} /></span>;
                      })()}
                    </p>
                  </div>
                </div>
                <strong className={`col-start-2 row-start-1 shrink-0 whitespace-nowrap text-sm font-bold tabular-nums ${isOverride ? 'text-amber-200' : isCredit ? 'text-emerald-300' : 'text-rose-300'}`}>
                  <PrivateMoney value={isCredit ? `− ${formatMoney(remainingAmount)}` : formatMoney(remainingAmount)} />
                </strong>
                {isOverride && onCancelConsolidation && <div className="col-span-2 flex justify-end lg:col-start-3 lg:col-span-1 lg:row-start-1">
                  <button type="button" onClick={() => setConfirmingConsolidation(expense)} disabled={cancelingConsolidation}
                    className="min-h-11 rounded-md px-2 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-900/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-40 lg:min-h-8">Cancelar consolidação</button>
                </div>}
                {!isOverride && <div className="col-span-2 flex flex-wrap items-center justify-end gap-x-1 gap-y-0.5 lg:col-start-3 lg:col-span-1 lg:row-start-1">
                  {canAdvance && (
                    <button type="button" onClick={() => {
                      setAdvancingExpense(expense);
                      setAdvanceCount(String(futurePending.length));
                      setAdvanceDiscount('');
                    }}
                      aria-label={`Antecipar parcelas de ${expense.description}`}
                      className="inline-flex min-h-9 items-center justify-center gap-1 rounded-md px-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 lg:min-h-8">
                      <FastForward size={14} aria-hidden="true" /> Antecipar ({futurePending.length})
                    </button>
                  )}
                  {onToggleAffectsLimit && !isCredit && expense.entry_type !== 'INVOICE_OVERRIDE' && (
                    <button type="button" disabled={limitBusyId === expense.id}
                      onClick={async () => {
                        setLimitBusyId(expense.id); setError('');
                        try { await onToggleAffectsLimit(expense, expense.affects_limit === false); }
                        catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível alterar o limite.'); }
                        finally { setLimitBusyId(null); }
                      }}
                      aria-pressed={expense.affects_limit === false}
                      title={expense.affects_limit === false ? 'Fora do limite: continua na fatura, mas não consome o limite. Toque para voltar a considerar.' : 'Toque para não considerar no limite do cartão (continua na fatura).'}
                      className={`inline-flex min-h-9 items-center justify-center gap-1 rounded-md px-2 text-xs font-semibold hover:bg-slate-700/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-40 lg:min-h-8 ${expense.affects_limit === false ? 'text-amber-300' : 'text-slate-400'}`}>
                      {expense.affects_limit === false ? 'Fora do limite' : 'No limite'}
                    </button>
                  )}
                  <button type="button" onClick={() => setEditing(expense)} aria-label={`Editar ${expense.description}`}
                    className="inline-flex min-h-9 items-center justify-center gap-1 rounded-md px-2 text-xs text-blue-300 hover:bg-blue-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 lg:min-h-8">
                    <Pencil size={14} aria-hidden="true" /> Editar
                  </button>
                  <button type="button" disabled={deletingId === expense.id}
                    onClick={() => { setConfirmingDelete(expense); setConfirmingDeleteInstallment(installment); setDeleteScope('ALL'); }}
                    aria-label={`Excluir ${expense.description}`}
                    className="inline-flex min-h-9 items-center justify-center gap-1 rounded-md px-2 text-xs text-rose-300 hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 disabled:opacity-40 lg:min-h-8">
                    <Trash2 size={14} aria-hidden="true" /> Excluir
                  </button>
                </div>}
              </article>
            );
          })}
            </div>
          )}
        </>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-rose-300">{error}</p>}
      {editing && <ExpenseEditModal compact expense={editing} onClose={() => setEditing(null)} onSave={onEdit} />}
      {confirmingConsolidation && <Modal compact title="Cancelar valor consolidado?" subtitle="Preserva compras e histórico." onClose={() => !cancelingConsolidation && setConfirmingConsolidation(null)} busy={cancelingConsolidation}
        footer={<button type="button" disabled={cancelingConsolidation} onClick={() => { void cancelConsolidation(confirmingConsolidation); }} className={modalPrimaryActionClass}>Confirmar cancelamento</button>}>
        <p className="text-xs leading-relaxed text-slate-300">O valor consolidado será cancelado, sem excluir as compras individuais. Se existirem pagamentos registrados, a operação será bloqueada. Nenhum pagamento bancário será estornado.</p>
      </Modal>}
      {advancingExpense && advancePreview && (
        <Modal
          compact
          title="Antecipar parcelas"
          guardUnsavedChanges
          subtitle={`${advancingExpense.description} · ${advancePreview.futureInstallments.length} futura(s)`}
          icon={<FastForward size={17} />}
          onClose={() => !advancingBusy && setAdvancingExpense(null)}
          busy={advancingBusy}
          footerMode="custom"
          footer={<div className="flex flex-col gap-2 sm:flex-row-reverse pt-1">
              <button type="submit" form="advance-installments-form" disabled={advancingBusy} className={modalPrimaryActionClass}>
                <FastForward size={14} /> {advancingBusy ? 'Antecipando...' : 'Confirmar antecipação'}
              </button>
              <GuardedCloseButton disabled={advancingBusy} className={modalSecondaryActionClass}>
                Cancelar
              </GuardedCloseButton>
            </div>}
        >
          <form id="advance-installments-form" onSubmit={confirmAdvance} className="space-y-3 text-xs">
            <p className="text-slate-300 leading-relaxed">
              Puxe parcelas das próximas faturas para esta fatura e informe o desconto de antecipação (caso o banco conceda).
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1 text-slate-300">
                <span className="font-bold">Qtd. de parcelas a antecipar</span>
                <input
                  type="number"
                  min={1}
                  max={advancePreview.futureInstallments.length}
                  required
                  value={advanceCount}
                  onChange={(e) => setAdvanceCount(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </label>
              <label className="space-y-1 text-slate-300">
                <span className="font-bold">Desconto obtido (R$)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={advanceDiscount}
                  onChange={e => {const next=resolveLiveBrazilianCentsChange(e.currentTarget.value,advanceDiscount,(e.nativeEvent as InputEvent).inputType);if(next)setAdvanceDiscount(next.value);}}
                  onBlur={(e) => {
                    try { setAdvanceDiscount(formatWalletMoneyInput(e.target.value)); } catch { }
                  }}
                  placeholder="0,00"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </label>
            </div>
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3 space-y-1 text-slate-200">
              <div className="flex justify-between">
                <span>Selecionadas ({advancePreview.advancedBadgesLabel}):</span>
                <strong><PrivateMoney value={formatMoney(advancePreview.advancedSum)} /></strong>
              </div>
              {advancePreview.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-300">
                  <span>Desconto de antecipação:</span>
                  <strong>- <PrivateMoney value={formatMoney(advancePreview.discountAmount)} /></strong>
                </div>
              )}
              <div className="flex justify-between border-t border-emerald-500/20 pt-1.5 text-sm font-bold text-white">
                <span>Valor lançado nesta fatura:</span>
                <strong className="text-emerald-300"><PrivateMoney value={formatMoney(advancePreview.netAdvancedAmount)} /></strong>
              </div>
            </div>
          </form>
        </Modal>
      )}
      {selecting && (
        <div className="sticky bottom-2 z-10 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900/95 p-2 shadow-xl backdrop-blur">
          <span className="text-xs font-semibold text-slate-200">{selectedIds.size} selecionado(s)</span>
          <div className="flex gap-2">
            <button type="button" onClick={() => setSelectedIds(new Set(visibleEntries
              .filter(({ expense, installment }) => expense.entry_type !== 'INVOICE_OVERRIDE'
                && installment.status !== 'PAID' && Number(installment.paid_amount || 0) === 0)
              .map(({ expense }) => expense.id)))}
              className="min-h-9 rounded-lg border border-slate-700 px-3 text-xs font-semibold text-slate-200">Selecionar todos</button>
            <button type="button" disabled={!selectedIds.size} onClick={() => { setError(''); setConfirmingMany(true); }}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white disabled:opacity-40">
              <Trash2 size={13} /> Excluir
            </button>
          </div>
        </div>
      )}
      {confirmingMany && onDeleteMany && <Modal compact title={`Excluir ${selectedIds.size} lançamento(s)?`} subtitle="Saem do registro; fatura e limite são recalculados." icon={<AlertTriangle size={17} />} onClose={() => setConfirmingMany(false)} busy={deletingMany} footerMode="custom" footer={<div className="grid gap-2 sm:grid-cols-2">
            <button type="button" disabled={deletingMany} className={modalPrimaryActionClass} onClick={async () => {
              const visibleIds = new Set(visibleEntries.map(({ expense }) => expense.id));
              const ids = [...selectedIds].filter(id => visibleIds.has(id)).sort();
              if (!ids.length) { setError('Nenhum lançamento selecionado nesta fatura.'); return; }
              const key = ids.join(',');
              if (manyRequest.current?.key !== key) manyRequest.current = { key, id: generateUUID() };
              setDeletingMany(true); setError('');
              try {
                await onDeleteMany(ids, manyRequest.current.id);
                manyRequest.current = null;
                setConfirmingMany(false); setSelecting(false); setSelectedIds(new Set());
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : 'Não foi possível excluir os lançamentos.');
              } finally { setDeletingMany(false); }
            }}><Trash2 size={14} /> {deletingMany ? 'Excluindo…' : 'Excluir selecionados'}</button>
            <button type="button" disabled={deletingMany} onClick={() => setConfirmingMany(false)} className={modalSecondaryActionClass}>Manter</button>
          </div>}>
        <div className="space-y-3">
          <p className="text-sm leading-relaxed text-slate-300">Se algum não puder ser apagado (parcela paga ou vínculo), nada é apagado e o motivo aparece aqui.</p>
          {error && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">{error}</p>}
        </div>
      </Modal>}
      {confirmingDelete && <Modal compact title="Excluir lançamento?" subtitle="A fatura e o limite serão recalculados." icon={<AlertTriangle size={17} />} onClose={() => { setConfirmingDelete(null); setConfirmingDeleteInstallment(null); }} footerMode="custom" footer={<div className="flex flex-col gap-2 sm:flex-row-reverse">
            <button type="button" onClick={() => { void remove(confirmingDelete); }} disabled={deletingId === confirmingDelete.id} className={modalPrimaryActionClass}><Trash2 size={14} /> Excluir lançamento</button>
            <button type="button" onClick={() => { setConfirmingDelete(null); setConfirmingDeleteInstallment(null); }} disabled={deletingId === confirmingDelete.id} className={modalSecondaryActionClass}>Manter lançamento</button>
          </div>}>
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-slate-300">Excluir <strong className="text-white">{confirmingDelete.description}</strong> deste extrato?</p>
          {onScopedInstallmentDelete && Number(confirmingDelete.installment_count || 1) > 1 && confirmingDeleteInstallment && (
            <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs">
              <span className="block font-bold text-slate-300">Como deseja excluir este parcelamento?</span>
              <div role="radiogroup" aria-label="Como deseja excluir este parcelamento" className="grid gap-1.5 pt-1">
                {([
                  { scope: 'ONLY_CURRENT', label: `Apenas esta parcela (${formatInstallmentBadgeLabel(confirmingDelete, confirmingDeleteInstallment)})` },
                  { scope: 'CURRENT_AND_NEXT', label: 'Esta e as próximas parcelas' },
                  { scope: 'ALL', label: 'Todas as parcelas da compra' },
                ] as { scope: typeof deleteScope; label: string }[]).map(option => {
                  const selected = deleteScope === option.scope;
                  return (
                    <button key={option.scope} type="button" role="radio" aria-checked={selected} onClick={() => setDeleteScope(option.scope)}
                      className={`cf-motion-press flex min-h-11 w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-rose-400 ${selected ? 'border-rose-500/60 bg-rose-500/10 text-white' : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600'}`}>
                      <Trash2 size={14} className={selected ? 'shrink-0 text-rose-300' : 'shrink-0 text-slate-500'} />
                      <span className="min-w-0 flex-1">{option.label}</span>
                      {selected && <Check size={15} className="shrink-0 text-rose-300" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </Modal>}
    </section>
  );
};
