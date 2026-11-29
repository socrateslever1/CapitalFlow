# Integração do Preview do CapitalFlow — Plano de Implementação

> **Para agentes de implementação:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recomendado) ou `superpowers:executing-plans` para executar este plano tarefa por tarefa. As etapas usam checkbox (`- [ ]`) para acompanhamento.

**Objetivo:** identificar o preview correto, recuperar as solicitações que ainda não chegaram à `main` e integrá-las seletivamente, preservando as correções financeiras, de segurança e de UX já publicadas.

**Arquitetura:** a integração será feita por evidência, não por merge integral de um branch. Primeiro será criada uma matriz de commits/PRs/arquivos contra a `main`; depois cada lacuna será implementada ou portada em unidades pequenas, com RPC transacional para operações financeiras e testes antes da integração. A `main` continua sendo a referência de produção até todos os gates passarem.

**Stack:** React, TypeScript, Vite, Supabase/PostgreSQL, migrations SQL, PGlite, Vitest/tsx, Node test runner e GitHub Actions.

**Especificação:** `Pasted text.txt`, `PRODUCT.md`, `docs/AGENT_EXECUTION_CONTRACT.md`, `docs/PLANO_CARTEIRA_PARIDADE.md` e `docs/CARTEIRA_CONTINUIDADE.md`.

## Restrições globais

- Toda operação financeira com múltiplas escritas deve ser uma única RPC transacional e idempotente com `request_id`.
- Não fazer merge integral de PR/branch sem comparar arquivos e ancestrais contra `main`.
- Não aplicar migration, alterar RPC, ledger, pagamento, estorno, RLS ou dados de produção sem autorização expressa do proprietário para o item.
- Preservar isolamento por usuário, valores em centavos, distinção entre saldo, limite, valor efetivado e projeção.
- Não usar dados reais em testes, documentação, commits ou fixtures.
- Toda alteração funcional deve atualizar `CHANGELOG.md`, `src/constants/changelog.ts` e `docs/CARTEIRA_CONTINUIDADE.md` no mesmo commit.
- Não declarar deploy, APK assinado, revisão independente ou validação física sem evidência correspondente.
- Executar, antes da entrega, `npm run test:quality`, `npm run test:wallet-visual-next`, testes relevantes e `git diff --check`.

## Foco de revisão

- Integração parcial: um commit do preview pode já estar representado por uma implementação mais nova; testar para não reintroduzir regressões.
- Falha entre contrato, parcelas e saída financeira: o sistema deve voltar integralmente ao estado anterior.
- Repetição e concorrência: a mesma solicitação não pode duplicar compra, parcela, débito, recebimento ou estorno.
- Limite bancário: referência observada, limite disponível e limite estimado devem permanecer semanticamente distintos.
- Acesso da Carteira: confirmar se a regra desejada é “todos os autenticados com isolamento por proprietário” ou “somente Master”; não escolher por inferência.

## Estado inicial comprovado

- `main` local e `origin/main`: `d5ffbfa`.
- O commit `b1b09e4` citado no relatório não está no clone nem é apontado por ref remoto.
- `a770edc` e `d5ffbfa` já contêm parte do fluxo de aporte.
- Não existe ref remoto com nome explícito `preview`; o branch correto precisa ser identificado pelo proprietário ou pela origem do preview.
- A criação de contrato ainda faz gravações separadas em `services/contracts.service.ts`.
- A suíte local `npm run test:financial` e `npm run test:wallet-visual-next` passou durante a análise; isso não prova os gates completos nem a produção.

> **Nota de preservação:** existem alterações locais não commitadas em `components/forms/LoanFormFinancialSection.tsx` e `components/forms/LoanFormFinancialSection.preview.tsx`. Elas pertencem ao usuário, não foram alteradas e devem ser incluídas na comparação do preview antes de qualquer integração.

## Matriz de escopo a fechar

| Origem do pedido | Estado na `main` | Resultado esperado |
|---|---|---|
| PR #146 — Carteira, faturas e categorias | Parcial, com código posterior | Portar apenas arquivos/comportamentos ainda ausentes |
| PR #144 — projeção do limite bancário | Lacunas apontadas | Corrigir referência temporal, projeção e sincronização |
| PR #140 — ajustes da Carteira | Parcial | Comparar UX e regras sem perder a implementação atual |
| PR #120 — recebimento integral/estorno | Equivalente possível | Validar invariantes e isolamento, sem duplicar fluxo |
| PR #86 — compromissos | Implementação mais nova | Usar a implementação atual como base |
| PR #87 — campos monetários | Parser centralizado existente | Verificar cobertura, sem reintroduzir parser antigo |
| PR #81 — seletor bancário/cofre | Implementação principal existente | Conferir apenas lacunas de UX/segurança |
| PR #80 — edição/exclusão de faturas | Parcial | Portar estados e operações faltantes com atomicidade |
| PR #79 — cartões acima do limite | Implementação principal existente | Confirmar visual e semântica de limite |
| PR #59 — Capital–Carteira | Parcialmente substituído | Comparar contra `a770edc` e RPC atual |
| PR #21 — concorrência | Arquivos ausentes segundo relatório | Recuperar testes determinísticos e de concorrência real |
| Pedido adicional do relatório | Commit `b1b09e4` não localizável | Recuperar patch antes de qualquer integração |

## Tarefas

### Tarefa 1: localizar o preview e congelar a linha de base

**Arquivos:**
- Consultar: refs Git remotos, PRs #21, #59, #79, #80, #81, #86, #87, #120, #140, #144 e #146.
- Preservar/consultar: `components/forms/LoanFormFinancialSection.tsx` e `components/forms/LoanFormFinancialSection.preview.tsx`.
- Criar: `docs/superpowers/evidence/2026-11-28-preview-inventory.md`.
- Não modificar código de produto.

**Interfaces:** produz a identificação do branch/commit de preview, o ancestral comum com `main`, a lista de commits candidatos e a matriz arquivo-a-arquivo.

- [ ] Confirmar o nome/URL do preview e registrar commit exato.
- [ ] Executar `git merge-base`, `git log --left-right` e `git diff --name-status` contra `main`.
- [ ] Classificar cada mudança como já integrada, substituída, ausente, conflitante ou não verificável.
- [ ] Associar cada item a um teste de aceite e a um risco de rollback.
- [ ] Registrar que nenhum merge ou migration foi feito nesta tarefa.

**Aceite:** qualquer agente consegue apontar, para cada pedido, o commit e os arquivos que serão portados ou a justificativa para não portá-los.

### Tarefa 2: recuperar o fluxo de aporte que falta

**Arquivos:**
- Consultar/modificar conforme a matriz: `components/modals/NewAporteModal.tsx`, `components/forms/CapitalAdvanceOriginFields.tsx`, `features/loans/hooks/useLoanForm.ts`, `services/contracts.service.ts`, `domain/finance/capitalAdvanceOrigins.ts`.
- Consultar: `supabase/migrations/20261128223029_wallet_routed_capital_advance_v1.sql` e `20261128223449_protect_wallet_advance_linked_movements.sql`.
- Testar: `tests/financial/capital-advance-origins.test.ts` e testes SQL transacionais correspondentes.

**Interfaces:** preservar `contractsService.addAporte`, `process_wallet_capital_advance_v1` e o retorno de origem/limite/saldo; não criar um segundo cálculo de aporte.

- [ ] Comparar o fluxo do preview com `a770edc` e `d5ffbfa`.
- [ ] Listar visualmente e funcionalmente cada solicitação de aporte ausente.
- [ ] Escrever testes falhando para cada lacuna confirmada: origem conta/cartão/fonte, custo do cartão, limite, saldo negativo, vínculo, estorno e idempotência.
- [ ] Implementar somente as lacunas, mantendo a RPC existente quando ela satisfizer o contrato.
- [ ] Bloquear qualquer alteração de RPC/migration até autorização expressa do proprietário.
- [ ] Validar desktop, 320–430 px e estados loading, vazio, erro e offline.

**Aceite:** o usuário consegue iniciar e concluir o aporte no fluxo solicitado; o contrato recebe o principal, a conta/cartão recebe o efeito correto, e nenhuma origem é debitada duas vezes.

### Tarefa 3: tornar a criação de contrato realmente atômica

**Arquivos:**
- Modificar: `services/contracts.service.ts` apenas para chamar uma operação canônica.
- Criar/modificar, com autorização: migration SQL para uma RPC de criação transacional de contrato.
- Testar: `tests/financial/contract-creation-errors.test.ts`, `tests/financial/card-funded-loan-wallet-charge.test.ts` e novo teste PGlite/Postgres de rollback e replay.

**Interfaces:** RPC com `p_request_id`, payload completo de contrato, parcelas e fontes; retorno deve indicar contrato, parcelas e efeitos financeiros criados/reexecutados.

- [ ] Modelar as escritas atuais e suas dependências sem alterar produção.
- [ ] Escrever testes para falha após contrato, após parcelas, após fonte, concorrência e replay.
- [ ] Implementar a RPC em uma transação, com travas de proprietário/fontes e idempotência.
- [ ] Remover do cliente a sequência de inserts financeiros independentes.
- [ ] Manter mensagens de erro sem declarar sucesso parcial como sucesso.

**Aceite:** qualquer falha reverte contrato, parcelas, saldo, compra no cartão e ledger; duas chamadas com o mesmo `request_id` produzem um único efeito.

### Tarefa 4: corrigir limite bancário, referência temporal e Realtime

**Arquivos:**
- Consultar/modificar: domínio da Carteira, hooks Realtime, componentes de cartões e visão geral.
- Criar/modificar, com autorização: migration para `available_observed_at` ou nome canônico confirmado após inspeção do schema remoto.
- Testar: `tests/architecture/wallet-module-hardening.test.mjs`, testes de projeção/limite e novo teste de reconexão.

**Interfaces:** snapshot de limite deve carregar valor, origem, data de observação e precisão; cálculos derivados não podem se apresentar como limite bancário real.

- [ ] Confirmar no banco remoto se a coluna está ausente e identificar a tabela correta.
- [ ] Portar sincronização Realtime apenas para a tabela correta de referências/fatos.
- [ ] Garantir cleanup de listeners, proteção contra duplicidade e refresh ao voltar ao app/rede.
- [ ] Reutilizar o cálculo projetado ao trocar de cartão.
- [ ] Cobrir referência antiga, referência nova, ausência de referência e reconexão.

**Aceite:** todas as telas mostram a mesma referência e distinguem “disponível bancário” de “estimado”; eventos repetidos não duplicam listeners nem valores.

### Tarefa 5: validar recebimentos, estornos, faturas e compromissos

**Arquivos:**
- Consultar: serviços de recebimento/estorno, `features/wallet/pages/WalletCardsPage.tsx`, modais de conta e fatura, módulos de compromissos.
- Testar: testes financeiros existentes e casos de pagamento integral, parcial, estorno, fatura fechada/paga e compromisso recorrente.

- [ ] Comparar PRs #120, #80, #86 e #140 contra as implementações atuais.
- [ ] Identificar qualquer fluxo cliente com duas escritas financeiras.
- [ ] Reusar RPCs canônicas atuais quando equivalentes.
- [ ] Criar RPC nova apenas se houver comportamento ausente e autorização explícita.
- [ ] Testar perfis cruzados, replay, falha de rede e rollback.

**Aceite:** recebimento integral conserva capital/juros/encargos; estorno é rastreável e idempotente; nenhuma fatura ou pagamento é apagado indevidamente.

### Tarefa 6: resolver a política de acesso da Carteira

**Arquivos:**
- Consultar: `supabase/migrations/20261119220000_open_personal_wallet_to_all_users.sql`, RLS das tabelas `personal_wallet_*`, `PRODUCT.md` e continuidade.
- Testar: matriz de acesso autenticado, Master, usuário comum e proprietário diferente.

- [ ] Registrar a decisão do proprietário sobre “todos os autenticados” versus “somente Master”.
- [ ] Se todos os autenticados: provar RLS por proprietário e manter a função atual.
- [ ] Se somente Master: criar plano separado de migration/RLS, com autorização própria e testes negativos.
- [ ] Não alterar `can_access_personal_wallet()` por inferência do relatório.

**Aceite:** a política escolhida está documentada, aplicada no servidor e coberta por testes de acesso permitido e negado.

### Tarefa 7: recuperar concorrência e testes do PR #21

**Arquivos:**
- Criar/portar: testes em `tests/financial/`, `tests/wallet/` ou `tests/db/` conforme a matriz da Tarefa 1.
- Modificar: `package.json` somente para incluir testes reais no gate.

- [ ] Recuperar os arquivos do PR #21 sem trazer fixtures reais.
- [ ] Cobrir duas requisições simultâneas, retry, falha de conexão, lock de fonte e conflito de idempotência.
- [ ] Executar contra PGlite para determinismo e, quando disponível, PostgreSQL real para concorrência.
- [ ] Registrar limitações quando o banco remoto ou CI não estiver disponível.

**Aceite:** os testes falham diante de duplicidade, saldo negativo indevido, estorno órfão ou mistura de proprietários.

### Tarefa 8: gates, revisão e integração seletiva

**Arquivos:**
- Atualizar no mesmo commit funcional: `CHANGELOG.md`, `src/constants/changelog.ts`, `docs/CARTEIRA_CONTINUIDADE.md`.
- Preencher, se houver PR: `.github/PULL_REQUEST_TEMPLATE.md`.

- [ ] Revisar o diff por agente/revisor independente, com parecer registrado.
- [ ] Executar testes direcionados, `npm run test:quality`, `npm run test:wallet-visual-next` e `git diff --check`.
- [ ] Conferir `npm audit` e os passos do CI que não estejam cobertos pelo `test:quality`.
- [ ] Integrar somente os commits aprovados, em ordem de dependência, sem force push.
- [ ] Conferir workflows, deploy Web, APK e assinatura separadamente; declarar apenas o que tiver evidência.
- [ ] Registrar rollback por unidade: revert do código e migration corretiva compatível, sem apagar histórico financeiro.

**Aceite:** a `main` contém somente o escopo aprovado, com testes reais, revisão independente, changelogs completos e pendências explicitamente registradas.

## Fora do escopo

- Merge integral de qualquer PR ou branch sem matriz de impacto.
- Alteração da regra Master sem decisão explícita.
- Migração ou limpeza de dados históricos sem autorização específica.
- Open Finance, widgets, NFC-e, metas, orçamento por categoria e outras funcionalidades não presentes no relatório.
- Declaração de release Android ou deploy Cloudflare sem confirmação externa.

## Sequência recomendada

1. Tarefa 1 — localizar e comparar o preview.
2. Tarefa 2 — fechar o aporte que realmente falta.
3. Tarefa 3 — resolver atomicidade de contrato.
4. Tarefa 4 — corrigir limite, referência e Realtime.
5. Tarefa 5 — validar fluxos financeiros adjacentes.
6. Tarefa 6 — decidir política de acesso.
7. Tarefa 7 — recuperar concorrência.
8. Tarefa 8 — gates, revisão e integração seletiva.

Cada tarefa deve terminar com seu próprio teste e revisão antes da seguinte. Nenhuma tarefa deste documento autoriza aplicação de migration ou alteração de dados de produção.
