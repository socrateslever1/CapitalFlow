import { useEffect, useRef, useState } from 'react';
import type { CapitalAdvanceOrigin } from '../../../domain/finance/capitalAdvanceOrigins';
import type { FundingCatalogCompatibility } from '../../../domain/finance/fundingCatalog';
import { loadContractFundingCatalog } from '../services/contractFundingCatalog.service';

type FundingCatalogSnapshot = {
  profileId: string | null;
  status: 'loading' | 'ready' | 'error';
  origins: CapitalAdvanceOrigin[];
  mirroredAccountIds: ReadonlySet<string> | null;
};

const emptySnapshot = (profileId: string | null, status: 'loading' | 'error'): FundingCatalogSnapshot =>
  ({ profileId, status, origins: [], mirroredAccountIds: null });

/** Read-only per-mount catalog. No global cache or cross-profile state. */
export function useContractFundingCatalog(
  profileId: string | null | undefined,
  sources: readonly { id: string }[],
  compatibility: FundingCatalogCompatibility,
  retryKey = 0,
): FundingCatalogSnapshot {
  const [snapshot, setSnapshot] = useState<FundingCatalogSnapshot>(
    () => emptySnapshot(compatibility === 'loan-form' ? '' : null, 'loading'),
  );
  const sourceIdsRef = useRef<ReadonlySet<string>>(new Set());
  sourceIdsRef.current = new Set(sources.map(source => source.id));

  useEffect(() => {
    let alive = true;
    let sequence = 0;
    if (!profileId) {
      setSnapshot(emptySnapshot(compatibility === 'loan-form' ? '' : null, 'error'));
      return;
    }
    const refresh = async () => {
      const request = ++sequence;
      setSnapshot(emptySnapshot(profileId, 'loading'));
      try {
        const catalog = await loadContractFundingCatalog(profileId, () => sourceIdsRef.current, compatibility);
        if (!alive || request !== sequence) return;
        setSnapshot({ profileId, status: 'ready', ...catalog });
      } catch {
        if (alive && request === sequence) setSnapshot(emptySnapshot(profileId, 'error'));
      }
    };
    void refresh();
    window.addEventListener('capitalflow:wallet-updated', refresh);
    window.addEventListener('capitalflow:source-origins-updated', refresh);
    return () => {
      alive = false;
      window.removeEventListener('capitalflow:wallet-updated', refresh);
      window.removeEventListener('capitalflow:source-origins-updated', refresh);
    };
  }, [profileId, compatibility, retryKey]);

  return snapshot;
}
