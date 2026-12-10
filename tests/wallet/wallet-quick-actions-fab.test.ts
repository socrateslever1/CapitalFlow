import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { restoreQuickActionFocusAfterDialog } from '../../features/wallet/components/walletQuickActionFocus';

const fab = readFileSync('features/wallet/components/WalletExpenseFab.tsx', 'utf8');
const cards = readFileSync('features/wallet/pages/WalletCardsPage.tsx', 'utf8');
const accounts = readFileSync('features/wallet/pages/WalletAccountsPage.tsx', 'utf8');
const payables = readFileSync('features/wallet/pages/WalletPayablesPage.tsx', 'utf8');

test('o FAB expande para cima com as ações rápidas', () => {
  for (const label of ['Receber valor', 'Adicionar cartão', 'Adicionar despesa', 'Adicionar conta', 'Compromisso', 'Notificações bancárias', 'Transferir / movimentar']) {
    assert.match(fab, new RegExp('/>' + label + '\\r?\\n'));
  }
  assert.equal((fab.match(/<button role="menuitem"/g) || []).length, 7);
  assert.match(fab, /aria-expanded/);
  assert.match(fab, /aria-haspopup="menu"/);
  assert.match(fab, /ArrowDown[\s\S]*ArrowRight/);
  assert.match(fab, /restoreFocusOnCloseRef/);
  assert.match(fab, /right-6 z-\[var\(--z-fab\)\]/);
  assert.match(fab, /onCards/);
  assert.match(fab, /bottom-28/);
  assert.match(fab, /bottom-20/);
  assert.match(fab, /flex-col-reverse/);
});

test('a ação Transferir abre o modal canônico e sincroniza a Carteira ao salvar', () => {
  assert.match(fab, /setMovementOpen\(true\)/);
  assert.match(fab, /import \{ AccountMovementModal \}/);
  assert.match(fab, /accounts=\{data\.accounts\} cards=\{data\.cards\} expenses=\{data\.expenses\} installments=\{data\.installments\}/);
  assert.match(fab, /capitalflow:wallet-updated/);
  assert.match(fab, /restoreQuickActionFocusAfterDialog\(window\.requestAnimationFrame\.bind\(window\)/);
  assert.match(fab, /title="Preparando movimentação"[\s\S]*footerMode="custom"[\s\S]*Cancelar/);
  assert.match(fab, /title="Movimentação indisponível"[\s\S]*role="alert"/);
});

test('o foco retorna ao FAB depois que o modal fecha e remove o item que o abriu', () => {
  const scheduled: FrameRequestCallback[] = [];
  let focused = 0;
  const button = { focus: () => { focused += 1; } } as HTMLButtonElement;

  restoreQuickActionFocusAfterDialog(callback => { scheduled.push(callback); return scheduled.length; }, () => button);
  assert.equal(focused, 0);
  scheduled[0]?.(0);
  assert.equal(focused, 1);
});

test('as ações do FAB abrem o fluxo canônico de cada subpágina', () => {
  assert.match(fab, /cartoes\?acao=novo-cartao/);
  assert.match(fab, /contas\?acao=nova-conta/);
  assert.match(fab, /dividas\?acao=novo-compromisso/);
  assert.match(cards, /searchParams\.get\('acao'\)/);
  assert.match(accounts, /searchParams\.get\('acao'\)/);
  assert.match(payables, /searchParams\.get\('acao'\)/);
});

test('adicionar cartão abre modal visível em vez de formulário perdido no fim da página', () => {
  assert.match(cards, /<Modal[^>]+title="Novo cartão"/);
  assert.match(cards, /id="new-wallet-card-form"/);
  assert.doesNotMatch(cards, /\{creating && <form/);
});
