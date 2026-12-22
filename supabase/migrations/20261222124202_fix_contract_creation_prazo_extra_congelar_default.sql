-- Corrige erro 23502 na emissão de contratos: prazo_extra_congelar nulo.
-- create_contract_atomic_v1/v2 usam jsonb_populate_record(NULL::contratos,...),
-- que não aplica DEFAULT quando o registro inteiro é inserido via SELECT.
-- Preserva SECURITY DEFINER, grants, assinaturas e demais regras financeiras.
-- Migration idempotente, sem atualizar contratos ou parcelas existentes.
DO $fix$
DECLARE
  v_name text;
  v_definition text;
  v_anchor constant text := '''capital_only_recovery'', false';
  v_replacement constant text := '''capital_only_recovery'', false,' || E'\n' || '    ''prazo_extra_congelar'', false';
  v_matches integer;
BEGIN
  FOREACH v_name IN ARRAY ARRAY['create_contract_atomic_v1', 'create_contract_atomic_v2'] LOOP
    SELECT count(*), max(pg_get_functiondef(p.oid))
      INTO v_matches, v_definition
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = v_name;
    IF v_matches <> 1 THEN
      RAISE EXCEPTION 'Expected one signature for %, found %', v_name, v_matches;
    END IF;
    IF strpos(v_definition, '''prazo_extra_congelar'', false') > 0 THEN
      CONTINUE;
    END IF;
    IF length(v_definition) - length(replace(v_definition, v_anchor, '')) <> length(v_anchor) THEN
      RAISE EXCEPTION 'Expected anchor exactly once in %', v_name;
    END IF;
    EXECUTE replace(v_definition, v_anchor, v_replacement);
  END LOOP;
END
$fix$;
