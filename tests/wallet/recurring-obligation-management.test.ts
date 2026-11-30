import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';

const panel = fs.readFileSync('components/wallet/RecurringObligationsPanel.tsx', 'utf8');
const service = fs.readFileSync('services/personalWallet.service.ts', 'utf8');
const migration = fs.readFileSync('supabase/migrations/20261130000400_recurring_obligation_management.sql', 'utf8');

test('recorrência: o painel oferece editar, pausar, encerrar, arquivar, excluir e remover um vencimento', () => {
  for (const call of ['updateRecurringObligation', 'endRecurringObligation', 'archiveRecurringObligation',
    'deleteRecurringObligation', 'skipRecurringIssue', 'setRecurringObligationActive']) {
    assert.ok(panel.includes(`personalWalletService.${call}(`), call);
  }
  assert.match(panel, /Editar valor, dia, credor ou origem/);
  assert.match(panel, /Encerrar serviço/);
  assert.match(panel, /Excluir definitivamente/);
  assert.match(panel, /Arquivadas \(/);
});

test('recorrência: cada ação chama uma função transacional própria do banco', () => {
  for (const rpc of ['personal_wallet_update_recurring_obligation', 'personal_wallet_end_recurring_obligation',
    'personal_wallet_archive_recurring_obligation', 'personal_wallet_delete_recurring_obligation',
    'personal_wallet_skip_recurring_issue']) {
    assert.ok(service.includes(`'${rpc}'`), rpc);
    assert.ok(migration.includes(`function public.${rpc}`), rpc);
    assert.match(migration, new RegExp(`grant execute on function public\\.${rpc}`));
    assert.match(migration, new RegExp(`revoke all on function public\\.${rpc}[^;]*from public, anon`));
  }
  assert.equal((migration.match(/security definer set search_path to 'public', 'pg_temp'/g) || []).length >= 6, true);
});

test('recorrência: a geração respeita encerramento e arquivamento, e pagamento protege o histórico', () => {
  assert.match(migration, /active and archived_at is null and start_month<=v_month/);
  assert.match(migration, /end_month is null or v_month<=end_month/);
  assert.match(migration, /Esta recorrência tem pagamentos registrados/);
  assert.match(migration, /status = 'CANCELED'/);
});
