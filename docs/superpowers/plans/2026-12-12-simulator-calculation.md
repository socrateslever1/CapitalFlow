# Extração do cálculo do simulador

**Base:** e06fca75ca6b67a17fe782438ac0675d1d47ba9f, PR #158 integrado após Quality Gates e revisão Codex sem achados.
**Objetivo:** retirar o cálculo do componente React, preservar todos os ramos e validações, reconectar o painel a uma função tipada testável sem renderização.
**Escopo:** SimulatorPanel.tsx, calculateSimulatorQuote.ts e testes existentes. Sem alterações de fórmula, persistência, UI, Supabase, dependências ou emissão.
- [x] Mapear entradas e resultado, preservar o corpo original.
- [x] Acrescentar teste de caracterização de 45 dias, reversa, entradas inválidas e oito modalidades.
- [ ] Extrair função e reconectar useMemo.
- [ ] Verificar equivalência textual do corpo, testes, build e revisão externa.
- [ ] Integrar após aprovação dos gates, sem modificar main diretamente.
**Rollback:** revert do merge, sem dados ou migração.
**Decisão:** manter as dependências de useMemo existentes, inclusive skipWeekends, para evitar mudança de frequência de cálculo. Não corrigir regras de negócio durante esta extração.
