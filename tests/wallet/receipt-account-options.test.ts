import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  selectedReceiptAccount, receiptAccountOptions, type ReceiptAccountLike,
} from '../../features/wallet/domain/receiptAccountOptions';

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

test('sem escolha explícita, nem saldo, banco ou conta única definem o destino', () => {
  assert.equal(selectedReceiptAccount(accounts, ''), undefined);
  assert.equal(selectedReceiptAccount([accounts[0]], ''), undefined);
  assert.equal(selectedReceiptAccount(accounts, 'Nubank'), undefined);
  assert.equal(selectedReceiptAccount([], 'nu'), undefined);
  assert.deepEqual(receiptAccountOptions([]), []);
});

test('a escolha é por id ativo mesmo com duas contas do mesmo banco e mudança de saldo', () => {
  const twoNu = [...accounts, account({ id: 'nu2', bank_name: 'Nubank', balance: 9000 })];
  assert.equal(selectedReceiptAccount(twoNu, 'nu')?.id, 'nu');
  assert.equal(selectedReceiptAccount(twoNu.reverse(), 'nu2')?.id, 'nu2');
  assert.equal(selectedReceiptAccount(accounts, 'arquivada'), undefined);
  assert.equal(selectedReceiptAccount(accounts, 'nu2'), undefined);
});

test('o formulário exige escolha antes de gravar e preserva a lista ordenada', () => {
  const modal = readFileSync('features/wallet/components/QuickIncomeModal.tsx', 'utf8');
  assert.match(modal, /receiptAccountOptions\(data\?\.accounts \?\? \[\]\)/);
  assert.match(modal, /selectedReceiptAccount\(accounts, accountId\)/);
  assert.doesNotMatch(modal, /preferredReceiptAccountId/);
  assert.match(modal, /Todas as contas ativas, maior saldo primeiro/);
  assert.doesNotMatch(modal, /accounts\[0\]\?\.id/, 'não pré-seleciona a primeira cadastrada');
  const page = readFileSync('features/wallet/components/BankNoticeSuggestion.tsx', 'utf8'); // conferência compartilhada página/folha
  assert.match(page, /institution: item\.institution/);
  const selector = readFileSync('components/wallet/ReceiptDestinationSelector.tsx', 'utf8');
  assert.match(selector, /byBalanceDesc\(accounts/);
  assert.match(selector, /byBalanceDesc\(sources/);
});
