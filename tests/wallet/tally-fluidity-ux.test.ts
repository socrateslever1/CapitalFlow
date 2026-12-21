import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyOptimisticOverlayToOverview,
  applyOptimisticOverlayToSnapshot,
  clearOptimisticWalletOverlay,
  confirmOptimisticWalletMutation,
  failOptimisticWalletMutation,
  listPendingWalletMutations,
  reconcileOptimisticWalletMutations,
  registerOptimisticWalletMutation,
} from '../../features/wallet/services/walletOptimisticOverlay';
import { resolveQuickExpenseDescription } from '../../components/wallet/QuickExpenseModal';
import { buildRealExtratoData } from '../../features/finance/extrato/hooks/useExtrato';

const ROOT = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

test('overlay otimista aplica delta exato em centavos, faz rollback na falha e limpa no logout', () => {
  clearOptimisticWalletOverlay();

  const baseSnapshot = {
    accounts: [{ id: 'acc-1', balance: 100.5 }],
    cards: [{ id: 'card-1', current_bill: 200, available_limit: 800 }],
  } as any;

  registerOptimisticWalletMutation({
    requestId: 'req-1',
    userId: 'user-a',
    sessionEpoch: 1,
    kind: 'ACCOUNT_EXPENSE',
    amount: 25.25,
    accountId: 'acc-1',
    description: 'Almoço',
  });
  registerOptimisticWalletMutation({
    requestId: 'req-2',
    userId: 'user-a',
    sessionEpoch: 1,
    kind: 'CARD_EXPENSE',
    amount: 49.9,
    cardId: 'card-1',
    description: 'Farmácia',
  });

  const projected = applyOptimisticOverlayToSnapshot(baseSnapshot, 'user-a');
  assert.equal(projected.accounts[0].balance, 75.25);
  assert.equal(projected.cards[0].current_bill, 249.9);
  assert.equal(projected.cards[0].available_limit, 750.1);

  // Isolamento por usuário: user-b nunca enxerga overlay de user-a.
  const otherUser = applyOptimisticOverlayToSnapshot(baseSnapshot, 'user-b');
  assert.equal(otherUser.accounts[0].balance, 100.5);

  // Rollback em caso de falha restaura saldo imediatamente.
  failOptimisticWalletMutation('req-1');
  const afterRollback = applyOptimisticOverlayToSnapshot(baseSnapshot, 'user-a');
  assert.equal(afterRollback.accounts[0].balance, 100.5);
  assert.equal(afterRollback.cards[0].current_bill, 249.9);

  // Confirmação e reconciliação após leitura autoritativa remove o delta confirmado.
  confirmOptimisticWalletMutation('req-2', 1);
  reconcileOptimisticWalletMutations('user-a', Date.now() + 10);
  assert.equal(listPendingWalletMutations('user-a').length, 0);

  // Overview também recebe delta em accounts.
  registerOptimisticWalletMutation({
    requestId: 'req-3',
    userId: 'user-a',
    sessionEpoch: 1,
    kind: 'ACCOUNT_EXPENSE',
    amount: 10,
    accountId: 'acc-1',
    description: 'Café',
  });
  const projectedOverview = applyOptimisticOverlayToOverview(
    {
      accounts: [{ id: 'acc-1', balance: 100 }],
      cards: [],
    } as any,
    'user-a',
  );
  assert.equal(projectedOverview.accounts[0].balance, 90);

  clearOptimisticWalletOverlay();
  assert.equal(listPendingWalletMutations('user-a').length, 0);
});

test('fallback de descrição em despesa rápida nunca grava "Outros" quando vazio', () => {
  assert.equal(resolveQuickExpenseDescription('Mercado', 'Alimentação', 'CARD'), 'Mercado');
  assert.equal(resolveQuickExpenseDescription('   ', 'Alimentação', 'CARD'), 'Alimentação');
  assert.equal(resolveQuickExpenseDescription('', 'Outros', 'CARD'), 'Despesa no cartão');
  assert.equal(resolveQuickExpenseDescription('', 'Outros', 'ACCOUNT'), 'Despesa em conta');
});

test('limpeza /unslop aplicada em Modal, StatCard, AppShell e WalletExpenseFab sem quebrar contratos', () => {
  const modal = read('components/ui/Modal.tsx');
  const statCard = read('components/StatCard.tsx');
  const appShell = read('layout/AppShell.tsx');
  const walletFab = read('features/wallet/components/WalletExpenseFab.tsx');
  const appMenu = read('layout/AppMenu.tsx');

  assert.doesNotMatch(modal, /bg-clip-text/);
  assert.doesNotMatch(modal, /from-blue-950\/50/);
  assert.doesNotMatch(statCard, /blur-\[60px\]/);
  assert.doesNotMatch(statCard, /text-\$\{colorBase\}/);
  assert.doesNotMatch(appShell, /animate-bounce/);
  assert.match(appShell, /<QuickActionsFab/);
  assert.match(read('layout/QuickActionsFab.tsx'), /fab-action-container fixed/);
  assert.doesNotMatch(walletFab, /from-emerald-600 to-teal-500/);
  assert.match(appMenu, /Menu/);
  assert.doesNotMatch(appMenu, /Instalar|Desinstalar|Loja de módulos/);
  assert.doesNotMatch(appMenu, /DRE Financeiro|Painel Geral|Inteligência|Administração/);
  assert.doesNotMatch(appMenu, /hidden md:flex/);
  assert.doesNotMatch(appMenu, /displayOrder|DASHBOARD.*REPORTS.*SETTINGS/);
  assert.doesNotMatch(read('layout/HeaderBar.tsx'), /id="menu-button-container" className="hidden md:flex/);
  assert.match(read('features/finance/extrato/components/ExtratoCards.tsx'), /formatMoney/);
  assert.doesNotMatch(read('features/finance/extrato/pages/ExtratoPage.tsx'), /Meu Negócio/);
  const overview = read('features/wallet/pages/WalletOverviewPage.tsx');
  assert.match(overview, /lg:grid-cols-2 lg:items-stretch/);
  assert.doesNotMatch(overview, /lg:grid-cols-2 lg:items-start/);
  assert.equal(fs.existsSync(path.join(ROOT, 'features/wallet/components/QuickWalletActionsModal.tsx')), false);
});

test('Extrato Financeiro (DRE) calcula somente dados reais dos contratos sem valores chumbados', () => {
  const empty = buildRealExtratoData([], 11, 2026, 'ALL');
  assert.equal(empty.dre.grossRevenue, 0);
  assert.equal(empty.dre.principalRecovered, 0);
  assert.equal(empty.dre.investment, 0);
  assert.equal(empty.dre.cashFlow, 0);
  assert.equal(empty.filteredTransactions.length, 0);

  const loans = [
    {
      id: 'loan-1',
      debtorName: 'Cliente Teste',
      ledger: [
        { id: 't1', date: '2026-12-02', type: 'NOVO_APORTE', amount: 1000 },
        { id: 't2', date: '2026-12-10', type: 'PAYMENT_PARTIAL', amount: 450, principalDelta: 300, interestDelta: 120, lateFeeDelta: 30 },
        { id: 't0', date: '2026-12-11', type: 'NOTE', amount: 0 },
        { id: 't3', date: '2026-11-10', type: 'PAYMENT', amount: 100, principalDelta: 50, interestDelta: 50, lateFeeDelta: 0 },
      ],
    },
  ] as any[];

  const dec = buildRealExtratoData(loans, 11, 2026, 'ALL');
  assert.equal(dec.dre.investment, 1000);
  assert.equal(dec.dre.interestReceived, 120);
  assert.equal(dec.dre.lateFeeReceived, 30);
  assert.equal(dec.dre.grossRevenue, 150);
  assert.equal(dec.dre.principalRecovered, 300);
  assert.equal(dec.dre.cashFlow, -550);
  assert.equal(dec.filteredTransactions.length, 2);
  assert.equal(dec.variations.grossRevenue.diff, 100);
  assert.equal(dec.variations.grossRevenue.percent, 200);

  const onlyAportes = buildRealExtratoData(loans, 11, 2026, 'APORTE');
  assert.equal(onlyAportes.filteredTransactions.length, 1);
  assert.equal(onlyAportes.filteredTransactions[0].id, 't1');
});
