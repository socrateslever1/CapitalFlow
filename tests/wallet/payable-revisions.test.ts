import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WalletPayablesPanel } from '../../components/wallet/WalletPayablesPanel';
test('compact payable card retains edit, cancel, payment and history actions',()=>{
 const c=readFileSync('components/wallet/WalletPayablesPanel.tsx','utf8');
 for(const label of ['Editar dívida','Excluir dívida','Ver pagamentos','Pagar dívida']) assert.ok(c.includes(label));
 assert.match(c,/<CommitmentCard/);
 assert.match(readFileSync('components/wallet/CommitmentCard.tsx','utf8'),/ml-auto min-h-11 rounded-lg bg-emerald-700/);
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
 assert.match(panel,/if\(!onRevise\|\|!revisionAvailable\|\|!p.updated_at\)return/);
 assert.match(panel,/else if\(!revisionAvailable\)revisionHelp=/);
 assert.match(service,/rpc\('personal_wallet_payable_revision_available'\)/);
 assert.match(service,/return !error&&data===true/);
});

test('dívida em aberto mostra revisão desabilitada e explica a ausência de suporte', () => {
 const props: React.ComponentProps<typeof WalletPayablesPanel> = {
  accounts: [], cards: [], saving: false, onPay: async () => {},
  payables: [{
   id: 'divida-ficticia', creditor_name: 'Credor de exemplo', creditor_type: 'COMPANY',
   description: 'Despesa de exemplo', amount: 27, total_amount: 27, outstanding_balance: 27,
   due_date: null, status: 'PENDING', interest_rate: 0, fine_percent: 0,
   created_at: '2026-02-01', updated_at: '2026-02-01',
  }],
 };
 for (const [onRevise, help] of [
  [undefined, 'Edição e exclusão indisponíveis nesta tela.'],
  [async () => {}, 'O suporte do banco ainda não foi confirmado.'],
 ] as const) {
  const html = renderToStaticMarkup(React.createElement(WalletPayablesPanel, { ...props, onRevise }));
  for (const action of ['Editar', 'Excluir']) {
   assert.match(html, new RegExp(`aria-label="${action} dívida"[^>]+aria-describedby="payable-revision-help-divida-ficticia" disabled=""`));
  }
  assert.ok(html.includes(help));
  assert.match(html, /aria-label="Pagar dívida"/);
 }
});
