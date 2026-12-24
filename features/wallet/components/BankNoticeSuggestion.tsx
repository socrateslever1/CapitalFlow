import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BankLogo } from '../../../components/wallet/BankLogo';
import { CheckCircle2 } from 'lucide-react';
import { PrivateMoney } from '../../../contexts/FinancialPrivacyContext';
import { formatMoney } from '../../../utils/formatters';
import { businessDateInManaus } from '../../../utils/businessDate';
import QuickExpenseModal from './QuickExpenseModal';
import { QuickIncomeModal } from './QuickIncomeModal';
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
  BANK_NOTICE_STATUS_LABEL, flipBankNoticeDirection, normalizeBankNoticeStatus,
  suggestInvoicePayment, type InvoiceCycleOption,
} from '../domain/bankNoticeReview';
import { getEffectiveInvoiceCycles } from '../../../components/wallet/invoiceStatementDomain';
import { PayInvoiceModal } from '../../../components/wallet/PayInvoiceModal';
import { personalWalletService } from '../../../services/personalWallet.service';
import { Modal, modalPrimaryActionClass, modalSecondaryActionClass } from '../../../components/ui/Modal';
import { SelectOptionList } from '../../../components/ui/SelectOptionList';

/**
 * Peças compartilhadas do radar de notificações: o cartão de sugestão com
 * veredito (já existe lançamento igual / provável duplicidade / novo) e a
 * conferência pré-preenchida. A página do radar, o histórico e a folha
 * automática mobile usam exatamente o mesmo componente — nenhuma regra
 * duplicada e nada lança/baixa sozinho: só o formulário confirmado
 * escreve, pela RPC oficial de cada fluxo.
 *
 * Conferência (23/12/2026): direção trocável recebimento ↔ pagamento com
 * veredito recalculado; saída que casa com fatura do mesmo banco (ou texto
 * indica) classifica "Pagamento de fatura" com cartão/fatura
 * pré-selecionados e trocáveis, baixa parcial pela RPC oficial sem
 * despesa nova; recebimento oferece cliente/contrato/acordo com pagador
 * pré-sugerido. Desfecho vira estado no histórico persistido
 * (confirmada/ignorada/vinculada), nunca some nem reoferece confirmado.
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

type ReviewStep = 'choose' | 'expense' | 'income' | 'invoice' | 'awaiting-client-payment';

export const BankNoticeReview: React.FC<{
  item: CapturedBankNotice; onClose: () => void; onRecorded: () => Promise<void>;
}> = ({ item, onClose, onRecorded }) => {
  const { data, loading, error, refresh } = useWalletSnapshot();
  const [direction, setDirection] = useState<'IN' | 'OUT'>(item.direction || 'OUT');
  const [step, setStep] = useState<ReviewStep>('choose');
  const [classification, setClassification] = useState<'EXPENSE' | 'INVOICE' | null>(null);
  const [cardId, setCardId] = useState('');
  const [dueMonth, setDueMonth] = useState('');
  const recordedRef = useRef(false);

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
    setCardId(invoiceSuggestion.cardId || '');
    setDueMonth(invoiceSuggestion.dueMonth || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direction, invoiceSuggestion.classified]);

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

  // Baixa de parcela de contrato acontece no PaymentManagerModal oficial;
  // o evento de pagamento gravado conclui esta conferência como
  // confirmada (não reoferece). Cancelar lá mantém a sugestão pendente.
  useEffect(() => {
    if (step !== 'awaiting-client-payment') return;
    const onPaymentRecorded = () => { void finishConfirmed(); };
    window.addEventListener('capitalflow:payment-recorded', onPaymentRecorded);
    return () => window.removeEventListener('capitalflow:payment-recorded', onPaymentRecorded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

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

  if (step === 'income') return <QuickIncomeModal
    key={item.id + direction}
    notificationPrefill={{
      amountCents: item.cents,
      description: (item.payer || item.merchant
        || 'Recebimento identificado por notificação do ' + item.institution)
        + ' ' + BANK_NOTICE_ACCOUNT_SUFFIX,
      date: localIsoDate(item.at),
      requestId: notificationRequestId(item.id),
      institution: item.institution,
      cardLastFour: item.cardLastFour,
      payer: item.payer || item.merchant,
    }}
    onClose={() => setStep('choose')}
    onSaved={finishConfirmed}
    onClientPaymentOpened={() => setStep('awaiting-client-payment')}
  />;

  if (step === 'expense') return <QuickExpenseModal
    key={item.id + direction} accounts={data.accounts} cards={data.cards}
    initialMode={effective.mode} requireExplicitDestination
    notificationPrefill={{
      amountCents: item.cents,
      description: item.merchant
        || 'Despesa identificada por notificação do ' + item.institution,
      date: localIsoDate(item.at),
      requestId: notificationRequestId(item.id),
      originNote: bankNoticeOriginNote(item.institution),
      category: ['Uber', '99 (corridas)'].includes(item.institution) ? 'Transporte' : undefined,
    }}
    onClose={() => setStep('choose')}
    onSaved={finishConfirmed}
  />;

  const selectedCard = data.cards.find(card => card.id === cardId) || null;
  const cardCycles = cycles.filter(cycle => cycle.cardId === cardId)
    .sort((a, b) => a.dueMonth.localeCompare(b.dueMonth));
  const selectedCycle = cardCycles.find(cycle => cycle.dueMonth === dueMonth) || null;

  if (step === 'invoice' && selectedCard && selectedCycle) return <PayInvoiceModal
    card={selectedCard} accounts={data.accounts}
    invoiceAmount={selectedCycle.amountCents / 100}
    dueMonth={selectedCycle.dueMonth}
    initialAmountCents={item.cents}
    initialRequestId={notificationRequestId(item.id)}
    onClose={() => setStep('choose')}
    onPay={async (payCardId, month, accountId, amount, requestId) => {
      await personalWalletService.payInvoicePartial(payCardId, month, accountId, amount, requestId);
      await finishConfirmed();
    }}
  />;

  const aboveInvoice = Boolean(selectedCycle && item.cents > selectedCycle.amountCents);
  const continueReview = () => {
    if (direction === 'IN') { setStep('income'); return; }
    if (classification === 'INVOICE' && selectedCard && selectedCycle) { setStep('invoice'); return; }
    setStep('expense');
  };

  return <Modal onClose={onClose} title="Conferir notificação"
    subtitle={`${item.institution} · ${localIsoDate(item.at).split('-').reverse().join('/')}`}
    icon={<BankLogo name={item.institution} size="sm"/>} compact size="md" footerMode="custom"
    footer={<div className="grid min-w-0 grid-cols-2 gap-2">
      <button type="button" onClick={onClose} className={modalSecondaryActionClass + ' min-w-0 px-2'}>
        Agora não
      </button>
      <button type="button" onClick={continueReview}
        disabled={direction === 'OUT' && classification === 'INVOICE' && (!selectedCard || !selectedCycle)}
        className={modalPrimaryActionClass + ' min-w-0 px-2 disabled:opacity-50'}>
        Continuar
      </button>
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
      <div>
        <span className="mb-1.5 block text-xs font-semibold text-slate-300">Direção</span>
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950 p-1" role="tablist" aria-label="Direção da notificação">
          {([['IN', 'Recebimento'], ['OUT', 'Pagamento']] as const).map(([value, label]) =>
            <button key={value} type="button" role="tab" aria-selected={direction === value}
              onClick={() => setDirection(value)}
              className={'min-h-11 rounded-lg px-2 text-xs font-semibold '
                + (direction === value ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800')}>
              {label}
            </button>)}
        </div>
        <p className="mt-1 text-[11px] text-slate-400">
          Se a notificação abriu trocada, inverta aqui: veredito e contas recalculam.
        </p>
      </div>
      {direction === 'OUT' && <div className="space-y-3">
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-slate-300">Classificação</span>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950 p-1" role="tablist" aria-label="Classificação do pagamento">
            {([['EXPENSE', 'Despesa'], ['INVOICE', 'Pagamento de fatura']] as const).map(([value, label]) =>
              <button key={value} type="button" role="tab" aria-selected={classification === value}
                onClick={() => setClassification(value)}
                className={'min-h-11 rounded-lg px-2 text-xs font-semibold '
                  + (classification === value ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800')}>
                {label}
              </button>)}
          </div>
          {invoiceSuggestion.classified && classification === 'INVOICE' && <p className="mt-1 text-[11px] text-blue-200">
            {invoiceSuggestion.reason === 'exact-amount'
              ? 'Valor igual ao de uma fatura do mesmo banco.'
              : 'O texto da notificação indica pagamento de fatura.'}
            {invoiceSuggestion.ambiguous ? ' Há mais de uma fatura com esse valor — confira a escolhida.' : ''}
          </p>}
        </div>
        {classification === 'INVOICE' && <>
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-300">Cartão</span>
            <SelectOptionList ariaLabel="Cartão da fatura" value={cardId}
              placeholder="Selecione o cartão"
              options={data.cards
                .filter(card => String(card.status || '').toUpperCase() !== 'ARCHIVED')
                .map(card => ({
                  value: card.id,
                  label: card.nickname,
                  subtitle: [card.issuer, card.last_four ? `final ${card.last_four}` : null]
                    .filter(Boolean).join(' · ') || undefined,
                }))}
              onChange={next => {
                setCardId(next);
                const nextCycles = cycles.filter(cycle => cycle.cardId === next)
                  .sort((a, b) => a.dueMonth.localeCompare(b.dueMonth));
                const exactCycle = nextCycles.find(cycle => cycle.amountCents === item.cents);
                setDueMonth((exactCycle || nextCycles[0])?.dueMonth || '');
              }}/>
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-300">Fatura</span>
            <SelectOptionList ariaLabel="Fatura" value={dueMonth}
              placeholder={cardId ? 'Selecione a fatura' : 'Escolha o cartão antes'}
              disabled={!cardId || !cardCycles.length}
              options={cardCycles.map(cycle => ({
                value: cycle.dueMonth,
                label: `Vencimento ${cycle.dueMonth.slice(0, 7).split('-').reverse().join('/')}`,
                rightValue: formatMoney(cycle.amountCents / 100),
              }))}
              onChange={setDueMonth}/>
          </div>
          {aboveInvoice && <p role="alert" className="rounded-lg border border-amber-500/50 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
            O valor da notificação é maior que o saldo desta fatura. Confira cartão e fatura —
            a baixa não passa do saldo em aberto.
          </p>}
          <p className="text-[11px] leading-relaxed text-slate-400">
            A baixa usa o pagamento de fatura oficial, libera limite e não cria despesa nova.
            Valor menor que a fatura é baixa parcial. Nada baixa sem você confirmar.
          </p>
        </>}
      </div>}
      {direction === 'IN' && <p className="text-[11px] leading-relaxed text-slate-400">
        Na próxima tela: entrada comum na conta escolhida ou recebimento de
        cliente/contrato/acordo, com cliente pré-sugerido pelo pagador quando casar.
      </p>}
      {step === 'awaiting-client-payment' && <p role="status" className="rounded-lg border border-blue-800/50 bg-blue-950/20 px-3 py-2 text-xs text-blue-200">
        Aguardando a baixa do contrato na tela oficial. Se cancelar lá, esta
        sugestão continua pendente no radar.
      </p>}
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
