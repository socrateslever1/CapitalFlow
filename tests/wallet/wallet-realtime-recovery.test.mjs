import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

test('wallet observa referências bancárias, revalida ao retornar e limpa cada listener', () => {
  const hook = readFileSync('features/wallet/hooks/useWalletRealtime.ts', 'utf8');
  assert.match(hook, /'personal_wallet_card_invoice_facts'/);
  for (const [target, event, handler] of [['document', 'visibilitychange', 'onVisibility'], ['window', 'focus', 'onResume'], ['window', 'online', 'onResume']]) {
    assert.ok(hook.includes(`${target}.addEventListener('${event}', ${handler})`));
    assert.ok(hook.includes(`${target}.removeEventListener('${event}', ${handler})`));
  }
  assert.ok(hook.includes('if (disposed) return;'));
  assert.ok(hook.includes('now - lastResumeAt < 5_000'));
  // Em segundo plano o canal de 14 tabelas é fechado e reaberto ao voltar, com nova leitura.
  assert.match(hook, /PAUSE_AFTER_HIDDEN_MS\s*=\s*60_000/);
  assert.ok(hook.includes("document.visibilityState === 'hidden'"));
  assert.ok(hook.includes('void supabase.removeChannel(current)'));
  assert.ok(hook.includes('if (reopened && subscribed) scheduleRefresh();'));
});

test('troca de cartão mantém o valor projetado canônico durante a sincronização do pai', () => {
  const bank = readFileSync('components/wallet/BankStack.tsx', 'utf8');
  assert.ok(bank.includes('getCardAvailablePresentation(selected, bankAvailableReferences, cardMovements)'));
  assert.ok(bank.includes('cachedPresentation?.amount ?? 0'));
});
