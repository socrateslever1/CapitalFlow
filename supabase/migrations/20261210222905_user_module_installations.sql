begin;

create table if not exists public.user_module_installations (
  user_id uuid not null references auth.users(id) on delete cascade,
  module_key text not null check (module_key in ('legal', 'simulator', 'wallet', 'chat', 'reports', 'intelligence')),
  installed boolean not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, module_key)
);

alter table public.user_module_installations enable row level security;

drop policy if exists user_module_installations_select_own on public.user_module_installations;
create policy user_module_installations_select_own
  on public.user_module_installations for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists user_module_installations_insert_own on public.user_module_installations;
create policy user_module_installations_insert_own
  on public.user_module_installations for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists user_module_installations_update_own on public.user_module_installations;
create policy user_module_installations_update_own
  on public.user_module_installations for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists user_module_installations_delete_own on public.user_module_installations;
create policy user_module_installations_delete_own
  on public.user_module_installations for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.user_module_installations from anon, public;
grant select, insert, update, delete on table public.user_module_installations to authenticated;

with existing_module_preferences as (
  select u.id as user_id, 'legal'::text as module_key, true as installed
    from auth.users u
  union all
  select u.id, 'simulator', true
    from auth.users u
  union all
  select u.id, 'chat', true
    from auth.users u
  union all
  select u.id, 'reports', true
    from auth.users u
  union all
  select u.id, 'intelligence', true
    from auth.users u
  union all
  select u.id, 'wallet', coalesce(um.ativo, true)
    from auth.users u
    left join public.user_modulos um
      on um.user_id = u.id and um.modulo_chave = 'carteira'
)
insert into public.user_module_installations (user_id, module_key, installed)
select user_id, module_key, installed
from existing_module_preferences
on conflict (user_id, module_key) do nothing;

commit;
