-- Exclusão de contrato ciente da origem financeira.
-- 1) Contratos de origem direta (conta/cartão) devolvem pela origem real registrada, não por fonte.
-- 2) Aportes diretos ativos bloqueiam a exclusão com mensagem clara (antes falhava por FK).
-- 3) contract_creation_requests e as rotas da Carteira são removidas com o contrato (antes a FK impedia a exclusão
--    de qualquer contrato emitido pela via atômica).
-- Contratos legados (com fonte) mantêm o reembolso à fonte; a limpeza de contract_creation_requests agora também vale
-- para eles (antes a FK impedia a exclusão de qualquer contrato emitido pela via atômica v1).
-- Estorno da origem direta de um contrato emitido por create_contract_atomic_v2.
create or replace function private.reverse_contract_direct_origin(
  p_loan uuid, p_refund boolean, p_remaining numeric
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $function$
declare
  v_user uuid := auth.uid();
  v_tx public.transacoes%rowtype;
  v_route private.capital_advance_wallet_routes%rowtype;
  v_account public.personal_wallet_accounts%rowtype;
  v_card_used numeric;
  v_refund numeric(14,2) := 0;
  v_name text;
begin
  select t.* into v_tx from public.transacoes t
  where t.loan_id = p_loan and t.type = 'LOAN_INITIAL' and t.meta ->> 'engine' = 'CONTRACT_CREATE_V2'
  order by t.created_at limit 1;
  if not found then
    raise exception 'Lançamento inicial da origem direta não encontrado; exclusão bloqueada.';
  end if;
  select * into v_route from private.capital_advance_wallet_routes where transaction_id = v_tx.id for update;
  if not found then
    raise exception 'Vínculo da origem direta ausente; exclusão bloqueada.';
  end if;
  if v_user is null or v_route.owner_user_id is distinct from v_user or not public.can_access_personal_wallet()
     or (v_route.origin_kind = 'CARD' and not public.is_platform_super_admin()) then
    raise exception 'Estorno da Carteira não autorizado.' using errcode = '42501';
  end if;
  if v_route.reversed_at is not null then
    raise exception 'Origem do contrato já estornada.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 39247));
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 19283));
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 18273));

  if v_route.origin_kind = 'ACCOUNT' then
    select * into v_account from public.personal_wallet_accounts
    where id = v_route.origin_id and owner_user_id = v_user and archived_at is null for update;
    if not found then
      raise exception 'Conta original indisponível; exclusão com devolução bloqueada.';
    end if;
    if not exists (
      select 1 from public.personal_wallet_account_operations o
      where o.id = v_route.operation_id and o.owner_user_id = v_user and o.from_account_id = v_account.id
        and o.amount = v_route.wallet_amount and o.voided_at is null and o.contract_id = p_loan
    ) then
      raise exception 'Movimentação original divergente; exclusão bloqueada.';
    end if;
    update private.capital_advance_wallet_routes set reversed_at = now() where transaction_id = v_tx.id;
    if p_refund and coalesce(p_remaining, 0) > 0 then
      v_refund := least(round(p_remaining, 2), v_route.wallet_amount);
      v_name := coalesce(nullif(btrim((select debtor_name from public.contratos where id = p_loan)), ''), 'Contrato');
      update public.personal_wallet_accounts set balance = round(balance + v_refund, 2), updated_at = now()
      where id = v_account.id and owner_user_id = v_user;
      insert into public.personal_wallet_account_operations(
        owner_user_id, request_id, operation_type, to_account_id, amount, description, category, operation_date
      ) values (
        v_user, md5('contract-delete-account:' || p_loan::text)::uuid, 'LOAN_REPAYMENT', v_account.id, v_refund,
        left('Devolução na exclusão do contrato · ' || v_name, 240), 'Estorno de empréstimo',
        (now() at time zone 'America/Manaus')::date
      );
    end if;
  else
    -- Compra no cartão: só é desfeita enquanto estiver pendente, sem pagamento nem conciliação.
    perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':expense:' || v_route.expense_id::text, 0));
    select used_limit into v_card_used from public.personal_wallet_cards
    where id = v_route.origin_id and owner_user_id = v_user for update;
    if not found then
      raise exception 'Cartão original indisponível; exclusão bloqueada.';
    end if;
    -- Compara com o principal emitido (v_tx.amount), não com o total da compra, que inclui o custo do cartão.
    if p_refund and coalesce(p_remaining, 0) > 0 and round(p_remaining, 2) < v_tx.amount then
      raise exception 'Principal parcialmente recebido: estorno parcial do cartão indisponível. Estorne os recebimentos ou exclua sem devolução.';
    end if;
    if p_refund and coalesce(p_remaining, 0) > 0 then
      if not exists (
        select 1 from public.personal_wallet_expenses e
        where e.id = v_route.expense_id and e.owner_user_id = v_user and e.card_id = v_route.origin_id
          and e.amount = v_route.wallet_amount and e.status = 'PENDING'
      ) or exists (select 1 from public.personal_wallet_statement_rows where expense_id = v_route.expense_id)
        or exists (
          select 1 from public.personal_wallet_expense_installments
          where expense_id = v_route.expense_id and (status <> 'PENDING' or coalesce(paid_amount, 0) > 0)
        ) then
        raise exception 'Compra conciliada, alterada ou paga: estorno automático indisponível.';
      end if;
      update private.capital_advance_wallet_routes set reversed_at = now() where transaction_id = v_tx.id;
      perform public.personal_wallet_cancel_expense_idempotent(v_route.expense_id, md5('contract-delete-card:' || p_loan::text)::uuid);
      if (select used_limit from public.personal_wallet_cards where id = v_route.origin_id)
         is distinct from greatest(0, round(v_card_used - v_route.wallet_amount, 2)) then
        raise exception 'Posição do cartão divergente; concilie antes de excluir.';
      end if;
      v_refund := v_route.wallet_amount;
    else
      update private.capital_advance_wallet_routes set reversed_at = now() where transaction_id = v_tx.id;
    end if;
    delete from public.loan_card_wallet_charges where loan_id = p_loan and owner_user_id = v_user;
  end if;
  return jsonb_build_object('origin_kind', v_route.origin_kind, 'origin_id', v_route.origin_id, 'refunded', v_refund);
end;
$function$;
revoke all on function private.reverse_contract_direct_origin(uuid, boolean, numeric) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.delete_contract_atomic(p_loan_id uuid, p_owner_id uuid, p_refund boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_contract record;
  v_remaining_principal numeric := 0;
  v_refunded numeric := 0;
  v_deleted_count integer := 0;
  v_agreement_ids uuid[] := ARRAY[]::uuid[];
  v_agreement_installment_ids uuid[] := ARRAY[]::uuid[];
  v_installment_ids uuid[] := ARRAY[]::uuid[];
  v_document_ids uuid[] := ARRAY[]::uuid[];
  v_direct jsonb;
BEGIN
  IF p_loan_id IS NULL OR p_owner_id IS NULL THEN
    RAISE EXCEPTION 'Contrato ou perfil invalido.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.perfis p
    WHERE p.id = p_owner_id
      AND (
        p.user_id = auth.uid()
        OR p.email = auth.jwt() ->> 'email'
        OR p.usuario_email = auth.jwt() ->> 'email'
        OR p.id IN (SELECT supervisor_id FROM public.perfis WHERE user_id = auth.uid())
        OR p.supervisor_id IN (SELECT id FROM public.perfis WHERE user_id = auth.uid())
      )
  ) THEN
    RAISE EXCEPTION 'Acesso negado para excluir este contrato.';
  END IF;

  -- Mesma ordem do aporte direto (usuário -> contrato): evita deadlock entre exclusão e aporte.
  IF EXISTS (SELECT 1 FROM public.contratos WHERE id = p_loan_id AND funding_origin_kind IN ('ACCOUNT', 'CARD')) THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 39247));
    PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 19283));
    PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 18273));
  END IF;

  SELECT *
  INTO v_contract
  FROM public.contratos
  WHERE id = p_loan_id
    AND (owner_id = p_owner_id OR profile_id = p_owner_id)
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contrato nao encontrado ou ja excluido.';
  END IF;

  SELECT coalesce(array_agg(id), ARRAY[]::uuid[])
  INTO v_installment_ids
  FROM public.parcelas
  WHERE loan_id = p_loan_id;

  SELECT coalesce(sum(coalesce(principal_remaining, 0)), 0)
  INTO v_remaining_principal
  FROM public.parcelas
  WHERE loan_id = p_loan_id;

  IF coalesce(array_length(v_installment_ids, 1), 0) = 0 THEN
    v_remaining_principal := coalesce(v_contract.principal, 0);
  END IF;

  -- Aportes diretos ainda ativos precisam ser estornados antes; a exclusão não adivinha a origem de cada um.
  IF EXISTS (
    SELECT 1 FROM private.capital_advance_wallet_routes r
    JOIN public.transacoes t ON t.id = r.transaction_id
    WHERE t.loan_id = p_loan_id AND t.type <> 'LOAN_INITIAL' AND r.reversed_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Estorne os aportes diretos do contrato antes de excluí-lo.';
  END IF;

  -- Origem direta (conta ou cartão): a devolução segue o registro financeiro real, nunca uma fonte.
  IF v_contract.funding_origin_kind IN ('ACCOUNT', 'CARD') THEN
    v_direct := private.reverse_contract_direct_origin(p_loan_id, p_refund, v_remaining_principal);
    v_refunded := coalesce((v_direct ->> 'refunded')::numeric, 0);
  END IF;

  IF p_refund AND v_contract.source_id IS NOT NULL AND v_remaining_principal > 0
     AND coalesce(v_contract.funding_origin_kind, '') NOT IN ('ACCOUNT', 'CARD') THEN
    UPDATE public.fontes
    SET balance = coalesce(balance, 0) + v_remaining_principal
    WHERE id = v_contract.source_id
      AND profile_id = p_owner_id;

    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    IF v_deleted_count > 0 THEN
      v_refunded := v_remaining_principal;
    END IF;
  END IF;

  IF to_regclass('public.acordos_inadimplencia') IS NOT NULL
     AND public.cf_column_exists('acordos_inadimplencia', 'loan_id') THEN
    EXECUTE 'SELECT coalesce(array_agg(id), ARRAY[]::uuid[]) FROM public.acordos_inadimplencia WHERE loan_id = $1'
    INTO v_agreement_ids
    USING p_loan_id;
  END IF;

  IF to_regclass('public.acordo_parcelas') IS NOT NULL THEN
    IF public.cf_column_exists('acordo_parcelas', 'acordo_id')
       AND public.cf_column_exists('acordo_parcelas', 'loan_id') THEN
      EXECUTE 'SELECT coalesce(array_agg(id), ARRAY[]::uuid[]) FROM public.acordo_parcelas WHERE acordo_id = ANY($1) OR loan_id = $2'
      INTO v_agreement_installment_ids
      USING v_agreement_ids, p_loan_id;
    ELSIF public.cf_column_exists('acordo_parcelas', 'acordo_id') THEN
      EXECUTE 'SELECT coalesce(array_agg(id), ARRAY[]::uuid[]) FROM public.acordo_parcelas WHERE acordo_id = ANY($1)'
      INTO v_agreement_installment_ids
      USING v_agreement_ids;
    ELSIF public.cf_column_exists('acordo_parcelas', 'loan_id') THEN
      EXECUTE 'SELECT coalesce(array_agg(id), ARRAY[]::uuid[]) FROM public.acordo_parcelas WHERE loan_id = $1'
      INTO v_agreement_installment_ids
      USING p_loan_id;
    END IF;
  END IF;

  IF to_regclass('public.documentos_juridicos') IS NOT NULL THEN
    IF public.cf_column_exists('documentos_juridicos', 'loan_id')
       AND public.cf_column_exists('documentos_juridicos', 'acordo_id')
       AND to_regclass('public.acordos_inadimplencia') IS NOT NULL
       AND public.cf_column_exists('acordos_inadimplencia', 'legal_document_id') THEN
      EXECUTE '
        SELECT coalesce(array_agg(DISTINCT id), ARRAY[]::uuid[])
        FROM public.documentos_juridicos
        WHERE loan_id::text = $1::text
           OR acordo_id = ANY($2)
           OR id IN (
             SELECT legal_document_id
             FROM public.acordos_inadimplencia
             WHERE id = ANY($2)
               AND legal_document_id IS NOT NULL
           )'
      INTO v_document_ids
      USING p_loan_id, v_agreement_ids;
    ELSIF public.cf_column_exists('documentos_juridicos', 'loan_id')
       AND public.cf_column_exists('documentos_juridicos', 'acordo_id') THEN
      EXECUTE '
        SELECT coalesce(array_agg(DISTINCT id), ARRAY[]::uuid[])
        FROM public.documentos_juridicos
        WHERE loan_id::text = $1::text
           OR acordo_id = ANY($2)'
      INTO v_document_ids
      USING p_loan_id, v_agreement_ids;
    ELSIF public.cf_column_exists('documentos_juridicos', 'loan_id') THEN
      EXECUTE 'SELECT coalesce(array_agg(DISTINCT id), ARRAY[]::uuid[]) FROM public.documentos_juridicos WHERE loan_id::text = $1::text'
      INTO v_document_ids
      USING p_loan_id;
    ELSIF public.cf_column_exists('documentos_juridicos', 'acordo_id') THEN
      EXECUTE 'SELECT coalesce(array_agg(DISTINCT id), ARRAY[]::uuid[]) FROM public.documentos_juridicos WHERE acordo_id = ANY($1)'
      INTO v_document_ids
      USING v_agreement_ids;
    ELSIF to_regclass('public.acordos_inadimplencia') IS NOT NULL
       AND public.cf_column_exists('acordos_inadimplencia', 'legal_document_id') THEN
      EXECUTE '
        SELECT coalesce(array_agg(DISTINCT id), ARRAY[]::uuid[])
        FROM public.documentos_juridicos
        WHERE id IN (
          SELECT legal_document_id
          FROM public.acordos_inadimplencia
          WHERE id = ANY($1)
            AND legal_document_id IS NOT NULL
        )'
      INTO v_document_ids
      USING v_agreement_ids;
    END IF;
  END IF;

  IF public.cf_column_exists('contratos', 'acordo_ativo_id') THEN
    UPDATE public.contratos
    SET acordo_ativo_id = NULL
    WHERE id = p_loan_id;
  END IF;

  IF to_regclass('public.acordos_inadimplencia') IS NOT NULL
     AND public.cf_column_exists('acordos_inadimplencia', 'legal_document_id') THEN
    EXECUTE 'UPDATE public.acordos_inadimplencia SET legal_document_id = NULL WHERE id = ANY($1)'
    USING v_agreement_ids;
  END IF;

  IF to_regclass('public.payment_reversals') IS NOT NULL THEN
    IF public.cf_column_exists('payment_reversals', 'payment_id')
       AND public.cf_column_exists('payment_transactions', 'id')
       AND public.cf_column_exists('payment_transactions', 'contract_id')
       AND public.cf_column_exists('payment_transactions', 'installment_id') THEN
      EXECUTE '
        DELETE FROM public.payment_reversals
        WHERE payment_id IN (
          SELECT id FROM public.payment_transactions
          WHERE contract_id = $1 OR installment_id = ANY($2)
        )'
      USING p_loan_id, v_installment_ids;
    ELSIF public.cf_column_exists('payment_reversals', 'payment_id')
       AND public.cf_column_exists('payment_transactions', 'id')
       AND public.cf_column_exists('payment_transactions', 'contract_id') THEN
      EXECUTE '
        DELETE FROM public.payment_reversals
        WHERE payment_id IN (
          SELECT id FROM public.payment_transactions
          WHERE contract_id = $1
        )'
      USING p_loan_id;
    ELSIF public.cf_column_exists('payment_reversals', 'payment_id')
       AND public.cf_column_exists('payment_transactions', 'id')
       AND public.cf_column_exists('payment_transactions', 'installment_id') THEN
      EXECUTE '
        DELETE FROM public.payment_reversals
        WHERE payment_id IN (
          SELECT id FROM public.payment_transactions
          WHERE installment_id = ANY($1)
        )'
      USING v_installment_ids;
    END IF;

    IF public.cf_column_exists('payment_reversals', 'installment_id') THEN
      EXECUTE 'DELETE FROM public.payment_reversals WHERE installment_id = ANY($1)'
      USING v_installment_ids;
    END IF;
  END IF;

  IF to_regclass('public.payment_transactions') IS NOT NULL THEN
    IF public.cf_column_exists('payment_transactions', 'contract_id')
       AND public.cf_column_exists('payment_transactions', 'installment_id') THEN
      EXECUTE 'DELETE FROM public.payment_transactions WHERE contract_id = $1 OR installment_id = ANY($2)'
      USING p_loan_id, v_installment_ids;
    ELSIF public.cf_column_exists('payment_transactions', 'contract_id') THEN
      EXECUTE 'DELETE FROM public.payment_transactions WHERE contract_id = $1'
      USING p_loan_id;
    ELSIF public.cf_column_exists('payment_transactions', 'installment_id') THEN
      EXECUTE 'DELETE FROM public.payment_transactions WHERE installment_id = ANY($1)'
      USING v_installment_ids;
    END IF;
  END IF;

  IF to_regclass('public.whatsapp_queue') IS NOT NULL THEN
    IF public.cf_column_exists('whatsapp_queue', 'loan_id')
       AND public.cf_column_exists('whatsapp_queue', 'parcela_id') THEN
      EXECUTE 'DELETE FROM public.whatsapp_queue WHERE loan_id = $1 OR parcela_id = ANY($2)'
      USING p_loan_id, v_installment_ids;
    ELSIF public.cf_column_exists('whatsapp_queue', 'loan_id') THEN
      EXECUTE 'DELETE FROM public.whatsapp_queue WHERE loan_id = $1'
      USING p_loan_id;
    ELSIF public.cf_column_exists('whatsapp_queue', 'parcela_id') THEN
      EXECUTE 'DELETE FROM public.whatsapp_queue WHERE parcela_id = ANY($1)'
      USING v_installment_ids;
    END IF;
  END IF;

  IF to_regclass('public.portal_files') IS NOT NULL
     AND public.cf_column_exists('portal_files', 'loan_id') THEN
    EXECUTE 'DELETE FROM public.portal_files WHERE loan_id = $1'
    USING p_loan_id;
  END IF;

  IF to_regclass('public.acordo_pagamentos') IS NOT NULL THEN
    IF public.cf_column_exists('acordo_pagamentos', 'acordo_id')
       AND public.cf_column_exists('acordo_pagamentos', 'parcela_id') THEN
      EXECUTE 'DELETE FROM public.acordo_pagamentos WHERE acordo_id = ANY($1) OR parcela_id = ANY($2)'
      USING v_agreement_ids, v_agreement_installment_ids;
    ELSIF public.cf_column_exists('acordo_pagamentos', 'acordo_id') THEN
      EXECUTE 'DELETE FROM public.acordo_pagamentos WHERE acordo_id = ANY($1)'
      USING v_agreement_ids;
    ELSIF public.cf_column_exists('acordo_pagamentos', 'parcela_id') THEN
      EXECUTE 'DELETE FROM public.acordo_pagamentos WHERE parcela_id = ANY($1)'
      USING v_agreement_installment_ids;
    END IF;
  END IF;

  IF to_regclass('public.acordo_parcelas') IS NOT NULL THEN
    IF public.cf_column_exists('acordo_parcelas', 'acordo_id')
       AND public.cf_column_exists('acordo_parcelas', 'loan_id') THEN
      EXECUTE 'DELETE FROM public.acordo_parcelas WHERE acordo_id = ANY($1) OR loan_id = $2'
      USING v_agreement_ids, p_loan_id;
    ELSIF public.cf_column_exists('acordo_parcelas', 'acordo_id') THEN
      EXECUTE 'DELETE FROM public.acordo_parcelas WHERE acordo_id = ANY($1)'
      USING v_agreement_ids;
    ELSIF public.cf_column_exists('acordo_parcelas', 'loan_id') THEN
      EXECUTE 'DELETE FROM public.acordo_parcelas WHERE loan_id = $1'
      USING p_loan_id;
    END IF;
  END IF;

  IF to_regclass('public.acordo_documentos') IS NOT NULL THEN
    IF public.cf_column_exists('acordo_documentos', 'acordo_id')
       AND public.cf_column_exists('acordo_documentos', 'loan_id') THEN
      EXECUTE 'DELETE FROM public.acordo_documentos WHERE acordo_id = ANY($1) OR loan_id = $2'
      USING v_agreement_ids, p_loan_id;
    ELSIF public.cf_column_exists('acordo_documentos', 'acordo_id') THEN
      EXECUTE 'DELETE FROM public.acordo_documentos WHERE acordo_id = ANY($1)'
      USING v_agreement_ids;
    ELSIF public.cf_column_exists('acordo_documentos', 'loan_id') THEN
      EXECUTE 'DELETE FROM public.acordo_documentos WHERE loan_id = $1'
      USING p_loan_id;
    END IF;
  END IF;

  IF to_regclass('public.assinaturas_documento') IS NOT NULL
     AND public.cf_column_exists('assinaturas_documento', 'document_id') THEN
    EXECUTE 'DELETE FROM public.assinaturas_documento WHERE document_id = ANY($1)'
    USING v_document_ids;
  END IF;

  IF to_regclass('public.logs_assinatura') IS NOT NULL
     AND public.cf_column_exists('logs_assinatura', 'documento_id') THEN
    EXECUTE 'DELETE FROM public.logs_assinatura WHERE documento_id = ANY($1)'
    USING v_document_ids;
  END IF;

  IF to_regclass('public.portal_doc_tokens') IS NOT NULL
     AND public.cf_column_exists('portal_doc_tokens', 'documento_id') THEN
    EXECUTE 'DELETE FROM public.portal_doc_tokens WHERE documento_id = ANY($1)'
    USING v_document_ids;
  END IF;

  IF to_regclass('public.documentos_juridicos') IS NOT NULL THEN
    IF public.cf_column_exists('documentos_juridicos', 'loan_id')
       AND public.cf_column_exists('documentos_juridicos', 'acordo_id') THEN
      EXECUTE 'DELETE FROM public.documentos_juridicos WHERE id = ANY($1) OR loan_id::text = $2::text OR acordo_id = ANY($3)'
      USING v_document_ids, p_loan_id, v_agreement_ids;
    ELSIF public.cf_column_exists('documentos_juridicos', 'loan_id') THEN
      EXECUTE 'DELETE FROM public.documentos_juridicos WHERE id = ANY($1) OR loan_id::text = $2::text'
      USING v_document_ids, p_loan_id;
    ELSIF public.cf_column_exists('documentos_juridicos', 'acordo_id') THEN
      EXECUTE 'DELETE FROM public.documentos_juridicos WHERE id = ANY($1) OR acordo_id = ANY($2)'
      USING v_document_ids, v_agreement_ids;
    ELSE
      EXECUTE 'DELETE FROM public.documentos_juridicos WHERE id = ANY($1)'
      USING v_document_ids;
    END IF;
  END IF;

  IF to_regclass('public.payment_intents') IS NOT NULL
     AND public.cf_column_exists('payment_intents', 'loan_id') THEN
    EXECUTE 'DELETE FROM public.payment_intents WHERE loan_id = $1'
    USING p_loan_id;
  END IF;

  IF to_regclass('public.sinalizacoes_pagamento') IS NOT NULL
     AND public.cf_column_exists('sinalizacoes_pagamento', 'loan_id') THEN
    EXECUTE 'DELETE FROM public.sinalizacoes_pagamento WHERE loan_id = $1'
    USING p_loan_id;
  END IF;

  IF to_regclass('public.mensagens_suporte') IS NOT NULL
     AND public.cf_column_exists('mensagens_suporte', 'loan_id') THEN
    EXECUTE 'DELETE FROM public.mensagens_suporte WHERE loan_id = $1'
    USING p_loan_id;
  END IF;

  IF to_regclass('public.ledger_entries') IS NOT NULL
     AND public.cf_column_exists('ledger_entries', 'loan_id') THEN
    EXECUTE 'DELETE FROM public.ledger_entries WHERE loan_id = $1'
    USING p_loan_id;
  END IF;

  IF to_regclass('public.portal_tokens') IS NOT NULL
     AND public.cf_column_exists('portal_tokens', 'loan_id') THEN
    EXECUTE 'DELETE FROM public.portal_tokens WHERE loan_id = $1'
    USING p_loan_id;
  END IF;

  IF to_regclass('public.portal_sessions') IS NOT NULL
     AND public.cf_column_exists('portal_sessions', 'loan_id') THEN
    EXECUTE 'DELETE FROM public.portal_sessions WHERE loan_id = $1'
    USING p_loan_id;
  END IF;

  DELETE FROM private.capital_advance_wallet_routes
  WHERE transaction_id IN (SELECT id FROM public.transacoes WHERE loan_id = p_loan_id);
  DELETE FROM public.contract_creation_requests WHERE contract_id = p_loan_id;

  IF to_regclass('public.transacoes') IS NOT NULL THEN
    IF public.cf_column_exists('transacoes', 'loan_id')
       AND public.cf_column_exists('transacoes', 'installment_id') THEN
      EXECUTE 'DELETE FROM public.transacoes WHERE loan_id = $1 OR installment_id = ANY($2)'
      USING p_loan_id, v_installment_ids;
    ELSIF public.cf_column_exists('transacoes', 'loan_id') THEN
      EXECUTE 'DELETE FROM public.transacoes WHERE loan_id = $1'
      USING p_loan_id;
    ELSIF public.cf_column_exists('transacoes', 'installment_id') THEN
      EXECUTE 'DELETE FROM public.transacoes WHERE installment_id = ANY($1)'
      USING v_installment_ids;
    END IF;
  END IF;

  DELETE FROM public.parcelas
  WHERE loan_id = p_loan_id;

  IF to_regclass('public.acordos_inadimplencia') IS NOT NULL THEN
    IF public.cf_column_exists('acordos_inadimplencia', 'loan_id') THEN
      EXECUTE 'DELETE FROM public.acordos_inadimplencia WHERE id = ANY($1) OR loan_id = $2'
      USING v_agreement_ids, p_loan_id;
    ELSE
      EXECUTE 'DELETE FROM public.acordos_inadimplencia WHERE id = ANY($1)'
      USING v_agreement_ids;
    END IF;
  END IF;

  DELETE FROM public.contratos
  WHERE id = p_loan_id
    AND (owner_id = p_owner_id OR profile_id = p_owner_id);

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
  IF v_deleted_count = 0 THEN
    RAISE EXCEPTION 'Contrato nao foi excluido.';
  END IF;

  RETURN jsonb_build_object(
    'deleted', true,
    'loan_id', p_loan_id,
    'refunded_amount', v_refunded,
    'source_id', v_contract.source_id
  );
END;
$function$;
notify pgrst, 'reload schema';
