# Refatoração incremental do catálogo de origens

> Execução: Superpowers, tarefas pequenas, testes de caracterização, revisão independente antes de integrar.

**Objetivo:** eliminar a duplicação da leitura de contas, cartões e fontes entre o simulador e o formulário de empréstimo, sem alterar o contrato público dos componentes.

**Base:** 9eb479cfeda9c876cf35a8150cad7b9b8a5df7a2; Quality Gates e APK aprovados nesse SHA (runs 49033800045 e 49033800055).

**Escopo:** domínio puro de normalização, serviço de leitura compartilhado, hook de ciclo de vida, dois consumidores existentes, testes e documentação. Nenhum ajuste de UI, emissão, cálculo, saldo, RPC, RLS, migração ou dados. Android/web compartilham código.

## Tarefas
- [x] Inventariar dependências e preservar políticas atuais, inclusive discrepâncias legadas em linhas duplicadas.
- [x] Criar testes de caracterização em contract-funding-origin.test.ts e guarda arquitetural contra duplicação.
- [x] Extrair normalizeFundingCatalogRows e resolveMirroredAccountIds em domain/finance/fundingCatalog.ts.
- [x] Extrair loadContractFundingCatalog em features/loans/services/contractFundingCatalog.service.ts, mantendo as duas consultas e o isolamento por perfil existentes.
- [x] Extrair useContractFundingCatalog em features/loans/hooks/useContractFundingCatalog.ts, mantendo descarte de respostas obsoletas, refresh por eventos, estado de erro e limpeza de listeners.
- [x] Reconectar ambos os consumidores; preservar reset do simulador por perfil/tentativa, seleção padrão, filtros e lógica de emissão.
- [x] Atualizar guardas arquiteturais para a nova localização da consulta sem reduzir as verificações.
- [ ] Validar testes direcionados, npm run test:quality, npm run test:wallet-visual-next, build e revisão independente. Não integrar com evidência incompleta.

## Decisões
Políticas existentes de deduplicação serão preservadas explicitamente nesta extração; harmonizá-las é mudança de comportamento e fica fora desta etapa. Sem cache compartilhado entre perfis ou novas dependências. Falha na consulta de espelhos continua representada por null, não por conjunto vazio.

## Rollback
Reverter o commit de integração. Sem alteração no banco, não há rollback de schema ou dados.
