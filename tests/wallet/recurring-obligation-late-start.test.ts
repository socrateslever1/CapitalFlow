import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { dueDayAlreadyPassed } from '../../components/wallet/RecurringObligationsPanel';

test('vencimento recorrente: dia já passado neste mês é reconhecido; hoje não é atraso', () => {
  assert.equal(dueDayAlreadyPassed(6, '2026-11-30'), true);
  assert.equal(dueDayAlreadyPassed(30, '2026-11-30'), false);
  assert.equal(dueDayAlreadyPassed(31, '2026-11-30'), false); // dia 31 em mês de 30 dias vence no dia 30
  assert.equal(dueDayAlreadyPassed(10, '2026-11-05'), false);
  assert.equal(dueDayAlreadyPassed(0, '2026-11-30'), false);
});

test('recorrência nova com dia passado começa no mês seguinte, salvo escolha de lançar em atraso', () => {
  const panel = fs.readFileSync('components/wallet/RecurringObligationsPanel.tsx', 'utf8');
  assert.match(panel, /dueDayAlreadyPassed\(Number\(form\.due_day\)\)&&lateChoice==='NEXT'\?nextMonthStart\(\):month\(\)/);
  assert.match(panel, /start_month:startMonth/);
  assert.match(panel, /generateRecurringObligations\(startMonth,3\)/);
  assert.match(panel, /useState<'NEXT'\|'NOW'>\('NEXT'\)/);
});
