import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Pedido 27/12/2026 (print do chip de conta com nome e valor lado a
// lado): "dava pra ficar o nome em cima e o valor embaixo. Ai diminuia
// o tamanho do botão". Padrão travado nos chips/cartões de conta e nos
// seletores: nome em cima, valor embaixo, sem truncar nome nem valor.
const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');

test('seletor compartilhado: valor embaixo do nome, sem truncar', () => {
  const select = read('../../components/ui/SelectOptionList.tsx');
  assert.match(select, /Nome em cima, valor embaixo/);
  // O valor não volta para a direita do nome (trigger nem opções).
  assert.doesNotMatch(select, /text-right text-xs font-semibold tabular-nums/);
  assert.doesNotMatch(select, /block truncate text-xs font-semibold/);
  assert.match(select, /block break-words text-xs font-semibold/);
});

test('destino de recebimento: chips que quebram de linha, nome sobre valor', () => {
  const selector = read('../../components/wallet/ReceiptDestinationSelector.tsx');
  assert.equal((selector.match(/flex flex-wrap gap-1\.5/g) || []).length, 2);
  assert.equal((selector.match(/Nome em cima, valor embaixo/g) || []).length, 2);
  assert.doesNotMatch(selector, /w-full items-center justify-between/);
  assert.doesNotMatch(selector, /flex-1 truncate font-semibold/);
});

test('pilha de contas da visão geral: saldo embaixo do nome', () => {
  const stack = read('../../components/wallet/AccountCardStack.tsx');
  assert.match(stack, /Nome em cima, valor embaixo/);
  assert.doesNotMatch(stack, /ml-auto flex shrink-0 items-center gap-2\.5 text-right/);
  assert.match(stack, /block break-words text-sm sm:text-base font-semibold text-white/);
});

test('cobrança Pix: saldo em linha própria embaixo do nome', () => {
  const pix = read('../../components/wallet/WalletPixCharge.tsx');
  assert.match(pix, /block break-words text-xs text-white/);
  assert.match(pix, /block tabular-nums text-\[11px\] font-semibold text-emerald-300/);
});
