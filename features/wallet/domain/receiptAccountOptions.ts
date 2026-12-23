import type { PersonalWalletAccount } from '../../../services/personalWallet.service';
import { institutionMatchesTexts } from './bankNoticeDuplicates';
import { sortAccountsByBalanceDesc } from './walletOrdering';

/**
 * Opções de recebimento da tela "Receber valor" (pedido do proprietário,
 * 23/12/2026, print da sugestão de recebimento do Nubank caindo na 99Pay):
 * TODAS as contas ativas aparecem para escolher, maior saldo primeiro, com
 * saldo visível em cada opção. Conta arquivada fica fora. A pré-seleção casa
 * o banco da notificação (instituição/final da conta quando houver); sem
 * casamento, vale a de maior saldo — nunca a primeira da ordem de cadastro.
 */
export type ReceiptAccountLike = Pick<
  PersonalWalletAccount,
  'id' | 'nickname' | 'bank_name' | 'institution_key' | 'balance' | 'archived_at' | 'bank_details'
>;

export type ReceiptAccountHint = {
  /** Instituição da notificação que originou a sugestão (ex.: "Nubank"). */
  institution?: string | null;
  /** Final (4 dígitos) trazido pela notificação, quando houver. */
  cardLastFour?: string | null;
};

/** Todas as contas ativas, maior saldo primeiro (empate: nome, id). */
export function receiptAccountOptions<T extends ReceiptAccountLike>(
  accounts: readonly T[],
): T[] {
  return sortAccountsByBalanceDesc(accounts.filter(account => !account.archived_at));
}

const accountDigits = (account: ReceiptAccountLike): string =>
  String(account.bank_details?.account_number || '').replace(/\D/g, '');

/**
 * Conta pré-selecionada: a do banco da notificação (entre as do mesmo banco,
 * a do final informado; depois a de maior saldo). Sem banco correspondente,
 * a ativa de maior saldo. '' quando não há conta ativa.
 */
export function preferredReceiptAccountId<T extends ReceiptAccountLike>(
  accounts: readonly T[],
  hint?: ReceiptAccountHint | null,
): string {
  const options = receiptAccountOptions(accounts);
  if (!options.length) return '';
  const institution = String(hint?.institution || '').trim();
  if (institution) {
    const sameBank = options.filter(account => institutionMatchesTexts(institution, [
      account.bank_name, account.institution_key, account.nickname,
    ]));
    if (sameBank.length) {
      const lastFour = /^\d{4}$/.test(String(hint?.cardLastFour || ''))
        ? String(hint?.cardLastFour) : null;
      const byFinal = lastFour
        ? sameBank.find(account => accountDigits(account).endsWith(lastFour))
        : undefined;
      return (byFinal ?? sameBank[0]).id;
    }
  }
  return options[0].id;
}
