import { supabase } from '../../lib/supabase';
import type { CapitalSource } from '../../types';
import { ZERO_BALANCE_THRESHOLD } from '../../domain/finance/calculations';
import { isUUID, safeUUID } from '../../utils/uuid';
import { resolveProfitSource } from '../../utils/profitBalance';
import { roundMoney } from './paymentUtils';

export function resolveCaixaLivreIdFromMemory(sources: CapitalSource[]): string | null {
  if (!Array.isArray(sources) || sources.length === 0) return null;

  const caixaLivre = resolveProfitSource(sources);

  if (caixaLivre?.id && isUUID(caixaLivre.id)) return caixaLivre.id;
  return null;
}

export async function resolveCaixaLivreIdFromDB(ownerId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('fontes')
    .select('id,name,type,archived_at')
    .eq('profile_id', ownerId)
    .ilike('name', '%caixa livre%')
    .is('archived_at', null)
    .order('id', { ascending: true });

  if (error || !data) return null;

  const found = resolveProfitSource(data as any[]);

  return found?.id && isUUID(found.id) ? found.id : null;
}

export async function adjustSourceBalanceSafe(sourceId: string | null, delta: number) {
  const safeId = safeUUID(sourceId);
  const amount = roundMoney(delta);
  if (!safeId || Math.abs(amount) <= ZERO_BALANCE_THRESHOLD) return;

  const { error: rpcError } = await supabase.rpc('adjust_source_balance', {
    p_source_id: safeId,
    p_delta: amount,
  });

  if (!rpcError) return;

  const { data, error: readError } = await supabase
    .from('fontes')
    .select('balance')
    .eq('id', safeId)
    .maybeSingle();

  if (readError) throw readError;

  const { error: updateError } = await supabase
    .from('fontes')
    .update({ balance: roundMoney(Number((data as any)?.balance || 0) + amount) })
    .eq('id', safeId);

  if (updateError) throw updateError;
}
