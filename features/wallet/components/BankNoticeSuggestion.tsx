import React, { useMemo } from 'react';
import { BankLogo } from '../../../components/wallet/BankLogo';
import { CheckCircle2 } from 'lucide-react';
import { PrivateMoney } from '../../../contexts/FinancialPrivacyContext';
import { formatMoney } from '../../../utils/formatters';
import { businessDateInManaus } from '../../../utils/businessDate';
import QuickExpenseModal from './QuickExpenseModal';
import { QuickIncomeModal } from './QuickIncomeModal';
import { useWalletSnapshot } from '../hooks/useWalletSnapshot';
import { dismissBankNotice, type CapturedBankNotice } from '../bankNotificationsBridge';
import {
  BANK_NOTICE_ACCOUNT_SUFFIX, collectExistingWalletEntries, findBankNoticeDuplicate,
  findCrossSourceDuplicate, bankNoticeOriginNote,
  type BankNoticeDuplicateMatch,
} from '../domain/bankNoticeDuplicates';

/**
 * Peças compartilhadas do radar de notificações: o cartão de sugestão com
 * veredito (já existe lançamento igual / provável duplicidade / novo) e a
 * conferência pré-preenchida. A página do radar e a folha automática
 * mobile usam exatamente o mesmo componente — nenhuma regra duplicada e
 * nada lança sozinho: só o formulário confirmado escreve.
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

export const BankNoticeReview: React.FC<{
  item: CapturedBankNotice; onClose: () => void; onRecorded: () => Promise<void>;
}> = ({ item, onClose, onRecorded }) => {
  const { data, loading, error, refresh } = useWalletSnapshot();
  if (loading) return <div role="status" className="fixed inset-0 z-[2200] grid place-items-center bg-slate-950/85 text-white">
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
  if (item.direction === 'IN') return <QuickIncomeModal
    key={item.id}
    notificationPrefill={{
      amountCents: item.cents,
      description: (item.merchant || 'Recebimento identificado por notificação do ' + item.institution)
        + ' ' + BANK_NOTICE_ACCOUNT_SUFFIX,
      date: localIsoDate(item.at),
      requestId: notificationRequestId(item.id),
      institution: item.institution,
      cardLastFour: item.cardLastFour,
    }}
    onClose={onClose}
    onSaved={async () => { await dismissBankNotice(item.id); await onRecorded(); }}
  />;
  return <QuickExpenseModal
    key={item.id} accounts={data.accounts} cards={data.cards}
    initialMode={item.mode} requireExplicitDestination
    notificationPrefill={{
      amountCents: item.cents,
      description: item.merchant
        || 'Despesa identificada por notificação do ' + item.institution,
      date: localIsoDate(item.at),
      requestId: notificationRequestId(item.id),
      originNote: bankNoticeOriginNote(item.institution),
      category: ['Uber', '99 (corridas)'].includes(item.institution) ? 'Transporte' : undefined,
    }}
    onClose={onClose}
    onSaved={async () => {
      // The existing form alone is responsible for a confirmed, idempotent financial write.
      await dismissBankNotice(item.id);
      await onRecorded();
    }}
  />;
};

const datetime = (timestamp: number) => new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
}).format(new Date(timestamp));

export const BankNoticeSuggestionCard: React.FC<{
  item: CapturedBankNotice;
  verdict: BankNoticeVerdict;
  busy?: boolean;
  onReview: (item: CapturedBankNotice) => void;
  /** Ignorar/vincular: mesmo dismiss — sai da fila e não reaparece. */
  onDismiss: (item: CapturedBankNotice) => void;
}> = ({ item, verdict, busy = false, onReview, onDismiss }) => {
  const { duplicate, cross } = verdict;
  return <article className="rounded-xl border border-slate-700 bg-slate-950 p-3">
    <div className="flex min-w-0 items-center justify-between gap-2">
      <BankLogo name={item.institution} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-white">
          {item.merchant || item.institution}
          {duplicate && <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">Já existe lançamento igual</span>}
          {cross && <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">Provável duplicidade</span>}
          {!duplicate && !cross && <span className="ml-2 rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-300">Novo</span>}
        </p>
        <p className="text-xs text-slate-400">{item.institution} · {datetime(item.at)} · {item.direction === 'IN' ? 'Possível recebimento' : item.mode === 'CARD' ? 'Possível compra no cartão' : 'Possível débito ou Pix'}{item.cardLastFour ? ` final ${item.cardLastFour}` : ''}</p>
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
        <button type="button" disabled={busy}
          onClick={() => onDismiss(item)}
          className="min-h-11 flex-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white disabled:opacity-50">
          Vincular ao existente
        </button>
        <button type="button" onClick={() => onReview(item)}
          className="min-h-11 flex-1 rounded-lg border border-slate-600 px-3 text-xs font-semibold text-slate-200">
          Lançar mesmo assim
        </button>
        <button type="button" disabled={busy}
          onClick={() => onDismiss(item)}
          className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 disabled:opacity-50">Ignorar</button>
      </div>
    </> : <>
      {cross
        ? <p className="mt-2 text-[11px] leading-relaxed text-amber-200">
            Provável duplicidade: a mesma compra também foi notificada pelo <strong>{cross.institution}</strong> e está no radar. Confirme uma só — vincule esta à outra sugestão para não lançar duas vezes.
          </p>
        : <p className="mt-2 text-[11px] text-slate-300">Novo: nenhum lançamento igual encontrado. Confira no banco antes de registrar — a notificação não comprova o lançamento.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => onReview(item)}
          className="min-h-11 flex-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white">
          Conferir e confirmar lançamento
        </button>
        {cross && <button type="button" disabled={busy}
          onClick={() => onDismiss(item)}
          className="min-h-11 flex-1 rounded-lg border border-amber-500/60 px-3 text-xs font-semibold text-amber-200 disabled:opacity-50">
          Vincular à sugestão do {cross.institution}
        </button>}
        <button type="button" disabled={busy}
          onClick={() => onDismiss(item)}
          className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 disabled:opacity-50">Ignorar</button>
      </div>
    </>}
  </article>;
};
