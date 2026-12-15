import type { PersonalWalletAccount, PersonalWalletCard } from '../../../services/personalWallet.service';
import {
  getCardAvailablePresentation,
  type CardAvailableMovements,
  type CardBankAvailableReference,
} from './cardAvailablePresentation';

/**
 * Ordem de apresentação da Carteira (pedido do proprietário, 14/12/2026):
 * primeiro as contas com mais dinheiro e os cartões com mais crédito.
 * Só ordenação — nenhum valor, saldo ou regra de cálculo muda aqui.
 *
 * Contas: saldo disponível exibido (`balance`), do maior para o menor.
 * Cartões: crédito DISPONÍVEL exibido na tela — o mesmo número de
 * `getCardAvailablePresentation().amount` ("Limite estimado" ou
 * "Disponível · banco …"), não o limite total (`credit_limit`). Assim a
 * ordem bate com o valor que a pessoa vê em cada cartão.
 *
 * Arquivados/inativos nunca lideram: conta com `archived_at` e cartão com
 * `status` diferente de `ACTIVE` (ex.: BLOCKED/CANCELED) vão depois de
 * todos os ativos, mesmo com saldo/disponível maior. Empate no valor:
 * nome (pt-BR) e, por último, id — ordem estável entre recarregamentos.
 */
const cents = (value: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
};

const byNameThenId = (
  a: { nickname: string; id: string },
  b: { nickname: string; id: string },
): number =>
  String(a.nickname || '').localeCompare(String(b.nickname || ''), 'pt-BR')
  || String(a.id).localeCompare(String(b.id));

export function sortAccountsByBalanceDesc<T extends Pick<PersonalWalletAccount, 'id' | 'nickname' | 'balance' | 'archived_at'>>(
  accounts: readonly T[],
): T[] {
  return [...accounts].sort((a, b) =>
    Number(Boolean(a.archived_at)) - Number(Boolean(b.archived_at))
    || cents(b.balance) - cents(a.balance)
    || byNameThenId(a, b));
}

export function sortCardsByAvailableDesc<T extends Pick<PersonalWalletCard, 'id' | 'nickname' | 'status' | 'credit_limit' | 'used_limit'>>(
  cards: readonly T[],
  bankAvailableReferences: readonly CardBankAvailableReference[] = [],
  cardMovements?: CardAvailableMovements,
): T[] {
  const availableCents = new Map(cards.map(card => [
    card.id,
    cents(getCardAvailablePresentation(card, bankAvailableReferences, cardMovements).amount),
  ]));
  return [...cards].sort((a, b) =>
    Number(a.status !== 'ACTIVE') - Number(b.status !== 'ACTIVE')
    || (availableCents.get(b.id) ?? 0) - (availableCents.get(a.id) ?? 0)
    || byNameThenId(a, b));
}
