import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const container = process.env.CF_TEST_POSTGRES_CONTAINER;
if (!container || !/^[a-f0-9]{12,64}$/.test(container)) throw new Error('Use apenas o container PostgreSQL descartável do CI.');
const args = ['exec', '-i', container, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'capitalflow_test'];
const run = sql => execFileSync('docker',args,{input:sql,encoding:'utf8',timeout:10000}).trim();
const id = n => '10000000-0000-4000-8000-' + String(n).padStart(12,'0');
const owner=id(1),profile=id(3),source=id(5),account=id(6);
assert.equal(run('select current_database();'),'capitalflow_test');
assert.equal(run("select count(*) from information_schema.tables where table_schema='public';"),'0','database must be fresh');
run(readFileSync('tests/fixtures/sql/capital-source-transfer-schema.sql','utf8'));
run(readFileSync('tests/fixtures/sql/capital-source-transfer-baseline.sql','utf8'));
run(readFileSync('docs/migrations-candidatas/negative_capital_transfer.sql','utf8'));
assert.equal(run("select md5(prosrc) from pg_proc where oid=to_regprocedure('public.capital_source_transfer_to_wallet(uuid,uuid,uuid,numeric,uuid)');"),'e296ab461f94eddfa4ce3f71bcdb8ce7');

const sessions = new Set();
const session = (name, amount, key) => {
  assert.match(name,/^cf_transfer_[ab]$/);
  assert.match(amount,/^\d+\.\d{2}$/);
  const child=spawn('docker',args,{stdio:['pipe','pipe','pipe']});
  sessions.add(child);
  let stdout='',stderr='',closed=false,exitError=null;
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
  child.stdout.on('data',chunk=>stdout+=chunk);
  child.stderr.on('data',chunk=>stderr+=chunk);
  child.stdin.on('error',()=>{});
  const done=new Promise((resolve,reject)=>{
    child.once('error',error=>{ closed=true; exitError=error; reject(error); });
    child.once('close',code=>{
      sessions.delete(child);
      closed=true;
      if(code!==0) { exitError=new Error('PostgreSQL session failed: '+stderr); reject(exitError); }
      else {
        try {
          const rows=stdout.split(/\r?\n/).filter(line=>line.trim().startsWith('{')).map(line=>JSON.parse(line));
          assert.equal(rows.length,1);
          resolve(rows[0]);
        } catch(error) { reject(error); }
      }
    });
  });
  // Avoid an unhandled rejection while the other session is still blocked.
  done.catch(()=>{});
  child.stdin.write("set application_name='"+name+"'; set statement_timeout='15s'; set lock_timeout='12s'; select set_config('test.user','"+owner+"',false); select set_config('test.wallet','on',false); set role authenticated; begin; select capital_source_transfer_to_wallet('"+profile+"','"+source+"','"+account+"',"+amount+",'"+key+"');\n");
  return { done,finish:command=>child.stdin.end(command+';\n'), assertRunning:()=>{ if(exitError) throw exitError; if(closed) throw new Error('A sessão encerrou antes da observação do bloqueio: '+name); } };
};
const eventually=async(sql,activeSession)=>{
  const deadline=Date.now()+9000;
  do {
    activeSession.assertRunning();
    if(run(sql)==='1') return;
    await sleep(100);
  } while(Date.now()<deadline);
  throw new Error('Não foi observada a concorrência esperada: '+sql);
};
const race=async({amountA,keyA,amountB,keyB,rollbackA=false})=>{
  const a=session('cf_transfer_a',amountA,keyA);
  await eventually("select count(*) from pg_stat_activity where application_name='cf_transfer_a' and state='idle in transaction';",a);
  const b=session('cf_transfer_b',amountB,keyB);
  b.finish('commit');
  // The second invocation must actually wait for a PostgreSQL lock.
  await eventually("select count(*) from pg_stat_activity where application_name='cf_transfer_b' and wait_event_type='Lock';",b);
  a.finish(rollbackA?'rollback':'commit');
  return await Promise.all([a.done,b.done]);
};
const state=()=>JSON.parse(run("select json_build_object('source',(select balance from fontes where id='"+source+"'),'account',(select balance from personal_wallet_accounts where id='"+account+"'),'operations',(select count(*) from personal_wallet_account_operations),'transfers',(select count(*) from capital_source_wallet_transfers),'audits',(select count(*) from financial_balance_audit));"));

try {
  const [first,replay]=await race({amountA:'100.01',keyA:id(10),amountB:'100.01',keyB:id(10)});
  assert.equal(first.idempotent_replay,false);
  assert.equal(replay.idempotent_replay,true);
  assert.equal(first.operation_id,replay.operation_id);
  assert.deepEqual(state(),{source:-100.01,account:120.11,operations:1,transfers:1,audits:1});
  console.log('PASS: duas sessões, mesma chave, exatamente uma movimentação');

  const [second,third]=await race({amountA:'10.01',keyA:id(11),amountB:'20.02',keyB:id(12)});
  assert.equal(second.idempotent_replay,false);
  assert.equal(third.idempotent_replay,false);
  assert.notEqual(second.operation_id,third.operation_id);
  assert.deepEqual(state(),{source:-130.04,account:150.14,operations:3,transfers:3,audits:3});
  console.log('PASS: duas chaves distintas, centavos preservados, sem atualização perdida');

  const [rolledBack,committed]=await race({amountA:'4.00',keyA:id(13),amountB:'4.00',keyB:id(13),rollbackA:true});
  assert.equal(rolledBack.idempotent_replay,false);
  assert.equal(committed.idempotent_replay,false);
  assert.notEqual(rolledBack.operation_id,committed.operation_id);
  assert.deepEqual(state(),{source:-134.04,account:154.14,operations:4,transfers:4,audits:4});
  console.log('PASS: rollback concorrente, tentativa seguinte registra uma única vez');
} finally {
  for(const child of sessions) {
    child.stdin.destroy();
    child.kill('SIGTERM');
  }
}
