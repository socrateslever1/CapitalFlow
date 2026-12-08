import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { WalletSnapshotCache } from '../../features/wallet/services/walletSnapshotCache';
import { deriveOverviewFromSnapshot } from '../../features/wallet/services/walletOfflineStore';
import { guardWalletWrites } from '../../features/wallet/services/walletOfflineGuard';
import type { WalletSnapshot } from '../../features/wallet/services/walletRepository';

test('WalletSnapshotCache peek e prime isolam sessões e respeitam TTL', () => {
  const cache = new WalletSnapshotCache<{ total: number }>(10_000);
  cache.prime('user-a', { total: 500 });
  assert.deepEqual(cache.peek('user-a'), { total: 500 });
  assert.equal(cache.peek('user-b'), null);
  cache.invalidate();
  assert.equal(cache.peek('user-a'), null);
});

test('deriveOverviewFromSnapshot extrai visão geral preservando vencimentos de fatura', () => {
  const fakeFull = {
    accounts: [{ id: 'acc-1', nickname: 'Nubank', bank_name: 'Nubank', account_type: 'CHECKING', balance: 150 }],
    cards: [],
    expenses: [],
    installments: [],
    invoicePayments: [],
    accountOperations: [],
    statementRows: [],
    payables: [],
    payablePayments: [],
    payablePaymentSources: [],
    recurringIncomes: [],
    recurringReceipts: [],
    recurringObligations: [],
    capitalSources: [],
    cardInvoiceFacts: [
      { card_id: 'card-2', due_month: '2026-12-01', due_date: '2026-12-10' },
    ],
  } as unknown as WalletSnapshot;

  const overview = deriveOverviewFromSnapshot(fakeFull, [
    { card_id: 'card-1', due_month: '2026-11-01', due_date: '2026-11-15' },
  ]);

  assert.equal(overview.accounts.length, 1);
  assert.equal(overview.accounts[0].balance, 150);
  assert.equal(overview.cardInvoiceDates.length, 1);
  assert.equal(overview.cardInvoiceDates[0].due_date, '2026-11-15');

  const derivedFromFullFacts = deriveOverviewFromSnapshot(fakeFull);
  assert.equal(derivedFromFullFacts.cardInvoiceDates.length, 1);
  assert.equal(derivedFromFullFacts.cardInvoiceDates[0].card_id, 'card-2');
  assert.equal(derivedFromFullFacts.cardInvoiceDates[0].due_date, '2026-12-10');
});

test('Carteira possui hidratação offline por IndexedDB, pré-carregamento completo e aviso offline', () => {
  const app = readFileSync('App.tsx', 'utf8');
  const preload = readFileSync('hooks/useWalletPreload.ts', 'utf8');
  const service = readFileSync('services/personalWallet.service.ts', 'utf8');
  const repo = readFileSync('features/wallet/services/walletRepository.ts', 'utf8');
  const mod = readFileSync('features/wallet/WalletModule.tsx', 'utf8');
  const cardsPage = readFileSync('features/wallet/pages/WalletCardsPage.tsx', 'utf8');
  const access = readFileSync('features/wallet/hooks/useWalletAccess.ts', 'utf8');
  const hook = readFileSync('features/wallet/hooks/useWalletSnapshot.ts', 'utf8');
  const overview = readFileSync('features/wallet/pages/WalletOverviewPage.tsx', 'utf8');
  const report = readFileSync('features/wallet/pages/WalletReportPage.tsx', 'utf8');
  const bankLogo = readFileSync('components/wallet/BankLogo.tsx', 'utf8');
  const cardDetail = readFileSync('components/wallet/CardDetailModal.tsx', 'utf8');

  assert.match(service, /async load\(\)[\s\S]*personal_wallet_card_invoice_facts/);
  assert.match(service, /assertWalletOnlineForWrite/);
  assert.match(service, /READ_ONLY_WALLET_METHODS/);
  assert.match(repo, /loadWalletOfflineFull/);
  assert.match(repo, /loadWalletOfflineOverview/);
  assert.match(repo, /loadWalletOfflineAccess/);
  assert.match(repo, /loadCardInvoiceFacts/);
  assert.match(repo, /prefetchAccess/);
  assert.match(repo, /prefetchFull/);
  assert.match(app, /useWalletPreload\(\{/);
  assert.match(preload, /walletRepository\.prefetchAccess\(\)/);
  assert.match(preload, /await walletRepository\.loadOverview\(\)/);
  assert.match(cardsPage, /walletRepository\.loadCardInvoiceFacts/);
  assert.match(mod, /prefetchWallet\(false\)/);
  assert.match(mod, /Modo offline/);
  assert.match(access, /getSession/);
  assert.match(hook, /peekCachedFull/);
  assert.match(overview, /peekCachedOverview/);
  assert.match(report, /peekCachedOverview/);
  assert.match(bankLogo, /setCustomFailed\(true\)/);
  assert.match(cardDetail, /setPhotoUnavailable\(true\)/);
  assert.match(repo, /prefetchFull\(options: \{ force\?: boolean \} = \{\}\)/);
  assert.match(repo, /load\(\{ force, requireFresh: force \}\)/);
  assert.match(mod, /prefetchWallet\(true\)/);
  assert.match(mod, /Atualizando dados da Carteira/);
});

test('guardWalletWrites bloqueia mutações offline em tempo de execução e libera leitura', () => {
  let online = false;
  let calledWrite = 0;
  let calledRead = 0;
  const service = guardWalletWrites(
    {
      load: () => { calledRead += 1; return 'ok'; },
      recordAccountOperation: () => { calledWrite += 1; return 'saved'; },
    },
    new Set(['load']),
    () => online,
  );

  assert.equal(service.load(), 'ok');
  assert.equal(calledRead, 1);
  assert.throws(() => service.recordAccountOperation(), /Conecte-se à internet para salvar alterações na Minha Carteira/);
  assert.equal(calledWrite, 0, 'mutação offline não pode sequer chamar o cliente Supabase');

  online = true;
  assert.equal(service.recordAccountOperation(), 'saved');
  assert.equal(calledWrite, 1);
});

test('sonda de capacidade de revisão não quebra a visão offline em cache', () => {
  let online = false;
  let calledProbe = 0;
  const service = guardWalletWrites(
    {
      payableRevisionAvailable: () => { calledProbe += 1; return false; },
      revisePayable: () => { throw new Error('não deve ser chamado offline'); },
    },
    new Set(['payableRevisionAvailable']),
    () => online,
  );

  assert.equal(service.payableRevisionAvailable(), false);
  assert.equal(calledProbe, 1);
  assert.throws(() => service.revisePayable(), /Conecte-se à internet para salvar alterações na Minha Carteira/);
});

