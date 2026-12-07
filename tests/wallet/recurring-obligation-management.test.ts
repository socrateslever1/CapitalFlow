import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RecurringObligationsPanel } from '../../components/wallet/RecurringObligationsPanel';
import type { WalletRecurringObligation } from '../../services/personalWallet.service';
import { formatMoney } from '../../utils/formatters';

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
  const schema = fs.readFileSync('supabase/migrations/20261025134000_wallet_recurring_obligation_schema.sql', 'utf8');
  assert.match(schema, /unique\(owner_user_id,obligation_id,reference_month\)/);
  assert.match(migration, /pg_advisory_xact_lock[\s\S]+if exists\(select 1 from public.personal_wallet_recurring_obligation_issues\s+where owner_user_id=v_owner and obligation_id=v_template.id and reference_month=v_month\) then continue/);
  assert.match(migration, /Esta recorrência tem pagamentos registrados/);
  assert.match(migration, /status = 'CANCELED'/);
});


test('o resumo mensal exclui encerradas, pausadas e arquivadas e inclui o último mês cobrado', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-08-12T12:00:00Z') });
  const active: WalletRecurringObligation = {
    id: 'modelo-ficticio', owner_user_id: 'perfil-ficticio', kind: 'EXPENSE',
    description: 'Modelo de exemplo', creditor_name: 'Credor de exemplo', creditor_type: 'COMPANY',
    category: 'Moradia', amount: 23.45, due_day: 15, origin_type: 'ACCOUNT',
    origin_account_id: 'conta-ficticia', origin_card_id: null, start_month: '2026-01-01',
    active: true, created_at: '2026-01-01',
  };
  const items: WalletRecurringObligation[] = [
    active,
    { ...active, id: 'modelo-divida', kind: 'DEBT', amount: 7.12, end_month: '2026-08-01' },
    { ...active, id: 'modelo-encerrado', end_month: '2026-07-01' },
    { ...active, id: 'modelo-pausado', active: false },
    { ...active, id: 'modelo-arquivado', archived_at: '2026-08-01' },
  ];
  const html = renderToStaticMarkup(React.createElement(RecurringObligationsPanel, {
    items, accounts: [], cards: [], onSaved: async () => {},
  }));
  const summary = html.slice(html.indexOf('Compromissos mensais ativos'), html.indexOf('<button', html.indexOf('Compromissos mensais ativos')));
  assert.ok(summary.includes(formatMoney(30.57)), summary);
  assert.ok(html.includes('Encerrada em 07/2026'));
});
