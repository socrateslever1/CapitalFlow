import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  UnsavedChangesConfirm,
  decideClose,
  isDirtySnapshot,
  snapshotFromFields,
} from '../../components/ui/unsavedChangesGuard';
import { Modal } from '../../components/ui/Modal';

// Pedido do Sócrates (14/12/2026): telas de adição/edição de valores não
// podem fechar acidentalmente perdendo o que foi preenchido.

test('formulário limpo fecha direto, sem confirmação', () => {
  // Data de hoje e pré-seleções já estão na fotografia inicial.
  const baseline = snapshotFromFields([
    { key: 'input:valor', value: '' },
    { key: 'input:data', value: '2026-12-14' },
    { key: 'button:conta', value: 'true' },
  ]);
  assert.equal(isDirtySnapshot(baseline, { ...baseline }), false);
  assert.equal(decideClose({ busy: false, confirmOpen: false, dirty: false }), 'close');
});

test('alteração não salva pede confirmação em qualquer gatilho', () => {
  const baseline = snapshotFromFields([
    { key: 'input:valor', value: '' },
    { key: 'input:descricao', value: '' },
    { key: 'input:mensal', value: '' },
    { key: 'button:categoria', value: 'false' },
  ]);
  for (const current of [
    { ...baseline, 'input:valor': '250,00' },
    { ...baseline, 'input:descricao': 'Salário' },
    { ...baseline, 'input:mensal': 'on' },
    { ...baseline, 'button:categoria': 'true' },
  ]) {
    assert.equal(isDirtySnapshot(baseline, current), true);
  }
  assert.equal(decideClose({ busy: false, confirmOpen: false, dirty: true }), 'confirm');
});

test('desfazer a alteração volta a fechar direto', () => {
  const baseline = snapshotFromFields([{ key: 'input:valor', value: '100,00' }]);
  assert.equal(isDirtySnapshot(baseline, { 'input:valor': '100,00' }), false);
  assert.equal(isDirtySnapshot(baseline, { 'input:valor': '90,00' }), true);
});

test('campo condicional vazio não marca sujo; com valor, marca', () => {
  const baseline = snapshotFromFields([{ key: 'input:valor', value: '10,00' }]);
  assert.equal(isDirtySnapshot(baseline, { ...baseline, 'input:credor': '' }), false);
  assert.equal(isDirtySnapshot(baseline, { ...baseline, 'input:credor': 'Loja' }), true);
  assert.equal(isDirtySnapshot({ ...baseline, 'input:credor': 'Loja' }, baseline), true);
});

test('fotografia ignora campos marcados e acumula chaves repetidas', () => {
  const snapshot = snapshotFromFields([
    { key: 'input:busca', value: 'abc', ignore: true },
    { key: 'input:radio', value: '' },
    { key: 'input:radio', value: 'cartao' },
  ]);
  assert.deepEqual(snapshot, { 'input:radio': '|cartao' });
});

test('confirmação aberta: Esc/voltar só dispensa; salvando bloqueia', () => {
  assert.equal(decideClose({ busy: false, confirmOpen: true, dirty: true }), 'dismiss-confirm');
  assert.equal(decideClose({ busy: true, confirmOpen: false, dirty: true }), 'blocked');
  assert.equal(decideClose({ busy: true, confirmOpen: false, dirty: false }), 'blocked');
});

test('janela de confirmação no padrão do aviso de saída', () => {
  const html = renderToStaticMarkup(
    <UnsavedChangesConfirm open onContinue={() => {}} onDiscard={() => {}} />,
  );
  assert.match(html, /role="alertdialog"/);
  assert.match(html, /Descartar alterações\?/);
  assert.match(html, /Continuar editando/);
  assert.match(html, />Descartar</);
  assert.equal(
    renderToStaticMarkup(<UnsavedChangesConfirm open={false} onContinue={() => {}} onDiscard={() => {}} />),
    '',
  );
});

test('Modal guardado abre sem confirmação e mantém Cancelar', () => {
  const html = renderToStaticMarkup(
    <Modal onClose={() => {}} title="Receita" guardUnsavedChanges>
      <input defaultValue="" aria-label="Valor" />
    </Modal>,
  );
  assert.match(html, /role="dialog"/);
  assert.match(html, /Cancelar/);
  assert.doesNotMatch(html, /Descartar alterações/);
});

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('gatilhos do Modal passam pela guarda: X, Cancelar, fora, Esc e voltar', () => {
  const modal = read('components/ui/Modal.tsx');
  assert.match(modal, /guardUnsavedChanges/);
  assert.match(modal, /event\.target === event\.currentTarget\) close\(\)/);
  assert.match(modal, /registerDialogBack\(back\)/);
  assert.match(modal, /event\.key === 'Escape'.*back\(\)/s);
  assert.equal((modal.match(/onClick=\{close\}/g) || []).length, 2);
  // Salvar fecha pelo pai (desmonta), sem passar pela guarda.
  const guard = read('components/ui/unsavedChangesGuard.tsx');
  assert.match(guard, /Salvar com sucesso não passa por aqui/);
});

test('cobertura: formulários de valores usam a guarda compartilhada', () => {
  const modalForms = [
    'components/wallet/AccountActivityPanel.tsx', // Receita/Despesa/Transferência, saldo inicial, editar movimentação
    'components/wallet/AccountMovementModal.tsx', // Transferir / Movimentar
    'components/wallet/AccountPendingOperations.tsx',
    'components/wallet/AccountDetailsPage.tsx', // reajustar saldo, editar conta
    'components/wallet/CardEditModal.tsx',
    'components/wallet/CardInitialBalancesModal.tsx',
    'components/wallet/CardVaultModal.tsx',
    'components/wallet/CreateAccountModal.tsx',
    'components/wallet/RecurringIncomePanel.tsx',
    'components/wallet/RecurringObligationsPanel.tsx',
    'components/wallet/WalletPayablesPanel.tsx', // editar dívida
    'components/wallet/CardInvoiceStatement.tsx', // antecipar parcelas
    'features/wallet/components/CapitalSourceTransferModal.tsx',
    'features/wallet/components/QuickIncomeModal.tsx', // receber valor
    'features/wallet/pages/WalletCardsPage.tsx', // novo cartão, fechamento da fatura
    'features/wallet/pages/WalletPayablesPage.tsx', // nova conta a pagar
    'components/LoanForm.tsx', // novo/ajustar contrato
    'components/modals/PaymentManagerModal.tsx', // recebimento
    'components/cards/components/InstallmentGrid.tsx', // registrar recebimento
    'components/cards/components/PaymentOfferModal.tsx', // condição de recebimento
    'features/agreements/components/AgreementView.tsx', // recebimento do acordo
    'features/agreements/components/RenegotiationModal.tsx',
    'components/modals/NewAporteModal.tsx',
    'components/modals/ModalGroups.tsx', // cadastro, fonte, aporte, resgate
    'components/modals/PixDepositModal.tsx',
    'components/cards/components/ExtraTermModal.tsx', // prazo extra (main pós-#179)
  ];
  for (const file of modalForms) {
    assert.match(read(file), /guardUnsavedChanges/, file);
  }
  const sheets = [
    'components/wallet/QuickExpenseModal.tsx', // despesa rápida
    'components/wallet/ExpenseEditModal.tsx', // editar lançamento
    'components/wallet/PayInvoiceModal.tsx', // pagar fatura
    'components/wallet/InvoiceOverrideModal.tsx', // corrigir/adicionar fatura
    'components/wallet/WalletPayablesPanel.tsx', // pagar dívida
    'components/wallet/WalletPixCharge.tsx', // cobrança PIX
  ];
  for (const file of sheets) {
    const source = read(file);
    assert.match(source, /useUnsavedCloseGuard/, file);
    assert.match(source, /UnsavedChangesConfirm/, file);
    assert.match(source, /requestClose|requestPayClose/, file);
  }
});
