import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Loan } from '../../types';
import { getDisplayedLoanBalance } from '../../domain/finance/displayedBalance';
import { rebuildLoanStateFromLedger } from '../../domain/finance/calculations';
import { LoanTotalPreview } from '../../components/forms/LoanFormFinancialSection.preview';

const fixture = {
  id: 'regression-advance', billingCycle: 'MONTHLY', principal: 1700, interestRate: 30,
  totalToReceive: 2000, finePercent: 2, dailyInterestPercent: 1, status: 'PENDING',
  installments: [{ id: 'i', dueDate: '2099-12-25', amount: 2000, scheduledPrincipal: 1700,
    scheduledInterest: 300, principalRemaining: 1700, interestRemaining: 300, lateFeeAccrued: 0,
    paidTotal: 300, paidInterest: 300, paidPrincipal: 0, paidLateFee: 0, status: 'PENDING',
    lastPaymentDate: '2099-11-26', renewalCount: 1 }], ledger: []
} as unknown as Loan;
const draft = { principal: '1700', interestRate: '30', billingCycle: 'MONTHLY' };
const money = (n: number) => n.toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2});
test('aportes após unificação: capital 1700 + juros registrados 300 = saldo 2000, sem somar os 300 já recebidos', () => {
  assert.deepEqual(getDisplayedLoanBalance(rebuildLoanStateFromLedger(fixture)), {
    principalRemaining: 1700, interestRemaining: 300, lateFeeRemaining: 0, totalRemaining: 2000
  });
  const html = renderToStaticMarkup(<LoanTotalPreview formData={draft} setFormData={() => {}} initialLoan={fixture} />);
  assert.ok(html.includes('Saldo em aberto registrado'));
  assert.ok(html.includes(money(2000)));
  assert.ok(html.includes('Juros em aberto:'));
  assert.ok(html.includes(money(300)));
  assert.ok(html.includes('Projeção de um ciclo completo'));
  assert.ok(html.includes(money(2210)));
  assert.ok(html.includes(money(510)));
  assert.ok(!html.includes(money(2300)));
});
test('novo contrato: apenas a projeção, sem fingir que já existe saldo registrado', () => {
  const html = renderToStaticMarkup(<LoanTotalPreview formData={draft} setFormData={() => {}} />);
  assert.ok(html.includes('Valor previsto com juros'));
  assert.ok(html.includes(money(2210)));
  assert.ok(!html.includes('Saldo em aberto registrado'));
});
test('edição do capital não altera o snapshot da dívida vigente', () => {
  const html = renderToStaticMarkup(<LoanTotalPreview formData={{...draft,principal:'1800'}} setFormData={() => {}} initialLoan={fixture} />);
  assert.ok(html.includes(money(2000)));
  assert.ok(html.includes(money(2340)));
  assert.equal(fixture.installments[0].principalRemaining,1700);
});
