"""Regressão: despesa de cartão sem request id (11 argumentos) como papel `authenticated` real."""
import sys, os, uuid
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'direct-origin'))
import cf, psycopg2
conn = cf.connect(); cur = conn.cursor()
try:
    uid, _ = cf.seed_user(cur); card = cf.seed_card(cur, uid, "Cartão QA", 3000, 0); acc = cf.seed_account(cur, uid, "Conta QA", 100)
    other, _ = cf.seed_user(cur); ocard = cf.seed_card(cur, other, "Cartão alheio", 3000, 0)
    cur.execute("set local role authenticated"); cf.act_as(cur, uid)
    cur.execute("select public.personal_wallet_create_expense('Ajuste',40,'Outros',current_date,null,null,%s,'PENDING',1,null,'n')", (card,))
    eid = cur.fetchone()[0]; assert eid
    cur.execute("reset role")
    assert float(cf.one(cur, "select current_bill from public.personal_wallet_cards where id=%s", card)) == 40
    cur.execute("set local role authenticated"); cf.act_as(cur, uid)
    for args, why in (((ocard,), "cartão de outro usuário"),):
        cur.execute("savepoint s")
        try: cur.execute("select public.personal_wallet_create_expense('X',10,'Outros',current_date,null,null,%s,'PENDING',1,null,null)", args)
        except psycopg2.Error as e: assert "cartao ativo nao encontrado" in str(e).lower() or "cartao" in str(e).lower(), e; cur.execute("rollback to savepoint s")
        else: raise AssertionError("lançou em " + why)
    cur.execute("savepoint s2")
    try: cur.execute("select public.personal_wallet_create_expense('X',10,'Outros',current_date,null,%s,%s,'PENDING',1,null,null)", (acc, card))
    except psycopg2.Error: cur.execute("rollback to savepoint s2")
    else: raise AssertionError("aceitou conta e cartão juntos")
    cur.execute("reset role"); cf.sql(cur, "update public.user_modulos set ativo=false where user_id=%s and modulo_chave='carteira'", uid)
    cur.execute("set local role authenticated"); cf.act_as(cur, uid)
    cur.execute("savepoint s3")
    try: cur.execute("select public.personal_wallet_create_expense('X',10,'Outros',current_date,null,null,%s,'PENDING',1,null,null)", (card,))
    except psycopg2.Error: cur.execute("rollback to savepoint s3")
    else: raise AssertionError("lançou com a Carteira desativada")
    print("OK   despesa de cartão sem request id, como usuário real")
finally:
    conn.rollback(); conn.close()
