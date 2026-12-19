import assert from 'node:assert/strict';
import test from 'node:test';
import type { Loan } from '../../types';
import { computeLoanRemainingBalance, getLoanPrincipalReconciliationDelta, rebuildLoanStateFromLedger } from '../../domain/finance/calculations';
import { getDisplayedLoanBalance } from '../../domain/finance/displayedBalance';
import { currentManausDateISO, resolveBillingNotificationInstallments, isCurrentBillingNotificationTarget } from '../../domain/finance/billingNotificationSchedule';

const baseLoan = {
  id: 'loan-1',
  status: 'EM_ACORDO',
  isArchived: false,
  debtorName: 'Cliente com acordo',
  installments: [
    { id: 'old-2026-11-11', dueDate: '2026-11-11', status: 'PENDING', principalRemaining: 100, interestRemaining: 0, lateFeeAccrued: 0 },
    { id: 'old-2026-11-18', dueDate: '2026-11-18', status: 'PENDING', principalRemaining: 100, interestRemaining: 0, lateFeeAccrued: 0 },
  ],
  activeAgreement: {
    id: 'agreement-1',
    status: 'ACTIVE',
    installments: [
      { id: 'paid-2026-10-17', agreementId: 'agreement-1', dueDate: '2026-10-17', amount: 400, paidAmount: 400, status: 'PAGO' },
      { id: 'due-2026-11-17', agreementId: 'agreement-1', dueDate: '2026-11-17', amount: 400, paidAmount: 0, status: 'PENDING' },
      { id: 'due-2026-12-17', agreementId: 'agreement-1', dueDate: '2026-12-17', amount: 400, paidAmount: 0, status: 'PENDING' },
    ],
  },
} as unknown as Loan;

test('Gracileide case: active agreement replaces old 11/11 schedule with 17/11 and R$400', () => {
  const schedule = resolveBillingNotificationInstallments(baseLoan);
  assert.deepEqual(schedule.map((i) => [i.id, i.dueDate, i.openAmount, i.source]), [
    ['due-2026-11-17', '2026-11-17', 400, 'AGREEMENT'],
    ['due-2026-12-17', '2026-12-17', 400, 'AGREEMENT'],
  ]);
  assert.equal(schedule.some((i) => i.id === 'old-2026-11-11'), false);
});

test('never fall back to original installments while active agreement schedule is not loaded', () => {
  const loan = { ...baseLoan, activeAgreement: { id: 'agreement-1', status: 'ACTIVE' } } as Loan;
  assert.deepEqual(resolveBillingNotificationInstallments(loan), []);
});

test('EM_ACORDO without loaded agreement does not emit obsolete alerts', () => {
  const loan = { ...baseLoan, activeAgreement: undefined } as unknown as Loan;
  assert.deepEqual(resolveBillingNotificationInstallments(loan), []);
});

test('broken/cancelled agreement restores original schedule', () => {
  const loan = { ...baseLoan, activeAgreement: { ...baseLoan.activeAgreement!, status: 'BROKEN' } } as Loan;
  assert.deepEqual(resolveBillingNotificationInstallments(loan).map((i) => i.id), ['old-2026-11-11', 'old-2026-11-18']);
});

test('normal loan without agreement keeps the original schedule', () => {
  const loan = { ...baseLoan, status: 'ATIVO', activeAgreement: undefined } as unknown as Loan;
  assert.deepEqual(resolveBillingNotificationInstallments(loan).map((i) => i.source), ['LOAN', 'LOAN']);
});

test('paid, zero balance, archived and malformed amounts never generate overdue alerts', () => {
  const loan = {
    ...baseLoan,
    activeAgreement: {
      ...baseLoan.activeAgreement!,
      installments: [
        { id: 'zero', agreementId: 'agreement-1', dueDate: '2026-11-11', amount: 100, paidAmount: 100, status: 'PENDING' },
        { id: 'bad', agreementId: 'agreement-1', dueDate: '2026-11-11', amount: Number.NaN, paidAmount: 0, status: 'PENDING' },
        { id: 'partial', agreementId: 'agreement-1', dueDate: '2026-11-17', amount: 400, paidAmount: 300, status: 'PARTIAL' },
      ],
    },
  } as Loan;
  assert.deepEqual(resolveBillingNotificationInstallments(loan).map((i) => i.openAmount), [100]);
  assert.deepEqual(resolveBillingNotificationInstallments({ ...loan, isArchived: true }), []);
});

test('Manaus business date does not roll to next day at 23h local', () => {
  assert.equal(currentManausDateISO(new Date('2026-11-12T03:30:00Z')), '2026-11-11');
  assert.equal(currentManausDateISO(new Date('2026-11-12T04:30:00Z')), '2026-11-12');
});

test('graceful empty contract avoids false notifications', () => {
  assert.deepEqual(resolveBillingNotificationInstallments(undefined), []);
  assert.deepEqual(resolveBillingNotificationInstallments({ ...baseLoan, activeAgreement: { ...baseLoan.activeAgreement!, installments: [] } }), []);
});

test('closed legacy installments with residual balances cannot emit billing reminders', () => {
  const loan = { ...baseLoan, status: 'ATIVO', activeAgreement: undefined, installments: [
    {...baseLoan.installments[0], status: 'CANCELADO'},
    {...baseLoan.installments[1], status: 'RENEGOCIADO'},
  ] } as unknown as Loan;
  assert.deepEqual(resolveBillingNotificationInstallments(loan), []);
  assert.deepEqual(resolveBillingNotificationInstallments({...loan, status: 'QUITADO'} as Loan), []);
});

// Production regression: historical consolidated loan still carries its nominal buckets.
test('superseded contract cannot recreate R$300 principal and R$90 interest', () => {
  const historical = { ...baseLoan, status: 'RENEGOCIADO', activeAgreement: undefined, billingCycle: 'MONTHLY', principal: 300, interestRate: 30, ledger: [], installments: [{ id: 'historic', status: 'RENEGOCIADO', dueDate: '2026-12-04', amount: 390, scheduledPrincipal: 300, scheduledInterest: 90, principalRemaining: 300, interestRemaining: 90, lateFeeAccrued: 0, paidPrincipal: 0, paidTotal: 0 }] } as unknown as Loan;
  assert.equal(getLoanPrincipalReconciliationDelta(historical), 0);
  assert.equal(computeLoanRemainingBalance(historical).totalRemaining, 0);
  assert.equal(getDisplayedLoanBalance(rebuildLoanStateFromLedger(historical)).totalRemaining, 0);
  assert.deepEqual(resolveBillingNotificationInstallments(historical), []);
});
test('renegotiated parent with an active agreement preserves the current schedule', () => {
  const loan = { ...baseLoan, status: 'RENEGOCIADO' } as Loan;
  assert.equal(resolveBillingNotificationInstallments(loan).length, 2);
});

test('legacy installment-only alerts resolve against the current schedule, never against historical nominal balances', () => {
  const loan = { ...baseLoan, status: 'ATIVO', activeAgreement: undefined } as Loan;
  const historical = { ...loan, id: 'historic-loan', status: 'RENEGOCIADO', installments: [
    { ...loan.installments[0], id: 'historic-installment', principalRemaining: 300, interestRemaining: 90 },
  ] } as Loan;
  const loans = [loan, historical, { ...baseLoan, id: 'agreement-loan' }];
  assert.equal(isCurrentBillingNotificationTarget(loans, { installmentId: 'historic-installment' }), false);
  assert.equal(isCurrentBillingNotificationTarget([loan], { installmentId: 'old-2026-11-11' }), true);
  assert.equal(isCurrentBillingNotificationTarget(loans, { loanId: 'agreement-loan', installmentId: 'old-2026-11-11' }), false);
  assert.equal(isCurrentBillingNotificationTarget(loans, { loanId: 'agreement-loan', installmentId: 'due-2026-11-17', dueDate: '2026-11-17' }), true);
  assert.equal(isCurrentBillingNotificationTarget(loans, { loanId: 'agreement-loan', installmentId: 'due-2026-11-17', dueDate: '2026-11-18' }), false);
  assert.equal(isCurrentBillingNotificationTarget(loans, { installmentId: 'unknown' }), false);
});
test('English legacy terminal aliases never generate a billing schedule', () => {
  const loan = { ...baseLoan, status: 'CANCELED', activeAgreement: undefined } as unknown as Loan;
  assert.deepEqual(resolveBillingNotificationInstallments(loan), []);
  assert.deepEqual(resolveBillingNotificationInstallments({ ...loan, status: 'RENEGOTIATED' } as unknown as Loan), []);
  assert.deepEqual(resolveBillingNotificationInstallments({ ...loan, status: 'ATIVO', installments: loan.installments.map(i => ({ ...i, status: 'CANCELLED' })) } as unknown as Loan), []);
});
