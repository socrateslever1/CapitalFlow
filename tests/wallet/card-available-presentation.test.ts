import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getCardAvailablePresentation, formatCardAvailableOrigin, getInvoiceAdditionsSinceReferenceCents } from '../../features/wallet/domain/cardAvailablePresentation';

const card = { id: 'card-1', credit_limit: 8177, used_limit: 7899.10 };

test('referência bancária mais recente tem precedência sobre o cálculo, sem mascará-lo', () => {
  const facts = [
    {card_id:'card-1',due_month:'2026-12-01',available_limit:151.01,updated_at:'2026-11-19T22:00:00Z'},
    {card_id:'card-1',due_month:'2027-01-01',available_limit:277.90,updated_at:'2026-11-18T22:00:00Z'},
    {card_id:'another',due_month:'2026-12-01',available_limit:1,updated_at:'2026-11-22T22:00:00Z'},
    {card_id:'card-1',due_month:'2026-11-01',available_limit:null,updated_at:'2026-11-22T22:00:00Z'},
  ];
  const result=getCardAvailablePresentation(card,facts);
  assert.equal(result.origin,'BANK');
  assert.equal(result.amount,151.01);
  assert.equal(result.estimatedAmount,277.90);
  assert.equal(formatCardAvailableOrigin(result.bankReference),'Disponível · banco 19/11');
});

test('sem referência válida, apresentar explicitamente valor estimado',()=>{
  const estimate=getCardAvailablePresentation(card,[{
    card_id:'card-1',available_limit:-10,updated_at:'2026-11-22T00:00:00Z',
  }]);
  assert.equal(estimate.origin,'ESTIMATED');
  assert.equal(estimate.amount,277.90);
  assert.equal(formatCardAvailableOrigin(estimate.bankReference),'Disponível (estimado)');
});

test('zero do banco é um número real, não ausência',()=>{
  assert.equal(getCardAvailablePresentation(card,[{
    card_id:'card-1',available_limit:0,updated_at:'2026-11-22T00:00:00Z',
  }]).amount,0);
});

test('invoice difference subtracts payments confirmed after the bank reference', () => {
  const input = {
    cardId: 'card-1', dueMonth: '2026-12-01', referenceUpdatedAt: '2026-11-19T22:00:00Z',
    expenses: [{
      id: 'expense-1', card_id: 'card-1', status: 'PENDING', entry_type: 'PURCHASE' as const,
      is_invoice_credit: false, expense_date: '2026-11-20', created_at: '2026-11-20T12:00:00Z',
      invoice_due_month: '2026-12-01',
    }],
    installments: [{ expense_id: 'expense-1', due_month: '2026-12-01', amount: 100, status: 'PENDING' }],
  };
  const payment = { card_id: 'card-1', due_month: '2026-12-01', amount: 50, created_at: '2026-11-21T12:00:00Z' };
  assert.equal(getInvoiceAdditionsSinceReferenceCents({ ...input, payments: [payment] }), 5000);
  assert.equal(getInvoiceAdditionsSinceReferenceCents({ ...input, payments: [{ ...payment, amount: 100 }] }), 0);
  assert.equal(getInvoiceAdditionsSinceReferenceCents({
    ...input, payments: [{ ...payment, created_at: '2026-11-19T21:00:00Z' }],
  }), 10000);
});

const paymentCard = { id: 'example-card', credit_limit: 5000, used_limit: 3000.25 };
const oldFact = { card_id: paymentCard.id, available_limit: 600, due_month: '2026-10-01', updated_at: '2026-10-04T12:00:00Z' };
const laterPurchase = { card_id: paymentCard.id, amount: 700, status: 'PENDING', entry_type: 'PURCHASE' as const, expense_date: '2026-10-05', created_at: '2026-10-05T12:00:00Z' };
const laterPayment = { card_id: paymentCard.id, amount: 1000, created_at: '2026-10-06T12:00:00Z' };

test('pagamento posterior torna a referência antiga histórica e usa limite atual estimado pelos lançamentos', () => {
  const result = getCardAvailablePresentation(paymentCard, [oldFact], {
    expenses: [laterPurchase], invoicePayments: [laterPayment],
  });
  assert.equal(result.amount, 1999.75);
  assert.equal(result.origin, 'ESTIMATED');
  assert.equal(result.bankReference, null);
  assert.deepEqual(result.staleBankReference, oldFact);
  assert.equal(formatCardAvailableOrigin(result.bankReference), 'Disponível (estimado)');
});

test('pagamento anterior, inválido, revertido ou de outro cartão não invalida a referência', () => {
  for (const invoicePayment of [
    { ...laterPayment, created_at: oldFact.updated_at },
    { ...laterPayment, created_at: 'invalid' },
    { ...laterPayment, amount: 0 },
    { ...laterPayment, amount: -10 },
    { ...laterPayment, reversed_at: '2026-10-07T12:00:00Z' },
    { ...laterPayment, card_id: 'another' },
  ]) {
    const result = getCardAvailablePresentation(paymentCard, [oldFact], {invoicePayments: [invoicePayment]});
    assert.equal(result.amount, 600);
    assert.equal(result.origin, 'BANK');
    assert.equal(result.staleBankReference, null);
  }
});

test('nova confirmação do banco com disponível zero prevalece sobre o estimado, mesmo após pagamento', () => {
  const fresh = {...oldFact, available_limit: 0, updated_at: '2026-10-07T12:00:00Z'};
  const result = getCardAvailablePresentation(paymentCard, [oldFact, fresh], {invoicePayments: [laterPayment]});
  assert.equal(result.amount, 0);
  assert.equal(result.origin, 'BANK');
  assert.deepEqual(result.bankReference, fresh);
  assert.equal(result.estimatedAmount, 1999.75);
});

test('compra expressamente fora do limite não consome a referência bancária', () => {
  const result = getCardAvailablePresentation(paymentCard, [oldFact], {
    expenses: [{ ...laterPurchase, affects_limit: false }],
  });
  assert.equal(result.amount, 600);
  assert.equal(result.usageSinceReference, 0);
});
