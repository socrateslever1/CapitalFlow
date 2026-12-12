# Etapa 3 — Emissão de contratos do simulador

Base: 42ee858513652ba0af378e4209a120928aa734c7, merge do PR #159 (Quality Gates 49040232899 aprovado; Codex sem achados no SHA 07a1bac).
Objetivo: separar a preparação do contrato da coordenação de persistência e da UI.
Escopo: SimulatorPanel, prepareSimulatorContract, useSimulatorContractIssuance, testes, documentação. Preservar fórmulas, UI, ordem de validações, confirmação de saldo negativo, mensagens, referência de tentativa e saveLoan. Não modificar banco, RLS, dependências ou fluxos externos.
- [x] Mapear fronteira e escrever testes.
- [x] Extrair preparação do payload e comparação do cronograma.
- [x] Extrair hook de emissão e reconectar painel.
- [ ] Verificar testes, Quality Gates e revisão Codex do SHA final.
- [ ] Integrar após validação.
Ruling: preservar idempotência restrita à montagem do painel; persistência de tentativas entre reinícios é mudança comportamental fora do escopo.
Registro RED: fronteira avaliada no código original: chamada useSimulatorContractIssuance ausente e persistência direta presente. Suíte RED CI ainda não executada.
Rollback: revert do merge, sem alteração de dados.
