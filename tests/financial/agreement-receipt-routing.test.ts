import assert from 'node:assert/strict';
import { before, beforeEach, after, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite();
const u='10000000-0000-4000-8000-000000000001';
const p='20000000-0000-4000-8000-000000000001';
const l='30000000-0000-4000-8000-000000000001';
const g='30000000-0000-4000-8000-000000000002';
const i='30000000-0000-4000-8000-000000000003';
const old='40000000-0000-4000-8000-000000000001';
const target='40000000-0000-4000-8000-000000000002';
const a='50000000-0000-4000-8000-000000000001';
const k='60000000-0000-4000-8000-000000000001';
const q=async(sql:string)=>(await db.query(sql)).rows as Record<string,unknown>[];
const pay=(account:string|null=a,source:string|null=null,amount=350)=>db.exec(`select process_agreement_payment_routed('${k}','${g}','${i}',${amount},${account?"'"+account+"'":"null"},${source?"'"+source+"'":"null"},true,'2026-12-10')`);
const reverse=()=>db.exec(`select reverse_agreement_payment_atomic('${g}','${i}',null,'teste')`);
const state=async()=> (await q(`select (select balance::float8 from fontes where id='${old}') old,
(select balance::float8 from fontes where id='${target}') target,
(select balance::float8 from personal_wallet_accounts where id='${a}') account,
(select paid_amount::float8 from acordo_parcelas where id='${i}') paid,
(select count(*)::int from personal_wallet_account_operations) operations`))[0];
before(async()=>{
 await db.exec(`
 create role anon;create role authenticated;create schema auth;create schema private;create schema extensions;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;
 create table perfis(id uuid primary key,user_id uuid,supervisor_id uuid,interest_balance numeric default 0);
 create function private.financial_actor_can_access(x uuid) returns boolean language sql stable as $$select exists(select 1 from perfis where id=x and user_id=auth.uid())$$;
 create function private.financial_actor_profile_id() returns uuid language sql stable as $$select id from perfis where user_id=auth.uid() limit 1$$;
 create function can_access_personal_wallet() returns boolean language sql stable as $$select auth.uid()='${u}'::uuid$$;
 create table fontes(id uuid primary key,profile_id uuid,name text,type text,balance numeric,archived_at timestamptz);
 create table contratos(id uuid primary key,profile_id uuid,owner_id uuid,debtor_name text,source_id uuid references fontes(id) on delete set null,status text,acordo_ativo_id uuid,is_archived boolean default false,archived_at timestamptz);
 create table acordos_inadimplencia(id uuid primary key,loan_id uuid,profile_id uuid,status text,updated_at timestamptz);
 create table acordo_parcelas(id uuid primary key,acordo_id uuid,numero int,amount numeric,valor numeric,paid_amount numeric,valor_pago numeric,due_date date,data_vencimento date,status text,paid_at timestamptz,data_pagamento timestamptz);
 create table acordo_pagamentos(id uuid primary key,acordo_id uuid,parcela_id uuid,profile_id uuid,source_id uuid,amount numeric,paid_at timestamptz,idempotency_key text unique,payment_group_id uuid,principal_amount numeric,late_fee_amount numeric,profit_source_id uuid,reversed_at timestamptz,reversed_by uuid,reversal_reason text);
 create table personal_wallet_accounts(id uuid primary key,owner_user_id uuid,nickname text,bank_name text,balance numeric,capital_source_id uuid,archived_at timestamptz,updated_at timestamptz);
 create table personal_wallet_reset_archives(owner_user_id uuid,restored_at timestamptz,hidden_ids jsonb);
 create table capital_source_wallet_references(source_id uuid,owner_user_id uuid,target_kind text,target_id uuid);
 create table wallet_receipt_destinations(idempotency_key uuid primary key,owner_user_id uuid,loan_id uuid,account_id uuid,destination_source_id uuid,applied_at timestamptz,applied_kind text,applied_amount numeric,principal_paid numeric,interest_paid numeric,late_fee_paid numeric,principal_source_id uuid,profit_source_id uuid,routed_source_id uuid,reversed_at timestamptz,reversal_idempotency_key uuid);
 create table transacoes(id uuid primary key,profile_id uuid,loan_id uuid,source_id uuid,type text,amount numeric,principal_delta numeric,interest_delta numeric,late_fee_delta numeric,date date,notes text,category text,idempotency_key text unique,operator_id uuid,payment_type text,meta jsonb,created_at timestamptz default now(),reversed_of_transaction_id uuid,original_tx_id uuid);
 create table personal_wallet_account_operations(id uuid primary key default gen_random_uuid(),owner_user_id uuid,request_id uuid,operation_type text,from_account_id uuid,to_account_id uuid,amount numeric,description text,category text,operation_date date,occurred_at timestamptz,contract_id uuid,voided_at timestamptz,unique(owner_user_id,request_id));
 create function wallet_keep_capital_mirror() returns trigger language plpgsql as $$begin if new.capital_source_id is not null then update fontes set balance=new.balance where id=new.capital_source_id;end if;return new;end$$;
 create trigger mirror after update of balance on personal_wallet_accounts for each row execute function wallet_keep_capital_mirror();
 -- Test adapter for the existing routing-registration RPC; the new receipt, reversal and authorization code is the actual migration.
 create function personal_wallet_set_receipt_destination(k uuid,l uuid,a uuid,s uuid) returns void language sql as $$insert into wallet_receipt_destinations(idempotency_key,owner_user_id,loan_id,account_id,destination_source_id) values(k,auth.uid(),l,a,s)$$;
 `);
 await db.exec(readFileSync('supabase/migrations/20261212003000_agreement_explicit_receipt_destination.sql','utf8'));
});
after(async()=>db.close());
beforeEach(async()=>{
 await db.exec(`truncate acordo_pagamentos,acordo_parcelas,acordos_inadimplencia,contratos,fontes,perfis,personal_wallet_accounts,personal_wallet_account_operations,wallet_receipt_destinations,transacoes,capital_source_wallet_references,personal_wallet_reset_archives;
 select set_config('test.user','${u}',false);
 insert into perfis(id,user_id) values('${p}','${u}');
 insert into fontes values('${old}','${p}','Origem antiga','OWN',1000,now()),('${target}','${p}','Capital ativo','OWN',400,null);
 insert into contratos(id,profile_id,owner_id,debtor_name,source_id,status,acordo_ativo_id) values('${l}','${p}','${p}','Cliente fictício','${old}','EM_ACORDO','${g}');
 insert into acordos_inadimplencia(id,loan_id,profile_id,status) values('${g}','${l}','${p}','ATIVO');
 insert into acordo_parcelas(id,acordo_id,numero,amount,valor,paid_amount,valor_pago,due_date,status) values('${i}','${g}',1,350,350,0,0,'2026-12-10','PENDENTE');
 insert into personal_wallet_accounts(id,owner_user_id,nickname,balance) values('${a}','${u}','Banco teste',200);`);
});
test('archived origin does not receive; exact destination, replay and reversal',async()=>{
 await pay(); await pay();
 assert.deepEqual(await state(),{old:1000,target:400,account:550,paid:350,operations:1});
 assert.equal((await q("select meta->>'destination_name' as name from transacoes"))[0].name,'Banco teste');
 await reverse();
 assert.deepEqual(await state(),{old:1000,target:400,account:200,paid:0,operations:2});
 assert.equal((await q('select sum(amount)::float8 as net from transacoes'))[0].net,0);
});
test('deleted origin does not block explicit active capital destination',async()=>{
 await db.exec(`delete from fontes where id='${old}'`);
 await pay(null,target);
 assert.deepEqual(await state(),{old:null,target:750,account:200,paid:350,operations:0});
 await reverse();
 assert.deepEqual(await state(),{old:null,target:400,account:200,paid:0,operations:0});
});
test('no destination and archived destination reject without mutations',async()=>{
 await assert.rejects(pay(null,null));
 await assert.rejects(pay(null,old));
 assert.deepEqual(await state(),{old:1000,target:400,account:200,paid:0,operations:0});
 assert.equal((await q('select count(*)::int as n from wallet_receipt_destinations'))[0].n,0);
});
test('cross-profile actor cannot receive',async()=>{
 await db.exec("select set_config('test.user','10000000-0000-4000-8000-000000000009',false)");
 await assert.rejects(pay());
 assert.deepEqual(await state(),{old:1000,target:400,account:200,paid:0,operations:0});
});
test('reused key cannot change destination or amount',async()=>{
 await pay();
 await assert.rejects(pay(null,target));
 await assert.rejects(pay(a,null,349));
 assert.deepEqual(await state(),{old:1000,target:400,account:550,paid:350,operations:1});
});
test('insufficient balance rejects reversal atomically',async()=>{
 await pay();
 await db.exec(`update personal_wallet_accounts set balance=100 where id='${a}'`);
 await assert.rejects(reverse());
 assert.deepEqual(await state(),{old:1000,target:400,account:100,paid:350,operations:1});
});
