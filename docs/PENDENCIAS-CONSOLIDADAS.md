# Pendências consolidadas — reunidas no #147 a pedido do Sócrates (14/12/2026)

Entrega só conta quando está publicada E funcionando no aparelho. Commit, CI verde e PR mergeada não são entrega.

## Pedidos ainda não entregues

### InfinitePay individual
- [ ] Remover o fallback global de vez (decisão do Sócrates)
- [ ] Webhook automático sem expor URLs
- [ ] Teste real de recebimento caindo na conta certa do usuário

### Carteira e compromissos
- [ ] Validar no aparelho: editar/excluir dívida (migration 20261207043000 aplicada?)
- [ ] Validar estornos e pagamentos com fontes divididas no aparelho
- [ ] Conferir resumos financeiros por conta/cartão e consolidados no aparelho
- [ ] Importação inteligente de extrato por imagem com extrato real
- [ ] Cards de dívida mais baixos
- [ ] Alertas padronizados junto aos campos inválidos

### Integridade e homologação
- [ ] Regularizar migrations divergentes
- [ ] Laboratório de regressão (esta PR): decisão CAPITAL_SYNC + destravar push (`gh auth refresh -s workflow`) + baseline de replay das migrations
- [ ] Eliminar divergência entre acordo e contrato (quem investiga: a decidir)
- [ ] Tratar intenções de pagamento órfãs
- [ ] Auditoria completa das permissões privilegiadas
- [ ] Ambiente de homologação espelhando produção
- [ ] Roteiro de testes fim a fim executado e aprovado

### Inteligência artificial
- [ ] Conexão simplificada e individual com ChatGPT e Claude, testada nos dois
- [ ] QR Code com instruções para IA
- [ ] Plugin próprio do CapitalFlow
- [ ] Criar clientes/contratos pela IA (bloqueador: MCP de negócio é só-leitura; escrita precisa de aprovação no app)
- [ ] Agendar operações e consultas financeiras pela IA

### WhatsApp e CRM
- [ ] WhatsApp funcional por usuário
- [ ] CRM funcional de ponta a ponta
- [ ] Régua automática de cobrança pelo WhatsApp, com envio comprovado

### Android e notificações
- [ ] Notificações unificadas Web/Android/Supabase, zero duplicadas
- [ ] Notificação abrir direto a dívida correspondente (validar no aparelho)
- [ ] Atualizador automático validado no aparelho
- [ ] Botão Voltar fechar primeiro o card expandido (validar no aparelho)
- [ ] FCM completo
- [ ] Criptografia do cache local

## Travado esperando decisão ou verificação do Sócrates

- [ ] Revert cirúrgico do `130c066b` (money_direct sem aprovação, criar_contrato só com write, fronteira do MCP de negócio furada): pronto em branch local, revisado. Falta verificar no Supabase se as migrations 20261208180000 e 20261208200000 foram aplicadas em produção, revogar tokens money_direct existentes e decidir o merge. Enquanto isso, link novo de IA nasce com `money_direct`.
- [ ] Migration `20261212003000` (recebimentos de acordo com destino obrigatório, na main desde 12/12): aplicação em produção não verificada.
- [ ] Migration `20261213203500` (quitação negociada, na main desde 13/12): NÃO aplicada — editar "Quitar por" no app novo falha com erro genérico. Aplicar e verificar antes de publicar, ou manter a entrada desabilitada.
- [ ] P2 aberto na main: campo de observação do modal de recebimento sem limite de 500 caracteres; observação maior é rejeitada pelo backend com erro genérico.
- [ ] Fechar PRs redundantes: #165 (só vídeo, vermelha), #161 (mesma área da #163 já mergeada), #157 (núcleo já na main), #156 (conflitando; filtro "Em aberto" esconde vencidas).
- [ ] 943 commits fora da main em 145 branches (contagem de 13/12; só 49 nas PRs abertas): classificar o que já entrou por squash/commit direto e o que se perdeu; apagar as 36 branches já mergeadas.
- [ ] Remoção do guia de gastos da Visão Geral (9fdb2150) foi intencional?
- [ ] Congelamento de função nova (07/12) segue furado na prática: simulador, loja de módulos, branding/FAB, quitação negociada entraram sem liberação registrada.
