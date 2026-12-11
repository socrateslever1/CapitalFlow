import test from 'node:test';
import assert from 'node:assert/strict';
import { Loan, LoanStatus } from '../../types';
import { groupLoansByClient } from '../../domain/dashboard/loanGrouping';
import { computeLoanRemainingBalance } from '../../domain/finance/calculations';
import { isLegallyActionable } from '../../domain/loanEngine';
import { prepareInstallmentViewModel } from '../../components/cards/components/InstallmentGrid.logic';
import { resolveBillingNotificationInstallments } from '../../domain/finance/billingNotificationSchedule';

function loan(id: string, overrides: Partial<Loan> = {}): Loan {
  return {
    id,
    clientId: 'same-client',
    profile_id: 'fake-profile',
    debtorName: 'Cliente de teste',
    debtorPhone: '',
    debtorDocument: '',
    sourceId: 'fake-source',
    preferredPaymentMethod: 'PIX',
    principal: 100,
    interestRate: 0,
    finePercent: 0,
    dailyInterestPercent: 0,
    billingCycle: 'MONTHLY',
    startDate: '2026-01-01',
    status: LoanStatus.PENDING,
    installments: [{
      id: `${id}-installment`, number: 1, dueDate: '2027-02-01', amount: 100,
      principalRemaining: 100, interestRemaining: 0, lateFeeAccrued: 0,
      scheduledPrincipal: 100, scheduledInterest: 0, paidPrincipal: 0,
      paidInterest: 0, paidLateFee: 0, paidTotal: 0, status: LoanStatus.PENDING,
    }],
    totalToReceive: 100,
    ledger: [],
    notes: '',
    ...overrides,
  };
}

test('saldo de contrato arquivado continua visível, mas não é acionável juridicamente', () => {
  const archived = loan('archived-loan', { isArchived: true });
  assert.equal(computeLoanRemainingBalance(archived).totalRemaining, 100);
  assert.equal(isLegallyActionable(archived), false);

  const archivedByStatus = loan('archived-status-loan', { status: 'ARQUIVADO' as LoanStatus });
  assert.equal(computeLoanRemainingBalance(archivedByStatus).totalRemaining, 100);
  assert.equal(isLegallyActionable(archivedByStatus), false);
  const viewModel = prepareInstallmentViewModel(archivedByStatus, archivedByStatus.installments[0], 0, {
    fixedTermStats: null,
    isPaid: false,
    isZeroBalance: false,
    isFullyFinalized: false,
    showProgress: false,
    strategy: {},
    isDailyFree: false,
    isFixedTerm: false,
  });
  assert.equal(viewModel.isActionDisabled, true);
  assert.equal(viewModel.statusText, 'CONTRATO ARQUIVADO');
  assert.deepEqual(resolveBillingNotificationInstallments(archivedByStatus), []);
});

test('grupo soma somente contratos ativos e não classifica grupo arquivado como quitado', () => {
  const active = loan('active-loan');
  const archived = loan('archived-loan', { isArchived: true });
  const mixed = groupLoansByClient([active, archived])[0];
  assert.equal(mixed.totalDebt, 100);
  assert.equal(mixed.status, 'OK');

  const archivedOnly = groupLoansByClient([archived])[0];
  assert.equal(archivedOnly.totalDebt, 0);
  assert.equal(archivedOnly.status, 'ARCHIVED');

  const archivedByStatus = loan('archived-status-loan', { status: 'ARQUIVADO' as LoanStatus });
  const archivedStatusGroup = groupLoansByClient([archivedByStatus])[0];
  assert.equal(archivedStatusGroup.totalDebt, 0);
  assert.equal(archivedStatusGroup.status, 'ARCHIVED');
});
