-- Preserve the live integration_call contract; reject disabled wallet access and reuse approvals atomically.
-- Fail closed if historical duplicate request IDs exist. Never delete or rewrite historical actions.
create unique index if not exists integration_pending_token_request_uidx on public.integration_pending_actions(token_id,request_id) where token_id is not null;
CREATE OR REPLACE FUNCTION public.integration_call(p_token text, p_tool text, p_args jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_tok public.integration_tokens%rowtype; v_scope text; v_args jsonb := coalesce(p_args, '{}'::jsonb);
  v_result jsonb; v_msg text; v_pending uuid; v_seed text; v_request uuid; v_summary text; v_limit int;
  v_previous public.integration_pending_actions%rowtype;
begin
  if p_token is null or p_token !~ '^cfk_[0-9a-f]{64}$' then return jsonb_build_object('ok', false, 'erro', 'Link invalido.'); end if;
  -- Serialize requests per token, including rate checks and pending-action creation.
  select * into v_tok from public.integration_tokens where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') for no key update;
  if not found or v_tok.revoked_at is not null or v_tok.expires_at <= now() then
    return jsonb_build_object('ok', false, 'erro', 'Link invalido, revogado ou expirado.');
  end if;
  if jsonb_typeof(v_args) <> 'object' then return jsonb_build_object('ok', false, 'erro', 'Argumentos invalidos.'); end if;

  v_scope := case p_tool
    when 'listar_contas' then 'read' when 'listar_cartoes' then 'read' when 'listar_contas_a_pagar' then 'read'
    when 'resumo_carteira' then 'read' when 'ultimos_lancamentos' then 'read'
    when 'registrar_despesa' then 'write' when 'registrar_receita' then 'write' when 'desfazer_lancamento' then 'write'
    when 'pagar_fatura' then 'money' when 'transferir' then 'money' when 'pagar_conta' then 'money'
    else null end;
  if v_scope is null then return jsonb_build_object('ok', false, 'erro', 'Ferramenta desconhecida.'); end if;
  if not (v_scope = any (v_tok.scopes)) then
    return jsonb_build_object('ok', false, 'erro', 'Este link nao tem permissao para esta acao.');
  end if;

  perform set_config('request.jwt.claim.sub', v_tok.owner_user_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_tok.owner_user_id::text, 'role', 'authenticated')::text, true);
  if not public.can_access_personal_wallet() then return jsonb_build_object('ok', false, 'erro', 'A Carteira nao esta disponivel para esta conta.'); end if;

  select count(*) into v_limit from public.integration_audit where token_id = v_tok.id and created_at > now() - interval '1 minute';
  if v_limit >= 60 then return jsonb_build_object('ok', false, 'erro', 'Muitas chamadas em um minuto. Tente de novo em instantes.'); end if;
  -- Teto diário de escritas por link (despesas, receitas e desfazer): protege contra um assistente em laço ou induzido por texto malicioso.
  if v_scope = 'write' and (select count(*) from public.integration_audit
        where token_id = v_tok.id and ok and tool in ('registrar_despesa', 'registrar_receita', 'desfazer_lancamento')
          and created_at > now() - interval '24 hours') >= 200 then
    return jsonb_build_object('ok', false, 'erro', 'Limite diario de 200 lancamentos por link atingido. Tente novamente amanha.');
  end if;
  update public.integration_tokens set last_used_at = now() where id = v_tok.id;


  v_seed := v_tok.id::text || ':' || p_tool || ':' || v_args::text || ':' || floor(extract(epoch from now()) / 120)::text;
  v_request := private.integration_request_uuid(v_seed);

  begin
    if p_tool = 'listar_contas' then
      v_result := jsonb_build_object('ok', true, 'contas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nickname,
        'banco', bank_name, 'tipo', account_type, 'saldo', balance) order by nickname)
        from public.personal_wallet_accounts where owner_user_id = v_tok.owner_user_id and archived_at is null), '[]'::jsonb));
    elsif p_tool = 'listar_cartoes' then
      v_result := jsonb_build_object('ok', true, 'cartoes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nickname,
        'emissor', issuer, 'final', last_four, 'limite', credit_limit, 'disponivel', available_limit, 'fatura_atual', current_bill,
        'fecha_dia', closing_day, 'vence_dia', due_day) order by nickname)
        from public.personal_wallet_cards where owner_user_id = v_tok.owner_user_id and status = 'ACTIVE'), '[]'::jsonb));
    elsif p_tool = 'listar_contas_a_pagar' then
      v_result := jsonb_build_object('ok', true, 'contas_a_pagar', coalesce((select jsonb_agg(row_to_json(t)) from (
        select id, coalesce(description, creditor_name) as descricao, creditor_name as credor, outstanding_balance as saldo_devedor,
               due_date as vencimento, status
        from public.personal_wallet_payables where owner_user_id = v_tok.owner_user_id and status in ('PENDING', 'PARTIAL', 'OVERDUE')
        order by due_date nulls last limit 30) t), '[]'::jsonb));
    elsif p_tool = 'resumo_carteira' then
      v_result := jsonb_build_object('ok', true,
        'saldo_total_contas', coalesce((select sum(balance) from public.personal_wallet_accounts where owner_user_id = v_tok.owner_user_id and archived_at is null), 0),
        'faturas_atuais', coalesce((select jsonb_agg(jsonb_build_object('cartao', nickname, 'fatura_atual', current_bill, 'disponivel', available_limit) order by nickname)
          from public.personal_wallet_cards where owner_user_id = v_tok.owner_user_id and status = 'ACTIVE'), '[]'::jsonb),
        'contas_a_pagar_em_10_dias', coalesce((select sum(outstanding_balance) from public.personal_wallet_payables
          where owner_user_id = v_tok.owner_user_id and status in ('PENDING', 'PARTIAL', 'OVERDUE') and due_date <= private.integration_manaus_today() + 10), 0));
    elsif p_tool = 'ultimos_lancamentos' then
      v_result := jsonb_build_object('ok', true, 'lancamentos', coalesce((select jsonb_agg(row_to_json(t)) from (
        select * from (
          select id, 'despesa'::text as tipo, description as descricao, amount as valor, expense_date as data, category as categoria
            from public.personal_wallet_expenses where owner_user_id = v_tok.owner_user_id and status <> 'CANCELED' and not coalesce(is_opening_summary, false)
          union all
          select id, case when operation_type in ('INCOME', 'RECEIPT') then 'receita' when operation_type = 'TRANSFER' then 'transferencia' else 'saida' end,
                 description, amount, operation_date, category
            from public.personal_wallet_account_operations where owner_user_id = v_tok.owner_user_id and voided_at is null
        ) u order by data desc, id limit least(greatest(coalesce(nullif(v_args ->> 'limite', '')::int, 10), 1), 30)) t), '[]'::jsonb));
    elsif p_tool = 'desfazer_lancamento' then
      v_pending := private.integration_uuid_arg(v_args, 'id');
      -- Só desfaz o que este próprio link criou nas últimas 24 horas.
      if not exists (select 1 from public.integration_audit where token_id = v_tok.id and result_id = v_pending and ok
                      and tool in ('registrar_despesa', 'registrar_receita') and created_at > now() - interval '24 hours') then
        raise exception 'So e possivel desfazer lancamentos criados por este link nas ultimas 24 horas.';
      end if;
      if exists (select 1 from public.personal_wallet_expenses where id = v_pending and owner_user_id = v_tok.owner_user_id and card_id is not null) then
        perform public.personal_wallet_cancel_expense_idempotent(v_pending, v_request);
      else
        perform public.personal_wallet_void_manual_operation(v_pending);
      end if;
      v_result := jsonb_build_object('ok', true, 'mensagem', 'Lancamento desfeito.');
    elsif p_tool in ('registrar_despesa', 'registrar_receita') then
      v_result := private.integration_execute(v_tok.owner_user_id, p_tool, v_args, v_request);
    else
      -- Dinheiro: nada acontece antes da aprovação da própria pessoa dentro do app.
      v_summary := private.integration_summarize(v_tok.owner_user_id, p_tool, v_args);
      -- Reuse the exact request, or an identical request from the preceding 120 seconds.
      -- The token row is already locked; no parallel request for this token can insert between lookup and insert.
      select * into v_previous from public.integration_pending_actions
        where token_id=v_tok.id and owner_user_id=v_tok.owner_user_id and tool=p_tool and args=v_args
          and (request_id=v_request or created_at > now() - interval '120 seconds')
        order by created_at desc, id desc limit 1;
      if found then
        v_pending := v_previous.id;
        v_summary := v_previous.summary;
        if v_previous.status <> 'PENDING' or v_previous.expires_at <= now() then
          v_result := jsonb_build_object('ok', true, 'status', case
            when v_previous.status='APPROVED' then 'aprovada'
            when v_previous.status='REJECTED' then 'recusada'
            when v_previous.status='FAILED' then 'falhou'
            else 'expirada' end,
            'pendente_id', v_pending, 'resumo', v_summary, 'repeticao', true,
            'mensagem', 'Solicitacao anterior localizada; nenhuma nova movimentacao foi criada.');
        end if;
      else
        insert into public.integration_pending_actions(owner_user_id, token_id, tool, args, summary, request_id)
        values (v_tok.owner_user_id, v_tok.id, p_tool, v_args, v_summary, v_request)
        returning id into v_pending;
      end if;
      if v_result is null then
        v_result := jsonb_build_object('ok', true, 'status', 'aguardando_aprovacao', 'pendente_id', v_pending, 'resumo', v_summary,
          'mensagem', 'Nada foi pago ainda. Peca ao usuario para aprovar no app CapitalFlow (Carteira > Integracoes) em ate 15 minutos.');
      end if;
    end if;
  exception when others then
    v_msg := sqlerrm;
    insert into public.integration_audit(token_id, owner_user_id, tool, ok, message) values (v_tok.id, v_tok.owner_user_id, p_tool, false, left(v_msg, 300));
    return jsonb_build_object('ok', false, 'erro', v_msg);
  end;

  insert into public.integration_audit(token_id, owner_user_id, tool, ok, message, result_id)
  values (v_tok.id, v_tok.owner_user_id, p_tool, true, left(coalesce(v_result ->> 'mensagem', ''), 300), nullif(v_result ->> 'id', '')::uuid);
  return v_result;
end $function$;
revoke all on function public.integration_call(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.integration_call(text,text,jsonb) to service_role;
