import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Classe de erro 26/12/2026: com o teclado aberto, Cancelar/Confirmar da
// janela de arquivamento ficavam cortados atrás do teclado e o Confirmar
// apagado não dizia o que faltava. Padrão travado: ação principal no
// rodapé fixo da janela (acima do teclado) + motivo visível junto dela.
const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');

test('janela compartilhada segue a área visível e o rodapé é fixo', () => {
  const modal = read('../../components/ui/Modal.tsx');
  assert.match(modal, /visualViewport\?\.addEventListener\('resize'/);
  assert.match(modal, /visualViewport\?\.addEventListener\('scroll'/);
  assert.match(modal, /data-dialog-body/);
  assert.match(modal, /overflow-y-auto overscroll-contain/);
  assert.match(modal, /<footer className=\{`grid min-w-0 shrink-0/);
  assert.match(modal, /safe-area-inset-bottom/);
  assert.match(modal, /export const ModalDisabledReason/);
  assert.match(modal, /data-modal-disabled-reason/);
});

test('arquivamento: confirmar no rodapé, motivo do bloqueio visível no campo e no botão', () => {
  const wrapper = read('../../components/modals/wrappers/SystemModalsWrapper.tsx');
  assert.match(wrapper, /title="Confirmação" busy=\{!!ui\.isSaving\} footerMode="custom"/);
  assert.match(wrapper, /ModalDisabledReason reason=\{archiveError/);
  assert.match(wrapper, /error=\{archiveError\}/);
  const fields = read('../../components/contracts/ArchiveReasonFields.tsx');
  assert.match(fields, /obrigatória, mínimo 10 caracteres/);
  assert.match(fields, /archive-note-error/);
  assert.match(fields, /aria-invalid=\{Boolean\(reason && error\)\}/);
  // Sem duplicata morta da janela de confirmação.
  assert.doesNotMatch(read('../../components/modals/ModalWrappers.tsx'), /ConfirmationModalWrapper/);
});

test('folhas irmãs com campo de texto: ação no rodapé fixo e motivo visível', () => {
  const cases = [
    ['../../features/profile/components/ProfileDangerModals.tsx', /Digite sua senha para liberar/, /marque que você compreende/],
    ['../../components/modals/MasterEditUserModal.tsx', /footerMode="custom"/, /Para salvar:/],
    ['../../components/modals/MessageHubModal.tsx', /Escreva pelo menos 10 caracteres/, /Sem parcela em aberto/],
    ['../../components/modals/PixDepositModal.tsx', /Informe um valor maior que zero para gerar o PIX/, /footerMode="custom"/],
    ['../../components/modals/InstallmentPixModal.tsx', /Informe uma chave Pix válida/, /footerMode="custom"/],
    ['../../features/agreements/components/AgreementReceiptDestinationDialog.tsx', /Selecione a conta ou a fonte/, /footerMode="custom"/],
    ['../../features/agreements/components/AgreementView.tsx', /Selecione o destino do recebimento/, /Informe um valor maior que zero/],
    ['../../components/cards/components/ExtraTermModal.tsx', /Informe a data do prazo extra/, /ModalDisabledReason/],
    ['../../features/wallet/pages/WalletIntegrationsPage.tsx', /Informe um nome para a conexão/, /ModalDisabledReason/],
    ['../../features/wallet/pages/WalletCardsPage.tsx', /Informe a data do fechamento/, /footerMode="custom"/],
    ['../../components/wallet/CardInvoiceStatement.tsx', /advance-installments-form/, /footerMode="custom"/],
  ];
  for (const [file, ...patterns] of cases) {
    const source = read(file);
    for (const pattern of patterns) assert.match(source, pattern, file);
  }
});

test('folhas próprias: corpo rola, rodapé fixo acima do teclado', () => {
  const expense = read('../../components/wallet/ExpenseEditModal.tsx');
  assert.match(expense, /flex max-h-full w-full flex-col overflow-hidden/);
  assert.match(expense, /<footer className="grid shrink-0/);
  assert.match(expense, /Informe a descrição para salvar/);
  const override = read('../../components/wallet/InvoiceOverrideModal.tsx');
  assert.match(override, /flex max-h-full w-full flex-col overflow-hidden/);
  assert.match(override, /<footer className="shrink-0 border-t/);
  const reminder = read('../../features/reminders/components/ReminderFormModal.tsx');
  assert.match(reminder, /role="dialog" aria-modal="true"/);
  assert.match(reminder, /flex max-h-full w-full max-w-xl flex-col/);
  assert.match(reminder, /data-modal-disabled-reason/);
  const terms = read('../../features/auth/TermsAcceptanceModal.tsx');
  assert.match(terms, /flex max-h-full w-full max-w-xl flex-col/);
  assert.match(terms, /Marque o aceite dos termos/);
  const legal = read('../../features/legal/components/ClientLegalDocumentsPanel.tsx');
  assert.match(legal, /role="dialog" aria-modal="true" aria-label="Editar minuta"/);
  assert.match(legal, /<footer className="shrink-0 border-t/);
  const sign = read('../../features/legal/components/LegalDocumentViewer.tsx');
  assert.match(sign, /Marque a declaração de concordância/);
  const pix = read('../../components/wallet/WalletPixCharge.tsx');
  assert.match(pix, /sticky bottom-3/);
  const statement = read('../../components/wallet/WalletStatementImport.tsx');
  assert.match(statement, /Selecione pelo menos um lançamento/);
  assert.match(statement, /sticky -bottom-5/);
});
