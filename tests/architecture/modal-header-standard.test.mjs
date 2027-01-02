import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Padrão pedido pelo Sócrates (14/12/2026): cabeçalho único com ícone
// redondo animado ao abrir e janela de subpágina sempre suspensa.
const modal = readFileSync(new URL('../../components/ui/Modal.tsx', import.meta.url), 'utf8');
const pageHeader = readFileSync(new URL('../../components/ui/PageHeader.tsx', import.meta.url), 'utf8');

test('janela de subpágina é suspensa por padrão; tela cheia só explícita (captura/documentos)', () => {
  assert.match(modal, /variant = 'wallet'/);
  assert.match(modal, /variant !== 'fullscreen'/);
  assert.match(modal, /items-center justify-center p-3/);
  assert.match(modal, /safe-area-inset-top/);
  assert.match(modal, /rounded-2xl border/);
  // Fullscreen existe apenas como exceção declarada, nunca como padrão.
  assert.match(modal, /variant\?: 'default' \| 'wallet' \| 'fullscreen'/);
});

test('cabeçalho padronizado: ícone redondo com animação de abertura', () => {
  // Ícone circular animado vive no HeaderIcon compartilhado (PageHeader),
  // reutilizado pelo Modal — padrão único, sem duplicação.
  assert.match(modal, /<HeaderIcon/);
  assert.match(pageHeader, /rounded-full/);
  assert.match(pageHeader, /cf-icon-header-in/);
  assert.match(pageHeader, /data-cf-icon-active="true"/);
});

test('janelas dos prints têm ícone no cabeçalho', () => {
  const files = [
    '../../components/cards/components/InstallmentGrid.tsx',
    '../../components/modals/MessageHubModal.tsx',
    '../../components/modals/ModalWrappers.tsx',
    '../../features/agreements/components/RenegotiationModal.tsx',
    '../../features/agreements/components/ContractNegotiationModal.tsx',
  ];
  for (const file of files) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.match(source, /icon=\{</, file);
  }
});

test('contrato concentra as modalidades de negociação em uma janela', () => {
  const source = readFileSync(new URL('../../features/agreements/components/ContractNegotiationModal.tsx', import.meta.url), 'utf8');
  assert.match(source, /title="Negociação do contrato"/);
  assert.match(source, /Renegociar dívida/);
  assert.match(source, /Dar prazo extra/);
  assert.match(source, /Receber só o capital/);
  assert.match(source, /Condição de recebimento/);
  assert.match(source, /<Modal/);
});

test('condição não fica como botão solto e ações estreitas não vazam texto', () => {
  const action = readFileSync(new URL('../../components/cards/components/installmentCard/InstallmentCardAction.tsx', import.meta.url), 'utf8');
  assert.match(action, /overflow-hidden whitespace-nowrap/);
  assert.match(action, /flex w-full min-w-0 flex-wrap gap-2/); // sem Pix, 2 ações fecham a largura (sem coluna vazia)
  assert.match(action, /min-w-0 truncate leading-none/);
  assert.doesNotMatch(action, />Condição<\/span>/);
});

test('aviso de atualização é isolado por usuário e identificador', () => {
  const source = readFileSync(new URL('../../components/ReleaseAnnouncement.tsx', import.meta.url), 'utf8');
  assert.match(source, /cf_release_seen:\$\{profileId\}:\$\{ANNOUNCEMENT_ID\}/);
  assert.match(source, /localStorage\.setItem/);
  assert.match(source, /localStorage\.getItem/);
});
