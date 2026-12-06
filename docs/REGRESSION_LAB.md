# Laboratório de regressão — fase 1

## Escopo

Recuperação seletiva da ideia de testes de navegador do PR #21, sem restaurar sua migration V3 ou código financeiro. A suíte existente de origens diretas já usa o motor V4 e contém concorrência e rollback reais; por isso é preferida ao harness antigo. Não há mudança em produto, RLS, saldos, schema, dependências do aplicativo, APK ou configurações administrativas.

## Execução

O workflow `Regression Lab` roda em PRs direcionados à main e manualmente. Não recebe credenciais de produção. O navegador usa preview local, bloqueia service workers, requisições externas e WebSockets e não realiza login real nem cadastro. Testa login, layout, cadastro sem envio e sessão de demonstração em desktop/mobile.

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
