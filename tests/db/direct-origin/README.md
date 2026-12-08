# Testes de integração PostgreSQL — origens financeiras diretas

Provam, contra um **PostgreSQL real e local** com o **esquema clonado de produção (sem dados)**, que conta, cartão,
fonte independente e Capital padrão financiam contratos sem fonte intermediária. Somente dados fictícios.

## Como montar o banco local
1. `SUPABASE_ACCESS_TOKEN=... SUPABASE_PROJECT_REF=... python3 tests/db/direct-origin/clone_schema.py /tmp/cfdump`
   (somente `SELECT` nos catálogos; não lê linhas de dados).
2. `createdb cf_test` e carregar, nesta ordem: `bootstrap.sql`, `01_types_seq.sql`, `02_tables.sql`, `03_constraints.sql`,
   `04_indexes.sql`, `05_functions.sql` (precedido de `set check_function_bodies=off;`), `06_triggers.sql`, `08_views.sql`, `07_grants.sql`.
3. Aplicar as migrations de `supabase/migrations/20261130*.sql` na ordem.

## Como rodar
`python3 tests/db/direct-origin/test_direct_origin.py` (variável `CF_TEST_DSN` aponta para o banco local; a suíte recusa DSN remoto
e **apaga os dados do banco de teste no início**).

## O que cobre (13 grupos)
Conta sem vínculo, conta negativa, cartão (custo e 3 parcelas), disponibilidade negativa, fonte, Capital padrão, recebimento em conta,
aporte direto, estornos e exclusão pela origem real, idempotência, **concorrência com duas conexões**, **rollback forçado depois
de várias escritas**, isolamento entre usuários, compatibilidade com contratos legados e validações/permissões.

## Limites conhecidos
- Não roda no CI (depende do esquema clonado); a execução é local e manual.
- O roteamento para a Carteira é um `CONSTRAINT TRIGGER` deferido; o helper `receive()` o força com `SET CONSTRAINTS ALL IMMEDIATE`.
- Não substitui teste de interface em navegador nem em aparelho.
