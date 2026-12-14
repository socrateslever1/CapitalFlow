import type { Loan } from '../../types';
import { businessDateInManaus } from '../../utils/businessDate';

/**
 * Prazo extra ("cliente pediu prazo até janeiro para quitar").
 *
 * Fonte única: colunas `prazo_extra_*` em `public.contratos` (Supabase),
 * gravadas somente pelas RPCs `set_contract_extra_term_v1` /
 * `cancel_contract_extra_term_v1`, com histórico em
 * `public.contract_extra_term_history`. CapitalFlow e SimpleCapital leem e
 * escrevem no mesmo lugar; nada fica só no aparelho.
 *
 * Semântica (regra do proprietário):
 * - Padrão: NÃO congela nada. Juros, multa e mora continuam correndo
 *   normalmente; o prazo apenas pausa classificação de atraso, alertas e
 *   cobrança até a data combinada.
 * - "Congelar tudo" (opcional, desligado por padrão): o total devido na
 *   concessão é fotografado em `prazo_extra_valor_congelado` e imposto nos
 *   recebimentos por condições de quitação por parcela
 *   (`payment_offer_*`, desconto zero, validade = prazo). Se o prazo vencer
 *   sem quitação, os encargos voltam a contar normalmente, igual à
 *   condição de recebimento atual.
 *
 * A vigência é derivada da data (Manaus), sem job: no dia seguinte ao
 * prazo o contrato volta sozinho a atrasado/crítico.
 */

export interface ExtraTermState {
  /** Data limite (yyyy-mm-dd) gravada no contrato, mesmo se já vencida. */
  until: string | null;
  freeze: boolean;
  frozenAmount: number | null;
  note: string | null;
  /** Vigente hoje (Manaus): prazo >= hoje. */
  active: boolean;
}

const dateKey = (value: unknown): string | null => {
  const key = String(value ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
};

export const getExtraTerm = (
  loan: Partial<Loan> | null | undefined,
  referenceDate: string = businessDateInManaus(),
): ExtraTermState => {
  const until = dateKey(loan?.prazoExtraAte ?? (loan as any)?.prazo_extra_ate);
  const frozenRaw = loan?.prazoExtraValorCongelado ?? (loan as any)?.prazo_extra_valor_congelado;
  const frozenAmount = frozenRaw == null || frozenRaw === '' ? null : Number(frozenRaw);
  return {
    until,
    freeze: Boolean(loan?.prazoExtraCongelar ?? (loan as any)?.prazo_extra_congelar),
    frozenAmount: frozenAmount != null && Number.isFinite(frozenAmount) ? frozenAmount : null,
    note: (loan?.prazoExtraNota ?? (loan as any)?.prazo_extra_nota ?? null) || null,
    active: until != null && until >= referenceDate,
  };
};

export const hasActiveExtraTerm = (
  loan: Partial<Loan> | null | undefined,
  referenceDate: string = businessDateInManaus(),
): boolean => getExtraTerm(loan, referenceDate).active;

/** Rótulo curto do selo: "Prazo extra até 15/01" (+ " · congelado"). */
export const extraTermBadgeLabel = (
  loan: Partial<Loan> | null | undefined,
  referenceDate: string = businessDateInManaus(),
): string | null => {
  const term = getExtraTerm(loan, referenceDate);
  if (!term.active || !term.until) return null;
  const [, month, day] = term.until.split('-');
  return `Prazo extra até ${day}/${month}${term.freeze ? ' · congelado' : ''}`;
};
