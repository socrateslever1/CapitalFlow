# Conector de chat (MCP + OpenAPI) — conta pessoal

Edge Function `capitalflow-mcp` + RPC `integration_call`. É o conector que o
dono usa no Claude, ChatGPT e Gemini para operar a própria conta pessoal
(Carteira, clientes, contratos, recebimentos). Não confundir com o MCP V1
somente-leitura de `ai/mcp/` (ver `docs/MCP.md`), que é interno.

## Como cada assistente conecta

| Assistente | Caminho | Autenticação |
|---|---|---|
| Claude / ChatGPT (conectores MCP) | `…/functions/v1/capitalflow-mcp/<link>` | link pessoal `cfk_…` no caminho ou Bearer |
| GPT personalizado (Actions) | `…/openapi.json` + `POST …/tools/<nome>` | Bearer `cfk_…` |
| Gemini (Apps personalizados) | `…/functions/v1/capitalflow-mcp` (sem chave) | OAuth 2.1 + DCR + PKCE |

### Por que o Gemini não conectava

O Gemini só aceita MCP remoto (Streamable HTTP) com OAuth: ele descobre o
servidor de autorização (RFC 9728 `oauth-protected-resource` /
`WWW-Authenticate`, depois RFC 8414 `oauth-authorization-server`), registra-se
sozinho (DCR, RFC 7591) e faz authorization code com PKCE S256. O conector só
tinha o link `cfk_` no caminho/Bearer, que Claude e ChatGPT aceitam e o Gemini
não. Sem discovery/DCR/authorize/token, a conexão morria no cadastro.

### Fluxo OAuth implementado (migration `20261214180000`)

- Discovery sob o caminho da função (`/.well-known/oauth-protected-resource`,
  `/.well-known/oauth-authorization-server`, alias `openid-configuration`) e
  `401` com `WWW-Authenticate: Bearer resource_metadata="…"`.
  Limite da infra: a raiz do domínio `*.supabase.co` não é nossa, então os
  `.well-known` da raiz não existem; clientes que seguem o cabeçalho (o
  caminho da RFC 9728) encontram os metadados. Se algum cliente insistir na
  raiz, a saída é domínio próprio/proxy na frente da função.
- DCR aberto sem teto permanente (teto fixo viraria DoS do cadastro):
  limite de 20 registros/hora por origem (HMAC do IP com a service role
  key, calculado na Edge Function — SHA-256 puro de IPv4 seria reversível;
  sem IP, todo mundo cai no balde comum `sem-origem` com o mesmo limite),
  com contagem e insert serializados por travas consultivas de transação
  (global + por origem) para registros paralelos não furarem o limite nem
  o teto de 1000; cliente registrado sem uso (sem código nem token) expira em
  7 dias e, sob pressão (≥ 1000), saem os não usados mais antigos com mais
  de 1 hora. Cliente público (sem segredo), redirect URI https (http só
  loopback), igualdade exata conferida no authorize e no token. O
  `client_name` é declarado e não verificado: sanitizado no registro
  (sem controle/bidi, até 60 caracteres) e a página de consentimento avisa
  isso, mostrando o endereço de retorno para conferência.
- Consentimento: página própria onde o dono cola o link pessoal `cfk_`
  (ou a URL inteira do prompt — o link é extraído de dentro) e confirma os
  escopos. `money_direct` nunca vem pré-marcado, nem quando o cliente
  pede: dinheiro sem aprovação é o dono quem marca. O access token `cfo_` (1h) + refresh `cfr_` (90 dias,
  sem rotação, como pede o guia OAuth do Google) nascem com escopos
  **contidos** nos do link, auditados no mesmo `integration_tokens` e
  revogados junto com ele. Token existente não ganha poder novo; código de
  autorização é de uso único (5 min) e exige PKCE.
- Revogação: `POST /oauth/revoke` e revogar o link no app corta tudo.

## Escopos

`read` (consultar), `write` (criar/lançar/editar), `money` (dinheiro com
aprovação no app), `money_direct` (dinheiro direto), `report_admin`
(ocorrências ao Admin). Padrão da tela Conexões com IA:
`read + write + money_direct + report_admin`; padrão do consentimento
OAuth: `read + write + money + report_admin` (sem dinheiro direto
pré-marcado).

## Ferramentas (48)

Leitura: `resumo_carteira`, `listar_contas`, `listar_cartoes`,
`listar_contas_a_pagar`, `listar_recorrencias`, `listar_pendentes`,
`ultimos_lancamentos`, `extrato` (filtrado, com totais), `listar_categorias`,
`detalhar_fatura`, `proximos_vencimentos`, `simular_modalidades` (conta à
vista x cartão: fechamento, vencimento, limite, reserva),
`gerar_documento_carteira` (extrato/resumo mensal/contas a pagar em dados
estruturados + texto pt-BR + CSV `;`), `listar_clientes`,
`listar_fontes_capital`, `listar_contratos`, `detalhar_contrato`.

Escrita da Carteira: `registrar_despesa`, `registrar_receita`,
`criar_conta_a_pagar`, `editar_conta_a_pagar`, `cancelar_conta_a_pagar`,
`agendar_pagamento`, `cancelar_agendamento`,
`importar_lancamentos_fatura`, `desfazer_lancamento` (24h, desta conexão),
`editar_lancamento`, `excluir_lancamento`, `criar_conta`, `editar_conta`,
`arquivar_conta`, `criar_cartao`, `editar_cartao`, `arquivar_cartao`,
`criar_recorrencia`, `editar_recorrencia`, `ativar_pausar_recorrencia`,
`gerar_vencimentos_recorrencias`.

Operação pessoal (sem ampliação nesta frente): `criar_cliente`,
`atualizar_cliente`, `criar_contrato`. Dinheiro (`money` com aprovação no
app ou `money_direct`): `pagar_fatura`, `transferir`, `pagar_conta`,
`registrar_recebimento`, `efetivar_agendamento` (debita a conta) e
`ajustar_saldo_conta` (diferença vira lançamento de ajuste auditável) —
token só `read+write` é recusado nessas seis. `registrar_ocorrencia_admin`
reporta erro ao Admin.

Totais do extrato/documento sem dupla contagem: o gasto conta na compra
(conta ou cartão); pagamento de fatura é liquidação (sinal 0, fora de
`total_saidas`, somado em `total_pagamentos_fatura`); pagamento de conta a
pagar segue como saída. Documento truncado (lista parcial) traz
`truncado/exibidos/quantidade` e aviso explícito no texto e no CSV;
totais e categorias cobrem o filtro inteiro. CSV escapa formula injection
(célula começando com `= + - @` ganha apóstrofo).

Regras do servidor: destrutivo (`excluir_*`, `cancelar_*`, `arquivar_*`,
`ajustar_saldo_conta` e `editar_cartao` com `situacao=CANCELED`) exige
`confirmar=true`; toda escrita aceita `chave_idempotencia` (retry com a
mesma chave não duplica — nas criações de conta/cartão/cliente/conta a
pagar/recorrência o resultado original fica em `integration_idempotency`,
escopado ao token, e o replay o devolve com `replay_idempotente=true`;
mesma chave com argumentos diferentes é erro); teto de 60
chamadas/min e 300 escritas/24h por conexão; auditoria em `integration_audit`;
annotations MCP fiéis (`readOnlyHint`/`destructiveHint`/`idempotentHint`) e
`structuredContent` em toda resposta. As `instructions` do `initialize`
ensinam a IA a consultar antes, escolher a melhor modalidade com a simulação,
não duplicar, conferir saldo antes/depois e entregar documentos.

Fora de escopo, de propósito: PDF gerado no servidor (texto+CSV cobrem a
entrega; PDF exigiria biblioteca na Edge Function), situação inicial de
cartão com fatura/parcelas existentes (fluxo do app), categorias como tabela
própria (categoria é texto; `listar_categorias` reaproveita as usadas),
metas financeiras (não existem na Carteira hoje) e cliente OAuth
confidencial do Gemini Enterprise (o app do Gemini usa DCR público + PKCE).

## Publicação (ordem obrigatória, com ok do dono)

1. Revisão independente desta PR.
2. Aplicar a migration `20261214180000` em produção e verificar objetos.
3. Deploy da Edge Function `capitalflow-mcp`.
4. Merge e validação no aparelho; testar o cadastro no Gemini (Apps
   personalizados) com o endereço sem chave e autorizar colando o link.

Rollback: revert do código; tabelas OAuth são aditivas e podem ficar inertes.
Sem a migration, a função nova quebra nas rotas OAuth e nas ferramentas
novas — por isso migration antes do deploy.
