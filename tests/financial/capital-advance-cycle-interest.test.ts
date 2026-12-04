import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateAdvanceCycleInterest, canReceiveCapitalAdvance } from '../../domain/finance/capitalAdvance';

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

test('aportes repetidos preservam juros já recebidos e somam só o acréscimo', () => {
 let principal=1000, interest=300;
 for (const amount of [500,200]) { principal+=amount; interest+=calculateAdvanceCycleInterest(amount,30,'MONTHLY'); }
 assert.equal(principal,1700); assert.equal(interest,510); assert.equal(principal+interest,2210);
 assert.equal(90 + calculateAdvanceCycleInterest(100,30,'MONTHLY'),120);
 for (const status of ['RENEGOCIADO','CANCELADO','QUITADO','FINALIZADO','ARQUIVADO','ENCERRADO']) assert.equal(canReceiveCapitalAdvance(status,390),false);
 assert.equal(canReceiveCapitalAdvance('PENDING',Infinity),false);
});

test('capital edit delegates positive increments before the reduction-only recalculation', () => {
 const sql=readFileSync('supabase/migrations/20261204055015_canonical_incremental_capital_edit.sql','utf8');
 const route=sql.indexOf('public.process_wallet_capital_advance_v1(');
 assert.ok(route>0 && route<sql.indexOf('v_recurring:='));
 assert.doesNotMatch(sql,/public\.process_lend_more_atomic\(/);
 assert.match(sql,/c\.principal is distinct from p_expected_principal/);
 assert.match(sql,/edit_contract/);
});
