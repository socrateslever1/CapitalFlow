import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { classifyCardSwipe } from '../../features/wallet/domain/cardSwipe';
import { BankStack, cardLimitUsagePercent } from '../../components/wallet/BankStack';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FinancialPrivacyProvider } from '../../contexts/FinancialPrivacyContext';
import type { PersonalWalletCard } from '../../services/personalWallet.service';

test('medidor usa limite comprometido pelos lançamentos e fica entre 0 e 100', () => {
  assert.equal(cardLimitUsagePercent(10000, 7606), 76);
  assert.equal(cardLimitUsagePercent(10000, 0), 0);
  assert.equal(cardLimitUsagePercent(1000, -50), 0);
  assert.equal(cardLimitUsagePercent(1000, 1200), 100);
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

test('cartão mostra limite disponível separado do comprometido no celular e na fileira', () => {
  const stack = fs.readFileSync('components/wallet/BankStack.tsx', 'utf8');
  assert.match(stack, /<LimitMeter percent=\{usage\} spent=\{spent\}/);
  assert.match(stack, /<LimitMeter percent=\{selectedUsage\} spent=\{selectedSpent\} className="self-end" \/>/);
  // Frente sem informação vazia: sem rótulo genérico "CRÉDITO" nem linha de titular/validade.
  assert.doesNotMatch(stack, /brand \|\| 'CRÉDITO'/);
  assert.doesNotMatch(stack, /Titular · copiar/);
  assert.match(stack, /variant="emblem" size="xs"/);
  assert.match(stack, /aspect-\[1\.586\/1\] w-full touch-none/);
  assert.match(stack, /CardLimitValues limit=\{Number\(card\.credit_limit\)\}/);
  assert.match(stack, /formatMoney\(used\)/);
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

test('cartão renderiza gasto registrado e percentual mesmo que referência bancária indique disponível zero', () => {
  const card: PersonalWalletCard = { id: 'dummy', nickname: 'Cartão teste', issuer: 'Banco teste',
    brand: 'Visa', last_four: '0000', credit_limit: 5000, used_limit: 3000.25,
    closing_day: 1, due_day: 10, current_bill: 1000, status: 'ACTIVE' };
  const html = renderToStaticMarkup(React.createElement(BankStack, {
    accounts: [], cards: [card], onAccount: () => {}, onCard: () => {}, onEditCard: () => {},
    bankAvailableReferences: [{ card_id: card.id, available_limit: 0, updated_at: '2026-10-07T12:00:00Z' }],
  }));
  assert.match(html, /3\.000,25/);
  assert.match(html, /60% do limite/);
  assert.match(html, /aria-valuenow="60"/);
  assert.match(html, /0,00/);
  assert.doesNotMatch(html, /100% do limite/);
});

test('cartão com referência anterior a pagamento exibe estimativa contábil, não saldo bancário fabricado', () => {
  const card: PersonalWalletCard = { id: 'ficticio', nickname: 'Cartão teste', issuer: 'Banco teste',
    brand: 'Visa', last_four: '0000', credit_limit: 5000, used_limit: 3100.25,
    closing_day: 1, due_day: 10, current_bill: 1000, status: 'ACTIVE' };
  const html = renderToStaticMarkup(React.createElement(BankStack, {
    accounts: [], cards: [card], onAccount: () => {}, onCard: () => {}, onEditCard: () => {},
    bankAvailableReferences: [{card_id: card.id, available_limit: 100, updated_at: '2026-10-04T12:00:00Z'}],
    cardMovements: {invoicePayments: [{card_id: card.id, amount: 300, created_at: '2026-10-05T12:00:00Z'}]},
  }));
  assert.match(html, /3\.100,25/);
  assert.match(html, /1\.899,75/);
  assert.match(html, /Estimado/);
  assert.match(html, /62% do limite/);
  assert.doesNotMatch(html, /Disponível · banco/);
});

test('com privacidade ativa a pilha não expõe gasto nem percentual no HTML', () => {
  const card: PersonalWalletCard = { id: 'privacy-card', nickname: 'Cartão teste', issuer: 'Banco teste',
    brand: 'Visa', last_four: '0000', credit_limit: 5001.11, used_limit: 3000.25,
    closing_day: 1, due_day: 10, current_bill: 1000, status: 'ACTIVE' };
  const html = renderToStaticMarkup(React.createElement(FinancialPrivacyProvider, {hidden: true, children:
    React.createElement(BankStack, {
      accounts: [], cards: [card], onAccount: () => {}, onCard: () => {}, onEditCard: () => {},
    })
  }));
  for (const value of ['3.000,25','5.001,11','2.000,86','60%','role="meter"','aria-valuenow']) {
    assert.ok(!html.includes(value), 'valor financeiro não deve aparecer em modo oculto: ' + value);
  }
});

test('estimativa resolvida pelo detalhe prevalece sobre referência antiga do cache somente no cartão selecionado', () => {
  const card: PersonalWalletCard = { id:'selected', nickname:'Cartão teste', issuer:'Banco teste',
    brand:'Visa', last_four:'0000', credit_limit:5000, used_limit:3000.25,
    closing_day:1, due_day:10, current_bill:1000, status:'ACTIVE' };
  const render = (estimatedCardId: string) => renderToStaticMarkup(React.createElement(BankStack, {
    accounts:[], cards:[card], onAccount:()=>{}, onCard:()=>{}, onEditCard:()=>{},
    bankAvailableReferences:[{card_id:card.id,available_limit:125,updated_at:'2026-10-04T12:00:00Z'}],
    bankLimitStatusCardId:card.id, bankLimitEstimateCardId:estimatedCardId, bankLimitStatus:'READY',
  }));
  assert.match(render(card.id), /1\.999,75/);
  assert.match(render(card.id), /Estimado/);
  assert.doesNotMatch(render(card.id), /125,00/);
  assert.match(render('another-card'), /125,00/);
});
