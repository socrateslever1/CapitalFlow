import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(file,'utf8');
const sql = read('supabase/migrations/20261113061000_capital_source_to_wallet_transfer.sql');

test('RPC de capital é idempotente, transacional, autorizada e exclui crédito de cartão', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.capital_source_wallet_transfers/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON public\.capital_source_wallet_transfers FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /NOT public\.is_platform_super_admin\(\)/);
  assert.match(sql, /p\.user_id=v_owner/);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /FOR UPDATE/);
  assert.match(sql, /v_old\.amount IS DISTINCT FROM v_amount/);
  assert.match(sql, /v_source\.balance < v_amount/);
  assert.match(sql, /v_source\.type IN \('CARD','MISTO'\)/);
  assert.match(sql, /personal_wallet_reset_archives/);
  assert.match(sql, /v_account\.capital_source_id=p_source_id/);
  assert.match(sql, /capital_source_wallet_references/);
  assert.match(sql, /UPDATE public\.fontes/);
  assert.match(sql, /UPDATE public\.personal_wallet_accounts/);
  assert.match(sql, /'CAPITAL_TRANSFER'/);
  assert.doesNotMatch(sql, /DELETE FROM public\.(fontes|contratos|financial_operations)/i);
});

test('frontend abre modal em Fontes e Contas para o titular autenticado (sem contas DEMO/equipe)', () => {
  const accounts=read('features/wallet/pages/WalletAccountsPage.tsx');
  const accountDetail=read('components/wallet/AccountDetailsPage.tsx');
  const sources=read('pages/SourcesPage.tsx');
  const card=read('components/cards/SourceCard.tsx');
  const modal=read('features/wallet/components/CapitalSourceTransferModal.tsx');
  const service=read('services/personalWallet.service.ts');
  assert.match(accounts, /!activeUser\?\.supervisor_id/);
  assert.match(sources, /!activeUser\?\.supervisor_id/);
  assert.match(accountDetail, /CapitalSourceTransferModal/);
  assert.match(sources, /onTransferToAccount=/);
  assert.match(card, /Transferir para conta/);
  assert.match(modal, /não envia Pix nem transfere dinheiro no banco/);
  assert.match(modal, /requestId\.current/);
  assert.match(service, /supabase\.rpc\('capital_source_transfer_to_wallet'/);
  assert.match(accountDetail, /getMovableCapitalTotal/);
  assert.doesNotMatch(accounts, /Adicionar carteira física/);
});

test('saldo insuficiente é aviso contábil, não bloqueio da transferência', () => {
  const domain = read('features/wallet/domain/capitalSourceTransfer.ts');
  const migration = read('supabase/migrations/20261129180217_allow_negative_capital_source_wallet_transfer.sql');
  const sources = read('pages/SourcesPage.tsx');
  assert.match(domain, /Saldo zero ou negativo continua sendo uma posição contábil válida/);
  assert.doesNotMatch(domain, /source\.balance\)\s*>\s*0/);
  assert.doesNotMatch(domain, /excede o saldo da fonte/);
  assert.match(migration, /balance IS NOT DISTINCT FROM v_source\.balance/);
  assert.doesNotMatch(migration, /balance\s*>=\s*v_amount/);
  assert.match(sources, /disabled=\{!transferAccounts \|\| transferAccounts\.length === 0\}/);
});

test('a interface distingue movimentação de Capital de receita bancária', () => {
  const statement=read('components/wallet/accountStatementDomain.ts');
  const income=read('features/wallet/domain/walletIncomeHistory.ts');
  assert.match(statement, /operation\.operation_type === 'CAPITAL_TRANSFER'/);
  assert.match(statement, /Transferência do Capital/);
  assert.match(income, /op\.operation_type !== 'INCOME'/);
});

test('campos de financiamento evitam coluna órfã no celular e distribuem 3 colunas em telas maiores', () => {
  const fields=read('components/forms/LoanFundingCostFields.tsx');
  assert.match(fields, /grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3/);
  assert.match(fields, /col-span-2 sm:col-span-1/);
});


test('PostgreSQL isolado: candidata de transferência negativa, replay, autorização e rollback', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const id = n => '10000000-0000-4000-8000-' + String(n).padStart(12,'0');
  const owner=id(1), other=id(2), profile=id(3), otherProfile=id(4),
    source=id(5), account=id(6), otherAccount=id(7), otherSource=id(8), mirror=id(9);
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;
      create table platform_admins(user_id uuid,role text);
      create function is_platform_super_admin() returns boolean language sql stable as $$select exists(select 1 from platform_admins where user_id=auth.uid() and role='SUPER_ADMIN')$$;
      create function can_access_personal_wallet() returns boolean language sql stable as $$select auth.uid() is not null and current_setting('test.wallet',true)='on'$$;
      create table perfis(id uuid primary key,user_id uuid references auth.users(id));
      create table fontes(id uuid primary key,profile_id uuid references perfis(id),name text not null,type text,balance numeric,archived_at timestamptz);
      create table personal_wallet_accounts(id uuid primary key,owner_user_id uuid references auth.users(id),balance numeric(14,2) not null,capital_source_id uuid references fontes(id),archived_at timestamptz,updated_at timestamptz);
      create table personal_wallet_reset_archives(owner_user_id uuid primary key references auth.users(id),hidden_ids jsonb,restored_at timestamptz);
      create table capital_source_wallet_references(source_id uuid references fontes(id),owner_user_id uuid references auth.users(id),target_kind text check(target_kind in ('ACCOUNT','CARD')),target_id uuid,primary key(source_id,target_kind,target_id),unique(owner_user_id,target_kind,target_id));
      create table personal_wallet_account_operations(id uuid primary key default gen_random_uuid(),owner_user_id uuid references auth.users(id),request_id uuid not null,operation_type text check(operation_type='CAPITAL_TRANSFER'),from_account_id uuid references personal_wallet_accounts(id),to_account_id uuid references personal_wallet_accounts(id),amount numeric(14,2) not null check(amount>0),description text not null check(char_length(btrim(description)) between 1 and 240),category text,operation_date date,occurred_at timestamptz,unique(owner_user_id,request_id),check(from_account_id is null and to_account_id is not null));
      create table capital_source_wallet_transfers(request_id uuid primary key,owner_user_id uuid not null references auth.users(id),profile_id uuid not null references perfis(id),source_id uuid not null references fontes(id),account_id uuid not null references personal_wallet_accounts(id),wallet_operation_id uuid not null unique references personal_wallet_account_operations(id),amount numeric(14,2) not null check(amount>0));
      alter table fontes enable row level security;
      alter table personal_wallet_accounts enable row level security;
      alter table capital_source_wallet_transfers enable row level security;
      alter table personal_wallet_account_operations enable row level security;
      create table financial_balance_audit(entity_id uuid,delta numeric);
      create function test_audit() returns trigger language plpgsql as $$begin if new.balance is distinct from old.balance then insert into financial_balance_audit values(new.id,new.balance-old.balance); end if; return new; end$$;
      create trigger source_audit after update of balance on fontes for each row execute function test_audit();
      create function test_mirror() returns trigger language plpgsql as $$begin if new.capital_source_id is not null then update fontes set balance=new.balance where id=new.capital_source_id and balance is distinct from new.balance; end if; return new; end$$;
      create trigger wallet_mirror after update of balance on personal_wallet_accounts for each row execute function test_mirror();
      insert into auth.users values ('${owner}'),('${other}');
      insert into perfis values ('${profile}','${owner}'),('${otherProfile}','${other}');
      insert into platform_admins values ('${owner}','SUPER_ADMIN');
      insert into fontes values ('${source}','${profile}','Fonte','BANK',0,null),('${otherSource}','${otherProfile}','Outra','BANK',100,null),('${mirror}','${profile}','Espelho','BANK',20.10,null);
      insert into personal_wallet_accounts values ('${account}','${owner}',20.10,null,null,now()),('${otherAccount}','${other}',90,null,null,now());
      select set_config('test.user','${owner}',false),set_config('test.wallet','on',false);
    `);
    await db.exec(read('tests/fixtures/sql/capital-source-transfer-baseline.sql'));
    const candidate = read('docs/migrations-candidatas/negative_capital_transfer.sql');
    // PostgreSQL preserves the literal body line endings. Normalize only CRLF to LF;
    // these fixed hashes still identify the exact known SQL, not arbitrary definitions.
    const bodyHash = async () => (await db.query("select md5(replace(prosrc, chr(13)||chr(10), chr(10))) as hash from pg_proc where oid=to_regprocedure('public.capital_source_transfer_to_wallet(uuid,uuid,uuid,numeric,uuid)')")).rows[0].hash;
    assert.equal(await bodyHash(),'cd6eca0aee23739b29f810f94fbd5087');
    await db.exec(candidate);
    assert.equal(await bodyHash(),'e296ab461f94eddfa4ce3f71bcdb8ce7');
    await db.exec(candidate); // safe reapplication
    const invoke = async ({actor=owner,role='authenticated',p=profile,s=source,a=account,amount='100.01',request=id(10),wallet='on'}={}) => {
      await db.query("select set_config('test.user',$1,false),set_config('test.wallet',$2,false)",[actor,wallet]);
      await db.exec('set role '+role);
      try {
        return (await db.query('select capital_source_transfer_to_wallet($1::uuid,$2::uuid,$3::uuid,$4::numeric,$5::uuid) as result',[p,s,a,amount,request])).rows[0].result;
      } finally { await db.exec('reset role'); }
    };
    const state = async () => (await db.query(`select
      (select balance::text from fontes where id='${source}') as source,
      (select balance::text from personal_wallet_accounts where id='${account}') as account,
      (select count(*)::int from capital_source_wallet_transfers) as transfers,
      (select count(*)::int from personal_wallet_account_operations) as operations,
      (select count(*)::int from financial_balance_audit) as audits`)).rows[0];
    const first=await invoke();
    assert.equal(first.idempotent_replay,false);
    assert.deepEqual(await state(),{source:'-100.01',account:'120.11',transfers:1,operations:1,audits:1});
    const replay=await invoke();
    assert.equal(replay.idempotent_replay,true);
    assert.equal(replay.operation_id,first.operation_id);
    const next=await invoke({amount:'0.99',request:id(11)});
    assert.equal(next.idempotent_replay,false);
    const expected={source:'-101.00',account:'121.10',transfers:2,operations:2,audits:2};
    assert.deepEqual(await state(),expected);
    await assert.rejects(invoke({amount:'100.02'}),/reutilizado/i);
    for (const amount of ['0','-1','1.001','NaN','Infinity','-Infinity','1000000000000'])
      await assert.rejects(invoke({amount,request:id(12)}),/valor positivo/i);
    await assert.rejects(invoke({actor:other,p:otherProfile,s:otherSource,a:otherAccount,request:id(12)}),/não autorizada/i);
    await assert.rejects(invoke({role:'anon',request:id(12)}),/permission denied/i);
    await assert.rejects(invoke({wallet:'off',request:id(12)}),/não autorizada/i);
    await assert.rejects(invoke({a:otherAccount,request:id(12)}),/indisponível/i);
    await assert.rejects(invoke({s:otherSource,request:id(12)}),/indisponível/i);
    await db.exec(`update fontes set type='CARD' where id='${source}'`);
    await assert.rejects(invoke({request:id(12)}),/cartão/i);
    await db.exec(`update fontes set type='BANK' where id='${source}'; insert into capital_source_wallet_references values ('${source}','${owner}','ACCOUNT','${account}')`);
    await assert.rejects(invoke({request:id(12)}),/não duplique/i);
    await db.exec('delete from capital_source_wallet_references');
    await db.exec(`insert into personal_wallet_reset_archives values ('${owner}',jsonb_build_object('accounts',jsonb_build_array('${account}')),null)`);
    await assert.rejects(invoke({request:id(12)}),/oculta/i);
    await db.exec('delete from personal_wallet_reset_archives');
    await db.exec(`update personal_wallet_accounts set capital_source_id='${mirror}' where id='${account}'`);
    await assert.rejects(invoke({request:id(12)}),/divergentes/i);
    await db.exec(`update personal_wallet_accounts set capital_source_id=null where id='${account}'`);
    // Force failure AFTER both balance writes; neither the balances nor their audit may survive.
    await db.exec(`alter table personal_wallet_account_operations add constraint reject_test_insert check (amount<>7.77)`);
    await assert.rejects(invoke({amount:'7.77',request:id(12)}),/reject_test_insert/i);
    assert.deepEqual(await state(),expected);
    assert.deepEqual((await db.query('select distinct operation_type from personal_wallet_account_operations')).rows,[{operation_type:'CAPITAL_TRANSFER'}]);
    assert.deepEqual((await db.query("select has_function_privilege('anon','public.capital_source_transfer_to_wallet(uuid,uuid,uuid,numeric,uuid)','EXECUTE') as anon,has_function_privilege('authenticated','public.capital_source_transfer_to_wallet(uuid,uuid,uuid,numeric,uuid)','EXECUTE') as authenticated")).rows,[{anon:false,authenticated:true}]);
  } finally { await db.close(); }
});
