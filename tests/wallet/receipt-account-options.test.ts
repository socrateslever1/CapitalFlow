import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  preferredReceiptAccountId, receiptAccountOptions, type ReceiptAccountLike,
} from '../../features/wallet/domain/receiptAccountOptions';

// Contas fictícias. Reproduz o print de 23/12/2026: sugestão de recebimento
// do Nubank pré-selecionando a 99Pay (primeira na ordem de cadastro).
const account = (over: Partial<ReceiptAccountLike> & { id: string }): ReceiptAccountLike => ({
  nickname: over.id, bank_name: null, institution_key: null, balance: 0,
  archived_at: null, ...over,
});
const accounts: ReceiptAccountLike[] = [
  account({ id: 'pay99', nickname: '99Pay', bank_name: '99Pay', institution_key: '99pay', balance: 12.73 }),
  account({ id: 'nu', nickname: 'Conta Nubank', bank_name: 'Nubank', institution_key: 'nubank', balance: 850.00 }),
  account({ id: 'bradesco', nickname: 'Bradesco', bank_name: 'Bradesco', institution_key: 'bradesco', balance: 4200.74 }),
  account({ id: 'caixa', nickname: 'Dinheiro', bank_name: null, balance: 150.00 }),
  account({ id: 'arquivada', nickname: 'Nubank antiga', bank_name: 'Nubank', institution_key: 'nubank', balance: 99999, archived_at: '2026-01-01T00:00:00Z' }),
];

test('todas as contas ativas aparecem, maior saldo primeiro, arquivada fora', () => {
  const options = receiptAccountOptions(accounts);
  assert.deepEqual(options.map(item => item.id), ['bradesco', 'nu', 'caixa', 'pay99']);
  assert.ok(options.every(item => typeof item.balance === 'number'), 'saldo visível em cada opção');
});

test('notificação do Nubank pré-seleciona a conta Nubank, nunca a 99Pay', () => {
  assert.equal(preferredReceiptAccountId(accounts, { institution: 'Nubank' }), 'nu');
  assert.equal(preferredReceiptAccountId(accounts, { institution: '99Pay' }), 'pay99');
  assert.equal(preferredReceiptAccountId(accounts, { institution: 'Bradesco Cartões' }), 'bradesco');
});

test('mesmo banco: final da conta desempata; sem final, maior saldo do banco', () => {
  const twoNu = [
    ...accounts,
    account({
      id: 'nu2', nickname: 'Nubank PJ', bank_name: 'Nu Pagamentos', institution_key: 'nubank',
      balance: 9000, bank_details: { account_number: '12345678-9' },
    }),
    account({
      id: 'nu3', nickname: 'Nubank reserva', bank_name: 'Nubank', institution_key: 'nubank',
      balance: 10, bank_details: { account_number: '9999-0000' },
    }),
  ];
  assert.equal(preferredReceiptAccountId(twoNu, { institution: 'Nubank' }), 'nu2');
  assert.equal(
    preferredReceiptAccountId(twoNu, { institution: 'Nubank', cardLastFour: '0000' }), 'nu3');
});

test('sem banco correspondente ou sem notificação: maior saldo; sem conta ativa: vazio', () => {
  assert.equal(preferredReceiptAccountId(accounts, { institution: 'Inter' }), 'bradesco');
  assert.equal(preferredReceiptAccountId(accounts, null), 'bradesco');
  assert.equal(preferredReceiptAccountId(accounts), 'bradesco');
  assert.equal(preferredReceiptAccountId([accounts[4]], { institution: 'Nubank' }), '');
  assert.deepEqual(receiptAccountOptions([]), []);
});

test('tela Receber valor usa todas as opções ordenadas e a pré-seleção pelo banco', () => {
  const modal = readFileSync('features/wallet/components/QuickIncomeModal.tsx', 'utf8');
  assert.match(modal, /receiptAccountOptions\(data\?\.accounts \?\? \[\]\)/);
  assert.match(modal, /preferredReceiptAccountId\(accounts, notificationPrefill\)/);
  assert.match(modal, /Todas as contas ativas, maior saldo primeiro/);
  assert.doesNotMatch(modal, /accounts\[0\]\?\.id/, 'não pré-seleciona a primeira cadastrada');
  const page = readFileSync('features/wallet/components/BankNoticeSuggestion.tsx', 'utf8'); // conferência compartilhada página/folha
  assert.match(page, /institution: item\.institution/);
  const selector = readFileSync('components/wallet/ReceiptDestinationSelector.tsx', 'utf8');
  assert.match(selector, /byBalanceDesc\(accounts/);
  assert.match(selector, /byBalanceDesc\(sources/);
});
