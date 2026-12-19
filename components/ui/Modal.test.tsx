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
  assert.doesNotMatch(html, />Cancelar</);
});

test('ocupado bloqueia edição e cancelamento sem remover dados', () => {
  const html = renderToStaticMarkup(<Modal onClose={() => {}} title="Pagamento" busy><input defaultValue="125,00" /></Modal>);
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /fieldset disabled=""/);
  assert.match(html, /value="125,00"/);
  assert.match(html, /button type="button" disabled=""/);
});

test('janela suspensa é o padrão; tela inteira exige opção explícita', () => {
  const defaultHtml = renderToStaticMarkup(<Modal onClose={() => {}} title="Padrão"><div>Conteúdo</div></Modal>);
  const walletHtml = renderToStaticMarkup(<Modal variant="wallet" onClose={() => {}} title="Carteira" footer={<button type="submit">Confirmar</button>}><div>Conteúdo</div></Modal>);
  assert.match(defaultHtml, /data-modal-variant="wallet"/);
  assert.match(defaultHtml, /rounded-2xl/);
  assert.match(defaultHtml, /page-header-icon cf-icon-header-in/);
  assert.match(defaultHtml, /rounded-full/);
  assert.doesNotMatch(defaultHtml, /<footer/);
  const fullscreen = renderToStaticMarkup(<Modal variant="fullscreen" onClose={() => {}} title="Documento"><div>Conteúdo</div></Modal>);
  assert.match(fullscreen, /data-modal-variant="fullscreen"/);
  assert.match(fullscreen, /h-full border-0/);
  assert.match(walletHtml, /data-modal-variant="wallet"/);
  assert.match(walletHtml, /p-3/);
  assert.match(walletHtml, /safe-area-inset-top/);
  assert.match(walletHtml, /safe-area-inset-bottom/);
  assert.match(walletHtml, /data-dialog-body/);
  assert.match(walletHtml, /Confirmar/);
  assert.doesNotMatch(walletHtml, />Cancelar</);
  const explicit = renderToStaticMarkup(<Modal onClose={() => {}} title="Confirmação" footerMode="default"><div>Conteúdo</div></Modal>);
  assert.match(explicit, /Cancelar/);
});

test('cabeçalho padronizado: ícone redondo com animação de abertura', () => {
  const html = renderToStaticMarkup(<Modal onClose={() => {}} title="Recebimento" icon={<span>ícone</span>}><div>Conteúdo</div></Modal>);
  assert.match(html, /rounded-full/);
  assert.match(html, /cf-icon-header-in/);
  assert.match(html, /data-cf-icon-active="true"/);
});

test('form footer defaults to a single save; explicit cancellation retains two responsive cells', () => {
  const props = { onClose: () => {}, title: 'Novo cartão', footer: <button type="submit" form="card">Salvar cartão</button> };
  const single = renderToStaticMarkup(<Modal {...props}><form id="card" /></Modal>);
  assert.match(single, /form="card"/);
  assert.equal((single.match(/Salvar cartão/g) || []).length, 1);
  assert.doesNotMatch(single, />Cancelar</);
  const pair = renderToStaticMarkup(<Modal {...props} footerMode="default"><form id="card" /></Modal>);
  assert.match(pair, /sm:grid-cols-2/);
  assert.match(pair, /sm:col-start-1 sm:row-start-1/);
  assert.match(pair, /sm:col-start-2 sm:row-start-1/);
  assert.match(pair, />\s*Cancelar</);
});
