import { advanceOriginKey, type CapitalAdvanceOrigin } from './capitalAdvanceOrigins';
import { safeUUID } from '../../utils/uuid';

/**
 * Compatibility policies deliberately preserve pre-extraction behavior.
 * Do not unify conflicting legacy rows without a separate behavioral change.
 */
export type FundingCatalogCompatibility = 'loan-form' | 'simulator';

export function normalizeFundingCatalogRows(
  rows: readonly CapitalAdvanceOrigin[],
  compatibility: FundingCatalogCompatibility,
): CapitalAdvanceOrigin[] {
  const byKey = new Map<string, CapitalAdvanceOrigin>();
  for (const row of rows) {
    if (compatibility === 'simulator' &&
        (!safeUUID(row.origin_id) || !['ACCOUNT', 'CARD', 'SOURCE'].includes(row.kind))) continue;
    const key = advanceOriginKey(row);
    const previous = byKey.get(key);
    if (!previous) {
      byKey.set(key, row);
      continue;
    }
    if (previous.source_id !== row.source_id || previous.available !== row.available ||
        (compatibility === 'simulator' && previous.selectable !== row.selectable)) {
      byKey.set(key, {
        ...previous,
        ...(compatibility === 'loan-form' ? { source_id: null } : {}),
        available: null,
        selectable: false,
      });
    }
  }
  return [...byKey.values()];
}

type MirrorRow = { id: string; capital_source_id: string | null };

export function resolveMirroredAccountIds(
  rows: readonly MirrorRow[] | null,
  activeSourceIds: ReadonlySet<string>,
  failed: boolean,
): ReadonlySet<string> | null {
  if (failed) return null;
  return new Set((rows || [])
    .filter(row => row.capital_source_id !== null && activeSourceIds.has(row.capital_source_id))
    .map(row => row.id));
}
