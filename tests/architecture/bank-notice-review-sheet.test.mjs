import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');

/**
 * Folha "Conferir notificação" (pedidos do proprietário 25/12/2026
 * 17:01–17:03, print de recebimento): UM Confirmar só, fixo no rodapé
 * sem rolar com a página; descrição em cima, antes das categorias;
 * erro visível ao salvar sem conta/banco destacando o campo faltante;
 * banco/cartão de origem identificados e pré-selecionados quando há
 * correspondência. Irmãs no mesmo padrão (validação silenciosa e
 * botão duplicado/morto auditados na mesma frente).
 */
test('conferência: um Confirmar só, fixo no rodapé, nos dois sentidos', () => {
  const shared = read('features/wallet/components/BankNoticeSuggestion.tsx');
  const income = read('features/wallet/components/QuickIncomeModal.tsx');
  // O enfeite não clicável não volta.
  assert.doesNotMatch(shared, /Confirme no formulário/);
  // Saída e entrada confirmam pelo rodapé fixo do Modal (form=...),
  // e a aba Cliente pela ação registrada — nenhum botão no corpo.
  assert.match(shared, /form="bank-notice-review-form"/);
  assert.match(shared, /form="wallet-quick-income-form"/);
  assert.match(shared, /clientActionRef\.current\?\.\(\)/);
  assert.doesNotMatch(income, /ml-auto w-fit/);
  assert.doesNotMatch(income, />\s*Confirmar baixa do acordo\s*</);
  // Receber valor (standalone) no mesmo padrão.
  assert.match(income, /footerMode="custom"/);
  assert.match(income, /<FormErrorSummary message=\{footer\.error\}\/>/);
  // Classificação do item 31 preservada na mesma folha.
  for (const label of ['Consumo', 'Retornável', 'Transferência', 'Fatura']) {
    assert.ok(shared.includes(`'${label}'`), label);
  }
});

test('conferência: descrição em cima, antes das categorias', () => {
  const income = read('features/wallet/components/QuickIncomeModal.tsx');
  const ordinary = income.slice(income.indexOf('const OrdinaryReceipt'),
    income.indexOf('const ClientReceipt'));
  assert.ok(ordinary.indexOf('Descrição') < ordinary.indexOf('CategoryPickerField'),
    'descrição antes da grade de categorias no recebimento');
  const shared = read('features/wallet/components/BankNoticeSuggestion.tsx');
  const expense = shared.slice(shared.indexOf("classification === 'RETURNABLE'\n            ?"));
  assert.ok(shared.indexOf('>Descrição') < shared.indexOf('<CategoryPickerField'),
    'descrição antes da grade de categorias no pagamento');
  assert.ok(expense.length > 0);
});

test('salvar sem conta/banco: erro no rodapé fixo e campo destacado', () => {
  const select = read('components/ui/SelectOptionList.tsx');
  assert.match(select, /error\?: string/);
  assert.match(select, /aria-invalid=\{Boolean\(error\)\}/);
  assert.match(select, /border-rose-500/);
  assert.match(select, /scrollFieldIntoView\(rootRef\.current\)/);
  const fieldError = read('components/forms/FieldError.tsx');
  assert.match(fieldError, /export function FormErrorSummary/);

  const shared = read('features/wallet/components/BankNoticeSuggestion.tsx');
  assert.match(shared, /<FormErrorSummary message=\{direction === 'OUT' \? formError : incomeFooter\.error\}\/>/);
  assert.match(shared, /error=\{missing\('account'/);
  assert.match(shared, /error=\{missing\('card'/);
  assert.match(shared, /error=\{missing\('invoiceCard'/);
  // Fatura sem cartão não fica botão morto: clique valida e explica.
  assert.doesNotMatch(shared, /invoiceReady/);

  const income = read('features/wallet/components/QuickIncomeModal.tsx');
  assert.match(income, /Escolha a conta que recebeu o valor/);
  assert.match(income, /scrollFieldIntoView\(accountButtonRef\.current\)/);
  // Aba Cliente: sem destino/parcela o clique valida, não silencia.
  assert.doesNotMatch(income, /disabled=\{!agreementInstallmentId \|\| !destination/);
  assert.doesNotMatch(income, /disabled=\{!selected \|\| isLoadingData\}/);
});

test('conta pré-selecionada sem texto de origem/confiança (27/12/2026)', () => {
  const shared = read('features/wallet/components/BankNoticeSuggestion.tsx');
  assert.doesNotMatch(shared, /conta não identificada/);
  assert.doesNotMatch(shared, /contas desse banco — escolha a certa/);
  assert.doesNotMatch(shared, /Origem do aviso:/);
  assert.match(shared, /matchBankNoticeAccount\(item, data\.accounts\)/);
  assert.match(shared, /matchBankNoticeCard\(item, data\.cards\)/);
  assert.doesNotMatch(shared, /inverta aqui/);
  assert.match(shared, /matchBankNoticeAccountCandidates\(item, data\.accounts\)/);
  const income = read('features/wallet/components/QuickIncomeModal.tsx');
  assert.match(income, /matchBankNoticeAccount\(noticeForMatch, accounts\)/);
  assert.match(income, /preselectedRef/);
  assert.match(income, /setAccountId\(current => current \|\| identifiedAccount\.id\)/);
  const destination = read('features/agreements/components/AgreementReceiptDestinationDialog.tsx');
  assert.match(destination, /matchBankNoticeAccount\(/);
  assert.match(destination, /institution\?: string/);
  const duplicates = read('features/wallet/domain/bankNoticeDuplicates.ts');
  assert.doesNotMatch(duplicates, /'99 \(corridas\)': \['99'\]/);
});

test('irmãs: mesmo padrão de rodapé fixo e validação visível', () => {
  const expense = read('components/wallet/QuickExpenseModal.tsx');
  assert.match(expense, /<FormErrorSummary message=\{error \|\| amountError\}\/>/);
  assert.match(expense, /error=\{!selectedAccountId && error ===/);
  assert.match(expense, /error=\{!selectedCardId && error ===/);
  // Descrição opcional de verdade (placeholder já dizia Opcional).
  assert.doesNotMatch(expense, /type="text"\s+required\s+maxLength=\{180\}/);

  const movement = read('components/wallet/AccountMovementModal.tsx');
  assert.match(movement, /footerMode="custom"/);
  assert.match(movement, /form="account-movement-form"/);
  assert.match(movement, /<FormErrorSummary message=\{error \|\| amountError\}\/>/);

  const capital = read('features/wallet/components/CapitalSourceTransferModal.tsx');
  assert.doesNotMatch(capital, /disabled=\{!ready \|\| working \|\| !sourceId/);
  assert.match(capital, /error=\{missingField === 'source'/);
  assert.match(capital, /<FormErrorSummary message=\{error\}\/>/);

  const invoice = read('components/wallet/PayInvoiceModal.tsx');
  assert.match(invoice, /<FormErrorSummary message=\{error \|\| amountError \|\| dateError \|\| planError\}\/>/);
  assert.match(invoice, /shrink-0 border-t border-slate-800 bg-slate-950\/95 p-4/);

  const payment = read('components/modals/PaymentManagerModal.tsx');
  assert.match(payment, /<FormErrorSummary message=\{previewError\}\/>/);
  assert.doesNotMatch(payment, /disabled=\{isProcessing \|\| isPreviewing \|\| !avAmount/);

  const payables = read('components/wallet/WalletPayablesPanel.tsx');
  assert.match(payables, /<FormErrorSummary message=\{error\}\/>/);
  assert.match(payables, /error=\{!line\.id && \/fonte\/i\.test\(error\)/);
});

test('validação nativa não barra o submit antes do erro no rodapé', () => {
  // required sem noValidate impediria o evento submit e o resumo de
  // erro do rodapé nunca apareceria (revisão independente 25/12/2026).
  for (const path of [
    'features/wallet/components/BankNoticeSuggestion.tsx',
    'features/wallet/components/QuickIncomeModal.tsx',
    'components/wallet/AccountMovementModal.tsx',
    'components/wallet/QuickExpenseModal.tsx',
    'components/wallet/PayInvoiceModal.tsx',
    'components/wallet/WalletPayablesPanel.tsx',
  ]) {
    assert.match(read(path), /<form[^>]*noValidate/, path);
  }
});

test('sem contas/carregando/erro: Confirmar do rodapé nunca é botão morto', () => {
  const income = read('features/wallet/components/QuickIncomeModal.tsx');
  // Os três estados iniciais renderizam o mesmo <form> que o rodapé
  // dispara, e o submit explica o que falta no resumo do rodapé.
  assert.equal((income.match(/id="wallet-quick-income-form"/g) || []).length, 4);
  assert.match(income, /Cadastre uma conta ou carteira física antes de registrar uma entrada/);
  assert.match(income, /Aguarde o carregamento das contas terminar/);
});
