import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Pedido do Sócrates (14/12/2026): aviso ao fechar e ao clicar em voltar
// na página inicial.
const guard = readFileSync(new URL('../../hooks/useExitGuard.ts', import.meta.url), 'utf8');
const offer = readFileSync(new URL('../../components/cards/components/PaymentOfferModal.tsx', import.meta.url), 'utf8');

test('aviso ao fechar a aba/janela na web autenticada', () => {
  assert.match(guard, /addEventListener\('beforeunload'/);
  assert.match(guard, /removeEventListener\('beforeunload'/);
});

test('voltar na página inicial pede confirmação de saída', () => {
  assert.match(guard, /setShowExitConfirm\(true\)/);
  assert.match(guard, /cfBackAnchor/);
});

test('saída confirmada não pede confirmação dupla', () => {
  assert.match(guard, /confirmedExitRef\.current = true/);
  assert.match(guard, /if \(confirmedExitRef\.current\) return/);
  assert.match(guard, /confirmedExitRef\.current = false/);
});

test('observação do recebimento limitada a 500 caracteres', () => {
  assert.match(offer, /maxLength=\{500\}/);
});

test('a proteção do histórico cobre a rota publicada do Painel e o primeiro toque', () => {
  assert.match(guard, /!isDashboardRoute\(options.pathname\)/);
  assert.match(guard, /!isDashboardRoute\(window.location.pathname\)/g);
  assert.match(guard, /addEventListener\('click', ensureAnchor, true\)/);
  assert.match(guard, /removeEventListener\('click', ensureAnchor, true\)/);
});
