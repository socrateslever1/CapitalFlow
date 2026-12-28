import { AppIcon } from '../../components/icons/AppIcons';
import { LayoutGroup, motion } from 'framer-motion';
import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, CalendarClock, CreditCard, Landmark, LayoutDashboard, LockKeyhole, TrendingUp, WifiOff } from 'lucide-react';
import { AccountsIcon, CardsIcon, OverviewIcon, PayablesIcon } from '../../components/wallet/WalletNavIcons';
import { useLocation, useNavigate } from 'react-router-dom';
import type { UserProfile } from '../../types';
import { useWalletAccess } from './hooks/useWalletAccess';
import { useWalletRealtime } from './hooks/useWalletRealtime';
import { getWalletRoute, WALLET_ROUTES, WalletRouteView } from './routes';
import { WalletExpenseFab } from './components/WalletExpenseFab';
import { NativeWalletFileInbox } from './NativeWalletFileInbox';
import { PageHeader } from '../../components/ui/PageHeader';
import { WalletBalanceDock } from './components/WalletBalanceDock';
import { walletRepository } from './services/walletRepository';

const StateCard: React.FC<{ kind: 'inactive' | 'error'; message: string; onRetry?: () => void }> = ({ kind, message, onRetry }) => <section className="mx-auto mt-10 max-w-xl rounded-xl border border-slate-800 bg-slate-900 p-6 text-center text-white">
  {kind === 'inactive' ? <LockKeyhole className="mx-auto mb-4 text-amber-300" size={34}/> : <AlertTriangle className="mx-auto mb-4 text-rose-300" size={34}/>}
  <h1 className="text-xl font-bold">{kind === 'inactive' ? 'Módulo Carteira não está ativo' : 'Carteira temporariamente indisponível'}</h1>
  <p className="mt-2 text-sm text-slate-400">{message}</p>
  {onRetry && <button type="button" onClick={onRetry} className="mt-5 min-h-11 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white">Tentar novamente</button>}
</section>;

const navigationIcons = { 'visao-geral': LayoutDashboard, cartoes: CreditCard, contas: Landmark, dividas: CalendarClock, receitas: TrendingUp, cobranca: Landmark, relatorio: LayoutDashboard, notificacoes: LayoutDashboard };
const activeTabPillClass = 'pointer-events-none absolute inset-0 -z-10 rounded-lg bg-blue-600/20 ring-1 ring-inset ring-blue-500/50';
const reducedMotionQuery = '(prefers-reduced-motion: reduce)';
const readReducedMotion = () => window.matchMedia?.(reducedMotionQuery).matches ?? true;
const subscribeReducedMotion = (notify: () => void) => {
  const query = window.matchMedia?.(reducedMotionQuery);
  query?.addEventListener?.('change', notify);
  return () => query?.removeEventListener?.('change', notify);
};
const preferStaticOnServer = () => true;

const WalletModule: React.FC<{ activeUser?: UserProfile | null }> = ({ activeUser }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const access = useWalletAccess();
  const reduceMotion = useSyncExternalStore(subscribeReducedMotion, readReducedMotion, preferStaticOnServer);
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const invalidate = useCallback(() => window.dispatchEvent(new Event('capitalflow:wallet-updated')), []);
  // Sincronização permanece automática; o status não ocupa espaço no cabeçalho.
  useWalletRealtime(access.status === 'active' ? access.userId : null, invalidate);
  const route = getWalletRoute(location.pathname);
  // Abertura direta por cartão/conta deve preservar TODOS os níveis no histórico:
  // Painel → Visão geral → seção → detalhe.
  const go = useCallback((path: string) => {
    const target = `/carteira/${path}`;
    const directCard = path.startsWith('cartoes?card=');
    const directAccount = path.startsWith('contas?conta=');
    if (route === 'visao-geral' && (directCard || directAccount)) {
      navigate(`/carteira/${directCard ? 'cartoes' : 'contas'}`, {
        state: { walletSectionFromOverview: true },
      });
      navigate(target, { state: { walletDetailFromOverview: true } });
      return;
    }
    navigate(target);
  }, [navigate, route]);

  // Na lista, o botão Voltar do Android sempre retorna à Visão geral:
  // não reaproveitar uma rota de Painel que não é a tela anterior na Carteira.
  const backFromWalletSection = useCallback(() => {
    if (location.state?.walletSectionFromOverview && Number(window.history.state?.idx ?? 0) > 0) {
      navigate(-1);
    } else {
      navigate('/carteira/visao-geral', { replace: true });
    }
  }, [location.state, navigate]);
  useEffect(() => {
    if ((route !== 'cartoes' && route !== 'contas') || location.search.includes('card=') ||
      location.search.includes('conta=')) return;
    const handleBack = (event: Event) => {
      event.preventDefault();
      backFromWalletSection();
    };
    window.addEventListener('capitalflow:back', handleBack);
    return () => window.removeEventListener('capitalflow:back', handleBack);
  }, [route, location.search, backFromWalletSection]);
  const prefetchWallet = useCallback(async (force: boolean) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    setSyncing(true);
    setSyncError(false);
    const complete = await walletRepository.prefetchFull({ force });
    setSyncing(false);
    setSyncError(!complete);
  }, []);

  useEffect(() => {
    const syncNetwork = () => {
      const nowOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setOffline(nowOffline);
      if (!nowOffline && access.status === 'active') void prefetchWallet(true);
    };
    window.addEventListener('online', syncNetwork);
    window.addEventListener('offline', syncNetwork);
    return () => {
      window.removeEventListener('online', syncNetwork);
      window.removeEventListener('offline', syncNetwork);
    };
  }, [access.status, prefetchWallet]);

  useEffect(() => {
    if (access.status !== 'active') return;
    // Baixa todos os módulos lazy e dados completos da Carteira uma única vez para navegação instantânea e uso offline.
    void import('./pages/WalletCardsPage').catch(() => undefined);
    void import('./pages/WalletAccountsPage').catch(() => undefined);
    void import('./pages/WalletPayablesPage').catch(() => undefined);
    void import('./pages/WalletIncomePage').catch(() => undefined);
    void import('./pages/WalletReportPage').catch(() => undefined);
    if (!offline) {
      void prefetchWallet(false);
    }
  }, [access.status, offline, prefetchWallet]);

  // Sub-seções fora das abas (Notificações, Relatório, Conexões): no
  // mobile elas têm cabeçalho próprio enxuto com voltar integrado;
  // empilhar Minha Carteira + abas + saldos acima comia metade da
  // tela antes do conteúdo (print do proprietário 24/12 13:46).
  const isSubSection = route === 'notificacoes' || route === 'relatorio' || route === 'integracoes';
  // Demonstração não tem sessão real: a Carteira pessoal explica o vazio
  // em vez de tentar o servidor e mostrar erro cru em inglês.
  if (activeUser?.id === 'DEMO') return <section className="mx-auto mt-10 max-w-xl rounded-xl border border-slate-800 bg-slate-900 p-6 text-center text-white">
    <LockKeyhole className="mx-auto mb-4 text-blue-300" size={34}/>
    <h1 className="text-xl font-bold">Minha Carteira na demonstração</h1>
    <p className="mt-2 text-sm leading-relaxed text-slate-400">Contas, cartões e lançamentos pessoais ficam guardados na sua conta, por isso não aparecem no Modo Demonstração. Aqui você ainda não tem nenhuma conta cadastrada. Crie sua conta gratuita ou entre com seu login para cadastrar contas e cartões e lançar gastos e recebimentos.</p>
  </section>;
  if (access.status === 'loading') return <div aria-label="Carregando módulo Carteira" className="mx-auto mt-8 h-72 max-w-5xl animate-pulse rounded-xl bg-slate-900"/>;
  if (access.status === 'inactive') return <StateCard kind="inactive" message="Ative a Carteira no seu plano para acessar contas, cartões, dívidas e cobranças PIX."/>;
  if (access.status === 'error') return <StateCard kind="error" message={access.message} onRetry={access.retry}/>;

  return <main className="w-full pb-4">
    <div className={`mb-3 w-full ${isSubSection ? 'hidden lg:block' : ''}`}>
      <PageHeader iconClassName="border-slate-700/70 bg-slate-900 shadow-black/30" className="border-b-0 pb-0" icon={<AppIcon name="wallet" size={28} />}
        title={<>Minha <span className="text-blue-500">Carteira</span></>}
        subtitle="Contas, cartões e compromissos"/>
    </div>
    <nav aria-label="Navegação da Carteira"
      className={`mb-1.5 w-full min-w-0 grid-cols-4 items-center gap-0.5 rounded-xl border border-slate-800 bg-slate-900/70 p-0.5 sm:flex sm:flex-wrap sm:gap-1.5 sm:p-1 ${isSubSection ? 'hidden lg:flex' : 'grid'}`}>
      <LayoutGroup>
      {WALLET_ROUTES.filter(item => item.key !== 'cobranca' && item.key !== 'receitas').map(item => {
        const Icon = navigationIcons[item.key];
        const active = route === item.key;
        const mobileLabel = item.key === 'visao-geral' ? 'Geral'
          : item.key === 'contas' ? 'Contas'
          : item.key === 'dividas' ? 'Pagar'
          : item.label;
        return (
          <button key={item.key} type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => go(item.key)} aria-label={item.label}
            className={`group relative isolate flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-center sm:flex-row sm:gap-2 sm:px-4 sm:py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400 ${
              active
                ? 'text-blue-100'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}>
            {active && (reduceMotion
              ? <span aria-hidden="true" className={activeTabPillClass} />
              : <motion.span aria-hidden="true" layoutId="wallet-active-tab" layout="position"
                  initial={false} className={activeTabPillClass}
                  transition={{ type: 'spring', duration: 0.36, bounce: 0.15 }} />)}
            {item.key === 'visao-geral' ? <OverviewIcon active={active}/>
              : item.key === 'cartoes' ? <CardsIcon active={active}/>
              : item.key === 'contas' ? <AccountsIcon active={active}/>
              : item.key === 'dividas' ? <PayablesIcon active={active}/>
              : <Icon size={15} strokeWidth={active ? 2.2 : 1.9} aria-hidden="true"
                  className={active ? 'text-blue-300' : 'text-slate-400 group-hover:text-slate-200'}/>}
            <span className="whitespace-nowrap text-[11px] font-semibold leading-tight sm:hidden">{mobileLabel}</span>
            <span className="hidden whitespace-nowrap text-sm font-semibold sm:inline">{item.label}</span>
          </button>
        );
      })}
      </LayoutGroup>
      <div className="hidden min-w-0 flex-1 justify-end lg:flex">
        <WalletBalanceDock inline />
      </div>
    </nav>
    {route !== 'visao-geral' && !isSubSection && <div className="lg:hidden">
      <WalletBalanceDock />
    </div>}
    {(offline || syncing || syncError) && (
      <div
        role={syncError && !offline && !syncing ? 'alert' : 'status'}
        className={`mb-2.5 flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${
          offline || (syncError && !syncing)
            ? 'border-amber-500/30 bg-amber-950/20 text-amber-200'
            : 'border-slate-800 bg-slate-900/70 text-slate-300'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {offline && <WifiOff size={14} className="shrink-0 text-amber-300" />}
          <span className="truncate">
            {offline
              ? 'Modo offline — exibindo dados salvos neste aparelho (somente consulta).'
              : syncing
                ? 'Atualizando dados da Carteira...'
                : 'Não foi possível atualizar a Carteira. Os dados salvos continuam disponíveis.'}
          </span>
        </span>
        {!offline && syncError && !syncing && (
          <button type="button" className="shrink-0 font-semibold text-amber-200 underline hover:text-white" onClick={() => void prefetchWallet(true)}>
            Tentar novamente
          </button>
        )}
      </div>
    )}
    <WalletRouteView route={route} activeUser={activeUser} onNavigate={go}/>

    {!isSubSection && <WalletExpenseFab />}
    <NativeWalletFileInbox />
  </main>;
};

export default WalletModule;

