# Etapa 5 — Rascunho financeiro do contrato
Base 5954b4cc78f3fa00dbc227236bf6e1a10c320f8e. Extração independente do PR de contatos/FAB.
- [x] Caracterizar sincronização TOTAL/INSTALLMENT/RATE e prévia de débito, repasse, absorção e isenção.
- [x] Extrair funções puras do LoanFormFinancialSection sem alterar fórmulas ou representação.
- [x] Reconectar useMemo e handlers mantendo dependências/JSX.
- [ ] Verificar testes completos e Codex.
- [ ] Integrar após aprovação.
Ruling: não harmonizar arredondamento e parsing legados nesta extração; discrepâncias são tema de alteração comportamental separada. Não tocar emissão, banco, saldo, interfaces ou outro PR.
RED estrutural: módulo ainda ausente na base; CI RED completa não executada.
Rollback: revert do merge; nenhum dado alterado.
