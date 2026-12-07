import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('compact payable card retains edit, cancel, payment and history actions',()=>{
 const c=readFileSync('components/wallet/WalletPayablesPanel.tsx','utf8');
 for(const label of ['Editar dívida','Excluir dívida','Ver pagamentos','Pagar dívida']) assert.ok(c.includes(label));
 assert.match(c,/ml-auto min-h-11 rounded-lg bg-emerald-700/);
 for(const path of ['features/wallet/pages/WalletPayablesPage.tsx','pages/PersonalWalletPage.tsx']) assert.match(readFileSync(path,'utf8'),/onRevise=\{async input/);
});
test('revision uses one authorized, idempotent RPC and never deletes payable history',()=>{
 const s=readFileSync('services/personalWallet.service.ts','utf8');
 const q=readFileSync('supabase/migrations/20261207043000_wallet_payable_revisions.sql','utf8');
 assert.match(s,/rpc\('personal_wallet_revise_payable'/);
 assert.match(q,/auth.uid\(\)/);assert.match(q,/FOR UPDATE/);assert.match(q,/v_debt.updated_at IS DISTINCT FROM p_expected_updated_at/);
 assert.match(q,/reversed_at IS NULL/);assert.match(q,/outstanding_balance=v_total-v_paid/);assert.match(q,/status='CANCELED'/);
 assert.match(q,/before_row,after_row/);assert.doesNotMatch(q,/DELETE FROM public.personal_wallet_payables/i);
});

test('revision controls are gated by a read-only database capability',()=>{
 const panel=readFileSync('components/wallet/WalletPayablesPanel.tsx','utf8');
 const service=readFileSync('services/personalWallet.service.ts','utf8');
 assert.match(panel,/revisionAvailable&&p.updated_at/);
 assert.match(service,/rpc\('personal_wallet_payable_revision_available'\)/);
 assert.match(service,/return !error&&data===true/);
});
