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
    ? 'mb-0 w-auto max-w-full border-transparent bg-transparent px-1 py-0 gap-2'
    : 'mb-1.5 w-full border border-slate-800/80 bg-slate-900/70 px-2.5 py-1 gap-1.5'} grid min-w-0 grid-cols-2 items-center rounded-xl`}>
    <div className="relative flex min-w-0 items-center gap-1.5 pr-1.5 sm:gap-2 sm:pr-2">
      <span key={`balance-bank-icon-${route}-${inline ? 'inline' : 'stacked'}`} className="cf-wallet-icon-enter shrink-0">
        <AppIcon name="bank" size={inline ? 24 : 18} className="lg:scale-110" />
      </span>
      <div className="min-w-0">
        <span className="block truncate text-[9px] font-semibold uppercase tracking-[0.1em] text-slate-400">
          {inline ? 'Saldo em contas' : <><span className="sm:hidden">Contas</span><span className="hidden sm:inline">Saldo em contas</span></>}
        </span>
        <strong className={`cf-wallet-balance-value block truncate font-bold tabular-nums text-emerald-300 ${inline ? 'text-sm sm:text-base' : 'text-xs sm:text-sm'}`}><PrivateMoney value={formatMoney(accountBalance)} /></strong>
      </div>
    </div>
    <div className="relative flex min-w-0 items-center gap-1.5 border-l border-slate-800/90 pl-2 sm:gap-2 sm:pl-3">
      <span key={`balance-card-icon-${route}-${inline ? 'inline' : 'stacked'}`} className="cf-wallet-icon-enter shrink-0">
        <AppIcon name="wallet" size={inline ? 22 : 17} className="lg:scale-110" />
      </span>
      <div className="min-w-0">
        <span className="block truncate text-[9px] font-semibold uppercase tracking-[0.1em] text-slate-400">
          {inline ? 'Crédito disponível' : <><span className="sm:hidden">Crédito</span><span className="hidden sm:inline">Crédito disponível</span></>}
        </span>
        <strong className={`cf-wallet-card-value block truncate font-bold tabular-nums text-sky-300 ${inline ? 'text-sm sm:text-base' : 'text-xs sm:text-sm'}`}><PrivateMoney value={formatMoney(cardAvailable)} /></strong>
      </div>
    </div>
  </aside>;
};
