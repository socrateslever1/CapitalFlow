import assert from 'node:assert/strict';
import test from 'node:test';
import type { Loan } from '../../types';
import { businessDateInManaus } from '../../utils/businessDate';
import { resolveLoanVisualClassification } from '../../utils/loanFilterResolver';
import { filterLoans } from '../../domain/filters/loanFilters';
import { resolveBillingNotificationInstallments } from '../../domain/finance/billingNotificationSchedule';
import { extraTermBadgeLabel, getExtraTerm, hasActiveExtraTerm } from '../../domain/finance/extraTerm';
import { calculateExtraTermFreezePreview, createExtraTermService, extraTermFreezeBlocker } from '../../services/extraTerm.service';
import { calculateTotalDue } from '../../domain/finance/calculations';

const shiftDays = (dateKey: string, days: number): string => {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const today = businessDateInManaus();

const makeLoan = (overrides: Partial<Loan> = {}): Loan => ({
  id: 'loan-extra-term',
  clientId: 'client-1',
  profile_id: 'profile-1',
  debtorName: 'Cliente Prazo',
  debtorPhone: '',
  debtorDocument: '',
  sourceId: 'source-1',
  preferredPaymentMethod: 'PIX',
  principal: 1000,
  interestRate: 10,
  finePercent: 2,
  dailyInterestPercent: 0.1,
  billingCycle: 'MONTHLY',
  startDate: shiftDays(today, -60),
  installments: [
    {
      id: 'inst-1',
      number: 1,
      dueDate: shiftDays(today, -45),
      amount: 1100,
      scheduledPrincipal: 1000,
      scheduledInterest: 100,
      principalRemaining: 1000,
      interestRemaining: 100,
      lateFeeAccrued: 50,
      status: 'PENDING',
    } as Loan['installments'][number],
  ],
  totalToReceive: 1100,
  ledger: [],
  notes: '',
  status: 'ATIVO' as Loan['status'],
  ...overrides,
} as Loan);

test('sem prazo extra, contrato vencido ha 45 dias e critico', () => {
  assert.equal(resolveLoanVisualClassification(makeLoan()), 'CRITICO');
});

test('prazo extra vigente vira situacao propria, antes de critico', () => {
  const loan = makeLoan({ prazoExtraAte: shiftDays(today, 20) });
  assert.equal(resolveLoanVisualClassification(loan), 'PRAZO_EXTRA');
  assert.equal(hasActiveExtraTerm(loan), true);
});

test('prazo extra vigente vence renegociado-atrasado', () => {
  const loan = makeLoan({
    prazoExtraAte: shiftDays(today, 20),
    status: 'EM_ACORDO' as Loan['status'],
    activeAgreement: {
      id: 'agreement-1',
      status: 'ACTIVE',
      installments: [
        { id: 'agr-1', agreementId: 'agreement-1', number: 1, amount: 500, paidAmount: 0, dueDate: shiftDays(today, -10), status: 'PENDING' },
      ],
    } as Loan['activeAgreement'],
  });
  assert.equal(resolveLoanVisualClassification(loan), 'PRAZO_EXTRA');
});

test('quitado e arquivado vencem o prazo extra', () => {
  const paid = makeLoan({
    prazoExtraAte: shiftDays(today, 20),
    installments: [{
      id: 'inst-1', number: 1, dueDate: shiftDays(today, -45), amount: 1100,
      scheduledPrincipal: 1000, scheduledInterest: 100,
      principalRemaining: 0, interestRemaining: 0, lateFeeAccrued: 0, status: 'PAID',
    } as Loan['installments'][number]],
  });
  assert.equal(resolveLoanVisualClassification(paid), 'QUITADO');
  assert.equal(
    resolveLoanVisualClassification(makeLoan({ prazoExtraAte: shiftDays(today, 20), isArchived: true })),
    'ARQUIVADO',
  );
});

test('expiracao automatica: vencido o prazo, volta a critico sem job', () => {
  const loan = makeLoan({ prazoExtraAte: shiftDays(today, -1) });
  assert.equal(hasActiveExtraTerm(loan), false);
  assert.equal(resolveLoanVisualClassification(loan), 'CRITICO');
  // No ultimo dia do prazo ainda esta vigente.
  assert.equal(hasActiveExtraTerm(makeLoan({ prazoExtraAte: today })), true);
});

test('filtro proprio conta so prazo extra vigente e TODOS inclui a situacao', () => {
  const loans = [
    makeLoan({ id: 'a', prazoExtraAte: shiftDays(today, 10) }),
    makeLoan({ id: 'b', prazoExtraAte: shiftDays(today, -1) }),
    makeLoan({ id: 'c' }),
  ];
  assert.deepEqual(filterLoans(loans, '', 'PRAZO_EXTRA').map((l) => l.id), ['a']);
  assert.deepEqual(filterLoans(loans, '', 'TODOS').map((l) => l.id).sort(), ['a', 'b', 'c']);
  assert.deepEqual(filterLoans(loans, '', 'ATRASO_CRITICO').map((l) => l.id).sort(), ['b', 'c']);
});

test('cobranca e alertas pausam durante o prazo e voltam ao vencer', () => {
  assert.equal(resolveBillingNotificationInstallments(makeLoan()).length, 1);
  assert.deepEqual(
    resolveBillingNotificationInstallments(makeLoan({ prazoExtraAte: shiftDays(today, 10) })),
    [],
  );
  assert.equal(
    resolveBillingNotificationInstallments(makeLoan({ prazoExtraAte: shiftDays(today, -1) })).length,
    1,
  );
});

test('selo mostra data e congelamento', () => {
  const until = shiftDays(today, 20);
  const [, month, day] = until.split('-');
  assert.equal(
    extraTermBadgeLabel(makeLoan({ prazoExtraAte: until })),
    `Prazo extra até ${day}/${month}`,
  );
  assert.equal(
    extraTermBadgeLabel(makeLoan({ prazoExtraAte: until, prazoExtraCongelar: true })),
    `Prazo extra até ${day}/${month} · congelado`,
  );
  assert.equal(extraTermBadgeLabel(makeLoan({ prazoExtraAte: shiftDays(today, -1) })), null);
});

test('pre-migration: campos ausentes nao quebram nem inventam prazo', () => {
  const loan = makeLoan();
  assert.deepEqual(getExtraTerm(loan), {
    until: null, freeze: false, frozenAmount: null, note: null, active: false,
  });
  assert.equal(resolveLoanVisualClassification(loan), 'CRITICO');
});

test('previa do congelamento soma o total devido de hoje das parcelas abertas', () => {
  const loan = makeLoan({
    installments: [
      {
        id: 'inst-1', number: 1, dueDate: shiftDays(today, -10), amount: 1100,
        scheduledPrincipal: 1000, scheduledInterest: 100,
        principalRemaining: 1000, interestRemaining: 100, lateFeeAccrued: 50, status: 'PENDING',
      } as Loan['installments'][number],
      {
        id: 'inst-2', number: 2, dueDate: shiftDays(today, 20), amount: 550,
        scheduledPrincipal: 500, scheduledInterest: 50,
        principalRemaining: 500, interestRemaining: 50, lateFeeAccrued: 0, status: 'PENDING',
      } as Loan['installments'][number],
      {
        id: 'inst-3', number: 3, dueDate: shiftDays(today, -40), amount: 550,
        scheduledPrincipal: 500, scheduledInterest: 50,
        principalRemaining: 0, interestRemaining: 0, lateFeeAccrued: 0, status: 'PAID',
      } as Loan['installments'][number],
    ],
  });
  // Parcela vencida: base 1100 + encargos (pelo menos os 50 ja acumulados);
  // parcela futura: 550 sem encargos; quitada fora da soma.
  const preview = calculateExtraTermFreezePreview(loan);
  assert.ok(preview >= 1100 + 50 + 550, `previa ${preview}`);
  assert.ok(preview < 1100 + 200 + 550, `previa ${preview}`);
});

test('congelamento bloqueado em acordo, so-capital e com condicao manual ativa', () => {
  assert.match(
    extraTermFreezeBlocker(makeLoan({
      activeAgreement: { id: 'a1', status: 'ACTIVE', installments: [] } as Loan['activeAgreement'],
    })) || '',
    /acordo/i,
  );
  assert.match(extraTermFreezeBlocker(makeLoan({ capitalOnlyRecovery: true })) || '', /capital/i);
  const withOffer = makeLoan();
  withOffer.installments[0].paymentOfferStatus = 'ACTIVE';
  withOffer.installments[0].paymentOfferValidUntil = shiftDays(today, 5);
  withOffer.installments[0].paymentOfferAmount = 900;
  assert.match(extraTermFreezeBlocker(withOffer) || '', /condição/i);
  assert.equal(extraTermFreezeBlocker(makeLoan()), null);
});

test('previa exclui parcela renegociada e saldo de ate cinco centavos, como a RPC', () => {
  const loan = makeLoan({
    installments: [
      {
        id: 'inst-1', number: 1, dueDate: shiftDays(today, -10), amount: 1100,
        scheduledPrincipal: 1000, scheduledInterest: 100,
        principalRemaining: 1000, interestRemaining: 100, lateFeeAccrued: 50, status: 'PENDING',
      } as Loan['installments'][number],
      {
        id: 'inst-2', number: 2, dueDate: shiftDays(today, -10), amount: 500,
        scheduledPrincipal: 500, scheduledInterest: 0,
        principalRemaining: 500, interestRemaining: 0, lateFeeAccrued: 0, status: 'RENEGOCIADO',
      } as Loan['installments'][number],
      {
        // Saldo residual de centavos fica fora do snapshot (limite da
        // condicao); ele nao trava o congelamento das demais parcelas.
        id: 'inst-3', number: 3, dueDate: shiftDays(today, -10), amount: 0.03,
        scheduledPrincipal: 0.03, scheduledInterest: 0,
        principalRemaining: 0.03, interestRemaining: 0, lateFeeAccrued: 0, status: 'PENDING',
      } as Loan['installments'][number],
    ],
  });
  const preview = calculateExtraTermFreezePreview(loan);
  assert.ok(preview >= 1150 && preview < 1350, `previa ${preview}`);
});

test('previa DAILY_FREE inclui o juro diario acumulado ate hoje, igual ao motor', () => {
  // Capital 1000, taxa 10%/mes, vencido ha 10 dias: diaria do motor
  // round(1000 x ((10/30)/100)) = 3,33; acumulado 33,30. Nenhuma coluna
  // guarda esse valor (interest/late zerados) e a previa nao pode ficar
  // nos 1000 gravados.
  const loan = makeLoan({
    billingCycle: 'DAILY_FREE' as Loan['billingCycle'],
    principal: 1000,
    interestRate: 10,
    finePercent: 2,
    dailyInterestPercent: 1,
    installments: [{
      id: 'inst-1', number: 1, dueDate: shiftDays(today, -10), amount: 1000,
      scheduledPrincipal: 1000, scheduledInterest: 0,
      principalRemaining: 1000, interestRemaining: 0, lateFeeAccrued: 0, status: 'PENDING',
    } as Loan['installments'][number]],
  });
  const motor = calculateTotalDue(loan, loan.installments[0], today).total;
  assert.equal(motor, 1033.3);
  assert.equal(calculateExtraTermFreezePreview(loan), motor);
});

test('previa DAILY_FIXED com parcial ja pago usa o capital restante, igual ao motor', () => {
  // Parcial de 400 ja abateu o capital (1000 -> 600) e restam 20 de juros
  // gravados; taxa 30%/mes, 10 dias: diaria round(600 x 1%) = 6,00,
  // acumulado 60,00. DAILY_FIXED cai na mesma estrategia do DAILY_FREE.
  const loan = makeLoan({
    billingCycle: 'DAILY_FIXED' as Loan['billingCycle'],
    principal: 1000,
    interestRate: 30,
    finePercent: 0,
    dailyInterestPercent: 0,
    installments: [{
      id: 'inst-1', number: 1, dueDate: shiftDays(today, -10), amount: 1000,
      scheduledPrincipal: 1000, scheduledInterest: 0,
      principalRemaining: 600, interestRemaining: 20, lateFeeAccrued: 0,
      paidPrincipal: 400, paidTotal: 400, status: 'PARTIAL',
    } as Loan['installments'][number]],
  });
  const motor = calculateTotalDue(loan, loan.installments[0], today).total;
  assert.equal(motor, 680);
  assert.equal(calculateExtraTermFreezePreview(loan), motor);
  assert.equal(extraTermFreezeBlocker(loan), null);
});

// --- Idempotencia no cliente (P1 da re-revisao) ---
// O mapa de p_request_id precisa invalidar apos sucesso confirmado: sem
// isso, cancelar -> dar prazo novo -> cancelar de novo na mesma sessao
// reusa o id do primeiro cancelamento, a RPC devolve o replay
// already_processed e a UI fecha como sucesso com o prazo ainda vigente.
// Em erro/ambiguidade a chave fica, que e o retry legitimo.
const makeFakeRpc = () => {
  const calls: Array<{ fn: string; params: Record<string, unknown> }> = [];
  let failNext = 0;
  let emptyNext = 0;
  const rpc = async (fn: string, params: Record<string, unknown>) => {
    calls.push({ fn, params });
    if (failNext > 0) { failNext -= 1; return { data: null, error: { message: 'rede caiu' } }; }
    if (emptyNext > 0) { emptyNext -= 1; return { data: null, error: null }; }
    return {
      data: {
        success: true, loan_id: params.p_loan_id,
        prazo_extra_ate: fn.startsWith('set') ? params.p_until : null,
        prazo_extra_congelar: false, prazo_extra_valor_congelado: null, prazo_extra_nota: null,
      },
      error: null,
    };
  };
  return {
    rpc, calls,
    failOnce: () => { failNext += 1; },
    emptyOnce: () => { emptyNext += 1; },
    ids: () => calls.map((c) => String(c.params.p_request_id)),
  };
};

test('cancelar -> dar prazo novo -> cancelar de novo gera id novo apos sucesso', async () => {
  const fake = makeFakeRpc();
  const service = createExtraTermService(fake.rpc);
  const loan = makeLoan();
  await service.cancel(loan, 'Cancelado pelo operador');
  await service.set(loan, { until: shiftDays(today, 20), freeze: false });
  await service.cancel(loan, 'Cancelado pelo operador');
  const [firstCancel, , secondCancel] = fake.ids();
  assert.notEqual(secondCancel, firstCancel);
});

test('dar -> cancelar -> dar com os mesmos parametros gera id novo apos sucesso', async () => {
  const fake = makeFakeRpc();
  const service = createExtraTermService(fake.rpc);
  const loan = makeLoan();
  const input = { until: shiftDays(today, 20), freeze: false, note: 'combinado' };
  await service.set(loan, input);
  await service.cancel(loan, 'Cancelado pelo operador');
  await service.set(loan, input);
  const [firstSet, , secondSet] = fake.ids();
  assert.notEqual(secondSet, firstSet);
});

test('retry apos erro reusa o mesmo p_request_id (set e cancel)', async () => {
  const fake = makeFakeRpc();
  const service = createExtraTermService(fake.rpc);
  const loan = makeLoan();
  fake.failOnce();
  await assert.rejects(service.set(loan, { until: shiftDays(today, 20), freeze: false }));
  await service.set(loan, { until: shiftDays(today, 20), freeze: false });
  fake.failOnce();
  await assert.rejects(service.cancel(loan, 'Cancelado pelo operador'));
  await service.cancel(loan, 'Cancelado pelo operador');
  const [setRetry1, setRetry2, cancelRetry1, cancelRetry2] = fake.ids();
  assert.equal(setRetry2, setRetry1);
  assert.equal(cancelRetry2, cancelRetry1);
});

test('resposta vazia sem erro e ambiguidade: mantem a chave para o retry', async () => {
  const fake = makeFakeRpc();
  const service = createExtraTermService(fake.rpc);
  const loan = makeLoan();
  fake.emptyOnce();
  await assert.rejects(service.cancel(loan, 'Cancelado pelo operador'));
  await service.cancel(loan, 'Cancelado pelo operador');
  const [first, second] = fake.ids();
  assert.equal(second, first);
});
