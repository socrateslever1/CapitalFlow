-- Only for disposable PostgreSQL CI. Minimal surrounding schema; production payable/payment
-- columns and relevant constraints reproduced from read-only catalog inspection 2026-12-07.
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA private;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
GRANT USAGE ON SCHEMA auth TO authenticated,anon;
CREATE TABLE public.perfis(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id),usuario_email text,email text);
CREATE TABLE public.user_modulos(user_id uuid REFERENCES auth.users(id),modulo_chave text,ativo boolean,PRIMARY KEY(user_id,modulo_chave));
CREATE TABLE public.personal_wallet_accounts(id uuid PRIMARY KEY,owner_user_id uuid NOT NULL REFERENCES auth.users(id),nickname text NOT NULL,account_type text NOT NULL,balance numeric(14,2) NOT NULL,updated_at timestamptz DEFAULT now());
CREATE TABLE public.personal_wallet_cards(id uuid PRIMARY KEY);
CREATE TABLE public.personal_wallet_expenses(id uuid PRIMARY KEY);
CREATE TABLE public.personal_wallet_payables(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 creditor_name text NOT NULL CHECK(char_length(trim(creditor_name)) BETWEEN 1 AND 160),creditor_type text NOT NULL DEFAULT 'PERSON' CHECK(creditor_type IN ('PERSON','COMPANY')),
 description text NOT NULL CHECK(char_length(trim(description)) BETWEEN 1 AND 240),amount numeric(14,2) NOT NULL CHECK(amount>0),
 due_date date,status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','PARTIAL','PAID','OVERDUE','CANCELED')),
 notes text,paid_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 creditor_document text CHECK(creditor_document IS NULL OR creditor_document ~ '^[0-9]{11}$|^[0-9]{14}$'),
 total_amount numeric(14,2) NOT NULL CHECK(total_amount>0),outstanding_balance numeric(14,2) NOT NULL CHECK(outstanding_balance>=0 AND outstanding_balance<=total_amount),
 interest_rate numeric(8,4) NOT NULL DEFAULT 0 CHECK(interest_rate BETWEEN 0 AND 100),fine_percent numeric(8,4) NOT NULL DEFAULT 0 CHECK(fine_percent BETWEEN 0 AND 100),
 proof_path text,category text NOT NULL DEFAULT 'Outros',origin_type text,origin_account_id uuid REFERENCES personal_wallet_accounts(id) ON DELETE SET NULL,origin_card_id uuid REFERENCES personal_wallet_cards(id) ON DELETE SET NULL,
 CHECK((origin_type IS NULL AND origin_account_id IS NULL AND origin_card_id IS NULL) OR (origin_type='ACCOUNT' AND origin_account_id IS NOT NULL AND origin_card_id IS NULL) OR (origin_type='CARD' AND origin_card_id IS NOT NULL AND origin_account_id IS NULL) OR (origin_type='CASH' AND origin_account_id IS NULL AND origin_card_id IS NULL))
);
CREATE TABLE public.personal_wallet_payable_payments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,payable_id uuid NOT NULL REFERENCES personal_wallet_payables(id) ON DELETE CASCADE,
 account_id uuid REFERENCES personal_wallet_accounts(id) ON DELETE SET NULL,amount numeric(14,2) NOT NULL CHECK(amount>0),proof_path text,request_id uuid NOT NULL,paid_at timestamptz NOT NULL DEFAULT now(),
 card_id uuid REFERENCES personal_wallet_cards(id) ON DELETE SET NULL,expense_id uuid REFERENCES personal_wallet_expenses(id) ON DELETE SET NULL,card_interest_rate numeric(8,4) NOT NULL DEFAULT 0 CHECK(card_interest_rate BETWEEN 0 AND 100),card_interest_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK(card_interest_amount>=0),reversed_at timestamptz,UNIQUE(owner_user_id,request_id)
);
CREATE TABLE public.personal_wallet_account_operations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_user_id uuid NOT NULL REFERENCES auth.users(id),request_id uuid NOT NULL,operation_type text NOT NULL,from_account_id uuid REFERENCES personal_wallet_accounts(id),to_account_id uuid REFERENCES personal_wallet_accounts(id),amount numeric(14,2) NOT NULL CHECK(amount>0),description text,category text,operation_date date,UNIQUE(owner_user_id,request_id));
ALTER TABLE personal_wallet_payables ENABLE ROW LEVEL SECURITY;
ALTER TABLE personal_wallet_payable_payments ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON personal_wallet_payables,personal_wallet_payable_payments TO authenticated;
CREATE POLICY test_payable_read ON personal_wallet_payables FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE POLICY test_payment_read ON personal_wallet_payable_payments FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
-- Canonical production functions copied verbatim (definitions only, no user data).
CREATE OR REPLACE FUNCTION public.can_access_personal_wallet()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.user_modulos um
      WHERE um.user_id = auth.uid()
        AND um.modulo_chave = 'carteira'
        AND um.ativo = false
    );
$function$;


CREATE OR REPLACE FUNCTION public.personal_wallet_pay_payable(p_payable_id uuid, p_amount numeric, p_account_id uuid, p_proof_path text, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_owner uuid := (select auth.uid());
  v_payable public.personal_wallet_payables%rowtype;
  v_new_balance numeric(14,2);
begin
  if v_owner is null or not public.can_access_personal_wallet() then raise exception 'Sessao invalida'; end if;
  if p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then raise exception 'Valor invalido'; end if;
  if exists(select 1 from public.personal_wallet_payable_payments where owner_user_id = v_owner and request_id = p_request_id) then
    select outstanding_balance into v_new_balance from public.personal_wallet_payables where id = p_payable_id and owner_user_id = v_owner;
    return jsonb_build_object('outstanding_balance', v_new_balance, 'idempotent', true);
  end if;
  select * into v_payable from public.personal_wallet_payables where id = p_payable_id and owner_user_id = v_owner for update;
  if not found then raise exception 'Divida nao encontrada'; end if;
  if v_payable.status in ('PAID','CANCELED') then raise exception 'Divida encerrada'; end if;
  if p_amount > v_payable.outstanding_balance then raise exception 'Pagamento maior que o saldo'; end if;
  if p_account_id is not null then
    perform 1 from public.personal_wallet_accounts where id = p_account_id and owner_user_id = v_owner and balance >= p_amount for update;
    if not found then raise exception 'Conta sem saldo suficiente ou nao encontrada'; end if;
    update public.personal_wallet_accounts set balance = balance - p_amount, updated_at = now() where id = p_account_id and owner_user_id = v_owner;
    insert into public.personal_wallet_account_operations(owner_user_id, request_id, operation_type, from_account_id, to_account_id, amount, description, category, operation_date)
    values(v_owner, p_request_id, 'PAYMENT', p_account_id, null, p_amount, 'Pagamento: ' || v_payable.creditor_name, 'Contas a pagar', current_date);
  end if;
  v_new_balance := v_payable.outstanding_balance - p_amount;
  update public.personal_wallet_payables set
    outstanding_balance = v_new_balance,
    status = case when v_new_balance = 0 then 'PAID' else 'PARTIAL' end,
    paid_at = case when v_new_balance = 0 then now() else null end,
    proof_path = coalesce(p_proof_path, proof_path), updated_at = now()
  where id = p_payable_id and owner_user_id = v_owner;
  insert into public.personal_wallet_payable_payments(owner_user_id, payable_id, account_id, amount, proof_path, request_id)
  values(v_owner, p_payable_id, p_account_id, p_amount, p_proof_path, p_request_id);
  return jsonb_build_object('outstanding_balance', v_new_balance, 'idempotent', false);
end;
$function$;

REVOKE ALL ON FUNCTION public.personal_wallet_pay_payable(uuid,numeric,uuid,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.personal_wallet_pay_payable(uuid,numeric,uuid,text,uuid) TO authenticated;
