import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const savings = read('supabase/migrations/20261220010000_wallet_savings_goals.sql');
const agreement = read('supabase/migrations/20261220020000_agreement_atomic_v2.sql');
const legacy = read('features/agreements/services/agreementService.legacy.ts');
const modal = read('features/agreements/components/RenegotiationModal.tsx');
const overview = read('features/wallet/pages/WalletOverviewPage.tsx');
const panel = read('features/wallet/components/WalletInsightsPanel.tsx');
const report = read('features/wallet/pages/WalletReportPage.tsx');

test('cofrinho: tabelas com RLS por dono e RPCs idempotentes', () => {
  assert.match(savings, /create table if not exists public\.personal_wallet_savings_goals/);
  assert.match(savings, /enable row level security/);
  assert.match(savings, /owner_user_id = \(select auth\.uid\(\)\)/);
  assert.match(savings, /unique \(owner_user_id, request_id\)/);
  assert.match(savings, /personal_wallet_move_savings_goal/);
  assert.match(savings, /SAVINGS_DEPOSIT/);
  assert.match(savings, /Saldo insuficiente na conta/);
  assert.match(savings, /Valor maior que o guardado/);
});

test('acordo atomico: RPC unica, entrada credita conta e auditoria capital/juros', () => {
  assert.match(agreement, /create or replace function public\.create_agreement_atomic_v2/);
  assert.match(agreement, /pg_advisory_xact_lock/);
  assert.match(agreement, /RENEGOTIATION_CREATED/);
  assert.match(agreement, /principal_amount, late_fee_amount/);
  assert.match(agreement, /principal_delta, interest_delta/);
  assert.match(agreement, /Escolha a conta que recebe a entrada/);
  assert.match(legacy, /create_agreement_atomic_v2/);
  assert.match(legacy, /PGRST202/); // fallback seguro ao fluxo antigo
  assert.match(modal, /Conta que recebe a entrada/);
  assert.match(modal, /downPaymentAccountId/);
});

test('consumo por periodo fora da frente: mora no relatorio, cofrinho na visao geral (27/12/2026)', () => {
  assert.doesNotMatch(overview, /WalletSpendingPeriodCard/);
  assert.match(report, /WalletSpendingPeriodCard scope=\{\{ kind: 'all' \}\}/);
  assert.match(report, /title="Consumo por período"/);
  assert.match(overview, /SavingsGoalsSection/);
  assert.match(panel, /kind: 'account', accountId: scope\.accountId/);
  assert.match(panel, /kind: 'card', cardId: scope\.cardId/);
});
