import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WalletSpendingGuide } from '../../features/wallet/components/WalletSpendingGuide';
import { getWalletSpendingOverview } from '../../features/wallet/domain/walletSpendingInsights';

test('overview fetches fourteen lightweight sources including exact invoice dates, cycle rules, pending and returnable operations', () => {
  const service = readFileSync('services/personalWallet.service.ts','utf8');
  const repository = readFileSync('features/wallet/services/walletRepository.ts','utf8');
  const overview = readFileSync('features/wallet/pages/WalletOverviewPage.tsx','utf8');
  const start = service.indexOf('  async loadOverview()');
  const end = service.indexOf('  async load() {', start);
  assert(start >= 0 && end > start);
  const query = service.slice(start, end);
  const expected = [
    'personal_wallet_accounts','personal_wallet_cards','personal_wallet_expenses',
    'personal_wallet_expense_installments','personal_wallet_invoice_payments',
    'personal_wallet_payables','personal_wallet_recurring_incomes','personal_wallet_recurring_receipts',
    'personal_wallet_card_invoice_facts',
  ];
  for (const table of expected) assert(query.includes("from('" + table + "')"), table);
  assert.equal((query.match(/supabase\.from\('/g) ?? []).length, 14);
  // Lançamentos pendentes: só os ainda pendentes, para o saldo previsto.
  assert.match(query, /from\('personal_wallet_pending_operations'\)[\s\S]*?\.eq\('status', 'PENDING'\)/);
  // Operações de conta só entram filtradas por natureza (consumo, retornável,
  // transferência e retorno) na janela de 30 dias/mês anterior, poucas
  // colunas + contract_id p/ classificar pela origem (item 31).
  assert(query.includes("from('personal_wallet_account_operations')"));
  // Tipos canônicos (incl. INCOME/RECEIPT p/ retorno de cliente no período).
  assert.match(query, /\.select\('id,operation_type,from_account_id,to_account_id,amount,category,description,operation_date,voided_at,voids_operation_id,contract_id'\)\s*\.in\('operation_type', \[\.\.\.SPENDING_OPERATION_TYPES\]\)\s*\.gte\('operation_date', spendingSince\)/);
  // Posição retornável: histórico completo de empréstimo/retorno + vínculo
  // de cartão financiado p/ não duplicar.
  assert.match(query, /returnableOperations/);
  assert.match(query, /from\('loan_card_wallet_charges'\)/);
  for (const excluded of [
    'personal_wallet_statement_rows',
    'personal_wallet_payable_payments','personal_wallet_recurring_obligations',
  ]) assert(!query.includes("from('" + excluded + "')"));
  assert(!query.includes('createSignedUrl'), 'overview should not sign optional images on first paint');
  assert(!query.includes('.limit(') || query.includes('.limit(500)'), 'do not truncate purchases or installments');
  assert(query.includes('getCardCreditPosition'), 'credit must use the canonical calculation');
  assert(query.includes("select('card_id,due_month,due_date,closing_date,available_limit,updated_at')"));
  assert(query.includes('bankAvailableReferences:'));
  assert.match(overview, /cardMovements: \{ expenses: snapshot.expenses, invoicePayments: snapshot.invoicePayments \}/);
  assert(repository.includes('overviewCache'));
  assert(repository.includes('overviewCache.invalidate()'));
  assert(overview.includes('walletRepository.loadOverview({ force: true })'), 'overview revalidates values when reopened');
  assert(overview.includes('walletRepository.loadOverview({ force: true })'));
});

test('wallet routes lazily load sections and provide loading skeletons', () => {
  const routes = readFileSync('features/wallet/routes.tsx','utf8');
  assert(routes.includes('React.lazy('));
  assert(routes.includes('React.Suspense'));
  assert(routes.includes('Carregando seção da Carteira'));
  for(const page of ['WalletOverviewPage','WalletCardsPage','WalletAccountsPage',
    'WalletPayablesPage','WalletIncomePage','WalletChargePage']) {
    assert(routes.includes("import('./pages/" + page + "')"));
  }
});

test('read-only financial guidance shows overdue, near-term risk and pending recurring income', () => {
  const spending = getWalletSpendingOverview([], '2026-10');
  const html = renderToStaticMarkup(React.createElement(WalletSpendingGuide,{
    projectedBalance:-140.25, creditPercent:85, cardCount:2,pendingCount:8,
    overdueCount:3,overdueInvoiceCount:1,dueSoonCount:2,pendingIncome:280.75,spending,onNavigate:()=>{},
  }));
  assert(html.includes('3 conta(s) a pagar vencida(s)'));
  assert(html.includes('1 fatura(s) com data de vencimento ultrapassada'));
  assert(html.includes('2 fatura(s) ou obrigação(ões) vence(m)'));
  assert(html.includes('280,75'));
  assert(html.includes('Conferir receitas'));
  assert(html.includes('Exige atenção'));
  assert(html.includes('140,25'));
  const noData = renderToStaticMarkup(React.createElement(WalletSpendingGuide,{
    projectedBalance:0,creditPercent:0,cardCount:0,pendingCount:0,spending,onNavigate:()=>{},
  }));
  assert(!noData.includes('Exige atenção'));
  assert(noData.includes('Ainda não há despesas cadastradas'));
});
