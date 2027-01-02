-- Realtime do negócio (02/01/2027): clientes, contratos, acordos_inadimplencia e
-- acordo_parcelas não estavam na publicação supabase_realtime. O canal aceitava a
-- assinatura, mas nenhum evento dessas tabelas era entregue: mudança feita em outro
-- aparelho ou via conector de IA só aparecia depois de atualizar a tela na mão.
-- parcelas já estava publicada. RLS continua isolando cada dono na entrega.
-- REPLICA IDENTITY FULL: sem ela, DELETE não carrega owner_id/profile_id no WAL,
-- o filtro do canal não casa e a exclusão nunca chega à tela aberta.
do $$
declare
  business_table text;
begin
  foreach business_table in array array[
    'clientes', 'contratos', 'acordos_inadimplencia', 'acordo_parcelas'
  ] loop
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (
         select 1 from pg_publication_tables
         where pubname = 'supabase_realtime'
           and schemaname = 'public'
           and tablename = business_table
       ) then
      execute format('alter publication supabase_realtime add table public.%I', business_table);
    end if;
    execute format('alter table public.%I replica identity full', business_table);
  end loop;
end $$;
