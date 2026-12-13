# Etapa 4 — Contatos e ações rápidas
Base 5954b4cc78f3fa00dbc227236bf6e1a10c320f8e, PR #160 aprovado e integrado.
Escopo: corrigir seleção de WhatsApp no contrato/cadastro, extrair FAB global de AppShell. Não alterar motor financeiro, banco, Carteira ou regras de navegação.
- [x] Identificar API web indisponível e handler de cadastro inexistente; adicionar guardas de arquitetura.
- [x] Implementar seletor nativo de um telefone com concessão temporária; fallback web/manual, normalização sem inventar dígitos, bloqueio de concorrência e descarte de retorno obsoleto.
- [x] Reconectar dois formulários e extrair FAB, preservar callbacks, contadores, restrições de visibilidade e posição.
- [ ] Quality Gates, Android e revisão independente; integrar somente após aprovação.
Ruling: não substituir automaticamente nome já preenchido nem vínculo de cliente; importar telefone escolhido. Web sem suporte mantém digitação manual. Não solicitar READ_CONTACTS.
Ruling: extrair FAB nesta etapa, em vez de iniciar uma alteração adicional de regras financeiras; formulário financeiro segue como próxima etapa.
RED: fronteiras ausentes na base, verificação estrutural direta; CI RED completa não executada.
Rollback: revert do merge; nenhuma mudança de schema/dados.

- Ajuste de segurança: escopo do seletor de cadastro inclui usuário, supervisor e rascunho; erro local ao campo WhatsApp, botão bloqueado durante seleção. Sem alteração de validações financeiras.

- Revisão Codex do SHA 7b04017: P1 de rastreabilidade (ausência dos dois changelogs). Regularizados retrospectivamente os commits funcionais e continuidade, sem atribuir versão Android não comprovada. Novo gate/revisão exigidos.
