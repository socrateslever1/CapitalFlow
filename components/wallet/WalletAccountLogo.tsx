import React from 'react';
import type { PersonalWalletAccount } from '../../services/personalWallet.service';
import { AppIcon } from '../icons/AppIcons';
import { BankLogo } from './BankLogo';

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
