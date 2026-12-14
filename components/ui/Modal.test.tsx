import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { Modal } from './Modal';
import { LoanFormActions } from '../forms/LoanFormActions';

test('cartão mantém conteúdo e ação externa ligada ao formulário', () => {
  const html = renderToStaticMarkup(<Modal onClose={() => {}} title="Cadastro" size="xl" footer={<LoanFormActions formId="contract" isSubmitting={false} isEditing={false} />}><form id="contract"><input required name="client" /></form></Modal>);
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /data-dialog-body/);
  assert.match(html, /form="contract" type="submit"/);
  assert.equal((html.match(/Emitir Contrato/g) || []).length, 1);
  assert.match(html, /Cancelar/);
});

test('ocupado bloqueia edição e cancelamento sem remover dados', () => {
  const html = renderToStaticMarkup(<Modal onClose={() => {}} title="Pagamento" busy><input defaultValue="125,00" /></Modal>);
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /fieldset disabled=""/);
  assert.match(html, /value="125,00"/);
  assert.match(html, /button type="button" disabled=""/);
});

test('toda janela de subpágina é suspensa com margem, safe-area e rolagem interna', () => {
  const defaultHtml = renderToStaticMarkup(<Modal onClose={() => {}} title="Padrão"><div>Conteúdo</div></Modal>);
  const walletHtml = renderToStaticMarkup(<Modal variant="wallet" onClose={() => {}} title="Carteira" footer={<button type="submit">Confirmar</button>}><div>Conteúdo</div></Modal>);
  for (const html of [defaultHtml, walletHtml]) {
    assert.match(html, /p-3/);
    assert.match(html, /safe-area-inset-top/);
    assert.match(html, /safe-area-inset-bottom/);
    assert.match(html, /rounded-2xl/);
    assert.match(html, /data-dialog-body/);
    assert.doesNotMatch(html, /h-full border-0/);
  }
  assert.match(walletHtml, /Confirmar/);
  assert.match(walletHtml, /Cancelar/);
});

test('cabeçalho padronizado: ícone redondo com animação de abertura', () => {
  const html = renderToStaticMarkup(<Modal onClose={() => {}} title="Recebimento" icon={<span>ícone</span>}><div>Conteúdo</div></Modal>);
  assert.match(html, /rounded-full/);
  assert.match(html, /cf-icon-header-in/);
  assert.match(html, /data-cf-icon-active="true"/);
});
