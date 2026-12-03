"""Trilha jurídica: o log é gravado pela sessão do dono, nunca de outro usuário, e a versão forjável não é executável."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'direct-origin'))
import cf, psycopg2
conn = cf.connect(); cur = conn.cursor()
try:
    uid, pid = cf.seed_user(cur); other, opid = cf.seed_user(cur)
    doc = cf.one(cur, "insert into public.documentos_juridicos(profile_id, snapshot_json, hash_sha256) values (%s, '{}'::jsonb, 'abc123hash') returning id", pid)
    cur.execute("set local role authenticated"); cf.act_as(cur, uid)
    cur.execute("select public.registrar_log_juridico(%s, 'CREATE - Documento gerado', 'CREDOR', '10.0.0.1', 'Agente QA')", (doc,))
    cur.execute("reset role")
    row = cf.sql(cur, "select profile_id, action, actor_role, ip_origem, ip_address, user_agent, hash_no_momento, timestamp_assinatura is not null from public.logs_assinatura where documento_id=%s", doc)
    assert len(row) == 1 and row[0][:6] == (pid, 'CREATE - Documento gerado', 'CREDOR', '10.0.0.1', '10.0.0.1', 'Agente QA') and row[0][6] and row[0][7], row
    cur.execute("set local role authenticated"); cf.act_as(cur, other)
    cur.execute("savepoint s")
    try: cur.execute("select public.registrar_log_juridico(%s, 'X', 'CREDOR', 'ip', 'ua')", (doc,))
    except psycopg2.Error as e: assert "nao pertence" in str(e); cur.execute("rollback to savepoint s")
    else: raise AssertionError("outro usuário registrou log em documento alheio")
    cur.execute("savepoint s2")
    try: cur.execute("select public.registrar_log_juridico(%s, %s, 'forjado', 'CREDOR', 'ip', 'ua')", (doc, pid))
    except psycopg2.Error as e: assert "permission denied" in str(e); cur.execute("rollback to savepoint s2")
    else: raise AssertionError("a versão antiga (forjável) ainda é executável por usuários")
    cur.execute("reset role")
    assert cf.one(cur, "select count(*) from public.logs_assinatura where documento_id=%s", doc) == 1
    print("OK   trilha jurídica gravada pela sessão do dono")
finally:
    conn.rollback(); conn.close()
