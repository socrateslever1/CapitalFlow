# Integração do CapitalFlow com Claude e ChatGPT

Permite lançar e consultar a Carteira conversando. Status (04/12/2026): migration aplicada e registrada em produção; função `capitalflow-mcp` **publicada** (conferida: OpenAPI 200,
sem link 401, link falso recusado pelo banco nas vias MCP e REST); chave `CHAT_INTEGRATION_ENABLED = true`.
Falta o primeiro teste real com um link e o Claude/ChatGPT.

## Arquitetura
- **Banco** (`supabase/migrations/20261203000100_chat_integration_tokens_and_tools.sql`): tabelas `integration_tokens` (só o hash SHA-256 do link),
  `integration_audit` e `integration_pending_actions`; funções `create_integration_token`, `revoke_integration_token`, `integration_decide`
  (sessão da pessoa) e `integration_call` (somente `service_role`). Reaproveita as RPCs existentes da Carteira (idempotentes e transacionais).
- **Função de borda** (`supabase/functions/capitalflow-mcp`): fala MCP (JSON-RPC por HTTP) e OpenAPI (GPTs personalizados). Sem JWT do Supabase
  (`verify_jwt = false` só nela); a autenticação é o link pessoal `cfk_…`, validado no banco. Não registra links nem argumentos.
- **App**: `features/wallet/pages/WalletIntegrationsPage.tsx` (criar/revogar link, aprovar pedidos, atividade) e entrada em Perfil → Interface.

## Ferramentas
Consulta: `resumo_carteira`, `listar_contas`, `listar_cartoes`, `listar_contas_a_pagar`, `ultimos_lancamentos`.
Lançar: `registrar_despesa` (conta = saída da conta; cartão = compra na fatura, com parcelas), `registrar_receita`, `desfazer_lancamento`
(só o que o próprio link criou nas últimas 24 h). Dinheiro (**exige aprovação no app**): `pagar_fatura`, `transferir`, `pagar_conta`.

## Segurança
Link com 244 bits, mostrado uma vez, revogável, expira em 1 ano, até 10 ativos por pessoa; permissões por link (consultar, lançar, pagar);
60 chamadas/minuto e 200 lançamentos/dia por link; dinheiro só se move após aprovação da própria pessoa (15 min); tudo auditado.
**Limites:** o link vai na URL (aparece em logs de acesso do Supabase); trate como senha. Repetições idênticas em 2 minutos não duplicam.
Texto malicioso lido pelo assistente pode induzir lançamentos pequenos e desfazíveis, mas não pagamentos sem aprovação.

## Para ligar (precisa de autorização do dono)
1. (feito) Migration `20261203000100` aplicada em produção e registrada em `schema_migrations`.
2. Publicar a função: `supabase functions deploy capitalflow-mcp --no-verify-jwt` (ou pelo painel).
3. Trocar `CHAT_INTEGRATION_ENABLED` para `true` e publicar o app.
4. Conferir com um link de teste: `tools/list`, uma despesa pequena e `desfazer_lancamento`.

## Regra de segurança
O chat age **somente sobre o usuário dono do link**. Nenhuma ferramenta aceita usuário/perfil como argumento; toda leitura filtra por `v_tok.owner_user_id`;
as escritas rodam com a identidade do dono; a aprovação só vale para o dono do pedido; ids de outros usuários são recusados
(teste `nunca mexe em outro usuário`, que ataca com ids alheios em todas as ferramentas, e contrato em `tests/integrations/chat-connector.test.ts`).

## Testes
`npm run test:chat-integration` (protocolo e contratos) e `python3 tests/db/integration/test_chat_integration.py` (18 cenários em PostgreSQL local).
