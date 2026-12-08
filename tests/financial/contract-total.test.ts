import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { getContractTotal } from '../../domain/finance/contractTotal';

const loan = (extra: Record<string, unknown>) => ({ billingCycle: 'MONTHLY', installments: [], totalToReceive: 0, principal: 0, ...extra }) as any;

test('total do contrato mensal = recebido + saldo, e não o campo "total a receber"', () => {
  // Caso real de produção: principal 1000, "total a receber" 1400, já pago 520, saldo em aberto 1232.
  const result = getContractTotal(loan({ principal: 1000, totalToReceive: 1400, installments: [{ paidTotal: 520 }] }), 1232, 0);
  assert.equal(result, 1752);
});

test('contrato sem pagamento: total = saldo; contrato quitado: total = tudo que foi recebido', () => {
  assert.equal(getContractTotal(loan({ principal: 1700, totalToReceive: 2000, installments: [{ paidTotal: 0 }] }), 2000, 0), 2000);
  assert.equal(getContractTotal(loan({ principal: 1500, totalToReceive: 1950, installments: [{ paidTotal: 1000 }, { paidTotal: 1203.5 }] }), 0, 0), 2203.5);
});

test('parcelado fixo continua usando a soma do cronograma; sem dados cai no total a receber', () => {
  assert.equal(getContractTotal(loan({ billingCycle: 'INSTALLMENT_FIXED', installments: [{ paidTotal: 300 }] }), 900, 1200), 1200);
  assert.equal(getContractTotal(loan({ principal: 100, totalToReceive: 130, installments: [] }), 0, 0), 130);
  assert.equal(getContractTotal(loan({ installments: [{ paidTotal: -5 }, { paidTotal: undefined }] }), -10, 0), 0);
});

test('o cartão separa o saldo em aberto de recebimentos históricos', () => {
  const header = fs.readFileSync('components/cards/LoanCardComposition/Header.tsx', 'utf8');
  assert.match(header, />Saldo em aberto<\/span>/);
  assert.doesNotMatch(header, />Total do contrato<\/span>/);
  assert.doesNotMatch(header, /getContractTotal\(/);
  assert.match(header, /getDisplayedLoanBalance\(rebuildLoanStateFromLedger\(loan\)\)/);
});
