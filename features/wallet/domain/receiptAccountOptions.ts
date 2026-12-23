import type { PersonalWalletAccount } from '../../../services/personalWallet.service';
import { sortAccountsByBalanceDesc } from './walletOrdering';

export type ReceiptAccountLike = Pick<
  PersonalWalletAccount,
  'id' | 'nickname' | 'bank_name' | 'institution_key' | 'balance' | 'archived_at' | 'bank_details'
>;

/** Todas as contas ativas, maior saldo primeiro (empate: nome, id). */
export function receiptAccountOptions<T extends ReceiptAccountLike>(
  accounts: readonly T[],
): T[] {
  return sortAccountsByBalanceDesc(accounts.filter(account => !account.archived_at));
}

/** O banco da notificação e a posição na lista nunca autorizam uma entrada. */
export function selectedReceiptAccount<T extends ReceiptAccountLike>(
  accounts: readonly T[], accountId: string,
): T | undefined {
  return accountId ? accounts.find(account => account.id === accountId && !account.archived_at) : undefined;
}
