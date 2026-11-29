-- Publica observações da emissora para listeners autenticados da Carteira.
-- As policies RLS continuam responsáveis pelo isolamento por proprietário.
-- Esta migration altera apenas a publicação; não altera linhas financeiras.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'personal_wallet_card_invoice_facts'
     ) then
    alter publication supabase_realtime add table public.personal_wallet_card_invoice_facts;
  end if;
end $$;
