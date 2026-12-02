import { PrivateMoney } from '../../../contexts/FinancialPrivacyContext';
import React from 'react';
import { AppIcon } from '../../../components/icons/AppIcons';
import { useLocation } from 'react-router-dom';
import { formatMoney } from '../../../utils/formatters';
import { useWalletSnapshot } from '../hooks/useWalletSnapshot';
import { getCardAvailablePresentation } from '../domain/cardAvailablePresentation';
import { getWalletRoute } from '../routes';

/** Saldo operacional compacto, presente também fora da Visão geral. */
export const WalletBalanceDock: React.FC<{ inline?: boolean }> = ({ inline = false }) => {
  const location = useLocation();
  const route = getWalletRoute(location.pathname);
  const { data } = useWalletSnapshot();
  if ((!inline && route === 'visao-geral') || !data) return null;
  const accountBalance = data.accounts.reduce((sum, account) => sum + Number(account.balance || 0), 0);
  const cardAvailable = data.cards.reduce((sum, card) =>
    sum + Math.round(getCardAvailablePresentation(card, data.cardInvoiceFacts, data).amount * 100), 0) / 100;
  return <aside aria-label="Saldo em contas" className={`${inline
    ? 'mb-0 w-auto max-w-full border-transparent bg-transparent px-1 py-0'
    : 'mb-2 w-full border-slate-800/80 bg-slate-950/80 px-3 py-1.5'} grid min-w-0 grid-cols-2 items-center gap-2 rounded-lg`}>
    <div className="relative flex min-w-0 items-center gap-2 pr-2">
      <span key={`balance-bank-icon-${route}-${inline ? 'inline' : 'stacked'}`} className="cf-wallet-icon-enter shrink-0">
        <AppIcon name="bank" size={25} className="lg:scale-110" />
      </span>
      <div className="min-w-0">
        <span className="block truncate text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-400">Saldo em contas</span>
        <strong className="cf-wallet-balance-value block truncate text-sm font-bold tabular-nums text-emerald-300 sm:text-base"><PrivateMoney value={formatMoney(accountBalance)} /></strong>
      </div>
    </div>
    <div className="relative flex min-w-0 items-center gap-2 border-l border-slate-800 pl-3">
      <span key={`balance-card-icon-${route}-${inline ? 'inline' : 'stacked'}`} className="cf-wallet-icon-enter shrink-0">
        <AppIcon name="wallet" size={23} className="lg:scale-110" />
      </span>
      <div className="min-w-0">
        <span className="block truncate text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-400">Crédito disponível</span>
        <strong className="cf-wallet-card-value block truncate text-sm font-bold tabular-nums text-sky-300 sm:text-base"><PrivateMoney value={formatMoney(cardAvailable)} /></strong>
      </div>
    </div>
  </aside>;
};
