-- Edit/cancel obligations without altering recorded money movements.
CREATE TABLE IF NOT EXISTS private.wallet_payable_revisions (
  owner_user_id uuid NOT NULL,
  payable_id uuid NOT NULL,
  request_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('EDIT','CANCEL')),
  request_payload jsonb NOT NULL,
  before_row jsonb NOT NULL,
  after_row jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(owner_user_id,request_id)
);
ALTER TABLE private.wallet_payable_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.wallet_payable_revisions FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.personal_wallet_revise_payable(
  p_payable_id uuid, p_action text, p_expected_updated_at timestamptz, p_request_id uuid, p_patch jsonb DEFAULT '{}'::jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE
  v_owner uuid:=auth.uid();
  v_debt public.personal_wallet_payables%rowtype;
  v_after public.personal_wallet_payables%rowtype;
  v_replay private.wallet_payable_revisions%rowtype;
  v_paid numeric;
  v_total numeric;
  v_due date;
  v_creditor text;
  v_description text;
  v_category text;
  v_payload jsonb;
BEGIN
  IF v_owner IS NULL OR NOT public.can_access_personal_wallet() THEN RAISE EXCEPTION 'Acesso não autorizado.'; END IF;
  IF p_payable_id IS NULL OR p_request_id IS NULL OR p_expected_updated_at IS NULL OR p_action IS NULL OR p_action NOT IN ('EDIT','CANCEL') OR jsonb_typeof(p_patch) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Solicitação inválida.'; END IF;
  v_payload:=jsonb_build_object('id',p_payable_id,'action',p_action,'expected',p_expected_updated_at,'patch',p_patch);
  PERFORM pg_advisory_xact_lock(hashtextextended(v_owner::text,18273));
  SELECT * INTO v_replay FROM private.wallet_payable_revisions WHERE owner_user_id=v_owner AND request_id=p_request_id;
  IF FOUND THEN
    IF v_replay.request_payload IS DISTINCT FROM v_payload THEN RAISE EXCEPTION 'Identificador de solicitação já utilizado.'; END IF;
    RETURN v_replay.payable_id;
  END IF;
  SELECT * INTO v_debt FROM public.personal_wallet_payables WHERE id=p_payable_id AND owner_user_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dívida não encontrada.'; END IF;
  IF v_debt.updated_at IS DISTINCT FROM p_expected_updated_at THEN RAISE EXCEPTION 'A dívida mudou. Atualize a página antes de continuar.'; END IF;
  IF v_debt.status IN ('PAID','CANCELED') OR v_debt.outstanding_balance<=0 THEN RAISE EXCEPTION 'Dívida encerrada. Confira o histórico.'; END IF;
  SELECT coalesce(sum(amount),0) INTO v_paid FROM public.personal_wallet_payable_payments WHERE owner_user_id=v_owner AND payable_id=v_debt.id AND reversed_at IS NULL;
  IF v_debt.total_amount-v_debt.outstanding_balance<>v_paid THEN RAISE EXCEPTION 'Saldo e pagamentos divergentes. Confira o histórico antes de corrigir.'; END IF;
  IF p_action='CANCEL' THEN
    IF p_patch<>'{}'::jsonb THEN RAISE EXCEPTION 'Cancelamento inválido.'; END IF;
    IF v_paid<>0 THEN RAISE EXCEPTION 'Estorne os pagamentos antes de excluir esta dívida.'; END IF;
    UPDATE public.personal_wallet_payables SET status='CANCELED',paid_at=NULL,updated_at=clock_timestamp()
      WHERE id=v_debt.id AND owner_user_id=v_owner RETURNING * INTO v_after;
  ELSE
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_patch) k WHERE k NOT IN ('creditor_name','description','total_amount','due_date','category')) THEN RAISE EXCEPTION 'Campo de edição inválido.'; END IF;
    IF jsonb_typeof(p_patch->'total_amount') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Valor inválido.'; END IF;
    v_total:=(p_patch->>'total_amount')::numeric;
    IF v_total<=v_paid OR v_total>999999999999.99 OR round(v_total,2)<>v_total THEN RAISE EXCEPTION 'O total deve ser positivo, maior que o valor já pago e ter até dois centavos.'; END IF;
    v_creditor:=btrim(p_patch->>'creditor_name'); v_description:=btrim(p_patch->>'description'); v_category:=btrim(p_patch->>'category');
    IF v_creditor IS NULL OR length(v_creditor) NOT BETWEEN 1 AND 160 OR v_description IS NULL OR length(v_description) NOT BETWEEN 1 AND 240 OR v_category IS NULL OR length(v_category) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Confira credor, descrição e categoria.'; END IF;
    v_due:=nullif(p_patch->>'due_date','')::date;
    UPDATE public.personal_wallet_payables SET creditor_name=v_creditor,description=v_description,category=v_category,due_date=v_due,
      amount=v_total,total_amount=v_total,outstanding_balance=v_total-v_paid,
      status=CASE WHEN v_paid>0 THEN 'PARTIAL' ELSE 'PENDING' END,updated_at=clock_timestamp()
      WHERE id=v_debt.id AND owner_user_id=v_owner RETURNING * INTO v_after;
  END IF;
  INSERT INTO private.wallet_payable_revisions(owner_user_id,payable_id,request_id,action,request_payload,before_row,after_row)
    VALUES(v_owner,v_debt.id,p_request_id,p_action,v_payload,to_jsonb(v_debt),to_jsonb(v_after));
  RETURN v_debt.id;
END; $$;
REVOKE ALL ON FUNCTION public.personal_wallet_revise_payable(uuid,text,timestamptz,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.personal_wallet_revise_payable(uuid,text,timestamptz,uuid,jsonb) TO authenticated;

-- Read-only capability check: older database instances leave revision controls hidden.
CREATE OR REPLACE FUNCTION public.personal_wallet_payable_revision_available()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT auth.uid() IS NOT NULL AND public.can_access_personal_wallet()
$$;
REVOKE ALL ON FUNCTION public.personal_wallet_payable_revision_available() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.personal_wallet_payable_revision_available() TO authenticated;
