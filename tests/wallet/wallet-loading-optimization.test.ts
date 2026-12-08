import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { WalletSnapshotCache } from '../../features/wallet/services/walletSnapshotCache';
import { signWalletImagePaths } from '../../features/wallet/services/walletImageSigning';
import {
  clearWalletLoadingMetrics,
  getWalletLoadingSummary,
  recordWalletLoadSample,
} from '../../features/wallet/services/walletLoadingMetrics';

test('route changes within TTL reuse one user-scoped snapshot', async () => {
  const cache = new WalletSnapshotCache<{ balance: number }>(25_000);
  let calls = 0;
  const loader = async () => ({ balance: ++calls });
  assert.equal((await cache.load('user-a', loader)).balance, 1);
  assert.equal((await cache.load('user-a', loader)).balance, 1);
  assert.equal(calls, 1);
  assert.equal((await cache.load('user-a', loader, true)).balance, 2);
  assert.equal(calls, 2);
  cache.invalidate();
  assert.equal((await cache.load('user-a', loader)).balance, 3);
});

test('financial snapshots cannot bleed across accounts', async () => {
  const cache = new WalletSnapshotCache<{ balance: number }>();
  await cache.load('user-a', async () => ({ balance: 100 }));
  const next = await cache.load('user-b', async () => ({ balance: 300 }));
  assert.equal(next.balance, 300);
  assert.equal((await cache.load('user-b', async () => ({ balance: -1 }))).balance, 300);
  assert.equal((await cache.load('user-a', async () => ({ balance: 10 }))).balance, 10);
});

test('concurrent loads deduplicate requests; invalidated older requests cannot poison cache', async () => {
  const cache = new WalletSnapshotCache<{ balance: number }>();
  let releaseOld!: (value: { balance: number }) => void;
  let calls = 0;
  const oldLoader = () => {
    calls++;
    return new Promise<{ balance: number }>(resolve => { releaseOld = resolve; });
  };
  const first = cache.load('a', oldLoader);
  const same = cache.load('a', oldLoader);
  assert.strictEqual(first, same);
  await Promise.resolve();
  cache.invalidate();
  const second = await cache.load('a', async () => ({ balance: 200 }));
  releaseOld({ balance: 100 });
  assert.equal((await first).balance, 200, 'invalidated callers must also receive the newer balance');
  assert.equal(second.balance, 200);
  assert.equal((await cache.load('a', async () => ({ balance: -1 }))).balance, 200);
  assert.equal(calls, 1);
});

test('custom image URLs are batched and duplicate paths are signed only once', async () => {
  const batches: string[][] = [];
  const result = await signWalletImagePaths(['a.png','b.png','a.png',null,'c.png'],async paths => {
    batches.push(paths);
    return { data: paths.map(path => ({ signedUrl: 'https://img.example/' + path })) };
  },2);
  assert.deepEqual(batches,[['a.png','b.png'],['c.png']]);
  assert.equal(result.size,3);
  assert.equal(result.get('a.png'),'https://img.example/a.png');
  const failed = await signWalletImagePaths(['missing.png'],async () => ({data:null,error:new Error('missing')}));
  assert.equal(failed.size,0);
});

test('overview has no redundant heading; initial page load uses short cache and FAB remains available', () => {
  const overview = readFileSync('features/wallet/pages/WalletOverviewPage.tsx','utf8');
  const repository = readFileSync('features/wallet/services/walletRepository.ts','utf8');
  const fab = readFileSync('features/wallet/components/WalletExpenseFab.tsx','utf8');
  const hook = readFileSync('features/wallet/hooks/useWalletSnapshot.ts','utf8');
  const service = readFileSync('services/personalWallet.service.ts','utf8');
  assert(!overview.includes('Panorama financeiro'));
  assert(!overview.includes('Contas, cartões e compromissos do mês.'));
  assert(overview.includes('<WalletOverviewSummary'));
  assert(overview.includes("walletRepository.loadOverview({ force: true })"));
  assert(repository.includes('supabase.auth.getSession()'));
  assert(repository.includes("capitalflow:wallet-updated"));
  assert(repository.includes('WalletSnapshotCache'));
  assert(hook.includes("walletRepository.load({ force: true })"));
  assert(fab.includes('<ExpenseModalOnDemand'));
  assert(fab.includes('Adicionar despesa'));
  assert(!fab.includes('if (!data) return null'));
  assert(service.includes('createSignedUrls(paths, 3600)'));
  assert(!service.includes('createSignedUrl(card.image_path, 3600)'));
  assert(!service.includes('createSignedUrl(account.image_path, 3600)'));
  assert(repository.includes('recordWalletLoadSample'));
});

test('walletLoadingMetrics records latency, cache hit rate and caps sample history', () => {
  clearWalletLoadingMetrics();
  assert.equal(getWalletLoadingSummary(), null);
  recordWalletLoadSample({ target: 'overview', source: 'network', durationMs: 240 });
  recordWalletLoadSample({ target: 'overview', source: 'memory', durationMs: 4 });
  recordWalletLoadSample({ target: 'snapshot', source: 'offline', durationMs: 16 });
  const summary = getWalletLoadingSummary();
  assert.ok(summary);
  assert.equal(summary.count, 3);
  assert.equal(summary.maxMs, 240);
  assert.equal(summary.lastMs, 16);
  assert.equal(summary.lastSource, 'offline');
  assert.equal(summary.cacheHitRatePercent, 67);
  for (let i = 0; i < 40; i += 1) {
    recordWalletLoadSample({ target: 'overview', source: 'memory', durationMs: 2 });
  }
  assert.equal(getWalletLoadingSummary()?.count, 30);
  clearWalletLoadingMetrics();
  assert.equal(getWalletLoadingSummary(), null);
});


test('superseded snapshot cannot be returned after a user switch', async () => {
  const cache = new WalletSnapshotCache<number>();
  let release!: (value: number) => void;
  let wasCurrent: (() => boolean) | undefined;
  const old = cache.load('user-a', current => {
    wasCurrent = current;
    return new Promise<number>(resolve => { release = resolve; });
  });
  await Promise.resolve();
  assert.equal(wasCurrent?.(), true);
  await cache.load('user-b', async () => 20);
  assert.equal(wasCurrent?.(), false);
  const rejected = assert.rejects(old, /sincronização mais recente/);
  release(10);
  await rejected;
  assert.equal(cache.peek('user-b'), 20);
});
