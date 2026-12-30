-- Prevenção: editar fecha_dia/vence_dia do cartão acompanha a fatura já
-- fechada e ainda não paga/não vencida.
--
-- Causa do defeito: o gatilho gravava a regra nova valendo da fatura ABERTA
-- (private.wallet_card_cycle_month_for_date). Editando depois do fechamento
-- (ex.: fecha 28, vence 5, edição dia 30), a fatura fechada que vence no mês
-- seguinte mantinha o vencimento antigo e só a próxima acompanhava o cartão.
--
-- Regra nova: a configuração passa a valer da fatura fechada não paga e não
-- vencida, quando ela existe; fatura paga ou já vencida é histórico e não
-- muda. Sem fatura fechada pendente, vale da fatura aberta, como antes.
-- Nenhum lançamento, parcela, pagamento ou saldo é alterado; só o mês de
-- vigência da regra gravada pelo gatilho.

create or replace function private.wallet_card_rule_effective_month(
  p_card public.personal_wallet_cards,
  p_today date
) returns date
language plpgsql stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_open_month date := private.wallet_card_cycle_month_for_date(p_card, p_today);
  v_closed_month date := (v_open_month - interval '1 month')::date;
begin
  -- Fatura fechada pendente: fechou antes de hoje, ainda não venceu e não
  -- tem pagamento registrado. Ela acompanha a edição do cartão.
  if (private.wallet_card_cycle_dates(p_card, v_closed_month)).closing_date < p_today
     and (private.wallet_card_cycle_dates(p_card, v_closed_month)).due_date >= p_today
     and not exists (select 1 from public.personal_wallet_invoice_payments p
       where p.card_id = p_card.id and p.owner_user_id = p_card.owner_user_id
         and date_trunc('month', p.due_month) = v_closed_month)
     and not exists (select 1 from public.personal_wallet_expense_installments i
       join public.personal_wallet_expenses e on e.id = i.expense_id
       where e.card_id = p_card.id and e.owner_user_id = p_card.owner_user_id
         and e.status <> 'CANCELED' and i.status <> 'CANCELED'
         and date_trunc('month', coalesce(e.invoice_due_month, i.due_month)) = v_closed_month
         and (i.status = 'PAID' or coalesce(i.paid_amount, 0) > 0))
  then
    return v_closed_month;
  end if;
  return v_open_month;
end;
$$;

create or replace function private.wallet_card_record_cycle_settings()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.personal_wallet_card_cycle_settings(
    owner_user_id, card_id, effective_month, closing_mode, closing_day,
    closing_days_before_due, due_day, due_business_days)
  values (new.owner_user_id, new.id,
    case when tg_op = 'INSERT' then date '2000-01-01'
      -- Fatura fechada não paga acompanha a edição; paga/vencida é histórico.
      else private.wallet_card_rule_effective_month(
        old, (now() at time zone 'America/Manaus')::date) end,
    new.closing_mode, new.closing_day, new.closing_days_before_due, new.due_day, new.due_business_days)
  on conflict (card_id, effective_month) do update set
    closing_mode = excluded.closing_mode,
    closing_day = excluded.closing_day,
    closing_days_before_due = excluded.closing_days_before_due,
    due_day = excluded.due_day,
    due_business_days = excluded.due_business_days;
  return new;
end;
$$;

revoke all on function private.wallet_card_rule_effective_month(public.personal_wallet_cards, date)
  from public, anon, authenticated;
revoke all on function private.wallet_card_record_cycle_settings() from public, anon, authenticated;

notify pgrst, 'reload schema';
