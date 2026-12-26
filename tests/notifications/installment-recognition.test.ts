import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accountInstitutionLabel, cardInstitutionLabel, installmentHintLabel,
  parseInstallmentText, resolveInstallmentAmounts,
} from '../../features/wallet/domain/installmentRecognition';
import {
  collectExistingWalletEntries, findBankNoticeDuplicate,
} from '../../features/wallet/domain/bankNoticeDuplicates';
import { resolveCardInstallmentPlan } from '../../features/wallet/utils/cardInstallmentPlan';

// Todos os nomes, bancos e valores são fictícios.

test('parcela explícita: número, total e valor da parcela', () => {
  const hint = parseInstallmentText('Compra aprovada parcela 2 de 10', 'notice');
  assert.deepEqual(hint, {
    number: 2, total: 10, amountKind: 'PER_INSTALLMENT', ambiguous: false, reason: '',
  });
  assert.equal(parseInstallmentText('LOJA EXEMPLO PARC 3/5', 'statement')?.number, 3);
  assert.equal(parseInstallmentText('parc. 3/5', 'manual')?.total, 5);
});

test('total-only: "em 10x" é total; "10x de R$" é parcela', () => {
  assert.equal(parseInstallmentText('Compra em 10x aprovada', 'notice')?.amountKind, 'TOTAL');
  assert.equal(parseInstallmentText('parcelado em 12 vezes', 'notice')?.total, 12);
  const per = parseInstallmentText('10x de R$ 100,00', 'notice');
  assert.equal(per?.amountKind, 'PER_INSTALLMENT');
  assert.equal(per?.number, 1);
});

test('ambíguo sinaliza e nunca chuta: "2/10" solto e "10x" solto', () => {
  const bare = parseInstallmentText('LOJA EXEMPLO 2/10', 'notice');
  assert.equal(bare?.ambiguous, true);
  assert.equal(bare?.amountKind, 'AMBIGUOUS');
  assert.match(bare?.reason || '', /confira/);
  assert.equal(parseInstallmentText('LOJA EXEMPLO 10x', 'manual')?.ambiguous, true);
  // Em extrato de fatura, "2/10" é a parcela da linha.
  assert.equal(parseInstallmentText('LOJA EXEMPLO 2/10', 'statement')?.ambiguous, false);
});

test('data não vira parcela e padrão inválido é ignorado', () => {
  assert.equal(parseInstallmentText('Compra em 02/10/2026', 'notice'), null);
  assert.equal(parseInstallmentText('parcela 11 de 10', 'notice'), null);
  assert.equal(parseInstallmentText('parcela 1 de 60', 'notice'), null);
  assert.equal(parseInstallmentText('Compra à vista', 'notice'), null);
  assert.equal(parseInstallmentText('', 'notice'), null);
});

test('dois padrões distintos no mesmo texto: ambíguo', () => {
  const hint = parseInstallmentText('parcela 2 de 10, antes em 12x', 'notice');
  assert.equal(hint?.ambiguous, true);
});

test('derivação em centavos: parcela, total e restante vinculado', () => {
  const per = resolveInstallmentAmounts(10000, { number: 2, total: 10 }, 'PER_INSTALLMENT');
  assert.deepEqual(per, {
    perInstallmentCents: 10000, totalCents: 100000, remaining: 9, remainingCents: 90000,
  });
  const total = resolveInstallmentAmounts(100000, { number: 1, total: 10 }, 'TOTAL');
  assert.equal(total.perInstallmentCents, 10000);
  assert.equal(total.remainingCents, 100000);
});

test('plano da despesa: uma compra só, restantes vinculadas, sem repetir total', () => {
  const plan = resolveCardInstallmentPlan({
    inputAmount: 100, amountMode: 'INSTALLMENT', startInstallment: 2, totalInstallments: 10,
  });
  assert.equal(plan.remainingInstallments, 9);
  assert.equal(plan.remainingTotalAmount, 900);
  assert.equal(plan.originalTotalAmount, 1000);
  assert.equal(plan.notesTag, '[PARC_INICIAL:2/10]');
});

test('rótulo da parcela no radar/histórico', () => {
  assert.equal(installmentHintLabel({ number: 2, total: 10, ambiguous: false }), 'Parcela 2/10');
  assert.equal(installmentHintLabel({ number: 2, total: 10, ambiguous: true }), 'Parcela 2/10? confira');
  assert.equal(installmentHintLabel(null), null);
});

test('instituição da conta e do cartão para exibição', () => {
  assert.equal(
    accountInstitutionLabel({ nickname: 'Conta principal', bank_name: 'Banco Exemplo', institution_key: null }),
    'Banco Exemplo · Conta principal');
  assert.equal(
    accountInstitutionLabel({ nickname: 'Bradesco PM', bank_name: 'Bradesco', institution_key: 'bradesco' }),
    'Bradesco PM');
  assert.equal(
    accountInstitutionLabel({ nickname: 'Dinheiro', account_type: 'CASH' }),
    'Carteira física');
  assert.equal(
    cardInstitutionLabel({ nickname: 'Cartão Exemplo', issuer: 'Banco Exemplo', last_four: '0000' }),
    'Banco Exemplo · Cartão Exemplo •••• 0000');
  assert.equal(cardInstitutionLabel(null), null);
});

test('duplicidade: aviso da parcela casa com a compra já lançada pelo total restante', () => {
  const at = Date.UTC(2026, 11, 25, 15);
  const entries = collectExistingWalletEntries({
    accounts: [],
    cards: [{
      id: 'card-a', nickname: 'Cartão Exemplo', issuer: 'Banco Exemplo',
      institution_key: 'banco-exemplo', last_four: '0000',
    } as never],
    expenses: [{
      id: 'exp-a', description: 'Loja Exemplo', amount: 900, installment_count: 9,
      expense_date: '2026-12-25', created_at: new Date(at).toISOString(),
      card_id: 'card-a', account_id: null, status: 'PENDING',
      notes: '[PARC_INICIAL:2/10]',
    } as never],
    accountOperations: [],
  });
  const match = findBankNoticeDuplicate({
    institution: 'Banco Exemplo', cents: 10000, at, mode: 'CARD', direction: 'OUT',
    cardLastFour: '0000', merchant: 'Loja Exemplo',
    installmentNumber: 2, installmentTotal: 10, installmentAmountKind: 'PER_INSTALLMENT',
  }, entries);
  assert.ok(match);
  assert.match(match.reasons.join(','), /parcela/);
});

test('ordinal em extrato; "em 10x" em fatura é ambíguo (sem parcela atual)', () => {
  assert.equal(parseInstallmentText('LOJA EXEMPLO 2ª de 10', 'statement')?.number, 2);
  assert.equal(parseInstallmentText('LOJA EXEMPLO em 10x', 'statement')?.ambiguous, true);
  assert.equal(parseInstallmentText('LOJA EXEMPLO 10x de R$ 100,00', 'statement')?.ambiguous, true);
  assert.equal(parseInstallmentText('Compra em 10x', 'notice')?.amountKind, 'TOTAL');
});

test('duplicidade: parcela do mês seguinte casa com a compra já lançada', () => {
  const purchaseAt = Date.UTC(2026, 10, 25, 15);
  const entries = collectExistingWalletEntries({
    accounts: [],
    cards: [{
      id: 'card-a', nickname: 'Cartão Exemplo', issuer: 'Banco Exemplo',
      institution_key: 'banco-exemplo', last_four: '0000',
    } as never],
    expenses: [{
      id: 'exp-a', description: 'Loja Exemplo', amount: 900, installment_count: 9,
      expense_date: '2026-11-25', created_at: new Date(purchaseAt).toISOString(),
      card_id: 'card-a', account_id: null, status: 'PENDING',
      notes: '[PARC_INICIAL:2/10]',
    } as never],
    accountOperations: [],
  });
  const match = findBankNoticeDuplicate({
    institution: 'Banco Exemplo', cents: 10000, at: Date.UTC(2026, 11, 25, 15),
    mode: 'CARD', direction: 'OUT', cardLastFour: '0000', merchant: 'Loja Exemplo',
    installmentNumber: 3, installmentTotal: 10, installmentAmountKind: 'PER_INSTALLMENT',
  }, entries);
  assert.ok(match);
  assert.match(match.reasons.join(','), /mesma compra/);
});

test('centavos exatos no meio do caminho (base truncada, resto na última)', () => {
  const derived = resolveInstallmentAmounts(10000, { number: 2, total: 3 }, 'TOTAL');
  assert.equal(derived.perInstallmentCents, 3333);
  assert.equal(derived.remainingCents, 6667);
  const plan = resolveCardInstallmentPlan({
    inputAmount: 100, amountMode: 'TOTAL', startInstallment: 2, totalInstallments: 3,
  });
  assert.equal(plan.remainingTotalAmount, 66.67);
});

test('conflito explícito × padrão nu distinto é ambíguo; mesmo par não', () => {
  assert.equal(parseInstallmentText('parcela 2/10 loja 3/12', 'statement')?.ambiguous, true);
  assert.equal(parseInstallmentText('parcela 2/10 loja 2/10', 'statement')?.ambiguous, false);
  assert.equal(parseInstallmentText('parcela 2 de 10 em 12x', 'notice')?.ambiguous, true);
});

test('duplicidade: última parcela restante casa em outro dia', () => {
  const entries = collectExistingWalletEntries({
    accounts: [],
    cards: [{
      id: 'card-a', nickname: 'Cartão Exemplo', issuer: 'Banco Exemplo',
      institution_key: 'banco-exemplo', last_four: '0000',
    } as never],
    expenses: [{
      id: 'exp-a', description: 'Loja Exemplo', amount: 100, installment_count: 1,
      expense_date: '2026-03-25', created_at: new Date(Date.UTC(2026, 2, 25, 15)).toISOString(),
      card_id: 'card-a', account_id: null, status: 'PENDING',
      notes: '[PARC_INICIAL:10/10]',
    } as never],
    accountOperations: [],
  });
  const match = findBankNoticeDuplicate({
    institution: 'Banco Exemplo', cents: 10000, at: Date.UTC(2026, 2, 28, 15),
    mode: 'CARD', direction: 'OUT', cardLastFour: '0000', merchant: 'Loja Exemplo',
    installmentNumber: 10, installmentTotal: 10, installmentAmountKind: 'PER_INSTALLMENT',
  }, entries);
  assert.ok(match);
});
