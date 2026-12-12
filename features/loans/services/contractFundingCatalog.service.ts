import { supabase } from '../../../lib/supabase';
import { contractsService } from '../../../services/contracts.service';
import { normalizeFundingCatalogRows, resolveMirroredAccountIds, type FundingCatalogCompatibility } from '../../../domain/finance/fundingCatalog';

export async function loadContractFundingCatalog(
  profileId: string,
  getActiveSourceIds: () => ReadonlySet<string>,
  compatibility: FundingCatalogCompatibility,
) {
  const [rows, mirrors] = await Promise.all([
    contractsService.listAporteOrigins(profileId),
    supabase.from('personal_wallet_accounts').select('id, capital_source_id').not('capital_source_id', 'is', null),
  ]);
  return {
    origins: normalizeFundingCatalogRows(rows, compatibility),
    mirroredAccountIds: resolveMirroredAccountIds(mirrors.data, getActiveSourceIds(), Boolean(mirrors.error)),
  };
}
