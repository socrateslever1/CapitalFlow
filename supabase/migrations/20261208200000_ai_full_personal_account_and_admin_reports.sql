-- Etapa 3A: Acesso completo da IA dentro da conta pessoal do usuário (Carteira, Clientes,
-- Contratos, Recebimentos e Importação estruturada de Fatura PDF/Comprovantes),
-- modo opcional de execução direta (`money_direct`) e canal de reporte de erros/inconsistências
-- para o Admin (`report_admin` -> `public.integration_admin_reports`).
--
-- Fronteira de segurança inviolável:
--  * Tudo executa exclusivamente na conta do dono do token (`owner_user_id` / `auth.uid()`).
--  * Nunca altera código do programa, feature flags, RLS, migrations ou dados de terceiros.
--  * Toda operação financeira multi-escrita usa as RPCs canônicas transacionais e idempotentes.

-- 1) Expandir escopos permitidos (compatível com tokens existentes)
alter table public.integration_tokens drop constraint if exists integration_tokens_scopes_check;
alter table public.integration_tokens add constraint integration_tokens_scopes_check check (
  scopes <@ array['read', 'write', 'money', 'money_direct', 'report_admin']::text[]
  and cardinality(scopes) >= 1
);

create or replace function public.create_integration_token(
  p_name text,
  p_scopes text[] default array['read', 'write', 'money', 'report_admin']
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_user uuid := auth.uid();
  v_secret text;
  v_id uuid;
  v_scopes text[];
begin
  if v_user is null or not public.can_access_personal_wallet() then
    raise exception 'Acesso nao autorizado.';
  end if;
  if nullif(btrim(coalesce(p_name, '')), '') is null or char_length(btrim(p_name)) > 80 then
    raise exception 'Informe um nome de ate 80 caracteres.';
  end if;
  v_scopes := coalesce(p_scopes, array['read', 'report_admin']);
  if cardinality(v_scopes) < 1
     or not (v_scopes <@ array['read', 'write', 'money', 'money_direct', 'report_admin']::text[]) then
    raise exception 'Permissoes invalidas.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':integration-token', 4201));
  if (select count(*) from public.integration_tokens
      where owner_user_id = v_user and revoked_at is null and expires_at > now()) >= 10 then
    raise exception 'Limite de 10 conexoes ativas. Revogue alguma antes de criar outra.';
  end if;
  v_secret := 'cfk_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.integration_tokens(owner_user_id, name, token_hash, token_prefix, scopes)
  values (v_user, btrim(p_name), encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), left(v_secret, 8), v_scopes)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'secret', v_secret, 'prefix', left(v_secret, 8), 'scopes', to_jsonb(v_scopes));
end $$;

-- 2) Fila de erros e inconsistências reportados pela IA para o Admin
create table if not exists public.integration_admin_reports (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  token_id uuid references public.integration_tokens(id) on delete set null,
  category text not null check (category in ('INCONSISTENCIA_FINANCEIRA', 'ERRO_SISTEMA', 'BUG_INTERFACE', 'SUGESTAO')),
  severity text not null default 'MEDIA' check (severity in ('BAIXA', 'MEDIA', 'ALTA', 'CRITICA')),
  title text not null check (char_length(btrim(title)) between 3 and 160),
  description text not null check (char_length(btrim(description)) between 5 and 2000),
  context_json jsonb not null default '{}'::jsonb,
  status text not null default 'OPEN' check (status in ('OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'DISMISSED')),
  admin_notes text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists integration_admin_reports_status_time_idx
  on public.integration_admin_reports(status, created_at desc);
create index if not exists integration_admin_reports_owner_time_idx
  on public.integration_admin_reports(owner_user_id, created_at desc);

alter table public.integration_admin_reports enable row level security;

drop policy if exists integration_admin_reports_select on public.integration_admin_reports;
create policy integration_admin_reports_select on public.integration_admin_reports
  for select to authenticated
  using (owner_user_id = auth.uid() or public.is_platform_super_admin());

revoke all on public.integration_admin_reports from public, anon, authenticated;
grant select (id, owner_user_id, category, severity, title, description, context_json, status, admin_notes, created_at, resolved_at)
  on public.integration_admin_reports to authenticated;

create or replace function public.admin_update_integration_report(
  p_report_id uuid,
  p_status text,
  p_admin_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_status text := upper(btrim(coalesce(p_status, '')));
  v_row public.integration_admin_reports%rowtype;
begin
  if auth.uid() is null or not public.is_platform_super_admin() then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if v_status not in ('OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'DISMISSED') then
    raise exception 'Status invalido.';
  end if;
  update public.integration_admin_reports
     set status = v_status,
         admin_notes = nullif(btrim(coalesce(p_admin_notes, '')), ''),
         resolved_at = case when v_status in ('RESOLVED', 'DISMISSED') then coalesce(resolved_at, now()) else null end
   where id = p_report_id
   returning * into v_row;
  if not found then
    raise exception 'Ocorrencia nao encontrada.';
  end if;
  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'resolved_at', v_row.resolved_at);
end $$;

-- 3) Resumo de ações financeiras para aprovação (quando o token usa `money` sem `money_direct`)
create or replace function private.integration_summarize(p_owner uuid, p_tool text, p_args jsonb)
returns text
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_amount numeric := private.integration_amount_arg(p_args, 'valor');
  v_a text;
  v_b text;
  v_txt text;
begin
  v_txt := 'R$ ' || to_char(v_amount, 'FM999G999G990D00');
  if p_tool = 'pagar_fatura' then
    select nickname into v_a from public.personal_wallet_cards
      where id = private.integration_uuid_arg(p_args, 'cartao_id') and owner_user_id = p_owner;
    select nickname into v_b from public.personal_wallet_accounts
      where id = private.integration_uuid_arg(p_args, 'conta_id') and owner_user_id = p_owner;
    if v_a is null or v_b is null then raise exception 'Cartao ou conta nao encontrados.'; end if;
    return 'Pagar ' || v_txt || ' da fatura do cartao ' || v_a || ' (' || coalesce(p_args ->> 'mes', '?') || ') com a conta ' || v_b;
  elsif p_tool = 'transferir' then
    select nickname into v_a from public.personal_wallet_accounts
      where id = private.integration_uuid_arg(p_args, 'origem_id') and owner_user_id = p_owner;
    select nickname into v_b from public.personal_wallet_accounts
      where id = private.integration_uuid_arg(p_args, 'destino_id') and owner_user_id = p_owner;
    if v_a is null or v_b is null then raise exception 'Conta de origem ou de destino nao encontrada.'; end if;
    return 'Transferir ' || v_txt || ' de ' || v_a || ' para ' || v_b;
  elsif p_tool = 'pagar_conta' then
    select coalesce(description, creditor_name) into v_a from public.personal_wallet_payables
      where id = private.integration_uuid_arg(p_args, 'conta_a_pagar_id') and owner_user_id = p_owner;
    select nickname into v_b from public.personal_wallet_accounts
      where id = private.integration_uuid_arg(p_args, 'conta_id') and owner_user_id = p_owner;
    if v_a is null or v_b is null then raise exception 'Conta a pagar ou conta de pagamento nao encontrada.'; end if;
    return 'Pagar ' || v_txt || ' da conta "' || v_a || '" usando a conta ' || v_b;
  elsif p_tool = 'registrar_recebimento' then
    select coalesce(debtor_name, 'Cliente') into v_a from public.contratos
      where id = private.integration_uuid_arg(p_args, 'contrato_id') and owner_id = p_owner;
    if v_a is null then raise exception 'Contrato nao encontrado.'; end if;
    return 'Registrar recebimento de ' || v_txt || ' do contrato de ' || v_a;
  end if;
  raise exception 'Ferramenta desconhecida.';
end $$;

-- 4) Execução das ferramentas de escrita e movimentação (sempre na identidade do dono)
create or replace function private.integration_execute(p_owner uuid, p_tool text, p_args jsonb, p_request uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_id uuid;
  v_amount numeric;
  v_date date;
  v_due date;
  v_card uuid;
  v_acc uuid;
  v_inst int;
  v_desc text;
  v_cat text;
  v_month date;
  v_creditor text;
  v_creditor_type text;
  v_client_id uuid;
  v_client public.clientes%rowtype;
  v_loan_id uuid;
  v_installment_id uuid;
  v_rate numeric;
  v_total numeric;
  v_per_inst numeric;
  v_inst_json jsonb;
  v_contract_json jsonb;
  v_origin_kind text;
  v_origin_id uuid;
  v_preview jsonb;
  v_op_type text;
  v_method text;
  v_dest_acc uuid;
  v_item jsonb;
  v_imported int := 0;
  v_doc_hash text;
  v_row_key text;
  v_updated_at timestamptz;
begin
  perform set_config('request.jwt.claim.sub', p_owner::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_owner::text, 'role', 'authenticated')::text, true);
  if not public.can_access_personal_wallet() then
    raise exception 'A conta pessoal nao esta disponivel para esta operacao.';
  end if;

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
      if v_inst <> 1 then raise exception 'Parcelas so valem para cartao. Para conta, registre o valor de uma vez.'; end if;
      v_id := public.personal_wallet_record_account_operation('EXPENSE', v_acc, null, v_amount, v_desc, v_cat, v_date, p_request);
    else
      v_id := public.personal_wallet_create_expense(v_desc, v_amount, v_cat, v_date, null, null, v_card, 'PENDING', v_inst, null,
        'Lancado pelo assistente IA', p_request);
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

  elsif p_tool = 'criar_conta_a_pagar' then
    v_creditor := btrim(coalesce(p_args ->> 'credor', ''));
    v_desc := btrim(coalesce(p_args ->> 'descricao', ''));
    if v_creditor = '' or char_length(v_creditor) > 160 then raise exception 'Informe o credor (ate 160 caracteres).'; end if;
    if v_desc = '' or char_length(v_desc) > 240 then raise exception 'Informe a descricao (ate 240 caracteres).'; end if;
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_cat := coalesce(nullif(btrim(p_args ->> 'categoria'), ''), 'Despesas');
    v_creditor_type := case when upper(coalesce(p_args ->> 'tipo_credor', 'COMPANY')) = 'PERSON' then 'PERSON' else 'COMPANY' end;
    v_acc := private.integration_uuid_arg(p_args, 'conta_id', false);
    v_card := private.integration_uuid_arg(p_args, 'cartao_id', false);
    if nullif(btrim(coalesce(p_args ->> 'vencimento', '')), '') is not null then
      begin v_due := (p_args ->> 'vencimento')::date; exception when others then raise exception 'Vencimento invalido (use AAAA-MM-DD).'; end;
    end if;
    insert into public.personal_wallet_payables (
      owner_user_id, creditor_name, creditor_type, description, category,
      origin_type, origin_account_id, origin_card_id,
      amount, total_amount, outstanding_balance, due_date, status
    ) values (
      p_owner, v_creditor, v_creditor_type, v_desc, v_cat,
      case when v_acc is not null then 'ACCOUNT' when v_card is not null then 'CARD' else 'CASH' end,
      v_acc, v_card,
      v_amount, v_amount, v_amount, v_due, 'PENDING'
    ) returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Conta a pagar criada.');

  elsif p_tool = 'editar_conta_a_pagar' then
    v_id := private.integration_uuid_arg(p_args, 'conta_a_pagar_id');
    select updated_at, creditor_name, description, category, total_amount, due_date
      into v_updated_at, v_creditor, v_desc, v_cat, v_amount, v_due
      from public.personal_wallet_payables
     where id = v_id and owner_user_id = p_owner;
    if not found then raise exception 'Conta a pagar nao encontrada.'; end if;
    if p_args ? 'valor' then v_amount := private.integration_amount_arg(p_args, 'valor'); end if;
    if nullif(btrim(coalesce(p_args ->> 'vencimento', '')), '') is not null then
      begin v_due := (p_args ->> 'vencimento')::date; exception when others then raise exception 'Vencimento invalido (use AAAA-MM-DD).'; end;
    end if;
    perform public.personal_wallet_revise_payable(
      v_id,
      'EDIT',
      v_updated_at,
      p_request,
      jsonb_build_object(
        'creditor_name', coalesce(nullif(btrim(p_args ->> 'credor'), ''), v_creditor),
        'description', coalesce(nullif(btrim(p_args ->> 'descricao'), ''), v_desc),
        'category', coalesce(nullif(btrim(p_args ->> 'categoria'), ''), v_cat),
        'total_amount', v_amount,
        'due_date', v_due
      )
    );
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Conta a pagar atualizada.');

  elsif p_tool = 'agendar_pagamento' then
    v_acc := private.integration_uuid_arg(p_args, 'conta_id');
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_desc := btrim(coalesce(p_args ->> 'descricao', ''));
    if v_desc = '' or char_length(v_desc) > 240 then raise exception 'Informe a descricao (ate 240 caracteres).'; end if;
    begin v_due := (p_args ->> 'data_prevista')::date; exception when others then raise exception 'Data prevista invalida (use AAAA-MM-DD).'; end;
    if v_due <= private.integration_manaus_today() then
      raise exception 'Agendamento exige data futura (maior que hoje).';
    end if;
    v_cat := coalesce(nullif(btrim(p_args ->> 'categoria'), ''), 'Contas a pagar');
    v_id := public.personal_wallet_create_pending_operation(v_acc, 'OUT', v_amount, v_desc, v_cat, v_due, p_request);
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Pagamento agendado para ' || v_due::text || '.');

  elsif p_tool = 'importar_lancamentos_fatura' then
    v_card := private.integration_uuid_arg(p_args, 'cartao_id');
    begin v_month := (btrim(p_args ->> 'mes_vencimento') || '-01')::date; exception when others then raise exception 'Informe mes_vencimento como AAAA-MM.'; end;
    if jsonb_typeof(p_args -> 'itens') <> 'array' or jsonb_array_length(p_args -> 'itens') = 0 then
      raise exception 'Informe ao menos um item em itens[].';
    end if;
    if jsonb_array_length(p_args -> 'itens') > 60 then
      raise exception 'Limite de 60 itens por chamada de importacao.';
    end if;
    v_doc_hash := coalesce(
      nullif(btrim(coalesce(p_args ->> 'documento_hash', '')), ''),
      encode(sha256(convert_to(p_owner::text || ':' || v_card::text || ':' || v_month::text || ':' || (p_args -> 'itens')::text, 'UTF8')), 'hex')
    );
    for v_item in select value from jsonb_array_elements(p_args -> 'itens') loop
      v_desc := btrim(coalesce(v_item ->> 'descricao', ''));
      if v_desc = '' or char_length(v_desc) > 240 then raise exception 'Item sem descricao valida.'; end if;
      v_amount := private.integration_amount_arg(v_item, 'valor');
      v_date := private.integration_date_arg(v_item, 'data');
      v_cat := coalesce(nullif(btrim(v_item ->> 'categoria'), ''), 'Outros');
      v_row_key := coalesce(
        nullif(btrim(coalesce(v_item ->> 'chave_item', '')), ''),
        md5(v_doc_hash || ':' || v_date::text || ':' || v_desc || ':' || v_amount::text || ':' || v_imported::text)
      );
      perform public.personal_wallet_record_card_purchase_atomic(
        v_card,
        v_doc_hash,
        v_row_key,
        v_date,
        v_desc,
        v_amount,
        v_cat,
        v_month,
        false,
        false,
        nullif(v_item ->> 'parcela_atual', '')::int,
        nullif(v_item ->> 'parcela_total', '')::int
      );
      v_imported := v_imported + 1;
    end loop;
    return jsonb_build_object('ok', true, 'importados', v_imported, 'mensagem', v_imported::text || ' lancamentos importados na fatura.');

  elsif p_tool = 'criar_cliente' then
    v_desc := btrim(coalesce(p_args ->> 'nome', ''));
    if v_desc = '' or char_length(v_desc) > 160 then raise exception 'Informe o nome do cliente (ate 160 caracteres).'; end if;
    insert into public.clientes (
      id, owner_id, name, phone, document, address, notes,
      access_code, client_number, created_at
    ) values (
      gen_random_uuid(),
      p_owner,
      v_desc,
      nullif(btrim(coalesce(p_args ->> 'telefone', '')), ''),
      nullif(btrim(coalesce(p_args ->> 'documento', '')), ''),
      nullif(btrim(coalesce(p_args ->> 'endereco', '')), ''),
      nullif(btrim(coalesce(p_args ->> 'observacoes', '')), ''),
      lpad((floor(random() * 10000))::int::text, 4, '0'),
      (100000 + floor(random() * 900000))::int::text,
      now()
    ) returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Cliente criado.');

  elsif p_tool = 'atualizar_cliente' then
    v_client_id := private.integration_uuid_arg(p_args, 'cliente_id');
    update public.clientes
       set name = coalesce(nullif(btrim(p_args ->> 'nome'), ''), name),
           phone = case when p_args ? 'telefone' then nullif(btrim(coalesce(p_args ->> 'telefone', '')), '') else phone end,
           document = case when p_args ? 'documento' then nullif(btrim(coalesce(p_args ->> 'documento', '')), '') else document end,
           address = case when p_args ? 'endereco' then nullif(btrim(coalesce(p_args ->> 'endereco', '')), '') else address end,
           notes = case when p_args ? 'observacoes' then nullif(btrim(coalesce(p_args ->> 'observacoes', '')), '') else notes end
     where id = v_client_id and owner_id = p_owner;
    if not found then raise exception 'Cliente nao encontrado.'; end if;
    return jsonb_build_object('ok', true, 'id', v_client_id, 'mensagem', 'Cliente atualizado.');

  elsif p_tool = 'criar_contrato' then
    v_client_id := private.integration_uuid_arg(p_args, 'cliente_id');
    select * into v_client from public.clientes where id = v_client_id and owner_id = p_owner;
    if not found then raise exception 'Cliente nao encontrado.'; end if;
    v_amount := private.integration_amount_arg(p_args, 'valor_principal');
    v_rate := coalesce(nullif(p_args ->> 'taxa_juros', '')::numeric, 0);
    if v_rate < 0 or v_rate > 1000 then raise exception 'Taxa de juros invalida.'; end if;
    v_inst := coalesce(nullif(p_args ->> 'parcelas', '')::int, 1);
    if v_inst not between 1 and 120 then raise exception 'Parcelas deve ficar entre 1 e 120.'; end if;
    v_date := private.integration_date_arg(p_args, 'data_inicio');
    if nullif(btrim(coalesce(p_args ->> 'primeiro_vencimento', '')), '') is not null then
      begin v_due := (p_args ->> 'primeiro_vencimento')::date; exception when others then raise exception 'Primeiro vencimento invalido (use AAAA-MM-DD).'; end;
    else
      v_due := (v_date + interval '1 month')::date;
    end if;
    v_total := round(v_amount * (1 + (v_rate / 100.0)), 2);
    v_per_inst := round(v_total / v_inst, 2);
    v_loan_id := p_request;
    v_origin_kind := upper(coalesce(nullif(btrim(p_args ->> 'origem_tipo'), ''), 'DEFAULT'));
    if v_origin_kind not in ('DEFAULT', 'SOURCE', 'ACCOUNT', 'CARD') then
      raise exception 'origem_tipo invalido (use DEFAULT, SOURCE, ACCOUNT ou CARD).';
    end if;
    v_origin_id := private.integration_uuid_arg(p_args, 'origem_id', v_origin_kind <> 'DEFAULT');

    v_contract_json := jsonb_build_object(
      'id', v_loan_id,
      'owner_id', p_owner,
      'client_id', v_client.id,
      'debtor_name', v_client.name,
      'debtor_phone', v_client.phone,
      'debtor_document', v_client.document,
      'debtor_address', v_client.address,
      'principal', v_amount,
      'interest_rate', v_rate,
      'total_to_receive', v_total,
      'start_date', v_date,
      'billing_cycle', 'MONTHLY',
      'status', 'ACTIVE',
      'notes', coalesce(nullif(btrim(p_args ->> 'observacoes'), ''), 'Criado pelo assistente IA')
    );

    select jsonb_agg(
      jsonb_build_object(
        'id', private.integration_request_uuid(v_loan_id::text || ':inst:' || gs::text),
        'loan_id', v_loan_id,
        'profile_id', p_owner,
        'numero_parcela', gs,
        'data_vencimento', (v_due + ((gs - 1) || ' months')::interval)::date,
        'valor_parcela', case when gs = v_inst then round(v_total - (v_per_inst * (v_inst - 1)), 2) else v_per_inst end,
        'principal_remaining', round(v_amount / v_inst, 2),
        'interest_remaining', round((v_total - v_amount) / v_inst, 2),
        'scheduled_principal', round(v_amount / v_inst, 2),
        'scheduled_interest', round((v_total - v_amount) / v_inst, 2),
        'status', 'PENDING'
      )
    ) into v_inst_json
    from generate_series(1, v_inst) gs;

    perform public.create_contract_atomic_v2(
      v_contract_json,
      v_inst_json,
      p_owner,
      p_request,
      v_origin_kind,
      v_origin_id,
      null,
      1
    );
    return jsonb_build_object('ok', true, 'id', v_loan_id, 'total_a_receber', v_total, 'mensagem', 'Contrato criado.');

  elsif p_tool = 'pagar_fatura' then
    v_amount := private.integration_amount_arg(p_args, 'valor');
    begin v_month := (btrim(p_args ->> 'mes') || '-01')::date; exception when others then raise exception 'Informe o mes da fatura como AAAA-MM.'; end;
    perform public.personal_wallet_pay_invoice_partial(
      private.integration_uuid_arg(p_args, 'cartao_id'),
      v_month,
      private.integration_uuid_arg(p_args, 'conta_id'),
      v_amount,
      p_request
    );
    return jsonb_build_object('ok', true, 'mensagem', 'Pagamento da fatura registrado.');

  elsif p_tool = 'transferir' then
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_date := private.integration_date_arg(p_args, 'data');
    v_id := public.personal_wallet_record_account_operation(
      'TRANSFER',
      private.integration_uuid_arg(p_args, 'origem_id'),
      private.integration_uuid_arg(p_args, 'destino_id'),
      v_amount,
      coalesce(nullif(btrim(p_args ->> 'descricao'), ''), 'Transferencia'),
      'Transferência interna',
      v_date,
      p_request
    );
    return jsonb_build_object('ok', true, 'id', v_id, 'mensagem', 'Transferencia registrada.');

  elsif p_tool = 'pagar_conta' then
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_date := private.integration_date_arg(p_args, 'data');
    perform public.personal_wallet_pay_payable(
      private.integration_uuid_arg(p_args, 'conta_a_pagar_id'),
      v_amount,
      private.integration_uuid_arg(p_args, 'conta_id'),
      null,
      p_request,
      case when v_date < private.integration_manaus_today() then v_date else null end
    );
    return jsonb_build_object('ok', true, 'mensagem', 'Pagamento da conta registrado.');

  elsif p_tool = 'registrar_recebimento' then
    v_loan_id := private.integration_uuid_arg(p_args, 'contrato_id');
    v_installment_id := private.integration_uuid_arg(p_args, 'parcela_id');
    v_amount := private.integration_amount_arg(p_args, 'valor');
    v_date := private.integration_date_arg(p_args, 'data');
    v_op_type := upper(coalesce(nullif(btrim(p_args ->> 'tipo_operacao'), ''), 'INSTALLMENT_PAYMENT'));
    v_method := upper(coalesce(nullif(btrim(p_args ->> 'forma_pagamento'), ''), 'PIX'));
    v_dest_acc := private.integration_uuid_arg(p_args, 'conta_destino_id', false);

    v_preview := public.preview_financial_operation_v4(
      p_loan_id => v_loan_id,
      p_installment_id => v_installment_id,
      p_operation_type => v_op_type,
      p_amount_received => v_amount,
      p_payment_method => v_method,
      p_payment_date => v_date,
      p_competence_date => v_date,
      p_forgiveness_mode => 'NONE',
      p_requested_late_fee_forgiven => 0,
      p_manual_due_date => null
    );
    if not coalesce((v_preview ->> 'success')::boolean, false) then
      raise exception 'Nao foi possivel validar a previa deste recebimento.';
    end if;
    if v_dest_acc is not null then
      perform public.personal_wallet_set_receipt_destination(p_request, v_loan_id, v_dest_acc, null);
    end if;
    perform public.process_financial_operation_v4(
      p_idempotency_key => p_request,
      p_loan_id => v_loan_id,
      p_installment_id => v_installment_id,
      p_operation_type => v_op_type,
      p_amount_received => v_amount,
      p_payment_method => v_method,
      p_payment_date => v_date,
      p_competence_date => v_date,
      p_forgiveness_mode => 'NONE',
      p_requested_late_fee_forgiven => 0,
      p_manual_due_date => null,
      p_caixa_livre_id => null,
      p_reason => coalesce(nullif(btrim(p_args ->> 'observacoes'), ''), 'Recebimento registrado pelo assistente IA'),
      p_expected_preview => v_preview
    );
    return jsonb_build_object('ok', true, 'id', v_installment_id, 'mensagem', 'Recebimento registrado.');
  end if;

  raise exception 'Ferramenta desconhecida.';
end $$;

-- 5) Porta única expandida (somente service_role)
create or replace function public.integration_call(p_token text, p_tool text, p_args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_tok public.integration_tokens%rowtype;
  v_scope text;
  v_args jsonb := coalesce(p_args, '{}'::jsonb);
  v_result jsonb;
  v_msg text;
  v_pending uuid;
  v_seed text;
  v_request uuid;
  v_summary text;
  v_limit int;
  v_search text;
  v_loan_id uuid;
  v_report_id uuid;
  v_cat text;
  v_sev text;
  v_title text;
  v_desc text;
  v_ctx jsonb;
begin
  if p_token is null or p_token !~ '^cfk_[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'erro', 'Link invalido.');
  end if;
  select * into v_tok from public.integration_tokens
   where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if not found or v_tok.revoked_at is not null or v_tok.expires_at <= now() then
    return jsonb_build_object('ok', false, 'erro', 'Link invalido, revogado ou expirado.');
  end if;
  if jsonb_typeof(v_args) <> 'object' then
    return jsonb_build_object('ok', false, 'erro', 'Argumentos invalidos.');
  end if;

  v_scope := case p_tool
    when 'listar_contas' then 'read'
    when 'listar_cartoes' then 'read'
    when 'listar_contas_a_pagar' then 'read'
    when 'listar_recorrencias' then 'read'
    when 'listar_pendentes' then 'read'
    when 'resumo_carteira' then 'read'
    when 'ultimos_lancamentos' then 'read'
    when 'listar_clientes' then 'read'
    when 'listar_fontes_capital' then 'read'
    when 'listar_contratos' then 'read'
    when 'detalhar_contrato' then 'read'
    when 'registrar_despesa' then 'write'
    when 'registrar_receita' then 'write'
    when 'desfazer_lancamento' then 'write'
    when 'criar_conta_a_pagar' then 'write'
    when 'editar_conta_a_pagar' then 'write'
    when 'agendar_pagamento' then 'write'
    when 'importar_lancamentos_fatura' then 'write'
    when 'criar_cliente' then 'write'
    when 'atualizar_cliente' then 'write'
    when 'criar_contrato' then 'write'
    when 'pagar_fatura' then 'money'
    when 'transferir' then 'money'
    when 'pagar_conta' then 'money'
    when 'registrar_recebimento' then 'money'
    when 'registrar_ocorrencia_admin' then 'report_admin'
    else null end;

  if v_scope is null then
    return jsonb_build_object('ok', false, 'erro', 'Ferramenta desconhecida.');
  end if;
  if v_scope = 'money' then
    if not ('money' = any (v_tok.scopes) or 'money_direct' = any (v_tok.scopes)) then
      return jsonb_build_object('ok', false, 'erro', 'Esta conexao nao tem permissao para movimentar dinheiro.');
    end if;
  elsif not (v_scope = any (v_tok.scopes)) then
    return jsonb_build_object('ok', false, 'erro', 'Esta conexao nao tem permissao para esta acao.');
  end if;

  select count(*) into v_limit from public.integration_audit
   where token_id = v_tok.id and created_at > now() - interval '1 minute';
  if v_limit >= 60 then
    return jsonb_build_object('ok', false, 'erro', 'Muitas chamadas em um minuto. Tente de novo em instantes.');
  end if;

  if v_scope = 'write' and (select count(*) from public.integration_audit
        where token_id = v_tok.id and ok and created_at > now() - interval '24 hours'
          and tool in ('registrar_despesa', 'registrar_receita', 'desfazer_lancamento', 'criar_conta_a_pagar',
                       'editar_conta_a_pagar', 'agendar_pagamento', 'importar_lancamentos_fatura',
                       'criar_cliente', 'atualizar_cliente', 'criar_contrato')) >= 300 then
    return jsonb_build_object('ok', false, 'erro', 'Limite diario de 300 operacoes de escrita atingido.');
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
               total_amount as valor_total, due_date as vencimento, status, category as categoria
        from public.personal_wallet_payables
        where owner_user_id = v_tok.owner_user_id and status in ('PENDING', 'PARTIAL', 'OVERDUE')
        order by due_date nulls last limit 50) t), '[]'::jsonb));

    elsif p_tool = 'listar_recorrencias' then
      v_result := jsonb_build_object('ok', true, 'recorrencias', coalesce((select jsonb_agg(row_to_json(t)) from (
        select id, creditor_name as credor, description as descricao, amount as valor, due_day as dia_vencimento,
               category as categoria, active as ativa
        from public.personal_wallet_recurring_obligations
        where owner_user_id = v_tok.owner_user_id and archived_at is null
        order by due_day, creditor_name limit 50) t), '[]'::jsonb));

    elsif p_tool = 'listar_pendentes' then
      v_result := jsonb_build_object('ok', true, 'pendentes', coalesce((select jsonb_agg(row_to_json(t)) from (
        select id, account_id as conta_id, direction as direcao, description as descricao, category as categoria,
               amount as valor, expected_date as data_prevista, status
        from public.personal_wallet_pending_operations
        where owner_user_id = v_tok.owner_user_id and status = 'PENDING'
        order by expected_date asc limit 50) t), '[]'::jsonb));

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

    elsif p_tool = 'listar_clientes' then
      v_search := nullif(btrim(coalesce(v_args ->> 'busca', '')), '');
      v_result := jsonb_build_object('ok', true, 'clientes', coalesce((select jsonb_agg(row_to_json(t)) from (
        select id, name as nome, phone as telefone, document as documento, address as endereco, client_number as codigo
        from public.clientes
        where owner_id = v_tok.owner_user_id
          and (v_search is null or name ilike '%' || v_search || '%' or coalesce(phone, '') ilike '%' || v_search || '%')
        order by name limit 50) t), '[]'::jsonb));

    elsif p_tool = 'listar_fontes_capital' then
      v_result := jsonb_build_object('ok', true, 'fontes', coalesce((select jsonb_agg(row_to_json(t)) from (
        select id, name as nome, type as tipo, balance as saldo
        from public.fontes
        where profile_id = v_tok.owner_user_id and archived_at is null
        order by name limit 30) t), '[]'::jsonb));

    elsif p_tool = 'listar_contratos' then
      v_result := jsonb_build_object('ok', true, 'contratos', coalesce((select jsonb_agg(row_to_json(t)) from (
        select id, client_id as cliente_id, debtor_name as cliente, principal as valor_principal,
               interest_rate as taxa_juros, total_to_receive as total_a_receber, start_date as data_inicio, status
        from public.contratos
        where owner_id = v_tok.owner_user_id and not coalesce(is_archived, false)
          and (nullif(btrim(coalesce(v_args ->> 'cliente_id', '')), '') is null or client_id = private.integration_uuid_arg(v_args, 'cliente_id'))
        order by start_date desc, id limit 50) t), '[]'::jsonb));

    elsif p_tool = 'detalhar_contrato' then
      v_loan_id := private.integration_uuid_arg(v_args, 'contrato_id');
      v_result := jsonb_build_object(
        'ok', true,
        'contrato', (select row_to_json(c) from (
          select id, client_id as cliente_id, debtor_name as cliente, principal as valor_principal,
                 interest_rate as taxa_juros, total_to_receive as total_a_receber, start_date as data_inicio, status, notes as observacoes
          from public.contratos where id = v_loan_id and owner_id = v_tok.owner_user_id) c),
        'parcelas', coalesce((select jsonb_agg(row_to_json(p) order by p.numero_parcela) from (
          select id, numero_parcela, data_vencimento as vencimento, valor_parcela as valor,
                 principal_remaining as principal_aberto, interest_remaining as juros_aberto, status
          from public.parcelas where loan_id = v_loan_id and profile_id = v_tok.owner_user_id) p), '[]'::jsonb)
      );
      if v_result -> 'contrato' is null or v_result -> 'contrato' = 'null'::jsonb then
        raise exception 'Contrato nao encontrado.';
      end if;

    elsif p_tool = 'desfazer_lancamento' then
      v_pending := private.integration_uuid_arg(v_args, 'id');
      if not exists (select 1 from public.integration_audit where token_id = v_tok.id and result_id = v_pending and ok
                      and tool in ('registrar_despesa', 'registrar_receita') and created_at > now() - interval '24 hours') then
        raise exception 'So e possivel desfazer lancamentos criados por esta conexao nas ultimas 24 horas.';
      end if;
      if exists (select 1 from public.personal_wallet_expenses where id = v_pending and owner_user_id = v_tok.owner_user_id and card_id is not null) then
        perform public.personal_wallet_cancel_expense_idempotent(v_pending, v_request);
      else
        perform public.personal_wallet_void_manual_operation(v_pending);
      end if;
      v_result := jsonb_build_object('ok', true, 'mensagem', 'Lancamento desfeito.');

    elsif p_tool = 'registrar_ocorrencia_admin' then
      if (select count(*) from public.integration_admin_reports
           where owner_user_id = v_tok.owner_user_id and created_at > now() - interval '1 hour') >= 10 then
        raise exception 'Limite de 10 ocorrencias por hora atingido.';
      end if;
      v_cat := upper(coalesce(nullif(btrim(v_args ->> 'categoria'), ''), 'INCONSISTENCIA_FINANCEIRA'));
      if v_cat not in ('INCONSISTENCIA_FINANCEIRA', 'ERRO_SISTEMA', 'BUG_INTERFACE', 'SUGESTAO') then
        raise exception 'Categoria invalida.';
      end if;
      v_sev := upper(coalesce(nullif(btrim(v_args ->> 'severidade'), ''), 'MEDIA'));
      if v_sev not in ('BAIXA', 'MEDIA', 'ALTA', 'CRITICA') then
        raise exception 'Severidade invalida.';
      end if;
      v_title := btrim(coalesce(v_args ->> 'titulo', ''));
      v_desc := btrim(coalesce(v_args ->> 'descricao', ''));
      if char_length(v_title) < 3 or char_length(v_title) > 160 then raise exception 'Titulo deve ter entre 3 e 160 caracteres.'; end if;
      if char_length(v_desc) < 5 or char_length(v_desc) > 2000 then raise exception 'Descricao deve ter entre 5 e 2000 caracteres.'; end if;
      v_ctx := coalesce(v_args -> 'contexto', '{}'::jsonb);
      if jsonb_typeof(v_ctx) <> 'object' or octet_length(v_ctx::text) > 4096 then
        raise exception 'Contexto deve ser um objeto JSON de ate 4 KB.';
      end if;
      insert into public.integration_admin_reports (
        owner_user_id, token_id, category, severity, title, description, context_json
      ) values (
        v_tok.owner_user_id, v_tok.id, v_cat, v_sev, v_title, v_desc, v_ctx
      ) returning id into v_report_id;
      v_result := jsonb_build_object('ok', true, 'id', v_report_id, 'mensagem', 'Ocorrencia registrada para analise do administrador.');

    elsif v_scope = 'write' then
      v_result := private.integration_execute(v_tok.owner_user_id, p_tool, v_args, v_request);

    elsif v_scope = 'money' and ('money_direct' = any (v_tok.scopes)) then
      -- Modo direto autorizado pelo dono: executa imediatamente pela RPC canônica e registra auditoria.
      v_result := private.integration_execute(v_tok.owner_user_id, p_tool, v_args, v_request);

    else
      -- Modo com aprovação no app (`money` sem `money_direct`).
      v_summary := private.integration_summarize(v_tok.owner_user_id, p_tool, v_args);
      insert into public.integration_pending_actions(owner_user_id, token_id, tool, args, summary, request_id)
      values (v_tok.owner_user_id, v_tok.id, p_tool, v_args, v_summary, v_request)
      on conflict do nothing
      returning id into v_pending;
      v_result := jsonb_build_object('ok', true, 'status', 'aguardando_aprovacao', 'pendente_id', v_pending, 'resumo', v_summary,
        'mensagem', 'Aguardando aprovacao no app CapitalFlow (Perfil > Integracoes) em ate 15 minutos.');
    end if;
  exception when others then
    v_msg := sqlerrm;
    insert into public.integration_audit(token_id, owner_user_id, tool, ok, message)
    values (v_tok.id, v_tok.owner_user_id, p_tool, false, left(v_msg, 300));
    return jsonb_build_object('ok', false, 'erro', v_msg);
  end;

  insert into public.integration_audit(token_id, owner_user_id, tool, ok, message, result_id)
  values (v_tok.id, v_tok.owner_user_id, p_tool, true, left(coalesce(v_result ->> 'mensagem', ''), 300), nullif(v_result ->> 'id', '')::uuid);
  return v_result;
end $$;

revoke all on function public.admin_update_integration_report(uuid, text, text) from public, anon;
grant execute on function public.admin_update_integration_report(uuid, text, text) to authenticated;
revoke all on function public.create_integration_token(text, text[]) from public, anon;
grant execute on function public.create_integration_token(text, text[]) to authenticated;
revoke all on function public.integration_call(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.integration_call(text, text, jsonb) to service_role;
revoke all on function private.integration_summarize(uuid, text, jsonb),
  private.integration_execute(uuid, text, jsonb, uuid) from public, anon, authenticated;
