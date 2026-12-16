import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  GuardedCloseButton,
  GuardedCloseProvider,
  UnsavedChangesConfirm,
  decideClose,
  isDirtySnapshot,
  shouldCloseOnBackdrop,
  snapshotFormFields,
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
  assert.match(modal, /useBackdropCloseHandlers\(close, guardUnsavedChanges\)/);
  assert.match(modal, /<GuardedCloseProvider requestClose=\{close\}>/);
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
    'pages/SourcesPage.tsx', // editar fonte de capital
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

// --- Correções da revisão independente da PR #181 ---

test('backdrop: só fecha se o gesto começou fora da janela', () => {
  assert.equal(shouldCloseOnBackdrop({ pointerDownOnBackdrop: true, clickOnBackdrop: true }), true);
  // Pressionar dentro (selecionar texto/arrastar) e soltar fora não fecha.
  assert.equal(shouldCloseOnBackdrop({ pointerDownOnBackdrop: false, clickOnBackdrop: true }), false);
  assert.equal(shouldCloseOnBackdrop({ pointerDownOnBackdrop: true, clickOnBackdrop: false }), false);
  assert.equal(shouldCloseOnBackdrop({ pointerDownOnBackdrop: false, clickOnBackdrop: false }), false);
  const guard = read('components/ui/unsavedChangesGuard.tsx');
  assert.match(guard, /onPointerDown/);
  // Sheets customizados usam os mesmos handlers (sem click direto no backdrop).
  for (const file of [
    'components/wallet/PayInvoiceModal.tsx',
    'components/wallet/QuickExpenseModal.tsx',
    'components/wallet/WalletPixCharge.tsx',
    'components/wallet/WalletPayablesPanel.tsx',
  ]) {
    const source = read(file);
    assert.match(source, /useBackdropCloseHandlers/, file);
    assert.doesNotMatch(source, /event\.target ?=== ?event\.currentTarget\) ?request(Close|PayClose)\(\)/, file);
  }
});

test('botão guardado: dentro do Modal fecha pela guarda; fora, sem fallback, desabilita', () => {
  const inside = renderToStaticMarkup(
    <GuardedCloseProvider requestClose={() => {}}>
      <GuardedCloseButton className="x">Fechar</GuardedCloseButton>
    </GuardedCloseProvider>,
  );
  assert.match(inside, /<button type="button" class="x">Fechar<\/button>/);
  const outside = renderToStaticMarkup(<GuardedCloseButton>Fechar</GuardedCloseButton>);
  assert.match(outside, /disabled=""/);
  const fallback = renderToStaticMarkup(
    <GuardedCloseButton onClick={() => {}}>Fechar</GuardedCloseButton>,
  );
  assert.doesNotMatch(fallback, /disabled/);
});

test('fotografia lê campos do DOM (input, checkbox, select, aria-pressed, ignorados)', () => {
  // Sem jsdom no repo: DOM mínimo falso exercitando snapshotFormFields.
  class FakeElement {
    tagName: string;
    attrs: Record<string, string>;
    constructor(tagName: string, attrs: Record<string, string> = {}) {
      this.tagName = tagName;
      this.attrs = attrs;
    }
    hasAttribute(name: string) { return name in this.attrs; }
    getAttribute(name: string) { return this.attrs[name] ?? null; }
  }
  class FakeInput extends FakeElement {
    type = 'text'; value = ''; checked = false; readOnly = false; files: unknown[] = [];
    id = '';
  }
  class FakeTextArea extends FakeElement { value = ''; readOnly = false; id = ''; }
  class FakeSelect extends FakeElement { selectedOptions: Array<{ value: string }> = []; id = ''; }
  const globals = globalThis as Record<string, unknown>;
  const previous = {
    HTMLInputElement: globals.HTMLInputElement,
    HTMLTextAreaElement: globals.HTMLTextAreaElement,
    HTMLSelectElement: globals.HTMLSelectElement,
  };
  globals.HTMLInputElement = FakeInput;
  globals.HTMLTextAreaElement = FakeTextArea;
  globals.HTMLSelectElement = FakeSelect;
  try {
    const amount = new FakeInput('INPUT', { 'aria-label': 'Valor' });
    amount.value = '250,00';
    const monthly = new FakeInput('INPUT', { name: 'mensal' });
    monthly.type = 'checkbox'; monthly.checked = true; monthly.value = 'on';
    const search = new FakeInput('INPUT', { name: 'busca' });
    search.type = 'search'; search.value = 'abc';
    const readonly = new FakeInput('INPUT', { name: 'codigo' });
    readonly.readOnly = true; readonly.value = 'xyz';
    const ignored = new FakeInput('INPUT', { name: 'ignorado', 'data-dirty-ignore': '' });
    ignored.value = '1';
    const account = new FakeSelect('SELECT', { name: 'conta' });
    account.selectedOptions = [{ value: 'a1' }];
    const chip = new FakeElement('BUTTON', { 'aria-label': 'Categoria', 'aria-pressed': 'true' });
    const root = {
      querySelectorAll: () => [amount, monthly, search, readonly, ignored, account, chip],
    } as unknown as ParentNode;
    const snapshot = snapshotFormFields(root);
    assert.deepEqual(snapshot, {
      'input:Valor': '250,00',
      'input:mensal': 'on',
      'select:conta': 'a1',
      'button:Categoria': 'true',
    });
    amount.value = '';
    assert.equal(isDirtySnapshot(snapshot, snapshotFormFields(root)), true);
  } finally {
    Object.assign(globals, previous);
  }
});

/** Fim da tag de abertura JSX, respeitando chaves de expressões. */
const jsxTagEnd = (source: string, from: number): number => {
  let depth = 0;
  for (let index = from; index < source.length; index += 1) {
    const char = source[index];
    if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    else if (char === '>' && depth === 0) return index;
  }
  return source.length - 1;
};

/** Regiões JSX dos Modais guardados (footer customizado + filhos). */
const guardedModalRegions = (source: string): Array<[number, number]> => {
  const regions: Array<[number, number]> = [];
  for (const match of source.matchAll(/<Modal\b/g)) {
    const start = match.index;
    const tagEnd = jsxTagEnd(source, start + match[0].length);
    const tag = source.slice(start, tagEnd + 1);
    if (!tag.includes('guardUnsavedChanges')) continue;
    if (tag.trimEnd().endsWith('/>')) { regions.push([start, tagEnd + 1]); continue; }
    let nest = 1;
    for (const inner of source.slice(tagEnd + 1).matchAll(/<Modal\b|<\/Modal>/g)) {
      if (inner[0] === '</Modal>') {
        nest -= 1;
        if (nest === 0) { regions.push([start, tagEnd + 1 + inner.index + inner[0].length]); break; }
      } else nest += 1;
    }
  }
  return regions;
};

test('trava anti-bypass: Fechar/Cancelar próprio em formulário guardado passa pela guarda', () => {
  // Sub-confirmações internas que NÃO fecham o formulário (só voltam um
  // passo). Qualquer outro botão Fechar/Cancelar/Concluir dentro de Modal
  // guardado tem de ser GuardedCloseButton (ou chamar requestClose).
  const internalStepCancels = [
    // Arquivar/excluir cartão: cancela a sub-confirmação, edição continua.
    { file: 'components/wallet/CardEditModal.tsx', onClick: 'setArchiveConfirm(false)' },
    { file: 'components/wallet/CardEditModal.tsx', onClick: 'setDeleteConfirm(false)' },
    // Transferir capital: volta da confirmação de valor ao formulário.
    { file: 'features/wallet/components/CapitalSourceTransferModal.tsx', onClick: 'setConfirmingAmount(null)' },
  ];
  const matchedAllowlist = new Set<string>();
  const bypasses: string[] = [];

  const roots = ['components', 'features', 'pages'];
  const files: string[] = [];
  for (const root of roots) {
    for (const entry of readdirSync(new URL(`../../${root}`, import.meta.url), { recursive: true })) {
      const name = String(entry);
      if (name.endsWith('.tsx')) files.push(`${root}/${name.replaceAll('\\', '/')}`);
    }
  }
  for (const file of files) {
    if (file === 'components/ui/Modal.tsx') continue;
    const source = read(file);
    if (!source.includes('guardUnsavedChanges')) continue;
    for (const [start, end] of guardedModalRegions(source)) {
      const region = source.slice(start, end);
      for (const match of region.matchAll(/<button\b/g)) {
        const tagEnd = jsxTagEnd(region, match.index + match[0].length);
        const closeIndex = region.indexOf('</button>', tagEnd);
        if (closeIndex < 0) continue;
        const label = region.slice(tagEnd + 1, closeIndex)
          .replace(/<[^>]+>/g, ' ')
          .replace(/\{[^}]*\}/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (!['Fechar', 'Cancelar', 'Concluir'].includes(label)) continue;
        const openTag = region.slice(match.index, tagEnd + 1);
        if (/requestClose|requestPayClose/.test(openTag)) continue;
        const allowed = internalStepCancels.find(
          entry => entry.file === file && openTag.includes(entry.onClick),
        );
        if (allowed) { matchedAllowlist.add(`${file}:${allowed.onClick}`); continue; }
        const line = source.slice(0, start + match.index).split('\n').length;
        bypasses.push(`${file}:${line} botão "${label}" fecha sem guarda: ${openTag.slice(0, 120)}`);
      }
    }
  }
  assert.deepEqual(bypasses, [], bypasses.join('\n'));
  // Allowlist sem entrada morta: cada exceção precisa continuar existindo.
  assert.equal(matchedAllowlist.size, internalStepCancels.length);
  // Os três bypasses da revisão + Concluir do PIX usam o botão guardado.
  for (const file of [
    'features/agreements/components/RenegotiationModal.tsx',
    'components/wallet/CardInvoiceStatement.tsx',
    'components/wallet/RecurringObligationsPanel.tsx',
    'components/modals/PixDepositModal.tsx',
  ]) {
    assert.match(read(file), /<GuardedCloseButton/, file);
  }
});

test('troca de aba não descarta o preenchido (Transferir/Movimentar e Receber valor)', () => {
  const movement = read('components/wallet/AccountMovementModal.tsx');
  const changeTab = movement.match(/const changeTab = \(next: Tab\) => \{[^}]*\}/)?.[0] || '';
  assert.ok(changeTab, 'changeTab localizado');
  assert.doesNotMatch(changeTab, /setAmount\(''\)|setDescription\(''\)/);
  const income = read('features/wallet/components/QuickIncomeModal.tsx');
  // Duas abas montadas (oculta preserva estado) e fotografia sem reset,
  // para fechar sujo continuar pedindo confirmação após trocar de aba.
  assert.match(income, /mode==='COMMON' \? undefined : 'hidden'/);
  assert.match(income, /mode==='CLIENT' \? undefined : 'hidden'/);
  assert.doesNotMatch(income, /guardResetKey/);
});

test('salvando bloqueia fechar: busy nos formulários guardados', () => {
  assert.match(read('components/modals/PixDepositModal.tsx'), /guardUnsavedChanges busy=\{loading\}/);
  assert.match(read('components/wallet/AccountPendingOperations.tsx'), /guardUnsavedChanges busy=\{busy\}/);
  assert.match(read('components/wallet/CardInitialBalancesModal.tsx'), /busy=\{saving\}/);
});

test('confirmação prende o foco nas duas opções (Tab)', () => {
  const guard = read('components/ui/unsavedChangesGuard.tsx');
  assert.match(guard, /event\.key !== 'Tab'/);
  assert.match(guard, /discardButton\.current/);
});
