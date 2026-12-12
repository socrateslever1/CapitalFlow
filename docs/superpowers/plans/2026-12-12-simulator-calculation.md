# Extração do cálculo do simulador

**Base:** e06fca75ca6b67a17fe782438ac0675d1d47ba9f, PR #158 integrado após Quality Gates e revisão Codex sem achados.
**Objetivo:** retirar o cálculo do componente React, preservar todos os ramos e validações, reconectar o painel a uma função tipada testável sem renderização.
**Escopo:** SimulatorPanel.tsx, calculateSimulatorQuote.ts e testes existentes. Sem alterações de fórmula, persistência, UI, Supabase, dependências ou emissão.
- [x] Mapear entradas e resultado, preservar o corpo original.
- [x] Acrescentar teste de caracterização de 45 dias, reversa, entradas inválidas e oito modalidades.
- [x] Extrair função e reconectar useMemo.
- [ ] Verificar equivalência textual do corpo, testes, build e revisão externa.
- [ ] Integrar após aprovação dos gates, sem modificar main diretamente.
**Rollback:** revert do merge, sem dados ou migração.
**Decisão:** manter as dependências de useMemo existentes, inclusive skipWeekends, para evitar mudança de frequência de cálculo. Não corrigir regras de negócio durante esta extração.

## Registro de execução
- PR #158 integrado em e06fca75: Quality Gates 49038607000 (quatro jobs aprovados) e Codex sem achados no SHA ab52cb9.
- PR #159: 675 → 558 linhas no painel; função extraída com 157 linhas. Comparação integral do corpo do cálculo e da seção de emissão/interface comprovou identidade textual.
- Run 49040043728: RED funcional não comprovado (jobs cancelados). Run 49040098860: gate documental reprovou porque a descrição do PR não explicitava revisão; descrição corrigida, guardas mantidos. Nova execução exigida antes do merge.
- Sem alteração de regra, schema, dados ou dependências. Revisão independente e validação integral permanecem obrigatórias.
