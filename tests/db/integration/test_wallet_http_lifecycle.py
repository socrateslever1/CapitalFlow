"""Local-only authenticated HTTP regression using real PostgREST RPCs.

Run exclusively in the disposable CI Supabase project. Uses fictional rows
and commits fixture setup because REST uses independent database sessions.
The runner destroys the entire local database after completion.
"""
import base64
import datetime
import decimal
import hashlib
import hmac
import json
import os
import shlex
import sys
import time
import urllib.error
import urllib.request
import uuid

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'direct-origin'))
import cf
from psycopg2.extensions import parse_dsn

API = 'http://127.0.0.1:54321'
EXPECTED_DSN = {'host': '127.0.0.1', 'port': '54322', 'dbname': 'postgres', 'user': 'postgres'}

if os.environ.get('GITHUB_ACTIONS') != 'true' or os.environ.get('RUNNER_ENVIRONMENT') != 'github-hosted':
    raise RuntimeError('This committed-fixture test requires a disposable GitHub-hosted runner.')
dsn = parse_dsn(cf.DSN)
if any(dsn.get(k) != v for k, v in EXPECTED_DSN.items()) or set(dsn) - {
    *EXPECTED_DSN, 'password', 'connect_timeout', 'options'
}:
    raise RuntimeError('Non-disposable database connection refused.')

settings = {}
for line in sys.stdin:
    key, sep, raw = line.strip().partition('=')
    if sep and key in {'API_URL', 'JWT_SECRET', 'ANON_KEY'}:
        values = shlex.split(raw)
        if len(values) != 1:
            raise RuntimeError('Invalid local Supabase environment format.')
        settings[key] = values[0]
if settings.get('API_URL') != API or not settings.get('JWT_SECRET') or not settings.get('ANON_KEY'):
    raise RuntimeError('Expected local Supabase URL and local JWT credentials; aborting.')
if len(settings['JWT_SECRET']) < 32:
    raise RuntimeError('Invalid local signing secret.')

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())

def b64(value):
    return base64.urlsafe_b64encode(value).rstrip(b'=')

def token(uid):
    now = int(time.time())
    head = b64(b'{"alg":"HS256","typ":"JWT"}')
    body = b64(json.dumps({'sub': str(uid), 'role': 'authenticated', 'aud': 'authenticated',
                           'iat': now, 'exp': now + 600, 'iss': 'supabase'}, separators=(',', ':')).encode())
    content = head + b'.' + body
    signature = b64(hmac.new(settings['JWT_SECRET'].encode(), content, hashlib.sha256).digest())
    return (content + b'.' + signature).decode()

def request(path, jwt, payload=None, expect_denied=False):
    if not path.startswith('/rest/v1/') or '://' in path:
        raise RuntimeError('Only local PostgREST paths are permitted.')
    req = urllib.request.Request(API + path, data=None if payload is None else json.dumps(payload).encode(),
        headers={'apikey': settings['ANON_KEY'], 'Authorization': 'Bearer ' + jwt,
                 'Content-Type': 'application/json', 'Accept': 'application/json'})
    try:
        with opener.open(req, timeout=20) as response:
            result = json.loads(response.read())
    except urllib.error.HTTPError as error:
        body = json.loads(error.read())
        if expect_denied and error.code in {400, 401, 403, 404}:
            return body
        raise AssertionError(f'Unexpected HTTP {error.code}: {body.get("code")}: {body.get("message")}') from None
    if expect_denied:
        raise AssertionError('Unauthorized RPC unexpectedly succeeded.')
    return result

def rpc(name, jwt, **params):
    return request('/rest/v1/rpc/' + name, jwt, params)

def money(value):
    return decimal.Decimal(str(value))

def same(actual, expected):
    assert money(actual) == money(expected), f'Expected {expected}, got {actual}'

def row(table, id_, jwt, fields):
    values = request(f'/rest/v1/{table}?id=eq.{id_}&select={fields}', jwt)
    assert len(values) == 1, f'Expected exactly one visible {table} row, got {len(values)}'
    return values[0]

def check_state(jwt, account, card, balance, used):
    same(row('personal_wallet_accounts', account, jwt, 'balance')['balance'], balance)
    c = row('personal_wallet_cards', card, jwt, 'credit_limit,used_limit')
    same(c['credit_limit'], 3000)
    same(c['used_limit'], used)
    same(money(c['credit_limit']) - money(c['used_limit']), 3000 - used)

with cf.connect() as setup:
    cur = setup.cursor()
    owner, _ = cf.seed_user(cur, master=True)
    other, _ = cf.seed_user(cur, master=True)
    account = cf.seed_account(cur, owner, 'Conta ficticia QA', 1000)
    card = cf.seed_card(cur, owner, 'Cartao ficticio QA', 3000, 0)
    payable = cf.one(cur, """insert into public.personal_wallet_payables
      (owner_user_id,creditor_name,description,amount,total_amount,outstanding_balance,due_date,status)
      values (%s,'Credor QA','Conta ficticia',200,200,200,current_date,'PENDING') returning id""", owner)
    today = cf.one(cur, 'select current_date').isoformat()
    setup.commit()
setup.close()

owner_jwt, other_jwt = token(owner), token(other)
account, card, payable = map(str, (account, card, payable))
check_state(owner_jwt, account, card, 1000, 0)
assert request(f'/rest/v1/personal_wallet_accounts?id=eq.{account}&select=id', other_jwt) == []

pay_params = dict(p_payable_id=payable, p_amount=200, p_account_id=account,
                  p_proof_path=None, p_request_id=str(uuid.uuid4()))
denied = request('/rest/v1/rpc/personal_wallet_pay_payable', other_jwt, pay_params, expect_denied=True)
assert 'nao encontrad' in denied.get('message', '').lower() or 'sessao invalida' in denied.get('message', '').lower(), denied
same(rpc('personal_wallet_pay_payable', owner_jwt, **pay_params)['outstanding_balance'], 0)
assert rpc('personal_wallet_pay_payable', owner_jwt, **pay_params)['idempotent'] is True
check_state(owner_jwt, account, card, 800, 0)

expense_params = dict(p_description='Compra ficticia QA', p_amount=300, p_category='Outros',
                      p_expense_date=today, p_due_date=None, p_account_id=None, p_card_id=card,
                      p_status='PENDING', p_installment_count=1, p_recurrence=None,
                      p_notes=None, p_request_id=str(uuid.uuid4()))
denied = request('/rest/v1/rpc/personal_wallet_create_expense', other_jwt, expense_params, expect_denied=True)
assert 'cartao' in denied.get('message', '').lower() or 'acesso nao autorizado' in denied.get('message', '').lower(), denied
expense = rpc('personal_wallet_create_expense', owner_jwt, **expense_params)
assert isinstance(expense, str) and uuid.UUID(expense)
assert rpc('personal_wallet_create_expense', owner_jwt, **expense_params) == expense
check_state(owner_jwt, account, card, 800, 300)
installments = request('/rest/v1/personal_wallet_expense_installments?expense_id=eq.' + expense +
                       '&select=due_month,amount,status', owner_jwt)
assert len(installments) == 1
same(installments[0]['amount'], 300)
due = datetime.date.fromisoformat(installments[0]['due_month']).replace(day=1).isoformat()

invoice_params = dict(p_card_id=card, p_due_month=due, p_account_id=account,
                      p_amount=300, p_request_id=str(uuid.uuid4()))
same(rpc('personal_wallet_pay_invoice_partial', owner_jwt, **invoice_params), 300)
same(rpc('personal_wallet_pay_invoice_partial', owner_jwt, **invoice_params), 300)
check_state(owner_jwt, account, card, 500, 0)
assert row('personal_wallet_payables', payable, owner_jwt, 'status')['status'] == 'PAID'
assert row('personal_wallet_expenses', expense, owner_jwt, 'status')['status'] == 'PAID'

with cf.connect() as audit:
    cur = audit.cursor()
    for table, key in [('personal_wallet_payable_payments', pay_params['p_request_id']),
                       ('personal_wallet_expenses', expense_params['p_request_id']),
                       ('personal_wallet_invoice_payments', invoice_params['p_request_id'])]:
        # table names are fixed in this test; request keys are query parameters.
        count = cf.one(cur, f'select count(*) from public.{table} where request_id=%s and owner_user_id=%s', key, owner)
        assert count == 1, f'{table}: expected one persisted event, got {count}'
audit.close()
print('PASS: local authenticated HTTP lifecycle, exact balances, isolated profiles and three idempotent replays.')
