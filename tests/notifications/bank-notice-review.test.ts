import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bankNoticeAutoSheetEnabledKey, bankNoticeCanReview, flipBankNoticeDirection,
  normalizeBankNoticeStatus, parseBankNoticeAutoSheetEnabled, recentBankNotices,
  suggestClientByPayer, suggestInvoicePayment,
} from '../../features/wallet/domain/bankNoticeReview';

// Todos os nomes, bancos e valores são fictícios.
const cards = [
  { id: 'card-a', nickname: 'Cartão Exemplo', issuer: 'Banco Exemplo', institution_key: 'banco-exemplo', last_four: '0000', status: 'ACTIVE' },
  { id: 'card-b', nickname: 'Outro Cartão', issuer: 'Banco Distinto', institution_key: 'banco-distinto', last_four: '1111', status: 'ACTIVE' },
];
const cycles = [
  { cardId: 'card-a', dueMonth: '2027-01-01', amountCents: 123456 },
  { cardId: 'card-a', dueMonth: '2027-02-01', amountCents: 50000 },
  { cardId: 'card-b', dueMonth: '2027-01-01', amountCents: 123456 },
];
const notice = (over: Record<string, unknown> = {}) => ({
  institution: 'Banco Exemplo', cents: 123456, at: Date.UTC(2026, 11, 23, 12),
  mode: 'ACCOUNT' as const, direction: 'OUT' as const, ...over,
});

test('1. saída com valor exato da fatura do mesmo banco classifica pagamento de fatura', () => {
  const suggestion = suggestInvoicePayment(notice(), cards, cycles);
  assert.equal(suggestion.classified, true);
  assert.equal(suggestion.reason, 'exact-amount');
  assert.equal(suggestion.cardId, 'card-a');
  assert.equal(suggestion.dueMonth, '2027-01-01');
  assert.equal(suggestion.aboveInvoice, false);
});

test('1. valor igual em fatura de outro banco não classifica', () => {
  const suggestion = suggestInvoicePayment(
    notice({ institution: 'Banco Sem Cartão' }), cards, cycles);
  assert.equal(suggestion.classified, false);
});

test('1. texto de fatura com valor divergente classifica p/ baixa parcial', () => {
  const suggestion = suggestInvoicePayment(
    notice({ cents: 60000, invoiceHint: true }), cards, cycles);
  assert.equal(suggestion.classified, true);
  assert.equal(suggestion.reason, 'invoice-text');
  assert.equal(suggestion.cardId, 'card-a');
  assert.equal(suggestion.dueMonth, '2027-01-01');
  assert.equal(suggestion.aboveInvoice, false);
});

test('1. valor acima da fatura gera aviso; recebimento nunca é fatura', () => {
  const above = suggestInvoicePayment(
    notice({ cents: 200000, invoiceHint: true }), cards, cycles);
  assert.equal(above.aboveInvoice, true);
  assert.equal(suggestInvoicePayment(
    notice({ direction: 'IN', invoiceHint: true }), cards, cycles).classified, false);
});

test('1. duas faturas do mesmo banco com mesmo valor: ambíguo, pré-seleciona a mais antiga', () => {
  const suggestion = suggestInvoicePayment(notice(), cards, [
    ...cycles, { cardId: 'card-a', dueMonth: '2026-12-01', amountCents: 123456 },
  ]);
  assert.equal(suggestion.ambiguous, true);
  assert.equal(suggestion.dueMonth, '2026-12-01');
});

test('2. inverter direção troca recebimento e pagamento sem perder valor', () => {
  const flipped = flipBankNoticeDirection(notice({ direction: 'IN', mode: 'CARD' }));
  assert.equal(flipped.direction, 'OUT');
  assert.equal(flipped.mode, 'ACCOUNT');
  assert.equal(flipped.cents, 123456);
  assert.equal(flipBankNoticeDirection(flipped).direction, 'IN');
});

test('4. folha automática só itens dos últimos 7 dias e padrão ligada', () => {
  const now = Date.UTC(2026, 11, 23, 12);
  const items = [
    { id: 'hoje', at: now - 3_600_000 },
    { id: 'seis-dias', at: now - 6 * 86_400_000 },
    { id: 'oito-dias', at: now - 8 * 86_400_000 },
  ];
  assert.deepEqual(recentBankNotices(items, now).map(i => i.id), ['hoje', 'seis-dias']);
  assert.equal(parseBankNoticeAutoSheetEnabled(null), true);
  assert.equal(parseBankNoticeAutoSheetEnabled('1'), true);
  assert.equal(parseBankNoticeAutoSheetEnabled('0'), false);
  assert.notEqual(bankNoticeAutoSheetEnabledKey('u1'), bankNoticeAutoSheetEnabledKey('u2'));
});

test('5. pagador pré-sugere cliente único; ambíguo ou parcial não pré-seleciona', () => {
  const clients = [
    { id: 'c1', name: 'Cliente Exemplo da Silva' },
    { id: 'c2', name: 'Cliente Exemplo Souza' },
    { id: 'c3', name: 'Outra Pessoa Fictícia' },
  ];
  assert.equal(suggestClientByPayer('CLIENTE EXEMPLO DA SILVA', clients).clientId, 'c1');
  assert.equal(suggestClientByPayer('Outra Pessoa', clients).clientId, 'c3');
  const ambiguous = suggestClientByPayer('Cliente Exemplo', clients);
  assert.equal(ambiguous.clientId, null);
  assert.equal(ambiguous.candidateIds.length, 2);
  assert.equal(suggestClientByPayer('Cliente', clients).clientId, null);
  assert.equal(suggestClientByPayer(null, clients).clientId, null);
});

test('6. estados do histórico: confirmada/vinculada não reoferece, ignorada pode lançar depois', () => {
  assert.equal(normalizeBankNoticeStatus('CONFIRMED'), 'CONFIRMED');
  assert.equal(normalizeBankNoticeStatus('lixo'), 'PENDING');
  assert.equal(bankNoticeCanReview('PENDING'), true);
  assert.equal(bankNoticeCanReview('IGNORED'), true);
  assert.equal(bankNoticeCanReview('CONFIRMED'), false);
  assert.equal(bankNoticeCanReview('LINKED'), false);
});
