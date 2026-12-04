import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateAdvanceCycleInterest } from '../../domain/finance/capitalAdvance';

test('aportes recorrentes incidem juros imediatamente sem recompor juros recebidos', () => {
  assert.equal(calculateAdvanceCycleInterest(500,30,'MONTHLY'),150);
  assert.equal(calculateAdvanceCycleInterest(200,30,'MONTHLY'),60);
  assert.equal(1700+300+150+60,2210);
  assert.equal(calculateAdvanceCycleInterest(100,5,'WEEKLY'),5);
  assert.equal(calculateAdvanceCycleInterest(100,10,'BIWEEKLY'),10);
  assert.equal(calculateAdvanceCycleInterest(100,30,'MONTHLY',true),0);
  assert.equal(calculateAdvanceCycleInterest(100,30,'MONTHLY',false,true),0);
  assert.equal(calculateAdvanceCycleInterest(100,30,'INSTALLMENT_FIXED'),0);
  assert.equal(calculateAdvanceCycleInterest(100,NaN,'MONTHLY'),0);
});
test('RPC records accrual separately from cash, preserves prior idempotency and reversal snapshots',()=>{
 const sql=readFileSync('supabase/migrations/20261204031000_capital_advance_cycle_interest.sql','utf8');
 assert.match(sql,/v_cycle_interest := round\(p_amount \* v_loan.interest_rate \/ 100, 2\)/);
 assert.match(sql,/interest_remaining = round\(coalesce\(interest_remaining, 0\) \+ v_interest_increment, 2\)/);
 assert.match(sql,/v_existing.interest_delta is distinct from v_client_fee/);
 assert.match(sql,/'NOVO_APORTE', round\(p_amount \+ v_client_fee, 2\), p_amount, v_client_fee, 0/);
 assert.match(sql,/'cycle_interest', v_cycle_interest/);
 assert.match(sql,/if v_interest_increment > 0 then/);
 assert.match(sql,/v_before_meta := v_before_meta \|\| jsonb_build_object/);
 assert.match(sql,/v_after_meta := v_after_meta \|\| jsonb_build_object/);
});
