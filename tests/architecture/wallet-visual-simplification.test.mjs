import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const moduleSource = readFileSync('features/wallet/WalletModule.tsx', 'utf8');
const overview = readFileSync('features/wallet/pages/WalletOverviewPage.tsx', 'utf8');
const summary = readFileSync('features/wallet/components/WalletOverviewSummary.tsx', 'utf8');
const accounts = readFileSync('components/wallet/AccountCardStack.tsx', 'utf8');
const fab = readFileSync('features/wallet/components/WalletExpenseFab.tsx', 'utf8');

test('wallet header does not expose realtime banner but retains live invalidation', () => {
  assert(!moduleSource.includes('Sincronizado'));
  assert(!moduleSource.includes('Sem conexão ao vivo'));
  assert(!moduleSource.includes('realtimeStatus'));
  assert(!moduleSource.includes('useWalletRealtime('));
  const appSource = readFileSync('App.tsx', 'utf8');
  assert(appSource.includes('useAppRealtime('));
  assert(appSource.includes("capitalflow:wallet-updated"));
  assert(moduleSource.includes('<PageHeader'));
  assert(!moduleSource.includes('stackActionsUntilLg'));
});

test('internal navigation remains functional and visually restrained for four sections', () => {
  assert(moduleSource.includes('grid-cols-4'));
  assert(moduleSource.includes("WALLET_ROUTES.filter(item => item.key !== 'cobranca' && item.key !== 'receitas')"));
  assert(moduleSource.includes('aria-current={active'));
  assert(moduleSource.includes('onClick={() => go(item.key)}'));
  assert(moduleSource.includes('ring-1 ring-inset ring-blue-500/50'));
  assert(moduleSource.includes('min-h-11'));
  assert(moduleSource.includes('whitespace-nowrap'));
  assert(!moduleSource.includes("bg-blue-600 text-white font-semibold"));
  assert(!moduleSource.includes('overflow-x-auto'));
  assert(moduleSource.includes('sm:hidden'));
});

test('one expense action lives in global FAB, not a duplicated overview toolbar', () => {
  assert(moduleSource.includes("<WalletExpenseFab />"));
  assert(!moduleSource.includes("route !== 'cartoes' && <WalletExpenseFab />"));
  assert(fab.includes('Adicionar despesa'));
  assert(fab.includes('<QuickExpenseModal'));
  assert(!overview.includes('Lançar despesa'));
  assert(!overview.includes('Atualizar indicadores da carteira'));
  assert(!overview.includes('<QuickExpenseModal'));
  assert(overview.includes('Tentar novamente'), 'error recovery must remain available');
  assert(overview.includes("addEventListener('capitalflow:wallet-updated'"));
});

test('overview account liquidity has a single dominant total and compact institution rows', () => {
  assert(summary.includes('multipleAccounts'));
  assert(summary.includes('Saldo consolidado'));
  assert(!summary.includes('Saldo disponível nas contas'));
  assert(summary.includes('<AccountCardStack compact'));
  assert(summary.includes("onNavigate('contas')"));
  assert(!summary.includes('Total livre para movimentação nas suas instituições'));
  assert(accounts.includes("!compact && <span"));
  assert(accounts.includes('min-h-12 items-center justify-between'));
  assert(accounts.includes('BankLogo'));
  assert(summary.includes('aria-label="Seus cartões"'));
  assert(summary.includes('multipleCards'));
  assert(summary.includes('h-[132px]'));
  assert(!summary.includes('rounded-lg border border-slate-800/90 bg-slate-950/60 p-3'));
  assert(summary.includes('getCardSummaryDestination(card.id)'));
});

test('UI-only revision does not introduce direct Supabase finance calls', () => {
  for (const source of [moduleSource, overview, summary, accounts]) {
    assert(!/supabase\.(from|rpc)\(/.test(source));
  }
});


test('Carteira: confirmar à direita e pagar a fatura junto das datas', () => {
  const cards=readFileSync('features/wallet/pages/WalletCardsPage.tsx','utf8');
  const expense=readFileSync('components/wallet/QuickExpenseModal.tsx','utf8');
  const movement=readFileSync('components/wallet/AccountMovementModal.tsx','utf8');
  const income=readFileSync('features/wallet/components/QuickIncomeModal.tsx','utf8');
  const payment=readFileSync('components/wallet/PayInvoiceModal.tsx','utf8');
  const start=cards.indexOf('data-current-invoice-actions');
  const end=cards.indexOf('aria-label="Selecionar fatura"',start);
  assert.ok(start>=0 && end>start);
  const group=cards.slice(start,end);
  assert.ok(group.includes('grid-cols-[minmax(0,1fr)_auto]'));
  assert.ok(group.includes('Fechamento') && group.includes('Vencimento'));
  assert.ok(group.includes('bg-emerald-700') && group.includes('justify-self-end'));
  assert.ok(group.includes('Pagar fatura') && group.includes('setPaying(selected)'));
  assert.ok(group.includes('min-[390px]:grid-cols-2'));
  assert.ok(expense.includes('data-expense-confirm-actions className="ml-auto flex shrink-0 items-center justify-end'));
  assert.ok(expense.includes("saving ? 'Confirmando...' : 'Confirmar'"));
  assert.ok(expense.includes('checked={saveAndContinue}'));
  // Confirmar fixo no rodapé da janela (25/12/2026), nunca rolando no corpo.
  assert.ok(movement.includes('form="account-movement-form"'));
  assert.ok(movement.includes("saving ? 'Confirmando...' : 'Confirmar'"));
  assert.ok(income.includes('form="wallet-quick-income-form"'));
  assert.ok(!income.includes('className="ml-auto w-fit"'));
  assert.ok(payment.includes("loading ? 'Confirmando...' : 'Confirmar'"));
});
