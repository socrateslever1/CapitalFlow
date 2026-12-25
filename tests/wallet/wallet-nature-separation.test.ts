import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeReturnablePosition, computeSpendingPeriod, natureEntries,
} from '../../features/wallet/domain/walletSpendingPeriod';
import { computeSpendingReflection } from '../../features/wallet/domain/walletSpendingReflection';
import { getWalletSpendingOverview } from '../../features/wallet/domain/walletSpendingInsights';
import {
  DEFAULT_CONSUMPTION_CAP, evaluateCap, parseConsumptionCap,
} from '../../features/wallet/domain/walletConsumptionCap';
import { buildWalletTimeline } from '../../features/wallet/domain/walletTimeline';
import { isExternalIncome } from '../../features/wallet/domain/walletIncomeHistory';

// Fixture fictícia (item 31): consumo, retornável, transferência, fatura,
// retroativo e ambíguo. Hoje = 2026-12-25 (Manaus).
const today = '2026-12-25';
const expense = (over: Record<string, unknown>) => ({
  id: 'e', description: 'x', amount: 100, category: 'Outros', expense_date: today,
  due_date: null, status: 'PENDING', installment_count: 1, ...over,
}) as never;
const op = (over: Record<string, unknown>) => ({
  id: 'o', operation_type: 'EXPENSE', from_account_id: 'a1', to_account_id: null,
  amount: 50, category: 'Outros', description: 'x', operation_date: today,
  voided_at: null, voids_operation_id: null, contract_id: null, ...over,
}) as never;

const expenses = [
  expense({ id: 'mercado', card_id: 'c1', amount: 200, category: 'Mercado' }),
  // Empréstimo financiado no cartão: despesa da fatura, mas retornável.
  expense({ id: 'emp-cartao', card_id: 'c1', amount: 1000, category: 'Empréstimo concedido' }),
  expense({ id: 'restaurante', account_id: 'a1', amount: 80, status: 'PAID', category: 'Restaurante' }),
  // Ambíguo: categoria genérica pode ser parcela do empréstimo DELE.
  expense({ id: 'generico', card_id: 'c1', amount: 300, category: 'Empréstimos' }),
];
const operations = [
  op({ id: 'pix-mercado', operation_type: 'EXTERNAL_TRANSFER', amount: 60, category: 'Mercado' }),
  // Empréstimo a cliente vinculado a contrato (origem prova retornável).
  op({ id: 'emp-contrato', operation_type: 'LOAN_DISBURSEMENT', amount: 2000, category: 'Empréstimo concedido', contract_id: 'ct1' }),
  // Pix manual a cliente sem contrato, categoria explícita: retornável.
  op({ id: 'emp-manual', operation_type: 'EXTERNAL_TRANSFER', amount: 500, category: 'Empréstimo concedido' }),
  // Saída vinculada a contrato mesmo com categoria comum: retornável.
  op({ id: 'emp-vinculado', operation_type: 'EXPENSE', amount: 400, category: 'Outros', contract_id: 'ct2' }),
  op({ id: 'transf', operation_type: 'TRANSFER', to_account_id: 'a2', amount: 900, category: 'Transferência' }),
  op({ id: 'fatura', operation_type: 'PAYMENT', amount: 1500, category: 'Cartão de crédito' }),
  op({ id: 'divida', operation_type: 'PAYMENT', amount: 120, category: 'Contas a pagar' }),
  // Retorno de cliente: principal+juros, não receita pessoal.
  op({ id: 'retorno', operation_type: 'LOAN_REPAYMENT', from_account_id: null, to_account_id: 'a1', amount: 650, category: 'Parcela recebida', contract_id: 'ct1' }),
  op({ id: 'salario', operation_type: 'INCOME', from_account_id: null, to_account_id: 'a1', amount: 3000, category: 'Salário' }),
];

test('antes/depois: gasto de hoje sai de misturado p/ só consumo, retornável em linha própria', () => {
  const result = computeSpendingPeriod({
    today, period: 'DAY', scope: { kind: 'all' }, expenses, operations,
  });
  // Consumo: 200 mercado + 80 restaurante + 300 ambíguo + 60 pix + 120 dívida.
  assert.equal(result.total, 760);
  // Retornável fora do gasto: 1000 cartão + 2000 contrato + 500 manual + 400 vinculado.
  assert.equal(result.returnableAmount, 3900);
  assert.equal(result.returnableCount, 4);
  assert.equal(result.returnedAmount, 650);
  // Transferência + fatura fora do gasto: 900 + 1500.
  assert.equal(result.transferAmount, 2400);
  // Ambíguo continua consumo, sinalizado p/ conferência (não some em silêncio).
  assert.equal(result.ambiguousAmount, 300);
  assert.equal(result.ambiguousCount, 1);
});

test('reflexão e resumo mensal só enxergam consumo (avalanche sem empréstimo)', () => {
  const reflection = computeSpendingReflection({
    today, period: 'WEEK', scope: { kind: 'all' }, expenses, operations,
  });
  assert.equal(reflection?.currentTotal, 760);
  assert.ok(!reflection?.risers.some(item => item.name === 'Empréstimo concedido'));
  const overview = getWalletSpendingOverview(
    expenses as never, '2026-12', 4, operations as never, {}, today);
  assert.equal(overview.total, 760);
  assert.equal(overview.returnableAmount, 3900);
  assert.ok(!overview.categories.some(item => item.name === 'Empréstimo concedido'));
});

test('posição retornável: saiu, já voltou (principal+juros) e diferença', () => {
  const position = computeReturnablePosition({ expenses, operations });
  assert.equal(position.outAmount, 3900);
  assert.equal(position.returnedAmount, 650);
  assert.equal(position.netAmount, 3250);
});

test('empréstimo no cartão não duplica com LOAN_DISBURSEMENT legado do contrato', () => {
  const legacy = [
    ...operations,
    op({ id: 'emp-legado', operation_type: 'LOAN_DISBURSEMENT', amount: 1000, category: 'Empréstimo concedido', contract_id: 'ct-cartao' }),
  ];
  const withFunded = computeReturnablePosition({
    expenses, operations: legacy, cardFundedLoanIds: ['ct-cartao'],
  });
  assert.equal(withFunded.outAmount, 3900);
  const without = computeReturnablePosition({ expenses, operations: legacy });
  assert.equal(without.outAmount, 4900);
});

test('retroativo: lançamento antigo de empréstimo sai do consumo sem apagar nada', () => {
  const old = [
    expense({ id: 'velho', card_id: 'c1', amount: 700, category: 'Empréstimo concedido', expense_date: '2026-11-10' }),
    expense({ id: 'velho-consumo', card_id: 'c1', amount: 100, category: 'Mercado', expense_date: '2026-11-10' }),
  ];
  const entries = natureEntries({ expenses: old, operations: [], scope: { kind: 'all' } });
  assert.equal(entries.length, 2); // nada apagado
  assert.equal(entries.find(e => e.id === 'expense:velho')?.nature, 'returnable');
  const month = computeSpendingPeriod({
    today: '2026-11-30', period: 'MONTH', scope: { kind: 'all' }, expenses: old, operations: [],
  });
  assert.equal(month.total, 100);
  assert.equal(month.returnableAmount, 700);
});

test('teto de consumo: perto ≥80%, estourado ≥100%, desligável e padrão sensato', () => {
  assert.deepEqual(DEFAULT_CONSUMPTION_CAP, { enabled: true, dailyLimit: 150, weeklyLimit: 700 });
  assert.equal(evaluateCap(100, 150, true).status, 'ok');
  assert.equal(evaluateCap(120, 150, true).status, 'near');
  assert.equal(evaluateCap(150, 150, true).status, 'over');
  assert.equal(evaluateCap(999, 150, false).status, 'off');
  assert.equal(evaluateCap(999, 0, true).status, 'off');
  assert.equal(evaluateCap(180, 150, true).remaining, -30);
  assert.deepEqual(parseConsumptionCap('lixo'), DEFAULT_CONSUMPTION_CAP);
  assert.deepEqual(parseConsumptionCap('{"enabled":false,"dailyLimit":200,"weeklyLimit":-5}'),
    { enabled: false, dailyLimit: 200, weeklyLimit: 700 });
});

test('diário: empréstimo concedido é saída e parcela recebida é entrada', () => {
  const events = buildWalletTimeline({
    referenceDate: today,
    operations: [
      { id: 'd1', operation_type: 'LOAN_DISBURSEMENT', from_account_id: 'a1', to_account_id: null, amount: 500, description: 'Empréstimo · Cliente', operation_date: today },
      { id: 'd2', operation_type: 'LOAN_REPAYMENT', from_account_id: null, to_account_id: 'a1', amount: 550, description: 'Parcela recebida', operation_date: today },
    ] as never,
    expenses: [], installments: [], payables: [], invoicePayments: [],
  });
  assert.equal(events.find(e => e.id === 'd1')?.direction, 'OUT');
  assert.equal(events.find(e => e.id === 'd2')?.direction, 'IN');
});

test('retorno de cliente não é receita pessoal no histórico de receitas', () => {
  const base = { id: 'i1', operation_date: today, amount: 650, description: 'Parcela' };
  assert.equal(isExternalIncome({ ...base, operation_type: 'LOAN_REPAYMENT', category: 'Parcela recebida' }, []), false);
  assert.equal(isExternalIncome({ ...base, operation_type: 'INCOME', category: 'Recebimento de cliente' }, []), false);
  assert.equal(isExternalIncome({ ...base, operation_type: 'INCOME', category: 'Salário' }, []), true);
});

// --- Regressões da revisão independente (achados 1,2,4,5,6,7,8,9) ---
import { readFileSync } from 'node:fs';
import {
  isReturnableOperation, RETURNABLE_OPERATION_TYPES,
} from '../../features/wallet/domain/walletSpendingCanonical.mjs';
import { getAccountCategoryBreakdown } from '../../features/wallet/domain/walletCategoryBreakdown';
import { collectSummary } from '../../features/wallet/domain/walletInsights.mjs';
import {
  consumptionCapStorageKey, sanitizeConsumptionCap,
} from '../../features/wallet/domain/walletConsumptionCap';

test('achado 1: filtro de produção da posição inclui manual/radar e retorno vinculado', () => {
  const manual = [
    op({ id: 'm1', operation_type: 'EXPENSE', amount: 100, category: 'Empréstimo concedido' }),
    op({ id: 'm2', operation_type: 'EXTERNAL_TRANSFER', amount: 100, category: 'Outros', contract_id: 'ct9' }),
    op({ id: 'm3', operation_type: 'PAYMENT', amount: 100, category: 'Outros', contract_id: 'ct9' }),
    op({ id: 'r1', operation_type: 'INCOME', from_account_id: null, to_account_id: 'a1', amount: 100, category: 'Outros', contract_id: 'ct9' }),
    op({ id: 'r2', operation_type: 'RECEIPT', from_account_id: null, to_account_id: 'a1', amount: 100, category: 'Parcela recebida' }),
    op({ id: 'c1', operation_type: 'EXPENSE', amount: 100, category: 'Mercado' }),
    op({ id: 'c2', operation_type: 'INCOME', from_account_id: null, to_account_id: 'a1', amount: 100, category: 'Salário' }),
  ] as never[];
  assert.deepEqual(manual.map(o => isReturnableOperation(o)),
    [true, true, true, true, true, false, false]);
  const position = computeReturnablePosition({ expenses: [], operations: manual as never });
  assert.equal(position.outAmount, 300);
  assert.equal(position.returnedAmount, 200);
  // Serviço online usa o filtro PostgREST canônico; offline usa o predicado.
  const service = readFileSync('services/personalWallet.service.ts', 'utf8');
  // Online traz os tipos possíveis e filtra com o mesmo predicado offline
  // (paridade total: caixa/acento/espaço/Unicode não divergem).
  assert.ok(service.includes(".in('operation_type', [...RETURNABLE_OPERATION_TYPES])"));
  assert.ok(service.includes('filter(op => isReturnableOperation(op))'));
  assert.ok(RETURNABLE_OPERATION_TYPES.includes('INCOME'));
  assert.equal(isReturnableOperation(
    op({ operation_type: 'INCOME', category: ' Parc\u00e9la recebida ' }) as never), true);
  const offline = readFileSync('features/wallet/services/walletOfflineStore.ts', 'utf8');
  assert.ok(offline.includes('isReturnableOperation(op)'));
  // Falha da posição não derruba a visão geral.
  assert.ok(service.includes('Promise.allSettled'));
  assert.ok(service.includes('returnableUnavailable'));
});

test('achado 2: financiado no cartão não duplica em resumo, painel nem home', () => {
  const legacyOps = [
    op({ id: 'leg', operation_type: 'LOAN_DISBURSEMENT', amount: 1000, category: 'Empréstimo concedido', contract_id: 'ct-cartao' }),
  ];
  const overview = getWalletSpendingOverview(
    expenses as never, '2026-12', 4, legacyOps as never, {}, today, ['ct-cartao']);
  assert.equal(overview.returnableAmount, 1000); // só a despesa do cartão
  const summary = collectSummary({
    accounts: [{ id: 'a1', balance: 0 }], cards: [], expenses, installments: [],
    accountOperations: legacyOps, cardFundedLoanIds: ['ct-cartao'],
  }, { kind: 'overview' }, '2026-12', 1, today);
  assert.equal(summary.returnable, 1000);
  const panel = readFileSync('features/wallet/components/WalletInsightsPanel.tsx', 'utf8');
  assert.ok(panel.includes('cardFundedLoanIds={data.cardFundedLoanIds || []}'));
  const overviewPage = readFileSync('features/wallet/pages/WalletOverviewPage.tsx', 'utf8');
  assert.ok(overviewPage.includes('snapshot.cardFundedLoanIds || []'));
});

test('achados 4 e 6: contract_id vence em qualquer saída; PAYMENT só fatura é transferência', () => {
  const ops = [
    op({ id: 'p1', operation_type: 'PAYMENT', amount: 10, category: 'Cartão de crédito' }),
    op({ id: 'p2', operation_type: 'PAYMENT', amount: 20, category: 'Mercado' }),
    op({ id: 'p3', operation_type: 'PAYMENT', amount: 30, category: 'Cartão de crédito', contract_id: 'ct1' }),
    op({ id: 't1', operation_type: 'TRANSFER', to_account_id: 'a2', amount: 40, category: 'Transferência', contract_id: 'ct1' }),
    op({ id: 'l1', operation_type: 'LOAN_DISBURSEMENT', from_account_id: null, amount: 50, category: 'Empréstimo concedido' }),
  ];
  const entries = natureEntries({ expenses: [], operations: ops as never, scope: { kind: 'all' } });
  const byId = Object.fromEntries(entries.map(e => [e.id, e]));
  assert.equal(byId['operation:p1'].nature, 'transfer');
  assert.equal(byId['operation:p2'].nature, 'consumption');
  assert.equal(byId['operation:p2'].ambiguous, true);
  assert.equal(byId['operation:p3'].nature, 'returnable');
  assert.equal(byId['operation:t1'].nature, 'returnable');
  assert.equal(byId['operation:l1'].nature, 'returnable'); // sem conta, escopo geral
  const exp = natureEntries({
    expenses: [expense({ id: 'ec', card_id: 'c1', amount: 70, category: 'Mercado', contract_id: 'ct1' })],
    operations: [], scope: { kind: 'all' },
  });
  assert.equal(exp[0].nature, 'returnable');
});

test('achado 5: receita com contract_id ou categoria de retorno não é receita pessoal', () => {
  const base = { id: 'i2', operation_date: today, amount: 100, description: 'x', operation_type: 'INCOME' };
  assert.equal(isExternalIncome({ ...base, category: 'Salário', contract_id: 'ct1' }, []), false);
  assert.equal(isExternalIncome({ ...base, category: 'Retorno de empréstimo' }, []), false);
  assert.equal(isExternalIncome({ ...base, category: 'Salário', contract_id: null }, []), true);
});

test('achado 7: breakdown da conta usa a classificação canônica', () => {
  const ops = [
    op({ id: 'b1', amount: 100, category: 'Mercado', operation_date: '2026-12-10' }),
    op({ id: 'b2', amount: 900, category: 'Empréstimo a cliente', operation_date: '2026-12-10' }),
    op({ id: 'b3', amount: 800, category: 'Transferência entre contas', operation_date: '2026-12-10' }),
    op({ id: 'b4', amount: 700, category: 'Mercado', contract_id: 'ct1', operation_date: '2026-12-10' }),
  ];
  const breakdown = getAccountCategoryBreakdown('a1', '2026-12', ops as never);
  assert.equal(breakdown.total, 100);
});

test('achado 8: ambíguo do painel é calculado e exibido; radar classifica natureza', () => {
  const summary = collectSummary({
    accounts: [{ id: 'a1', balance: 0 }], cards: [], expenses, installments: [],
    accountOperations: operations, cardFundedLoanIds: [],
  }, { kind: 'overview' }, '2026-12', 1, today);
  assert.equal(summary.ambiguous, 300);
  const panel = readFileSync('features/wallet/components/WalletInsightsPanel.tsx', 'utf8');
  assert.ok(panel.includes('summary.ambiguous > 0'));
  const radar = readFileSync('features/wallet/components/BankNoticeSuggestion.tsx', 'utf8');
  for (const label of ["'RETURNABLE', 'Retornável'", "'TRANSFER', 'Transferência'",
    "'EXPENSE', 'Consumo'", "'INVOICE', 'Fatura'",
    "category: classification === 'RETURNABLE' ? 'Empréstimo concedido' : category",
    "type: 'TRANSFER'"]) {
    assert.ok(radar.includes(label), label);
  }
});

test('achados 8 e 9: teto persiste por usuário e sanea ao salvar', () => {
  assert.notEqual(consumptionCapStorageKey('u1'), consumptionCapStorageKey('u2'));
  assert.deepEqual(sanitizeConsumptionCap({ enabled: true, dailyLimit: -50, weeklyLimit: Number.NaN }),
    { enabled: true, dailyLimit: 150, weeklyLimit: 700 });
  assert.deepEqual(sanitizeConsumptionCap({ enabled: false, dailyLimit: 200.555, weeklyLimit: 99999999 }),
    { enabled: false, dailyLimit: 200.56, weeklyLimit: 1000000 });
  const card = readFileSync('features/wallet/components/WalletSpendingPeriodCard.tsx', 'utf8');
  assert.ok(card.includes('sanitizeConsumptionCap(input)'));
  assert.ok(card.includes('consumptionCapStorageKey(userId)'));
});

test('achado 6 (corrigido Codex 2): PAYMENT sem categoria é consumo sinalizado, não some', () => {
  const ops = [op({ id: 'p9', operation_type: 'PAYMENT', amount: 100, category: '' })];
  const result = computeSpendingPeriod({
    today, period: 'DAY', scope: { kind: 'all' }, expenses: [], operations: ops as never,
  });
  assert.equal(result.total, 100);
  assert.equal(result.transferAmount, 0);
  assert.equal(result.ambiguousAmount, 0);
  assert.equal(result.unclassifiedAmount, 100);
});

// --- Regressões da re-revisão (A1, A2) ---
import { normalizeOverviewSnapshot } from '../../features/wallet/services/walletOfflineStore';

test('A1: falha de funding marca indisponível e telas suprimem retornável', () => {
  const service = readFileSync('services/personalWallet.service.ts', 'utf8');
  assert.ok(service.includes("|| cardFundingResult.status !== 'fulfilled'"));
  for (const [file, marker] of [
    ['features/wallet/components/WalletSpendingPeriodCard.tsx', '!returnableUnavailable && result.returnableAmount'],
    ['features/wallet/pages/WalletReportPage.tsx', '!snapshot?.returnableUnavailable && report.spending.returnableAmount'],
    ['features/wallet/components/WalletInsightsPanel.tsx', '!returnableUnavailable && (summary.returnable'],
    ['features/wallet/pages/WalletOverviewPage.tsx', 'returnableUnavailable={Boolean(snapshot?.returnableUnavailable)'],
  ] as const) {
    assert.ok(readFileSync(file, 'utf8').includes(marker), file);
  }
});

test('A1: snapshot offline antigo sem posição vira indisponível, sem fallback parcial', () => {
  const old = { expenses: [], spendingOperations: [{ id: 'x' }] } as never;
  const normalized = normalizeOverviewSnapshot(old);
  assert.equal(normalized?.returnableUnavailable, true);
  assert.deepEqual(normalized?.returnableOperations, []);
  const fresh = {
    returnableOperations: [], cardFundedLoanIds: [], returnableUnavailable: false,
  } as never;
  assert.equal(normalizeOverviewSnapshot(fresh)?.returnableUnavailable, false);
  const overview = readFileSync('features/wallet/pages/WalletOverviewPage.tsx', 'utf8');
  assert.ok(!overview.includes('snapshot?.returnableOperations || snapshot?.spendingOperations'));
});

test('A2: não-classificado separado do ambíguo genérico nas três leituras', () => {
  const ops = [
    op({ id: 'u1', operation_type: 'PAYMENT', amount: 100, category: '' }),
    expense({ id: 'g1', card_id: 'c1', amount: 300, category: 'Empréstimos' }),
  ];
  const period = computeSpendingPeriod({
    today, period: 'DAY', scope: { kind: 'all' },
    expenses: [ops[1]] as never, operations: [ops[0]] as never,
  });
  assert.equal(period.ambiguousAmount, 300);
  assert.equal(period.unclassifiedAmount, 100);
  assert.equal(period.total, 400); // ambíguo + sem categoria, ambos no consumo
  const overview = getWalletSpendingOverview(
    [ops[1]] as never, '2026-12', 4, [ops[0]] as never, {}, today);
  assert.equal(overview.ambiguousAmount, 300);
  assert.equal(overview.unclassifiedAmount, 100);
  const summary = collectSummary({
    accounts: [{ id: 'a1', balance: 0 }], cards: [], expenses: [ops[1]], installments: [],
    accountOperations: [ops[0]], cardFundedLoanIds: [],
  }, { kind: 'overview' }, '2026-12', 1, today);
  assert.equal(summary.ambiguous, 300);
  assert.equal(summary.unclassified, 100);
  const report = readFileSync('features/wallet/pages/WalletReportPage.tsx', 'utf8');
  assert.ok(report.includes('<PrivateMoney value={formatMoney(report.spending.ambiguousAmount)} />'));
  assert.ok(report.includes('pagamento sem categoria, dentro do consumo'));
});

// --- Regressões da revisão Codex 25/12 (achados 1-4) ---
import { SPENDING_OPERATION_TYPES } from '../../features/wallet/domain/walletSpendingCanonical.mjs';

test('Codex 1: retorno INCOME/RECEIPT passa pela consulta de produção e volta no período', () => {
  const all = [
    op({ id: 'ret-income', operation_type: 'INCOME', from_account_id: null, to_account_id: 'a1', amount: 650, category: 'Outros', contract_id: 'ct1' }),
    op({ id: 'ret-receipt', operation_type: 'RECEIPT', from_account_id: null, to_account_id: 'a1', amount: 200, category: 'Parcela recebida' }),
    op({ id: 'ret-repayment', operation_type: 'LOAN_REPAYMENT', from_account_id: null, to_account_id: 'a1', amount: 100, category: 'Parcela recebida', contract_id: 'ct1' }),
    op({ id: 'salario2', operation_type: 'INCOME', from_account_id: null, to_account_id: 'a1', amount: 3000, category: 'Salário' }),
    op({ id: 'gasto', operation_type: 'EXPENSE', amount: 50, category: 'Mercado' }),
  ] as never[];
  // Simula a consulta de produção: só os tipos canônicos chegam ao período.
  const fetched = all.filter(o =>
    (SPENDING_OPERATION_TYPES as readonly string[]).includes(
      (o as { operation_type: string }).operation_type));
  assert.equal(fetched.length, all.length);
  const result = computeSpendingPeriod({
    today, period: 'DAY', scope: { kind: 'all' }, expenses: [], operations: fetched,
  });
  assert.equal(result.returnedAmount, 950); // 650 + 200 + 100; salário fora
  assert.equal(result.total, 50);
  // Online e offline usam a mesma constante (sem lista divergente).
  const service = readFileSync('services/personalWallet.service.ts', 'utf8');
  assert.ok(service.includes(".in('operation_type', [...SPENDING_OPERATION_TYPES])"));
  const offline = readFileSync('features/wallet/services/walletOfflineStore.ts', 'utf8');
  assert.ok(offline.includes('SPENDING_OPERATION_TYPES'));
});

test('Codex 2: PAYMENT Outros/vazia entra no consumo e no teto, sinalizado', () => {
  for (const category of ['Outros', '']) {
    const ops = [op({ id: 'divida2', operation_type: 'PAYMENT', amount: 200, category })];
    const result = computeSpendingPeriod({
      today, period: 'DAY', scope: { kind: 'all' }, expenses: [], operations: ops as never,
    });
    assert.equal(result.total, 200, category || '(vazia)');
    assert.equal(result.unclassifiedAmount, 200);
    assert.equal(result.transferAmount, 0);
    // Teto enxerga o valor: 200 sobre limite de 150 = estourado.
    assert.equal(evaluateCap(result.total, 150, true).status, 'over');
    const overview = getWalletSpendingOverview(
      [] as never, '2026-12', 4, ops as never, {}, today);
    assert.equal(overview.total, 200);
    assert.equal(overview.unclassifiedAmount, 200);
    const summary = collectSummary({
      accounts: [{ id: 'a1', balance: 0 }], cards: [], expenses: [], installments: [],
      accountOperations: ops, cardFundedLoanIds: [],
    }, { kind: 'overview' }, '2026-12', 1, today);
    assert.equal(summary.total, 200);
    assert.equal(summary.unclassified, 200);
  }
});

test('Codex 3 e 4: já corrigidos no commit — falha de funding indisponível e privacidade', () => {
  const service = readFileSync('services/personalWallet.service.ts', 'utf8');
  assert.ok(service.includes("const returnableUnavailable = returnableResult.status !== 'fulfilled'"));
  assert.ok(service.includes("|| cardFundingResult.status !== 'fulfilled'"));
  const report = readFileSync('features/wallet/pages/WalletReportPage.tsx', 'utf8');
  assert.ok(report.includes('<PrivateMoney value={formatMoney(report.spending.ambiguousAmount)} />'));
  assert.ok(report.includes('<PrivateMoney value={formatMoney(report.spending.unclassifiedAmount)} />'));
  assert.ok(!/A conferir: \{formatMoney\(report\.spending\./.test(report));
});
