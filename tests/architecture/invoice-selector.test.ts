import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getInvoiceSelectorOptions } from '../../features/wallet/domain/invoiceSelector.ts';
import {
  getCardCreditPosition,
  getPurchaseInvoiceMonth,
  resolveInvoiceCycleState,
} from '../../components/wallet/invoiceStatementDomain.ts';

test('fechada a pagar e atual aberta aparecem lado a lado', () => {
  assert.deepEqual(
    getInvoiceSelectorOptions({ payableMonth: '2027-01-01', payableState: 'CLOSED', openMonth: '2027-02-01' }),
    [
      { key: 'payable', dueMonth: '2027-01-01', label: 'Fechada' },
      { key: 'open', dueMonth: '2027-02-01', label: 'Atual (aberta)' },
    ],
  );
});

test('vencida sem pagar continua em destaque e a aberta a um toque', () => {
  assert.deepEqual(
    getInvoiceSelectorOptions({ payableMonth: '2027-01-01', payableState: 'OVERDUE', openMonth: '2027-02-01' }),
    [
      { key: 'payable', dueMonth: '2027-01-01', label: 'Vencida' },
      { key: 'open', dueMonth: '2027-02-01', label: 'Atual (aberta)' },
    ],
  );
});

test('sem fatura fechada, só a atual aberta', () => {
  assert.deepEqual(
    getInvoiceSelectorOptions({ payableMonth: '2027-02-01', payableState: 'OPEN', openMonth: '2027-02-01' }),
    [{ key: 'open', dueMonth: '2027-02-01', label: 'Atual (aberta)' }],
  );
});

test('regressão: fatura do mês aberta não vira Fechada nem promove o mês seguinte', () => {
  // Janeiro pago/baixado saiu do seletor; fevereiro ainda aberta (fecha no fim
  // de janeiro) e março é só parcela futura. Antes, fevereiro aparecia como
  // "Fechada" e março como "Atual (aberta)", um mês cedo.
  assert.deepEqual(
    getInvoiceSelectorOptions({ payableMonth: '2027-02-01', payableState: 'OPEN', openMonth: '2027-02-01' }),
    [{ key: 'open', dueMonth: '2027-02-01', label: 'Atual (aberta)' }],
  );
  // Mesmo se o primeiro ciclo com saldo for o futuro (atual vazia), a atual
  // continua sendo o mês que recebe as compras de hoje.
  assert.deepEqual(
    getInvoiceSelectorOptions({ payableMonth: '2027-03-01', payableState: 'OPEN', openMonth: '2027-02-01' }),
    [{ key: 'open', dueMonth: '2027-02-01', label: 'Atual (aberta)' }],
  );
  for (const payableState of ['PAID', 'EMPTY']) {
    assert.deepEqual(
      getInvoiceSelectorOptions({ payableMonth: '2027-02-01', payableState, openMonth: '2027-02-01' }),
      [{ key: 'open', dueMonth: '2027-02-01', label: 'Atual (aberta)' }],
      payableState,
    );
  }
});

test('fechada sem mês aberto posterior não inventa atual na mesma competência', () => {
  assert.deepEqual(
    getInvoiceSelectorOptions({ payableMonth: '2027-02-01', payableState: 'CLOSED', openMonth: '2027-02-01' }),
    [{ key: 'payable', dueMonth: '2027-02-01', label: 'Fechada' }],
  );
});

test('varredura: Fechada/Vencida só após fechamento, uma fatura por competência', () => {
  const months = ['2027-01-01', '2027-02-01', '2027-03-01'];
  for (const payableState of ['OPEN', 'CLOSED', 'OVERDUE', 'PAID', 'EMPTY']) {
    for (const payableMonth of months) {
      for (const openMonth of months) {
        const options = getInvoiceSelectorOptions({ payableMonth, payableState, openMonth });
        const where = `${payableState} payable=${payableMonth} open=${openMonth}`;
        assert.ok(options.length >= 1 && options.length <= 2, where);
        assert.equal(new Set(options.map(option => option.dueMonth)).size, options.length, where);
        for (const option of options) {
          if (option.label === 'Fechada') assert.equal(payableState, 'CLOSED', where);
          if (option.label === 'Vencida') assert.equal(payableState, 'OVERDUE', where);
          if (option.key === 'payable') assert.equal(option.dueMonth, payableMonth, where);
          if (option.key === 'open') {
            assert.equal(option.label, 'Atual (aberta)', where);
            assert.equal(option.dueMonth, openMonth, where);
          }
        }
        if (payableState !== 'CLOSED' && payableState !== 'OVERDUE') {
          assert.deepEqual(options.map(option => option.key), ['open'], where);
        }
      }
    }
  }
});

test('cenário completo: posição, estado e mês da compra concordam no seletor', () => {
  // Cartão que fecha dia 30 e vence dia 6; hoje 02/01/2027, janeiro já pago
  // (fora dos ciclos), parcelas iguais em fevereiro e março.
  const card = {
    id: 'card-1', credit_limit: 5000, initial_future_installments_balance: 0,
    closing_day: 30, due_day: 6,
  };
  const expenses = [
    { id: 'exp-1', card_id: 'card-1', status: 'PENDING', entry_type: 'PURCHASE' },
  ] as any;
  const installments = [
    { id: 'inst-1', expense_id: 'exp-1', amount: 100, paid_amount: 0, due_month: '2027-02-01', status: 'PENDING' },
    { id: 'inst-2', expense_id: 'exp-1', amount: 100, paid_amount: 0, due_month: '2027-03-01', status: 'PENDING' },
  ] as any;
  const position = getCardCreditPosition(card as any, expenses, installments, '2027-01-02');
  assert.equal(position.dueMonth, '2027-02-01');
  const state = resolveInvoiceCycleState({
    dueMonth: position.dueMonth!, closingDay: 30, dueDay: 6,
    outstanding: position.currentInvoice, hasCycle: true, today: '2027-01-02',
  });
  assert.equal(state, 'OPEN');
  const openMonth = getPurchaseInvoiceMonth('2027-01-02', 30, 6, card as any);
  assert.equal(openMonth, '2027-02-01');
  assert.deepEqual(
    getInvoiceSelectorOptions({ payableMonth: position.dueMonth!, payableState: state, openMonth }),
    [{ key: 'open', dueMonth: '2027-02-01', label: 'Atual (aberta)' }],
  );
  // No dia do fechamento a mesma fatura vira Fechada e março passa a atual.
  const closedState = resolveInvoiceCycleState({
    dueMonth: '2027-02-01', closingDay: 30, dueDay: 6,
    outstanding: 100, hasCycle: true, today: '2027-01-30',
  });
  assert.equal(closedState, 'CLOSED');
  assert.deepEqual(
    getInvoiceSelectorOptions({
      payableMonth: '2027-02-01', payableState: closedState,
      openMonth: getPurchaseInvoiceMonth('2027-01-30', 30, 6, card as any),
    }),
    [
      { key: 'payable', dueMonth: '2027-02-01', label: 'Fechada' },
      { key: 'open', dueMonth: '2027-03-01', label: 'Atual (aberta)' },
    ],
  );
});

test('seletor visível na tela, sem Ver mais escondendo fatura', () => {
  const page = readFileSync(new URL('../../features/wallet/pages/WalletCardsPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /aria-label="Selecionar fatura"/);
  assert.match(page, /getInvoiceSelectorOptions/);
  assert.match(page, />Todas</);
  assert.doesNotMatch(page, /Ver mais \(\{invoiceCycles\.length - 1\}\)/);
  assert.match(page, /em destaque até vencer/);
  // A atual é o mês que recebe as compras de hoje, nunca o próximo ciclo.
  assert.match(page, /openMonth: suggestedNewInvoiceMonth,/);
  assert.doesNotMatch(page, /next\?\.dueMonth/);
  // Uma opção só não deixa coluna vazia na grade do seletor.
  assert.match(page, /grid-cols-\[1fr_auto\]/);
});
