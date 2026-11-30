"""Gestão de despesas recorrentes contra PostgreSQL real local (schema clonado de produção, dados fictícios)."""
import sys, os, uuid
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'direct-origin'))
import cf, psycopg2

def setup(cur):
    uid, _ = cf.seed_user(cur); cf.act_as(cur, uid)
    acc = cf.seed_account(cur, uid, 'Conta QA', 1000)
    return uid, acc

def create(cur, acc, day=6, amount=126, start=None):
    start = start or "date_trunc('month', current_date)::date"
    oid = cf.one(cur, f"select public.personal_wallet_create_recurring_obligation('EXPENSE','Internet','Provedor QA','COMPANY','Outros',{amount},{day},'ACCOUNT',%s,{start})", acc)
    cf.sql(cur, "select public.personal_wallet_generate_recurring_obligations(date_trunc('month', current_date)::date, 3)")
    return oid

def payables(cur, oid):
    return cf.sql(cur, "select i.reference_month, p.status, p.amount, p.due_date, p.description from public.personal_wallet_recurring_obligation_issues i join public.personal_wallet_payables p on p.id=i.payable_id where i.obligation_id=%s order by 1", oid)

def run(name, fn):
    conn = cf.connect(); cur = conn.cursor()
    try:
        fn(cur); print('OK  ', name)
    except Exception as e:
        print('FAIL', name, '->', repr(e)); raise
    finally:
        conn.rollback(); conn.close()

def t_edit(cur):
    uid, acc = setup(cur); oid = create(cur, acc)
    n = cf.one(cur, "select public.personal_wallet_update_recurring_obligation(%s,'Internet fibra','Outro Provedor','COMPANY','Moradia',150.50,12,'ACCOUNT',%s)", oid, acc)
    rows = payables(cur, oid)
    assert n == 3 and len(rows) == 3, (n, rows)
    for _, status, amount, due, desc in rows:
        assert float(amount) == 150.50 and due.day == 12 and desc == 'Internet fibra' and status == 'PENDING', rows
    assert float(cf.one(cur, "select outstanding_balance from public.personal_wallet_payables p join public.personal_wallet_recurring_obligation_issues i on i.payable_id=p.id where i.obligation_id=%s limit 1", oid)) == 150.50

def t_edit_keeps_paid(cur):
    uid, acc = setup(cur); oid = create(cur, acc)
    first = cf.one(cur, "select payable_id from public.personal_wallet_recurring_obligation_issues where obligation_id=%s order by reference_month limit 1", oid)
    cf.sql(cur, "select public.personal_wallet_pay_payable(%s, 126, %s, null, %s)", first, acc, uuid.uuid4())
    cf.sql(cur, "select public.personal_wallet_update_recurring_obligation(%s,'Internet','Provedor QA','COMPANY','Outros',200,9,'ACCOUNT',%s)", oid, acc)
    rows = payables(cur, oid)
    assert float(rows[0][2]) == 126 and rows[0][1] == 'PAID', rows        # pago não muda
    assert float(rows[1][2]) == 200 and float(rows[2][2]) == 200, rows

def t_skip(cur):
    uid, acc = setup(cur); oid = create(cur, acc)
    m = cf.one(cur, "select date_trunc('month', current_date)::date")
    cf.sql(cur, "select public.personal_wallet_skip_recurring_issue(%s,%s)", oid, m)
    rows = payables(cur, oid)
    assert rows[0][1] == 'CANCELED' and rows[1][1] == 'PENDING', rows
    cf.sql(cur, "select public.personal_wallet_generate_recurring_obligations(date_trunc('month', current_date)::date, 3)")
    assert len(payables(cur, oid)) == 3 and payables(cur, oid)[0][1] == 'CANCELED'   # não recria

def t_skip_paid_blocked(cur):
    uid, acc = setup(cur); oid = create(cur, acc)
    first = cf.one(cur, "select payable_id from public.personal_wallet_recurring_obligation_issues where obligation_id=%s order by reference_month limit 1", oid)
    cf.sql(cur, "select public.personal_wallet_pay_payable(%s, 126, %s, null, %s)", first, acc, uuid.uuid4())
    try:
        cf.sql(cur, "select public.personal_wallet_skip_recurring_issue(%s, date_trunc('month', current_date)::date)", oid)
    except psycopg2.Error as e:
        assert 'pagamento' in str(e); return
    raise AssertionError('deveria bloquear')

def t_end(cur):
    uid, acc = setup(cur); oid = create(cur, acc)
    m = cf.one(cur, "select (date_trunc('month', current_date) + interval '1 month')::date")
    n = cf.one(cur, "select public.personal_wallet_end_recurring_obligation(%s,%s)", oid, m)
    assert n == 1 and len(payables(cur, oid)) == 2, payables(cur, oid)        # o 3º mês saiu
    cf.sql(cur, "select public.personal_wallet_generate_recurring_obligations(date_trunc('month', current_date)::date, 6)")
    assert len(payables(cur, oid)) == 2                                          # não gera depois do fim
    cf.sql(cur, "select public.personal_wallet_end_recurring_obligation(%s,null)", oid)
    cf.sql(cur, "select public.personal_wallet_generate_recurring_obligations(date_trunc('month', current_date)::date, 6)")
    assert len(payables(cur, oid)) == 6                                          # reaberta

def t_archive(cur):
    uid, acc = setup(cur); oid = create(cur, acc)
    cf.sql(cur, "select public.personal_wallet_archive_recurring_obligation(%s,true)", oid)
    r = cf.sql(cur, "select active, archived_at is not null from public.personal_wallet_recurring_obligations where id=%s", oid)[0]
    assert r == (False, True), r
    cf.sql(cur, "select public.personal_wallet_set_recurring_obligation_active(%s,true)", oid)   # reativar sem desarquivar não gera
    cf.sql(cur, "select public.personal_wallet_generate_recurring_obligations((date_trunc('month', current_date)+interval '3 month')::date, 3)")
    assert len(payables(cur, oid)) == 3
    cf.sql(cur, "select public.personal_wallet_archive_recurring_obligation(%s,false)", oid)
    assert cf.one(cur, "select archived_at is null from public.personal_wallet_recurring_obligations where id=%s", oid) is True

def t_delete(cur):
    uid, acc = setup(cur); oid = create(cur, acc)
    cf.sql(cur, "select public.personal_wallet_delete_recurring_obligation(%s)", oid)
    assert cf.one(cur, "select count(*) from public.personal_wallet_recurring_obligations where id=%s", oid) == 0
    assert cf.one(cur, "select count(*) from public.personal_wallet_payables where owner_user_id=%s", uid) == 0

def t_delete_blocked(cur):
    uid, acc = setup(cur); oid = create(cur, acc)
    first = cf.one(cur, "select payable_id from public.personal_wallet_recurring_obligation_issues where obligation_id=%s order by reference_month limit 1", oid)
    cf.sql(cur, "select public.personal_wallet_pay_payable(%s, 126, %s, null, %s)", first, acc, uuid.uuid4())
    try:
        cf.sql(cur, "select public.personal_wallet_delete_recurring_obligation(%s)", oid)
    except psycopg2.Error as e:
        assert 'pagamentos registrados' in str(e)
        return
    raise AssertionError('deveria bloquear')

def t_isolation(cur):
    uid, acc = setup(cur); oid = create(cur, acc)
    other, _ = cf.seed_user(cur); cf.act_as(cur, other)
    for q in ("select public.personal_wallet_delete_recurring_obligation(%s)",
              "select public.personal_wallet_archive_recurring_obligation(%s,true)",
              "select public.personal_wallet_end_recurring_obligation(%s,null)"):
        cur.execute("savepoint s")
        try:
            cf.sql(cur, q, oid)
        except psycopg2.Error as e:
            assert 'inexistente' in str(e), e
            cur.execute("rollback to savepoint s"); continue
        raise AssertionError('outro usuário não pode: ' + q)

def t_validation(cur):
    uid, acc = setup(cur); oid = create(cur, acc)
    for bad in ("0", "-5", "10.555"):
        cur.execute("savepoint s")
        try:
            cf.sql(cur, f"select public.personal_wallet_update_recurring_obligation(%s,'A','B','COMPANY','C',{bad},5,'ACCOUNT',%s)", oid, acc)
        except psycopg2.Error:
            cur.execute("rollback to savepoint s"); continue
        raise AssertionError('valor inválido aceito: ' + bad)

if __name__ == '__main__':
    for name, fn in [('editar propaga aos vencimentos futuros', t_edit), ('editar preserva vencimento pago', t_edit_keeps_paid),
                     ('remover um vencimento não recria', t_skip), ('remover vencimento pago é bloqueado', t_skip_paid_blocked),
                     ('encerrar para a geração e reabrir', t_end), ('arquivar pausa e esconde', t_archive),
                     ('excluir sem pagamentos limpa tudo', t_delete), ('excluir com pagamento é bloqueado', t_delete_blocked),
                     ('isolamento entre usuários', t_isolation), ('validações de valor', t_validation)]:
        run(name, fn)
    print('TODOS OK')
