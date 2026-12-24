import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import {
  categoriesForDirection, categoryFitsDirection, categoryForDirection,
  normalizeCategoryNameKey,
} from '../../features/wallet/domain/walletCategories';
import {
  bankNoticePrefillAmountText, matchBankNoticeAccount, matchBankNoticeCard,
} from '../../features/wallet/domain/bankNoticeReview';
import { getWalletCategoryVisual } from '../../features/wallet/domain/walletCategoryVisual';

// Todos os nomes, bancos e valores são fictícios.

test('receita só oferece categoria de receita; despesa só de despesa', () => {
  const income = categoriesForDirection('IN', [
    'Contas da casa', 'Empréstimo concedido', 'Alimentação', 'Salário',
  ]);
  assert.ok(!income.includes('Contas da casa'), income.join(', '));
  assert.ok(!income.includes('Empréstimo concedido'));
  assert.ok(!income.includes('Alimentação'));
  assert.ok(income.includes('Salário'));
  assert.ok(income.includes('Recebimento de cliente'));
  assert.equal(income[income.length - 1], 'Outras receitas');

  const expense = categoriesForDirection('OUT', [
    'Salário', 'Recebimento de cliente', 'Parcela recebida', 'Contas da casa',
  ]);
  assert.ok(!expense.includes('Salário'), expense.join(', '));
  assert.ok(!expense.includes('Recebimento de cliente'));
  assert.ok(!expense.includes('Parcela recebida'));
  // Conceder empréstimo é saída; contas da casa é despesa.
  assert.ok(expense.includes('Empréstimo concedido'));
  assert.ok(expense.includes('Contas da casa'));
  assert.equal(expense[expense.length - 1], 'Outros');
});

test('grade sem categoria repetida, mesmo com acento/caixa diferentes', () => {
  for (const direction of ['IN', 'OUT'] as const) {
    const grid = categoriesForDirection(direction, [
      'alimentacao', 'ALIMENTAÇÃO', 'salario', 'SALÁRIO', 'outros', 'Outros',
      'Categoria própria', 'categoria propria',
    ]);
    const keys = grid.map(normalizeCategoryNameKey);
    assert.equal(new Set(keys).size, keys.length, grid.join(', '));
  }
  assert.equal(categoryFitsDirection('Contas da casa', 'IN'), false);
  assert.equal(categoryFitsDirection('Empréstimo concedido', 'OUT'), true);
  assert.equal(categoryFitsDirection('Empréstimo concedido', 'IN'), false);
  assert.equal(categoryFitsDirection('Serviços', 'IN'), true);
  assert.equal(categoryFitsDirection('Serviços', 'OUT'), true);
  assert.equal(categoryForDirection('Contas da casa', 'IN'), 'Outras receitas');
  assert.equal(categoryForDirection('Salário', 'OUT'), 'Outros');
  assert.equal(categoryForDirection('Transporte', 'OUT'), 'Transporte');
});

test('valor da notificação abre pré-preenchido, nunca 0,00', () => {
  assert.equal(bankNoticePrefillAmountText(5000), '50,00');
  assert.equal(bankNoticePrefillAmountText(123456), '1.234,56');
  assert.equal(bankNoticePrefillAmountText(7), '0,07');
  const review = fs.readFileSync('features/wallet/components/BankNoticeSuggestion.tsx', 'utf8');
  assert.match(review, /useState\(\(\) => bankNoticePrefillAmountText\(item\.cents\)\)/);
  assert.match(review, /value=\{amountText\}/);
});

test('conta/cartão do mesmo banco pré-selecionam só sem ambiguidade', () => {
  const accounts = [
    { id: 'a1', nickname: 'Conta Roxa', bank_name: 'Nubank', institution_key: 'nubank' },
    { id: 'a2', nickname: 'Conta Verde', bank_name: 'Banco Exemplo', institution_key: 'exemplo' },
  ];
  const notice = { institution: 'Nubank', cents: 5000, mode: 'ACCOUNT' as const, direction: 'OUT' as const, at: Date.UTC(2026, 11, 23, 12) };
  assert.equal(matchBankNoticeAccount(notice, accounts)?.id, 'a1');
  // Carteira intermediária não é o banco: nada pré-selecionado às cegas.
  assert.equal(matchBankNoticeAccount({ ...notice, institution: 'Samsung Pay' }, accounts), null);
  const cards = [
    { id: 'c1', nickname: 'Cartão Roxo', issuer: 'Nubank', institution_key: 'nubank', last_four: '4321', status: 'ACTIVE' },
    { id: 'c2', nickname: 'Cartão Verde', issuer: 'Banco Exemplo', institution_key: 'exemplo', last_four: '8765', status: 'ACTIVE' },
  ];
  assert.equal(matchBankNoticeCard({ ...notice, cardLastFour: '8765' }, cards)?.id, 'c2');
  assert.equal(matchBankNoticeCard(notice, cards)?.id, 'c1');
});

test('conferência em uma janela suspensa, sem segundo passo', () => {
  const review = fs.readFileSync('features/wallet/components/BankNoticeSuggestion.tsx', 'utf8');
  assert.doesNotMatch(review, />\s*Continuar\s*</);
  assert.doesNotMatch(review, /<QuickExpenseModal|<PayInvoiceModal|variant="fullscreen"/);
  // Direção, classificação, conta/cartão, categoria, valor, data e
  // descrição na mesma folha, confirmar direto pelas RPCs oficiais.
  for (const label of ['Direção', 'Classificação', 'Conta de origem', 'Cartão',
    'Valor (R$)', 'Data', 'Descrição', 'Confirmar lançamento']) {
    assert.ok(review.includes(label), label);
  }
  assert.match(review, /<CategoryPickerField value=\{category\}/);
  assert.match(review, /<QuickIncomeForm/);
  assert.match(review, /payInvoicePartial\(/);
  assert.match(review, /recordAccountOperation\(/);
  assert.match(review, /createExpense\(/);
  // Idempotência do radar: request_id derivado da notificação.
  assert.match(review, /notificationRequestId\(item\.id\)/);
  // Veredito e ações do cartão preservados.
  for (const label of ['Já existe lançamento igual', 'Provável duplicidade',
    'Vincular ao existente', 'Ignorar']) {
    assert.ok(review.includes(label), label);
  }
});

test('janelas normais de despesa/receita filtram pela direção e são suspensas', () => {
  const expense = fs.readFileSync('components/wallet/QuickExpenseModal.tsx', 'utf8');
  assert.match(expense, /categoriesForDirection\('OUT'/);
  assert.doesNotMatch(expense, /h-\[100dvh\]/);
  const income = fs.readFileSync('features/wallet/components/QuickIncomeModal.tsx', 'utf8');
  assert.match(income, /<CategoryPickerField income/);
  assert.doesNotMatch(income, /'Contas da casa'|'Empréstimo concedido'/);
  const account = fs.readFileSync('components/wallet/AccountActivityPanel.tsx', 'utf8');
  assert.match(account, /categoriesForDirection\(isCredit\?'IN':'OUT'/);
  assert.match(account, /income=\{editIsIncome\}/);
  const picker = fs.readFileSync('components/wallet/CategoryIconPicker.tsx', 'utf8');
  // Grade responsiva com quebra de linha, sem rótulo cortado/marquee.
  assert.match(picker, /grid-cols-4/);
  assert.match(picker, /break-words/);
  assert.doesNotMatch(picker, /MarqueeText|overflow-x-auto/);
});

test('ícones temáticos: Outros é caixa com etiqueta, empréstimo é contrato com moeda', () => {
  const icons = fs.readFileSync('components/icons/CategoryIcons.tsx', 'utf8');
  assert.match(icons, /CatOther/);
  assert.match(icons, /caixa organizadora com tampa e etiqueta/);
  assert.match(icons, /CatLoanOut/);
  assert.match(icons, /CatLoanIn/);
  const generic = getWalletCategoryVisual('categoria inventada pelo usuário').icon;
  for (const name of ['Outros', 'Outras receitas', 'Empréstimo concedido',
    'Recebimento de cliente', 'Contas da casa', 'Venda', 'Reembolso', 'Rendimentos']) {
    assert.notEqual(getWalletCategoryVisual(name).icon, generic, name);
  }
  // Saída e entrada de empréstimo não usam o mesmo desenho.
  assert.notEqual(
    getWalletCategoryVisual('Empréstimo concedido').icon,
    getWalletCategoryVisual('Recebimento de cliente').icon);
  // Sem gorro sazonal em ícone interno.
  assert.doesNotMatch(icons, /seasonal|gorro|christmas|natal/i);
});
