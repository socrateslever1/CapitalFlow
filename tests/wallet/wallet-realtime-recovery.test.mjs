import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

test('wallet observa referências bancárias, revalida ao retornar e limpa cada listener', () => {
  const hook = readFileSync('features/wallet/hooks/useWalletRealtime.ts', 'utf8');
  assert.match(hook, /'personal_wallet_card_invoice_facts'/);
  for (const [target, event] of [['document', 'visibilitychange'], ['window', 'focus'], ['window', 'online']]) {
    assert.ok(hook.includes(`${target}.addEventListener('${event}', onResume)`));
    assert.ok(hook.includes(`${target}.removeEventListener('${event}', onResume)`));
  }
  assert.ok(hook.includes('if (disposed) return;'));
  assert.ok(hook.includes('now - lastResumeAt < 5_000'));
});

test('troca de cartão mantém o valor projetado canônico durante a sincronização do pai', () => {
  const bank = readFileSync('components/wallet/BankStack.tsx', 'utf8');
  assert.ok(bank.includes('getCardAvailablePresentation(selected, bankAvailableReferences, cardMovements)'));
  assert.ok(bank.includes('cachedPresentation?.amount ?? 0'));
});
