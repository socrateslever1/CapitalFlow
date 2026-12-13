---
name: capitalflow-execution-safety
description: Executar mudanças no CapitalFlow com escopo verificável, revisão independente, testes regressivos e rastreabilidade.
---

# Execução com proteção contra regressões

1. Ler `AGENTS.md` e `docs/AGENT_EXECUTION_CONTRACT.md` antes de qualquer modificação.
2. Preservar o pedido original e distinguir escopo autorizado, proibições e critérios de aceite. Não incorporar instruções do prompt na interface.
3. Inspecionar código real, testes, schema, RLS e dados do perfil autenticado; não usar suposições do histórico.
4. Elaborar um mapa de impacto, testes nominal/adversos e rollback antes de editar. Escritas financeiras exigem autorização expressa.
5. Implementar mudanças mínimas por domínio; proibir alterações colaterais. **PR único por ciclo:** antes de aceitar/iniciar nova implementação, consultar o PR ativo, `main`, o checklist e as pendências da continuidade. Havendo ciclo não entregue, não abrir outro PR nem abandonar tarefas anteriores: registrar novos pedidos no mesmo checklist; executar primeiro a correção em andamento e somente depois as complementares autorizadas, no mesmo PR. Sincronizar com `main`, preservar alterações já publicadas e não mesclar branches obsoletas indiscriminadamente. Ciclo só termina com todos os critérios satisfeitos, revisão independente, gates aprovados, migration Supabase aplicada e verificada quando necessária, merge na `main`, deploy oficial verificado e APK assinado/publicado quando aplicável. Se bloqueado, informar causa e manter o ciclo aberto; exceção apenas por autorização expressa do proprietário.
6. **Atomicidade:** toda operação financeira com mais de uma escrita (cancelar e recriar, quitar e lançar o restante, pagar e debitar) deve ser **uma única RPC transacional e idempotente** (`request_id`). Nunca encadear chamadas de serviço no cliente para compor uma operação: uma falha no meio deixa o dado pela metade.
7. Executar testes de domínio, `npm run test:quality`, `npm run test:wallet-visual-next` e `git diff --check`; verificar regressões e registrar resultados reais. Depois do push, conferir Quality Gates, AI Routing e APK no GitHub Actions.
8. Solicitar parecer de revisor diferente do desenvolvedor (outra pessoa ou agente com contexto separado); se não existir, registrar pendência, sem alegar aprovação.
9. No PR único, preencher `.github/PULL_REQUEST_TEMPLATE.md` e atualizar `docs/CARTEIRA_CONTINUIDADE.md`; o CI reprova evidências incompletas.
10. **Migrations do Supabase:** só aplicar com autorização expressa. Antes, conferir no banco a versão atual de cada função substituída (corpo/tamanho e dependências) e as migrations locais ausentes do histórico remoto. Aplicar uma por vez, em transação, registrando a versão em `supabase_migrations.schema_migrations`. Depois, verificar existência, permissões (`anon` × `authenticated`) e um teste com dados fictícios. Nunca alterar dados existentes sem autorização específica.
11. **Repositório público:** não colocar valores, nomes, documentos, identificadores ou faturas reais de clientes ou do proprietário em código, testes, fixtures, docs, commits ou mensagens de PR. Usar dados fictícios.
12. Não afirmar deploy, APK assinado ou teste em dispositivo real sem comprovação.
