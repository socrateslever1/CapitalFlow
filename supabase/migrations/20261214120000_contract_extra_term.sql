-- Prazo extra do contrato ("cliente pediu prazo ate janeiro para quitar").
--
-- Fonte unica no Supabase, compartilhada por CapitalFlow e SimpleCapital:
-- colunas em public.contratos + RPCs atomicas/idempotentes + historico em
-- public.contract_extra_term_history. Nada de marcador em notes nem estado
-- so no aparelho.
--
-- Semantica (regra do proprietario):
--   * Padrao (p_freeze = false): NAO congela nada. Juros, multa e mora
--     continuam correndo normalmente; o prazo apenas pausa classificacao
--     de atraso, alertas e cobranca ate a data (derivacao por data nos
--     clientes, sem job).
--   * Congelar tudo (p_freeze = true, opcional): o total devido na
--     concessao e fotografado em prazo_extra_valor_congelado e imposto nos
--     recebimentos reutilizando a maquinaria existente de condicao de
--     recebimento por parcela: uma condicao SETTLEMENT por parcela aberta,
--     desconto zero, sem dispensa de encargos, validade = prazo. Assim
--     CapitalFlow, recebimento rapido, portal e webhooks ja honram o valor
--     congelado pelos caminhos atuais, sem alterar RPC de recebimento.
--     Vencido o prazo sem quitacao, a condicao expira e os encargos sao
--     recalculados desde o vencimento original (retroativo), igual a
--     condicao de recebimento atual.
--     Diario livre/fixo (DAILY_FREE/DAILY_FIXED): o juro diario acumulado
--     ate a concessao NAO esta materializado em nenhuma coluna (o motor
--     calculateDailyFree soma dias decorridos x diaria ao total na leitura;
--     a v3 da condicao so sincroniza multa/mora, que o motor ignora nessa
--     modalidade). Sem tratamento, o snapshot congelaria a menor. Por isso
--     o congelamento reproduz o motor centavo a centavo (mesma formula e
--     mesmo arredondamento float8 do JS: diaria = round(capital x
--     ((taxa/30)/100), 2), acumulado = round(dias x diaria, 2), dias =
--     hoje Manaus - vencimento) e materializa o acumulado em
--     late_fee_accrued antes de criar a condicao. Esse e o bucket seguro:
--     motor e prepare_installment_for_online_payment ignoram
--     late_fee_accrued no diario e recalculam o juro sobre
--     interest_remaining (sem dupla contagem ao expirar/cancelar), e os
--     recebimentos da condicao (integral e parcial) alocam esse bucket
--     como encargo, conciliando com o valor da condicao. Se a v3 inflar a
--     condicao com multa/mora dos percentuais do contrato (configuracao
--     morta no diario), a RPC corrige condicao + historico de volta ao
--     total do motor na mesma transacao e aborta se nao conferir.
--     Limitacao herdada dessa maquinaria:
--     parcial durante o congelamento abate encargos primeiro, mas o
--     recalculo pos-expiracao (prepare_installment_for_online_payment e a
--     previa do app) parte do vencimento sem subtrair paid_late_fee, entao
--     parte dos encargos ja pagos pode voltar a aparecer. Nao corrigido
--     aqui: exige substituir funcao central de recebimento e a previa,
--     decisao do proprietario registrada no PR.
--
-- Migration 100% aditiva e idempotente: nenhuma RPC existente e alterada e
-- o app atual em producao nao e afetado (colunas novas nascem vazias).

ALTER TABLE public.contratos
  ADD COLUMN IF NOT EXISTS prazo_extra_ate date,
  ADD COLUMN IF NOT EXISTS prazo_extra_congelar boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS prazo_extra_valor_congelado numeric(14,2),
  ADD COLUMN IF NOT EXISTS prazo_extra_nota text,
  ADD COLUMN IF NOT EXISTS prazo_extra_criado_em timestamptz,
  ADD COLUMN IF NOT EXISTS prazo_extra_criado_por uuid REFERENCES public.perfis(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS prazo_extra_atualizado_em timestamptz;

ALTER TABLE public.contratos
  DROP CONSTRAINT IF EXISTS contratos_prazo_extra_check,
  ADD CONSTRAINT contratos_prazo_extra_check CHECK (
    (prazo_extra_valor_congelado IS NULL OR prazo_extra_valor_congelado >= 0)
    AND (prazo_extra_nota IS NULL OR length(prazo_extra_nota) <= 500)
    AND (prazo_extra_congelar = false OR prazo_extra_ate IS NOT NULL)
  );

CREATE TABLE IF NOT EXISTS public.contract_extra_term_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
  loan_id uuid NOT NULL REFERENCES public.contratos(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('SET', 'UPDATED', 'CANCELLED')),
  until_date date,
  freeze_enabled boolean NOT NULL DEFAULT false,
  frozen_amount numeric(14,2),
  note text,
  actor_profile_id uuid REFERENCES public.perfis(id) ON DELETE SET NULL,
  request_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Idempotencia: o mesmo request_id nunca grava duas vezes.
CREATE UNIQUE INDEX IF NOT EXISTS idx_contract_extra_term_history_request
  ON public.contract_extra_term_history (request_id)
  WHERE request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_contract_extra_term_history_loan_created
  ON public.contract_extra_term_history (loan_id, created_at DESC);

ALTER TABLE public.contract_extra_term_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.contract_extra_term_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.contract_extra_term_history TO authenticated;

DROP POLICY IF EXISTS contract_extra_term_history_owner_select
  ON public.contract_extra_term_history;
CREATE POLICY contract_extra_term_history_owner_select
  ON public.contract_extra_term_history
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.perfis caller
      JOIN public.perfis owner ON owner.id = contract_extra_term_history.profile_id
      WHERE caller.user_id = (SELECT auth.uid())
        AND (
          caller.id = owner.id
          OR caller.supervisor_id = owner.id
          OR caller.owner_profile_id = owner.id
          OR owner.supervisor_id = caller.id
          OR owner.owner_profile_id = caller.id
        )
    )
  );

CREATE OR REPLACE FUNCTION public.set_contract_extra_term_v1(
  p_loan_id uuid,
  p_until date,
  p_freeze boolean DEFAULT false,
  p_note text DEFAULT NULL,
  p_request_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $extra_term$
DECLARE
  v_contract public.contratos%ROWTYPE;
  v_owner_id uuid;
  v_actor_id uuid;
  v_today date := (now() AT TIME ZONE 'America/Manaus')::date;
  v_freeze boolean := coalesce(p_freeze, false);
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_was_active boolean;
  v_was_frozen boolean;
  v_frozen_amount numeric(14,2);
  v_installment_ids uuid[] := '{}';
  v_inst record;
  v_offer jsonb;
  v_action text;
  v_previous jsonb;
  v_existing public.contract_extra_term_history%ROWTYPE;
  v_rows integer;
  v_is_daily boolean := false;
  v_unification_frozen boolean := false;
  v_daily_rate numeric := 0;
  v_daily_accrued_total numeric(14,2) := 0;
  v_principal numeric;
  v_interest numeric;
  v_due_date date;
  v_days_late integer;
  v_daily_cost numeric;
  v_daily_accrued numeric;
  v_expected_amount numeric;
  v_offered_amount numeric;
BEGIN
  IF p_loan_id IS NULL OR p_until IS NULL THEN
    RAISE EXCEPTION 'Informe o contrato e a data do prazo extra.';
  END IF;

  -- Lock + autorizacao ANTES de qualquer replay: request_id nao e credencial
  -- e nunca devolve data/valor/nota de contrato alheio. O lock tambem
  -- serializa retries concorrentes do mesmo contrato.
  SELECT c.* INTO v_contract
  FROM public.contratos c
  WHERE c.id = p_loan_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contrato nao encontrado.';
  END IF;

  v_owner_id := coalesce(v_contract.profile_id, v_contract.owner_id);
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Contrato sem responsavel.';
  END IF;
  IF NOT private.financial_actor_can_access(v_owner_id) THEN
    RAISE EXCEPTION 'Acesso negado para alterar o prazo deste contrato.';
  END IF;
  v_actor_id := private.financial_actor_profile_id();

  -- Replay idempotente: so devolve o resultado gravado se for a MESMA
  -- operacao (contrato, acao e parametros). Reuso com outra acao/parametros
  -- e erro claro, sem efeito. Retry tardio (data ja passada) de operacao
  -- identica devolve o resultado gravado: por isso a validacao de data vem
  -- depois do replay.
  IF p_request_id IS NOT NULL THEN
    SELECT h.* INTO v_existing
    FROM public.contract_extra_term_history h
    WHERE h.request_id = p_request_id;
    IF FOUND THEN
      IF v_existing.loan_id IS DISTINCT FROM p_loan_id
         OR v_existing.action NOT IN ('SET', 'UPDATED')
         OR v_existing.until_date IS DISTINCT FROM p_until
         OR v_existing.freeze_enabled IS DISTINCT FROM v_freeze
         OR v_existing.note IS DISTINCT FROM v_note THEN
        RAISE EXCEPTION 'Identificador de requisicao ja usado com outros parametros. Gere um novo identificador para uma nova operacao.';
      END IF;
      RETURN jsonb_build_object(
        'success', true,
        'already_processed', true,
        'loan_id', v_existing.loan_id,
        'prazo_extra_ate', v_existing.until_date,
        'prazo_extra_congelar', v_existing.freeze_enabled,
        'prazo_extra_valor_congelado', v_existing.frozen_amount,
        'prazo_extra_nota', v_existing.note
      );
    END IF;
  END IF;

  IF p_until < v_today THEN
    RAISE EXCEPTION 'A data do prazo extra precisa ser de hoje em diante.';
  END IF;
  IF length(coalesce(p_note, '')) > 500 THEN
    RAISE EXCEPTION 'A observacao deve ter no maximo 500 caracteres.';
  END IF;

  IF coalesce(v_contract.is_archived, false)
     OR upper(coalesce(v_contract.status, '')) IN ('ARQUIVADO', 'ARCHIVED') THEN
    RAISE EXCEPTION 'Contrato arquivado nao recebe prazo extra.';
  END IF;
  IF upper(coalesce(v_contract.status, '')) IN
     ('PAID', 'PAGO', 'QUITADO', 'QUITADA', 'FINALIZADO', 'CLOSED', 'ENCERRADO', 'CANCELADO') THEN
    RAISE EXCEPTION 'Contrato quitado ou encerrado nao recebe prazo extra.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.parcelas p
    WHERE p.loan_id = p_loan_id
      AND upper(coalesce(p.status, '')) NOT IN
        ('PAID', 'PAGO', 'QUITADO', 'QUITADA', 'FINALIZADO', 'RENEGOCIADO', 'CANCELADO')
      AND greatest(coalesce(p.principal_remaining, 0), 0)
        + greatest(coalesce(p.interest_remaining, 0), 0)
        + greatest(coalesce(p.late_fee_accrued, 0), 0) > 0.05
  ) AND v_contract.acordo_ativo_id IS NULL THEN
    RAISE EXCEPTION 'Nao existe saldo aberto para dar prazo extra.';
  END IF;

  v_was_active := v_contract.prazo_extra_ate IS NOT NULL
    AND v_contract.prazo_extra_ate >= v_today;
  v_was_frozen := v_was_active AND coalesce(v_contract.prazo_extra_congelar, false);
  v_previous := jsonb_build_object(
    'until', v_contract.prazo_extra_ate,
    'freeze', coalesce(v_contract.prazo_extra_congelar, false),
    'frozen_amount', v_contract.prazo_extra_valor_congelado,
    'note', v_contract.prazo_extra_nota
  );

  IF v_freeze THEN
    -- O congelamento impoe o valor pelas condicoes por parcela; ele nao
    -- alcanca parcelas de acordo nem faz sentido onde so o capital e cobrado.
    IF v_contract.acordo_ativo_id IS NOT NULL THEN
      RAISE EXCEPTION 'Contrato em acordo: o congelamento nao alcanca as parcelas do acordo. Use o prazo extra sem congelar.';
    END IF;
    IF coalesce(v_contract.capital_only_recovery, false) THEN
      RAISE EXCEPTION 'Contrato em recuperacao so de capital: o valor ja esta limitado ao capital, sem encargos para congelar.';
    END IF;
    -- Congelar cria condicoes por parcela, cuja autorizacao e a do operador
    -- autenticado (auth.uid). Service role/delegado sem perfil de operador
    -- pode dar prazo sem congelar, mas nao congelar: erro claro, sem efeito.
    IF v_actor_id IS NULL THEN
      RAISE EXCEPTION 'Congelar exige operador autenticado. O prazo sem congelar pode ser dado normalmente.';
    END IF;

    IF v_was_frozen THEN
      -- Manter o congelamento so troca a validade das condicoes ja criadas:
      -- o valor fotografado na concessao original nao e recalculado.
      v_frozen_amount := v_contract.prazo_extra_valor_congelado;
      -- Casa somente as condicoes criadas pelo prazo extra (nota-marcador +
      -- validade); condicao manual externa com a mesma validade nao e tocada.
      UPDATE public.parcelas p
      SET payment_offer_agreed_date = v_today,
          payment_offer_valid_until = p_until,
          payment_offer_note = 'Prazo extra congelado ate ' || to_char(p_until, 'DD/MM/YYYY'),
          payment_offer_updated_at = now()
      WHERE p.loan_id = p_loan_id
        AND p.payment_offer_status = 'ACTIVE'
        AND p.payment_offer_type = 'SETTLEMENT'
        AND p.payment_offer_valid_until = v_contract.prazo_extra_ate
        AND p.payment_offer_note LIKE 'Prazo extra congelado%'
        AND upper(coalesce(p.status, '')) NOT IN
          ('PAID', 'PAGO', 'QUITADO', 'QUITADA', 'FINALIZADO', 'RENEGOCIADO', 'CANCELADO');
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      IF v_rows = 0 AND EXISTS (
        SELECT 1 FROM public.parcelas p
        WHERE p.loan_id = p_loan_id
          AND upper(coalesce(p.status, '')) NOT IN
            ('PAID', 'PAGO', 'QUITADO', 'QUITADA', 'FINALIZADO', 'RENEGOCIADO', 'CANCELADO')
          AND greatest(coalesce(p.principal_remaining, 0), 0)
            + greatest(coalesce(p.interest_remaining, 0), 0)
            + greatest(coalesce(p.late_fee_accrued, 0), 0) > 0.05
      ) THEN
        RAISE EXCEPTION 'As condicoes do congelamento nao estao mais ativas. Cancele o prazo extra e conceda novamente para travar o valor.';
      END IF;
      SELECT coalesce(array_agg(p.id), '{}') INTO v_installment_ids
      FROM public.parcelas p
      WHERE p.loan_id = p_loan_id
        AND p.payment_offer_status = 'ACTIVE'
        AND p.payment_offer_type = 'SETTLEMENT'
        AND p.payment_offer_valid_until = p_until
        AND p.payment_offer_note LIKE 'Prazo extra congelado%';
    ELSE
      -- Congelamento novo: nao misturar com condicao manual ja combinada.
      IF EXISTS (
        SELECT 1 FROM public.parcelas p
        WHERE p.loan_id = p_loan_id
          AND p.payment_offer_status = 'ACTIVE'
          AND p.payment_offer_valid_until >= v_today
      ) THEN
        RAISE EXCEPTION 'Ja existe uma condicao de recebimento ativa neste contrato. Cancele a condicao antes de congelar pelo prazo extra.';
      END IF;

      -- Diario livre/fixo: o total devido do motor inclui o juro diario
      -- acumulado ate hoje, que nao esta materializado em coluna nenhuma.
      -- Taxa na mesma precedencia do motor/prepare: policies_snapshot
      -- .interestRate numerico, senao interest_rate. Unificacao congelada
      -- (normalUnificationFrozen) fotografa os buckets gravados, sem
      -- acrescimo diario, igual ao calculateTotalDue.
      v_is_daily := upper(coalesce(v_contract.billing_cycle, ''))
        IN ('DAILY_FREE', 'DAILY_FIXED');
      v_unification_frozen :=
        coalesce(v_contract.policies_snapshot ->> 'normalUnificationFrozen', '')
          = 'true';
      IF v_is_daily THEN
        v_daily_rate := greatest(coalesce(
          CASE WHEN coalesce(v_contract.policies_snapshot ->> 'interestRate', '')
              ~ '^-?[0-9]+([.][0-9]+)?$'
            THEN (v_contract.policies_snapshot ->> 'interestRate')::numeric END,
          v_contract.interest_rate, 0
        ), 0);
      END IF;

      v_frozen_amount := 0;
      FOR v_inst IN
        SELECT p.id,
               greatest(coalesce(p.principal_remaining, 0), 0) AS principal,
               greatest(coalesce(p.interest_remaining, 0), 0) AS interest,
               greatest(coalesce(p.late_fee_accrued, 0), 0) AS late_fee,
               coalesce(p.data_vencimento, p.due_date) AS due_date
        FROM public.parcelas p
        WHERE p.loan_id = p_loan_id
          AND upper(coalesce(p.status, '')) NOT IN
            ('PAID', 'PAGO', 'QUITADO', 'QUITADA', 'FINALIZADO', 'RENEGOCIADO', 'CANCELADO')
          AND greatest(coalesce(p.principal_remaining, 0), 0)
            + greatest(coalesce(p.interest_remaining, 0), 0)
            + greatest(coalesce(p.late_fee_accrued, 0), 0) > 0.05
        ORDER BY p.id
      LOOP
        v_expected_amount := NULL;
        IF v_is_daily THEN
          -- Espelho centavo a centavo de calculateDailyFree (DAILY_FIXED
          -- cai na mesma estrategia no registry): diaria arredondada antes
          -- de multiplicar pelos dias, float8 + EPSILON como o round do JS.
          -- Base e o capital restante atual (parcial ja pago reduz a base,
          -- igual ao motor); dias decorridos do vencimento ate hoje
          -- (Manaus), sem teto, igual ao motor.
          v_principal := v_inst.principal;
          v_interest := v_inst.interest;
          v_due_date := v_inst.due_date;
          v_days_late := CASE WHEN v_due_date IS NULL THEN 0
            ELSE greatest(v_today - v_due_date, 0) END;
          v_daily_cost := (floor(
            (v_principal::float8 * ((v_daily_rate::float8 / 30) / 100)
              + 2.220446049250313e-16) * 100 + 0.5
          ) / 100)::numeric;
          v_daily_accrued := CASE
            WHEN v_unification_frozen THEN round(v_inst.late_fee, 2)
            WHEN v_days_late > 0 THEN (floor(
              (v_days_late::float8 * v_daily_cost::float8
                + 2.220446049250313e-16) * 100 + 0.5
            ) / 100)::numeric
            ELSE 0 END;
          v_expected_amount := round(
            v_principal + round(v_interest + v_daily_accrued, 2), 2);
          -- Materializa o acumulado no bucket de encargos: sem isso o
          -- recebimento integral/parcial da condicao nao concilia (o
          -- encargo devido seria zero) e o snapshot ficaria a menor.
          -- Motor e prepare ignoram late_fee_accrued no diario, entao
          -- expirar/cancelar nao conta o juro em dobro.
          UPDATE public.parcelas
          SET late_fee_accrued = v_daily_accrued
          WHERE id = v_inst.id AND loan_id = p_loan_id
            AND coalesce(late_fee_accrued, 0) IS DISTINCT FROM v_daily_accrued;
          IF NOT v_unification_frozen THEN
            v_daily_accrued_total := round(
              v_daily_accrued_total + v_daily_accrued, 2);
          END IF;
        END IF;

        -- Condicao SETTLEMENT sem desconto e sem dispensa: o valor da
        -- condicao e exatamente o total devido de hoje da parcela
        -- (a v3 sincroniza multa/mora antes de fotografar).
        BEGIN
          v_offer := public.set_installment_payment_offer_v4(
            p_loan_id, v_inst.id, v_today, p_until,
            0, 0, false, false,
            'Prazo extra congelado ate ' || to_char(p_until, 'DD/MM/YYYY'),
            'SETTLEMENT'
          );
        EXCEPTION WHEN raise_exception THEN
          IF SQLERRM LIKE 'Acesso negado%' THEN
            RAISE EXCEPTION 'Congelar exige operador com permissao de condicao neste contrato. O prazo sem congelar pode ser dado normalmente.';
          END IF;
          RAISE;
        END;
        v_offered_amount := coalesce((v_offer->>'offered_amount')::numeric, 0);

        IF v_is_daily AND v_offered_amount IS DISTINCT FROM v_expected_amount THEN
          -- A v3 sincronizou multa/mora dos percentuais do contrato por
          -- cima do juro diario: configuracao que o motor ignora no
          -- diario. Corrige condicao e historico de volta ao total do
          -- motor, na mesma transacao, antes de qualquer commit.
          UPDATE public.parcelas
          SET late_fee_accrued = v_daily_accrued,
              payment_offer_amount = v_expected_amount,
              payment_offer_gross_amount = v_expected_amount,
              payment_offer_original_amount = v_expected_amount,
              payment_offer_fine_amount = 0,
              payment_offer_daily_interest_amount = v_daily_accrued,
              payment_offer_late_fee_forgiven = 0,
              payment_offer_fine_forgiven = 0,
              payment_offer_daily_interest_forgiven = 0,
              payment_offer_discount_applied = 0,
              payment_offer_updated_at = now()
          WHERE id = v_inst.id AND loan_id = p_loan_id;
          UPDATE public.installment_payment_offer_history h
          SET gross_amount = v_expected_amount,
              offered_amount = v_expected_amount,
              original_amount = v_expected_amount,
              fine_amount = 0,
              daily_interest_amount = v_daily_accrued,
              late_fee_forgiven = 0,
              fine_forgiven = 0,
              daily_interest_forgiven = 0,
              metadata = coalesce(h.metadata, '{}'::jsonb)
                || jsonb_build_object(
                     'daily_freeze_snapshot', v_expected_amount,
                     'daily_accrued_interest', v_daily_accrued,
                     'daily_days', v_days_late
                   )
          WHERE h.id = (
            SELECT id FROM public.installment_payment_offer_history
            WHERE loan_id = p_loan_id AND installment_id = v_inst.id
              AND action IN ('CREATED', 'REPLACED')
            ORDER BY created_at DESC, id DESC LIMIT 1
          );
          SELECT payment_offer_amount INTO v_offered_amount
          FROM public.parcelas
          WHERE id = v_inst.id AND loan_id = p_loan_id;
          IF v_offered_amount IS DISTINCT FROM v_expected_amount THEN
            RAISE EXCEPTION 'Nao foi possivel congelar pelo total devido de hoje. Nenhum prazo foi gravado.';
          END IF;
        END IF;

        v_frozen_amount := round(v_frozen_amount
          + coalesce(v_expected_amount, v_offered_amount), 2);
        v_installment_ids := v_installment_ids || v_inst.id;
      END LOOP;

      IF coalesce(array_length(v_installment_ids, 1), 0) = 0 OR v_frozen_amount <= 0.05 THEN
        RAISE EXCEPTION 'Nao existe saldo aberto para congelar neste contrato.';
      END IF;
    END IF;
  ELSE
    v_frozen_amount := NULL;
    IF v_was_frozen THEN
      -- Descongelar: cancela as condicoes criadas pelo prazo extra. Os
      -- encargos voltam a ser recalculados desde o vencimento original
      -- (retroativo, como na expiracao de qualquer condicao), nao so daqui
      -- para frente.
      FOR v_inst IN
        SELECT p.id
        FROM public.parcelas p
        WHERE p.loan_id = p_loan_id
          AND p.payment_offer_status = 'ACTIVE'
          AND p.payment_offer_type = 'SETTLEMENT'
          AND p.payment_offer_valid_until = v_contract.prazo_extra_ate
          AND p.payment_offer_note LIKE 'Prazo extra congelado%'
        ORDER BY p.id
      LOOP
        PERFORM public.cancel_installment_payment_offer(
          p_loan_id, v_inst.id, 'Prazo extra sem congelamento'
        );
        v_installment_ids := v_installment_ids || v_inst.id;
      END LOOP;
    END IF;
  END IF;

  v_action := CASE WHEN v_was_active THEN 'UPDATED' ELSE 'SET' END;

  UPDATE public.contratos
  SET prazo_extra_ate = p_until,
      prazo_extra_congelar = v_freeze,
      prazo_extra_valor_congelado = v_frozen_amount,
      prazo_extra_nota = v_note,
      prazo_extra_criado_em = CASE WHEN v_was_active THEN prazo_extra_criado_em ELSE now() END,
      prazo_extra_criado_por = CASE WHEN v_was_active THEN prazo_extra_criado_por ELSE v_actor_id END,
      prazo_extra_atualizado_em = now()
  WHERE id = p_loan_id;

  BEGIN
    INSERT INTO public.contract_extra_term_history (
      profile_id, loan_id, action, until_date, freeze_enabled, frozen_amount, note,
      actor_profile_id, request_id, metadata
    ) VALUES (
      v_owner_id, p_loan_id, v_action, p_until, v_freeze, v_frozen_amount,
      v_note, v_actor_id, p_request_id,
      jsonb_build_object(
        'previous', v_previous,
        'installment_ids', to_jsonb(v_installment_ids),
        'daily_accrued_interest_total',
          CASE WHEN v_is_daily AND NOT v_unification_frozen
            THEN v_daily_accrued_total END
      )
    );
  EXCEPTION WHEN unique_violation THEN
    -- Corrida com o mesmo request_id fora deste contrato (o lock serializa
    -- o mesmo contrato): erro claro em vez de unique violation crua.
    RAISE EXCEPTION 'Identificador de requisicao ja usado com outros parametros. Gere um novo identificador para uma nova operacao.';
  END;

  RETURN jsonb_build_object(
    'success', true,
    'loan_id', p_loan_id,
    'prazo_extra_ate', p_until,
    'prazo_extra_congelar', v_freeze,
    'prazo_extra_valor_congelado', v_frozen_amount,
    'prazo_extra_nota', v_note
  );
END;
$extra_term$;

REVOKE ALL ON FUNCTION public.set_contract_extra_term_v1(uuid, date, boolean, text, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_contract_extra_term_v1(uuid, date, boolean, text, uuid)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.cancel_contract_extra_term_v1(
  p_loan_id uuid,
  p_reason text DEFAULT NULL,
  p_request_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $extra_term_cancel$
DECLARE
  v_contract public.contratos%ROWTYPE;
  v_owner_id uuid;
  v_actor_id uuid;
  v_today date := (now() AT TIME ZONE 'America/Manaus')::date;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_installment_ids uuid[] := '{}';
  v_inst record;
  v_previous jsonb;
  v_existing public.contract_extra_term_history%ROWTYPE;
BEGIN
  IF p_loan_id IS NULL THEN
    RAISE EXCEPTION 'Informe o contrato.';
  END IF;

  -- Lock + autorizacao ANTES de qualquer replay (request_id nao e credencial).
  SELECT c.* INTO v_contract
  FROM public.contratos c
  WHERE c.id = p_loan_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contrato nao encontrado.';
  END IF;

  v_owner_id := coalesce(v_contract.profile_id, v_contract.owner_id);
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Contrato sem responsavel.';
  END IF;
  IF NOT private.financial_actor_can_access(v_owner_id) THEN
    RAISE EXCEPTION 'Acesso negado para alterar o prazo deste contrato.';
  END IF;
  v_actor_id := private.financial_actor_profile_id();

  -- Replay idempotente: mesma operacao (contrato, acao CANCELLED, motivo).
  -- Reusar request_id de um SET aqui e erro claro, sem efeito (nada e
  -- cancelado por engano nem dado como cancelado).
  IF p_request_id IS NOT NULL THEN
    SELECT h.* INTO v_existing
    FROM public.contract_extra_term_history h
    WHERE h.request_id = p_request_id;
    IF FOUND THEN
      IF v_existing.loan_id IS DISTINCT FROM p_loan_id
         OR v_existing.action IS DISTINCT FROM 'CANCELLED'
         OR v_existing.note IS DISTINCT FROM v_reason THEN
        RAISE EXCEPTION 'Identificador de requisicao ja usado com outros parametros. Gere um novo identificador para uma nova operacao.';
      END IF;
      RETURN jsonb_build_object(
        'success', true,
        'already_processed', true,
        'loan_id', v_existing.loan_id,
        'prazo_extra_ate', NULL,
        'prazo_extra_congelar', false,
        'prazo_extra_valor_congelado', NULL,
        'prazo_extra_nota', NULL
      );
    END IF;
  END IF;

  IF length(coalesce(p_reason, '')) > 500 THEN
    RAISE EXCEPTION 'O motivo deve ter no maximo 500 caracteres.';
  END IF;

  -- Sem prazo gravado: cancelar e idempotente e nao grava historico.
  IF v_contract.prazo_extra_ate IS NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_processed', true,
      'loan_id', p_loan_id,
      'prazo_extra_ate', NULL,
      'prazo_extra_congelar', false,
      'prazo_extra_valor_congelado', NULL,
      'prazo_extra_nota', NULL
    );
  END IF;

  v_previous := jsonb_build_object(
    'until', v_contract.prazo_extra_ate,
    'freeze', coalesce(v_contract.prazo_extra_congelar, false),
    'frozen_amount', v_contract.prazo_extra_valor_congelado,
    'note', v_contract.prazo_extra_nota
  );

  IF coalesce(v_contract.prazo_extra_congelar, false)
     AND v_contract.prazo_extra_ate >= v_today THEN
    -- Libera somente as condicoes criadas pelo congelamento (nota-marcador
    -- + validade); condicao manual nao e tocada. Encargos voltam a ser
    -- recalculados desde o vencimento original (retroativo).
    FOR v_inst IN
      SELECT p.id
      FROM public.parcelas p
      WHERE p.loan_id = p_loan_id
        AND p.payment_offer_status = 'ACTIVE'
        AND p.payment_offer_type = 'SETTLEMENT'
        AND p.payment_offer_valid_until = v_contract.prazo_extra_ate
        AND p.payment_offer_note LIKE 'Prazo extra congelado%'
      ORDER BY p.id
    LOOP
      PERFORM public.cancel_installment_payment_offer(
        p_loan_id, v_inst.id, coalesce(v_reason, 'Prazo extra cancelado')
      );
      v_installment_ids := v_installment_ids || v_inst.id;
    END LOOP;
  END IF;

  UPDATE public.contratos
  SET prazo_extra_ate = NULL,
      prazo_extra_congelar = false,
      prazo_extra_valor_congelado = NULL,
      prazo_extra_nota = NULL,
      prazo_extra_criado_em = NULL,
      prazo_extra_criado_por = NULL,
      prazo_extra_atualizado_em = now()
  WHERE id = p_loan_id;

  BEGIN
    INSERT INTO public.contract_extra_term_history (
      profile_id, loan_id, action, until_date, freeze_enabled, frozen_amount, note,
      actor_profile_id, request_id, metadata
    ) VALUES (
      v_owner_id, p_loan_id, 'CANCELLED', NULL, false, NULL,
      v_reason, v_actor_id, p_request_id,
      jsonb_build_object(
        'previous', v_previous,
        'installment_ids', to_jsonb(v_installment_ids)
      )
    );
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Identificador de requisicao ja usado com outros parametros. Gere um novo identificador para uma nova operacao.';
  END;

  RETURN jsonb_build_object(
    'success', true,
    'loan_id', p_loan_id,
    'prazo_extra_ate', NULL,
    'prazo_extra_congelar', false,
    'prazo_extra_valor_congelado', NULL,
    'prazo_extra_nota', NULL
  );
END;
$extra_term_cancel$;

REVOKE ALL ON FUNCTION public.cancel_contract_extra_term_v1(uuid, text, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_contract_extra_term_v1(uuid, text, uuid)
  TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
