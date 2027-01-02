import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

test('canal do app inteiro observa Carteira e negócio, revalida ao retornar e limpa cada listener', () => {
  const hook = readFileSync('hooks/useAppRealtime.ts', 'utf8');
  const policy = readFileSync('hooks/appRealtimePolicy.ts', 'utf8');
  const app = readFileSync('App.tsx', 'utf8');
  const walletModule = readFileSync('features/wallet/WalletModule.tsx', 'utf8');
  // Montado no App (todas as telas), não mais só dentro da Carteira.
  assert.ok(app.includes('useAppRealtime({'));
  assert.ok(!walletModule.includes('useWalletRealtime('));
  assert.ok(!walletModule.includes('useAppRealtime('));
  for (const table of ['personal_wallet_card_invoice_facts', 'clientes', 'contratos', 'parcelas', 'acordos_inadimplencia', 'acordo_parcelas']) {
    assert.ok(policy.includes(`'${table}'`), table);
  }
  for (const [target, event, handler] of [['document', 'visibilitychange', 'onVisibility'], ['window', 'focus', 'onResume'], ['window', 'online', 'onOnline']]) {
    assert.ok(hook.includes(`${target}.addEventListener('${event}', ${handler})`));
    assert.ok(hook.includes(`${target}.removeEventListener('${event}', ${handler})`));
  }
  assert.ok(hook.includes('if (disposed) return;'));
  assert.ok(hook.includes('now - lastResumeAt < 5_000'));
  // Em segundo plano o canal é fechado e reaberto ao voltar, com nova leitura.
  assert.match(hook, /PAUSE_AFTER_HIDDEN_MS\s*=\s*60_000/);
  assert.ok(hook.includes("document.visibilityState === 'hidden'"));
  assert.ok(hook.includes('void supabase.removeChannel(current)'));
  assert.ok(hook.includes('if (reopened && subscribedOnce) pullBoth();'));
});

test('queda do canal reabre sozinha com espera crescente e leitura ao reconectar', () => {
  const hook = readFileSync('hooks/useAppRealtime.ts', 'utf8');
  for (const status of ['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED']) {
    assert.ok(hook.includes(`connection === '${status}'`), status);
  }
  assert.ok(hook.includes('scheduleReconnect()'));
  assert.ok(hook.includes('realtimeReconnectDelayMs(attempt)'));
  // Reconectou depois de já ter assinado: nova leitura dos dois lados.
  assert.ok(hook.includes('if (subscribedOnce) pullBoth();'));
  assert.ok(hook.includes('attempt = 0;'));
});

test('troca de cartão mantém o valor projetado canônico durante a sincronização do pai', () => {
  const bank = readFileSync('components/wallet/BankStack.tsx', 'utf8');
  assert.ok(bank.includes('getCardAvailablePresentation(selected, bankAvailableReferences, cardMovements)'));
  assert.ok(bank.includes('cachedPresentation?.amount ?? 0'));
});
