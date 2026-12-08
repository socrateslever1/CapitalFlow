"""Integração com chats (Claude/ChatGPT): links, escopos, ferramentas, aprovação no app e auditoria.
PostgreSQL real e local (schema clonado de produção, dados fictícios)."""
import sys, os, json, uuid
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'direct-origin'))
import cf, psycopg2

def new_token(cur, uid, scopes=("read", "write", "money"), name="Teste"):
    cf.act_as(cur, uid)
    r = cf.one(cur, "select public.create_integration_token(%s, %s::text[])", name, list(scopes))
    return r if isinstance(r, dict) else json.loads(r)

def call(cur, secret, tool, args=None):
    r = cf.one(cur, "select public.integration_call(%s, %s, %s::jsonb)", secret, tool, json.dumps(args or {}))
    return r if isinstance(r, dict) else json.loads(r)

def setup(cur, balance=1000):
    uid, _ = cf.seed_user(cur)
    acc = cf.seed_account(cur, uid, "Conta QA", balance)
    return uid, acc

def run(name, fn):
    conn = cf.connect(); cur = conn.cursor()
    try:
        fn(cur); print("OK  ", name)
    except Exception as e:
        print("FAIL", name, "->", repr(e)); raise
    finally:
        conn.rollback(); conn.close()

def bal(cur, acc): return float(cf.one(cur, "select balance from public.personal_wallet_accounts where id=%s", acc))

def t_token_lifecycle(cur):
    uid, acc = setup(cur); t = new_token(cur, uid)
    assert t["secret"].startswith("cfk_") and len(t["secret"]) == 68 and t["prefix"] == t["secret"][:8], t
    stored = cf.sql(cur, "select token_hash, token_prefix from public.integration_tokens where id=%s", t["id"])[0]
    assert stored[0] != t["secret"] and t["secret"] not in stored[0] and len(stored[0]) == 64, "o segredo não pode ser guardado"
    assert call(cur, t["secret"], "listar_contas")["ok"] is True
    cf.sql(cur, "select public.revoke_integration_token(%s)", t["id"])
    r = call(cur, t["secret"], "listar_contas"); assert r["ok"] is False and "revogado" in r["erro"], r
    for bad in ("", "cfk_xyz", "cfk_" + "0" * 64, None):
        assert call(cur, bad, "listar_contas")["ok"] is False

def t_token_expiry_and_limit(cur):
    uid, acc = setup(cur); t = new_token(cur, uid)
    cf.sql(cur, "update public.integration_tokens set expires_at = now() - interval '1 second' where id=%s", t["id"])
    assert call(cur, t["secret"], "listar_contas")["ok"] is False
    for i in range(10): new_token(cur, uid, name=f"T{i}")   # o expirado não conta como ativo
    cur.execute("savepoint s")
    try: new_token(cur, uid, name="extra")
    except psycopg2.Error as e: assert "Limite de 10" in str(e); cur.execute("rollback to savepoint s"); return
    raise AssertionError("o limite de links deveria bloquear")

def t_read_isolation(cur):
    uid, acc = setup(cur, 500); other, oacc = setup(cur, 9999)
    t = new_token(cur, uid)
    contas = call(cur, t["secret"], "listar_contas")["contas"]
    assert [c["id"] for c in contas] == [str(acc)] and float(contas[0]["saldo"]) == 500, contas
    assert str(oacc) not in json.dumps(call(cur, t["secret"], "ultimos_lancamentos"))
    resumo = call(cur, t["secret"], "resumo_carteira"); assert float(resumo["saldo_total_contas"]) == 500, resumo

def t_expense_account_and_idempotency(cur):
    uid, acc = setup(cur, 1000); t = new_token(cur, uid)
    args = {"descricao": "Mercado", "valor": 30.55, "categoria": "Alimentação", "conta_id": str(acc)}
    r1 = call(cur, t["secret"], "registrar_despesa", args); assert r1["ok"], r1
    assert bal(cur, acc) == 969.45, bal(cur, acc)
    r2 = call(cur, t["secret"], "registrar_despesa", args)          # nova tentativa idêntica: não duplica
    assert r2["ok"] and r2["id"] == r1["id"] and bal(cur, acc) == 969.45, (r1, r2)
    assert cf.one(cur, "select count(*) from public.personal_wallet_account_operations where owner_user_id=%s and operation_type='EXPENSE'", uid) == 1

def t_undo_card_expense(cur):
    uid, acc = setup(cur); card = cf.seed_card(cur, uid, "Cartão QA", 3000, 0); t = new_token(cur, uid)
    before = float(cf.one(cur, "select current_bill from public.personal_wallet_cards where id=%s", card))
    e = call(cur, t["secret"], "registrar_despesa", {"descricao": "Loja", "valor": 90, "cartao_id": str(card)}); assert e["ok"], e
    assert float(cf.one(cur, "select current_bill from public.personal_wallet_cards where id=%s", card)) == before + 90
    u = call(cur, t["secret"], "desfazer_lancamento", {"id": e["id"]}); assert u["ok"], u
    assert float(cf.one(cur, "select current_bill from public.personal_wallet_cards where id=%s", card)) == before
    r = call(cur, t["secret"], "registrar_despesa", {"descricao": "x", "valor": 10, "conta_id": str(acc), "parcelas": 3}); assert r["ok"] is False

def t_expense_card(cur):
    uid, acc = setup(cur); card = cf.seed_card(cur, uid, "Cartão QA", 3000, 0, closing=26, due=5); t = new_token(cur, uid)
    before = float(cf.one(cur, "select current_bill from public.personal_wallet_cards where id=%s", card))
    r = call(cur, t["secret"], "registrar_despesa", {"descricao": "Loja", "valor": 120, "cartao_id": str(card), "parcelas": 3})
    assert r["ok"], r
    assert cf.one(cur, "select count(*) from public.personal_wallet_expense_installments where expense_id=%s", r["id"]) == 3
    assert float(cf.one(cur, "select current_bill from public.personal_wallet_cards where id=%s", card)) == before + 40

def t_expense_validation(cur):
    uid, acc = setup(cur); card = cf.seed_card(cur, uid, "Cartão QA", 3000, 0); t = new_token(cur, uid)
    bad = [{"descricao": "x", "valor": 0, "conta_id": str(acc)}, {"descricao": "x", "valor": -5, "conta_id": str(acc)},
           {"descricao": "x", "valor": 10.555, "conta_id": str(acc)}, {"descricao": "", "valor": 5, "conta_id": str(acc)},
           {"descricao": "x", "valor": 5}, {"descricao": "x", "valor": 5, "conta_id": str(acc), "cartao_id": str(card)},
           {"descricao": "x", "valor": 5, "conta_id": "nao-e-uuid"}, {"descricao": "x", "valor": 5, "conta_id": str(acc), "data": "2999-01-01"},
           {"descricao": "x", "valor": 5, "conta_id": str(uuid.uuid4())}, {"descricao": "x", "valor": "abc", "conta_id": str(acc)}]
    for b in bad:
        r = call(cur, t["secret"], "registrar_despesa", b); assert r["ok"] is False, b
    assert bal(cur, acc) == 1000 and cf.one(cur, "select count(*) from public.personal_wallet_expenses where owner_user_id=%s", uid) == 0 and cf.one(cur, "select count(*) from public.personal_wallet_account_operations where owner_user_id=%s", uid) == 0

def t_income_and_undo(cur):
    uid, acc = setup(cur, 100); t = new_token(cur, uid)
    r = call(cur, t["secret"], "registrar_receita", {"descricao": "Freela", "valor": 250, "conta_id": str(acc)}); assert r["ok"], r
    assert bal(cur, acc) == 350
    u = call(cur, t["secret"], "desfazer_lancamento", {"id": r["id"]}); assert u["ok"], u
    assert bal(cur, acc) == 100, bal(cur, acc)
    d = call(cur, t["secret"], "registrar_despesa", {"descricao": "Café", "valor": 8, "conta_id": str(acc)})
    assert call(cur, t["secret"], "desfazer_lancamento", {"id": d["id"]})["ok"] and bal(cur, acc) == 100

def t_undo_only_own_recent(cur):
    uid, acc = setup(cur, 100); t = new_token(cur, uid); t2 = new_token(cur, uid, name="Outro")
    d = call(cur, t["secret"], "registrar_despesa", {"descricao": "Café", "valor": 8, "conta_id": str(acc)})
    assert call(cur, t2["secret"], "desfazer_lancamento", {"id": d["id"]})["ok"] is False        # outro link
    card = cf.seed_card(cur, uid, "Cartão QA", 3000, 0)
    manual = cf.one(cur, "select public.personal_wallet_create_expense('Manual',5,'Outros',current_date,null,null,%s,'PENDING',1,null,null,%s)", card, uuid.uuid4())
    assert call(cur, t["secret"], "desfazer_lancamento", {"id": str(manual)})["ok"] is False      # lançamento do app
    cf.sql(cur, "update public.integration_audit set created_at = now() - interval '25 hours' where result_id=%s", d["id"])
    assert call(cur, t["secret"], "desfazer_lancamento", {"id": d["id"]})["ok"] is False          # velho demais

def t_scopes(cur):
    uid, acc = setup(cur); ro = new_token(cur, uid, ("read",), "leitura"); wr = new_token(cur, uid, ("read", "write"), "escrita")
    assert call(cur, ro["secret"], "listar_contas")["ok"]
    assert "permissao" in call(cur, ro["secret"], "registrar_despesa", {"descricao": "x", "valor": 1, "conta_id": str(acc)})["erro"]
    assert call(cur, wr["secret"], "registrar_despesa", {"descricao": "x", "valor": 1, "conta_id": str(acc)})["ok"]
    r = call(cur, wr["secret"], "transferir", {"origem_id": str(acc), "destino_id": str(acc), "valor": 1}); assert r["ok"] is False and "permissao" in r["erro"]
    assert call(cur, ro["secret"], "ferramenta_inexistente")["ok"] is False
    cur.execute("savepoint s")
    try: new_token(cur, uid, ("admin",))
    except psycopg2.Error: cur.execute("rollback to savepoint s")
    else: raise AssertionError("escopo inválido aceito")

def t_money_needs_approval(cur):
    uid, acc = setup(cur, 1000); acc2 = cf.seed_account(cur, uid, "Conta 2", 0); t = new_token(cur, uid)
    r = call(cur, t["secret"], "transferir", {"origem_id": str(acc), "destino_id": str(acc2), "valor": 200, "descricao": "Reserva"})
    assert r["ok"] and r["status"] == "aguardando_aprovacao" and r["pendente_id"], r
    assert bal(cur, acc) == 1000 and bal(cur, acc2) == 0, "nada pode mover antes da aprovação"
    cf.act_as(cur, uid)
    d = cf.one(cur, "select public.integration_decide(%s, true)", r["pendente_id"]); d = d if isinstance(d, dict) else json.loads(d)
    assert d["ok"] and d["status"] == "aprovada", d
    assert bal(cur, acc) == 800 and bal(cur, acc2) == 200
    cur.execute("savepoint s")
    try: cf.sql(cur, "select public.integration_decide(%s, true)", r["pendente_id"])
    except psycopg2.Error as e: assert "ja foi decidida" in str(e); cur.execute("rollback to savepoint s")
    else: raise AssertionError("aprovação dupla")
    assert bal(cur, acc) == 800

def t_reject_and_other_user(cur):
    uid, acc = setup(cur); acc2 = cf.seed_account(cur, uid, "Conta 2", 0); t = new_token(cur, uid)
    r = call(cur, t["secret"], "transferir", {"origem_id": str(acc), "destino_id": str(acc2), "valor": 50})
    other, _ = cf.seed_user(cur); cf.act_as(cur, other)
    cur.execute("savepoint s")
    try: cf.sql(cur, "select public.integration_decide(%s, true)", r["pendente_id"])
    except psycopg2.Error as e: assert "inexistente" in str(e); cur.execute("rollback to savepoint s")
    else: raise AssertionError("outro usuário aprovou")
    cf.act_as(cur, uid)
    d = cf.one(cur, "select public.integration_decide(%s, false)", r["pendente_id"]); d = d if isinstance(d, dict) else json.loads(d)
    assert d["status"] == "recusada" and bal(cur, acc) == 1000

def t_expiry_and_revoke(cur):
    uid, acc = setup(cur); acc2 = cf.seed_account(cur, uid, "Conta 2", 0); t = new_token(cur, uid)
    r = call(cur, t["secret"], "transferir", {"origem_id": str(acc), "destino_id": str(acc2), "valor": 50})
    cf.sql(cur, "update public.integration_pending_actions set expires_at = now() - interval '1 second' where id=%s", r["pendente_id"])
    cf.act_as(cur, uid)
    cur.execute("savepoint s")
    try: cf.sql(cur, "select public.integration_decide(%s, true)", r["pendente_id"])
    except psycopg2.Error as e: assert "venceu" in str(e); cur.execute("rollback to savepoint s")
    else: raise AssertionError("aprovação vencida aceita")
    r2 = call(cur, t["secret"], "transferir", {"origem_id": str(acc), "destino_id": str(acc2), "valor": 60})
    cf.sql(cur, "select public.revoke_integration_token(%s)", t["id"])
    assert cf.one(cur, "select status from public.integration_pending_actions where id=%s", r2["pendente_id"]) == "REJECTED"

def t_pay_payable_and_invoice(cur):
    uid, acc = setup(cur, 1000); card = cf.seed_card(cur, uid, "Cartão QA", 3000, 0, closing=26, due=5); t = new_token(cur, uid)
    pid = cf.one(cur, "insert into public.personal_wallet_payables(owner_user_id,creditor_name,description,amount,total_amount,outstanding_balance,due_date,status) values (%s,'Provedor','Internet',90,90,90,current_date+3,'PENDING') returning id", uid)
    r = call(cur, t["secret"], "pagar_conta", {"conta_a_pagar_id": str(pid), "valor": 90, "conta_id": str(acc)}); assert r["status"] == "aguardando_aprovacao", r
    assert bal(cur, acc) == 1000
    cf.act_as(cur, uid); d = cf.one(cur, "select public.integration_decide(%s, true)", r["pendente_id"]); d = d if isinstance(d, dict) else json.loads(d)
    assert d["ok"] and bal(cur, acc) == 910, (d, bal(cur, acc))
    e = call(cur, t["secret"], "registrar_despesa", {"descricao": "Loja", "valor": 100, "cartao_id": str(card)})
    month = cf.one(cur, "select to_char(due_month,'YYYY-MM') from public.personal_wallet_expense_installments where expense_id=%s", e["id"])
    f = call(cur, t["secret"], "pagar_fatura", {"cartao_id": str(card), "mes": month, "conta_id": str(acc), "valor": 40})
    assert f["status"] == "aguardando_aprovacao" and bal(cur, acc) == 910, f
    cf.act_as(cur, uid); d = cf.one(cur, "select public.integration_decide(%s, true)", f["pendente_id"]); d = d if isinstance(d, dict) else json.loads(d)
    assert d["ok"] and bal(cur, acc) == 870, (d, bal(cur, acc))

def t_rate_limit_and_audit(cur):
    uid, acc = setup(cur); t = new_token(cur, uid)
    for _ in range(60): assert call(cur, t["secret"], "listar_contas")["ok"]
    r = call(cur, t["secret"], "listar_contas"); assert r["ok"] is False and "Muitas chamadas" in r["erro"], r
    assert cf.one(cur, "select count(*) from public.integration_audit where token_id=%s and ok", t["id"]) == 60
    call(cur, t["secret"], "listar_contas"); assert cf.one(cur, "select last_used_at is not null from public.integration_tokens where id=%s", t["id"])

def t_daily_write_cap(cur):
    uid, acc = setup(cur, 100000); t = new_token(cur, uid)
    cf.sql(cur, "insert into public.integration_audit(token_id, owner_user_id, tool, ok, created_at) select %s, %s, 'registrar_despesa', true, now() - interval '2 hours' from generate_series(1,200)", t["id"], uid)
    r = call(cur, t["secret"], "registrar_despesa", {"descricao": "x", "valor": 1, "conta_id": str(acc)})
    assert r["ok"] is False and "Limite diario" in r["erro"], r
    assert call(cur, t["secret"], "listar_contas")["ok"] is True      # leitura continua liberada

def t_never_touches_other_users(cur):
    """Regra de segurança: o chat só age sobre o usuário dono do link, mesmo conhecendo ids alheios."""
    uid, acc = setup(cur, 500); victim, vacc = setup(cur, 700)
    vacc2 = cf.seed_account(cur, victim, "Conta 2 da vitima", 100); vcard = cf.seed_card(cur, victim, "Cartao da vitima", 3000, 0)
    vpid = cf.one(cur, "insert into public.personal_wallet_payables(owner_user_id,creditor_name,description,amount,total_amount,outstanding_balance,due_date,status) values (%s,'Alheio','Conta alheia',80,80,80,current_date+2,'PENDING') returning id", victim)
    t = new_token(cur, uid)
    def snap():
        return (bal(cur, vacc), bal(cur, vacc2), float(cf.one(cur, "select current_bill from public.personal_wallet_cards where id=%s", vcard)),
                cf.one(cur, "select count(*) from public.personal_wallet_account_operations where owner_user_id=%s", victim),
                cf.one(cur, "select count(*) from public.personal_wallet_expenses where owner_user_id=%s", victim),
                float(cf.one(cur, "select outstanding_balance from public.personal_wallet_payables where id=%s", vpid)))
    before = snap()
    attacks = [("registrar_despesa", {"descricao": "x", "valor": 10, "conta_id": str(vacc)}),
               ("registrar_despesa", {"descricao": "x", "valor": 10, "cartao_id": str(vcard)}),
               ("registrar_receita", {"descricao": "x", "valor": 10, "conta_id": str(vacc)}),
               ("transferir", {"origem_id": str(vacc), "destino_id": str(acc), "valor": 10}),
               ("transferir", {"origem_id": str(acc), "destino_id": str(vacc), "valor": 10}),
               ("pagar_conta", {"conta_a_pagar_id": str(vpid), "valor": 10, "conta_id": str(acc)}),
               ("pagar_conta", {"conta_a_pagar_id": str(vpid), "valor": 10, "conta_id": str(vacc)}),
               ("pagar_fatura", {"cartao_id": str(vcard), "mes": "2027-01", "conta_id": str(acc), "valor": 10}),
               ("desfazer_lancamento", {"id": str(vpid)})]
    for tool, args in attacks:
        r = call(cur, t["secret"], tool, args)
        assert r["ok"] is False, (tool, args, r)                 # nem chega a virar pedido de aprovação
    assert cf.one(cur, "select count(*) from public.integration_pending_actions where owner_user_id in (%s,%s)", uid, victim) == 0
    assert snap() == before, "dados de outro usuário foram alterados"
    # O link de outra pessoa não enxerga nem aprova nada de quem não é dono.
    vt = new_token(cur, victim)
    assert str(acc) not in json.dumps(call(cur, vt["secret"], "listar_contas")) and str(vacc) in json.dumps(call(cur, vt["secret"], "listar_contas"))
    # Um usuário nunca revoga nem lê links de outro.
    cf.act_as(cur, uid)
    cur.execute("savepoint s")
    try: cf.sql(cur, "select public.revoke_integration_token(%s)", vt["id"])
    except psycopg2.Error as e: assert "inexistente" in str(e); cur.execute("rollback to savepoint s")
    else: raise AssertionError("revogou link alheio")
    assert call(cur, vt["secret"], "listar_contas")["ok"] is True

def t_privileges(cur):
    assert cf.one(cur, "select has_function_privilege('anon','public.integration_call(text,text,jsonb)','execute')") is False
    assert cf.one(cur, "select has_function_privilege('authenticated','public.integration_call(text,text,jsonb)','execute')") is False
    assert cf.one(cur, "select has_function_privilege('service_role','public.integration_call(text,text,jsonb)','execute')") is True
    assert cf.one(cur, "select has_column_privilege('authenticated','public.integration_tokens','token_hash','select')") is False
    assert cf.one(cur, "select has_column_privilege('authenticated','public.integration_tokens','name','select')") is True
    for tbl in ("integration_tokens", "integration_audit", "integration_pending_actions"):
        assert cf.one(cur, f"select has_table_privilege('authenticated','public.{tbl}','insert')") is False
        assert cf.one(cur, f"select has_table_privilege('authenticated','public.{tbl}','update')") is False
        assert cf.one(cur, f"select has_table_privilege('anon','public.{tbl}','select')") is False
    assert cf.one(cur, "select has_function_privilege('authenticated','private.integration_execute(uuid,text,jsonb,uuid)','execute')") is False

if __name__ == "__main__":
    for name, fn in [("ciclo de vida do link (hash, revogação, inválidos)", t_token_lifecycle), ("expiração e limite de links", t_token_expiry_and_limit),
                     ("leitura isolada por usuário", t_read_isolation), ("despesa em conta e repetição sem duplicar", t_expense_account_and_idempotency),
                     ("despesa parcelada no cartão", t_expense_card), ("desfazer compra no cartão", t_undo_card_expense), ("validações de despesa", t_expense_validation),
                     ("receita e desfazer", t_income_and_undo), ("desfazer só o próprio e recente", t_undo_only_own_recent),
                     ("escopos de permissão", t_scopes), ("dinheiro só move após aprovação", t_money_needs_approval),
                     ("recusa e outro usuário", t_reject_and_other_user), ("aprovação vencida e link revogado", t_expiry_and_revoke),
                     ("pagar conta e fatura com aprovação", t_pay_payable_and_invoice), ("limite por minuto e auditoria", t_rate_limit_and_audit),
                     ("teto diário de lançamentos", t_daily_write_cap), ("nunca mexe em outro usuário (regra de segurança)", t_never_touches_other_users), ("privilégios (service_role, colunas, tabelas)", t_privileges)]:
        run(name, fn)
    print("TODOS OK")
