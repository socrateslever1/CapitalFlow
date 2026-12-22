-- Emissão de contrato barra saldo/limite insuficiente (decisão do proprietário
-- em 22/12/2026, vistoria de emissão): a fonte não pode ficar negativa ao
-- emitir. Vale para Capital padrão/fonte independente e conta (saldo >=
-- principal) e para cartão (limite disponível >= total cobrado no cartão).
-- O caminho legado de cartão (finalize_card_funded_loan_v1) já barrava o
-- limite, exceto cobrança bancária já realizada e comprovada.
-- Migration idempotente no mesmo padrão de 20261222124202: remenda as
-- definições atuais de create_contract_atomic_v1/v2 sem tocar em saldos,
-- contratos ou parcelas existentes. Rollback: reaplicar as definições
-- anteriores das duas funções (sem o bloco de conferência).
DO $fix$
DECLARE
  v_definition text;
  v_matches integer;
  v_anchor text;
  v_replacement text;
BEGIN
  -- v2: conferência logo após resolver e travar a origem.
  SELECT count(*), max(pg_get_functiondef(p.oid))
    INTO v_matches, v_definition
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'create_contract_atomic_v2';
  IF v_matches <> 1 THEN
    RAISE EXCEPTION 'Expected one signature for create_contract_atomic_v2, found %', v_matches;
  END IF;
  IF strpos(v_definition, 'Saldo insuficiente na fonte de capital para emitir') = 0 THEN
    v_anchor := '  v_method := case v_kind';
    IF length(v_definition) - length(replace(v_definition, v_anchor, '')) <> length(v_anchor) THEN
      RAISE EXCEPTION 'Expected anchor exactly once in create_contract_atomic_v2';
    END IF;
    v_replacement :=
      '  -- Saldo/limite insuficiente barra a emissão; a origem nunca fica negativa.' || E'\n' ||
      '  if v_kind in (''DEFAULT'', ''SOURCE'') and coalesce(v_source.balance, 0) < v_amount then' || E'\n' ||
      '    raise exception ''Saldo insuficiente na fonte de capital para emitir este contrato. Saldo disponível: R$ %. Principal: R$ %. Aporte saldo na fonte ou escolha outra origem.'',' || E'\n' ||
      '      replace(to_char(coalesce(v_source.balance, 0), ''FM999999999990.00''), ''.'', '',''),' || E'\n' ||
      '      replace(to_char(v_amount, ''FM999999999990.00''), ''.'', '','') using errcode = ''22023'';' || E'\n' ||
      '  elsif v_kind = ''ACCOUNT'' and coalesce(v_account.balance, 0) < v_amount then' || E'\n' ||
      '    raise exception ''Saldo insuficiente na conta para emitir este contrato. Saldo disponível: R$ %. Principal: R$ %. Escolha outra conta ou outra origem.'',' || E'\n' ||
      '      replace(to_char(coalesce(v_account.balance, 0), ''FM999999999990.00''), ''.'', '',''),' || E'\n' ||
      '      replace(to_char(v_amount, ''FM999999999990.00''), ''.'', '','') using errcode = ''22023'';' || E'\n' ||
      '  elsif v_kind = ''CARD'' and round(coalesce(v_card.credit_limit, 0) - coalesce(v_card.used_limit, 0), 2) < v_total then' || E'\n' ||
      '    raise exception ''Limite disponível do cartão insuficiente para emitir este contrato. Limite disponível: R$ %. Total no cartão: R$ %. Escolha outro cartão ou outra origem.'',' || E'\n' ||
      '      replace(to_char(round(coalesce(v_card.credit_limit, 0) - coalesce(v_card.used_limit, 0), 2), ''FM999999999990.00''), ''.'', '',''),' || E'\n' ||
      '      replace(to_char(v_total, ''FM999999999990.00''), ''.'', '','') using errcode = ''22023'';' || E'\n' ||
      '  end if;' || E'\n' || E'\n' ||
      v_anchor;
    v_definition := replace(v_definition, v_anchor, v_replacement);
    v_definition := replace(v_definition,
      '-- Resolução e bloqueio da origem. Saldos e disponibilidades podem ficar negativos.',
      '-- Resolução e bloqueio da origem.');
    EXECUTE v_definition;
  END IF;

  -- v1: conferência da fonte antes de gravar o contrato, só quando há débito
  -- na fonte (cartão legado confere o limite em finalize_card_funded_loan_v1;
  -- p_debit_source = false é o fluxo legado sem movimentação).
  SELECT count(*), max(pg_get_functiondef(p.oid))
    INTO v_matches, v_definition
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'create_contract_atomic_v1';
  IF v_matches <> 1 THEN
    RAISE EXCEPTION 'Expected one signature for create_contract_atomic_v1, found %', v_matches;
  END IF;
  IF strpos(v_definition, 'Saldo insuficiente na fonte de capital para emitir') = 0 THEN
    v_anchor := '  v_response jsonb;' || E'\n' || 'begin';
    IF length(v_definition) - length(replace(v_definition, v_anchor, '')) <> length(v_anchor) THEN
      RAISE EXCEPTION 'Expected declare anchor exactly once in create_contract_atomic_v1';
    END IF;
    v_definition := replace(v_definition, v_anchor,
      '  v_response jsonb;' || E'\n' || '  v_source_balance numeric;' || E'\n' || 'begin');

    v_anchor := '  insert into public.contratos select v_contract.*;';
    IF length(v_definition) - length(replace(v_definition, v_anchor, '')) <> length(v_anchor) THEN
      RAISE EXCEPTION 'Expected insert anchor exactly once in create_contract_atomic_v1';
    END IF;
    v_replacement :=
      '  -- Saldo insuficiente barra a emissão; a fonte nunca fica negativa.' || E'\n' ||
      '  if p_debit_source and not p_card_funded then' || E'\n' ||
      '    select balance into v_source_balance from public.fontes' || E'\n' ||
      '    where id = v_source_id and profile_id = p_profile_id and archived_at is null' || E'\n' ||
      '    for update;' || E'\n' ||
      '    if not found then' || E'\n' ||
      '      raise exception ''Fonte de capital indisponível.'' using errcode = ''42501'';' || E'\n' ||
      '    end if;' || E'\n' ||
      '    if coalesce(v_source_balance, 0) < v_amount then' || E'\n' ||
      '      raise exception ''Saldo insuficiente na fonte de capital para emitir este contrato. Saldo disponível: R$ %. Principal: R$ %. Aporte saldo na fonte ou escolha outra origem.'',' || E'\n' ||
      '        replace(to_char(coalesce(v_source_balance, 0), ''FM999999999990.00''), ''.'', '',''),' || E'\n' ||
      '        replace(to_char(v_amount, ''FM999999999990.00''), ''.'', '','') using errcode = ''22023'';' || E'\n' ||
      '    end if;' || E'\n' ||
      '  end if;' || E'\n' ||
      v_anchor;
    v_definition := replace(v_definition, v_anchor, v_replacement);
    EXECUTE v_definition;
  END IF;
END
$fix$;

notify pgrst, 'reload schema';
