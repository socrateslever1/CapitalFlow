import type { IntegrationAuditEntry, IntegrationToken } from '../../../services/chatIntegration.service';

const validTimestamp = (value: string | null | undefined): number => {
  if (!value) return 0;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
};

export const resolveIntegrationLastUsedAt = (
  token: Pick<IntegrationToken, 'last_used_at'>,
  audit: readonly IntegrationAuditEntry[],
): string | null => {
  const candidates = [
    ...(token.last_used_at ? [token.last_used_at] : []),
    ...audit.map(entry => entry.created_at),
  ].filter(value => validTimestamp(value) > 0);
  return candidates.sort((a, b) => validTimestamp(b) - validTimestamp(a))[0] || null;
};

export const resolveIntegrationAuditConnectionName = (
  entry: Pick<IntegrationAuditEntry, 'token_id'>,
  tokens: readonly Pick<IntegrationToken, 'id' | 'name'>[],
): string => {
  if (!entry.token_id) return 'Conexão anterior não identificada';
  return tokens.find(token => token.id === entry.token_id)?.name || 'Conexão não encontrada';
};

/** Última chamada registrada desta chave (ferramenta + resultado), ou null. */
export const resolveLatestIntegrationCall = (
  audit: readonly IntegrationAuditEntry[],
): IntegrationAuditEntry | null => {
  const valid = audit.filter(entry => validTimestamp(entry.created_at) > 0);
  return valid.sort((a, b) => validTimestamp(b.created_at) - validTimestamp(a.created_at))[0] || null;
};
