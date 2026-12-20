# Laboratório de regressão — fase 1

## Escopo

Recuperação seletiva da ideia de testes de navegador do PR #21, sem restaurar sua migration V3 ou código financeiro. A suíte existente de origens diretas já usa o motor V4 e contém concorrência e rollback reais; por isso é preferida ao harness antigo. Não há mudança em produto, RLS, saldos, schema, dependências do aplicativo, APK ou configurações administrativas.

## Execução

O workflow `Regression Lab` (patch pronto, aguarda escopo `workflow` do token para subir) rodará em PRs direcionados à main e manualmente; até lá os cenários rodam localmente. Não recebe credenciais de produção. O navegador usa preview local, bloqueia service workers, requisições externas e WebSockets e não realiza login real nem cadastro. Testa login, layout, cadastro sem envio e sessão de demonstração em desktop/mobile.

O job de banco tenta reconstruir o Supabase local a partir das migrations atuais e executa pgTAP e os três testes Python de regressão (contas a pagar, despesas de cartão, trilha jurídica), além da suíte existente de origem direta. Esta última usa TRUNCATE e commits de dados fictícios: no CI só é chamada em runner GitHub descartável após confirmar o container local e sua porta. Nunca rodar contra produção, túnel ou banco compartilhado.

## Critérios de promoção

- Os dois jobs precisam concluir com sucesso no mesmo SHA, além dos Quality Gates atuais.
- Se a reconstrução do banco falhar, tratar a divergência de migrations como bloqueio de homologação; não ignorar falhas nem aplicar migrations remotas por tentativa.
- Se os testes antigos falharem por mudança de regra, confrontar com PRODUCT.md e o comportamento efetivamente aprovado, sem enfraquecer asserções para obter verde.
- Confirmar revisão independente e adicionar estes checks ao ruleset somente após execução válida e análise de custo/tempo. O workflow é sempre acionado para PR (sem filtro de paths).
- Próxima fase: E2E autenticado com dois perfis fictícios e banco local, conciliação de valores entre telas e verificação antes da publicação Android/web. O navegador atual não valida operações financeiras ponta a ponta.
- Nenhuma publicação para produção nesta fase. A proteção administrativa continua pendente.

## Evidências e reversão

Base: ff52c8a6. Testes de CI, execução local completa e revisão independente: ainda não executados nesta preparação. Não declarar PASS sem evidência do SHA. O PR permanece sem merge enquanto houver falha ou validação pendente. Para reverter, descartar a branch/PR ou reverter exclusivamente este commit de infraestrutura; não requer rollback de banco ou dados.

## Fase 1.1 — cenário integrado pela API

Novo teste `tests/db/integration/test_wallet_http_lifecycle.py`: usa PostgREST local com JWT de dois usuários fictícios, argumentos nomeados iguais aos serviços, verifica conta 1000 → 800 → 500, cartão com limite 3000 → 2700 → 3000, pagamento, compra, fatura, repetição idempotente dos três eventos e ausência de acesso cruzado. Confere registros persistidos no PostgreSQL. Não usa contas reais, não testa o clique na interface nem a projeção de todas as telas. Executa apenas no runner GitHub descartável e recusa URLs e DSNs diferentes dos esperados; bloqueia proxies/redirecionamentos HTTP. O CI também aceita push na branch QA e evento ready_for_review para facilitar a execução inicial. As evidências permanecem pendentes até o job executar.

## Fase 1.2 — correção da infraestrutura após o primeiro CI

Execução 47238022700: build isolado PASS, browser bloqueado porque Ubuntu 26.04 não é suportado pelo Playwright 1.56.1; banco bloqueado na leitura da configuração pela CLI 2.81.3. Execução 47238775697: workflow inválido, sem jobs; revisão Codex em 3d172189 apontou a execução HTTP fora do step correto. Corrigido o YAML integralmente (sem duplicação), runner Ubuntu 24.04, DSN local no escopo do job, preparo de configuração temporária somente no runner e checagem do container antes de qualquer teste. O preparo adapta apenas opções incompatíveis e desabilita a semente inexistente; não altera migrations, RLS nem configuração versionada de produção. Edge runtime excluído do start porque o escopo atual é PostgREST/PG, não funções Edge.

Risco adicional identificado por inspeção: a migration inicial 20260222_campaign_bot_trigger.sql cria trigger sobre campaign_messages, tabela cuja definição precisa existir antes do replay; não foi localizado um baseline completo na árvore auditada. Uma falha nesse ponto exige baseline de schema sem dados e histórico reconciliado, não ignorar migrations ou fabricar tabelas. A primeira execução ainda não chegou ao replay. Novo CI e revisão pendentes. Nenhum merge, deploy de produção ou escrita financeira.

## Fase 1.3 — diagnóstico e atualização sobre main

Execução 47255789820: o seletor de cadastro era ambíguo (dois botões válidos, Criar Conta e Criar conta grátis). Agora há cenários independentes com nome acessível exato para ambos. Banco: replay falhou na migration 20260222_campaign_bot_trigger.sql por ausência de public.campaign_messages (42P01). Não simular tabela, desabilitar migrations ou usar banco de produção para maquiar o gate; requer baseline schema-only validado. CI e revisão ainda pendentes. A branch incorpora a main ab75fab sem alterar os seis arquivos de produto ou migrations; somente os seis arquivos do laboratório foram acrescentados à árvore atual.

## Fase 1.4 — guarda idempotente na migration 20260222 e medida do baseline ausente

A migration 20260222_campaign_bot_trigger.sql foi guardada com DO block que só cria/remove o trigger `trg_campaign_auto_reply` quando `public.campaign_messages` existe (`information_schema.tables`). Quando a tabela existe, o comportamento é idêntico ao original; quando não existe, a migration segue sem o trigger, que não pode existir sem a tabela. Bancos que já a aplicaram não são afetados (migration registrada como aplicada). A função do trigger e o GRANT continuam incondicionais. Validado localmente em Postgres descartável nos dois cenários: sem a tabela a migration passa; com a tabela o trigger é criado uma única vez, reaplicação idempotente, e insert de LEAD continua gerando a resposta BOT.

A guarda corrige o erro literal do CI (42P01 na migration [0]), mas NÃO faz o database-regression passar: o replay avança e falha na migration seguinte, 20260224_add_renegotiation_modes.sql, por ausência de `acordos_inadimplencia`. Medição local do replay completo (285 migrations, com papéis anon/authenticated/service_role, auth.uid() e shims de pgcrypto/uuid-ossp aproximando o `supabase start`): 252 migrations falham por objetos de baseline ausentes — nenhuma migration cria as tabelas centrais (`perfis`, `clientes`, `contratos`, `parcelas`, `acordos_inadimplencia`, `documentos_juridicos`, `notificacoes`, `whatsapp_queue`, `fontes`, `transacoes`, `personal_wallet_*`, `n8n_*`, `campaigns`, `campaign_leads`, `campaign_messages`) nem nenhuma view (`vw_*`, `v_captacao_inbox`) ou as funções `campaign_belongs_to_current_owner`/`campaign_owner_id`. Ou seja, o histórico de migrations não tem baseline: todo o schema pré-migrations foi criado fora do versionamento. As opções (b) reordenar o lab e (c) criar só a tabela da campanha foram descartadas — não há ordem que crie tabelas inexistentes no histórico, e criar só `campaign_messages` move a falha uma migration adiante. Para o job ficar verde falta uma das duas: (1) baseline schema-only validado, exportado do banco real por quem tem acesso (o lab não recebe credenciais de produção), aplicado antes do replay; ou (2) redesenho do job para o padrão de fixture autocontida já usado em `tests/fixtures/sql/` pelo Financial Candidate Validation. Nenhum merge enquanto o database-regression estiver vermelho.


## Consolidação 14/12/2026 (PR central de release)

O laboratório entrou na `main` pelo PR central de consolidação:
Playwright desktop/mobile roda em PR e push na main; o job de
banco fica **somente manual** (`workflow_dispatch`) até existir
baseline schema-only versionado, porque o replay completo falha
por objetos pré-migrations ausentes (medição na Fase 1.4 acima).
A guarda idempotente proposta para `20260222_campaign_bot_trigger.sql`
**não** foi aplicada ao arquivo da migration já registrada em
produção, para não criar divergência entre histórico e repositório;
ela deve entrar junto do baseline, com revisão própria.
Pendência explícita: exportar baseline schema-only do banco real
(sem dados), validar replay completo + pgTAP + ciclo HTTP e só
então promover `database-regression` a gate de PR.

## Baseline schema-only — procedimento pronto e bloqueio (20/12/2026)

### Bloqueio nomeado (verificado nesta data)

Não há acesso ao banco real do CapitalFlow nesta sessão: o conector
Supabase conectado lista **um único projeto, `CICOM`
(`eirfnjutpuxtfqanegqz`, sa-east-1, ACTIVE_HEALTHY)**; o projeto do
CapitalFlow (`hzchchbxkhryextaymkn`, ref pública no repositório) não
aparece. Sem esse acesso não existe baseline honesto: ele **não** deve
ser fabricado a partir das migrations (medição da Fase 1.4: 252 de 285
falhavam por objetos pré-migrations ausentes). Estado atual medido:
**301 arquivos** em `supabase/migrations/` (primeiro
`20260222_campaign_bot_trigger.sql`, último
`20261215030000_portal_list_contracts_agreement_per_contract.sql`),
contra 275 versões registradas relatadas; há ainda prefixo de versão
duplicado (`20261105190500`, dois arquivos). Nenhuma migration foi
reaplicada e nenhum dado histórico foi alterado nesta frente.

### Desenho correto (não é "dump + replay de tudo")

Um dump do schema **atual** de produção já contém o efeito de todas as
migrations aplicadas; reaplicar os 301 arquivos sobre ele falharia por
objetos duplicados. O baseline serve ao laboratório assim:

1. baseline schema-only do estado atual, versionado **fora** de
   `supabase/migrations/` (nunca deve rodar em produção via `db push`);
2. lista de versões já aplicadas em produção, semeada só no banco
   local descartável do lab;
3. `supabase migration up --local` aplica apenas o que não estiver
   registrado — ou seja, migrations futuras e qualquer arquivo antigo
   ainda não reconciliado (ver passo 4);
4. cada arquivo local sem registro correspondente é classificado com
   evidência, um a um: (a) aplicado manualmente com carimbo divergente
   (objeto conferido em produção) → entra na lista de aplicadas com a
   evidência anotada; (b) realmente não aplicado → deve rodar no lab e
   gera decisão separada do dono sobre aplicar em produção; (c)
   obsoleto/substituído → move para `supabase/migration_archive/` com
   nota. **Proibido** `migration repair` em massa ou marcar tudo como
   aplicado para obter verde.

### Procedimento exato para quem tem acesso (dono)

Pré-requisitos: Supabase CLI logada na conta dona do projeto ou a
connection string do banco (Dashboard → Connect). A senha/connection
string **nunca** vai para chat, commit ou log; usar variável de
ambiente local ou o cofre da CLI.

```bash
# 1) Conferir que é o projeto certo (ref pública do repo)
supabase projects list   # precisa listar hzchchbxkhryextaymkn (CapitalFlow)

# 2) Inventário somente-leitura (colar no SQL Editor do Dashboard ou psql)
#    select count(*) from supabase_migrations.schema_migrations;
#    select version from supabase_migrations.schema_migrations order by 1;
#    select extname, extversion from pg_extension order by 1;
#    select count(*) filter (where relkind='r') as tabelas,
#           count(*) filter (where relkind='v') as views
#      from pg_class c join pg_namespace n on n.oid=c.relnamespace
#     where n.nspname='public';
#    select count(*) from pg_policies where schemaname='public';
#    Guardar a saída das versões em supabase/baseline/applied_versions.txt
#    (só versões, nenhum dado).

# 3) Dump schema-only, sem dados (escolher UMA das vias)
supabase link --project-ref hzchchbxkhryextaymkn
supabase db dump --linked --schema public \
  -f supabase/baseline/baseline_schema_only.sql
#    ou, com pg_dump direto (DATABASE_URL só no ambiente local):
pg_dump "$DATABASE_URL" --schema-only --schema=public --no-owner \
  -f supabase/baseline/baseline_schema_only.sql
```

Notas do dump: só o schema `public` (o `supabase start` local já cria
`auth`/`storage` e os papéis `anon`/`authenticated`/`service_role`);
manter grants e policies (RLS faz parte do que o lab testa); extensões
usadas (ex.: `pgcrypto`) anotadas no inventário e criadas no lab se o
dump não as trouxer. Antes de commitar, revisar o arquivo: **zero**
`COPY`/`INSERT` de dados, nenhum segredo, nenhum dado pessoal em
comentários ou corpos de função; registrar no cabeçalho do arquivo
data, versão do Postgres, ref do projeto e contagem de migrations
registradas no momento do dump.

### Validação (local descartável, nunca produção)

```bash
supabase start
# aplicar o baseline no banco local (porta 54322 do config.toml)
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
  -v ON_ERROR_STOP=1 -f supabase/baseline/baseline_schema_only.sql
# semear as versões aplicadas SOMENTE no local
#   insert into supabase_migrations.schema_migrations(version)
#   select unnest(string_to_array(pg_read_file(...), E'\n')) ...;
#   (ou gerar os INSERTs a partir de applied_versions.txt)
supabase migration up --local   # só o não registrado deve rodar
```

Critérios de aceite: (i) baseline aplica limpo em banco local vazio;
(ii) `migration up` roda zero arquivos antigos já reconciliados e
qualquer arquivo que rodar é exatamente um classificado em (b);
(iii) contagens locais de tabelas/views/policies batem com o
inventário de produção; (iv) pgTAP + os três testes Python + ciclo
HTTP do lab passam no mesmo SHA; (v) revisão independente do diff do
baseline. Só então ligar o baseline no job `database-regression`
(hoje manual e ainda no patch de workflow aguardando escopo
`workflow` do token) e promovê-lo a gate de PR. Rollback: remover
`supabase/baseline/` e voltar o job a manual — produção nunca é
tocada por este procedimento (dump e inventário são somente-leitura;
`db push`/`migration repair` em produção estão fora dele).
