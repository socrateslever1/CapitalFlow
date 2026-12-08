import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';
import { calculateAccountProjections, calculateWalletBalance } from '../../components/wallet/walletBalanceDomain';
import { getBankVisual, getCreditSummary } from '../../components/wallet/walletPresentation';
import { getEffectiveInvoiceCycles, getInvoiceCycleDates } from '../../components/wallet/invoiceStatementDomain';
import { getWalletSpendingOverview } from '../../features/wallet/domain/walletSpendingInsights';
import { buildWalletTimeline } from '../../features/wallet/domain/walletTimeline';
import { buildWalletInvoiceCommitments, buildWalletMonthProjection, listWalletMonthItems } from '../../features/wallet/domain/walletMonthView';

const source = readFileSync('features/wallet/pages/WalletOverviewPage.tsx', 'utf8');
const start = source.indexOf('const money =');
const end = source.indexOf('export const WalletOverviewPage', start);
assert(start >= 0 && end > start, 'overview derivation is present');
const compiled = ts.transpileModule(source.slice(start, end), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const deriveOverview = new Function(
  'getBankVisual', 'getCreditSummary', 'getEffectiveInvoiceCycles',
  'getInvoiceCycleDates', 'getWalletSpendingOverview', 'calculateWalletBalance', 'buildWalletTimeline', 'calculateAccountProjections',
  'buildWalletInvoiceCommitments', 'buildWalletMonthProjection', 'listWalletMonthItems',
  compiled + '\nreturn deriveOverview;',
)(getBankVisual, getCreditSummary, getEffectiveInvoiceCycles,
  getInvoiceCycleDates, getWalletSpendingOverview, calculateWalletBalance, buildWalletTimeline, calculateAccountProjections,
  buildWalletInvoiceCommitments, buildWalletMonthProjection, listWalletMonthItems);

test('contas CASH com IDs diferentes permanecem na liquidez e projeção', () => {
  const accounts = [
    { id: 'cash-1', account_type: 'CASH', nickname: 'Carteira', bank_name: '', balance: 100 },
    { id: 'cash-2', account_type: 'CASH', nickname: 'Carteira', bank_name: '', balance: 100 },
  ];
  const snapshot = { accounts, cards: [], expenses: [], installments: [],
    cardInvoiceDates: [], invoicePayments: [], payables: [], recurringIncomes: [], recurringReceipts: [] };
  const overview = deriveOverview(snapshot, '2026-11-02');
  assert.deepEqual(overview.accounts.map((account: { id: string }) => account.id), ['cash-1', 'cash-2']);
  assert.equal(overview.accountBalance, 200);
  assert.equal(overview.balance.accountBalance, 200);
  assert.equal(overview.balance.projectedBalance, 200);
});

test('mês escolhido muda a previsão sem mudar o saldo atual', () => {
  const accounts = [{ id: 'conta-1', account_type: 'CHECKING', nickname: 'Conta', bank_name: 'Banco', balance: 100 }];
  const recurringIncomes = [{ id: 'renda', description: 'Renda', amount: 50, receipt_day: 5, destination_account_id: 'conta-1', active: true, created_at: '2026-01-01' }];
  const snapshot = { accounts, cards: [], expenses: [], installments: [], cardInvoiceDates: [], invoicePayments: [],
    payables: [], recurringIncomes, recurringReceipts: [], pendingOperations: [] };
  const future = deriveOverview(snapshot, '2026-11-02', '2027-01');
  assert.equal(future.relation, 'FUTURE');
  assert.equal(future.accountBalance, 100);
  assert.equal(future.currentBalance.projectedBalance, 150);
  assert.equal(future.balance.projectedBalance, 250, 'renda de nov, dez e jan');
  const past = deriveOverview(snapshot, '2026-11-02', '2026-10');
  assert.equal(past.balance, null);
  assert.equal(past.monthItems[0].status, 'NOT_RECEIVED');
});
