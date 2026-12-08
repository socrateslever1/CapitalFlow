"""Fixtures e utilitários para testes de integração contra PostgreSQL real (schema clonado de produção, sem dados).
Somente dados fictícios. Nunca aponte para um banco remoto: a conexão é sempre local."""
import json, os, uuid, psycopg2, psycopg2.extras
psycopg2.extras.register_uuid()

DSN = os.environ.get("CF_TEST_DSN", "host=127.0.0.1 dbname=cf_test user=cf_tester password=cf_pw_local")
assert "supabase" not in DSN and ("127.0.0.1" in DSN or "localhost" in DSN), "CF_TEST_DSN deve ser local"

def connect(autocommit=False):
    c = psycopg2.connect(DSN); c.autocommit = autocommit
    return c

def sql(cur, q, *a):
    cur.execute(q, a or None)
    try: return cur.fetchall()
    except psycopg2.ProgrammingError: return []

def one(cur, q, *a):
    r = sql(cur, q, *a); return r[0][0] if r else None

def act_as(cur, uid):
    """Simula a sessão autenticada do usuário (auth.uid()) dentro da transação atual."""
    cur.execute("select set_config('request.jwt.claim.sub', %s, true), set_config('request.jwt.claim.role','authenticated', true)", (str(uid),))

def seed_user(cur, master=False, wallet=True):
    uid, pid = uuid.uuid4(), uuid.uuid4()
    email = f"qa-{uid.hex[:8]}@example.test"
    sql(cur, "insert into auth.users(id,email) values (%s,%s)", uid, email)
    sql(cur, "insert into public.perfis(id,user_id,usuario_email,email) values (%s,%s,%s,%s)", pid, uid, email, email)
    if wallet: sql(cur, "insert into public.user_modulos(user_id,modulo_chave,ativo) values (%s,'carteira',true)", uid)
    if master: sql(cur, "insert into public.platform_admins(user_id,role) values (%s,'SUPER_ADMIN')", uid)
    return uid, pid

def seed_account(cur, uid, nickname, balance, atype="CHECKING"):
    i = uuid.uuid4()
    sql(cur, "insert into public.personal_wallet_accounts(id,owner_user_id,nickname,account_type,balance) values (%s,%s,%s,%s,%s)", i, uid, nickname, atype, balance)
    return i

def seed_card(cur, uid, nickname, limit, used, closing=26, due=5):
    i = uuid.uuid4()
    # O uso inicial do limite é declarado como saldo de abertura, como nos cartões reais (o banco recalcula used_limit).
    sql(cur, "insert into public.personal_wallet_cards(id,owner_user_id,nickname,credit_limit,used_limit,closing_day,due_day,status,initial_future_installments_balance,opening_unallocated_amount) values (%s,%s,%s,%s,%s,%s,%s,'ACTIVE',%s,%s)", i, uid, nickname, limit, used, closing, due, used, used)
    return i

def seed_source(cur, pid, name, balance, stype="INDEPENDENT", default=False):
    i = uuid.uuid4()
    sql(cur, "insert into public.fontes(id,profile_id,name,type,balance,is_default) values (%s,%s,%s,%s,%s,%s)", i, pid, name, stype, balance, default)
    return i

def contract_json(principal, rate="10", extra=None, cid=None):
    c = {"id": str(cid or uuid.uuid4()), "debtor_name": "Cliente Ficticio QA", "debtor_phone": "92900000000",
         "principal": principal, "interest_rate": rate, "fine_percent": "2", "daily_interest_percent": "1",
         "start_date": "2026-11-01", "total_to_receive": float(principal) * 1.1, "billing_cycle": "MONTHLY",
         "amortization_type": "JUROS", "status": "ATIVO"}
    c.update(extra or {}); return c

def installments_json(principal, n=1):
    base = round(float(principal) / n, 2)
    return [{"id": str(uuid.uuid4()), "numero_parcela": k + 1, "due_date": f"2026-{12 + (k // 12):02d}-{(k % 12) + 1:02d}" if False else f"2026-12-{min(28, k + 1):02d}",
             "amount": base, "scheduled_principal": base, "scheduled_interest": 0, "principal_remaining": base,
             "interest_remaining": 0, "late_fee_accrued": 0} for k in range(n)]

def create_v2(cur, pid, request_id, principal, kind="DEFAULT", origin_id=None, card_total=None, card_installments=1, contract=None, installments=None):
    c = contract or contract_json(principal)
    ins = installments or installments_json(principal)
    return one(cur, "select public.create_contract_atomic_v2(%s::jsonb,%s::jsonb,%s,%s,%s,%s,%s,%s)",
               json.dumps(c), json.dumps(ins), pid, request_id, kind, origin_id, card_total, card_installments), c

def snapshot(cur, uid=None):
    """Contagens e saldos globais usados para provar ausência de fontes-espelho e efeitos colaterais."""
    return {
        "fontes": one(cur, "select count(*) from public.fontes"),
        "contratos": one(cur, "select count(*) from public.contratos"),
        "parcelas": one(cur, "select count(*) from public.parcelas"),
        "transacoes": one(cur, "select count(*) from public.transacoes"),
        "ops": one(cur, "select count(*) from public.personal_wallet_account_operations"),
        "despesas": one(cur, "select count(*) from public.personal_wallet_expenses"),
        "refs": one(cur, "select count(*) from public.capital_source_wallet_references"),
    }

def contract_with_interest(principal, interest, n=1, cid=None):
    """Contrato de parcela única com juros embutidos; devolve (contrato, parcelas)."""
    total = round(float(principal) + float(interest), 2)
    c = contract_json(principal, cid=cid, extra={"total_to_receive": total})
    ins = [{"id": str(uuid.uuid4()), "numero_parcela": 1, "due_date": "2026-12-01", "amount": total,
            "scheduled_principal": float(principal), "scheduled_interest": float(interest),
            "principal_remaining": float(principal), "interest_remaining": float(interest), "late_fee_accrued": 0}]
    return c, ins

def receive(cur, loan_id, inst_id, amount, key=None, dest_account=None, dest_source=None, op="SETTLE", date="2026-11-30", caixa=None):
    """Recebimento pelo motor real: destino opcional, prévia e execução, como em paymentEngineV4.ts."""
    key = key or uuid.uuid4()
    if dest_account or dest_source:
        sql(cur, "select public.personal_wallet_set_receipt_destination(%s,%s,%s,%s)", key, loan_id, dest_account, dest_source)
    prev = one(cur, "select public.preview_financial_operation_v4(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
               loan_id, inst_id, op, amount, "PIX", date, date, "NONE", 0, None)
    res = one(cur, "select public.process_financial_operation_v4(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s::jsonb)",
              key, loan_id, inst_id, op, amount, "PIX", date, date, "NONE", 0, None, caixa, None, json.dumps(prev))
    # O roteamento para a Carteira é um CONSTRAINT TRIGGER deferido: só dispara no COMMIT. Forçamos o disparo
    # dentro da transação de teste para observar o efeito final sem confirmar.
    sql(cur, "set constraints all immediate")
    sql(cur, "set constraints all deferred")
    return key, res

def balances(cur, uid=None, pid=None):
    return {
        "contas": {r[0]: float(r[1]) for r in sql(cur, "select nickname,balance from personal_wallet_accounts" + (" where owner_user_id=%s" if uid else ""), *( [uid] if uid else []))},
        "fontes": {r[0]: float(r[1]) for r in sql(cur, "select name,balance from fontes" + (" where profile_id=%s" if pid else ""), *([pid] if pid else []))},
        "cartoes": {r[0]: float(r[1]) for r in sql(cur, "select nickname,credit_limit-used_limit from personal_wallet_cards" + (" where owner_user_id=%s" if uid else ""), *([uid] if uid else []))},
        "interest_balance": float(one(cur, "select coalesce(interest_balance,0) from perfis where id=%s", pid) or 0) if pid else None,
    }
