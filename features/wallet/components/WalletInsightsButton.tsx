import React, { lazy, Suspense, useState } from 'react';
import { ChartNoAxesCombined, ChevronRight } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';

export type WalletInsightScope = { kind: 'overview' | 'accounts' | 'cards' } | { kind: 'account'; accountId: string } | { kind: 'card'; cardId: string };
export const insightTitle = (kind: WalletInsightScope['kind']) => ({
  overview: 'Resumo financeiro', accounts: 'Resumo das contas', cards: 'Resumo dos cartões',
  account: 'Resumo da conta', card: 'Resumo da fatura',
})[kind];
const Insights = lazy(() => import('./WalletInsightsPanel').then(m => ({ default: m.WalletInsightsPanel })));

export function WalletInsightsButton({ scope, month, compact = false }: {
  scope: WalletInsightScope; month?: string | null; compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const title = insightTitle(scope.kind);
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
      className={`cf-motion-press flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl border border-teal-400/25 bg-slate-900 px-3 py-2 text-left text-teal-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-teal-300 ${compact ? 'w-full sm:w-auto' : 'w-full'}`}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-teal-400/10 text-teal-300"><ChartNoAxesCombined size={21} strokeWidth={2} aria-hidden="true" /></span>
      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-100">{title}</span>{!compact && <span className="block text-xs text-slate-400">Histórico, categorias e comparação</span>}</span>
      <ChevronRight size={17} className="shrink-0 text-teal-300" aria-hidden="true"/>
    </button>
    {open && <Modal title={title} icon={<ChartNoAxesCombined size={20}/>} size="xl" variant="wallet" onClose={() => setOpen(false)} cancelLabel="Fechar resumo">
      <Suspense fallback={<p role="status" className="py-8 text-center text-sm text-slate-300">Preparando seu resumo…</p>}>
        <Insights scope={scope} initialMonth={month} />
      </Suspense>
    </Modal>}
  </>;
}
