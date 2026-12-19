import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { sortAccountsByBalanceDesc, sortCardsByAvailableDesc } from '../../features/wallet/domain/walletOrdering';
import { WalletOverviewSummary } from '../../features/wallet/components/WalletOverviewSummary';
import { getCreditSummary } from '../../components/wallet/walletPresentation';
import type { PersonalWalletAccount, PersonalWalletCard } from '../../services/personalWallet.service';

// Dados fictícios. Regra (14/12/2026): primeiro contas com mais dinheiro e
// cartões com mais crédito disponível exibido; arquivado/inativo não lidera;
// empate estável por nome.
const account = (id: string, nickname: string, balance: number, archived_at: string | null = null) =>
  ({ id, nickname, balance, archived_at });
const card = (id: string, nickname: string, credit_limit: number, used_limit: number, status = 'ACTIVE') =>
  ({ id, nickname, credit_limit, used_limit, status });

test('contas: maior saldo primeiro, empate por nome, arquivada nunca lidera', () => {
  const ordered = sortAccountsByBalanceDesc([
    account('a', 'Conta Zero', 0),
    account('b', 'Conta Alta', 900.5),
    account('c', 'Conta Média', 40),
    account('d', 'Beta', 40),
    account('e', 'Conta Arquivada Rica', 99999, '2026-12-01T00:00:00Z'),
    account('f', 'Conta Negativa', -10),
  ]);
  assert.deepEqual(ordered.map(item => item.id), ['b', 'd', 'c', 'a', 'f', 'e']);
});

test('cartões: maior crédito DISPONÍVEL exibido primeiro, não o limite total', () => {
  // Limite total maior, mas quase todo usado: disponível menor, vem depois.
  const ordered = sortCardsByAvailableDesc([
    card('a', 'Limite Alto Usado', 10000, 9900),
    card('b', 'Limite Menor Livre', 2000, 100),
    card('c', 'Sem Uso', 500, 0),
  ]);
  assert.deepEqual(ordered.map(item => item.id), ['b', 'c', 'a']);
});

test('cartões: referência do banco manda na ordem, igual ao número exibido', () => {
  // Estimado de 'a' seria 900 e o de 'b' 100; o banco diz o contrário.
  const ordered = sortCardsByAvailableDesc(
    [card('a', 'Estimado Alto', 1000, 100), card('b', 'Banco Alto', 1000, 900)],
    [
      { card_id: 'a', available_limit: 50, updated_at: '2026-12-10T00:00:00Z' },
      { card_id: 'b', available_limit: 800, updated_at: '2026-12-10T00:00:00Z' },
    ],
  );
  assert.deepEqual(ordered.map(item => item.id), ['b', 'a']);
});

test('cartões: empate por nome e bloqueado/cancelado nunca lidera ativo', () => {
  const ordered = sortCardsByAvailableDesc([
    card('a', 'Zulu', 1000, 500),
    card('b', 'Alfa', 1000, 500),
    card('c', 'Bloqueado Rico', 99999, 0, 'BLOCKED'),
    card('d', 'Cancelado Rico', 88888, 0, 'CANCELED'),
    card('e', 'Ativo Zerado', 100, 100),
  ]);
  assert.deepEqual(ordered.map(item => item.id), ['b', 'a', 'e', 'c', 'd']);
});

test('ordenação não altera a lista original nem os valores', () => {
  const accounts = [account('a', 'A', 1), account('b', 'B', 2)];
  const cards = [card('a', 'A', 100, 90), card('b', 'B', 100, 0)];
  sortAccountsByBalanceDesc(accounts);
  sortCardsByAvailableDesc(cards);
  assert.deepEqual(accounts.map(item => item.id), ['a', 'b']);
  assert.deepEqual(cards.map(item => item.id), ['a', 'b']);
});

const fullAccount = (id: string, nickname: string, balance: number): PersonalWalletAccount =>
  ({ id, nickname, bank_name: 'Banco', account_type: 'CHECKING', balance });
const fullCard = (id: string, nickname: string, credit_limit: number, used_limit: number): PersonalWalletCard =>
  ({ id, nickname, issuer: 'Banco', brand: 'Mastercard', last_four: '1234', credit_limit, used_limit,
     closing_day: 1, due_day: 10, current_bill: used_limit, status: 'ACTIVE' });

test('resumo da Visão geral: mostra as 4 contas e todos os cartões, ordenados pelo disponível', () => {
  const accounts = [
    fullAccount('a1', 'Conta Um', 10), fullAccount('a2', 'Conta Dois', 5000),
    fullAccount('a3', 'Conta Três', 300), fullAccount('a4', 'Conta Quatro', 40),
    fullAccount('a5', 'Conta Cinco', 900),
  ];
  const cards = [
    fullCard('c1', 'Cartão Um', 1000, 990), fullCard('c2', 'Cartão Dois', 3000, 100),
    fullCard('c3', 'Cartão Três', 800, 0), fullCard('c4', 'Cartão Quatro', 500, 450),
    fullCard('c5', 'Cartão Cinco', 2000, 500),
    fullCard('c6', 'Cartão Seis', 100, 100), fullCard('c7', 'Cartão Sete', 1400, 100),
    fullCard('c8', 'Cartão Oito', 300, 0), fullCard('c9', 'Cartão Nove', 1000, 200),
  ];
  const html = renderToStaticMarkup(<WalletOverviewSummary accounts={accounts} cards={cards}
    accountBalance={6150} currentInvoiceTotal={0}
    credit={getCreditSummary(cards)} onNavigate={() => {}} />);
  const accountOrder = ['Conta Dois', 'Conta Cinco', 'Conta Três', 'Conta Quatro']
    .map(name => html.indexOf(name));
  assert.ok(accountOrder.every(index => index >= 0));
  assert.deepEqual([...accountOrder].sort((x, y) => x - y), accountOrder);
  assert.ok(!html.includes('Conta Um'), 'conta de menor saldo fora do resumo');
  const carousel = html.match(/<ul aria-label="Seus cartões"[^>]*>([\s\S]*?)<\/ul>/)?.[1];
  assert.ok(carousel, 'carrossel renderizado');
  const cardNames = Array.from(carousel.matchAll(/aria-label="Abrir cartão ([^"]+), final [^"]+"/g), match => match[1]);
  assert.deepEqual(cardNames, [
    'Cartão Dois', 'Cartão Cinco', 'Cartão Sete', 'Cartão Nove', 'Cartão Três',
    'Cartão Oito', 'Cartão Quatro', 'Cartão Um', 'Cartão Seis',
  ], 'todos os cartões, inclusive o de crédito zero, ficam acessíveis na ordem correta');
  assert.equal(cardNames.length, cards.length);
});

test('listas completas usam a mesma ordenação compartilhada', () => {
  const stack = fs.readFileSync('components/wallet/AccountCardStack.tsx', 'utf8');
  assert.match(stack, /sortAccountsByBalanceDesc\(accounts\)/);
  const bankStack = fs.readFileSync('components/wallet/BankStack.tsx', 'utf8');
  assert.match(bankStack, /sortCardsByAvailableDesc\(availableCards, bankAvailableReferences, cardMovements\)/);
  // Seleção padrão preservada: pedido/preferido/mais usado abre, sem girar a lista.
  assert.match(bankStack, /displayCards\.find\(card => card\.id === preferredCardId\)/);
});
