import React from 'react';
import type { PersonalWalletAccount, PersonalWalletCard } from '../../services/personalWallet.service';
import type { SelectOptionItem } from '../ui/SelectOptionList';
import { formatMoney } from '../../utils/formatters';
import { AppIcon } from '../icons/AppIcons';
import { BankLogo } from './BankLogo';
import { resolveBankLogoDisplay } from '../../utils/bankLogoRegistry';

/** Logo da conta nas listas de seleção: banco cadastrado ou ícone de carteira para dinheiro em espécie. */
export const WalletAccountLogo: React.FC<{ account: PersonalWalletAccount }> = ({ account }) =>
  account.account_type === 'CASH' ? (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-700/60 bg-slate-800">
      <AppIcon name="walletGreen" size={18} />
    </span>
  ) : (
    <BankLogo name={account.institution_key || account.bank_name} alternateName={account.nickname}
      customImage={account.image_url} size="sm" />
  );

/** Ícone neutro para opções que não são conta (ex.: registro manual). */
export const WalletOptionGlyph: React.FC<{ name: React.ComponentProps<typeof AppIcon>['name'] }> = ({ name }) => (
  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-700/60 bg-slate-800">
    <AppIcon name={name} size={18} />
  </span>
);

/** Logo do cartão (banco emissor ou conta vinculada), sem foto do cartão. */
export const WalletCardLogo: React.FC<{ card: PersonalWalletCard; accounts?: PersonalWalletAccount[] }> = ({ card, accounts = [] }) => {
  const linked = accounts.find(account => account.id === card.account_id);
  return <BankLogo name={card.institution_key || linked?.bank_name || card.issuer || card.nickname}
    alternateName={card.issuer || card.nickname} variant="card" size="sm" />;
};

/** Opções padronizadas "conta bancária ou cartão" para o SelectOptionList, agrupadas e com logo. */
export function walletOriginOptions(input: {
  accounts: PersonalWalletAccount[];
  cards?: PersonalWalletCard[];
  accountValue: (account: PersonalWalletAccount) => string;
  cardValue?: (card: PersonalWalletCard) => string;
  /** Padrão: só cartões ativos. */
  cardFilter?: (card: PersonalWalletCard) => boolean;
}): SelectOptionItem[] {
  const accountItems: SelectOptionItem[] = input.accounts.map(account => ({
    value: input.accountValue(account),
    label: account.nickname,
    subtitle: 'Saldo disponível',
    group: 'Contas bancárias',
    rightValue: formatMoney(Number(account.balance || 0)),
    icon: <WalletAccountLogo account={account} />,
  }));
  const cardValue = input.cardValue;
  const cardItems: SelectOptionItem[] = cardValue ? (input.cards || []).filter(input.cardFilter || (card => card.status === 'ACTIVE')).map(card => ({
    value: cardValue(card),
    label: card.nickname,
    subtitle: 'Limite disponível',
    group: 'Cartões de crédito',
    rightValue: formatMoney(Math.max(0, Number(card.credit_limit || 0) - Number(card.used_limit || 0))),
    rightTone: 'slate',
    icon: <WalletCardLogo card={card} accounts={input.accounts} />,
  })) : [];
  return [...accountItems, ...cardItems];
}

/** Logo da fonte de capital nas listas: banco reconhecido pelo nome ou ícone do tipo (mesma regra do card de fontes). */
export const SourceOptionLogo: React.FC<{ name: string; type?: string | null }> = ({ name, type }) => {
  if (resolveBankLogoDisplay(name)) return <BankLogo name={name} size="sm" />;
  const icon = ['MISTO', 'CARD'].includes(type || '') ? 'wallet'
    : ['TERCEIROS', 'CASH'].includes(type || '') ? 'banknote'
      : type === 'WALLET' ? 'walletGreen' : 'bank';
  return <WalletOptionGlyph name={icon} />;
};
