import type { CapitalAdvanceOrigin } from './capitalAdvanceOrigins';

/** Origem financeira de um contrato novo. Conta, cartão e fonte são recursos distintos: o servidor recebe o tipo, não só um id. */
export type ContractFundingOrigin =
  | { kind: 'DEFAULT' }
  | { kind: 'SOURCE'; id: string }
  | { kind: 'ACCOUNT'; id: string }
  | { kind: 'CARD'; id: string };

export const DEFAULT_FUNDING_ORIGIN: ContractFundingOrigin = { kind: 'DEFAULT' };

const WALLET_PREFIX = /^(ACCOUNT|CARD):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export const encodeWalletChoice = (kind: 'ACCOUNT' | 'CARD', id: string) => `${kind}:${id}`;

/** Valor do seletor -> conta/cartão direto; qualquer outro valor é fonte (id) ou Capital padrão (vazio). */
export function parseWalletChoice(value: string | null | undefined): { kind: 'ACCOUNT' | 'CARD'; id: string } | null {
  const match = WALLET_PREFIX.exec(String(value || ''));
  return match ? { kind: match[1].toUpperCase() as 'ACCOUNT' | 'CARD', id: match[2].toLowerCase() } : null;
}

export const isDirectWalletOrigin = (origin: ContractFundingOrigin | null | undefined): origin is { kind: 'ACCOUNT' | 'CARD'; id: string } =>
  origin?.kind === 'ACCOUNT' || origin?.kind === 'CARD';

export const choiceValueFor = (origin: ContractFundingOrigin | null | undefined, sourceId: string | null | undefined): string =>
  isDirectWalletOrigin(origin) ? encodeWalletChoice(origin.kind, origin.id) : (sourceId || '');

/**
 * Fonte "vinculada" (fluxo anterior): cartão, ou com vínculo/espelho na Carteira. Essas fontes continuam
 * pelo caminho existente (create_contract_atomic_v1); fontes independentes usam a emissão por origem direta.
 */
export function isLegacyLinkedSource(
  source: { id: string; type?: string | null },
  links: { cardSourceIds: ReadonlySet<string>; accountSourceIds: ReadonlySet<string>; walletOriginSourceIds: ReadonlySet<string> },
): boolean {
  return source.type === 'CARD' || source.type === 'MISTO'
    || links.cardSourceIds.has(source.id) || links.accountSourceIds.has(source.id) || links.walletOriginSourceIds.has(source.id);
}

/** Escolha de uma fonte (ou Capital padrão): vira origem direta somente quando independente; legada devolve null. */
export function originForSourceChoice(sourceId: string, legacy: boolean): ContractFundingOrigin | null {
  if (!sourceId) return DEFAULT_FUNDING_ORIGIN;
  return legacy ? null : { kind: 'SOURCE', id: sourceId };
}

/**
 * Conta/cartão do catálogo é selecionável quando o servidor a aceita na emissão direta.
 * Conta espelhada em fonte (legado) só é emitida pela fonte; disponibilidade desconhecida nunca vira R$ 0,00.
 */
export function isWalletOriginSelectable(origin: CapitalAdvanceOrigin, mirroredAccountIds: ReadonlySet<string> | null): boolean {
  if (!origin.selectable) return false;
  if (origin.available == null || !Number.isFinite(Number(origin.available))) return false;
  if (origin.kind === 'ACCOUNT') return mirroredAccountIds == null ? !origin.source_id : !mirroredAccountIds.has(origin.origin_id);
  return origin.kind === 'CARD';
}

export function walletOriginSubtitle(origin: CapitalAdvanceOrigin, selectable: boolean): string {
  if (origin.kind === 'ACCOUNT') return selectable ? 'Saldo em conta' : 'Conta espelhada em fonte · emita pela fonte';
  return selectable ? 'Crédito disponível' : (origin.detail || 'Cartão indisponível');
}

/** Disponibilidade depois da emissão; negativa barra a emissão (conferência final é do servidor). */
export function projectedAvailability(available: number | null | undefined, outflow: number): number | null {
  if (available == null || !Number.isFinite(Number(available)) || !Number.isFinite(outflow)) return null;
  return Math.round((Number(available) - outflow) * 100) / 100;
}

/** Argumentos da RPC create_contract_atomic_v2 a partir do contrato do formulário. */
export function toCreateContractV2Args(
  origin: ContractFundingOrigin,
  principal: number,
  cardTotal: number | null | undefined,
  cardInstallments: number | null | undefined,
) {
  const card = origin.kind === 'CARD';
  const total = card ? Math.round(((cardTotal && cardTotal > 0 ? cardTotal : principal)) * 100) / 100 : null;
  if (card && total != null && total < principal) throw new Error('O total cobrado no cartão não pode ser menor que o principal.');
  const installments = card ? Math.max(1, Math.min(120, Math.floor(Number(cardInstallments) || 1))) : 1;
  return {
    p_origin_kind: origin.kind,
    p_origin_id: origin.kind === 'DEFAULT' ? null : origin.id,
    p_card_total: total,
    p_card_installments: installments,
  };
}
