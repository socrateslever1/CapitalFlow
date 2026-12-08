"""Regressão: pagar uma conta a pagar com saldo de uma conta falhava com "permission denied for table personal_wallet_account_operations"
porque a função rodava com os direitos de quem chama (sem INSERT na tabela de operações). Testa como o papel `authenticated` real."""
import sys, os, uuid
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'direct-origin'))
import cf, psycopg2

conn = cf.connect(); cur = conn.cursor()
try:
    uid, _ = cf.seed_user(cur); acc = cf.seed_account(cur, uid, "Conta QA", 700)
    pid = cf.one(cur, "insert into public.personal_wallet_payables(owner_user_id,creditor_name,description,amount,total_amount,outstanding_balance,due_date,status) values (%s,'Fulano','Divida QA',600,600,600,current_date,'PENDING') returning id", uid)
    other, _ = cf.seed_user(cur)
    cur.execute("set local role authenticated"); cf.act_as(cur, uid)
    cur.execute("select public.personal_wallet_pay_payable(%s, 600, %s, null, %s)", (pid, acc, uuid.uuid4()))
    res = cur.fetchone()[0]
    assert float(res["outstanding_balance"]) == 0, res
    cur.execute("reset role")
    assert float(cf.one(cur, "select balance from public.personal_wallet_accounts where id=%s", acc)) == 100
    assert cf.one(cur, "select status from public.personal_wallet_payables where id=%s", pid) == "PAID"
    assert cf.one(cur, "select count(*) from public.personal_wallet_account_operations where owner_user_id=%s and operation_type='PAYMENT'", uid) == 1
    # Outro usuário continua sem poder pagar a dívida alheia.
    pid2 = cf.one(cur, "insert into public.personal_wallet_payables(owner_user_id,creditor_name,description,amount,total_amount,outstanding_balance,due_date,status) values (%s,'X','Alheia',50,50,50,current_date,'PENDING') returning id", uid)
    cur.execute("set local role authenticated"); cf.act_as(cur, other)
    cur.execute("savepoint s")
    try: cur.execute("select public.personal_wallet_pay_payable(%s, 50, %s, null, %s)", (pid2, acc, uuid.uuid4()))
    except psycopg2.Error as e: assert "nao encontrad" in str(e).lower(), e; cur.execute("rollback to savepoint s")
    else: raise AssertionError("pagou dívida alheia")
    # Sem o módulo Carteira ativo, não paga.
    cur.execute("reset role")
    cf.sql(cur, "update public.user_modulos set ativo=false where user_id=%s and modulo_chave='carteira'", uid)
    cur.execute("set local role authenticated"); cf.act_as(cur, uid)
    cur.execute("savepoint s2")
    try: cur.execute("select public.personal_wallet_pay_payable(%s, 50, %s, null, %s)", (pid2, acc, uuid.uuid4()))
    except psycopg2.Error as e: cur.execute("rollback to savepoint s2")
    else: raise AssertionError("pagou com a Carteira desativada")
    print("OK   pagar conta com saldo da conta, como usuário real")
finally:
    conn.rollback(); conn.close()
