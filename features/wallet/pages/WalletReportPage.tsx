import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, CreditCard, Landmark, TrendingDown, TrendingUp, ChevronDown } from 'lucide-react';
import { AppIcon } from '../../../components/icons/AppIcons';
import { PrivateMoney, useFinancialPrivacy } from '../../../contexts/FinancialPrivacyContext';
import { formatMoney } from '../../../utils/formatters';
import { walletRepository, type WalletOverviewSnapshot } from '../services/walletRepository';
import { WalletPageFrame } from '../components/WalletPageFrame';
import { deriveOverview } from './WalletOverviewPage';
import { businessDateInManaus } from '../../../utils/businessDate';
import { CategoryGaugeIcon } from '../../../components/wallet/CategoryGaugeIcon';
import { CategoryEntriesTrail, TrailChevron } from '../../../components/wallet/CategoryEntriesTrail';
import { CategoryDonut } from '../../../components/wallet/CategoryDonut';
import { getWalletCategoryVisual } from '../domain/walletCategoryVisual';
import { WalletSpendingPeriodCard } from '../components/WalletSpendingPeriodCard';
import type { UserProfile } from '../../../types';

const localDate = (): string => businessDateInManaus();

const DateOfCommitment: React.FC<{ value: string }> = ({ value }) => {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return <>{new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(date)}</>;
};

export const WalletReportPage: React.FC<{ activeUser?: UserProfile | null; onNavigate: (path: string) => void }> = ({ activeUser, onNavigate }) => {
  const privacyHidden = useFinancialPrivacy();
  const [snapshot, setSnapshot] = useState<WalletOverviewSnapshot | null>(null);
  const [today, setToday] = useState(localDate);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showProjectionDetails, setShowProjectionDetails] = useState(false);
  const refresh = useCallback(async (force = false) => {
    const result = await walletRepository.loadOverview({ force });
    setSnapshot(result);
    setToday(localDate());
    setError('');
  }, []);

  useEffect(() => {
    let active = true;
    let hasCached = false;
    setLoading(true);
    void walletRepository.peekCachedOverview().then(cached => {
      if (active && cached) {
        hasCached = true;
        setSnapshot(current => current ?? cached);
        setToday(localDate());
        setError('');
        setLoading(false);
      }
    });
    void walletRepository.loadOverview()
      .then(result => { if (active) { setSnapshot(result); setToday(localDate()); setError(''); } })
      .catch(() => { if (active && !hasCached) setError('Não foi possível carregar o relatório.'); })
      .finally(() => { if (active) setLoading(false); });
    const onUpdated = () => {
      void refresh(true).catch(() => {
        if (active && !hasCached) setError('Não foi possível atualizar os indicadores. Confira a conexão.');
      });
    };
    window.addEventListener('capitalflow:wallet-updated', onUpdated);
    return () => { active = false; window.removeEventListener('capitalflow:wallet-updated', onUpdated); };
  }, [refresh]);

  const [openCategory, setOpenCategory] = useState<string | null>(null);
  const report = useMemo(() => snapshot ? deriveOverview(snapshot, today) : null, [snapshot, today]);
  const monthLabel = useMemo(() => {
    const [year, month] = today.split('-').map(Number);
    return new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })
      .format(new Date(year, month - 1, 15));
  }, [today]);

  const cards = report ? [
    { label: 'Saldo em contas', value: report.balance.accountBalance, color: 'text-emerald-300', Icon: Landmark },
    { label: 'Receitas previstas', value: report.balance.pendingRecurringIncome, color: 'text-sky-300', Icon: TrendingUp },
    { label: 'Faturas do mês', value: report.balance.openCardInvoices, color: 'text-amber-300', Icon: CreditCard },
    { label: 'Outros compromissos', value: report.balance.monthPayables, color: 'text-rose-300', Icon: CalendarClock },
  ] : [];

  return <WalletPageFrame title="Relatório da Carteira"
    description={'Balanço e compromissos de ' + monthLabel + '. Valores da sua carteira, sem movimentar dinheiro.'}
    loading={loading} error={error}
    onRefresh={() => void refresh(true).catch(() => setError('Não foi possível atualizar o relatório.'))}
    onBack={() => onNavigate('visao-geral')}>
    {report && privacyHidden && <section aria-label="Relatório financeiro protegido"
      className="rounded-xl border border-slate-800 bg-slate-900 p-5 text-sm text-slate-300">
      Valores, categorias, percentuais e vencimentos estão ocultos.
      Use o controle de privacidade para visualizar o relatório.
    </section>}
    {report && !privacyHidden && <>
      <section aria-label="Resumo financeiro do mês" className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <h3 className="flex items-center gap-2 text-sm font-bold text-white"><AppIcon name="dashboard" size={20} /> Visão do mês</h3>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {cards.map(({ label, value, color, Icon }) => <div key={label}
            className="min-w-0 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <span className="flex items-start gap-1.5 text-[11px] text-slate-300">
              <Icon size={14} className="mt-0.5 shrink-0" />{label}
            </span>
            <strong className={'mt-2 block break-words text-base font-bold tabular-nums ' + color}>
              <PrivateMoney value={formatMoney(value)} />
            </strong>
          </div>)}
        </div>
        <div className="mt-3 rounded-lg border border-slate-700/80 bg-slate-950/60 p-3">
          <p className="text-xs text-slate-300">Sobra prevista após os compromissos cadastrados</p>
          <p className={'mt-1 break-words text-xl font-bold tabular-nums ' +
            (report.balance.projectedBalance < 0 ? 'text-rose-300' : 'text-emerald-300')}>
            <PrivateMoney value={formatMoney(report.balance.projectedBalance)} />
          </p>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
          Projeção = saldo em contas + receitas recorrentes ainda previstas − faturas e compromissos do mês.
          Não equivale ao saldo bancário nem ao lucro de empréstimos.
        </p>
      </section>
      {/* Consumo por período dentro do relatório (27/12/2026): fora da
          frente da visão geral, no fluxo desta tela, onde não atrapalha */}
      <WalletSpendingPeriodCard scope={{ kind: 'all' }} title="Consumo por período"
        userId={activeUser?.id} showCap cardFundedLoanIds={snapshot?.cardFundedLoanIds || []}
        returnableUnavailable={Boolean(snapshot?.returnableUnavailable)
          || !Array.isArray(snapshot?.returnableOperations)}
        expenses={snapshot?.expenses || []} operations={snapshot?.spendingOperations || []} />
      <section aria-label="Entenda a sobra prevista" className="rounded-xl border border-slate-800 bg-slate-900">
        <button type="button" aria-expanded={showProjectionDetails}
          onClick={() => setShowProjectionDetails(value => !value)}
          className="flex min-h-12 w-full items-center justify-between gap-3 p-4 text-left text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
          <span>Como calculamos a sobra prevista</span>
          <ChevronDown size={16} className={'shrink-0 text-slate-400 transition-transform ' + (showProjectionDetails ? 'rotate-180' : '')} />
        </button>
        {showProjectionDetails && <div className="space-y-3 border-t border-slate-800 p-4 text-xs leading-relaxed text-slate-300">
          <p>Começamos pelo saldo que existe nas contas hoje. Somamos receitas recorrentes que ainda estão previstas e subtraímos faturas e contas a pagar deste mês.</p>
          <p>Receitas previstas ainda não foram recebidas. O resultado é uma estimativa depois dos compromissos cadastrados; não representa lucro de contratos nem limite disponível dos cartões. Compras já incluídas nas faturas não são descontadas duas vezes.</p>
        </div>}
      </section>      <section aria-label="Despesas por categoria" className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">Consumo por categoria (gasto de fato)</h3>
          <strong className="text-base font-bold tabular-nums text-white"><PrivateMoney value={formatMoney(report.spending.total)} /></strong>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          {report.spending.count} {report.spending.count === 1 ? 'lançamento no mês' : 'lançamentos no mês'}
        </p>
        {report.spending.categories.length > 0 && <div className="mt-4">
          <CategoryDonut slices={report.spending.categories}
            center={<><span className="text-[10px] uppercase tracking-wide text-slate-400">Total</span><strong className="text-sm font-bold tabular-nums text-white"><PrivateMoney value={formatMoney(report.spending.total)} /></strong></>} />
        </div>}
        {report.spending.categories.length ? <ul className="mt-4 space-y-3">
          {report.spending.categories.map(category => {
            const open = openCategory === category.name;
            return <li key={category.name} className="min-w-0">
            <button type="button" aria-expanded={open} onClick={() => setOpenCategory(open ? null : category.name)}
              aria-label={`${category.name}: ver as ${category.count} compras`}
              className="flex w-full min-w-0 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
            <CategoryGaugeIcon category={category.name} percentage={category.percentage} size={40} />
            <div className="min-w-0 flex-1">
            <div className="mb-1 flex justify-between gap-3 text-xs">
              <span className="min-w-0 truncate text-slate-200">{category.name}</span>
              <span className="shrink-0 tabular-nums text-slate-300">
                <PrivateMoney value={formatMoney(category.amount)} /> · {category.percentage}%
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div className="h-full rounded-full" style={{ width: Math.min(100, category.percentage) + '%', backgroundColor: getWalletCategoryVisual(category.name).color }} />
            </div>
            </div>
            <TrailChevron open={open} />
            </button>
            {open && <CategoryEntriesTrail category={category.name} entries={category.entries} />}
          </li>;
          })}
        </ul> : <p className="mt-4 text-sm text-slate-400">Nenhuma despesa registrada neste mês.</p>}
        {!snapshot?.returnableUnavailable && report.spending.returnableAmount > 0 && <p className="mt-3 flex items-baseline justify-between gap-2 border-t border-slate-800 pt-2 text-xs">
          <span className="min-w-0 truncate text-violet-300">Retornável no mês · empréstimo a receber (fora do consumo)</span>
          <strong className="shrink-0 tabular-nums text-violet-200">
            <PrivateMoney value={formatMoney(report.spending.returnableAmount)} />
          </strong>
        </p>}
        {snapshot?.returnableUnavailable && <p className="mt-3 border-t border-slate-800 pt-2 text-[11px] text-amber-300">
          Retornável indisponível agora — linha suprimida para não duplicar
          empréstimo financiado no cartão.
        </p>}
        {report.spending.ambiguousAmount > 0 && <p className="mt-2 text-[11px] text-amber-300">
          A conferir: <PrivateMoney value={formatMoney(report.spending.ambiguousAmount)} /> em
          categoria genérica de empréstimo dentro do consumo — pode ser parcela sua ou a receber.
        </p>}
        {report.spending.unclassifiedAmount > 0 && <p className="mt-2 text-[11px] text-amber-300">
          A conferir: <PrivateMoney value={formatMoney(report.spending.unclassifiedAmount)} /> em
          pagamento sem categoria, dentro do consumo até classificar.
        </p>}
        <p className="mt-3 text-[11px] text-slate-400">
          O consumo reflete o valor original das compras, inclusive parceladas.
          Empréstimo a cliente, transferência entre contas e pagamento de fatura
          não entram aqui. Não some novamente às faturas do balanço.
        </p>
      </section>
      <section aria-label="Próximos vencimentos" className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <h3 className="text-sm font-bold text-white">Próximos vencimentos</h3>
        {report.upcoming.length ? <ul className="mt-3 divide-y divide-slate-800">
          {report.upcoming.map(item => <li key={item.id} className="flex min-w-0 items-center justify-between gap-3 py-3 text-xs">
            <div className="min-w-0">
              <p className="truncate font-semibold text-slate-200">{item.title}</p>
              <p className="mt-1 text-slate-400"><DateOfCommitment value={item.dueDate} /> · {item.institution}</p>
            </div>
            <strong className="shrink-0 tabular-nums text-white"><PrivateMoney value={formatMoney(item.amount)} /></strong>
          </li>)}
        </ul> : <p className="mt-3 text-sm text-slate-400">Nenhum vencimento próximo identificado.</p>}
        <p className="mt-2 text-[11px] text-slate-400">Exibição limitada aos próximos oito registros com vencimento até 45 dias.</p>
      </section>
    </>}
  </WalletPageFrame>;
};
