-- Protect both sides of a moved installment and the account operation belonging to an advance.
create or replace function private.guard_advance_purchase_v1() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,private,pg_temp as $$
declare v_old_id uuid; v_new_id uuid;
begin
 if tg_op<>'INSERT' then v_old_id:=old.expense_id; end if;
 if tg_op<>'DELETE' then v_new_id:=new.expense_id; end if;
 if exists(select 1 from private.capital_advance_wallet_routes r where r.expense_id in (v_old_id,v_new_id) and r.reversed_at is null) then
   if tg_op in ('DELETE','INSERT') then raise exception 'Compra vinculada a aporte: use o estorno do contrato.'; end if;
   if new.amount is distinct from old.amount or new.expense_id is distinct from old.expense_id or new.owner_user_id is distinct from old.owner_user_id or new.installment_number is distinct from old.installment_number or new.status='CANCELED' then raise exception 'Parcela vinculada a aporte: use o estorno do contrato.'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create or replace function private.guard_advance_account_operation_v1() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,private,pg_temp as $$
begin
 if exists(select 1 from private.capital_advance_wallet_routes r where r.operation_id=old.id and r.reversed_at is null) then
   if tg_op='DELETE' then raise exception 'Movimentação vinculada a aporte: use o estorno do contrato.'; end if;
   if row(new.owner_user_id,new.request_id,new.operation_type,new.from_account_id,new.to_account_id,new.amount,new.operation_date,new.contract_id,new.installment_id,new.voided_at,new.voids_operation_id)
      is distinct from row(old.owner_user_id,old.request_id,old.operation_type,old.from_account_id,old.to_account_id,old.amount,old.operation_date,old.contract_id,old.installment_id,old.voided_at,old.voids_operation_id) then
      raise exception 'Movimentação vinculada a aporte: use o estorno do contrato.';
   end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger guard_advance_account_operation before update or delete on public.personal_wallet_account_operations for each row execute function private.guard_advance_account_operation_v1();
revoke all on function private.guard_advance_purchase_v1(),private.guard_advance_account_operation_v1() from public,anon,authenticated;
