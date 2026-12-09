import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ChartNoAxesCombined } from 'lucide-react';

export type WalletInsightScope = { kind: 'overview' | 'accounts' | 'cards' } | { kind: 'account'; accountId: string } | { kind: 'card'; cardId: string };
export const insightTitle = (kind: WalletInsightScope['kind']) => ({
  overview: 'Análise dos gastos', accounts: 'Resumo das contas', cards: 'Resumo dos cartões',
  account: 'Resumo da conta', card: 'Resumo da fatura',
})[kind];
const Insights = lazy(() => import('./WalletInsightsPanel').then(m => ({ default: m.WalletInsightsPanel })));

/** Relatório no fluxo normal da página; carrega ao aproximar-se do final, sem clique ou modal. */
export function WalletInsightsSection({ scope, month }: { scope: WalletInsightScope; month?: string | null }) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: '500px 0px' });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);
  const identity = scope.kind === 'card' ? scope.cardId : scope.kind === 'account' ? scope.accountId : scope.kind;
  const title = insightTitle(scope.kind);
  return <section ref={sectionRef} aria-label={title} className="min-w-0 space-y-3 border-t border-slate-800 pt-4 sm:pt-5">
    <h2 className="flex items-center gap-2 text-sm sm:text-base font-bold text-white"><ChartNoAxesCombined size={18} className="text-blue-400" aria-hidden="true"/>{title}</h2>
    {visible ? <Suspense fallback={<p role="status" className="py-4 text-sm text-slate-400">Preparando seu resumo…</p>}>
      <Insights key={identity + ':' + String(month || '').slice(0,7)} scope={scope} initialMonth={month}/>
    </Suspense> : <div aria-hidden="true" className="h-24 rounded-xl bg-slate-900/40"/>}
  </section>;
}
