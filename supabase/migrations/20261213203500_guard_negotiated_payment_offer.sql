-- Protege a condição de quitação personalizada contra alteração concorrente do saldo.
-- A v4 mantém autorização, locks e escrituração; divergência aborta a transação
-- inteira (inclusive histórico e atualizações internas). A RPC anterior permanece compatível.
CREATE FUNCTION public.set_installment_payment_offer_checked(
  p_loan_id uuid, p_installment_id uuid, p_agreed_date date, p_valid_until date,
  p_discount_value numeric, p_waive_fine boolean, p_waive_daily_interest boolean,
  p_note text, p_expected_subtotal numeric, p_expected_amount numeric
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public','pg_temp'
AS $checked$
DECLARE
  v_result jsonb;
  v_amount numeric;
  v_discount numeric;
BEGIN
  IF p_expected_subtotal IS NULL OR p_expected_amount IS NULL OR p_discount_value IS NULL
     OR p_expected_subtotal::text IN ('NaN','Infinity','-Infinity')
     OR p_expected_amount::text IN ('NaN','Infinity','-Infinity')
     OR p_discount_value::text IN ('NaN','Infinity','-Infinity')
     OR p_expected_amount <= 0.05 OR p_discount_value < 0
     OR p_expected_subtotal <> round(p_expected_subtotal,2)
     OR p_expected_amount <> round(p_expected_amount,2)
     OR p_discount_value <> round(p_discount_value,2)
     OR p_expected_subtotal <> p_expected_amount + p_discount_value THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Valores negociados invalidos.';
  END IF;
  v_result := public.set_installment_payment_offer_v4(
    p_loan_id,p_installment_id,p_agreed_date,p_valid_until,0,p_discount_value,
    p_waive_fine,p_waive_daily_interest,p_note,'SETTLEMENT'
  );
  v_amount := (v_result->>'offered_amount')::numeric;
  v_discount := (v_result->>'discount_total')::numeric;
  IF v_amount IS DISTINCT FROM p_expected_amount
     OR v_discount IS DISTINCT FROM p_discount_value
     OR (v_amount + v_discount) IS DISTINCT FROM p_expected_subtotal THEN
    RAISE EXCEPTION USING ERRCODE='40001', MESSAGE='Saldo alterado; revise o valor negociado.';
  END IF;
  RETURN v_result;
END;
$checked$;
REVOKE ALL ON FUNCTION public.set_installment_payment_offer_checked(
  uuid,uuid,date,date,numeric,boolean,boolean,text,numeric,numeric
) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_installment_payment_offer_checked(
  uuid,uuid,date,date,numeric,boolean,boolean,text,numeric,numeric
) TO authenticated,service_role;
NOTIFY pgrst,'reload schema';
