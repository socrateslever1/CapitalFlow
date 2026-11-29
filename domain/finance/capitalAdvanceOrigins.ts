export type CapitalAdvanceOriginKind = 'SOURCE' | 'ACCOUNT' | 'CARD';
export type CapitalAdvanceOrigin = {
  kind: CapitalAdvanceOriginKind;
  origin_id: string;
  source_id: string | null;
  label: string;
  institution: string;
  logo_url: string | null;
  available: number | null;
  selectable: boolean;
  detail: string;
};

export type CapitalAdvanceDraft = {
  originKey: string;
  origin: CapitalAdvanceOrigin | null;
  /** Total cobrado no cartão (com custo); vazio = mesmo valor do aporte. */
  total: string;
  fee: string;
};
export const EMPTY_CAPITAL_ADVANCE_DRAFT: CapitalAdvanceDraft = { originKey: '', origin: null, total: '', fee: '' };

export function advanceOriginKey(origin: Pick<CapitalAdvanceOrigin,'kind'|'origin_id'>): string {
  return origin.kind + ':' + origin.origin_id;
}

export function chooseAdvanceOrigin(origins: readonly CapitalAdvanceOrigin[], sourceId: string | undefined, method?: string): string {
  if (!sourceId) return '';
  const matches = origins.filter(o => o.selectable && o.source_id === sourceId);
  if (method === 'CREDIT_CARD') {
    const cards = matches.filter(o => o.kind === 'CARD');
    return cards.length === 1 ? advanceOriginKey(cards[0]) : '';
  }
  if (method === 'BANK_ACCOUNT_DEBIT') {
    const cash = matches.filter(o => o.kind !== 'CARD');
    return cash.length === 1 ? advanceOriginKey(cash[0]) : '';
  }
  return matches.length === 1 ? advanceOriginKey(matches[0]) : '';
}

export type CapitalAdvanceValidationOptions = {
  operationDate?: string;
  maxDate?: string;
  cardInstallments?: number;
  passCardFeeToClient?: boolean;
};

const cents = (value: number) => Number.isFinite(value) && value > 0 && value <= 999999999999.99 && Math.abs(value * 100 - Math.round(value * 100)) < 0.02;
const isoDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

export function validateAdvanceOrigin(
  origin: CapitalAdvanceOrigin | undefined,
  amount: number,
  total: number,
  options?: CapitalAdvanceValidationOptions,
): string | null {
  if (!cents(amount)) return 'Informe um valor de aporte válido.';
  if (!origin?.selectable || origin.available == null || !Number.isFinite(origin.available)) return 'Selecione uma origem disponível.';
  if (!cents(total) || total < amount || (origin.kind !== 'CARD' && total !== amount)) return 'Confira o valor total da origem.';
  if (origin.kind === 'CARD' && Math.round(total * 100) > Math.round(origin.available * 100)) return 'Limite disponível do cartão insuficiente.';
  if (origin.kind === 'ACCOUNT' && Math.round(amount * 100) > Math.round(origin.available * 100)) return 'Saldo insuficiente na conta de origem.';
  if (options?.operationDate) {
    if (!isoDate(options.operationDate) || options.operationDate < '2000-01-01') return 'Informe uma data válida para o aporte.';
    if (options.maxDate && options.operationDate > options.maxDate) return 'A data do aporte não pode ser futura.';
  }
  const installments = options?.cardInstallments ?? 1;
  if (origin.kind === 'CARD') {
    if (!Number.isInteger(installments) || installments < 1 || installments > 48) return 'Informe entre 1 e 48 parcelas na fatura do cartão.';
  } else {
    if (installments !== 1) return 'Parcelamento na fatura só se aplica ao cartão de crédito.';
    if (options?.passCardFeeToClient) return 'Repasse de taxa só se aplica ao cartão de crédito.';
  }
  return null;
}
