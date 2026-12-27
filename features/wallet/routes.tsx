import React from 'react';
import type { UserProfile } from '../../types';
import { CHAT_INTEGRATION_ENABLED } from '../../src/constants/featureFlags';
// Each section is downloaded only when opened: large card editors and PDF
// importers no longer slow the first view of the wallet.
const WalletOverviewPage = React.lazy(() => import('./pages/WalletOverviewPage').then(m => ({ default: m.WalletOverviewPage })));
const WalletCardsPage = React.lazy(() => import('./pages/WalletCardsPage').then(m => ({ default: m.WalletCardsPage })));
const WalletAccountsPage = React.lazy(() => import('./pages/WalletAccountsPage').then(m => ({ default: m.WalletAccountsPage })));
const WalletPayablesPage = React.lazy(() => import('./pages/WalletPayablesPage').then(m => ({ default: m.WalletPayablesPage })));
const WalletIncomePage = React.lazy(() => import('./pages/WalletIncomePage').then(m => ({ default: m.WalletIncomePage })));
const WalletChargePage = React.lazy(() => import('./pages/WalletChargePage').then(m => ({ default: m.WalletChargePage })));
const WalletReportPage = React.lazy(() => import('./pages/WalletReportPage').then(m => ({ default: m.WalletReportPage })));
const WalletIntegrationsPage = React.lazy(() => import('./pages/WalletIntegrationsPage').then(m => ({ default: m.WalletIntegrationsPage })));
const WalletBankNotificationsPage = React.lazy(() => import('./pages/WalletBankNotificationsPage').then(m => ({ default: m.WalletBankNotificationsPage })));

export type WalletRouteKey = 'visao-geral' | 'cartoes' | 'contas' | 'dividas' | 'receitas' | 'cobranca' | 'relatorio' | 'notificacoes' | 'integracoes';
export const WALLET_ROUTES: ReadonlyArray<{ key: WalletRouteKey; label: string }> = [
  { key: 'visao-geral', label: 'Visão geral' },
  { key: 'cartoes', label: 'Cartões' },
  { key: 'contas', label: 'Contas & PIX' },
  { key: 'dividas', label: 'Compromissos' },
  { key: 'receitas', label: 'Receitas' },
  { key: 'cobranca', label: 'Cobrar' },
];

export const getWalletRoute = (pathname: string): WalletRouteKey => {
  const segment = pathname.match(/^\/carteira\/([^/]+)/)?.[1] as WalletRouteKey | undefined;
  // Compatibilidade com links antigos: recebimentos fixos agora vivem dentro da conta.
  if (segment === 'receitas') return 'contas';
  if (segment === 'relatorio' || segment === 'notificacoes') return segment;
  if (segment === 'integracoes' && CHAT_INTEGRATION_ENABLED) return segment;
  return segment && WALLET_ROUTES.some(route => route.key === segment) ? segment : 'visao-geral';
};

export const WalletRouteView: React.FC<{ route: WalletRouteKey; activeUser?: UserProfile | null; onNavigate: (path: string) => void }> = ({ route, activeUser, onNavigate }) => {
  const view = route === 'cartoes' ? <WalletCardsPage activeUser={activeUser} onNavigate={onNavigate}/>
    : route === 'contas' ? <WalletAccountsPage activeUser={activeUser} onNavigate={onNavigate}/>
    : route === 'dividas' ? <WalletPayablesPage activeUser={activeUser} onNavigate={onNavigate}/>
    : route === 'receitas' ? <WalletIncomePage activeUser={activeUser} onNavigate={onNavigate}/>
    : route === 'cobranca' ? <WalletChargePage activeUser={activeUser}/>
    : route === 'relatorio' ? <WalletReportPage activeUser={activeUser} onNavigate={onNavigate}/>
    : route === 'integracoes' ? <WalletIntegrationsPage onNavigate={onNavigate}/>
    : route === 'notificacoes' ? <WalletBankNotificationsPage userId={activeUser?.id || ''} onNavigate={onNavigate}/>
    : <WalletOverviewPage activeUser={activeUser} onNavigate={onNavigate}/>;
  return <React.Suspense fallback={<div role="status" aria-label="Carregando seção da Carteira"
    className="grid gap-3 animate-pulse sm:grid-cols-2">
      <div className="h-40 rounded-xl bg-slate-900"/>
      <div className="h-40 rounded-xl bg-slate-900"/>
    </div>}><div key={route} className="cf-page-enter">{view}</div></React.Suspense>;
};
