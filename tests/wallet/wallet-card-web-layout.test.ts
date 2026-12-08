import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { classifyCardSwipe } from '../../features/wallet/domain/cardSwipe';
import { cardLimitUsagePercent } from '../../components/wallet/BankStack';

test('medidor de limite usa o disponível exibido e fica entre 0 e 100', () => {
  assert.equal(cardLimitUsagePercent(10000, 2394), 76);
  assert.equal(cardLimitUsagePercent(10000, 10000), 0);
  assert.equal(cardLimitUsagePercent(1000, -50), 100);
  assert.equal(cardLimitUsagePercent(1000, 1200), 0);
  assert.equal(cardLimitUsagePercent(0, 100), null);
  assert.equal(cardLimitUsagePercent(1000, Number.NaN), null);
});

test('no computador com mouse os cartões ficam lado a lado; no celular a pilha continua', () => {
  const stack = fs.readFileSync('components/wallet/BankStack.tsx', 'utf8');
  assert.match(stack, /\(min-width: 1024px\) and \(hover: hover\) and \(pointer: fine\)/);
  assert.match(stack, /isDesktop \? <>/);
  assert.match(stack, /role="radiogroup" aria-label="Escolher cartão"/);
  assert.match(stack, /role="radio" aria-checked=\{isSelected\}/);
  // Mouse: inclina com o cursor, verso por botão, setas trocam de cartão.
  assert.match(stack, /onPointerMove=\{tilt\} onPointerLeave=\{resetTilt\}/);
  assert.match(stack, /'Ver frente' : 'Ver verso'/);
  assert.match(stack, /event\.key === 'ArrowLeft' \|\| event\.key === 'ArrowRight'/);
  assert.match(stack, /motion-reduce:\[transform:none\]/);
  // Celular mantém deslizar e tocar para virar.
  assert.match(stack, /Toque para virar · Deslize para trocar/);
  // Ações valem para os dois modos.
  assert.match(stack, /\{selected && <>\s*<div className=\{`mt-2 grid grid-cols-3 gap-1\.5/);
  const page = fs.readFileSync('features/wallet/pages/WalletCardsPage.tsx', 'utf8');
  assert.match(page, /cardMovements=\{data \|\| undefined\}/);
  assert.doesNotMatch(page, /lg:sticky lg:top-6 lg:col-span-5/);
});

test('cartão mostra limite (do banco ou estimado) e o medidor "Gasto" no celular e na fileira', () => {
  const stack = fs.readFileSync('components/wallet/BankStack.tsx', 'utf8');
  assert.match(stack, /<LimitMeter percent=\{usage\} spent=\{spentFromAvailable\(Number\(card\.credit_limit\), availability\.amount\)\}/);
  assert.match(stack, /<LimitMeter percent=\{selectedUsage\} spent=\{selectedSpent\} className="self-end" \/>/);
  // Frente sem informação vazia: sem rótulo genérico "CRÉDITO" nem linha de titular/validade.
  assert.doesNotMatch(stack, /brand \|\| 'CRÉDITO'/);
  assert.doesNotMatch(stack, /Titular · copiar/);
  assert.match(stack, /variant="emblem" size="xs"/);
  assert.match(stack, /aspect-\[1\.586\/1\] w-full touch-none/);
  assert.match(stack, /CardLimitValues limit=\{Number\(card\.credit_limit\)\}/);
  assert.match(stack, /formatMoney\(spentFromAvailable\(limit, remaining\)\)/);
  // A origem (banco ou estimado) continua disponível ao passar o mouse.
  assert.match(stack, /title=\{origin\}/);
  assert.match(stack, /origin=\{availability\.label\}/);
});

test('arrastar o cartão para baixo abre a seleção vertical de cartões, sem texto explicativo', () => {
  const stack = fs.readFileSync('components/wallet/BankStack.tsx', 'utf8');
  assert.match(stack, /result === 'picker' && displayCards\.length > 1\) setPickerOpen\(true\)/);
  assert.match(stack, /createPortal\(/);
  assert.match(stack, /role="listbox" aria-label="Cartões"/);
  // Cartões reais empilhados na vertical (cada um mostra só a faixa de cima), não uma lista de linhas.
  assert.match(stack, /const CardPickerStack/);
  assert.match(stack, /background: cardIdentity\.visual\.background/);
  assert.match(stack, /top: position \* STRIP/);
  assert.match(stack, /selectCard\(card\.id\); setPickerOpen\(false\)/);
  assert.match(stack, /mostUsedCard/);
  assert.match(stack, /preferred-card/);
  assert.doesNotMatch(stack, /Arraste para baixo|Deslize para baixo/);
});

test('seleção vertical de cartões: fica acima do cabeçalho, rola até o topo e não fecha ao rolar', () => {
  const stack = fs.readFileSync('components/wallet/BankStack.tsx', 'utf8');
  assert.match(stack, /fixed inset-0 z-\[2500\] overflow-y-auto overscroll-contain/);   // acima do cabeçalho (z-1000) e das janelas
  assert.match(stack, /<div className="my-auto"/);                                       // sem justify-center: o topo continua alcançável
  assert.doesNotMatch(stack, /justify-center px-6 py-10/);
  assert.doesNotMatch(stack, /startY\.current - event\.clientY > 90/);                   // rolar a lista não fecha mais a seleção
});

test('deslizar passa por todos os cartões: a ordem não gira a cada troca', () => {
  const stack = fs.readFileSync('components/wallet/BankStack.tsx', 'utf8');
  // A escolha do usuário não pode virar a âncora da ordem (isso fazia o deslize alternar só entre os dois primeiros).
  const selectCard = stack.slice(stack.indexOf('const selectCard'), stack.indexOf('const cycle'));
  assert.doesNotMatch(selectCard, /setAnchorCardId|setSavedCardId/);
  assert.match(stack, /const preferredCardId = initialCardId \|\| anchorCardId \|\| mostUsedCard\?\.id \|\| null;/);
  // Simulação da regra: ordem fixa pela âncora + avanço circular visita todos antes de repetir.
  const cards = ['A', 'B', 'C', 'D', 'E'];
  const order = (anchor: string) => [anchor, ...cards.filter(id => id !== anchor)];
  let selected = 'A';
  const visited: string[] = [];
  for (let step = 0; step < cards.length; step += 1) {
    const list = order('A');                       // âncora estável
    selected = list[(list.indexOf(selected) + 1) % list.length];
    visited.push(selected);
  }
  assert.deepEqual(visited, ['B', 'C', 'D', 'E', 'A']);
});

test('a single short swipe advances or returns regardless of intermediate pointermove events', () => {
  assert.equal(classifyCardSwipe(-28, 3), 'next');
  assert.equal(classifyCardSwipe(32, -5), 'previous');
  assert.equal(classifyCardSwipe(-90, 30), 'next');
  assert.equal(classifyCardSwipe(5, 70), 'picker');
  assert.equal(classifyCardSwipe(3, 2), 'tap');
  assert.equal(classifyCardSwipe(12, 4), 'cancel');
  assert.equal(classifyCardSwipe(40, 40), 'cancel');
  assert.equal(classifyCardSwipe(0, -80), 'cancel');
  assert.equal(classifyCardSwipe(NaN, 1), 'cancel');
});
test('mobile stack handles gestures on a stable ancestor, including copy buttons and release position', () => {
  const stack = fs.readFileSync('components/wallet/BankStack.tsx', 'utf8');
  assert.match(stack, /onPointerDownCapture=/);
  assert.match(stack, /onPointerMoveCapture=/);
  assert.match(stack, /onPointerUpCapture=/);
  assert.match(stack, /classifyCardSwipe\(event.clientX - gesture.x, event.clientY - gesture.y\)/);
  assert.match(stack, /onClickCapture=/);
  assert.match(stack, /onLostPointerCapture=/);
  assert.doesNotMatch(stack, /onPointerDown=\{event => event.stopPropagation\(\)\}/);
  assert.match(stack, /disabled:pointer-events-none/);
});
