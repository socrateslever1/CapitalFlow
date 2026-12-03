-- Integração do CapitalFlow com assistentes de chat (Claude, ChatGPT): links pessoais, auditoria,
-- aprovação no app e ferramentas da Carteira. Aditiva: tabelas e funções novas; nada existente é alterado.
--
-- Segurança:
--  * o segredo do link nunca é guardado: só o hash SHA-256; o texto aparece uma única vez, na criação;
--  * integration_call só pode ser executada pelo service_role (a função de borda), nunca pelo navegador;
--  * toda ferramenta que move dinheiro (pagar fatura, transferir, pagar conta) fica PENDENTE até a própria
--    pessoa aprovar dentro do app (integration_decide, com a sessão dela);
--  * cada chamada é auditada, com limite de 60 chamadas por minuto por link.

create table if not exists public.integration_tokens (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  token_hash text not null unique,
  token_prefix text not null,
  scopes text[] not null default array['read', 'write', 'money'],
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '365 days'),
  last_used_at timestamptz,
  revoked_at timestamptz,
  constraint integration_tokens_scopes_check check (scopes <@ array['read', 'write', 'money']::text[] and cardinality(scopes) >= 1)
);
create index if not exists integration_tokens_owner_idx on public.integration_tokens(owner_user_id) where revoked_at is null;

create table if not exists public.integration_audit (
  id bigint generated always as identity primary key,
  token_id uuid references public.integration_tokens(id) on delete set null,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  tool text not null,
  ok boolean not null,
  message text,
  result_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists integration_audit_token_time_idx on public.integration_audit(token_id, created_at desc);
create index if not exists integration_audit_owner_time_idx on public.integration_audit(owner_user_id, created_at desc);

create table if not exists public.integration_pending_actions (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  token_id uuid references public.integration_tokens(id) on delete set null,
  tool text not null,
  args jsonb not null,
  summary text not null,
  request_id uuid not null default gen_random_uuid(),
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'FAILED')),
  result_message text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  decided_at timestamptz
);
create index if not exists integration_pending_owner_idx on public.integration_pending_actions(owner_user_id, created_at desc);

alter table public.integration_tokens enable row level security;
alter table public.integration_audit enable row level security;
alter table public.integration_pending_actions enable row level security;

drop policy if exists integration_tokens_owner_select on public.integration_tokens;
create policy integration_tokens_owner_select on public.integration_tokens for select to authenticated using (owner_user_id = auth.uid());
drop policy if exists integration_audit_owner_select on public.integration_audit;
create policy integration_audit_owner_select on public.integration_audit for select to authenticated using (owner_user_id = auth.uid());
drop policy if exists integration_pending_owner_select on public.integration_pending_actions;
create policy integration_pending_owner_select on public.integration_pending_actions for select to authenticated using (owner_user_id = auth.uid());

-- O navegador lê só o que precisa: nunca o hash do segredo, e não escreve direto em nenhuma das três tabelas.
revoke all on public.integration_tokens, public.integration_audit, public.integration_pending_actions from public, anon, authenticated;
grant select (id, name, token_prefix, scopes, created_at, expires_at, last_used_at, revoked_at) on public.integration_tokens to authenticated;
grant select (id, token_id, tool, ok, message, created_at) on public.integration_audit to authenticated;
grant select (id, tool, summary, status, result_message, created_at, expires_at, decided_at) on public.integration_pending_actions to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Criar e revogar links (sessão do próprio usuário)
-- ---------------------------------------------------------------------------------------------
create or replace function public.create_integration_token(p_name text, p_scopes text[] default array['read', 'write', 'money'])
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v_user uuid := auth.uid(); v_secret text; v_id uuid; v_scopes text[];
begin
  if v_user is null or not public.can_access_personal_wallet() then raise exception 'Acesso nao autorizado.'; end if;
  if nullif(btrim(coalesce(p_name, '')), '') is null or char_length(btrim(p_name)) > 80 then raise exception 'Informe um nome de ate 80 caracteres.'; end if;
  v_scopes := coalesce(p_scopes, array['read']);
  if cardinality(v_scopes) < 1 or not (v_scopes <@ array['read', 'write', 'money']::text[]) then raise exception 'Permissoes invalidas.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':integration-token', 4201));
  if (select count(*) from public.integration_tokens where owner_user_id = v_user and revoked_at is null and expires_at > now()) >= 10 then
    raise exception 'Limite de 10 links ativos. Revogue algum antes de criar outro.';
  end if;
  v_secret := 'cfk_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.integration_tokens(owner_user_id, name, token_hash, token_prefix, scopes)
  values (v_user, btrim(p_name), encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), left(v_secret, 8), v_scopes)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'secret', v_secret, 'prefix', left(v_secret, 8), 'scopes', to_jsonb(v_scopes));
end $$;

create or replace function public.revoke_integration_token(p_id uuid)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  if auth.uid() is null then raise exception 'Acesso nao autorizado.'; end if;
  update public.integration_tokens set revoked_at = coalesce(revoked_at, now()) where id = p_id and owner_user_id = auth.uid();
  if not found then raise exception 'Link inexistente.'; end if;
  -- Aprovações em espera deste link deixam de valer.
  update public.integration_pending_actions set status = 'REJECTED', decided_at = now(), result_message = 'Link revogado.'
   where token_id = p_id and status = 'PENDING';
end $$;

-- ---------------------------------------------------------------------------------------------
-- Execução das ferramentas, sempre com a identidade do dono do link (auth.uid() = dono)
-- ---------------------------------------------------------------------------------------------
create or replace function private.integration_request_uuid(p_seed text)
returns uuid language sql immutable as $$
  select (substr(h, 1, 8) || '-' || substr(h, 9, 4) || '-4' || substr(h, 14, 3) || '-8' || substr(h, 18, 3) || '-' || substr(h, 21, 12))::uuid
  from (select md5(p_seed) as h) s;
$$;

create or replace function private.integration_manaus_today()
returns date language sql stable as $$ select (now() at time zone 'America/Manaus')::date $$;

create or replace function private.integration_uuid_arg(p_args jsonb, p_key text, p_required boolean default true)
returns uuid language plpgsql immutable as $$
declare v text := nullif(btrim(coalesce(p_args ->> p_key, '')), '');
begin
  if v is null then
    if p_required then raise exception 'Informe %.', p_key; end if;
    return null;
  end if;
  begin return v::uuid; exception when others then raise exception 'O campo % deve ser um identificador valido.', p_key; end;
end $$;

create or replace function private.integration_amount_arg(p_args jsonb, p_key text)
returns numeric language plpgsql immutable as $$
declare v numeric;
begin
  begin v := (p_args ->> p_key)::numeric; exception when others then raise exception 'O valor informado e invalido.'; end;
  if v is null or v <= 0 or v <> round(v, 2) or v > 999999999.99 then raise exception 'Informe um valor positivo com ate duas casas decimais.'; end if;
  return v;
end $$;

create or replace function private.integration_date_arg(p_args jsonb, p_key text)
returns date language plpgsql stable as $$
declare v text := nullif(btrim(coalesce(p_args ->> p_key, '')), ''); d date;
begin
  if v is null then return private.integration_manaus_today(); end if;
  begin d := v::date; exception when others then raise exception 'Data invalida: use AAAA-MM-DD.'; end;
  if d > private.integration_manaus_today() + 1 then raise exception 'A data nao pode estar no futuro.'; end if;
  if d < date '2000-01-01' then raise exception 'Data invalida.'; end if;
  return d;
end $$;

-- Resume em português o que a ação pendente fará (mostrado na aprovação).
create or replace function private.integration_summarize(p_owner uuid, p_tool text, p_args jsonb)
returns text language plpgsql stable security definer set search_path to 'public', 'pg_temp' as $$
declare v_amount numeric := private.integration_amount_arg(p_args, 'valor'); v_a text; v_b text; v_txt text;
begin
  v_txt := 'R$ ' || to_char(v_amount, 'FM999G999G990D00');
  if p_tool = 'pagar_fatura' then
    select nickname into v_a from public.personal_wallet_cards where id = private.integration_uuid_arg(p_args, 'cartao_id') and owner_user_id = p_owner;
    select nickname into v_b from public.personal_wallet_accounts where id = private.integration_uuid_arg(p_args, 'conta_id') and owner_user_id = p_owner;
    if v_a is null or v_b is null then raise exception 'Cartao ou conta nao encontrados.'; end if;
    return 'Pagar ' || v_txt || ' da fatura do cartao ' || v_a || ' (' || coalesce(p_args ->> 'mes', '?') || ') com a conta ' || v_b;
  elsif p_tool = 'transferir' then
    select nickname into v_a from public.personal_wallet_accounts where id = private.integration_uuid_arg(p_args, 'origem_id') and owner_user_id = p_owner;
    select nickname into v_b from public.personal_wallet_accounts where id = private.integration_uuid_arg(p_args, 'destino_id') and owner_user_id = p_owner;
    if v_a is null or v_b is null then raise exception 'Conta de origem ou de destino nao encontrada.'; end if;
    return 'Transferir ' || v_txt || ' de ' || v_a || ' para ' || v_b;
  elsif p_tool = 'pagar_conta' then
    select coalesce(description, creditor_name) into v_a from public.personal_wallet_payables where id = private.integration_uuid_arg(p_args, 'conta_a_pagar_id') and owner_user_id = p_owner;
    select nickname into v_b from public.personal_wallet_accounts where id = private.integration_uuid_arg(p_args, 'conta_id') and owner_user_id = p_owner;
    if v_a is null or v_b is null then raise exception 'Conta a pagar ou conta de pagamento nao encontrada.'; end if;
    return 'Pagar ' || v_txt || ' da conta "' || v_a || '" usando a conta ' || v_b;
  end if;
  raise exception 'Ferramenta desconhecida.';
end $$;

-- Executa uma ferramenta de escrita ou de dinheiro; retorna jsonb {ok, ...}. p_request é o identificador de idempotência.
create or replace function private.integration_execute(p_owner uuid, p_tool text, p_args jsonb, p_request uuid)
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare
  v_id uuid; v_amount numeric; v_date date; v_card uuid; v_acc uuid; v_inst int; v_desc text; v_cat text; v_month date;
begin
  perform set_config('request.jwt.claim.sub', p_owner::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_owner::text, 'role', 'authenticated')::text, true);
  if not public.can_access_personal_wallet() then raise exception 'A Carteira nao esta disponivel para esta conta.'; end if;

  if p_tool = 'registrar_despesa' then
    v_desc := btrim(coalesce(p_args ->> 'descricao', ''));
    if v_desc = '' or char_length(v_desc) > 240 then raise exception 'Informe a descricao (ate 240 caracteres).'; end if;
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_date := private.integration_date_arg(p_args, 'data');
    v_card := private.integration_uuid_arg(p_args, 'cartao_id', false);
    v_acc := private.integration_uuid_arg(p_args, 'conta_id', false);
    if (v_card is null) = (v_acc is null) then raise exception 'Informe somente conta_id ou cartao_id.'; end if;
    v_inst := coalesce(nullif(p_args ->> 'parcelas', '')::int, 1);
    if v_inst not between 1 and 120 then raise exception 'Parcelas deve ficar entre 1 e 120.'; end if;
    v_cat := coalesce(nullif(btrim(p_args ->> 'categoria'), ''), 'Outros');
    if v_acc is not null then
      -- Igual ao app: despesa paga de uma conta é uma saída da conta (pode ser desfeita); parcelas só existem no cartão.
      if v_inst <> 1 then raise exception 'Parcelas so valem para cartao. Para conta, registre o valor de uma vez.'; end if;
      v_id := public.personal_wallet_record_account_operation('EXPENSE', v_acc, null, v_amount, v_desc, v_cat, v_date, p_request);
    else
      v_id := public.personal_wallet_create_expense(v_desc, v_amount, v_cat, v_date, null, null, v_card, 'PENDING', v_inst, null,
        'Lancado pelo chat (Claude/ChatGPT)', p_request);
    end if;
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Despesa registrada.');

  elsif p_tool = 'registrar_receita' then
    v_desc := btrim(coalesce(p_args ->> 'descricao', ''));
    if v_desc = '' or char_length(v_desc) > 240 then raise exception 'Informe a descricao (ate 240 caracteres).'; end if;
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_date := private.integration_date_arg(p_args, 'data');
    v_acc := private.integration_uuid_arg(p_args, 'conta_id');
    v_id := public.personal_wallet_record_account_operation('INCOME', null, v_acc, v_amount, v_desc,
      coalesce(nullif(btrim(p_args ->> 'categoria'), ''), 'Receita'), v_date, p_request);
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Receita registrada.');

  elsif p_tool = 'pagar_fatura' then
    v_amount := private.integration_amount_arg(p_args, 'valor');
    begin v_month := (btrim(p_args ->> 'mes') || '-01')::date; exception when others then raise exception 'Informe o mes da fatura como AAAA-MM.'; end;
    perform public.personal_wallet_pay_invoice_partial(private.integration_uuid_arg(p_args, 'cartao_id'), v_month,
      private.integration_uuid_arg(p_args, 'conta_id'), v_amount, p_request);
    return jsonb_build_object('ok', true, 'mensagem', 'Pagamento da fatura registrado.');

  elsif p_tool = 'transferir' then
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_date := private.integration_date_arg(p_args, 'data');
    v_id := public.personal_wallet_record_account_operation('TRANSFER', private.integration_uuid_arg(p_args, 'origem_id'),
      private.integration_uuid_arg(p_args, 'destino_id'), v_amount, coalesce(nullif(btrim(p_args ->> 'descricao'), ''), 'Transferencia'),
      'Transferência interna', v_date, p_request);
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Transferencia registrada.');

  elsif p_tool = 'pagar_conta' then
    v_amount := private.integration_amount_arg(p_args, 'valor');
    perform public.personal_wallet_pay_payable(private.integration_uuid_arg(p_args, 'conta_a_pagar_id'), v_amount,
      private.integration_uuid_arg(p_args, 'conta_id'), null, p_request);
    return jsonb_build_object('ok', true, 'mensagem', 'Pagamento da conta registrado.');
  end if;
  raise exception 'Ferramenta desconhecida.';
end $$;

-- ---------------------------------------------------------------------------------------------
-- Porta única das ferramentas: só o service_role (função de borda) executa.
-- ---------------------------------------------------------------------------------------------
create or replace function public.integration_call(p_token text, p_tool text, p_args jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare
  v_tok public.integration_tokens%rowtype; v_scope text; v_args jsonb := coalesce(p_args, '{}'::jsonb);
  v_result jsonb; v_msg text; v_pending uuid; v_seed text; v_request uuid; v_summary text; v_limit int;
begin
  if p_token is null or p_token !~ '^cfk_[0-9a-f]{64}$' then return jsonb_build_object('ok', false, 'erro', 'Link invalido.'); end if;
  select * into v_tok from public.integration_tokens where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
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

  select count(*) into v_limit from public.integration_audit where token_id = v_tok.id and created_at > now() - interval '1 minute';
  if v_limit >= 60 then return jsonb_build_object('ok', false, 'erro', 'Muitas chamadas em um minuto. Tente de novo em instantes.'); end if;
  -- Teto diário de escritas por link (despesas, receitas e desfazer): protege contra um assistente em laço ou induzido por texto malicioso.
  if v_scope = 'write' and (select count(*) from public.integration_audit
        where token_id = v_tok.id and ok and tool in ('registrar_despesa', 'registrar_receita', 'desfazer_lancamento')
          and created_at > now() - interval '24 hours') >= 200 then
    return jsonb_build_object('ok', false, 'erro', 'Limite diario de 200 lancamentos por link atingido. Tente novamente amanha.');
  end if;
  update public.integration_tokens set last_used_at = now() where id = v_tok.id;

  perform set_config('request.jwt.claim.sub', v_tok.owner_user_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_tok.owner_user_id::text, 'role', 'authenticated')::text, true);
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
      insert into public.integration_pending_actions(owner_user_id, token_id, tool, args, summary, request_id)
      values (v_tok.owner_user_id, v_tok.id, p_tool, v_args, v_summary, v_request)
      on conflict do nothing
      returning id into v_pending;
      v_result := jsonb_build_object('ok', true, 'status', 'aguardando_aprovacao', 'pendente_id', v_pending, 'resumo', v_summary,
        'mensagem', 'Nada foi pago ainda. Peca ao usuario para aprovar no app CapitalFlow (Carteira > Integracoes) em ate 15 minutos.');
    end if;
  exception when others then
    v_msg := sqlerrm;
    insert into public.integration_audit(token_id, owner_user_id, tool, ok, message) values (v_tok.id, v_tok.owner_user_id, p_tool, false, left(v_msg, 300));
    return jsonb_build_object('ok', false, 'erro', v_msg);
  end;

  insert into public.integration_audit(token_id, owner_user_id, tool, ok, message, result_id)
  values (v_tok.id, v_tok.owner_user_id, p_tool, true, left(coalesce(v_result ->> 'mensagem', ''), 300), nullif(v_result ->> 'id', '')::uuid);
  return v_result;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Aprovar ou recusar, dentro do app, com a sessão da própria pessoa
-- ---------------------------------------------------------------------------------------------
create or replace function public.integration_decide(p_pending uuid, p_approve boolean)
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v_user uuid := auth.uid(); v_row public.integration_pending_actions%rowtype; v_result jsonb; v_msg text;
begin
  if v_user is null or not public.can_access_personal_wallet() then raise exception 'Acesso nao autorizado.'; end if;
  select * into v_row from public.integration_pending_actions where id = p_pending and owner_user_id = v_user for update;
  if not found then raise exception 'Aprovacao inexistente.'; end if;
  if v_row.status <> 'PENDING' then raise exception 'Esta aprovacao ja foi decidida.'; end if;
  if v_row.expires_at <= now() then
    update public.integration_pending_actions set status = 'EXPIRED', decided_at = now(), result_message = 'Prazo vencido.' where id = v_row.id;
    raise exception 'O prazo de 15 minutos desta aprovacao venceu.';
  end if;
  if not coalesce(p_approve, false) then
    update public.integration_pending_actions set status = 'REJECTED', decided_at = now(), result_message = 'Recusada pelo usuario.' where id = v_row.id;
    return jsonb_build_object('ok', true, 'status', 'recusada');
  end if;
  begin
    v_result := private.integration_execute(v_user, v_row.tool, v_row.args, v_row.request_id);
  exception when others then
    v_msg := sqlerrm;
    update public.integration_pending_actions set status = 'FAILED', decided_at = now(), result_message = left(v_msg, 300) where id = v_row.id;
    return jsonb_build_object('ok', false, 'erro', v_msg);
  end;
  update public.integration_pending_actions set status = 'APPROVED', decided_at = now(), result_message = left(coalesce(v_result ->> 'mensagem', 'Concluida.'), 300) where id = v_row.id;
  insert into public.integration_audit(token_id, owner_user_id, tool, ok, message, result_id)
  values (v_row.token_id, v_user, v_row.tool || ' (aprovada)', true, left(coalesce(v_result ->> 'mensagem', ''), 300), nullif(v_result ->> 'id', '')::uuid);
  return jsonb_build_object('ok', true, 'status', 'aprovada', 'mensagem', v_result ->> 'mensagem');
end $$;

-- Permissões de execução.
revoke all on function public.create_integration_token(text, text[]) from public, anon;
revoke all on function public.revoke_integration_token(uuid) from public, anon;
revoke all on function public.integration_decide(uuid, boolean) from public, anon;
revoke all on function public.integration_call(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_integration_token(text, text[]) to authenticated;
grant execute on function public.revoke_integration_token(uuid) to authenticated;
grant execute on function public.integration_decide(uuid, boolean) to authenticated;
grant execute on function public.integration_call(text, text, jsonb) to service_role;
revoke all on function private.integration_request_uuid(text), private.integration_manaus_today(),
  private.integration_uuid_arg(jsonb, text, boolean), private.integration_amount_arg(jsonb, text),
  private.integration_date_arg(jsonb, text), private.integration_summarize(uuid, text, jsonb),
  private.integration_execute(uuid, text, jsonb, uuid) from public, anon, authenticated;
