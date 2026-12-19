import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(p)=>readFileSync(p,'utf8');
test('portal lists every contract with its own agreement, installments and status',()=>{
  const migration=read('supabase/migrations/20261215030000_portal_list_contracts_agreement_per_contract.sql');
  assert.match(migration,/portal_list_contracts\(p_token text, p_shortcode text\)/);
  assert.match(migration,/left join lateral/);
  assert.match(migration,/ai\.id = c\.acordo_ativo_id/);
  assert.match(migration,/portal_status_allows_access\(c\.status, c\.is_archived\)/);
  const hook=read('features/portal/hooks/useClientPortalLogic.ts');
  assert.doesNotMatch(hook,/LoanStatus\.PAID.*return false/);
  const view=read('containers/ClientPortal/ClientPortalView.tsx');
  assert.match(view,/clientContracts\.map\(\(contract\) =>/);
  assert.match(view,/Saldo deste contrato|Saldo restante do acordo/);
  assert.match(view,/Quitada/);
  assert.match(view,/Mostrar todas as/);
});
