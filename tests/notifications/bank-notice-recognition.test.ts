import assert from 'node:assert/strict';
import test from 'node:test';
import type { CapturedBankNotice } from '../../features/wallet/bankNotificationsBridge';
import {
  bankNoticeDirectionRecognized, bankNoticeKind, bankNoticeKindLabel,
  bankNoticeRecognitionParts, probableBankNoticeCategory,
} from '../../features/wallet/domain/bankNoticeRecognition';
import { suggestInvoicePayment } from '../../features/wallet/domain/bankNoticeReview';

const notice = (over: Partial<CapturedBankNotice>): CapturedBankNotice => ({
  id: 'a'.repeat(64), packageName: 'com.bradesco', institution: 'Bradesco',
  cents: 10000, mode: 'ACCOUNT', direction: 'OUT', at: Date.now(), ...over,
});

test('tipo separa gasto, recebimento, pagamento e aviso de fatura', () => {
  assert.equal(bankNoticeKind(notice({ kind: 'PIX_OUT' })), 'PIX_OUT');
  assert.equal(bankNoticeKindLabel(notice({ kind: 'INVOICE_NOTICE' })), 'Aviso de fatura');
  assert.equal(bankNoticeKindLabel(notice({ kind: 'INVOICE_PAYMENT' })), 'Pagamento de fatura');
  assert.equal(bankNoticeKindLabel(notice({ direction: 'IN', kind: 'SALARY' })), 'Salário/benefício');
  // Fila antiga sem kind deriva dos sinais existentes.
  assert.equal(bankNoticeKind(notice({ invoiceHint: true })), 'INVOICE_PAYMENT');
  assert.equal(bankNoticeKind(notice({ mode: 'CARD' })), 'CARD_PURCHASE');
  assert.equal(bankNoticeKind(notice({ direction: 'IN' })), 'OTHER_IN');
});

test('categoria provável pelo tipo, com motivo, respeitando direção', () => {
  assert.deepEqual(
    probableBankNoticeCategory(notice({ direction: 'IN', kind: 'SALARY' })),
    { category: 'Salário', reason: 'o aviso é de salário/benefício' });
  assert.equal(probableBankNoticeCategory(notice({ kind: 'FEE' }))?.category,
    'Juros e encargos');
  assert.equal(probableBankNoticeCategory(notice({ direction: 'IN', kind: 'REFUND' }))?.category,
    'Reembolso');
  assert.equal(probableBankNoticeCategory(notice({ kind: 'RIDE', institution: 'Uber' }))?.category,
    'Transporte');
});

test('categoria provável pelo estabelecimento usa categoria canônica própria', () => {
  assert.equal(probableBankNoticeCategory(notice({
    kind: 'CARD_PURCHASE', mode: 'CARD', merchant: 'SUPERMERCADO EXEMPLO',
  }))?.category, 'Supermercado');
  assert.equal(probableBankNoticeCategory(notice({
    kind: 'CARD_PURCHASE', mode: 'CARD', merchant: 'DROGARIA EXEMPLO',
  }))?.category, 'Farmácia');
  assert.equal(probableBankNoticeCategory(notice({
    kind: 'CARD_PURCHASE', mode: 'CARD', merchant: 'POSTO EXEMPLO',
  }))?.category, 'Combustível');
  assert.equal(probableBankNoticeCategory(notice({
    kind: 'CARD_PURCHASE', mode: 'CARD', merchant: 'NETFLIX',
  }))?.category, 'Assinaturas');
  // Sem pista nenhuma: null, sem fingir certeza.
  assert.equal(probableBankNoticeCategory(notice({ kind: 'PIX_OUT' })), null);
});

test('resumo do radar nomeia tipo, contraparte, ambiguidade e provável', () => {
  const parts = bankNoticeRecognitionParts(notice({
    kind: 'PIX_OUT', counterparty: 'Maria Exemplo', modeKnown: true,
  }));
  assert.deepEqual(parts, ['Pix enviado', 'para Maria Exemplo']);
  const wallet = bankNoticeRecognitionParts(notice({
    kind: 'CARD_PURCHASE', mode: 'CARD', modeKnown: false,
    institution: 'Samsung Pay', merchant: 'SUPERMERCADO EXEMPLO',
  }));
  assert.ok(wallet.includes('cartão da carteira — banco a conferir'));
  assert.ok(wallet.includes('provável: Supermercado'));
  const incoming = bankNoticeRecognitionParts(notice({
    direction: 'IN', kind: 'PIX_IN', counterparty: 'João Exemplo', modeKnown: true,
  }));
  assert.deepEqual(incoming, ['Pix recebido', 'de João Exemplo']);
});

test('aviso de fatura abre na classificação Fatura sem ser pagamento', () => {
  const cards = [{
    id: 'card-1', nickname: 'Cartão Exemplo', issuer: 'Bradesco',
    institution_key: null, last_four: '1234', status: 'ACTIVE', account_id: null,
  }];
  const cycles = [{ cardId: 'card-1', dueMonth: '2027-01', amountCents: 50000 }];
  const suggestion = suggestInvoicePayment(
    notice({ cents: 50000, invoiceNotice: true, mode: 'CARD' }), cards, cycles);
  assert.equal(suggestion.classified, true);
  assert.equal(suggestion.cardId, 'card-1');
  const noticeOnly = suggestInvoicePayment(
    notice({ cents: 49900, invoiceNotice: true, mode: 'CARD' }), cards, cycles);
  assert.equal(noticeOnly.classified, true);
  assert.equal(noticeOnly.reason, 'invoice-notice');
  // Gasto comum sem pista de fatura continua despesa.
  assert.equal(suggestInvoicePayment(notice({ cents: 49900 }), cards, cycles).classified, false);
});

test('direção reconhecida dispensa alternador; genérica/sem tipo mantém', () => {
  assert.equal(bankNoticeDirectionRecognized(notice({ kind: 'PIX_IN', direction: 'IN' })), true);
  assert.equal(bankNoticeDirectionRecognized(notice({ kind: 'CARD_PURCHASE' })), true);
  assert.equal(bankNoticeDirectionRecognized(notice({ kind: 'BOLETO' })), true);
  assert.equal(bankNoticeDirectionRecognized(notice({ invoiceHint: true })), true);
  assert.equal(bankNoticeDirectionRecognized(notice({ kind: 'OTHER_IN', direction: 'IN' })), false);
  assert.equal(bankNoticeDirectionRecognized(notice({ kind: 'OTHER_OUT' })), false);
  assert.equal(bankNoticeDirectionRecognized(notice({})), false);
});

test('categoria sem pista cai na neutra Outros, sem bloquear (item 4)', () => {
  // A conferência pré-seleciona provável ou 'Outros'/'Outras receitas';
  // sem pista determinística, provável é null e a neutra assume.
  assert.equal(probableBankNoticeCategory(notice({ kind: 'CARD_PURCHASE', merchant: 'XYZ 123' })), null);
});
