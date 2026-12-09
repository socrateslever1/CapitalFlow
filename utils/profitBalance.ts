import { CapitalSource } from '../types';
import { isTestSource } from './testSource';

export const normalizeSourceName = (value: any) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

export const isProfitSource = (source: Partial<CapitalSource> | any) => {
  if (!source || source.archived_at || source.archivedAt || isTestSource(source)) return false;
  if (source.is_caixa_livre === true || source.isCaixaLivre === true || source.is_profit_box === true) return true;
  return normalizeSourceName(source.name || source.nome) === 'caixa livre';
};

export const resolveProfitSource = (sources: Partial<CapitalSource>[] = []) => {
  const candidates = Array.isArray(sources) ? sources.filter(isProfitSource) : [];
  const sourceIdOrder = (left: any, right: any) => {
    const leftId = String(left?.id || '').toLowerCase();
    const rightId = String(right?.id || '').toLowerCase();
    return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
  };
  const markedSources = candidates.filter((source: any) =>
    source?.is_caixa_livre === true || source?.isCaixaLivre === true || source?.is_profit_box === true
  );
  const selected = markedSources.length > 0
    ? markedSources.sort(sourceIdOrder)[0]
    : candidates.sort(sourceIdOrder)[0];
  return selected || null;
};

export const resolveProfitBalance = (sources: Partial<CapitalSource>[] = [], _activeUser: any = null) => {
  // Caixa Livre é uma única posição de lucro realizado. Somar todas as fontes
  // com nomes parecidos duplica capital operacional e diverge do resgate, que
  // debita somente a fonte primária.
  const primarySource = resolveProfitSource(sources);
  const sourceBalance = Number((primarySource as any)?.balance) || 0;

  return {
    // The profile field is a legacy aggregate that can contain routed or
    // withdrawn profit. Never present it as withdrawable Caixa Livre cash.
    balance: primarySource ? sourceBalance : 0,
    sourceBalance,
    profileBalance: 0,
    sources: primarySource ? [primarySource] : [],
    primarySource,
    mode: primarySource ? 'SOURCE' as const : 'EMPTY' as const,
  };
};
