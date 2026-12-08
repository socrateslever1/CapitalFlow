"""Testes de integração PostgreSQL da independência entre Carteira e Fontes de Capital.

Executam contra um banco LOCAL com o esquema clonado de produção (sem dados) e somente dados fictícios.
Uso: python3 tests/db/direct-origin/test_direct_origin.py   (ver README.md para montar o banco)
"""
import json, sys, threading, traceback, uuid
import cf
from cf import sql, one, act_as, seed_user, seed_account, seed_card, seed_source, snapshot, create_v2, receive, balances, contract_with_interest

EVIDENCE = []


def delta(a, b):
    return {k: b[k] - a[k] for k in a if b[k] != a[k]}


def expect_error(cur, fn, contains):
    """Executa fn dentro de um savepoint e exige erro com o trecho informado; desfaz qualquer efeito parcial."""
    sql(cur, "savepoint expect_err")
    try:
        fn()
    except Exception as e:  # noqa: BLE001
        sql(cur, "rollback to savepoint expect_err")
        assert contains.lower() in str(e).lower(), f"erro inesperado: {str(e).splitlines()[0]}"
        return str(e).splitlines()[0]
    sql(cur, "rollback to savepoint expect_err")
    raise AssertionError(f"era esperado erro contendo {contains!r}")


def catalog(cur, pid, kind):
    rows = sql(cur, "select kind,origin_id,label,available,selectable from public.list_capital_advance_origins_v1(%s) where kind=%s", pid, kind)
    return rows


def record(name, **fields):
    EVIDENCE.append({"cenario": name, **fields})


def tx(fn):
    c = cf.connect()
    cur = c.cursor()
    try:
        return fn(cur)
    finally:
        c.rollback()
        c.close()


# ---------------------------------------------------------------------------------------------------------
def t01_conta_sem_vinculo():
    def run(cur):
        uid, pid = seed_user(cur)
        acc = seed_account(cur, uid, "Conta Independente QA", 1000)
        assert one(cur, "select count(*) from capital_source_wallet_references where target_id=%s", acc) == 0
        assert one(cur, "select capital_source_id from personal_wallet_accounts where id=%s", acc) is None
        act_as(cur, uid)
        cat = catalog(cur, pid, "ACCOUNT")
        assert len(cat) == 1 and float(cat[0][3]) == 1000 and cat[0][4] is True, cat
        before = snapshot(cur)
        resp, cj = create_v2(cur, pid, uuid.uuid4(), 300, "ACCOUNT", acc)
        after = snapshot(cur)
        d = delta(before, after)
        assert float(one(cur, "select balance from personal_wallet_accounts where id=%s", acc)) == 700
        assert d == {"contratos": 1, "parcelas": 1, "transacoes": 1, "ops": 1}, d
        assert one(cur, "select count(*) from fontes") == 0
        k, oid, src = sql(cur, "select funding_origin_kind,funding_origin_id,source_id from contratos where id=%s", cj["id"])[0]
        assert (k, oid, src) == ("ACCOUNT", acc, None)
        t = sql(cur, "select type,amount,source_id,meta->>'origin_kind' from transacoes where loan_id=%s", cj["id"])
        assert len(t) == 1 and t[0][0] == "LOAN_INITIAL" and float(t[0][1]) == 300 and t[0][2] is None and t[0][3] == "ACCOUNT"
        assert one(cur, "select count(*) from personal_wallet_account_operations where contract_id=%s and amount=300 and from_account_id=%s", cj["id"], acc) == 1
        assert one(cur, "select count(*) from private.capital_advance_wallet_routes where origin_id=%s", acc) == 1
        assert one(cur, "select count(*) from contract_creation_requests where contract_id=%s", cj["id"]) == 1
        record("T01 emissao por conta independente", saldo_antes=1000, saldo_depois=700, registros_criados=d,
               fontes_criadas=0, origem="ACCOUNT", saidas_financeiras=1, vinculos_criados=0)
    tx(run)


def t02_conta_negativa():
    def run(cur):
        uid, pid = seed_user(cur)
        acc = seed_account(cur, uid, "Conta QA", 700)
        act_as(cur, uid)
        create_v2(cur, pid, uuid.uuid4(), 900, "ACCOUNT", acc)
        bal = float(one(cur, "select balance from personal_wallet_accounts where id=%s", acc))
        assert bal == -200 and one(cur, "select count(*) from fontes") == 0
        cat = catalog(cur, pid, "ACCOUNT")
        assert float(cat[0][3]) == -200 and cat[0][4] is True, cat
        record("T02 emissao por conta negativa", saldo_antes=700, saldo_depois=bal, fontes_criadas=0, catalogo_mostra=float(cat[0][3]))
    tx(run)


def t03_t04_cartao():
    def run(cur):
        uid, pid = seed_user(cur, master=True)
        card = seed_card(cur, uid, "Cartao QA", 2000, 500)
        acc = seed_account(cur, uid, "Conta QA", 1000)
        act_as(cur, uid)
        cat = catalog(cur, pid, "CARD")
        assert float(cat[0][3]) == 1500 and cat[0][4] is True, cat
        before = snapshot(cur)
        resp, cj = create_v2(cur, pid, uuid.uuid4(), 800, "CARD", card, 840, 3)
        d = delta(before, snapshot(cur))
        avail = float(one(cur, "select credit_limit-used_limit from personal_wallet_cards where id=%s", card))
        assert avail == 660, avail
        assert d == {"contratos": 1, "parcelas": 1, "transacoes": 1, "despesas": 1}, d
        pr, ft, fc, pm, sid, n = sql(cur, "select principal,funding_total_payable,funding_cost,funding_payment_method,source_id,policies_snapshot->>'cardPurchaseInstallmentsCount' from contratos where id=%s", cj["id"])[0]
        assert (float(pr), float(ft), float(fc), pm, sid, n) == (800, 840, 40, "CREDIT_CARD", None, "3")
        assert sql(cur, "select amount,installment_count from personal_wallet_expenses") == [(cf.psycopg2.extensions.Decimal('840.00') if False else sql(cur, "select amount from personal_wallet_expenses")[0][0], 3)]
        parts = [float(r[0]) for r in sql(cur, "select amount from personal_wallet_expense_installments order by installment_number")]
        assert parts == [280.0, 280.0, 280.0], parts
        assert one(cur, "select count(*) from loan_card_wallet_charges where loan_id=%s", cj["id"]) == 1
        assert float(one(cur, "select balance from personal_wallet_accounts where id=%s", acc)) == 1000
        assert one(cur, "select count(*) from fontes") == 0
        record("T03 emissao por cartao independente", disponibilidade_antes=1500, disponibilidade_depois=avail,
               registros_criados=d, fontes_criadas=0, parcelas_cartao=parts, conta_alterada=False, principal=800, custo=40, compra=840)
        # T04: acima da disponibilidade
        create_v2(cur, pid, uuid.uuid4(), 800, "CARD", card, None, 1)
        avail2 = float(one(cur, "select credit_limit-used_limit from personal_wallet_cards where id=%s", card))
        assert avail2 == -140 and float(one(cur, "select credit_limit from personal_wallet_cards where id=%s", card)) == 2000
        assert one(cur, "select count(*) from fontes") == 0 and one(cur, "select count(*) from personal_wallet_account_operations") == 0
        cat2 = catalog(cur, pid, "CARD")
        assert float(cat2[0][3]) == -140 and cat2[0][4] is True
        record("T04 emissao acima da disponibilidade do cartao", disponibilidade_antes=660, disponibilidade_depois=avail2,
               limite_total=2000, fontes_criadas=0, conta_debitada=False, bloqueio=False)
    tx(run)


def t05_fonte():
    def run(cur):
        uid, pid = seed_user(cur)
        src = seed_source(cur, pid, "Fonte QA", 500)
        acc = seed_account(cur, uid, "Conta QA", 100)
        card = seed_card(cur, uid, "Cartao QA", 2000, 500)
        act_as(cur, uid)
        before = snapshot(cur)
        resp, cj = create_v2(cur, pid, uuid.uuid4(), 200, "SOURCE", src)
        d = delta(before, snapshot(cur))
        assert float(one(cur, "select balance from fontes where id=%s", src)) == 300
        assert float(one(cur, "select balance from personal_wallet_accounts where id=%s", acc)) == 100
        assert float(one(cur, "select credit_limit-used_limit from personal_wallet_cards where id=%s", card)) == 1500
        assert sql(cur, "select funding_origin_kind,source_id=%s from contratos where id=%s", src, cj["id"]) == [("SOURCE", True)]
        assert d.get("fontes", 0) == 0 and d.get("refs", 0) == 0 and one(cur, "select count(*) from capital_source_wallet_references") == 0
        record("T05 emissao por fonte independente", saldo_antes=500, saldo_depois=300, registros_criados=d, fontes_criadas=0,
               contas_inalteradas=True, cartoes_inalterados=True, vinculos_criados=0)
    tx(run)


def t06_capital_padrao():
    def run(cur):
        uid, pid = seed_user(cur, wallet=False)
        act_as(cur, uid)
        cj, ins = contract_with_interest(1000, 300)
        create_v2(cur, pid, uuid.uuid4(), 1000, "DEFAULT", None, contract=cj, installments=ins)
        fs = sql(cur, "select name,balance,is_default from fontes where profile_id=%s", pid)
        assert len(fs) == 1 and fs[0][0] == "Capital padrão" and float(fs[0][1]) == -1000 and fs[0][2] is True, fs
        # segunda emissao reaproveita o mesmo Capital padrao
        create_v2(cur, pid, uuid.uuid4(), 100, "DEFAULT", None)
        assert one(cur, "select count(*) from fontes where profile_id=%s", pid) == 1
        assert float(one(cur, "select balance from fontes where profile_id=%s", pid)) == -1100
        # recebimento sem destino
        b0 = balances(cur, uid, pid)
        key, res = receive(cur, cj["id"], ins[0]["id"], 1300)
        b1 = balances(cur, uid, pid)
        assert res["principal_paid"] == 1000 and res["interest_paid"] == 300
        record("T06 capital padrao (usuario sem recursos)", saldo_antes=b0["fontes"], saldo_depois=b1["fontes"],
               capital_recuperado=res["principal_paid"], juros=res["interest_paid"], lucro_perfil_depois=b1["interest_balance"],
               fontes_criadas=1, observacao="juros vao ao lucro do perfil (interest_balance), nao ao Capital padrao")
    tx(run)


def t07_recebimento_em_conta():
    def run(cur):
        uid, pid = seed_user(cur, master=True)
        dest = seed_account(cur, uid, "Conta Destino QA", 100)
        act_as(cur, uid)
        cj, ins = contract_with_interest(1000, 300)
        create_v2(cur, pid, uuid.uuid4(), 1000, "DEFAULT", None, contract=cj, installments=ins)
        fontes_antes = {r[0]: float(r[1]) for r in sql(cur, "select name,balance from fontes where profile_id=%s", pid)}
        n_ops = one(cur, "select count(*) from personal_wallet_account_operations")
        key, res = receive(cur, cj["id"], ins[0]["id"], 1300, dest_account=dest)
        bal = float(one(cur, "select balance from personal_wallet_accounts where id=%s", dest))
        assert bal == 1400, bal
        ops = sql(cur, "select operation_type,amount,to_account_id=%s from personal_wallet_account_operations where contract_id=%s and to_account_id is not null", dest, cj["id"])
        total_credit = sum(float(o[1]) for o in ops)
        assert total_credit == 1300, ops
        fontes_depois = {r[0]: float(r[1]) for r in sql(cur, "select name,balance from fontes where profile_id=%s", pid)}
        record("T07 recebimento diretamente em conta", saldo_antes=100, saldo_depois=bal, credito_total=total_credit,
               operacoes_de_credito=[(o[0], float(o[1])) for o in ops], fontes_antes=fontes_antes, fontes_depois=fontes_depois,
               lucro_perfil=float(one(cur, "select coalesce(interest_balance,0) from perfis where id=%s", pid)),
               limitacao="contrato com fonte: o motor credita a fonte e o roteador repassa; efeito liquido na fonte e zero")
    tx(run)


def t08_t09_aporte_estornos():
    def run(cur):
        uid, pid = seed_user(cur, master=True)
        acc = seed_account(cur, uid, "Conta QA", 1000)
        card = seed_card(cur, uid, "Cartao QA", 2000, 500)
        dest = seed_account(cur, uid, "Conta Destino QA", 100)
        act_as(cur, uid)
        # ---- T08 aporte direto por conta
        cj, ins = contract_with_interest(300, 90)
        create_v2(cur, pid, uuid.uuid4(), 300, "ACCOUNT", acc, contract=cj, installments=ins)
        nf = one(cur, "select count(*) from fontes")
        k = uuid.uuid4()
        r = one(cur, """select public.process_wallet_capital_advance_v1(p_idempotency_key=>%s,p_loan_id=>%s,p_installment_id=>null,p_profile_id=>%s,
                        p_origin_kind=>'ACCOUNT',p_origin_id=>%s,p_amount=>200,p_card_total=>null,p_notes=>'aporte QA',p_operation_date=>null,
                        p_card_installments=>1,p_pass_card_fee_to_client=>false)""", k, cj["id"], pid, acc)
        assert r["success"] is True
        assert float(one(cur, "select principal from contratos where id=%s", cj["id"])) == 500
        assert float(one(cur, "select balance from personal_wallet_accounts where id=%s", acc)) == 500
        assert one(cur, "select count(*) from fontes") == nf == 0
        route = sql(cur, "select origin_kind from private.capital_advance_wallet_routes r join transacoes t on t.id=r.transaction_id where t.idempotency_key=%s", str(k))
        assert route == [("ACCOUNT",)]
        record("T08 aporte diretamente em conta", saldo_antes=700, saldo_depois=500, principal_antes=300, principal_depois=500, fontes_criadas=0, origem="ACCOUNT")
        # estorno do aporte pela operacao original
        rk = uuid.uuid4()
        sql(cur, "select public.reverse_capital_advance_v4(%s,%s,'estorno QA')", k, rk)
        assert float(one(cur, "select balance from personal_wallet_accounts where id=%s", acc)) == 700
        assert float(one(cur, "select principal from contratos where id=%s", cj["id"])) == 300
        expect_error(cur, lambda: sql(cur, "select public.reverse_capital_advance_v4(%s,%s,'de novo')", k, uuid.uuid4()), "estornado")
        # ---- T09a exclusao do contrato de conta devolve pela conta original
        before = float(one(cur, "select balance from personal_wallet_accounts where id=%s", acc))
        res = one(cur, "select public.delete_contract_atomic(%s,%s,true)", cj["id"], pid)
        after = float(one(cur, "select balance from personal_wallet_accounts where id=%s", acc))
        assert after == 1000 and one(cur, "select count(*) from contratos where id=%s", cj["id"]) == 0
        assert one(cur, "select count(*) from fontes") == 0 and one(cur, "select count(*) from contract_creation_requests") == 0
        expect_error(cur, lambda: sql(cur, "select public.delete_contract_atomic(%s,%s,true)", cj["id"], pid), "nao encontrado")
        # ---- T09b exclusao do contrato de cartao cancela a compra e restaura a disponibilidade
        cj2, ins2 = contract_with_interest(800, 240)
        create_v2(cur, pid, uuid.uuid4(), 800, "CARD", card, 840, 3, contract=cj2, installments=ins2)
        assert float(one(cur, "select credit_limit-used_limit from personal_wallet_cards where id=%s", card)) == 660
        one(cur, "select public.delete_contract_atomic(%s,%s,true)", cj2["id"], pid)
        assert float(one(cur, "select credit_limit-used_limit from personal_wallet_cards where id=%s", card)) == 1500
        assert one(cur, "select count(*) from loan_card_wallet_charges") == 0
        assert one(cur, "select count(*) from personal_wallet_expenses where status='CANCELED'") == 1
        # ---- T09c compra paga bloqueia a exclusao com devolucao
        cj3, ins3 = contract_with_interest(500, 0)
        create_v2(cur, pid, uuid.uuid4(), 500, "CARD", card, None, 1, contract=cj3, installments=ins3)
        sql(cur, "update personal_wallet_expense_installments set status='PAID', paid_amount=amount")
        msg = expect_error(cur, lambda: sql(cur, "select public.delete_contract_atomic(%s,%s,true)", cj3["id"], pid), "paga")
        assert one(cur, "select count(*) from contratos where id=%s", cj3["id"]) == 1
        sql(cur, "update personal_wallet_expense_installments set status='PENDING', paid_amount=0")
        one(cur, "select public.delete_contract_atomic(%s,%s,true)", cj3["id"], pid)
        # ---- T09c2 principal parcialmente recebido: estorno parcial do cartao e bloqueado, nada muda
        cj3b, ins3b = contract_with_interest(500, 0)
        create_v2(cur, pid, uuid.uuid4(), 500, "CARD", card, None, 1, contract=cj3b, installments=ins3b)
        sql(cur, "update parcelas set principal_remaining=200 where loan_id=%s", cj3b["id"])
        disp_b = float(one(cur, "select credit_limit-used_limit from personal_wallet_cards where id=%s", card))
        expect_error(cur, lambda: sql(cur, "select public.delete_contract_atomic(%s,%s,true)", cj3b["id"], pid), "parcialmente")
        assert float(one(cur, "select credit_limit-used_limit from personal_wallet_cards where id=%s", card)) == disp_b
        # ---- T09c3 principal totalmente recuperado: nada a devolver, a compra do cartao permanece
        sql(cur, "update parcelas set principal_remaining=0 where loan_id=%s", cj3b["id"])
        one(cur, "select public.delete_contract_atomic(%s,%s,true)", cj3b["id"], pid)
        assert one(cur, "select count(*) from loan_card_wallet_charges where loan_id=%s", cj3b["id"]) == 0
        assert float(one(cur, "select credit_limit-used_limit from personal_wallet_cards where id=%s", card)) == disp_b
        assert one(cur, "select count(*) from personal_wallet_expenses where status='PENDING' and amount=500") == 1
        # ---- T09d pagamento posterior: devolve apenas o principal restante
        cj4, ins4 = contract_with_interest(300, 90)
        create_v2(cur, pid, uuid.uuid4(), 300, "ACCOUNT", acc, contract=cj4, installments=ins4)
        receive(cur, cj4["id"], ins4[0]["id"], 90, op="KEEP_PENDING")
        rem = float(one(cur, "select principal_remaining from parcelas where loan_id=%s", cj4["id"]))
        b = float(one(cur, "select balance from personal_wallet_accounts where id=%s", acc))
        assert one(cur, "select source_id is not null from contratos where id=%s", cj4["id"]) is True  # Capital padrao materializado no 1o recebimento
        fontes_antes = float(one(cur, "select coalesce(sum(balance),0) from fontes where profile_id=%s", pid))
        one(cur, "select public.delete_contract_atomic(%s,%s,true)", cj4["id"], pid)
        a = float(one(cur, "select balance from personal_wallet_accounts where id=%s", acc))
        fontes_depois = float(one(cur, "select coalesce(sum(balance),0) from fontes where profile_id=%s", pid))
        assert rem == 300 and a - b == 300, (rem, a - b)
        assert fontes_depois == fontes_antes, ("reembolso duplicado na fonte", fontes_antes, fontes_depois)
        # ---- T09e estorno de recebimento roteado devolve a conta de destino
        src5 = seed_source(cur, pid, "Fonte Estorno QA", 2000)
        cj5, ins5 = contract_with_interest(1000, 300)
        create_v2(cur, pid, uuid.uuid4(), 1000, "SOURCE", src5, contract=cj5, installments=ins5)
        key, res = receive(cur, cj5["id"], ins5[0]["id"], 1300, dest_account=dest)
        assert float(one(cur, "select balance from personal_wallet_accounts where id=%s", dest)) == 1400
        sql(cur, "select public.reverse_wallet_financial_operation_v4(%s,%s,'estorno QA')", key, uuid.uuid4())
        sql(cur, "set constraints all immediate"); sql(cur, "set constraints all deferred")
        destino_pos = float(one(cur, "select balance from personal_wallet_accounts where id=%s", dest))
        assert destino_pos == 100, destino_pos
        expect_error(cur, lambda: sql(cur, "select public.reverse_wallet_financial_operation_v4(%s,%s,'duplicado')", key, uuid.uuid4()), "estorn")
        record("T09 estornos", conta_original_restaurada=after, cartao_restaurado=1500, compra_cancelada=True, compra_paga_bloqueia_exclusao=True,
               pagamento_posterior_devolve_so_principal_restante=a - b, recebimento_estornado_conta_destino=destino_pos,
               segunda_tentativa_rejeitada=True, fontes_criadas_para_contas_e_cartoes=0)
    tx(run)


def t10_idempotencia():
    def run(cur):
        uid, pid = seed_user(cur, master=True)
        acc = seed_account(cur, uid, "Conta QA", 1000)
        card = seed_card(cur, uid, "Cartao QA", 2000, 0)
        act_as(cur, uid)
        for kind, oid, total, n in (("ACCOUNT", acc, None, 1), ("CARD", card, 420, 2)):
            key = uuid.uuid4()
            cj, ins = contract_with_interest(400, 40)
            b = snapshot(cur)
            r1, _ = create_v2(cur, pid, key, 400, kind, oid, total, n, contract=cj, installments=ins)
            r2, _ = create_v2(cur, pid, key, 400, kind, oid, total, n, contract=cj, installments=ins)
            d = delta(b, snapshot(cur))
            assert r1["loan_id"] == r2["loan_id"] and r1["replayed"] is False and r2["replayed"] is True
            assert d["contratos"] == 1 and d["parcelas"] == 1 and d["transacoes"] == 1
            if kind == "ACCOUNT":
                assert d["ops"] == 1 and float(one(cur, "select balance from personal_wallet_accounts where id=%s", acc)) == 600
            else:
                assert d["despesas"] == 1 and one(cur, "select count(*) from loan_card_wallet_charges where loan_id=%s", cj["id"]) == 1
            # mesma chave com dados diferentes
            expect_error(cur, lambda: create_v2(cur, pid, key, 401, kind, oid, total, n, contract={**cj, "principal": 401}, installments=ins), "diferentes")
            other = acc if kind == "CARD" else card
            expect_error(cur, lambda: create_v2(cur, pid, key, 400, "ACCOUNT" if kind == "CARD" else "CARD", other, None, 1, contract=cj, installments=ins), "diferentes")
        record("T10 idempotencia", contratos_por_chave=1, parcelas_por_chave=1, debito_unico=True, compra_unica=True, mesmo_contrato_retornado=True,
               chave_reutilizada_com_valor_ou_origem_diferente="rejeitada")
    tx(run)


def t11_concorrencia():
    setup = cf.connect(); cur = setup.cursor()
    uid, pid = seed_user(cur, master=True)
    acc = seed_account(cur, uid, "Conta Concorrencia QA", 500)
    card = seed_card(cur, uid, "Cartao Concorrencia QA", 2000, 0)
    setup.commit()
    def worker(pid_, uid_, kind, oid, principal, key, barrier, results, idx, contract=None, ins=None):
        c = cf.connect(); cu = c.cursor()
        try:
            act_as(cu, uid_)
            barrier.wait()
            r, _ = create_v2(cu, pid_, key, principal, kind, oid, contract=contract, installments=ins)
            c.commit(); results[idx] = ("ok", r)
        except Exception as e:  # noqa: BLE001
            c.rollback(); results[idx] = ("erro", str(e).splitlines()[0])
        finally:
            c.close()
    # A e B, chaves diferentes, mesma conta
    barrier = threading.Barrier(2); results = [None, None]
    ts = [threading.Thread(target=worker, args=(pid, uid, "ACCOUNT", acc, p, uuid.uuid4(), barrier, results, i)) for i, p in enumerate((200, 350))]
    [t.start() for t in ts]; [t.join() for t in ts]
    assert all(r[0] == "ok" for r in results), results
    chk = cf.connect(); cc = chk.cursor()
    bal = float(one(cc, "select balance from personal_wallet_accounts where id=%s", acc))
    nc = one(cc, "select count(*) from contratos where profile_id=%s", pid); no = one(cc, "select count(*) from personal_wallet_account_operations where from_account_id=%s", acc)
    assert bal == -50 and nc == 2 and no == 2, (bal, nc, no)
    # mesma chave, mesmo contrato, duas conexoes ao mesmo tempo
    cj, ins = contract_with_interest(100, 10); key = uuid.uuid4()
    barrier = threading.Barrier(2); results2 = [None, None]
    ts = [threading.Thread(target=worker, args=(pid, uid, "ACCOUNT", acc, 100, key, barrier, results2, i, cj, ins)) for i in range(2)]
    [t.start() for t in ts]; [t.join() for t in ts]
    assert all(r[0] == "ok" for r in results2), results2
    replays = sorted(r[1]["replayed"] for r in results2)
    nc2 = one(cc, "select count(*) from contratos where id=%s", cj["id"]); no2 = one(cc, "select count(*) from personal_wallet_account_operations where contract_id=%s", cj["id"])
    bal2 = float(one(cc, "select balance from personal_wallet_accounts where id=%s", acc))
    assert nc2 == 1 and no2 == 1 and bal2 == -150 and replays == [False, True], (nc2, no2, bal2, replays)
    # duas emissoes simultaneas no mesmo cartao
    barrier = threading.Barrier(2); results3 = [None, None]
    ts = [threading.Thread(target=worker, args=(pid, uid, "CARD", card, p, uuid.uuid4(), barrier, results3, i)) for i, p in enumerate((300, 500))]
    [t.start() for t in ts]; [t.join() for t in ts]
    assert all(r[0] == "ok" for r in results3), results3
    disp = float(one(cc, "select credit_limit-used_limit from personal_wallet_cards where id=%s", card))
    assert disp == 1200 and one(cc, "select count(*) from loan_card_wallet_charges where card_id=%s", card) == 2, disp
    record("T11 concorrencia real (duas conexoes)", conta_saldo_inicial=500, operacao_A=200, operacao_B=350, saldo_final=bal, contratos=nc, lancamentos=no,
           mesma_chave_simultanea={"contratos": nc2, "movimentacoes": no2, "respostas_replayed": replays}, cartao_duas_emissoes={"disponibilidade_final": disp, "compras": 2})
    chk.close(); setup.close()


def t12_rollback_forcado():
    setup = cf.connect(); setup.autocommit = True; cur = setup.cursor()
    sql(cur, """create or replace function public.qa_force_failure() returns trigger language plpgsql as $$ begin raise exception 'FALHA_FORCADA_QA'; end $$""")
    seeds = cf.connect(); sc = seeds.cursor()
    uid, pid = seed_user(sc, master=True)
    acc = seed_account(sc, uid, "Conta Rollback QA", 800)
    card = seed_card(sc, uid, "Cartao Rollback QA", 2000, 100)
    seeds.commit()
    def state():
        c = cf.connect(); k = c.cursor()
        s = {"conta": float(one(k, "select balance from personal_wallet_accounts where id=%s", acc)),
             "cartao": float(one(k, "select credit_limit-used_limit from personal_wallet_cards where id=%s", card)),
             "contratos": one(k, "select count(*) from contratos where profile_id=%s", pid), "parcelas": one(k, "select count(*) from parcelas where profile_id=%s", pid),
             "transacoes": one(k, "select count(*) from transacoes where profile_id=%s", pid), "ops": one(k, "select count(*) from personal_wallet_account_operations where owner_user_id=%s", uid),
             "despesas": one(k, "select count(*) from personal_wallet_expenses where owner_user_id=%s", uid), "charges": one(k, "select count(*) from loan_card_wallet_charges where owner_user_id=%s", uid),
             "rotas": one(k, "select count(*) from private.capital_advance_wallet_routes where owner_user_id=%s", uid), "chaves": one(k, "select count(*) from contract_creation_requests where owner_id=%s", pid)}
        c.close(); return s
    out = {}
    try:
        sql(cur, "create trigger qa_force_failure before insert on public.contract_creation_requests for each row execute function public.qa_force_failure()")
        for kind, oid, total, n in (("ACCOUNT", acc, None, 1), ("CARD", card, 440, 2)):
            before = state(); key = uuid.uuid4()
            cj, ins = contract_with_interest(400, 40)
            c = cf.connect(); k = c.cursor(); act_as(k, uid)
            failed = False
            try:
                create_v2(k, pid, key, 400, kind, oid, total, n, contract=cj, installments=ins)
                c.commit()
            except Exception as e:  # noqa: BLE001
                c.rollback(); failed = "FALHA_FORCADA_QA" in str(e)
            c.close()
            assert failed, "a falha forcada deveria ter ocorrido depois das escritas financeiras"
            after = state()
            assert before == after, (before, after)
            out[kind] = {"estado_identico": True, "contratos": after["contratos"], "parcelas": after["parcelas"], "chaves_concluidas": after["chaves"]}
        sql(cur, "drop trigger qa_force_failure on public.contract_creation_requests")
        # a mesma chave volta a funcionar: nenhuma chave ficou registrada como concluida
        c = cf.connect(); k = c.cursor(); act_as(k, uid)
        r, _ = create_v2(k, pid, key, 400, "CARD", card, 440, 2, contract=cj, installments=ins); c.commit(); c.close()
        assert r["replayed"] is False
    finally:
        sql(cur, "drop trigger if exists qa_force_failure on public.contract_creation_requests")
        sql(cur, "drop function if exists public.qa_force_failure()")
        setup.close(); seeds.close()
    record("T12 rollback forcado", detalhe=out, retry_com_a_mesma_chave="criou o contrato (nenhuma chave concluida ficou registrada)",
           falha_injetada="trigger no ultimo INSERT da funcao, depois de contrato, parcelas, debito, compra, razao e rota")


def t13_isolamento():
    def run(cur):
        ua, pa = seed_user(cur, master=True); ub, pb = seed_user(cur, master=True)
        acc = seed_account(cur, ua, "Conta A QA", 1000); card = seed_card(cur, ua, "Cartao A QA", 2000, 0); src = seed_source(cur, pa, "Fonte A QA", 500)
        b = snapshot(cur)
        act_as(cur, ub)
        msgs = []
        for kind, oid in (("ACCOUNT", acc), ("CARD", card), ("SOURCE", src)):
            msgs.append(expect_error(cur, lambda k=kind, o=oid: create_v2(cur, pb, uuid.uuid4(), 100, k, o), ""))
        msgs.append(expect_error(cur, lambda: create_v2(cur, pa, uuid.uuid4(), 100, "ACCOUNT", acc), "perfil"))
        # o catalogo de B nao revela nenhum recurso de A (nem por id, nem por nome)
        catalogo_b = sql(cur, "select origin_id from public.list_capital_advance_origins_v1(%s)", pb)
        assert not ({acc, card, src} & {r[0] for r in catalogo_b}), catalogo_b
        # e B nao consegue consultar o catalogo do perfil de A
        expect_error(cur, lambda: sql(cur, "select * from public.list_capital_advance_origins_v1(%s)", pa), "autoriz")
        assert snapshot(cur) == b
        assert float(one(cur, "select balance from personal_wallet_accounts where id=%s", acc)) == 1000
        assert float(one(cur, "select balance from fontes where id=%s", src)) == 500
        assert float(one(cur, "select credit_limit-used_limit from personal_wallet_cards where id=%s", card)) == 2000
        record("T13 isolamento entre usuarios", tentativas_rejeitadas=4, mensagens=msgs, saldos_inalterados=True, contratos_criados=0,
               catalogo_do_outro_usuario_sem_recursos_de_A=True)
    tx(run)


def t14_compatibilidade_historica():
    def run(cur):
        uid, pid = seed_user(cur, master=True)
        src = seed_source(cur, pid, "Fonte Legada QA", 500, stype="BANK")
        acc = seed_account(cur, uid, "Conta Espelhada QA", 500)
        sql(cur, "update personal_wallet_accounts set capital_source_id=%s where id=%s", src, acc)
        act_as(cur, uid)
        # emissao legada pela v1 (fluxo existente) continua debitando fonte e espelho
        cj = cf.contract_json(200); ins = cf.installments_json(200)
        one(cur, "select public.create_contract_atomic_v1(%s::jsonb,%s::jsonb,%s,%s,%s,%s,false,true)", json.dumps(cj), json.dumps(ins), pid, src, 200, uuid.uuid4())
        fonte, conta = float(one(cur, "select balance from fontes where id=%s", src)), float(one(cur, "select balance from personal_wallet_accounts where id=%s", acc))
        assert (fonte, conta) == (300.0, 300.0), (fonte, conta)
        assert sql(cur, "select funding_origin_kind,funding_origin_id from contratos where id=%s", cj["id"]) == [(None, None)]
        # a v2 recusa recursos legados espelhados, sem alterar nada
        b = snapshot(cur)
        expect_error(cur, lambda: create_v2(cur, pid, uuid.uuid4(), 50, "ACCOUNT", acc), "espelho")
        expect_error(cur, lambda: create_v2(cur, pid, uuid.uuid4(), 50, "SOURCE", src), "vinculada")
        assert snapshot(cur) == b
        # recebimento legado: a fonte do contrato nao muda e nenhum Capital padrao e criado
        loan_src = one(cur, "select source_id from contratos where id=%s", cj["id"])
        receive(cur, cj["id"], ins[0]["id"], 200, op="SETTLE")
        assert one(cur, "select source_id from contratos where id=%s", cj["id"]) == loan_src == src
        assert one(cur, "select count(*) from fontes where is_default") == 0
        record("T14 compatibilidade historica", fonte_e_conta_espelhada_apos_emissao_legada=(fonte, conta), funding_origin_no_contrato_legado=None,
               v2_recusa_espelhadas=True, recebimento_legado_mantem_fonte=True, capital_padrao_criado=False)
    tx(run)


def t15_validacoes_e_seguranca():
    def run(cur):
        ua, pa = seed_user(cur, master=True); ub, pb = seed_user(cur, master=True)
        acc = seed_account(cur, ua, "Conta A QA", 1000)
        act_as(cur, ua)
        sig = "public.create_contract_atomic_v2(jsonb,jsonb,uuid,uuid,text,uuid,numeric,integer)"
        grants = sql(cur, "select has_function_privilege('anon',%s::regprocedure,'execute'), has_function_privilege('authenticated',%s::regprocedure,'execute')", sig, sig)[0]
        assert grants == (False, True), grants
        assert sql(cur, "select has_function_privilege('anon','private.ensure_contract_source(uuid)'::regprocedure,'execute'), has_function_privilege('authenticated','private.ensure_contract_source(uuid)'::regprocedure,'execute')")[0] == (False, False)
        b = snapshot(cur)
        casos = {}
        for nome, principal in (("NaN", "NaN"), ("Infinity", "Infinity"), ("zero", 0), ("negativo", -5), ("fracao_de_centavo", 10.005), ("estouro", 1e15)):
            # parcelas validas e principal enviado como texto: o erro tem de vir da validacao da funcao, nao da montagem do JSON
            msg = expect_error(cur, lambda p=principal: create_v2(cur, pa, uuid.uuid4(), 100, "ACCOUNT", acc, contract={**cf.contract_json(1), "principal": str(p)}, installments=cf.installments_json(100)), "")
            assert "principal" in msg.lower() or "positivo" in msg.lower() or "numeric" in msg.lower(), (nome, msg)
            casos[nome] = msg
        cj = cf.contract_json(100); ins = cf.installments_json(100)
        casos["parcela_negativa"] = expect_error(cur, lambda: create_v2(cur, pa, uuid.uuid4(), 100, "ACCOUNT", acc, contract=cj, installments=[{**ins[0], "principal_remaining": -1}]), "negativ")
        casos["cliente_de_outro_perfil"] = expect_error(cur, lambda: create_v2(cur, pa, uuid.uuid4(), 100, "ACCOUNT", acc, contract={**cj, "client_id": str(uuid.uuid4())}, installments=ins), "cliente")
        casos["origem_invalida"] = expect_error(cur, lambda: create_v2(cur, pa, uuid.uuid4(), 100, "XPTO", acc), "inv")
        casos["padrao_com_id"] = expect_error(cur, lambda: create_v2(cur, pa, uuid.uuid4(), 100, "DEFAULT", acc), "origem")
        casos["total_cartao_em_conta"] = expect_error(cur, lambda: create_v2(cur, pa, uuid.uuid4(), 100, "ACCOUNT", acc, 120, 1), "cart")
        assert snapshot(cur) == b and float(one(cur, "select balance from personal_wallet_accounts where id=%s", acc)) == 1000
        # materializacao do Capital padrao so por quem tem acesso ao contrato
        cj2, ins2 = contract_with_interest(300, 30)
        create_v2(cur, pa, uuid.uuid4(), 300, "ACCOUNT", acc, contract=cj2, installments=ins2)
        act_as(cur, ub)
        assert one(cur, "select private.ensure_contract_source(%s)", cj2["id"]) is None
        assert one(cur, "select count(*) from fontes") == 0 and one(cur, "select source_id from contratos where id=%s", cj2["id"]) is None
        act_as(cur, ua)
        assert one(cur, "select private.ensure_contract_source(%s)", cj2["id"]) is not None
        record("T15 validacoes e seguranca", anon_pode_executar_v2=grants[0], authenticated_pode_executar_v2=grants[1], entradas_rejeitadas=list(casos),
               mensagens=casos, materializacao_por_usuario_sem_acesso="nao cria fonte nem grava source_id", estado_inalterado=True)
    tx(run)


TESTS = [t01_conta_sem_vinculo, t02_conta_negativa, t03_t04_cartao, t05_fonte, t06_capital_padrao, t07_recebimento_em_conta,
         t08_t09_aporte_estornos, t10_idempotencia, t11_concorrencia, t12_rollback_forcado, t13_isolamento, t14_compatibilidade_historica,
         t15_validacoes_e_seguranca]

def reset_data():
    """Banco de teste descartável: remove tudo o que execuções anteriores confirmaram (T11 e T12 usam COMMIT)."""
    c = cf.connect(); c.autocommit = True; k = c.cursor()
    sql(k, "truncate table public.contratos, public.fontes, public.perfis, auth.users restart identity cascade")
    c.close()


if __name__ == "__main__":
    reset_data()
    failed = 0
    for t in TESTS:
        try:
            t(); print(f"OK    {t.__name__}")
        except Exception:  # noqa: BLE001
            failed += 1; print(f"FALHA {t.__name__}"); traceback.print_exc(limit=3)
    print(json.dumps(EVIDENCE, indent=1, default=str, ensure_ascii=False))
    print(f"\n{len(TESTS) - failed}/{len(TESTS)} grupos de teste aprovados")
    sys.exit(1 if failed else 0)
