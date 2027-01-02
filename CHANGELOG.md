# Changelog

## 02/01/2027 — Layout bagunça: calculadora flutuante, grade simétrica, Arquivar na grade (3.7.40)
- Cinco prints do proprietário 02/01/2027, causas provadas no código e reproduzidas com componentes reais: (1) operadores do `FinancialCalculatorInput` em `flex flex-wrap` inline sob o campo — em coluna estreita quebravam em 3 linhas com ")" órfão e empurravam o campo vizinho (Total no cartão); (2) em campo largo quebravam 4+3 com vão na última linha e a alça ± encostava na borda; (3) resumo do custo no cartão com dois parágrafos densos; (4) grade de ações `auto-fit minmax(8.5rem)` deixava Renegociar sozinho em meia largura com vão (e com fonte 130/200% virava uma coluna); (5) Arquivar em faixa de largura total sob o botão flutuante. Correção sem remover conteúdo: operadores viram painel flutuante (portal, `fixed`, uma linha de 7, posição presa à viewport — nunca estoura direita/baixo, vira para cima perto do rodapé, Esc fecha, alvo 44px em px para a fonte 200% não inflar) e não empurram mais nada; alça ± afastada da borda (32×36px); grade de ações simétrica por quantidade real (`flex-wrap` + `flex-1` com base em %: 1 inteiro, 2 metades, 3 = 2+1 inteiro, 4 = 2×2) com Arquivar/Restaurar/Excluir na mesma grade, sem faixa total; resumo vira lista com divisórias e respiro, mesmos textos; varredura da mesma classe corrigiu ações rápidas do contrato (5 botões), grade do grupo de cliente (7) e ações da parcela sem Pix (coluna vazia). Travas em `tests/architecture/layout-bagunca.test.mjs` (no `test:architecture`) e `ledger-presentation` atualizado para o novo contrato do Arquivar. Visual com componentes reais e dados fictícios 360/393/412px, fonte 100/130/200%: overflow horizontal 0, operadores sempre 1 linha, ações sempre fechando a largura. SimpleCapital sem equivalente (calculadora já é teclado fixo embaixo em grade 4 colunas sem órfão; não há grade Novo aporte/Editar/Renegociar/Arquivar nem faixa sob FAB) — frente só do CapitalFlow, sem publicar o SC. Sem migration/RPC/dado alterado; homologação no aparelho pendente; rollback por revert.

## 02/01/2027 — Seletor de fatura: Fechada só após o fechamento (3.7.39)
- Ocorrência do proprietário 02/01/2027 (fatura de janeiro paga/baixada e fora do seletor, coerente; fevereiro e março com parcelas legítimas em competências distintas). Causa provada no código: `getInvoiceSelectorOptions` rotulava a fatura a pagar de "Fechada" sem conferir `payableState` (só distinguia OVERDUE) e o chamador passava como mês aberto o próximo ciclo com saldo quando o mês das compras de hoje não era posterior ao atual — fevereiro aberta virava "Fechada" e março era promovido a "Atual (aberta)" um mês cedo. Correção: "Fechada"/"Vencida" só com estado CLOSED/OVERDUE (depois do fechamento, antes do pagamento); sem fechada pendente o seletor mostra só "Atual (aberta)" no mês que recebe as compras de hoje e os ciclos futuros seguem em Próximas faturas/Todas; grade do seletor sem coluna vazia com uma opção. Invariantes travadas em `tests/architecture/invoice-selector.test.ts` (8 testes: regressão, varredura de estados × meses — uma fatura por competência, sem duplicar — e cenário completo posição/estado/mês da compra, inclusive a virada no dia do fechamento). Paridade SimpleCapital 1.5.70 (chip Fechada só quando existe fechada pendente; fronteira do dia do fechamento igualada). Nenhum lançamento, cadastro ou dado alterado; dia de fechamento do cartão não ajustado nesta frente. Sem migration/RPC; homologação no aparelho pendente; rollback por revert.

## 02/01/2027 — Notificações dispensáveis no sino (deslize, X, limpar todas)
- Pedido do proprietário 02/01/2027 (print da folha de notificações com parcelas vencidas presas: "Coloque um deslizar para cancelar, um x, sei lá. As notificações ficam presas aí"). Estado anterior provado no código: já havia deslize só para a esquerda com limiar de 95px, lixeira pequena de 28px sem X e limpar só por ícone; e o recibo local de dispensa de tipos legados (`parcela_<id>` etc.) expirava em 48h (`LEGACY_READ_MS` em `utils/notificationLifecycle.ts`), trazendo a dispensada de volta sem fato novo quando a linha do servidor não era confirmada. Correção: deslize para os dois lados (limiar 72px ou gesto rápido, fundo "Dispensar" dos dois lados, `dragDirectionLock` + `touch-pan-y` mantêm a rolagem vertical), X de 40px por item, "Limpar todas" com texto, dica no rodapé e recibo de dispensa de 7 dias para todos os tipos (igual à janela de lidas do servidor) — volta só com fato novo (marco seguinte/outra fatura/outro item, chave diferente). Dispensar só remove do sino e marca lida; nenhum dado apagado, nenhuma baixa; toque continua abrindo o item. Título "Alertas" não some mais com fonte grande (contador some abaixo de 400px). Testes: trava em `tests/architecture/notification-bell-portal.test.mjs`, regressão de retenção em `tests/wallet/notification-lifecycle.test.ts`, auditoria visual com componente real e dados fictícios 360/393/412px + fonte 1,3x (overflow 0; X, deslize, limpar todas e toque provados no navegador). Paridade SimpleCapital 1.5.69. Sem migration/RPC; homologação no aparelho pendente; rollback por revert.

## 02/01/2027 — Realtime no app inteiro: Carteira + negócio, reconexão automática
- Autorização do proprietário 02/01/2027 (frente realtime completa e publicada). Causas provadas: (1) o canal só montava dentro da Carteira (`useWalletRealtime` no `WalletModule`) — fora dela, mudança via conector de IA/outro aparelho só com atualização manual; (2) `CHANNEL_ERROR`/`TIMED_OUT`/`CLOSED` só mudavam o status, o canal nunca reabria; (3) clientes, contratos, acordos_inadimplencia e acordo_parcelas não estavam na publicação `supabase_realtime` (conferido ao vivo em 02/01/2027; parcelas e as 14 da Carteira já estavam) — assinatura aceita, evento nunca entregue. Correção: canal único no App (`hooks/useAppRealtime.ts` + política em `hooks/appRealtimePolicy.ts`) observando as 14 tabelas da Carteira (filtro pelo usuário autenticado) e as 5 do negócio (filtro owner_id/profile_id do perfil dono), em todas as telas; queda reabre com espera crescente (2s→30s), pull dos dois lados ao reconectar e ao voltar do segundo plano; leitura do negócio agrupada (600ms) com trailing (evento durante a leitura agenda uma a mais) e substituindo o estado — sem polling e sem duplicar lançamento. Migration `20270102150000_realtime_negocio_publicacao.sql` (publica as 4 tabelas + REPLICA IDENTITY FULL para o DELETE filtrado chegar; RLS intacta) aplicada e conferida antes/depois em 02/01/2027. Sonda descartável provou o pipeline (join + INSERT entregue com filtro) e foi removida. Testes: política/backoff (`tests/wallet/app-realtime-policy.test.ts`), travas de arquitetura atualizadas para o canal no App; paridade SimpleCapital 1.5.68 (erro de join/phx_error/heartbeat morto reabrem com backoff e pull). Homologação no aparelho pendente; rollback por revert (migration é aditiva).

## 30/12/2026 — Tela centrada: desfeita a calha direita que recuava o conteúdo
- Pedido do proprietário 30/12/2026 18:20 Manaus (print Contratos: "a tela ta recuada pra esquerda? Desfaça isso"). Causa provada: commit 1af0ee3 (reteste full) trocou o padding simétrico do contêiner principal em `layout/AppShell.tsx` por `pl-3 pr-[44px]` ("calha direita mobile" para o FAB não cobrir conteúdo), deslocando toda a tela para a esquerda com vão e vazamento visual na lateral direita. Desfeito: volta `px-3 sm:px-6 lg:px-8` simétrico; FAB recolhido que some ao rolar e respiro inferior seguem como estavam, nenhum conteúdo removido. Varredura: nenhuma outra calha assimétrica `pr-[Npx]` no app; SimpleCapital sem equivalente. Travado em `tests/architecture/reteste-full-28dez.test.mjs`. Sem migration/RPC/dado real; homologação no aparelho pendente; rollback por revert.

## 30/12/2026 — Conector de IA sem chave no prompt/chat, trocar chave e validade de 90 dias
- Pedido do proprietário 30/12/2026 ("Então como corrigir esse conector?"). (1) Instruções prontas (`buildAssistantPrompt`) não levam mais a chave nem no corpo nem na URL: só o endereço limpo (`cleanConnectorUrl`, único endereço gerado; `connectorUrl(secret)` removido) + instrução de colar a chave só no campo de autenticação/Bearer da tela de conexão, com aviso de que colar em chat expõe no histórico; por defesa, chave grudada em endereço antigo é removida do texto. Tela separa "Copiar instruções (sem chave)" e "Copiar chave" (campo mascarado até revelar). Servidor segue aceitando Bearer; aceitação da chave no caminho mantida só como legado documentado em `protocol.ts` para não quebrar conexões antigas já configuradas (remover quebraria quem configurou pelo endereço antigo e o consentimento do Gemini que aceita a URL antiga) — nenhuma URL nova leva chave. Textos do Gemini passam de "link pessoal" para "chave no consentimento, nunca no chat". (2) `money_direct` segue nunca pré-marcado e, ao marcar manualmente, aviso de risco antes de gerar (dinheiro sem aprovação; chave vazada movimenta), travado em teste. (3) Migration `20261230130000_integration_token_90d_e_trocar_chave.sql`: default de `expires_at` 365→90 dias (existentes intactos; `create_integration_token` insere sem `expires_at`, mesma assinatura, frontend atual não quebra) + RPC transacional `rotate_integration_token` ("Trocar chave": mesmo nome/permissões, invalida a anterior, rejeita pendentes e corta OAuth dela). **Migration NÃO aplicada** (Supabase do CapitalFlow fora de alcance nesta sessão): arquivo + SQL prontos; até aplicar, a tela usa criar+revogar com aviso visível se a revogação falhar, e a validade nova de 90 dias só vale depois de aplicar. Validada em PGlite local com schema fictício (troca revoga a antiga e nasce 90 dias, pendente rejeitada, OAuth cortado, padrão 90, rotacionar revogada recusado). (4) Cada conexão mostra a última chamada (ferramenta + ok/recusada + data) do audit já carregado (limite subiu para 100). Testes: `test:chat-integration` 20/20 + atividade 3/3 (script agora inclui o arquivo de atividade), `tsc -b` limpo; auditoria visual com dados fictícios 360/393/412px + fonte grande fora do repo. Rollback por revert (migration, se um dia aplicada, reverter default/RPC é aditivo).

## 30/12/2026 — Fatura fechada não paga acompanha edição do cartão (prevenção)
- Ocorrência admin 72c5e553 (proprietário, 30/12/2026): editar vence_dia depois do fechamento não mudava o vencimento da fatura fechada não paga — o gatilho gravava a regra nova valendo só da fatura aberta. Causa reproduzida em Postgres de memória com a migration real (fecha 28, vence 5, edição dia 30: fatura do mês seguinte ficava no dia 5). Migration `20261230120000_wallet_cycle_rule_closed_unpaid.sql`: nova `private.wallet_card_rule_effective_month` — a regra passa a valer da fatura fechada não paga e não vencida; fatura paga ou já vencida é histórico e não muda; sem fechada pendente, vale da aberta como antes. Nenhum lançamento/parcela/pagamento/saldo alterado e nenhum dado atual corrigido (pedido expresso: só prevenção). Regressão em `tests/wallet/wallet-card-cycle-rules.test.ts` (12 testes: fechada não paga acompanha, paga não acompanha, vencida não muda, antes do fechamento vale da aberta); paridade SimpleCapital 1.5.66 (resolvedor espelhado lê a regra vigente da fatura fechada, histórico intacto, suíte 59). Migration precisa ser aplicada no Supabase de produção pelo proprietário (conector sem acesso ao projeto); até lá a prevenção não está ativa em produção. Rollback por revert + reaplicar a função anterior do gatilho.

## 29/12/2026 — Diálogos em português (paridade SC 1.5.64) + oito restantes do reteste full
- Pedido do proprietário 29/12/2026 00:47 Manaus, clone reteste-full-28dez/cf, a partir de `RELATORIO-RETESTE-FULL-28DEZ.md`. (1) Diálogos: `serverErrorMessage` em `i18n/index.ts` (mesmos casos conhecidos do `sbErrorMessage` do SimpleCapital 1.5.64 — senha fraca, e-mail inválido, cadastro fechado, recurso indisponível etc.; português da RPC passa como veio; inglês desconhecido vira a reserva da tela; objeto de erro do Supabase tratado) aplicado aos pontos de diálogo/aviso/campo que exibiam `.message` cru; outros idiomas intactos. (2) Navegar fecha modal/folha aberto e o menu não abre sobre modal — Novo Contrato não fica órfão atrás de Jurídico/Simulador. (3) Devedor novo: sugestão sem resultado vira dica inline (não cobre telefone/CPF), fecha ao sair do nome/Escape, atualizações funcionais preservam telefone/CPF digitados. (4) Mês em português: `MonthSelectPt` compartilhado substitui todo campo de mês nativo (Extrato "dezembro de 2026" mesmo com navegador em inglês; idem fatura/recorrência/importação). (5) Juros previstos ao vivo: rascunho de principal/juros alimenta a prévia sem esperar sair do campo. (6) FAB "+" recolhido menor na borda, some ao rolar e calha direita no conteúdo mobile — nada sob ele. (7) Card mostra nome completo (nome do meio não some; título completo no tooltip). (8) Cabeçalho em px fixo: fonte 200% não quebra em 2 linhas (61px medido). (9) Principal do contrato/simulador/juros em R$ em inteiro, paridade SimpleCapital: digitar 1000 = R$ 1.000,00. Travado em `tests/architecture/reteste-full-28dez.test.mjs` (no `test:architecture`) + casos em `tests/i18n/no-english-ui.test.ts`. Auditoria visual demo 360/393/412px + fonte 130%/200%, overflow 0, prints antes (prints-reteste-28dez) e depois fora do repo. Sem migration/RPC/dado real; nenhuma fatura baixada; homologação no aparelho pendente; rollback por revert.

## 28/12/2026 — Fila de simplicidade: direção reconhecida sem alternador, uma interrupção ao abrir
- Pedido do proprietário 28/12/2026 ("Decida"), paridade de regra com o SimpleCapital 1.5.63. (1) Conferência: tipo específico do aviso (Pix recebido, Compra, Boleto pago, fatura) dispensa o alternador Pagamento/Recebimento; trocar pelo caminho discreto ("Não é pagamento? Registrar como recebimento" e vice-versa), preservando modo de pagamento/conta/categoria. Tipo genérico (OTHER_IN/OTHER_OUT) ou fila antiga sem tipo mantém o alternador. (4) Categoria já estava em paridade: provável pré-selecionada, sem pista cai em Outros/Outras receitas, sem travar gravação — travado em teste. (5) Ao abrir, no máximo uma interrupção: janela de decisão dá prioridade às sugestões novas; se abrirem, o alerta de lembrete vencido não empilha (espera sem marcar alertado, fica no FAB/sino até a próxima abertura); se o lembrete subir primeiro, as sugestões esperam no radar. Retorno ao app é nova abertura. Testes de domínio (reconhecimento + interrupção) e travas em `conferencia-limpa`, no `test:bank-notifications`. Harness com componente real e dados fictícios 360/393/412px + fonte 1.3x/2x, overflow 0, prints antes/depois fora do repo. Sem migration/RPC/dado real; nenhuma baixa real; homologação no aparelho pendente; rollback por revert.

## 28/12/2026 — Maturação do SimpleCapital no CapitalFlow (defeitos do teste no navegador)
- Pedido do proprietário 28/12/2026 ("Corrige, preciso da maturação do SC no Cf"), a partir de `RELATORIO-NAVEGADOR.md` (teste demo 393/360/fonte 130%). Correções: (1) Carteira no demo vira estado vazio explicado sem chamar servidor e erro de acesso é sanitizado em pt-BR (nunca `Auth session missing!`); (2) FAB de atalhos recolhido por padrão, recolhe ao rolar e respiro de rolagem maior (`pb-40` mobile); (3) barra inferior com as 6 abas cabendo (`flex-1`, sem rolagem horizontal, grip pequeno no canto sem cobrir aba, rótulo truncado sem marquee); (4) Novo Contrato com `noValidate` + validação própria em pt-BR já existente, placeholder curto com dica abaixo; (5) demo não inventa CPF/telefone/códigos de zeros (códigos do rascunho preservados, documento só de zeros lê como não informado), botão de edição "Salvar alterações", códigos vazios "Gerado ao salvar"; (6) `SYSTEM_VERSION` sincronizada ao topo do histórico (3.7.31) e chave única no histórico; confirmações nomeiam o item centralmente em `openConfirmation`; Clientes vazio/busca sem resultado explicados com limpar busca; Chat no demo não consulta servidor e vazio explicado; Simulador usa `FinancialCalculatorInput` com `centsEntry`, mesmo padrão do contrato; Escape do Modal compartilhado conferido; Promissória com acento; nome da fonte quebra linha sem marquee, editável na edição (persistido demo/offline/online) e exclusão fecha edição órfã; Criar Conta/Recuperar entram no histórico e Voltar retorna ao login. Padrão travado em `tests/architecture/maturacao-sc.test.mjs` (no `test:architecture`). Sem migration/RPC/dado real; nenhuma fatura baixada; homologação no aparelho pendente; rollback por revert.

## 28/12/2026 — Cliente reconhecido, sem alternador Cliente/Entrada comum
- Pedido do proprietário 28/12/2026 00:31 Manaus ("Se ja reconheceu qual a necessidade de um botao aleatório?"), em paridade com o SimpleCapital. Na conferência de recebimento, quando o nome de quem mandou reconhece um único cliente, a tela abre direto como entrada de cliente, sem mostrar o alternador Cliente CapitalFlow/Entrada comum. Trocar para entrada comum continua possível pelo caminho discreto dentro do Trocar ("Não é pagamento de cliente? Registrar como entrada comum"); ao trocar, o alternador volta para poder retornar. Sem reconhecimento ou com nome ambíguo, o alternador aparece como antes. Reconhecimento que chega depois da abertura (clientes carregando) também abre em Cliente, sem desfazer escolha manual. Teste novo em `conferencia-limpa` (no `test:bank-notifications`); harness com componentes reais e dados fictícios em 360/393/412px (antes/depois fora do repo, overflow 0). Sem migration/RPC/dado real; nenhuma baixa real; homologação no aparelho pendente; rollback por revert.

## 27/12/2026 — Conferência limpa: sem "folha", sem textos vermelhos, cliente recolhido
- Pedidos do proprietário 27/12/2026 21:36–21:38 Manaus (prints da conferência de recebimento: "Coloque outro nome, folha não. E olhe nas imagens, esses textos vermelhos, n quero isso. Fora que os clientes assim tbm n, consumindo espaço. Mude isso" + "Essas informações nem precisa"), em paridade com o SimpleCapital 1.5.58. Configuração "Folha automática..." vira "Avisos ao abrir o app" (dica mantém "Possíveis gastos e ganhos"); textos visíveis de Atualizações sem "folha" (tela/janela). Conferência (`BankNoticeReview`/`QuickIncomeModal`): removidos por completo, nem em tom discreto, linha de reconhecimento/origem (instituição/conta/cartão, "N contas desse banco — escolha a certa", "conta não identificada", provável, conta×cartão a conferir, parcela ambígua), banner de veredito de duplicidade na conferência (segue na lista do radar/histórico), motivo da classificação de fatura (inclusive aviso de fatura), banners "Quem mandou/cliente sugerido/mais de um cliente/nenhum cliente" e "Contrato sugerido pelo valor". Sugestões seguem pré-selecionadas e corrigíveis (conta/cartão do banco, candidatas primeiro, cliente pelo pagador, contrato pelo valor, categoria provável); erro real/bloqueio continua (valor maior que a fatura, campo faltando destacado, resumo no rodapé, parcela ambígua exige escolha do sentido e confirmação da parcela atual, botão de confirmar parcela em tom neutro). Cliente: grade/candidatos abertos e seletor genérico saem; só o sugerido/escolhido numa linha com selo Sugerido + Trocar abrindo busca/lista recolhida (candidatos ambíguos primeiro, escolher fecha, busca sem resultado avisa); sem sugerido, "Nenhum cliente escolhido" + Escolher com a mesma busca. Contas seguem nos chips compactos aprovados. Teste novo `conferencia-limpa` no `test:bank-notifications` + expectativas de `android-bank-notifications`/`bank-notice-review-sheet` atualizadas sem enfraquecer; harness com componentes reais e dados fictícios em 360/393/412px (antes/depois fora do repo, overflow 0). Sem migration/RPC/dado real; nenhuma baixa real; homologação no aparelho pendente; rollback por revert.

## 27/12/2026 — Chip de conta compacto: nome em cima, valor embaixo
- Pedido do proprietário 27/12/2026 18:29 Manaus (print do chip com nome e valor lado a lado: "dava pra ficar o nome em cima e o valor embaixo. Ai diminuia o tamanho do botão"), em paridade com o SimpleCapital 1.5.57. Seletor compartilhado (`SelectOptionList`): valor embaixo do nome no gatilho e nas opções (subtítulo e valor na mesma linha abaixo), nome sem truncar. Destino de recebimento (`ReceiptDestinationSelector`, contas e fontes): linhas de largura total viram chips que quebram de linha, da largura da linha mais larga, nome sobre valor. Visão geral (`AccountCardStack` compacto e completo): saldo embaixo do nome, subtítulo ao lado do nome, previsão abaixo do saldo. Cobrança Pix: saldo em linha própria embaixo do nome. Padrão travado em `tests/architecture/account-chip-compact.test.mjs` (no `test:architecture`). Harness com componentes reais e dados fictícios em 360/393/412px e texto 1.3x: overflow horizontal 0, screenshots fora do repo. Sem migration/RPC/dado real; nenhuma baixa real; homologação no aparelho pendente; rollback por revert.

## 27/12/2026 — Conexão de IA nova nasce sem dinheiro direto (decisões de 27/12)
- Revert cirúrgico do padrão perigoso: nova conexão de IA nasce com `money` (pagar/transferir/receber COM aprovação no app), não mais `money_direct` pré-marcado. `money_direct` continua existindo como opção manual explícita na tela, nunca padrão. Token antigo com `money_direct` deve ser revogado na tela Integrações pelo proprietário (ou pelo SQL de revogação preparado); nenhum token foi revogado por código.

## 27/12/2026 — Consumo por período fora da frente, dentro do relatório (item 40)
- Correção em paridade com o SimpleCapital 1.5.55 (print do proprietário 27/12/2026 08:15 Manaus da folha "Pegar dinheiro emprestado" do SC: a seção Consumo vazava por cima da folha sobrepondo "+ Adicionar taxas"; "remova da frente toda essa sessão, deixe dentro de alguma tela onde não atrapalhe"). No CapitalFlow o cartão já vivia no fluxo da página e os modais ficam acima da tela de trás (auditoria de camadas: modal 2000 > cabeçalho 1000 > FAB 500 > navegação 200), mas a seção saía na frente da visão geral — agora o cartão inteiro (Consumo por período, separação consumo/retornável/transferência e teto, mesmos valores e regras) mora dentro do Relatório da Carteira, no fluxo da tela; Cofrinho segue na visão geral. Teto segue persistido por usuário (relatório recebe o usuário ativo). Teste de colocação atualizado em `savings-goals-and-agreement-atomic`. Sem migration; nenhuma fatura real baixada; homologação no aparelho pendente; rollback por revert.

## 26/12/2026 — Conferir recebimento de cliente com ferramentas na própria folha (item 39)
- Correção (pedidos do proprietário 26/12/2026 18:29–18:30 Manaus, print RecargaPay/Recebimento/Cliente CapitalFlow com botão "Abrir opções de recebi..." cortado: "Essa tela esta complexa, não tem as ferramentas de recebimento e nem modalidade... ja reconhece a instituição conta do banco, mas n recomheceu o nome do cliente" + "se ja tem o nome do cliente, ja sugere ele. E ai nesse caso ele pagou o juros, renovando o contrato").
- Folha simples: essencial visível (quem mandou + valor, reconhecimento em uma linha com instituição/conta, direção, cliente/contrato/parcela), veredito só quando há alerta, textões removidos, resto recolhido (detalhamento, encargos e perdão, mais opções). Um botão primário só no rodapé fixo, rótulo curto inteiro ("Revisar recebimento" → "Registrar recebimento"), sem corte em 360/393/412px.
- Ferramentas NA tela, sem sair para outra janela: o formulário oficial de recebimento do contrato (`PaymentManagerModal`) ganhou modo embutido compacto reutilizando o mesmo motor/preview/RPC — modalidade explícita (Integral · Só juros renovar · Juros + atraso · Parcial, derivada do valor; valor igual aos juros em ciclo recorrente abre em "Só juros · renovar" com impacto escrito e renovação pelo motor existente `RENEW_KEEP_PENDING`, decisão do restante quando abaixo dos juros), valor editável, forma de recebimento (Pix/Dinheiro/Transferência/Cartão/Boleto/Outro; Pix recebido abre em Pix), conta que recebeu (instituição do aviso pré-seleciona a conta única, trocável/limpável), data visível (do aviso, sem futuro), encargos/perdão e dispensa de atraso recolhidos, fonte/próximo vencimento/copia Pix em "Mais opções". Valor e data do aviso não são mais sobrescritos pelo total/hoje ao abrir. Acordo na mesma folha: modalidade integral/parcial, valor/data, destino e perdoar multa/mora (parâmetro já existente do fluxo oficial). Nenhuma regra financeira duplicada, nenhuma segunda entrada na Carteira, nenhuma baixa real executada.
- Quem mandou: parser nativo extrai o remetente em mais redações (rótulo pagador/remetente/origem, "recebeu ... de NOME", "Pix de NOME", "NOME enviou ...", nome em minúsculas), com limpeza de sufixos/genéricos; texto bruto continua nunca persistido. Nome já sugere o cliente (nome completo, primeiro+último, nome do devedor do contrato; abreviado único é chute fraco sinalizado "confira"); ambíguo não vincula em silêncio — mostra os candidatos para escolher; sem casamento, diz quem mandou e pede a escolha. Contrato sugerido pelo valor (total ou só juros) quando único entre vários, sinalizado.
- Descrição também reconhecida/sugerida e editável na folha (complemento 18:53 Manaus): quem mandou + modalidade — ex. "Pix recebido de Cliente Exemplo — juros, renovação do contrato (parcela 3)" — seguindo a modalidade até edição manual e gravada como motivo (`p_reason`) da operação oficial; entrada comum abre com a descrição sugerida no topo. Acordo não tem campo de descrição na RPC atual, sem campo falso.
- Testes: casamento/força/ambiguidade/apelido e descrição sugerida em `bank-notice-review`, padrões novos do parser e travas do item 39 na arquitetura de notificações, fluxo embutido em `wallet-quick-receipts`/`payment-date-sheets`. Screenshots antes/depois 360/393/412px com dados fictícios fora do repo. Sem migration/RPC nova; homologação no aparelho pendente; rollback por revert.

## 26/12/2026 — Leitor de notificação modernizado: detecção automática e reconhecimento (item 37)
- Novidade (pedido do proprietário 26/12/2026 10:26 Manaus: "modernizar o leitor de notificação... Vamos por uma Ia dentro?"): regras determinísticas primeiro, IA só como plano para aprovação (`docs/PLANO_IA_NOTIFICACOES.md` — o que ele veria, o que sairia do aparelho, custo, alternativa local; **nenhum dado financeiro sai do aparelho e nenhuma IA foi implementada**).
- Detecção automática de fontes: catálogo de 33 pacotes (19 novos conferidos na Play Store em 26/12/2026: Itaú, Banco do Brasil, CAIXA, CAIXA Tem, Santander, PagBank, Sicoob, Sicredi, Banrisul, Neon, next, Digio, Safra, Banco PAN, Banco BMG, BTG Pactual, XP, Stone, Google Carteira) com `<queries>` no manifesto espelhando o catálogo (Android 11+). A configuração mostra instalados primeiro com selo "instalado/não instalado" e botão "Ligar leitura de todos os instalados"; fonte instalada, não marcada e nunca apresentada vira aviso visível "Novo app financeiro detectado" com Ligar leitura/Agora não — nunca lida em silêncio. Captura segue exigindo autorização manual no Android + captura ligada + fonte marcada.
- Reconhecimento por tipo: compra no cartão, pagamento em conta, Pix/transferência enviada/recebida, pagamento de fatura × **aviso de fatura** (fechou/vence entra como aviso próprio que abre na classificação Fatura dizendo que ainda não é pagamento — antes era descartado), estorno/reembolso e salário/benefício como recebimento (antes descartados), boleto, saque, tarifa/encargo, recarga, corrida e venda. Compra parcelada do item 32 preservada.
- Conta × cartão explícito ou chute sinalizado (`modeKnown`): "no crédito/final" e Pix/débito/boleto afirmam; sem pista, a linha e a folha dizem "conta ou cartão a conferir"; carteira (Samsung Pay/Google Carteira) avisa que o banco não veio no aviso. Quem mandou/recebeu (`counterparty`) também na saída (destinatário/favorecido/"para NOME"), além do pagador da entrada. Categoria provável pelo tipo/estabelecimento com motivo escrito na linha do radar e na folha (supermercado/farmácia/combustível nas categorias canônicas próprias), sempre trocável; sem pista, "Outros" sem fingir certeza.
- Preservados: sugestão sempre para confirmar (nada lança/baixa sozinho), texto bruto nunca persistido, fila cifrada 90 dias/300, veredito de duplicidade, folha automática, idempotência. Sem migration/RPC/dado real; nenhuma fatura baixada. Testes: suíte nova `bank-notice-recognition` + arquitetura do item 37 (catálogo × `<queries>`, fonte nova, tipos) no `test:bank-notifications`; estorno/salário atualizados na suíte do classificador com o motivo. Aparelho físico pendente (detecção de instalados e aviso de fonte nova só provam no S25+); rollback por revert.

## 26/12/2026 — Janela de arquivamento e varredura de botões atrás do teclado (item 36)
- Correção (pedidos do proprietário 26/12 10:11–10:12 Manaus, prints da janela "Confirmação" de arquivamento + "faça uma varredura atrás de erros assim"): com o teclado aberto, Cancelar/Confirmar ficavam cortados atrás do teclado e o Confirmar apagado não dizia o que faltava. Causa: os botões viviam dentro do corpo rolável da janela. Agora Cancelar/Confirmar ficam no rodapé fixo (acima do teclado, área visível via visualViewport + safe-area), o corpo rola por dentro sem perder o digitado, e o motivo do bloqueio aparece junto ao campo (justificativa com erro, mínimo de 10 caracteres e contador) e acima do botão ("Para confirmar: …"). Confirmar só habilita com motivo + justificativa válidos (administrativo segue opcional). Duplicata morta da janela de confirmação removida.
- Padrão compartilhado novo `ModalDisabledReason` (motivo visível junto da ação apagada) travado em teste de arquitetura `modal-keyboard-actions` (no `test:architecture`); janela compartilhada também segue o `scroll` do visualViewport.
- Varredura completa de janelas/folhas com campo de texto, corrigidas na mesma frente: importação de clientes (mapear/curadoria), zerar dados, excluir conta (lista do que falta: aceite, senha, DELETAR), gestão de acesso SAC (nome/e-mail), mensagens do contrato (enviar personalizada no rodapé com mínimo visível; cobrança sem parcela explica), depósito PIX (valor maior que zero), cobrança da parcela (copiar/enviar/imprimir no rodapé com motivo), destino do recebimento do acordo, recebimento do acordo (destino/valor), prazo extra (data), nova conexão de integração (nome), faturas (reabrir, fechar em outra data com data obrigatória explicada, excluir item de conferência), extrato da fatura (antecipar parcelas, excluir lançamentos), editar lançamento, corrigir fatura, lembrete (diálogo segue área visível, rodapé fixo, falta título/data visível), termos de uso (aceite explicado, corpo rolando), editar minuta jurídica, assinatura digital (declaração explicada), cobrança PIX da carteira (gerar grudado no rodapé, conta explicada), importação de extrato (consentimento, senha do PDF, nenhum selecionado, confirmar grudado), encerrar recorrência (mês explicado), condição de recebimento (renovar juros inaplicável explicado) e nova conta (sem cartão livre explicado). Folhas já no padrão (conferir notificação, despesa, transferir, pagar fatura, aporte, renegociação) conferidas e preservadas.
- Sem migration/RPC/dado real; nenhuma fatura baixada. Evidência: harness com os componentes reais em 360/393/412px com viewport reduzida de 430px (teclado simulado) — overflow horizontal 0, rodapé e Confirmar dentro da área visível nas três larguras, justificativa válida libera o Confirmar; screenshots fora do repo. Testes locais: arquitetura, wallet-visual-next 118/118, i18n e teclado. Aparelho físico pendente; rollback por revert.

## 26/12/2026 — Compra parcelada e instituição reconhecidas (item 32)
- Novidade (pedido do proprietário 25/12/2026 20:21 Manaus: "reconhecer compra parcelada alem de reconhecer a instituição"): parser compartilhado `installmentRecognition.ts` reconhece "parcela 2 de 10", "parc. 2/10", "10x de R$…", "em 10x"/"parcelado em 10 vezes" e, em extrato, "2/10"/"2 de 12" — com número atual, total e sentido do valor (parcela × total da compra). Padrão nu "2/10" ou "10x" solto fora de extrato é AMBÍGUO: sinaliza "confira" e deixa corrigível na conferência, nunca chuta em silêncio; data (02/10/2026, dia/mês repetido na linha do PDF) não vira parcela.
- Radar/histórico/folha automática: linha mostra instituição, final, "Parcela N/M" e total da compra; parser nativo guarda só número/total/sentido na fila cifrada (texto bruto nunca persiste), ambíguo marcado. Conferência abre pré-preenchida (total, parcela atual, valor é da parcela/total) com resumo parcela/total/restantes vinculadas; confirmar grava UMA despesa pelo total restante com as parcelas futuras vinculadas pela RPC oficial e marca `[PARC_INICIAL:N/M]` — consumo conta uma vez, total não se repete a cada mês nem duplica no gasto/teto (item 31 preservado). Veredito de duplicidade casa também pelo valor da parcela contra a compra já lançada pelo total restante.
- Lançamento manual: descrição com padrão de parcela pré-preenche condição/início/total/sentido do valor com aviso visível; ajuste manual nos campos vence o reconhecimento. Importação/extrato (PDF, OFX, planilha, imagem IA validada) usa o mesmo parser nos três leitores; linha importada mostra instituição, parcela, total da compra e restantes vinculadas.
- Instituição em toda lista: extrato da conta (linha, detalhe e busca), extrato da fatura (linha e busca, com total da compra parcelada), linha do tempo/histórico e seletores de conta/cartão mostram banco/emissor + apelido + final quando houver; pré-seleção só com correspondência única (regra da 1.0.1127 preservada), ambíguo pede escolha.
- Sem migration/RPC/dado real; nenhuma fatura baixada. Testes: suíte nova `installment-recognition` no `test:bank-notifications` (padrões, ambiguidade, data, centavos, plano, instituição, duplicidade por parcela) + arquitetura do item 32; importação 85/85. Auditoria de tela 360/393/412px com dados fictícios (meta do radar quebra em linhas sem cortar instituição/parcela/total, overflow 0) fora do repo. Revisão independente Codex em rodadas até APROVA (ambiguidade exige escolha do sentido e confirmação da parcela atual, conflitos explícito×nu, duplicidade de parcela futura/última, importação ambígua bloqueada com campos corrigíveis e botão 'Não é parcelada', privacidade do total, PDF data repetida ambígua). Ressalva: sem migration por ordem, a RPC só recebe valor+quantidade — total/restante exatos, centavos podem redistribuir entre parcelas restantes (limitação pré-existente). Aparelho físico pendente; rollback por revert.

## 25/12/2026 — Folha Conferir notificação: um Confirmar fixo, origem identificada e erro visível
- Correção (pedidos do proprietário 25/12 17:01–17:03 Manaus, print de recebimento): a folha tinha DOIS "confirmar" no recebimento — o botão real rolando dentro do formulário e um enfeite não clicável "Confirme no formulário" no rodapé. Agora é UM só, fixo no rodapé da janela nos dois sentidos (pagamento, entrada comum e aba Cliente CapitalFlow, cuja ação é disparada do rodapé via estado espelhado `QuickIncomeFooterState`); "Receber valor" standalone no mesmo padrão. Descrição subiu para antes da grade de categorias no recebimento (pagamento já era assim).
- Origem identificada: linha "Origem do aviso: banco · cartão final" na conferência; conta do mesmo banco pré-selecionada no recebimento quando o casamento é único (antes a instituição chegava e era ignorada), destino do acordo idem; ambíguo mostra as candidatas primeiro e pede a escolha; sem correspondência diz isso e pede a escolha. Casamento ganhou fallback textual pelo nome do banco da conta (instituição fora da tabela de apelidos), corrida "99 (corridas)" não casa mais com a conta 99Pay e carteira/serviço (Samsung Pay/Uber/99 corridas) nunca pré-seleciona conta. Entrada manual sem notificação continua começando sem conta (regra de 23/12 preservada fora do aviso identificado).
- Erro visível ao salvar sem conta/banco/cartão/fatura: resumo acima do botão no rodapé fixo (`FormErrorSummary`, padrão único) + campo faltante destacado (borda vermelha, mensagem, `aria-invalid`, rolagem até ele via prop `error` nova do `SelectOptionList` compartilhado). Botões mortos removidos: fatura sem cartão, acordo sem destino/parcela, contrato sem seleção e capital→conta sem fonte/conta/valor agora validam no clique e explicam o campo, em vez de `disabled` silencioso.
- Ícones de categoria temáticos e distintos por categoria canônica de despesa e receita (`walletCategoryVisual.ts`): Venda=loja≠Compras, Doações=mão com coração≠Presentes, Filhos=bebê≠Família, Pensão=nota entrando≠Recebimentos, Outras receitas=moeda≠Outros, Contas da casa=casa≠recibo de Impostos, Aluguel recebido=chave≠Moradia, Rendimentos=gráfico≠Investimentos, Serviços=aperto de mão (chave inglesa só manutenção/reparo), Beleza=pincel (tesoura só cabeleireiro), Assinaturas=data de cobrança, Reembolso=seta de retorno. Só sinônimos do mesmo conceito repetem (Presente/Presentes; Serviços nos dois sentidos). Categoria criada pelo usuário mantém etiqueta com cor estável (nome livre não tem ícone inventável).
- Irmãs no mesmo padrão: despesa manual (erro no rodapé fixo + conta/cartão destacados + descrição opcional de verdade, sem `required` contradizendo o placeholder), Transferir/Movimentar (Confirmar saiu do corpo rolável para o rodapé fixo, origem/destino/fatura destacados), capital→conta (clicável com validação), pagamento de fatura (rodapé fixo com erro acima do Confirmar, corpo rolando), recebimento de cliente/contrato (erro espelhado no rodapé, clique sem valor explica) e pagar dívida (rodapé fixo, fonte da parte dividida destacada).
- Preservados: radar denso agrupado por dia, sino visível antes do download, classificação Consumo/Retornável/Transferência/Fatura corrigível, persistência/idempotência (request_id da notificação), veredito/vincular/ignorar, folha automática ligável. Sem RPC/migration/dado real; nenhuma fatura baixada. Testes: arquitetura nova `bank-notice-review-sheet` no `test:bank-notifications`, matching de conta (único/ambíguo/99 corridas/Samsung Pay) e unicidade de ícones canônicos; auditoria de tela 360/393/412px com dados fictícios (overflow horizontal 0, rodapé visível, Confirmar 44px sem corte, corpo rolando) fora do repo. Aparelho físico pendente; rollback por revert.

## 25/12/2026 — Consumo × retornável × transferência (item 31)
- Novidade (pedido do proprietário 25/12 12:57–12:59 Manaus + WhatsApp: "separar gasto de fato do que retorna"): três naturezas de saída derivadas da origem em `walletSpendingCanonical.mjs` (`collectNatureEntries`), sem migration e sem tocar valor/data/saldo — reclassificação retroativa é só leitura. Consumo = gasto de fato; retornável = empréstimo/capital a cliente (sai como a receber, volta com juros, nunca gasto pessoal); transferência = entre contas, cofrinho, capital e pagamento de fatura (liquidação, compra já contou).
- Matriz origem→natureza: `LOAN_DISBURSEMENT`/operação com `contract_id`/categoria explícita "Empréstimo concedido" (inclusive despesa de cartão do empréstimo financiado e lançamento manual/radar) = retornável; compra de cartão/despesa paga/dívida paga/PIX a terceiro = consumo; `TRANSFER`/`CAPITAL_*`/`SAVINGS_DEPOSIT`/`PAYMENT` de fatura = transferência; categoria genérica "Empréstimo(s)/Financiamento" = consumo AMBÍGUO sinalizado "a conferir" (pode ser parcela dele — nunca reclassifica em silêncio); `PAYMENT` "Outros"/sem categoria = consumo sinalizado dentro do gasto e do teto (não some por falta de categoria); `LOAN_REPAYMENT`/`INCOME`/`RECEIPT` de cliente = retorno (principal+juros), fora da receita pessoal (`walletIncomeHistory`) e dentro do "já voltou" do período (consulta de produção `SPENDING_OPERATION_TYPES` canônica online/offline). Empréstimo no cartão não duplica com `LOAN_DISBURSEMENT` legado (`cardFundedLoanIds`).
- Onde entra: home "Consumo por período" (Hoje/7/15/30/Mês) com linhas retornável/já voltou/transferências/ambíguo; reflexão e alerta de avalanche só consumo; resumo mensal por categoria, relatório, painel de evolução/categorias (`walletInsights`) só consumo + linha retornável; breakdown de conta sem retornável; extrato com selo "retornável/retorno"; diário corrigido (empréstimo concedido = saída, parcela recebida = entrada — estava invertido). Posição "Emprestado a clientes" na visão geral: saiu, já voltou (principal+juros, sem inventar divisão que a operação não separa) e diferença saiu−voltou rotulada como diferença (não saldo a receber nem juros), sobre histórico completo (`loadOverview.returnableOperations`); falha de leitura ou cache antigo marca retornável indisponível e suprime a linha, sem dupla silenciosa.
- Teto de consumo diário/semanal configurável por ele (padrão ligado R$ 150/dia e R$ 700/7 dias, desligável, persistido por usuário no aparelho), aviso visível perto (≥80%) e estourado (≥100%), só consumo, sem bloquear lançamento.
- Conferência do radar: classificação corrigível Consumo/Retornável/Transferência/Fatura na mesma janela; retornável grava categoria explícita (RPC manual não aceita `LOAN_DISBURSEMENT` — natureza derivada), transferência usa `TRANSFER` oficial origem→destino, fatura segue baixa parcial oficial.
- Testes: nova suíte `wallet-nature-separation` (fixture antes/depois: consumo R$ 760 × retornável R$ 3.900 × transferência/fatura R$ 2.400 × ambíguo R$ 300 sinalizado, reflexão/resumo/posição/retroativo/teto/diário/receita) no `test:wallet-visual-next`. Screenshots antes/depois 360/393/412 com dados fictícios fora do repo. Sem RPC/migration/dado real; revisão independente Codex reprovou a 1ª versão (retorno INCOME/RECEIPT fora da consulta do período, PAYMENT sem categoria fora do gasto/teto, falha de funding e privacidade já corrigidos no commit) e as correções foram re-revisadas antes de publicar; aparelho físico pendente; rollback por revert.

## 25/12/2026 — Radar denso: linha compacta agrupada por dia
- Melhoria (print do proprietário 25/12 12:20 Manaus, tela "No radar — para conferir (7)": "Ainda estou achando bem fraca essa tela"): cartão repetido enorme por item vira linha compacta de 56px — ícone temático da fonte, descrição/fonte uma vez só (título igual à fonte não repete na meta), valor com sinal em destaque, hora curta de Manaus e veredito só quando há alerta (já existe lançamento igual / provável duplicidade). Tocar na linha abre a conferência (sem botão "Conferir" gigante repetido, com chevron indicando o toque); ignorar/vincular/descartar são ações secundárias compactas de 48px com ícone + rótulo, sem esconder função — vincular continua destacado quando já existe lançamento igual e tocar na linha nesse caso é "Lançar mesmo assim".
- Lista agrupada por dia civil de Manaus (Hoje/Ontem/data) com cabeçalho enxuto do grupo: contagem e total líquido do dia; itens do mais novo para o mais antigo. Histórico tratado recolhido e folha automática "Possíveis gastos e ganhos" usam a mesma linha compacta compartilhada (`BankNoticeList`/`BankNoticeSuggestionCard`), folha sem agrupar e com data + hora na linha.
- Densidade medida com 7 itens fictícios em 360/393/412px (viewport 800px): antes 4 itens inteiros visíveis e seção de ~964–1.003px (cartões de 114–138px); depois os 7 visíveis e seção de 505px (linhas de 56–57px), overflow horizontal 0. Screenshots antes/depois fora do repo.
- Funcionalidade preservada: persistência 90 dias, confirmar/vincular/ignorar/descartar, pagamento de fatura, recebimento de cliente, direção trocável, folha automática ligável, idempotência, ícones temáticos, cabeçalho enxuto/voltar 48px/FAB fora/barra respirando e sino visível antes do download. Sem RPC/migration; nenhuma fatura real baixada. Testes: agrupamento por dia unitário (dia de Manaus, total líquido) + arquitetura do padrão denso. Homologação em aparelho físico pendente; rollback por revert.

## 25/12/2026 — Sino avisa antes do download, com progresso e erro visível
- Correção (ordem do proprietário 25/12 12:20 Manaus): a causa era a ordem do fluxo — sino/badge e entrada de atualização só eram publicados depois do download silencioso completo e verificado (`prepareUpdate` READY); manifesto incompleto, falha de rede/download/verificação ou adiamento deixavam a atualização invisível, sem progresso nem erro. Agora detectar `versionCode` maior no manifesto publica imediatamente "Atualização disponível — versão X" no sino (badge + entrada no painel, `aria-label` do sino), antes de qualquer byte baixar, inclusive descoberta legada sem manifesto completo (que continua sem baixar nada até o manifesto validar hash/certificado/tamanho).
- Download automático visível com progresso real (% e MB de MB, barra `progressbar`; indeterminado honesto sem total), estágio "verificando" e "pronta para instalar" ao concluir com SHA-256 + assinatura conferidos. Erro de rede, download, verificação SHA/assinatura, permissão ou instalação aparece em linguagem simples com botão "Tentar de novo" (alvo de 48px), persiste ao sair/reabrir (estado em `localStorage` + `SharedPreferences` nativas, `utils/androidUpdateState.ts`) e nova checagem periódica/ao abrir não apaga o erro nem reinicia em silêncio — só o retry do usuário ou versão ainda mais nova. Download interrompido por morte do processo vira erro visível, nunca "baixando" eterno.
- Nativo: job em segundo plano grava detecção e notifica ("Atualização disponível") antes de baixar, reporta progresso real do `downloadWithRetries` (eventos `updateStateChanged` + `getUpdateState` não-consumível), notifica erro/pronta e o receiver do `PackageInstaller` grava aguardando confirmação/erro/sucesso no mesmo estado persistido. Checagem periódica/ao abrir/online, canais do manifesto, mesma assinatura e `versionCode` monotônico preservados; nenhuma fatura/dado real tocado, sem migration/RPC.
- Testes: novo `android-update-state` (detecção antes do download, progresso %/bytes/indeterminado, erro+retry+persistência, pronta, estado adulterado recusado) ligado ao `test:native-apk-update`; arquitetura do sino atualizada para a nova ordem (publica antes de baixar). Screenshots dos estados em 360/393/412px com dados fictícios fora do repo. Homologação em aparelho físico pendente; rollback por revert.

## 25/12/2026 — Notificações bancárias sem pilha de cabeçalhos (redesign bonito)
- Melhoria (print do proprietário 24/12 13:46 Manaus, 1.0.1122: "Essa tela ainda está errada. Esse voltar deslocado, esses botões embaixo... dá pra fazer bonito?"): a causa era o invólucro, não o cartão — Minha Carteira + abas Geral/Cartões/Contas/Pagar + saldos Contas/Crédito + cabeçalho da seção com Voltar solto em linha própria comiam metade da tela. Sub-seções fora das abas (Notificações bancárias, Relatório da Carteira, Conexões com IA) agora têm cabeçalho enxuto único no mobile: voltar circular de 48px integrado na mesma linha do título/subtítulo (`WalletPageFrame onBack`), sem a pilha do módulo (desktop mantém abas/saldos) e conteúdo logo abaixo.
- FAB "+" genérico sai das sub-seções (não cobre mais cartão e o menu não aponta para a própria tela); nas abas principais sobe acima da barra inferior nova (bottom-24, cartões bottom-32). Abas da Carteira com alvo de 48px e rótulo 11px. Barra inferior respirando: itens 84px×64px com respiro, ícone 25px, alça de organizar centrada sem cobrir o topo dos botões. Auditoria das telas irmãs pelo mesmo padrão: Relatório e Conexões ganharam o mesmo cabeçalho (Conexões tinha botão solto acima do título) e o Voltar do detalhe do cartão virou pílula de 48px consistente.
- Sem corte em 360/393/412px (screenshots antes/depois com a pilha completa e dados fictícios). Funcionalidade preservada: persistência, confirmar/vincular/ignorar/descartar, pagamento de fatura, recebimento de cliente, direção trocável, folha automática ligável, idempotência e histórico só com tratados. Sem RPC/migration; nenhuma fatura real baixada. Homologação em aparelho físico pendente; rollback por revert.

## 24/12/2026 — Notificações bancárias compactas
- Melhoria (print do proprietário 24/12 01:34 Manaus: texto cortado, histórico repetindo pendentes, botões enormes, selo "SP" genérico, cartões altos, selos NOVO/PENDENTE redundantes): tela redesenhada compacta — descrição curta, cartão baixo com ícone temático da fonte (Samsung Pay, Uber e 99 corridas com desenho vetorial próprio; Bradesco Cartões usa o logo do Bradesco; demais bancos pelo registro local), valor com sinal da direção (+ recebimento verde, − pagamento), veredito curto só quando há alerta (já existe lançamento igual / provável duplicidade) e ações proporcionais (Conferir, Vincular, Ignorar, Descartar).
- Histórico recolhido e só com tratados (confirmada/ignorada/vinculada): pendente já está no radar e não se repete embaixo; filtro Pendente removido. Banners de permissão/captura/fontes não marcadas encurtados; nota de privacidade vira linha curta na configuração da seção.
- Sem corte em 360/393/412px (overflow horizontal 0 conferido em renderização com dados fictícios, screenshots antes/depois). Funcionalidade preservada: persistência de 90 dias, confirmar/vincular/ignorar/descartar, pagamento de fatura, recebimento de cliente, direção trocável, checkboxes na configuração, folha automática ligável e idempotência. Sem RPC/migration nova; nenhuma baixa real executada. Homologação em aparelho físico pendente; rollback por revert.

## 24/12/2026 — Data de pagamento/recebimento em todas as folhas
- Correção (pedido do proprietário 24/12 01:33 Manaus, print da folha "Pagamento de fatura": "Cadê a data de recebimento"): a folha oficial de pagamento de fatura ganha campo "Data do pagamento" visível e editável, pré-preenchido com hoje em America/Manaus (ou a data da notificação quando aberta pelo radar, via `initialDate`), validado (sem data futura) e usado de fato no registro — entra na assinatura de idempotência e vai para a RPC `personal_wallet_pay_invoice_partial` como `p_payment_date` quando retroativa (hoje omite o parâmetro, compatível com a RPC atual).
- Auditoria das demais folhas de conferência/pagamento/recebimento pelo mesmo defeito, corrigidas: conferência do radar mostrava a data mas a baixa de fatura a ignorava (agora passa a data da notificação, editável, rótulo "Data do pagamento"); aba "Pagar fatura" da movimentação de conta não tinha campo (ganhou, ligado à mesma RPC); recebimento de cliente não tinha data (campo único pré-preenchido da notificação/hoje vale para acordo — RPC roteada já aceitava `p_payment_date` — e pré-preenche a folha oficial do contrato, cujo "hoje" era UTC e virou dia civil de Manaus); transferência de capital, receita fixa ("Receber") e baixa de cobrança Pix ganharam data do recebimento/movimentação ligada ao lançamento (Pix retroativo grava meio-dia de Manaus).
- Migration `20261224020000_wallet_payment_date_invoice_capital_recurring.sql`: `p_payment_date`/`p_operation_date` opcionais (DEFAULT NULL, sem sobrecarga — DROP da assinatura antiga e da nova, idempotente) em `personal_wallet_pay_invoice_partial`, `capital_source_transfer_to_wallet` e `personal_wallet_post_recurring_income`, mesmo padrão de `20261208180000`; data futura recusada no banco, retroativa vira `operation_date` do lançamento no extrato e `occurred_at` ao meio-dia de Manaus; colunas `payment_date`/`operation_date` nas tabelas de baixa/transferência entram na conferência de replay. Aplicação em produção pendente nesta sessão (sem acesso ao banco do CapitalFlow pelo conector Supabase): até aplicar, data de hoje funciona normal e data retroativa nessas três RPCs responde "aguarda atualização do banco de dados" em vez de gravar data errada. Nenhuma baixa real executada.
- Testes: novo `payment-date-sheets` (folhas, serviço, migration) + `wallet-quick-receipts` atualizado; migration aplicada 2× em PGlite com stubs (assinaturas conferidas). Homologação em aparelho físico pendente; rollback por revert (colunas inertes se a migration já tiver sido aplicada).

## 23/12/2026 — Conferência em uma janela suspensa e categorias por direção
- Correção (pedido do proprietário 23/12 23:39–23:40 Manaus, prints Samsung Pay/RecargaPay/Nubank): a conferência do radar deixa de ter 2 passos ("Continuar" para outra janela) e vira uma janela suspensa única com direção (Recebimento/Pagamento), classificação (Despesa/Pagamento de fatura), conta/cartão, categoria, valor, data e descrição na mesma folha, confirmar direto pelas RPCs oficiais existentes (`recordAccountOperation`, `createExpense`, `payInvoicePartial`), sem migration/RPC/regra financeira nova e com request_id idempotente derivado da notificação (editar não gera outro). Veredito já existe/provável duplicidade/novo e vincular/ignorar preservados; recebimento de cliente/acordo embutido na mesma folha (`QuickIncomeForm`).
- Valor da notificação sempre pré-preenchido ao abrir (`bankNoticePrefillAmountText`), editável; conta/cartão do mesmo banco pré-selecionados só com casamento único (carteira intermediária como Samsung Pay deixa a escolha visível). Causa correlata corrigida na despesa rápida: o efeito de chegada do perfil apagava a categoria pré-preenchida da notificação.
- Categorias filtradas pela direção em fonte única (`walletCategories.ts`): receita só de receita (nada de "Contas da casa"), despesa só de despesa ("Empréstimo concedido" é saída; recebimento de cliente é entrada), sem categoria repetida (dedupe sem acento/caixa). Vale na conferência, despesa/receita rápidas e janela de movimentação/edição da conta (histórico não mistura mais os lados).
- Grade de categorias responsiva com quebra de linha (sem rótulo cortado nem rolagem horizontal escondendo opções) e ícones temáticos: "Outros"/"Outras receitas" viram caixa organizadora com tampa e etiqueta; empréstimo concedido/recebimento de cliente viram contrato com moeda saindo/entrando; contas da casa, venda, reembolso e rendimentos com desenho próprio. Sem tema sazonal em ícone interno.
- Despesa rápida também suspensa sobre a tela (não tela cheia no celular), no padrão das subpáginas suspensas.
- Testes de regressão novos (`wallet-categories-direction`: valor pré-preenchido, filtro por direção, folha única) e arquitetura atualizada. Homologação em aparelho físico pendente; rollback por revert.

## 23/12/2026 — Radar de notificações: seis ajustes (paridade SimpleCapital)
- Pagamento de fatura na conferência: saída que casa com fatura de cartão do mesmo banco (valor exato) ou cujo texto indica fatura classifica "Pagamento de fatura", com cartão/fatura pré-selecionados e trocáveis, valor pré-preenchido, baixa parcial pela RPC oficial `personal_wallet_pay_invoice_partial` com request_id determinístico da notificação, sem despesa nova e aviso quando o valor passa do saldo da fatura. Nada baixa sozinho.
- Direção trocável na conferência (recebimento ↔ pagamento), recalculando veredito e contas do fluxo escolhido.
- Persistência: fila e histórico cifrados por usuário por 90 dias (até 300 itens); sair do app/logout não apaga, outro usuário apaga e nasce desligado. Notificações primeiro na tela; bancos/apps monitorados, captura e folha automática ficam na "Configuração da seção".
- Folha automática "Possíveis gastos e ganhos" ligável nas configurações da seção (padrão ligada), só itens dos últimos 7 dias.
- Recebimento de cliente: pagador da notificação pré-sugere o cliente (casamento único), valor pré-preenche a parcela (parcial se menor), acordo ativo baixa pela RPC oficial roteada com destino conta/fonte escolhível; baixa de contrato conclui a conferência como confirmada pelo evento de pagamento gravado, sem reoferecer.
- Histórico consultável com estados pendente/confirmada/ignorada/vinculada: ignorada pode lançar/vincular depois, descartar remove só o registro sem falsificar estado, fonte desmarcada continua no histórico, confirmada/vinculada não reoferece.
- Sem migration/RPC nova. Testes novos de domínio (`bank-notice-review`) e arquitetura no `test:bank-notifications`. Homologação em aparelho físico pendente; rollback por revert.

## 23/12/2026 — Ícones bancários na carteira e no radar
- 99Pay incorporado ao registro local. O radar usa BankLogo para identificar a origem da sugestão.
- Vite consulta um catálogo complementar de PNGs na compilação, com tempo e tamanho limitados. Nenhuma consulta por conta no dispositivo.
- Testes de correspondência, ambiguidade, falha da fonte e exibição da bandeja. Sem alteração financeira.

## 23/12/2026 — Escolha explícita da conta de entrada
- Correção em QuickIncomeModal e receiptAccountOptions. Nem o banco da notificação nem o saldo selecionam a conta. O seletor não efetua lançamentos.
- BankNoticeAutoSheet usa a janela padrão da Carteira com cabeçalho e rodapé comuns. Testes locais de contas e notificações aprovados, validação Android pendente.

## 23/12/2026 — Sugestões do radar aparecem sozinhas no mobile, com ignorar
- Novidade (pedido do proprietário 23/12 08:43 Manaus, print da folha "Conferir saldos" do SimpleCapital): ao abrir o app logado, se houver sugestões novas pendentes no radar de notificações, uma folha suspensa automática estilo Conferir saldos lista os possíveis gastos e ganhos com o mesmo veredito da página do radar (já existe lançamento igual / provável duplicidade, inclusive entre fontes / novo) e ações por item — conferir e confirmar lançamento pré-preenchido, vincular ao existente ou à outra sugestão, ignorar — mais "Ignorar tudo" (com confirmação) e "Agora não". Somente versão mobile: largura < lg, bridge nativa de notificações suportada (APK Android) e `lg:hidden`; desktop/web sem bridge nunca abre. Não abre sobre outro modal/folha (`activeModal`/suporte, termos, lembretes, menu do app, confirmação de saída) nem sobre a própria página do radar; se um modal abrir depois, a folha se recolhe e volta ao fechar. Dispensar sem tratar não importuna de novo no mesmo dia (America/Manaus) para os mesmos itens — ids mostrados persistidos por usuário em localStorage (`bankNoticeAutoSheet.ts`); item novo depois pode aparecer, e no dia seguinte pendente não tratado pode reaparecer. Ignorar/vincular usa o dismiss existente: sai da fila e não reaparece. Nada lança sozinho: só o formulário de conferência confirmado escreve, como antes.
- Refatoração sem duplicar regra: cartão de sugestão, veredito (`useBankNoticeVerdicts`) e conferência (`BankNoticeReview`) extraídos de `WalletBankNotificationsPage` para `features/wallet/components/BankNoticeSuggestion.tsx`, compartilhados entre página do radar e folha automática (`BankNoticeAutoSheet.tsx`, montada lazy no `AppShell`); página continua igual (ganhou só o botão Ignorar também no caso "já existe"). Sem RPC/migration. Testes: `tests/notifications/bank-notice-auto-sheet.test.ts` (mobile-only, sem bridge/deslogado, sobre modal, não-repetir-no-dia, item novo, virada de dia, ignorar tudo) e `tests/architecture/bank-notice-auto-sheet.test.mjs`, ambos no `test:bank-notifications`; teste de arquitetura do radar atualizado para o componente compartilhado. Homologação em aparelho físico pendente; rollback por revert.

## 23/12/2026 — Receber valor: todas as contas para escolher, pré-seleção pelo banco da notificação
- Correção (print do proprietário 08:42 Manaus, sugestão de recebimento do Nubank caindo na 99Pay): a tela "Receber valor" pré-selecionava a primeira conta da ordem de cadastro e o seletor fechado parecia ter uma conta só. Agora o seletor "Conta que recebeu o valor" lista TODAS as contas ativas (arquivada fora), maior saldo primeiro, com saldo e banco visíveis em cada opção e aviso "Todas as contas ativas, maior saldo primeiro — toque para trocar" (`features/wallet/domain/receiptAccountOptions.ts`, reusando `sortAccountsByBalanceDesc` e os apelidos de instituição do radar). Sugestão vinda de notificação pré-seleciona a conta do banco dela (instituição/chave/apelido; final da conta desempata entre contas do mesmo banco) — Nubank nunca cai na 99Pay; sem conta correspondente, pré-seleciona a de maior saldo. Escolha manual sempre prevalece. A lista compartilhada de destino de recebimento de cliente/acordo (`ReceiptDestinationSelector`, contas e fontes) também ordena maior saldo primeiro, mostrando todas. Sem RPC/migration/dados. Testes em `tests/wallet/receipt-account-options.test.ts` (ligado ao `test:wallet-receipts`). Validação em aparelho físico pendente. Rollback: reverter o commit.

## 22/12/2026 — Samsung Pay, Uber e 99 nas notificações bancárias
- Melhoria (pedido do proprietário 22:03 Manaus, "um que notifica e poderia enxergar é o samsung pay", após seguir sem leitura no aparelho): allowlist ganha Samsung Wallet/Pay (`com.samsung.android.spay`, conferido na Play/Samsung Developers) e o framework (`com.samsung.android.spayfw`, Samsung PaymentFramework), uma caixa só "Samsung Pay" na tela marcando os dois pacotes. A notificação de compra da carteira costuma ser curta (estabelecimento + valor, sem verbo): com valor presente e nada bloqueado vira sugestão de cartão para conferir; pontos/rewards/cashback/cartão adicionado/oferta/OTP continuam fora, sem texto bruto guardado. Classificador também aceita "pagamento concluído/confirmado" e "transação concluída/confirmada". A correção anterior (gasto+recebimento) só publicou no APK do head 2446fb8e já no fim da noite — aparelho sem atualizar pelo sino segue sem ela; banners de permissão/captura da tela dizem o passo que falta. Sem RPC/migration. Validação em aparelho físico pendente (marcar Samsung Pay + compra de teste). Complemento 22:04 Manaus ("Gasto no uber, 99"): Uber (`com.ubercab`) e 99 corridas (`com.taxis99`, pacotes conferidos na Play) entram como fontes selecionáveis; recibo/corrida paga com valor vira sugestão com categoria Transporte pré-preenchida, motorista a caminho/avaliação/estimativa/promoção fora. Desenho confirmado 22:04 ("tudo entra no radar como sugestão e na conferência identificar duplicidade"): caixa única "No radar", veredito por sugestão — "Já existe lançamento igual" (mostra o lançamento), "Provável duplicidade" (mesma compra de outra fonte, ex. Bradesco+Samsung Pay, via `findCrossSourceDuplicate`: mesmo valor/direção, fonte diferente, até 2h ou mesmo dia corroborado) ou "Novo" — e ações Conferir e confirmar / Vincular ao existente ou à outra sugestão / Ignorar. Teste trava mesma compra de duas fontes = uma marcada duplicada. Rollback: reverter o commit.

## 22/12/2026 — Notificações bancárias leem gasto e recebimento
- Correção (print do proprietário 21:46 Manaus, "ainda não leem notificação de gasto e recebimento", após a 1.0.1110): o classificador nativo bloqueava explicitamente "recebido" — Pix/transferência recebida nunca virava sugestão. Agora direção IN/OUT na fila cifrada: recebimento (Pix recebido, você recebeu, transferência recebida, venda aprovada) abre o formulário de receita pré-preenchido (`QuickIncomeModal` com `notificationPrefill`, mesma escrita idempotente e marca de origem); gasto segue no de despesa. OTP/estorno/saldo/oferta continuam fora.
- Bancos que faltavam na lista: RecargaPay (`com.recarga.recarga`, conferido na Play) e Bradesco Cartões (`br.com.bradesco.cartoes`); a tela avisa quais bancos ainda não estão marcados. Listener pede `requestRebind` ao listar/ativar — após atualizar o APK o Android pode deixar o listener desconectado mesmo com permissão concedida. Avisos no topo da tela, impossíveis de perder: sem permissão (botão "Autorizar no Android agora" com o passo a passo) e captura desligada (botão "Ligar captura"). Testes em `tests/architecture/android-bank-notifications.test.mjs` (gasto e recebimento). Sem dados/RPC/migration. Validação em aparelho físico pendente. Rollback: reverter o commit.

## 22/12/2026 — Tema sazonal no ícone de lançamento e no logo interno (correção)
- Correção (ordem do proprietário 10:07–10:08 Manaus, substituindo o selo nos ícones internos da entrada abaixo): gorro de Natal/estrela de Ano Novo saem dos ícones de categoria e dos demais ícones do app e ficam só no ícone de lançamento Android e no logo interno CF (ao lado do nome CapitalFlow, `LogoCF`). Gorro redesenhado vetorial próprio (cone cheio com dobra/luz, faixa branca fina, pompom com sombra, assentado sobre o F, folha verde visível), conferido renderizado em 220/96/48/32 px e na máscara circular adaptativa; sem Nano Banana/Gemini image acessível.
- Launcher: três `activity-alias` (`.MainActivityNormal` padrão enabled, `.MainActivityNatal`/`.MainActivityAnoNovo` disabled) apontando para a mesma `MainActivity`, gerados em `scripts/android/apply-native-shell.py`; recursos legacy/round/adaptive/monochrome das três variantes em `scripts/android/install_launcher_icon.py` (foreground sazonal a 0,80 para não cortar na máscara). Troca por data em `native/android/SeasonalLauncherIcon.java` (America/Manaus: Natal 01/12–26/12 12h, normal, Ano Novo 28/12–02/01 12h, retorno automático), verificada na abertura, na retomada, a cada 15 min com o app aberto e no job periódico existente, sempre com `DONT_KILL_APP`, habilitando o desejado antes de desabilitar os outros e sem tocar se já estiver certo. Instalação/atualização por cima nascem no alias normal; pacote/assinatura/versionCode inalterados.
- Logo interno usa o mesmo desenho e as mesmas datas (`components/icons/seasonal.tsx`, relógio de 1 min com app aberto); teste de arquitetura trava desenho idêntico nos dois lados, ausência nos ícones gerais e as fronteiras de data. Sem dados/RPC/migration. Validação em aparelho físico pendente (troca do ícone no launcher após abrir o app atualizado). Rollback: reverter o commit (o alias normal volta a ser o único ícone na próxima atualização).

## 22/12/2026 — Emissão barra saldo/limite insuficiente
- Correção (decisão do proprietário na vistoria de emissão): emitir contrato não deixa mais a origem negativa. `create_contract_atomic_v2` recusa Capital padrão/fonte independente e conta com saldo menor que o principal, e cartão com limite disponível menor que o total cobrado; `create_contract_atomic_v1` recusa fonte com saldo menor que o principal quando há débito na fonte (cartão legado já conferia o limite em `finalize_card_funded_loan_v1`, exceto cobrança bancária já realizada e comprovada). Mensagem em português com disponível × necessário; o formulário e o simulador barram antes com a mesma mensagem, sem confirmação para "continuar negativo". Migration `20261222140000_contract_creation_insufficient_balance_block.sql` (idempotente, mesmo padrão de remendo de `20261222124202`) aplicada e verificada em produção antes da publicação. Teste SQL real em `tests/financial/contract-creation-insufficient-balance.test.ts` (PGlite: padrão, fonte, conta, cartão e v1; recusa sem resíduo, saldo igual ao principal emite) ligado ao `test:financial`, e mensagens cobertas em `contract-creation-errors.test.ts`. Consequência prática: fonte/conta sem saldo aportado não emite até aportar ou escolher outra origem. Rollback: reaplicar as definições anteriores das duas RPCs e reverter o commit.

## 22/12/2026 — Ícones sazonais de Natal e Ano Novo
- Novidade: gorro de Natal sobre os ícones de categoria da Carteira e os ícones do app (navegação, menus) de 01/12 até 26/12 às 12h, e estrela dourada de Ano Novo de 28/12 até 02/01 às 12h, sempre no fuso America/Manaus (`components/icons/seasonal.tsx`), voltando ao normal sozinho fora dessas janelas — todo ano, inclusive com o app aberto na virada (um único relógio de 1 min avisa os ícones montados). Desenho vetorial próprio sobre o ícone de sempre: glifo e cores intactos, sem trocar ícone de launcher (retorno automático garantido dentro do app, assinatura/atualização intactas). Sem dados/RPC/migration. Teste de fronteiras em `tests/architecture/seasonal-icons.test.ts` (ligado ao `test:architecture`). Validação em aparelho físico pendente. Rollback: reverter o commit.

## 21/12/2026 — Notificações bancárias: previsão de duplicidade cruzada
- Novidade: a sugestão do leitor de notificações é conferida contra os lançamentos da fonte comum (Supabase) antes de oferecer lançamento. Se a mesma compra já foi lançada — inclusive confirmando pelo SimpleCapital — a sugestão ganha selo "Já lançado", mostra qual lançamento casou (descrição, valor, data e motivos) e a ação principal vira descartar; "Lançar mesmo assim" fica sempre disponível para compra igual legítima no mesmo dia.
- Regra (`features/wallet/domain/bankNoticeDuplicates.ts`, pura e testada): valor exato em centavos e mesmo dia civil de Manaus (±1 dia só com corroboração forte), modo cartão/conta, final do cartão e estabelecimento quando a notificação os traz (extraídos no aparelho como campos estruturados na fila cifrada; texto bruto continua sem persistir), banco/conta por apelidos da instituição e horário de criação próximo. Final ou banco divergentes e valor/data diferentes não casam; crédito de fatura, abertura, cancelado e estornado ficam fora.
- Marca de origem sem migration: confirmar a sugestão grava "Registrado a partir de notificação bancária (banco). [origem:notificacao-bancaria]" nas observações da despesa de cartão e o sufixo visível "(notificação bancária)" na descrição da operação em conta (a RPC de operação não tem campo de observação); a descrição pré-preenchida usa o estabelecimento quando houver. Mesmo sem a marca, o lançamento é detectável pela regra valor+data+final+estabelecimento. Testes em `tests/notifications/bank-notice-duplicates.test.ts` e `tests/architecture/android-bank-notifications.test.mjs` (ligados ao `test:bank-notifications`). Validação em aparelho físico pendente. Rollback: reverter o commit.

## 21/12/2026 — Enxugamento 5/5 — médios ocultos atrás de Avançado
- Jurídico e Simulador fora da navegação padrão (`DEFAULT_MOBILE_NAV`/`DEFAULT_HUB` sem LEGAL/SIMULATOR; `ADVANCED_TABS` filtra ordens salvas na leitura, sem apagar dados/documentos): Jurídico acessível pelo menu lateral, Simulador pelo botão "Simular antes" no Novo Contrato (e pelo menu), sem duplicar a emissão de contrato. Gateways no Perfil atrás de "Avançado — gateways de pagamento" recolhido (InfinitePay montado ali; Mercado Pago/Asaas/WhatsApp API já não eram montados e seguem fora, serviços/dados intactos; conexões com IA continuam visíveis; cobrança automática intocada). Backup/importação numa tela só com "Restaurar do Backup" atrás de "Avançado — restaurar backup" (handler preservado). Cofre de cartão fora do menu "Mais opções" e recolhido em "Avançado — cofre do cartão" na edição (dados criptografados e fluxo opt-in pós-criação intactos). EN/ES congelados: seletor de idioma do Perfil e botão de idioma do login removidos, PT-BR mantido e dicionários EN/ES retidos. Travado em `tests/architecture/advanced-area-hidden.test.mjs`. Rollback: reverter o commit.

## 21/12/2026 — Enxugamento 4/5 — um importador de fatura/extrato só
- `FlatSmartStatementReader` fundido no `WalletStatementImport`: mesmo componente em duas apresentações (`isFlat` inline onde já era plano — Cartões e inbox de arquivo; modal próprio nos demais pontos). Modos NEW/INCLUDED/DOCUMENT/REVIEW, duplicidades/recuperáveis, senha local de PDF, busca de linhas, totais apurados × fatura, ciclo do cartão e gravação atômica/idempotente preservados; portados do antigo modal o modo REVIEW com abertura pendente e a imagem de conta com consentimento explícito (linhas começam desmarcadas; imagem de fatura segue rejeitada localmente sem IA). Sem dados/RPC/migration.

## 21/12/2026 — Enxugamento 3/5: relatórios legados e FLOW removidos
- Melhoria: removidos os relatórios legados duplicados (aba REPORTS com balanço mensal/atrasados em `ReportsPage`/`OverdueList`, botão "Histórico mensal completo" e atalho "Inteligência" do Perfil) e a aba/modal FLOW ("inteligência" legada: `FlowModal` era só um invólucro da página de extrato antiga em `features/finance/extrato`, removida junto). Ficam o Extrato real (DOSSIER), o balanço mensal compacto do Painel (`MonthlyBalanceReport`, mesmo cálculo) e o relatório da Carteira (`WalletReportPage`). Aba salva REPORTS/FLOW migra para o Extrato. Sem dados/RPC/migration tocados. Travado em `tests/architecture/no-legacy-reports-flow.test.mjs`. Rollback: reverter o commit.

## 21/12/2026 — Enxugamento 2/5: loja de módulos removida, abas normais
- Melhoria: removida a loja de módulos (`features/modules`, `ModuleStorePage`, `NavHub`/`NavHubController`) que bloqueava aba sem "instalar". Jurídico, Simulador, Minha Carteira e Chat viram abas normais, acessíveis pelo menu lateral simples (`layout/AppMenu.tsx`, sem instalar/desinstalar) e pelas barras existentes. A Carteira continua se protegendo pelo acesso do plano (`useWalletAccess`); nenhuma preferência ou dado de usuário foi apagado — a tabela `user_module_installations` e sua migration ficam intactas, e estado salvo com a aba antiga da loja migra para o Painel. Travado em `tests/architecture/no-module-store.test.mjs` (script `test:app-menu` substitui `test:module-store`). Rollback: reverter o commit.

## 21/12/2026 — Enxugamento 1/5: código morto removido
- Melhoria: removidos `features/master` (MasterScreen não era importada por nenhuma tela), a página estática `SettingsPage` (a aba SETTINGS já redirecionava para Perfil) e as abas mortas SETTINGS/EXTRATO do tipo `AppTab` e dos dicionários — a aba real de extrato é DOSSIER ("Extrato"). Estado salvo antigo migra sem quebrar: ordem de menu e última aba com SETTINGS abrem Perfil e com EXTRATO abrem o Extrato. Sem dados, RPC ou migration tocados. Travado em `tests/architecture/dead-code-removed.test.mjs`. Rollback: reverter o commit.

## 21/12/2026 — Seletor de fatura visível: fechada e atual aberta
- Correção: o seletor de faturas do cartão estava escondido atrás de "Ver mais (N)" e a fatura aberta só aparecia como linha pequena "Próxima fatura". Agora o detalhe do cartão traz seletor segmentado visível com "Fechada · mês" e "Atual (aberta) · mês", cada um com o total, mais "Todas" para o modal de consulta existente. Trocar acompanha lançamentos/categorias/totais da fatura selecionada, sem misturar.
- Regra de destaque (já era assim, agora explicada na tela): a fatura fechada fica em destaque até o vencimento ou o pagamento, porque é a que precisa pagar; depois disso o destaque passa para a aberta. Sem mudança de regra financeira, valores, fechamento ou vencimento. Travado em `tests/architecture/invoice-selector.test.ts` (ligado ao `test:architecture`). Validação em aparelho físico pendente. Rollback: reverter o commit.

## 21/12/2026 — Notificações bancárias: Bradesco, 99Pay e InfinitePay
- Melhoria: o leitor de notificações bancárias (Minha Carteira > + > Notificações bancárias) passa a aceitar Bradesco (`com.bradesco`), 99Pay (`com.pay99.wallet`) e InfinitePay (`io.cloudwalk.infinitepaydash`), além de Nubank, C6, Inter, PicPay e Mercado Pago. Pacotes verificados nas listagens oficiais da Play Store; o app de corridas da 99 (`com.taxis99`) fica fora de propósito. Mesmo padrão conservador: opt-in, seleção por banco, só despesa com valor, OTP/login/saldo/receita/estorno/oferta ignorados, sem texto bruto, fila cifrada e sugestão com confirmação manual — nada lança sozinho. Travado em `tests/architecture/android-bank-notifications.test.mjs`. Validação em aparelho físico pendente: autorizar o acesso a notificações no Android, selecionar os bancos e fazer compra de teste real. Rollback: reverter o commit.

## 21/12/2026 — Reflexão de gastos e regra única de gasto
- Novidade: dentro do cartão "Gasto por período", reflexão determinística (sem IA) em Hoje, 7 dias, 30 dias e no novo período Mês (mês até hoje contra os mesmos dias do mês passado): uma frase de veredito comparando com o período anterior equivalente e as 3 categorias que mais subiram em R$ (não só %), com valor anterior → atual. 15 dias segue só com o total. Modo privacidade oculta a reflexão inteira.
- Correção (pré-requisito): unificadas as três definições divergentes de "gasto" numa só (`features/wallet/domain/walletSpendingCanonical.mjs`): compra no cartão pelo valor total na data da compra, despesa paga da conta, dívida paga e PIX/TED; sem crédito de fatura, pendente, transferência interna, pagamento de fatura, cofrinho ou empréstimo concedido. O painel mensal de evolução/categorias deixou de contar parcelas pelo mês de vencimento e de excluir encargos do total (viraram subconjunto conferível); o resumo mensal por categoria deixou de incluir crédito/pendente e passou a incluir dívida paga/PIX. O que difere entre telas é só a janela (dias corridos até hoje × mês-calendário), agora rotulada no painel. Offline deixou de filtrar só `EXPENSE` e a visão geral carrega 60 dias de saídas para a janela anterior da reflexão não vir truncada.
- Sem separação fixo/cortável: os lançamentos não têm flag de recorrência, então a reflexão não chuta o que dá para cortar. Sem RPC, migration ou escrita financeira. Testes novos em `tests/wallet/wallet-spending-reflection.test.ts` (subindo, caindo, sem base, estável, mês com clamp, 15 dias sem reflexão); fixtures antigos irreais (despesa sem cartão/conta paga, parcela mandando no mês) corrigidos para o formato real. Rollback: reverter o commit.

## 20/12/2026 — Gasto por período no padrão visual
- Melhoria: o cartão "Gasto por período" entra no padrão dos cartões vizinhos da Carteira (mesmo fundo, respiro e título do Cofrinho) e o seletor Hoje/7/15/30 dias segue o seletor segmentado do sistema (cantos retos, seleção azul suave), em vez da pílula azul cheia. Hierarquia mantida: título e valor no topo, seletor embaixo, texto de apoio discreto — sem o "(Manaus)", que é detalhe interno do cálculo. Sem mudança de regra, valor ou período padrão.

## 20/12/2026 — Fechar fatura em outra data
- Novidade: botão "Fechar em outra data" junto à data de fechamento da fatura atual (e nos lançamentos), para quando o banco fecha fora do dia habitual. A janela explica o efeito antes de confirmar (selo Aberta/Fechada, compras a partir do fechamento vão para a próxima, lançamentos já registrados não mudam), confirma em "Confirmar fechamento" e oferece "Voltar ao dia habitual" quando há data ajustada, indicada no cabeçalho. Reusa a RPC `personal_wallet_set_invoice_closing_date`, sem migration nova.

## 20/12/2026 — Voltar sem loop Painel <-> Carteira
- Correção: voltar da Carteira pro Painel não retorna mais sozinho pra Carteira. Causa: a pilha local de abas empilhava o Painel no retorno ([Painel, Carteira, Painel]) e o próximo Voltar lia essa pilha e reabria a Carteira, em ping-pong. Agora retornar a uma aba logo abaixo do topo desempilha (`utils/navigationStack.ts`), sincronizando pilha e histórico de rotas; no Painel com pilha esgotada, Voltar oferece sair. Aviso ao fechar, voltar de card/modal e rotas na URL preservados. Regressão em `tests/architecture/native-back-and-insets.test.ts` (test:native-navigation). Validação em aparelho físico pendente. Rollback: reverter o commit.

## 20/12/2026 — Gasto por período, cofrinho com metas, acordo atômico e manifesto automático
- Novidade: gasto por período (Hoje/7/15/30 dias corridos, America/Manaus) na seção inicial da Carteira abrangendo tudo e dentro de cada conta e cartão; gasto = despesa efetivada na data do lançamento (compra no cartão pelo total, conta, dívida paga, PIX/TED), sem transferência entre contas próprias nem pagamento de fatura como gasto novo. Regra em `docs/GASTO_POR_PERIODO_E_ACORDO_ATOMICO.md`, travada em `tests/wallet/wallet-spending-period.test.ts`.
- Novidade: cofrinho com metas (nome, alvo, guardado, progresso), guardar/retirar por conta sem virar gasto/receita e sem mudar o total da carteira; tabelas/RPCs idempotentes com RLS por usuário (migration `20261220010000`, aplicada e verificada no Supabase do CapitalFlow com smoke em transação com rollback), contrato p/ SimpleCapital em `docs/COFRINHO_CONTRATO.md`, frontend retrocompatível sem a migration.
- Correção: acordo criado/renegociado numa única RPC transacional e idempotente (`create_agreement_atomic_v2`, migration `20261220020000` aplicada/verificada com rollback), substituindo 6+ escritas do frontend; a entrada credita a conta escolhida no modal com auditoria capital/juros separada. Fallback seguro ao fluxo antigo só se a RPC não existir (`PGRST202`).
- Correção: migration do portal `20261215030000` reaplicada/verificada em produção — `portal_list_contracts(text,text)` traz acordo e parcelas por contrato.
- Pendente de escopo `workflow` no token de push: manifesto de atualização Android automático no CI (patch de 19/12 pronto em `~/workspace/capitalflow-workflow-186-19dez.patch`), artefato debug não oficial, smoke do APK assinado e workflow Regression Lab — push recusado pelo GitHub sem esse escopo.

## 20/12/2026 — Ícones de categoria próprios em silhueta cheia
- Melhoria: categorias principais (mercado, alimentação, ônibus, moradia, contas, compras, educação, farmácia, cinema, família/filhos, presentes, salário/receitas e outros) ganham desenho próprio em silhueta cheia com detalhe recortado, legível em círculo pequeno e idêntico ao SimpleCapital 1.5.22 (`components/icons/CategoryIcons.tsx`); família são duas pessoas adultas com uma criança à frente e passa a ter ícone próprio em vez do genérico. Cores das categorias e layout inalterados; sem financeiro/RPC/migration. Travado em `tests/wallet/wallet-category-visuals.test.ts`.

## 19/12/2026 — Smoke Android: manifesto de atualização defasado
- Correção: o endpoint público `/api/android/version` priorizava o `android-update.json` mesmo defasado (101084) sobre a release nova já publicada pelo workflow (101085), derrubando o device smoke. Manifesto da release foi republicado conferindo hash/tamanho do APK assinado e o endpoint passou a consultar também o manifesto estático publicado a cada APK, vencendo o `versionCode` maior — sem enfraquecer validação de identidade/hash/certificado. Travado em `tests/architecture/app-updates.test.ts`.

## 19/12/2026 — Prazo extra no contêiner do cliente e agenda do sistema
- Correção: no contêiner do cliente, o botão "Prazo" do contêiner era só um filtro de contratos vencendo nos próximos 3 dias e parecia não fazer nada quando só havia contratos vencidos; ele foi removido por completo.
- Novidade: no lugar dele, ação "Prazo extra" de verdade no contêiner do cliente, com a estrutura completa de dar prazo da renegociação — com mais de um contrato ativo, escolhe-se o contrato e abre o mesmo `ExtraTermModal` (datas, congelar ou não, observação), reusando `extraTerm.service.ts` e as RPCs existentes, sem regra financeira nova.
- Novidade: ao salvar um prazo extra, o app oferece criar o lembrete na agenda do sistema (Android: plugin nativo `SystemCalendar` via Intent `ACTION_INSERT`, sem permissão de calendário, evento às 9h do dia do vencimento com contrato/valor na descrição; web: download `.ics` com alarmes de 1 dia antes e na hora). Cancelar o prazo avisa que um evento já criado continua na agenda e deve ser apagado manualmente. Travado em `tests/architecture/extra-term-container-calendar.test.mjs` (ligado ao `test:architecture`). Sem RPC, migration, ledger, saldo ou pagamentos novos.

## 19/12/2026 — Consolidação #186 reconciliada com a main e recuperação de senha
- Reconciliação do PR central #186 com a main de 19/12 (preservados carrossel completo de cartões `f920a0ac` e limite utilizado × referência bancária `b810a8d8`): manifesto Android completo validado contra identidade pinada com fallbacks (manifesto estático e API), instalador nativo baixando o asset imutável por versão conferindo hash/tamanho/certificado do manifesto, artefato debug renomeado como não oficial, workflow `Regression Lab` (#147, Playwright desktop/mobile em PR/main; banco somente manual até baseline schema-only) e smoke em emulador com upgrade sobre o oficial anterior (automação nos workflows aguarda escopo `workflow` do token; manifesto publicado manualmente a partir do APK assinado até lá). Rodapé do contrato mantém Renegociar único (prazo extra/só capital no modal de negociação) com grade uniforme de ações.
- Recuperação de senha: nova página `/reset-password` (destino do link do e-mail, com timeout e link expirado tratado) e `redirectTo` explícito também na tela de login; antes o link caía no app sem tela para definir a nova senha.
- Portal multi-contrato, alertas de parcelas encerradas, cabeçalhos/modais uniformes, confirmação de saída e boot/auth com timeout seguem do #186 reconciliado. Migration do portal `20261215030000` é aditiva/retrocompatível e aguarda aplicação/verificação no Supabase do CapitalFlow (frontend tolera a RPC anterior). Sem alteração de motores financeiros ou dados.

## 19/12/2026 — Carteira: limite utilizado e referência bancária
- Correção: o valor usado e a barra do cartão passam a refletir exclusivamente o limite comprometido pelos lançamentos. Referência bancária anterior a pagamento confirmado não estornado fica histórica; exibe-se o limite estimado canônico sem presumir liberação no emissor. Nova confirmação bancária, inclusive zero, prevalece. Compras fora do limite não reduzem o disponível. Mesma regra na visão geral, detalhe e demais consumidores; sem alterar dados ou operações financeiras.

## 19/12/2026 — Carteira: carrossel completo de cartões
- Correção: removido o corte de quatro cartões na Visão geral; todos os cartões da carteira elegíveis ao resumo aparecem na rolagem horizontal, preservando a ordem por crédito disponível, o layout responsivo, a navegação e os cálculos financeiros.

## 18/12/2026 — Carteira: radar de dívidas compacto
- Correção: aviso de ausência de vencimentos no radar e ação de próximos vencimentos agrupados sem caixas vazias; total de dívidas em aberto inclui as futuras. Preserva a janela de 10 dias, histórico e operações financeiras.

## 17/12/2026 — Ações dos cards sem texto vazado
- Correção: os botões PIX, Receber e Detalhes agora usam três colunas reais, largura integral e rótulos truncados de forma segura em cards estreitos, sem alterar ações ou regras financeiras.
- Governança: a regra de ações compactas foi registrada em `AGENTS.md` e coberta pelo teste arquitetural de padrão dos cards.

## 17/12/2026 — Correção do endpoint público `/api/android/version` no Cloudflare Pages (sem rate limit do GitHub)
- Correção: `functions/api/android/version.ts` agora lê primeiro o manifesto estático `CapitalFlow-Android-release.json` publicado na release `android-signed-beta` (CDN de downloads do GitHub, imune ao limite de 60 req/h da REST API anônima `api.github.com` nos IPs compartilhados do Cloudflare Pages que causava HTTP `503`), validando host HTTPS (`github.com`/`*.githubusercontent.com`), `packageName`, `sha256`, `commit`, `versionCode` e `apkUrl`, com fallback para a REST API e sem `RequestInit.cache` (incompatível com `workerd`). `.github/workflows/android-apk.yml` gera, sobe e verifica `CapitalFlow-Android-release.json` antes das notas da release. Travado em `tests/architecture/app-updates.test.ts` e `tests/architecture/android-workflow.test.mjs`. Sem alteração financeira, RPC ou migration.

## 16/12/2026 — Endurecimento completo do sistema de APK Android (instalador, proxy, lockfile e CI)
- Correção: `native/android/CapitalFlowApkInstallerPlugin.java` agora rejeita tentativas concorrentes em `downloadAndInstall` com o código padronizado `BUSY` (mapeado na allowlist de `utils/androidUpdateMessages.ts`), evitando o fallback genérico de erro de conexão.
- Correção: `functions/api/android/apk.ts` restringe o timeout de 45s apenas ao handshake/headers upstream (`AbortController` limpo no `finally`), cancela o corpo em `!upstream.ok` e padroniza `Cache-Control: no-store` nos 502, preservando o limite de 150 MB sem interromper downloads em streaming em redes móveis lentas.
- Melhoria: publicação e download de atualizações agora usam assets imutáveis por `versionCode` (`CapitalFlow-Android-<versionCode>.apk` + `.sha256`, mantendo os 3 mais recentes e fallback retrocompatível para `CapitalFlow-Android.apk`), eliminando janela não-atômica durante upload no GitHub Releases.
- Melhoria: toolchain Capacitor 8 (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/app`) travada em `package.json`/`package-lock.json`; `scripts/android/apply-native-shell.py` propaga `VITE_PUBLIC_APP_ORIGIN` com validação DNS/HTTPS estrita; `.github/workflows/android-apk.yml` alinha `versionName` com a versão do app + `GITHUB_RUN_NUMBER` e executa `scripts/android/device-smoke.sh` (com checagem de WebView `chromium:E` e sem `SIGPIPE`) em emulador Android API 35 **antes** de publicar as releases; `.github/workflows/android-device-smoke.yml` valida ponta a ponta `/api/android/version` e `/api/android/apk` no Cloudflare Pages contra o artefato assinado; `docs/ANDROID.md` e `android/README.md` atualizados. Sem alteração financeira, RPC, migration ou validação em celular físico.

## 16/12/2026 — Perfil sem faixa sobreposta, fim do Painel corrigido e regra Web ↔ Mobile
- Correção: removida a faixa fixa sobreposta (`sticky bottom-0`) e a caixa de altura travada (`max-h-[calc(100dvh-11rem)]`) em `pages/ProfilePage.tsx`, deixando “Salvar Alterações” no fluxo natural do formulário no web e no mobile; em `layout/AppShell.tsx`, trocado `pb-[19rem] md:pb-60` por `pb-28 md:pb-16`, eliminando o espaço preto vazio no fim do Painel.
- Governança: adicionada em `AGENTS.md`, `CLAUDE.md` e `tests/architecture/agent-standards-and-origins.test.mjs` a regra obrigatória de paridade Web ↔ Mobile (toda mudança no web deve ser ajustada para não quebrar o mobile e vice-versa). Sem alteração financeira, RPC ou migration.

## 16/12/2026 — Painel desktop com duas rolagens independentes
- Correção: no desktop, o Painel mantém HeaderBar, filtros e cabeçalho do Balanço Financeiro fixos; contratos e indicadores passam a rolar em áreas independentes com espaço inferior interno. Celular e tablet preservam o fluxo anterior. Sem alteração financeira, RPC ou migration.

## 16/12/2026 — Sessão preservada em instabilidade de rede
- Correção: falhas transitórias, timeout, 5xx e JWT expirado não encerram mais a sessão nem apagam o perfil local; o app permanece em modo de leitura com aviso de sincronização pausada e tenta recuperar o acesso ao voltar a conexão. Refresh token comprovadamente revogado com rede disponível e logout explícito continuam encerrando a sessão. O PWA deixa claro no localhost que o service worker é desativado no desenvolvimento. Testes de autenticação, PWA e TypeScript executados; sem alteração financeira, RPC, migration, commit ou deploy.

## 16/12/2026 — Personalização dos menus persistida
- Correção: a ordem do menu superior agora é enviada para `ui_nav_order` e o menu lateral preserva `ui_hub_order`; a ordem continua após recarregar. Sem alteração financeira, RPC, migration ou banco.

## 16/12/2026 — Rotas principais refletidas na URL
- Melhoria: Painel, Extrato, Jurídico e Chat agora usam `/painel`, `/extrato`, `/juridico` e `/chat`; links diretos restauram a tela correta e a raiz legada continua válida. Sem alteração financeira, RPC, migration ou banco.

## 16/12/2026 — Atividade das conexões com IA identificada
- Correção: a atividade recente agora lê `token_id` para mostrar a conexão correspondente, e “Último uso” usa o maior horário entre `last_used_at` e a auditoria daquela conexão. Registros históricos sem vínculo são identificados como anteriores, sem expor token ou credencial. Sem migration, alteração financeira, commit ou deploy.

## 16/12/2026 — Extrato reconciliado com estornos
- Correção: o Extrato passou a usar a mesma projeção de `buildMonthlyBalances` do Painel. Recebimentos, estornos e componentes de capital/lucro mantêm sinal em centavos; estornos não entram mais como saída bruta. O período agora informa os estornos abatidos. Sem alteração financeira, RPC, migration, Supabase, commit ou deploy.

## 16/12/2026 — Auditor IA protegido e filtro de atrasos consistente
- Correção: o Veredito do Auditor IA recebe o modo sigiloso nos dois pontos de montagem, não inicia análise nesse modo, oculta todo o bloco e descarta respostas assíncronas antigas.
- Correção: `ATRASADOS` passou a incluir `CRITICO` usando predicado compartilhado com a Saúde da Carteira, mantendo a exclusão de fontes de teste e contratos unificados. A tela explicita que a contagem é por contrato e que atrasados inclui críticos. Testes direcionados passaram; `tsc` permanece bloqueado por dois erros preexistentes no lote paralelo da Carteira. Sem alteração financeira, RPC, migration, Supabase, commit ou deploy.

## 16/12/2026 — Negociação concentra condições e avisa as mudanças
- Melhoria: “Condição” deixou de ser botão solto em cada parcela e passou a ficar dentro de “Negociação”, junto com renegociação, prazo extra e recebimento só do capital. A tela de novidades aparece uma única vez por usuário para explicar os novos caminhos e o grid de ações se adapta a cards estreitos sem vazar texto. Sem alteração financeira, RPC, migration ou deploy. Testes arquiteturais de negociação/módulos e TypeScript aprovados; validação visual/aparelho pendente. Rollback: revert.

## 16/12/2026 — Resiliência de autenticação, notificações em português e cache local dos módulos
- Correção: `features/auth/authResilience.ts` centraliza a detecção de erros transitórios de servidor/conexão (incluindo mensagens traduzidas de `/auth/v1/token`, `/rest/v1/` e sincronização em pt-BR/en/es), impedindo que o `AppGate` bloqueie o app ou duplique toast vermelho quando já autenticado; `mapLoginError` prioriza falha de conexão/Wi-Fi sobre erro de servidor de autenticação, `translateServerMessage` cobre mais falhas de rede em português e `useAuth` limpa `loadError` na recuperação/reautenticação.
- Correção: `features/modules/moduleInstallationsCache.ts`, `useModuleInstallations`, `ModuleStorePage` e `NavHub` preservam em cache local isolado por `userId` os módulos já verificados sem expulsar em `INITIAL_SESSION` sem rede, exibem estado claro “Sem conexão” + “Tentar novamente” (em vez de “Disponível” / “+ Instalar”) quando não foi possível verificar, limpam o cache em logout/troca de conta e garantem mensagens sempre em português sem URLs técnicas.
- Testes comportamentais em `tests/features/auth-and-module-resilience.test.ts` (ligados ao `test:module-store`). Sem alteração financeira, RPC, migration ou deploy; validação visual/aparelho pendente. Rollback: revert.

## 16/12/2026 — Login e app não bloqueiam em falha transitória
- Correção: falhas de conexão do Supabase não exibem mais a tela crítica que impede o formulário de login nem bloqueiam o app autenticado; o fluxo mostra aviso de conexão pausada e permite tentar novamente. Sem alteração financeira, RPC, migration ou deploy. Teste arquitetural em `tests/architecture/auth-error-mapping.test.mjs`; validação visual/aparelho pendente. Rollback: revert.

## 16/12/2026 — Sessão preservada durante falha de rede no boot
- Correção: falhas transitórias ao consultar o perfil não removem mais `cm_session` nem derrubam o perfil local; o app entra em modo de autenticação pausada e permite tentar novamente. Erros definitivos de token continuam seguindo o fluxo de expiração. Sem alteração financeira, RPC, migration ou deploy. Teste arquitetural em `tests/architecture/auth-error-mapping.test.mjs`; validação visual/aparelho pendente. Rollback: revert.

## 16/12/2026 — Loja de módulos preserva o estado em falha de autenticação
- Correção: `TOKEN_REFRESH_FAILED` não limpa mais os módulos já verificados nem exibe “0 de 4 instalados”. A Loja mantém as preferências confirmadas, informa que a verificação foi pausada e permite tentar novamente; erros de rede não exibem mais a URL técnica do endpoint de autenticação. Sem alteração financeira, RPC, migration ou deploy. Teste arquitetural em `tests/architecture/module-registry.test.mjs`; validação visual/aparelho pendente. Rollback: revert.

## 16/12/2026 — Negociação do contrato em uma janela
- Melhoria: o contrato agora apresenta um único botão “Renegociar”. A janela suspensa concentra as modalidades existentes — renegociação parcelada, prazo extra e recebimento somente do capital — com descrições claras e reaproveitamento dos fluxos, validações e confirmações atuais. Sem alteração financeira, RPC, migration ou deploy. Teste arquitetural em `tests/architecture/modal-header-standard.test.mjs`; validação visual/aparelho pendente. Rollback: revert.

## 16/12/2026 — Sessão preservada em falha temporária de autenticação
- Correção: timeout ou indisponibilidade momentânea do endpoint de autenticação não encerra mais a sessão local durante uma tentativa de login/troca de conta. O logout automático fica restrito a refresh token comprovadamente inválido/expirado; a sincronização pode ser retomada quando o servidor voltar. Sem mudança financeira, RPC, migration ou deploy. Teste estrutural em `tests/architecture/auth-error-mapping.test.mjs`; validação visual/aparelho pendente. Rollback: revert.

## 16/12/2026 — Janela de Perfil compacta
- Correção visual: o painel de edição do Perfil agora respeita a altura disponível da viewport, usa rolagem interna e mantém o rodapé com “Salvar Alterações” visível enquanto os campos são percorridos. Dados, validações e persistência existentes foram preservados; sem mudança financeira, RPC, migration ou deploy. Teste estrutural em `tests/architecture/profile-integrations.test.ts`; validação visual em aparelho pendente. Rollback: revert.
## 17/12/2026 — Confirmação de saída no Painel da web móvel
- Corrigido o botão Voltar no endereço `/painel`: o Painel e a raiz antiga usam a mesma confirmação de saída, sem trocar a prioridade de cartões, janelas e navegação interna.


## 15/12/2026 — Consolidação definitiva: atualização Android, portal e regressões
- Causa raiz do APK que não atualizava: builds debug (certificado Android Debug, versionCode 1) distribuídos como atualização sobre o oficial (certificado permanente, versionCode acima de 101000). Identidade pública pinada em `scripts/android/release-identity.json`; manifesto completo `android-update.json` validado no CI, no endpoint Cloudflare, no app e no instalador nativo; CI bloqueia debug/certificado divergente/versionCode incompatível; artefato debug renomeado como não oficial; release oficial sem prerelease, com tag versionada e manifesto por último. Endpoint de versão usa o asset via CDN, sem depender da API do GitHub (503 por rate-limit).
- Portal do cliente: `portal_list_contracts` traz acordo e parcelas de cada contrato (antes só o primário); todos os contratos visíveis, inclusive quitados com status próprio, parcelas pagas marcadas e saldos separados por contrato. Migration aditiva `20261215030000`.
- Continuação #174 e alertas legados reconciliados: janelas suspensas/cabeçalhos compartilhados, Voltar fechando janela primeiro, confirmação só na raiz, sem sobreposição Atendimento/menu, alertas legados resolvidos contra a agenda atual.
- Laboratório de regressão do #147: Playwright desktop/mobile em PR/main; regressão de banco manual até existir baseline schema-only validado (limitação registrada, sem declarar conclusão).
- Matriz de rastreabilidade em `docs/MATRIZ_RASTREABILIDADE_20261214.md`. Sem alteração de motores financeiros, ledger, Payment Engine V4 ou cores aprovadas. Rollback por revert; migration do portal é aditiva e retrocompatível.

## 14/12/2026 — Trocar o devedor com fonte original indisponível (candidato)
- Causa: em Ajustar Contrato, `validateLoanForm` exigia que toda fonte das alocações carregadas ainda existisse na lista ativa, mesmo sem mexer em dinheiro; contrato cuja fonte original foi arquivada/removida travava qualquer salvamento (ex.: trocar o devedor) com "Uma das fontes selecionadas não está disponível."
- Correção: na edição, fonte original indisponível é registro histórico preservado e não bloqueia salvar o resto; só bloqueia fonte indisponível escolhida agora, fora das originais, com mensagem dizendo a saída (escolher fonte ativa ou salvar sem trocar as fontes). Redução de capital com fonte original indisponível segue bloqueada (o valor voltaria a ela), com mensagem clara. Criação inalterada. Sem mudança financeira/RPC/migration; principal original e parcelas liquidadas intactos.
- Teste em `tests/financial/loan-origin-and-card-defaults.test.ts`: editar devedor com fonte original ausente salva, trocar para fonte indisponível bloqueia, criação segue bloqueada, troca normal com fonte ativa igual. Validação no aparelho pendente. Rollback: revert.
## 14/12/2026 — Contas e cartões do maior para o menor (candidato)
- Pedido do Sócrates com print da seção Cartões: "Primeiro as contas que tem mais dinheiro e os cartoes que tem mais credito." Ordenação compartilhada nova (`features/wallet/domain/walletOrdering.ts`), só apresentação — nenhum valor, saldo ou regra de cálculo muda.
- Contas pelo saldo disponível exibido (`balance`), maior primeiro: resumo da Visão geral (as 4 de maior saldo) e lista completa (`AccountCardStack`, que já ordenava e agora usa o helper). Cartões pelo crédito DISPONÍVEL exibido (`getCardAvailablePresentation().amount` — "Limite estimado" ou "Disponível · banco …"), não pelo limite total: carrossel do resumo (antes cortava os 4 primeiros sem ordenar; agora os 4 de maior disponível) e lista completa "Ver cartões e faturas" (`BankStack`: fileira web, seleção vertical e sequência do deslize; antes ordem por id com o preferido na frente). Conta arquivada (`archived_at`) e cartão inativo (`status` ≠ `ACTIVE`) nunca lideram; empate estável por nome e id.
- Preservado: o cartão aberto por padrão na lista completa continua sendo o pedido no link, o preferido salvo ou o mais usado — só a ordem da lista mudou, ela não gira mais com a seleção. Helper antigo de ordem por id (`getCardCarouselOrder`) removido; teste do carrossel adaptado para a nova ordem.
- Testes `tests/wallet/wallet-ordering.test.tsx` (maior primeiro nos dois tipos, disponível × limite total, referência do banco mandando na ordem, empate por nome, arquivada/bloqueado/cancelado sem liderar, resumo com top 4, trava nas listas completas), ligados ao `test:wallet-visual-next`. Sem financeiro/RPC/migration. Revisão independente, merge do Sócrates e validação no aparelho pendentes. Rollback: revert.

## 14/12/2026 — Conector do Gemini em Conexões com IA (candidato)
- Nova opção "Conector do Gemini" (`GeminiConnectionSection`) ao lado do prompt de GPT/Claude/Muse, explicando na tela como a pessoa faz, fiel à tela real do Gemini: abrir gemini.google.com/customize/connectors no navegador → + Personalizado → no diálogo "Conectar-se a um servidor MCP", colar a URL do servidor → Avançar → aprovar o consentimento (link pessoal colado só na página de autorização, com confirmação das permissões) → colar as instruções próprias do Gemini na conversa. URL do servidor copiável e sem chave embutida; instruções pós-conexão (`buildGeminiInstructions`) também sem segredo, com as regras de sempre (consultar antes de lançar, confirmar `ok: true`, dinheiro só com pedido claro/aprovação, desfazer, registrar ocorrência, permissões). Aviso discreto de tratar o link pessoal como senha e aviso de disponibilidade: cadastro só pela web, opção pode não aparecer conforme conta/região/idioma.
- A URL é o contrato OAuth da PR #182 (`oauthConnectorUrl()`, `…/functions/v1/capitalflow-mcp`; a conta é ligada pelo consentimento, sem duplicar a implementação OAuth aqui). Estado de produção em 14/12: servidor novo já deployado (v9), mas o cadastro OAuth está em correção (DCR/https) na frente da PR #182; na consolidação de 14/12/2026 a correção foi fechada e validada em produção (MCP v10) e `GEMINI_CONNECTOR_ENABLED=true`: a seção oferece o passo a passo completo com cópia da URL e das instruções. Fluxo por prompt de GPT/Claude/Muse inalterado, por decisão do dono. Sem mudança financeira/RPC/migration/escopos. Testes em `tests/integrations/chat-connector.test.ts`: seção/passo a passo presentes, URL e instruções sem chave em todos os escopos, estados antes/depois da ativação (render) e prompt existente intacto. Validação no aparelho pendente. Rollback: revert.
## 14/12/2026 — MCP: acesso total à conta pessoal + OAuth para o Gemini (candidato)
- Causa do Gemini não conectar: ele só aceita MCP remoto com OAuth (discovery RFC 9728/8414, registro dinâmico DCR e PKCE); o conector só tinha o link pessoal `cfk_` no caminho/Bearer, que Claude/ChatGPT aceitam. Agora a Edge Function `capitalflow-mcp` publica os metadados sob o caminho da função, responde 401 com `WWW-Authenticate`, registra clientes (públicos, redirect https/loopback) e tem página de consentimento onde o dono cola o link pessoal e confirma os escopos. O access token OAuth (`cfo_`, 1h + refresh de 90 dias sem rotação) nasce com escopos contidos nos do link, auditado no mesmo `integration_tokens` e revogado junto com ele; token existente não ganha poder novo e Claude/ChatGPT seguem iguais. Limite registrado: a raiz `*.supabase.co` não é nossa, então `.well-known` da raiz não existe — a descoberta vai pelo cabeçalho; domínio próprio/proxy é a saída se algum cliente insistir na raiz.
- Acesso total à Carteira via MCP: 26 → 48 ferramentas. Novas leituras: extrato filtrado com totais, categorias, fatura detalhada, próximos vencimentos, simulação de modalidades (conta à vista x cartão: fechamento, vencimento, limite, reserva) e documento extrato/resumo mensal/contas a pagar em estruturado + texto pt-BR + CSV (PDF fora, documentado). Novas escritas: editar/excluir lançamento, conta e cartão criar/editar/arquivar, ajuste de saldo como lançamento auditável, cancelar conta a pagar, recorrências criar/editar/pausar/gerar vencimentos, cancelar/efetivar agendamento. Negócio (clientes/contratos) sem ampliação de escrita. Destrutivo exige `confirmar=true` no servidor; toda escrita aceita `chave_idempotencia`; annotations fiéis e `structuredContent`; `instructions` do initialize ricas em pt-BR (consultar antes, melhor modalidade, não duplicar, saldo antes/depois, documentos).
- Correções da revisão independente de segurança (mesma PR, sem P1): (1) `chave_idempotencia` de verdade nas criações de conta/cartão/cliente/conta a pagar/recorrência — resultado original em `integration_idempotency` escopado ao token, replay devolve o mesmo id (`replay_idempotente=true`), mesma chave com argumentos diferentes é erro, retries simultâneos serializados por trava consultiva; (2) `editar_cartao{situacao:'CANCELED'}` exige `confirmar=true` igual a arquivar (sem confirmar nada muda) e situação inválida é recusada; (3) DCR sem teto permanente: limite de 20 registros/hora por origem (hash do IP), cliente sem uso expira em 7 dias e sob pressão saem os não usados antigos — cadastro legítimo não trava; (4) `efetivar_agendamento` e `ajustar_saldo_conta` sobem de `write` para dinheiro (`money` com aprovação no app, com resumo próprio, ou `money_direct`); (5) totais do extrato/documento sem dupla contagem: gasto conta na compra, pagamento de fatura é liquidação (sinal 0, `total_pagamentos_fatura` à parte). P3: `code_verifier` PKCE validado (43–128, conjunto RFC 7636), `client_name` sanitizado e consentimento avisando que o nome é declarado/não verificado, `money_direct` nunca pré-marcado no consentimento, colar a URL inteira do prompt extrai o `cfk_`, CSV com formula injection escapada, documento truncado com aviso explícito (texto, CSV e campos `truncado/exibidos`) e resumo por categoria sobre o filtro inteiro. Testes novos travando cada ponto em PGlite + unitários. Re-revisão (delta final): o limite do DCR era check-then-act sem trava e origem ausente era ilimitada — agora contagem+insert serializam por travas consultivas de transação (global + por origem, nessa ordem) e origem ausente cai no balde comum `sem-origem` com o mesmo limite de 20/h; origem vira HMAC do IP com a service role key já presente na Edge (sem secret novo; SHA-256 puro de IPv4 era reversível). P3 do mesmo delta: `saldo_real` do ajuste e valor do `efetivar_agendamento` com o mesmo teto do `amount_arg` (R$ 999.999.999,99) no resumo de aprovação e na execução (resumo nunca mostra `R$ ########`); sinal/tipo do extrato, documento e `ultimos_lancamentos` pela direção (só `to_account` = entrada — `LOAN_REPAYMENT`/`CAPITAL_SYNC` positivo deixam de cair como despesa); categoria `Cartao de credito` (marcador legado de pagamento de fatura) reservada na edição de lançamento, para não esconder saída de `total_saidas`. Testes novos travando cada ponto (trava conferida em `pg_locks` + ordem no código, pois o PGlite de conexão única não reproduz a corrida entre conexões).
- Migration `20261214180000` aditiva/idempotente (tabelas OAuth com RLS sem acesso do navegador, RPCs só `service_role`, `integration_call` aceitando `cfk_` e `cfo_`, `integration_execute` expandido reusando as RPCs canônicas). Tela Conexões com IA ganha o endereço do Gemini na ajuda e rótulos das ferramentas novas; prompt do assistente ganha a regra de modalidade/documento/destrutivo. Testes: protocolo/OAuth unitários e SQL real em PGlite (DCR, consentimento limitado ao link, PKCE, refresh, revogação em cascata, escopo negado, destrutivo sem confirmação, idempotência, CRUD/extrato/documento/fatura/simulação, isolamento por dono, migration rodada duas vezes), ligados ao `test:mcp`. Estado pós-deploy (14/12/2026, ok do dono): migration `20261214180000` aplicada e conferida em produção e Edge Function v9 deployada do SHA `5209b3ff` (PR #182 aberta, não mergeada); initialize/instructions, tools/list (48), link `cfk_` antigo e escopo negado validados. A validação no Gemini achou 2 bugs, sem rollback: (1) `POST /oauth/register` quebrava — `gen_random_bytes` (pgcrypto) vive no schema `extensions` e as funções rodam com `search_path public,pg_temp`; (2) o discovery anunciava `http://` (req.url chega http atrás do proxy do Supabase). Correção nesta branch, pendente de revisão independente antes de aplicar/deployar: migration corretiva nova `20261214182000` (a `...180000` aplicada não foi editada) qualificando `extensions.gen_random_bytes(...)` em `integration_oauth_register`/`integration_oauth_secret` — qualificar em vez de pôr `extensions` no `search_path`, para não ampliar a resolução de nomes das funções security definer; corpo do register idêntico exceto a qualificação — e base anunciada sempre https (`httpsBaseUrl`: discovery, resource_metadata, endpoints, iss e OpenAPI; loopback de dev preservado). Testes travando os dois: PGlite com stub em `extensions` reproduz a falha do DCR sem a corretiva e passa com ela (corretiva rodada duas vezes), discovery https a partir de base http. Pendente: revisão independente, aplicar a corretiva, redeploy, revalidar no Gemini e merge dele. Rollback: revert; tabelas OAuth aditivas podem ficar inertes.

## 14/12/2026 — Anti-fechar acidental nos formulários de valores (candidato)
- Pedido do Sócrates com print da tela Receita: fechar janela de lançamento/edição com alterações não salvas pede "Descartar alterações?" ("Continuar editando" preserva tudo; "Descartar" fecha), no padrão visual do aviso de saída. Gatilhos: X, Cancelar, toque fora da janela, Esc e voltar do Android/navegador. Formulário limpo fecha direto e salvar com sucesso não pergunta.
- Correções da revisão independente (mesma PR): fechamento guardado exposto aos descendentes do `Modal` via contexto (`GuardedCloseProvider`/`useGuardedCloseRequest`/`GuardedCloseButton`) — os botões próprios que fechavam direto agora passam pela guarda (Fechar da renegociação, Cancelar de Antecipar parcelas, Fechar do gerenciar recorrência e Concluir do depósito PIX); "Editar fonte de capital" (`pages/SourcesPage.tsx`) entrou na cobertura; toque fora só fecha se o gesto começou fora (pressionar dentro e soltar fora não fecha) no `Modal`, nos sheets e na confirmação; troca de aba preserva o preenchido em Transferir/Movimentar (valor/descrição) e Receber valor (abas montadas, sem reset da fotografia); `busy` durante salvar/gerar em depósito PIX e lançamento pendente (situação inicial do cartão já tinha); Tab preso nas opções da confirmação. Trava estática nova reprova botão Fechar/Cancelar/Concluir direto dentro de Modal guardado (allowlist só para sub-confirmações internas) e foi verificada falhando nos bypasses originais e na ausência de guarda em SourcesPage; fotografia exercitada com DOM mínimo falso (repo sem jsdom).
- Mecanismo compartilhado `components/ui/unsavedChangesGuard.tsx` + opt-in `guardUnsavedChanges` no `Modal`: fotografia dos campos ao abrir (data de hoje, pré-seleções e edição carregada não marcam sujo), sujo explícito nas abas de Transferir/Movimentar e Despesa rápida. Cobertura: receita/despesa/transferência/pagamento/recebimento em conta, receber valor, despesa rápida e edição de lançamento, contas (nova/editar/reajustar saldo/saldo inicial/pendente), cartões (novo/editar/situação inicial/dados completos/fechamento e correção de fatura/pagar fatura/antecipar parcelas), dívidas e recorrências, contrato (novo/ajustar, anexos incluídos), recebimento e condição de recebimento, acordo/renegociação, aporte/resgate/fonte/cadastro, cobrança e depósito PIX. Sem mudança financeira/RPC/migration. Teste `unsaved-changes-guard` no gate de arquitetura; validação no aparelho pendente. Rollback: revert.
## 14/12/2026 — Conexões com IA abrem pela sessão, sem depender da Carteira (candidato)
- Causa: Perfil → Conexões com IA só abria com o módulo Carteira ativo **e** `auth.uid()` igual a `activeUser.id`; este último é `perfis.id`, identificador diferente da sessão, então o dono caía em "Acesso às integrações indisponível para esta conta." sem saída. Correção: gate somente de sessão autenticada (`profileChatConnectionsGate`), com estados de carregando, erro e sessão inativa com "Tentar novamente"; troca de conta recarrega e remonta a lista pela sessão. Listar/revogar já eram protegidos por RLS/RPC do dono. Sem mudança de escopos padrão, RPC, RLS, migration ou dado. Pendência de backend registrada: `create_integration_token` e `integration_decide` ainda exigem Carteira ativa via `can_access_personal_wallet()`. Rollback: revert deste commit.
## 14/12/2026 — Prazo extra do contrato (candidato)
- Nova situação "Prazo extra": cliente ganha até a data combinada sem alertas nem cobrança. Por padrão não congela nada (juros, multa e mora continuam correndo; nenhum cálculo muda). Opção "Congelar tudo" (desligada por padrão) fotografa o total devido da concessão e impõe o valor nos recebimentos reutilizando a condição de quitação por parcela (desconto zero, validade = prazo); vencido o prazo sem quitação, encargos voltam a contar normalmente. Congelamento bloqueado em contrato em acordo, só-capital ou com condição manual ativa, para não misturar valores combinados.
- Fonte única no Supabase (compartilhada com o SimpleCapital): colunas `prazo_extra_*` em `contratos`, RPCs atômicas/idempotentes `set_contract_extra_term_v1`/`cancel_contract_extra_term_v1` e histórico/auditoria em `contract_extra_term_history` com RLS (migration `20261214120000`, 100% aditiva e idempotente; nenhuma RPC existente alterada). Frontend tolera a ausência das colunas/RPC antes da migration, com erro claro ao tentar dar prazo.
- Classificação visual `PRAZO_EXTRA` (depois de quitado/arquivado, antes de atrasado/crítico/renegociado-atrasado), filtro próprio com contagem, selo "Prazo extra até DD/MM" (+ "congelado") no card e nos detalhes, estatísticas fora de atraso, notificações e cobrança automática diária pausadas, retorno automático ao atraso após a data (derivação por data de Manaus, sem job). Ação "Dar prazo extra" no card e nos detalhes, modal no padrão suspenso com seletor de data, toggle, prévia do valor congelado e observação até 500 caracteres.
- Correção da re-revisão (P1 diário): no diário livre/fixo (`DAILY_FREE`/`DAILY_FIXED`) o juro diário acumulado até a concessão não está materializado em coluna nenhuma, e o snapshot congelaria a menor. A RPC agora reproduz o motor centavo a centavo (diária `round(capital restante × ((taxa/30)/100), 2)` × dias decorridos até hoje em Manaus, mesma fórmula/arredondamento float8 do `calculateDailyFree`), materializa o acumulado em `late_fee_accrued` antes de criar a condição (bucket que motor e `prepare_installment_for_online_payment` ignoram no diário, sem dupla contagem ao expirar/cancelar, e que os recebimentos integral/parcial da condição alocam como encargo) e corrige condição+histórico na mesma transação se a sincronização de multa/mora da v3 inflar o valor (percentuais que o motor ignora no diário), abortando se não conferir com o total do motor. Prévia do modal no diário passa a ser o total do motor (`calculateTotalDue`). Sem congelar, nada é materializado. Contrato da RPC inalterado (assinatura/retorno iguais; SimpleCapital não precisa mudar).
- Testes: `tests/financial/extra-term.test.ts` (classificação/filtro/cobrança/expiração/prévia/bloqueios; prévia diário livre/fixo igual ao motor, com parcial já pago) e `tests/financial/extra-term-sql.test.ts` (SQL real via PGlite: concessão, congelamento, alteração sem recalcular, descongelar, cancelar, idempotência, validações, migration rodada duas vezes; snapshot diário livre/fixo igual ao motor e à prévia, com stub fiel da v3/v4 incluindo sincronização de multa/mora), ligados ao `test:financial`.
- Revisão independente (reprovado p/ aplicar, corrigido): replay idempotente só após lock+autorização e com mesma ação/parâmetros (reuso entre ações ou com parâmetros diferentes é erro sem efeito; retry tardio devolve o resultado gravado; corrida vira erro claro); grants de escrita do histórico revogados de authenticated/anon antes do SELECT; condições do congelamento casadas pela nota-marcador (condição manual com mesma validade não é tocada) e erro claro ao estender sem condição ativa; congelar por service_role/delegado sem permissão de condição falha com erro claro; app reusa o mesmo `p_request_id` em retry com mesmos parâmetros; prévia alinhada às exclusões do snapshot e rotulada como estimativa do total de todas as parcelas abertas; valor exibido como "da concessão"; lucro a receber limitado pelo valor congelado. Limitação herdada documentada: parcial durante o congelamento + expiração pode fazer encargos já pagos voltarem no recálculo desde o vencimento (maquinaria atual da condição; correção exige substituir função central de recebimento e a prévia — decisão do proprietário), com aviso no modal. Pendente: revisão independente, aplicação da migration em produção pela coordenação após revisão/testes, merge decidido pelo proprietário e validação no aparelho. Rollback: revert do código; colunas/tabela aditivas podem ficar inertes ou ser removidas depois.
- Correção final pré-merge (P1 do cliente, re-revisão): o mapa de `p_request_id` do app nunca invalidava após sucesso — cancelar o prazo, dar prazo novo e cancelar de novo na mesma sessão (motivo fixo do modal) reusava o id do primeiro cancelamento, a RPC devolvia o replay `already_processed` e a UI fechava como sucesso com o prazo ainda vigente; idem dar prazo com os mesmos parâmetros após cancelar. Agora a chave é apagada após sucesso confirmado e mantida em erro/resposta vazia (retry legítimo reusa o id); service virou factory com RPC injetável (`createExtraTermService`) e os testes cobrem cancelar→dar→cancelar, dar→cancelar→dar mesmos parâmetros, retry após erro e ambiguidade. Conflito com a `main` (#178) resolvido preservando os dois lados nos registros. Migration `20261214120000` APLICADA em produção pela coordenação após a re-revisão aprovada com ressalvas e verificada (colunas/RPCs/RLS/grants e smoke com rollback); nenhuma migration nova nem alteração na aplicada. Merge segue decisão do proprietário; validação no aparelho pendente.

## 14/12/2026 — Confirmação de saída única
- Quem confirma a saída no diálogo do app (Voltar na página inicial) não recebe a confirmação nativa do navegador de novo; o aviso ao fechar continua valendo para fechamento direto. Sem mudança financeira/RPC/migration.

## 14/12/2026 — Aviso ao fechar e observação limitada
- Web autenticada avisa antes de fechar a aba/janela (`beforeunload`); Voltar na página inicial já pedia confirmação de saída no app e na web. Campo de observação da condição de recebimento limitado a 500 caracteres, igual ao backend, sem erro genérico. Sem mudança financeira/RPC/migration. Teste de arquitetura `exit-warning` ligado ao gate.

## 14/12/2026 — Cabeçalhos padronizados e janelas suspensas
- Componente compartilhado `Modal`: toda janela de subpágina agora é suspensa (margem, cantos arredondados, safe-area, rolagem interna), não mais tela cheia no celular. Cabeçalho único com ícone redondo e animação de abertura (`cf-icon-header-in`), respeitando movimento reduzido. Ícones adicionados onde faltavam: Registrar recebimento, Mensagens do contrato, Notas e Renegociar dívida. Sem mudança financeira, RPC ou migration. Testes do Modal atualizados travando o padrão.
## 13/12/2026 — Atendimento e menu de módulos (candidato)
- Fechamento mútuo entre atendimento modal e menu de módulos, sem sobreposição residual; preserva navegação e mensagens. Teste de rodapé do cartão atualizado para ação única padrão e duas ações explícitas, com teste de renderização adicional. Gate anterior reprovou nesse contrato visual; nova execução e revisão pendentes. Sem alteração financeira ou banco. Rollback por revert.

## 13/12/2026 — Proteção de saída web e cabeçalhos (candidato)
- Confirmação nativa do navegador na saída do documento autenticado, sem interferir em navegação interna; saída e atualização explícitas têm permissão única temporária. Ícones próprios em recebimentos/mensagens e cabeçalhos Dossiê, módulos e detalhes do contrato. Sem alteração financeira. Testes adicionados, execução integral/revisão e validação em navegador pendentes. Rollback por revert.

## 13/12/2026 — Janelas e cabeçalhos compartilhados (candidato)
- Modal flutuante por padrão, ícones circulares animados compartilhados e rodapé sem cancelamento automático; exceções explícitas de câmera e documentos. Notas e renegociação compactadas; subpáginas tituladas da Carteira usam PageHeader. Sem alteração de regras financeiras ou dados. Testes atualizados; execução integral, revisão e validação visual pendentes. Rollback por revert.

## 13/12/2026 — Retorno web e recebimento de acordo (candidato)
- Proteção de retorno no painel web autenticado após interação, janela flutuante de acordo, ação fixa e campo monetário em centavos. Preservados destino e RPC de pagamento. Inspeção estrutural PASS; CI, revisão independente e navegador/aparelho pendentes. Quitação total com desconto de principal exige operação contábil própria e permanece pendente; nenhuma alteração de dados. Reversão por revert.

## 13/12/2026 — Recebimento rápido flutuante (candidato)
- Janela compacta no padrão compartilhado, ação fixa no rodapé sem fechar redundante, calendário único e data civil de Manaus. Campo Quitar por e prévia obrigatória SETTLE preservados. Sem mudança de RPC, descontos, ledger ou dados. Verificação estrutural local PASS; suíte integral, revisão independente e visual em produção pendentes. Rollback: revert deste commit.

## 13/12/2026 — Restaurar fundo histórico (candidato)
- Recuperadas as cores do HTML, carregamento e manifests anteriores ao PR #167 (base 31bc46e), inclusive splash nativa. Mantidas as classes históricas do painel, navegação e cabeçalho; marca transparente e ícone azul preservados. Sem alterações financeiras. CI, revisão independente e validação visual de produção pendentes.

## 13/12/2026 — Condição e recebimento por valor negociado (candidato)
- Valor final editável, quitação negociada com revisão SETTLE, opções compactas e proteção transacional de divergência de saldo por nova RPC compatível. Migration e testes de execução ainda pendentes de homologação; não altera dados históricos.

## 13/12/2026 — Restaurar janela da condição de recebimento (candidato)
- Modal flutuante, sem Voltar redundante no rodapé, campos de data com aparência nativa removida e calendário preservado, novas condições com datas atuais e textos compactos. Sem alteração do motor financeiro ou RPC.

## 13/12/2026 — Portal do cliente: integridade dos contratos (candidato)
- Corrigida associação de parcelas pelo loan_id; seleção e saldo de cada contrato independentes, inclusive parcelados. Dados incompletos não aparecem como liquidados. Cache financeiro antigo invalidado. Sem alteração de dados ou cálculos financeiros. Fixtures sintéticas e changelog interno alinhados; Quality Gates e Android aprovados no candidato 801f133; revisão do código abfeaa5 sem apontamentos. Reconciliação com a main exige novos gates.

## 13/12/2026 — Marca integrada às superfícies (candidato)
- Símbolo CF transparente no login, cabeçalho e carregamento, sem quadrado escuro. Ícone Android/PWA com gradiente azul próprio e máscara adaptativa. Carregamento original preservado em azul-marinho, sem intro adicional. Geometria oficial, logotipos personalizados, dados e assinatura preservados.

## 13/12/2026 — Restaurar animação do carregamento existente (candidato)
- Removida a introdução independente, desenho de moedas, vídeo, temporizadores e botão Pular abertura. Restaurada a sequência histórica CapitalFlow → CF diretamente no LoadingScreen, com transição suave e movimento reduzido. Sem atraso artificial, alteração de autenticação, marca, FAB ou regras financeiras.

## 13/12/2026 — Finalização de recebimento, conexões IA e abertura (candidato)
- Recebimento compactado, máscara pt-BR com estado decimal canônico, impacto legível e seleção de encargos explícita. Dispensa compartilhada mais compacta, valores e cálculos preservados.
- Conector em Perfil → Integrações, rota explícita preservada na hidratação e corrigida a ordem da declaração da visão pública.
- Abertura animada local com retorno Android independente da montagem do App durante MFA. MP4 original permanece pendente; sem alteração de marca, FAB, assinatura, dados ou regras financeiras.

## 13/12/2026 — Abertura animada CF (candidato)

- Intro local de aproximadamente 4 segundos: arco financeiro com moedas e gráfico dissolve no monograma oficial. Alternativa vetorial explícita enquanto o MP4 original não está no GitHub; não representa reprodução do vídeo original.
- Quando incluído, o MP4 original é selecionado no build e validado por SHA-256. Sem arquivo, não há requisição de vídeo inexistente. Intro dispensável, respeita links profundos e movimento reduzido; autenticação independente.
- Testes estruturais e CI solicitados; sem alteração de FAB, marca, dados ou assinatura.

## 13/12/2026 — Conexões com IA: tela compacta e navegação (candidato)

- Removida apresentação redundante; conexões e permissões resumidas, ajuda e auditoria recolhíveis. Nova conexão gera um único prompt com chave pessoal e instruções; recuperação por cópia manual quando necessário. Botão Voltar usa SystemBackButton à esquerda e retorna à Carteira se não houver histórico.
- Permissões, revogação, aprovações e serviços permanecem inalterados. Segredo não persistido. CI, revisão independente e inspeção visual pendentes.

## 13/12/2026 — Identidade visual CF (candidato)

- Monograma da referência final com terminal superior côncavo do C e folha verde-esmeralda, aplicado ao login, cabeçalho, carregamento, favicon, PWA e geração Android. FAB circular original preservado.
- O FAB não consome Escape nem altera foco com qualquer diálogo sobreposto, inclusive notificações. Teste Android atualizado para a geometria canônica de quatro caminhos e dois gradientes; mantidos os controles de densidade, geração e empacotamento.
- Abertura estática com fundo #060D1A. O vídeo original continua isolado no PR #165 com teste obrigatório de integridade, pois o MP4 ainda não está no GitHub. Esta entrega não inclui nem promete reprodução do vídeo.
- Revisão e CI da árvore combinada pendentes. Sem alteração de dados, autenticação, pacote ou certificado.

## 13/12/2026 — Restauração integral dos atalhos flutuantes (candidato)

- Restaurado o FAB circular vertical do commit c4a67c2, com três atalhos, cores, contadores e controle discreto X/+; recolhido deixa apenas o botão pequeno, sem menu ou rótulo visível. Estado preservado enquanto a tela troca dentro do AppShell, com retorno Android e condições de exibição atuais mantidos.
- Sem alteração de WhatsApp, regras financeiras, marca ou banco. Verificações estruturais; CI, revisão independente, compilação e aparelho pendentes.

## 13/12/2026 — Detalhes do contrato: resumo e ações rápidas (código em validação)

- Saldo total em destaque, composição da dívida em linhas compactas com ícones e tipografia numérica; multa sem destaque de alerta quando zerada ou em modo de privacidade.
- Cobrar, Pix, Editar e Extrato usam o mesmo componente de ação, com alvos maiores, contraste, foco e estados indisponíveis preservados. Sem mudanças nos cálculos, histórico, callbacks ou banco.
- Verificações estruturais sobre fontes; CI, revisão independente e inspeção em dispositivo pendentes. Rollback por revert.

## 12/12/2026 — Ações rápidas e importação de WhatsApp (código em validação)

- FAB independente com atalhos, contadores, ícones e fechamento ao tocar fora/voltar; preserva callbacks e restrições de módulo.
- Cadastro e formulário de empréstimo usam seleção explícita de um contato, incluindo ponte Android e alternativa manual quando indisponível; sem acesso geral à agenda, gateway ou envio de mensagens.
- Testes estruturais adicionados; RED estrutural observado, suíte completa e compilação Android ainda não executadas. Sem alterações no banco ou nas regras financeiras.

## 11/12/2026 — Navegação web e carregamento dos módulos

- A barra superior do desktop volta a incluir abas padrão ausentes em preferências antigas, mantendo a ordem personalizada. A lista de módulos distingue “Carregando” de “Salvando”; sessão, acesso, consulta e gravação sem resposta encerram após 15 segundos e apresentam orientação para tentar novamente.
- Testes `test:module-store`, TypeScript e `git diff --check` aprovados localmente; teste de navegação focado em execução após a correção. Sem mudanças de banco ou regras financeiras.

- Conexão com a IA mais simples: ao criar o link, o botão "Copiar instruções para a IA" copia um texto único com o endereço (já com a chave), como conectar e as regras (só a conta pessoal, consultar antes de lançar, nunca afirmar sem confirmação, aprovação no app para dinheiro, desfazer em caso de erro, reportar problemas). Cópias separadas de endereço e chave foram removidas; links revogados somem da lista de conexões. Texto montado em `features/wallet/domain/assistantConnectionPrompt.ts`; teste em `tests/integrations/chat-connector.test.ts`. Sem mudança no banco.

## 10/12/2026 — Contratos arquivados e confirmação de doações

- Contratos arquivados mantêm o saldo residual visível no cartão e nos detalhes, sem ações de pagamento, cobrança ou renegociação; grupos de clientes consideram apenas contratos ativos nos totais e exibem estado próprio quando só há contratos arquivados.
- Webhook de doações SimpleCapital valida pagamento e valor no `payment_check`, direciona a notificação apenas ao perfil administrador configurado de forma inequívoca e usa IDs/dedupe estáveis para suportar reentrega. Comprovantes do payload não confiável não são repassados.
- Sem migration, alteração de RLS, lançamento contábil ou chamada de cobrança. Testes automatizados cobrem saldo, agrupamento, pagamento pendente/inválido, centavos e idempotência. Deploy e CI serão registrados após confirmação.

## 10/12/2026 — Sincronização sem sessão válida

- A sincronização remota para antes de consultar `clientes` quando não há sessão autenticada vigente; os dados locais são preservados e o estado fica marcado como pausado.
- Ao restaurar a autenticação, o app tenta sincronizar novamente. Não houve concessão de acesso `anon` nem alteração de RLS ou dados.
- Evidência do Supabase: GET `/rest/v1/clientes` falhava com SQLSTATE 42501 sob o papel `authenticator` (requisições HTTP 401); grants para `authenticated` estão presentes. Teste adicionado para sessão ausente/expirada e preservação do cache.

## 10/12/2026 — Loja de módulos por perfil

- Jurídico, Simulador, Minha Carteira e Chat agora têm ações explícitas de Instalar/Desinstalar no menu e na Loja; o estado é salvo por usuário autenticado no Supabase.
- A tela “Módulos” usa ícone próprio. Desinstalar oculta a função e bloqueia a rota, mantendo os dados. SimpleCapital permanece em preparação.
- Usuários existentes mantêm módulos disponíveis; novos começam pelo fluxo básico de empréstimos. Flow e DRE ficam preservados para atuais, fora do catálogo inicial.
- Migration `20261210222905_user_module_installations.sql`; testes de schema, autorização, rotas e UI executados. Revisão independente encontrou e orientou correção no isolamento de sessão durante troca de conta.

## 10/12/2026 — Rótulo da gaveta atualizado

- O cabeçalho da navegação lateral agora identifica a área como “Módulos”, usa ícone próprio e mostra os recursos disponíveis como “Instalado”, em vez de “Menu principal”/“Ativo”. O nome acessível também descreve módulos e configurações.

## 10/12/2026 — Módulos organizados no menu lateral

- A gaveta lateral agora destaca Jurídico, Simulador, Minha Carteira e Chat como módulos ativos; Perfil e Ajustes fica separado. SimpleCapital aparece como “Em preparação” até a integração existir. Os demais destinos continuam disponíveis nas páginas e navegações próprias; não foi alterado controle de acesso nem rota financeira.

## 10/12/2026 — Cabeçalho mais legível e recuperação da Carteira

- Estados ativos do cabeçalho agora usam superfícies sólidas e discretas, sem gradientes ou brilho decorativo. Metadados ganharam tamanho e contraste mais legíveis; o nome da aplicação e os controles seguem compactos.
- Falhas de atualização na Visão geral da Carteira oferecem nova tentativa no próprio aviso, com estado de carregamento e suporte a movimento reduzido.
- Nenhuma regra, cálculo, operação financeira ou dado foi alterado.

## 10/12/2026 — Transferência disponível nas ações rápidas

- O menu contextual da Carteira agora abre o fluxo existente de transferência/movimentação entre contas. O modal carrega contas, cartões e faturas sob demanda, oferece cancelamento acessível durante a carga e atualiza a Carteira após salvar. Navegação do menu por setas, Home/End e restauração do foco ao fechar.
- Reaproveita AccountMovementModal e os serviços atuais; sem nova RPC, migration, regra financeira ou gravação paralela.

## 09/12/2026 — Notas promissórias geradas sob demanda

- A tela deixou de tratar cada contrato ativo como se já tivesse uma nota. Agora lista apenas documentos promissórios existentes e permite escolher um contrato com capital em aberto para gerar e registrar uma nota vinculada.
- A geração usa o RPC jurídico existente e salva o documento no histórico. O template de impressão foi corrigido para gerar uma nota promissória. Nenhuma nota foi criada automaticamente nesta alteração.
- O seletor da Confissão de Dívida agora mostra apenas clientes com contratos ativos; clientes sem contrato, contratos quitados e arquivados não entram na lista.
- A emissão de notas promissórias exige cidade/UF do credor e os dados obrigatórios, sem presumir Manaus/AM.
- A migration `20261209193000` para limitar `get_accessible_ids()` foi sincronizada com o repositório; a versão já consta como aplicada no Supabase de produção.

## 09/12/2026 — Fluidez, limpeza visual e feedback instantâneo na Carteira

- **Limpeza visual (`/unslop` + `/impeccable`):** removidos cabeçalhos com gradiente/`bg-clip-text` em `Modal.tsx`, blobs `blur-[60px]` e classes dinâmicas em `StatCard.tsx`, salto lateral em `.responsive-card` (`index.css`), `animate-bounce` e empilhamento de 4 FABs em `AppShell.tsx` (agora consolidados em 1 botão contextual expansível), além de compactação de `NavHub.tsx` (removendo o atalho `FLOW` que abria a tela mockada `ExtratoPage` com valores fictícios, mantendo apenas o Extrato real `DOSSIER`) e banner único de status em `WalletModule.tsx`.
- **Lançamento rápido + overlay otimista em memória:** adicionado `features/wallet/services/walletOptimisticOverlay.ts` integrado ao `walletRepository.ts` e `useWalletSnapshot.ts` (delta em centavos somente em memória, rollback automático na falha, isolamento por usuário/sessão, limpeza no logout; IndexedDB permanece somente leitura autoritativa).
- **Ergonomia de despesa e calculadora:** descrição opcional em `QuickExpenseModal.tsx` com fallback não ambíguo (nunca grava `"Outros"`), faixa de operadores sempre visível ao digitar expressões em `FinancialCalculatorInput.tsx` (`tabular-nums`), FAB da Carteira sem gradiente neon (`WalletExpenseFab.tsx`), e remoção do código morto `QuickWalletActionsModal.tsx`.
- **Extrato Financeiro (DRE) 100% real:** substituído o stub com valores chumbados em `features/finance/extrato/hooks/useExtrato.ts` pelo cálculo real via `calculateFlowDre` e `classifyLedgerEntry` sobre o ledger dos contratos (`loans`), com filtro por período (Manaus), variação real em relação ao mês anterior, listagem navegável das operações e retorno do atalho `Extrato Financeiro` no `NavHub.tsx`.
- **Paridade de menus Web ↔ Mobile e limpeza de telas estáticas:** liberado o botão do Menu Principal (`HeaderBar.tsx` + `NavHub.tsx`) também no mobile, garantindo acesso a Inteligência (`REPORTS`), Perfil e Ajustes (`PROFILE`), Simulador, Extrato Financeiro e Administração (`PLATFORM_ADMIN`) sem quebrar a `BottomNav`. Removido o atalho enganoso `SETTINGS` (que abria a página estática "Sobre o CapitalFlow"), redirecionando acessos legados para `PROFILE`.
- **Unificação com melhorias visuais da Carteira (Codex):** integradas as simplificações em `AccountCardStack.tsx`, `CardInvoiceStatement.tsx`, `CategoryBreakdownPanel.tsx`, `WalletInsightsButton.tsx`, `WalletInsightsPanel.tsx`, `WalletCardsPage.tsx`, `WalletOverviewPage.tsx` (prévia compacta de 5 compromissos com "Ver todos"), `WalletModule.tsx` (`StateCard` sóbrio) e `index.css` (extrato móvel com superfícies sólidas sem filete colorido).
- Nenhuma RPC financeira, regra do Motor V4, InfinitePay, Portal ou ferramenta MCP foi alterada pela melhoria visual da Carteira. Rollback: reverter os componentes e registros descritos nesta alteração.

## 09/12/2026 — Caixa Livre deixa de reutilizar saldo legado

- O cartão e o resgate agora usam exclusivamente a fonte ativa canônica de Caixa Livre. Sem essa fonte, o valor disponível é zero; o campo legado `interest_balance` não é tratado como dinheiro resgatável.
- “Recalcular contratos” não regrava mais o saldo do perfil a partir de um ledger parcial. O saldo segue sendo atualizado pelas operações financeiras transacionais. Nenhum saldo ou histórico foi alterado por esta mudança.

## 09/12/2026 — Caixa Livre sem soma de fontes indevidas

- O saldo exibido e a origem usada para receber juros/multas agora reconhecem somente uma fonte marcada como Caixa Livre ou com nome exato `Caixa Livre`; fontes chamadas “Disponível”, “Lucro” ou “Balance” não entram mais por coincidência de texto.
- Quando houver mais de uma fonte candidata, o cartão usa uma única fonte, igual ao resgate, que debita somente a fonte primária. Fontes arquivadas e de teste também ficam fora.
- Nenhum saldo, recebimento, transferência, histórico, RPC, migration ou RLS foi alterado. Rollback: reverter `utils/profitBalance.ts`, `services/payments/paymentWallets.ts` e os registros desta alteração.

## 08/12/2026 — Store e conexões de IA amadurecidas

- A Store passou a diferenciar módulos nativos disponíveis por padrão, controles por perfil ligados ao contrato de acesso e futuras ferramentas que serão adicionadas ao catálogo.
- A conexão com Claude e ChatGPT agora começa somente com consulta, explica permissões antes da criação do link e reforça que lançamentos e dinheiro permanecem sob aprovação da pessoa.
- Nenhuma RPC, migration, RLS, regra financeira ou dado histórico foi alterado. Rollback: reverter `pages/PlatformAdminPage.tsx`, `features/wallet/pages/WalletIntegrationsPage.tsx` e os registros correspondentes.

## 08/12/2026 — Estabilização de datas Manaus, segurança de dependências e UX de Compromissos

- Corrigidos os últimos 7 arquivos que ainda usavam data UTC (`new Date().toISOString().slice(0, 10)`) para usar a data civil canônica `America/Manaus` (`businessDateInManaus`), zerando os 10 TODOs de `tests/audit/business-date-consistency.test.ts` (23/23 pass).
- Resolvidas as 7 vulnerabilidades de produção do `npm audit --omit=dev` (2 HIGH, 5 MODERATE) via overrides transitivos em `package.json` (`archiver`, `unzipper`, `minimatch`), mantendo `exceljs@4.4.0` sem regressão na leitura/escrita `.xlsx`.
- Em Minha Carteira → Compromissos: resumo móvel compactado para uma faixa única, botões explícitos `+ Nova dívida` e `+ Nova recorrência` adicionados nos cabeçalhos das seções, e arredondamento corrigido para nunca exibir `100% pago` enquanto houver valor em aberto.
- Nenhuma RPC, migration, RLS ou regra financeira foi alterada. Rollback: reverter este commit; sem reversão de dados.

## 08/12/2026 — Store de módulos na Administração

- A Administração ganhou a Store CapitalFlow, com catálogo dos módulos oficiais, contagem de perfis ativos e atalho para o controle real por usuário.
- Jurídico, Simulador, Chat e Nova ferramenta foram incluídos como planejamento explícito, aguardando registro de feature, rotas e contratos de backend; não há controles falsos de ativação.
- Nenhuma RPC, migration, RLS, regra financeira ou dado histórico foi alterado. Rollback: reverter `pages/PlatformAdminPage.tsx` e os registros correspondentes.

## 08/12/2026 — Central financeira no Perfil

- A seção Financeiro & Metas ganhou uma visão read-only com saldo consolidado das fontes, valores a receber, lucro projetado, tendência de entradas/saídas e progresso das metas do perfil.
- Incluídos atalhos funcionais para Painel Geral, Extrato financeiro, Inteligência e Minha Carteira, usando a navegação existente do app.
- Nenhuma RPC, migration, regra de fatura, limite, ledger ou dado histórico foi alterado. Rollback: reverter as mudanças em `ProfilePage`, `ProfileContainer` e `App` e os registros correspondentes.

## 08/12/2026 — WhatsApp gateway removido

- Revert do commit `878ccd73` (feat(automation): add WhatsApp gateway and Claude recommendations), por decisão do proprietário: função nova durante o congelamento de estabilização (nenhuma função nova até a Fase 4 concluir) e cliente Baileys não oficial.
- Removidos os 12 arquivos criados pelo commit: a skill `.agents/skills/claude-automation-recommender/` (SKILL.md + 5 referências) e o `automation/whatsapp-gateway/` (servidor, núcleo, testes, instalador, README e `package.json`).
- O gateway era código dormente, sem importação ou referência no aplicativo; nenhuma funcionalidade, teste ou dependência do app foi alterada.

## 08/12/2026 — Mensagem de acesso não enumera contas

- O login agora usa a mesma mensagem neutra para e-mail inexistente, senha incorreta e e-mail ainda não confirmado, sem revelar se uma conta foi cadastrada.

## 07/12/2026 — Limite de cadastro traduzido

- O bloqueio temporário antiabuso do Supabase agora aparece em português com o tempo restante, em vez de exibir a mensagem técnica em inglês.

## 07/12/2026 — Vencimento de fatura corrigido

- A fatura pendente foi reposicionada no ciclo de janeiro, com vencimento em 07/01/2027; a parcela já paga e os valores não foram alterados.
- O ciclo foi corrigido para janeiro, preservando a separação entre competência, vencimento e histórico de pagamentos.

## 07/12/2026 — Mensagem de login esclarecida

- O erro de autenticação deixou de afirmar que usuário ou senha são inválidos; agora informa que não foi possível entrar e orienta conferir os dados, preservando a proteção contra descoberta de contas.

## 07/12/2026 — Mínimo de senha administrativa ajustado

- O painel permite senhas administrativas a partir de 6 caracteres, mantendo confirmação, máscara, limite máximo de 72 bytes e autorização exclusiva do superadministrador.
- Migration aplicada: `20261207130000_relax_admin_password_minimum.sql`.

## 07/12/2026 — Redefinição de senha pelo administrador corrigida

- O painel de Administração agora chama a RPC dedicada para redefinir a senha real do Supabase Auth, em vez de alterar apenas a credencial legada do perfil; o formulário mascara a senha e exige confirmação.
- A RPC mantém autorização exclusiva do superadministrador, valida senha de 6 a 72 bytes e grava somente o hash bcrypt em `auth.users`; nenhum dado financeiro foi alterado.
- Migration aplicada: `20261207120000_fix_admin_auth_password_reset.sql`; rollback: reverter a migration e o commit correspondente.

## 07/12/2026 — Navegação da Carteira no conceito A

- Melhoria de interface na aba Pagar/Compromissos da Carteira (`/carteira/dividas`), sem alterar cálculos, RPCs, migrations, RLS ou saldos:
  - Navegação reorganizada em uma linha horizontal de pílulas (Vencimentos, Dívidas e Recorrentes) com botão-ícone de relógio ao final para abrir a Linha do tempo (`?aba=timeline`), preservando deep links (`?aba=`, `?divida=`, `?mes=`, `?acao=novo-compromisso`).
  - Removidos o cabeçalho "Compromissos" e o botão superior "Novo compromisso", mantendo a criação pelo FAB global com folga inferior extra (`pb-10`) para evitar sobreposição.
  - Resumos de Vencimentos, Dívidas e Recorrentes convertidos em faixa fina de uma linha, sem textos explicativos extensos; em Recorrentes, a geração manual dos próximos 3 meses passou para botão-ícone discreto na faixa de resumo, preservando a geração automática.
  - Novo componente compartilhado `CommitmentCard` adotado em Dívidas e Recorrentes com valor em destaque à direita, vencimento/situação no detalhe, selo clicável `Recorrente · dia` preservado, alvos de toque `min-h-11 min-w-11` e botão verde `Pagar`.
  - Testes de paridade e arquitetura atualizados e novo `tests/architecture/commitment-card-parity.test.ts` vinculado ao `test:architecture`.

## 07/12/2026 — Selo de recorrência em Dívidas

- Correção dos dois P1s da revisão da #154. O card em Dívidas identifica o pagável gerado com um selo âmbar que mostra o dia do modelo e abre Recorrentes. O vínculo vem de uma leitura paginada das emissões existentes, com RLS por perfil. A continuidade registra o parecer e a revisão desta correção como pendente.

## 07/12/2026 — Paridade de edição em Compromissos

- Melhoria de interface: Editar e Excluir ficam no rodapé dos cards de recorrência. Excluir abre a confirmação existente em Gerenciar. O formulário de edição da dívida usa duas colunas a partir de `sm`, com categoria, valor já pago e erro em largura total. A revisão de dívidas continua condicionada ao suporte da RPC.

## 07/12/2026 — Navegação em Compromissos

- Melhoria: abas Vencimentos, Dívidas, Recorrentes e Linha do tempo com seleção na URL e compatibilidade com links de dívida, mês e criação.
- Correção: Editar e Excluir permanecem visíveis com ajuda quando a revisão está indisponível. O resumo de recorrências ativas exclui modelos cujo último mês cobrado já passou. A interface explica que Vencimentos e Dívidas exibem o mesmo pagável gerado por um modelo. Mudanças de frontend, com as RPCs existentes.

## 07/12/2026 — Compromissos editáveis e compactos

- Cards menores, ações editar/excluir/histórico/pagar na mesma linha. Edição do total preserva pagamentos e recalcula apenas o passivo aberto. Exclusão por cancelamento exige ausência de pagamentos ativos; auditoria preservada. RPC com autorização, versão e idempotência, sem alterar saldos ou pagamentos. Corrigida tipagem das fontes de pagamento na página legada. Ações novas ficam ocultas até o banco confirmar capacidade em consulta sem escrita. Sonda de capacidade isenta da guarda de escrita offline (não quebra a visão em cache sem internet) e com rejeição tratada no painel. Migration e publicação pendentes de testes/revisão.


## 07/12/2026 — Validação contextual e checkout seguro

- Cobrança PIX, movimentação, despesa, recebimento manual e pagamento de fatura: erros de valor e descrição junto aos campos, borda vermelha e acessibilidade; falhas remotas continuam gerais. Campo financeiro compartilhado respeita erros externos e internos. Checkout Express delega ao backend autoritativo e cliente não tenta outro backend após falha ambígua. Integrações substitui todo rótulo anterior. Transporte MCP preserva as 11 ferramentas e bloqueia notificações sem ID, limita bytes e lotes. Revisões anteriores aprovadas em seus SHAs (exceto ajuste documental do checkout); combinação ainda exige CI e revisão próprios. Nenhuma migration aplicada.

## 07/12/2026 — Integrações da conta

- Perfil: aba Integrações substitui Pagamentos Real; InfinitePay compacta, configuração em modal e desconexão explícita por perfil. WhatsApp e CRM aparecem como recursos em revisão, sem apagar configurações ou alterar automações. Outros ajustes continuam acessíveis. Checkout respeita tag vazia persistida; configuração ausente mantém compatibilidade legada. Webhook e registros financeiros preservados. CI, revisão e publicação da Edge Function pendentes.

## 06/12/2026 — Segurança do conector de chat

- Correção: notificações MCP sem ID, identificadores inválidos e argumentos que não são objetos não podem disparar ferramentas. Limite real de 16 KiB UTF-8 antes do parse; lotes legados limitados a 32 mensagens e tratados em sequência. As 11 ferramentas, escopos, aprovações e RPCs permanecem inalterados. Testes adversos adicionados; publicação da Edge Function condicionada aos gates e revisão independente.

## 06/12/2026 — Movimentar conta e explicações fluidas

- Movimentar conta aparece antes dos gastos por categoria; Importar é a sexta ação. Smart Reveal compartilhado recolhe somente explicações opcionais e revela com animação, teclado e movimento reduzido. Importação da conta aceita formatos locais existentes e imagens PNG/JPEG/WebP com autorização específica, validação de direção e seleção manual. Extrato mantém conferência sem alteração automática de saldo. Faturas não passam a usar IA. Testes adicionados; CI, revisão e publicação pendentes.

## 06/12/2026 — Aprovações do conector de chat

- Correção: solicitações de dinheiro repetidas retornam a mesma aprovação por link, ferramenta e argumentos em até 120 segundos, inclusive entre janelas; uma nova solicitação distinta permanece possível. Leituras e pedidos são recusados quando a Carteira é desativada. Índice único e trava por link protegem criação concorrente; não removem histórico. Candidato SQL aprovado em transação revertida; migration ainda não aplicada, testes concorrentes e revisão pendentes.

## 05/12/2026 — Extrato e estornos da Carteira

- Novidade: detalhes de cada movimentação, edição manual e estorno com confirmação, acesso ao contrato, fatura ou dívida original pelo identificador persistido. Pagamentos de dívidas não aparecem como pagamentos de faturas.
- Novidade: estorno de transferência e pagamento de compromisso (incluindo divisão entre conta e cartão) em uma única transação, com histórico preservado. O saldo devedor é reaberto, o saldo bancário compensado e a compra de cartão cancelada quando ainda não liquidada. Registros sem vínculo seguro ou com parcelas já pagas são bloqueados sem alteração parcial.
- Em Contas a pagar, cada compromisso possui consulta ao histórico de pagamentos e ação de estorno. Pagamentos estornados ficam identificados no histórico e não entram novamente nos totais.
- Migration `20261205205237_wallet_statement_linked_reversals` aplicada no Supabase; teste de integração `tests/db/integration/wallet_statement_linked_reversals.sql` aprovado sob papel authenticated com dados sintéticos e ROLLBACK, incluindo idempotência e isolamento. A migration vinculou apenas uma referência de pagamento dividido comprovada pelo mesmo transaction ID e timestamp, sem alterar valores históricos. Publicação web/Android depende da validação dos workflows para o commit final.

- Categorias de gasto agora são clicáveis: ao tocar em uma categoria (visão geral, relatório, gastos da fatura do cartão e despesas da conta) abre a trilha com cada compra — data, descrição, cartão/conta de origem, parcela e valor. Componente `components/wallet/CategoryEntriesTrail.tsx`; respeita o olho de privacidade. Leitura apenas, sem mudança no banco. Testes em `tests/wallet/wallet-category-visuals.test.ts`.

- Cliente sem foto agora mostra um ícone de pessoa (`components/ui/PersonGlyph.tsx`) em vez das iniciais, nas notificações, na lista e no detalhe de clientes e no chat de suporte. Teste: `tests/architecture/person-glyph.test.ts`. Sem mudança financeira ou no banco.

## 03/12/2026 — Resumos financeiros da Carteira

- Conexão com Claude/ChatGPT mais simples: guia reduzido a uma linha com passo a passo recolhido, nome do link já preenchido, aviso de que o link só enxerga a Carteira pessoal, e entrada visível no fim da visão geral da Carteira (além de Perfil → Preferências & Menus). Teste novo trava o escopo: só tabelas e funções `personal_wallet_*` (nunca contratos, clientes, fontes ou perfis); o link é `cfk_…`, não uma chave do Supabase.
- Correção visual: o detalhe de uma conta bancária agora ocupa a mesma largura do contêiner compartilhado das páginas da Carteira, sem ficar estreito e centralizado. Teste de arquitetura incluído em `tests/wallet/wallet-ui-architecture.test.ts`. Sem alteração financeira.

- Integração com Claude e ChatGPT LIGADA: função `capitalflow-mcp` publicada pelo dono e conferida (OpenAPI 200; sem link 401; link falso recusado pelo banco em MCP e REST; 11 ferramentas listadas) e `CHAT_INTEGRATION_ENABLED = true`. Pendente: primeiro teste real com um link no Claude/ChatGPT.

- Cartão do contrato: rótulo "Valor original" trocado por "Total do contrato" e cálculo corrigido: em contratos mensais/semanais/diários o valor vinha do campo `total_to_receive`, uma projeção que muda com renovações e multa e não fecha com o extrato (ex.: principal 1000, campo 1400, pago 520, saldo 1232 mostrava 1400); agora é recebido + saldo em aberto (`domain/finance/contractTotal.ts`); parcelado fixo segue a soma do cronograma. Teste: `tests/financial/contract-total.test.ts`. Sem mudança no banco.

- Três correções reportadas: (1) modo demonstração passa a valer só na aba em que foi aberto (`features/auth/demoSession.ts`): antes a marca `cm_session = DEMO` ficava para sempre no navegador e a visita seguinte caía direto na demonstração, sem a tela de login; agora uma demonstração antiga é descartada ao abrir e a saída da conta limpa a marca; (2) pilha de cartões: o deslize alternava só entre os dois primeiros porque a escolha virava a âncora da ordem (a lista girava a cada troca); a âncora agora só vem do cartão preferido ao abrir; (3) cabeçalho do contrato: o botão de expandir deixou de ficar sobre o ícone (virou botão próprio à direita) e o código do contrato fica na mesma linha do resumo. Testes: `tests/architecture/demo-session.test.ts`, `tests/wallet/wallet-card-web-layout.test.ts`.

- Correções da auditoria (03/12): (1) migration `20261203000300` aplicada: despesa de cartão sem request id (ajuste de fatura, lançamento rápido) passa a funcionar; (2) migration `20261203000400` aplicada: trilha jurídica volta a ser gravada por `registrar_log_juridico` de 5 argumentos (perfil vem da sessão; versão antiga forjável só para service_role), `legalDocuments.logAction` passou a usar a função e a leitura do relatório jurídico usa `documento_id`/`timestamp_assinatura`; (3) botão "desfazer unificação normal" ocultado: não existe backend e a unificação não guarda o estado anterior, então nenhuma reversão fiel é possível; (4) novos testes de contrato: toda RPC chamada pelo app deve existir em migration (`tests/architecture/rpc-contract.test.mjs`) e a trilha jurídica (`legal-log-contract.test.mjs`); testes de banco como papel `authenticated` real (`test_create_expense_definer.py`, `test_legal_log.py`). Pendentes por decisão do dono: aplicar `20261113200000_terms_acceptance_audit` (aceite de termos; negada pelo sistema de permissões), seis migrations antigas com objetos ausentes, DELETE sem política em `payment_intents` (sem FK; só deixa intenções órfãs) e reversão de unificação (exige retrato do estado anterior na unificação).

- Auditoria de permissões e contratos app↔banco (somente leitura): (1) `personal_wallet_create_expense` de 11 argumentos (despesa de cartão sem request id: ajuste de fatura, lançamento rápido, página antiga) falha com "permission denied for schema private"; migration `20261203000300` criada e testada em PostgreSQL local, NÃO aplicada em produção (aguarda autorização); (2) `registrar_log_juridico` exige `p_profile_id` que o app não envia e seu corpo grava em colunas inexistentes de `logs_assinatura`; `legalDocuments.logAction` também insere colunas inexistentes e não há política de INSERT: logs jurídicos nunca são gravados (falha silenciosa), precisa de decisão do dono; (3) RPCs chamadas pelo app e inexistentes: `reverse_normal_unification` (sem migration no repositório) e `accept_platform_terms` (migration `20261113200000` não aplicada; o app tem fallback); (4) 6 migrations do repositório com objetos ausentes em produção: multi_source, statement_installments, capital_balance_sync, wallet_bank_details_valid, notify_super_admins_new_signup, terms_acceptance_audit; (5) `payment_intents` e `logs_assinatura` recebem DELETE do app sem política (no-op silencioso). Sem outras lacunas: 157 RPCs conferidas, 0 funções com direitos de quem chama tocando tabelas sem permissão (após a correção do pay_payable).

- Correção em produção: pagar conta a pagar com saldo de uma conta falhava com "permission denied for table personal_wallet_account_operations" porque `personal_wallet_pay_payable` rodava com os direitos de quem chama (sem INSERT nessa tabela). Migration `20261203000200` (aplicada e registrada) a torna security definer, como `pay_payable_from_card` e `pay_payable_split`, mantendo o filtro pelo dono e passando a respeitar a Carteira desativada. Regressão: `tests/db/integration/test_pay_payable_definer.py` (como papel `authenticated` real) e `tests/wallet/pay-payable-definer.test.ts`. Pagamento com cartão não era afetado.

- Cinco escopos de consulta: Visão geral, contas, conta, cartões, cartão. Painel compartilhado carregado sob demanda, ícones de instituições e categorias, histórico interativo, seleção de mês e 1/3/6/12 meses, distribuição, detalhamento e recorrências cadastradas. Usa ciclo, posição bancária e projeção existentes. Saldo atual separado de gastos e compromissos; pagamentos de fatura e transferências não entram no consumo. Registros legados sem conciliação não são presumidos.
- Oito verificações direcionadas do motor executadas em V8 sobre o conteúdo final antes de gravar o blob 8e8406a4; testes de regressão incluídos em tests/wallet/wallet-insights.test.mjs. Clone local indisponível por DNS, gates completos, revisão independente e validação visual em dispositivo ainda pendentes. Sem migrations ou mutações financeiras. Flux remoto e inferência automática de assinaturas não fazem parte desta entrega; leitura determinística e recorrências cadastradas são exibidas. Rollback: reverter commit e publicar APK com versionCode superior.

## 02/12/2026 — Voltar recolhe os cartões do painel

- O retorno nativo e do PWA reconhece a expansão de contratos e grupos visíveis antes de navegar ou abrir a confirmação de saída. Reutiliza a ação de recolher e preserva o foco/posição existentes. Painéis de ação e contratos internos fecham uma camada por vez; cartões em abas ocultas não interceptam o retorno. Modais, menu, rotas e histórico continuam com suas respectivas prioridades.
- Quatro testes locais do registro de cartões aprovados, TypeScript estrito e hash do blob 478a8398 confirmado. Regressões adicionais integradas em native-back-and-insets.test.ts. Clone local indisponível (DNS); suíte completa, revisão independente e teste autenticado em aparelho ainda pendentes. Sem alteração de dados ou regras financeiras. Rollback: reverter este commit e publicar APK com versionCode superior.

## 02/12/2026 — Integração Android, atualização e recuperação

- Agenda por perfil, leitura de eventos compartilhada entre sino e notificações nativas, marcos de cobrança baseados no acordo vigente. Revalidação ao voltar ao aplicativo. Limpeza local da Carteira no logout, sem alterar dados no servidor.
- Consulta de atualização compartilhada, endpoint próprio com fallback GitHub e tempo limite; certificado e instalador preservados. Importação impede leitura concorrente e decodifica em blocos. Diagnóstico informa revisão Android e rede. Teste de instalação e abertura do APK assinado em emulador, separado da publicação.
- Evidência: seis testes locais do endpoint aprovados, auditoria de catálogo Supabase realizada; suíte integral, revisão independente e smoke do novo APK pendentes. Migration de notificações não aplicada por falha do conector; nenhuma mudança em RLS ou dados financeiros. Ver docs/ANDROID_INTEGRATION_AUDIT.md.

## 02/12/2026 — Avisos lidos não voltam ao sino

- Leitura por evento e perfil; remove duplicatas na fila, protege confirmação tardia, hidrata leituras antes de novos alertas e reconhece eventos lidos em outro dispositivo. Avisos de fatura recriados pelo servidor são ocultados e marcados como lidos sem suprimir outro ciclo ou marco de cobrança. Notificações web deixam de exigir interação permanente. Não altera vencimentos, parcelas, saldos ou regras de cobrança.
- Testes unitários de identidade, validade e confirmação tardia adicionados. Não foi executada a suíte completa local nem revisão independente. Rollback: reverter o commit. A função de sincronização no banco continua podendo criar linhas duplicadas; esta correção age no cliente e no registro de leitura, sem migration.

## 02/12/2026 — Reconstrução da marca e abertura Android

- Símbolo CF desenhado em grade vetorial própria; variantes claras, monocromáticas, ícone, loader e splash com área segura. PNGs PWA opacos substituídos. O gerador Android instala recursos de abertura e launcher a cada densidade, mantendo o mesmo pacote e certificado.
- A abertura mostra o identificador real do commit de build, em vez da data fixa de 19/11. Ajustado teste de rótulo do saldo rápido à mudança anteriormente aprovada para Crédito disponível; os demais asserts e gates continuam obrigatórios.
- Evidência anterior: Quality Gates 46865772353 falhou em wallet-payable-split.test.ts (505/506 nessa suíte); Android 46865772350 bloqueado pelo gate; release 100759 do commit 50bb71ed. A nova release depende de CI e assinatura. Sem mudanças financeiras. Revisão independente e suíte integral local não disponíveis; rollback por reversão deste commit.

## 02/12/2026 — Abrir o compromisso a partir da notificação

- Avisos Android agendados incluem o destino específico da conta a pagar, cartão/ciclo ou contrato individual; alertas imediatos de parcelas, pagamentos, arquivos e mensagens incluem a rota do contrato. O manipulador nativo registra a ação independentemente da navegação e do MFA, sem contornar o controle de acesso.
- Contas a pagar destacam o compromisso, inclusive fora do radar ou no histórico. Cartões selecionam o mês informado. Web Push navega para o destino mesmo quando o aplicativo ainda está inicializando; função `wallet-invoice-reminders` versão 3 aplicada no Supabase com JWT preservado.
- Testes regressivos adicionados. Build, Quality Gates, APK e toque em aparelho físico ainda não verificados. Alertas antigos não recebem retroativamente o novo destino; lembretes agrupados sem item individual continuam genéricos. Nenhuma operação financeira alterada.

## 02/12/2026 — Correção da integração e publicação Android

- Quality Gates na main não cancela mais verificações de commits anteriores; a publicação continua exigindo aprovação do SHA exato. A suíte completa permanece obrigatória no job de regressão, sem execução duplicada no job de auditoria.
- O workflow Android consulta os gates antes da compilação em produção, com espera limitada e retentativas de consulta; PRs mantêm a suíte própria. Amplia filtros de disparo para domínio, configurações, migrations e workflow de qualidade. Assinatura permanente, validação do pacote, versionCode e checksum preservados.
- Commits: `4dc11e81`, `fc6a56a4`, `675f9d67`, `426ae989`. Verificações estruturais do código remoto aprovadas; execução integral da suíte, revisão independente, logs de push e APK assinado não confirmados. Sem alteração financeira. Rollback: reverter os commits desta correção.

## 01/12/2026 — Lembretes concentrados no sino

**Melhoria.** O painel de lembretes foi removido da Visão geral para evitar duplicidade; a área de notificações continua sendo o ponto único desses avisos.
- O balanço mantém Recursos, Compromissos e Sobra na mesma linha no desktop, com cores semânticas distintas.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Ícones do saldo ampliados

**Correção visual.** Os ícones de banco e crédito foram ampliados no desktop para acompanhar melhor os valores, mantendo escala mais contida em telas menores.
- Sem alteração nos valores ou regras financeiras.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Ícones e títulos do saldo alinhados

**Melhoria.** O dock usa colunas simétricas, títulos com a mesma tipografia e ícones maiores com entrada animada ao trocar de tela.
- Conta usa o ícone padrão `bank`; crédito usa o ícone padrão `wallet`.
- Sem alteração nos valores ou regras financeiras.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Rótulo de crédito simplificado

**Correção visual.** O dock agora exibe “Crédito disponível”, sem a observação técnica “banco/estimado”, com a mesma tipografia do saldo em contas e cor azul.
- Sem alteração nos valores ou regras financeiras.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Rótulo de cartões mais legível

**Correção visual.** O rótulo de cartões disponíveis ficou menor e ganhou contraste suficiente para leitura rápida sem competir com o saldo principal.
- Sem alteração nos valores ou regras financeiras.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Correções de execução, links públicos e auditoria do APK Android

**Correção.** Endurecidos o comportamento do APK Android em produção, os links compartilhados/autenticação originados no aplicativo e as dependências de produção auditadas pelo workflow de build.
- Atualizadas dependências de produção (`react-router`, `react-router-dom`, `ws`) via `npm audit fix`, zerando vulnerabilidades altas que bloqueavam o workflow `CapitalFlow Android APK`.
- `utils/isDev.ts` e `features/auth/AuthScreen.tsx` deixam de tratar o WebView nativo Capacitor (`https://localhost`) como ambiente de desenvolvimento.
- `components/wallet/WalletPixCharge.tsx` e `features/auth/useAuth.ts` (recuperação de senha no app nativo) usam `getPublicAppOrigin()` em vez de `window.location.origin`, evitando links externos apontando para `https://localhost`.
- `services/pushSubscription.service.ts` desativa o registro de Web Push via Service Worker no APK nativo (onde o Service Worker não é registrado e `navigator.serviceWorker.ready` ficaria pendente indefinidamente) e protege `Notification` contra ausência no WebView.
- Plugins nativos Android (`WalletQuickAccessPlugin.java`, `WalletFileInboxPlugin.java`, `CapitalFlowApkInstallerPlugin.java`) ganharam proteção contra `getActivity()`/`getIntent()` nulos em transições de ciclo de vida.
- Removido o arquivo vazio órfão `public/images/logo-icon.png` (0 bytes) que entrava no precache do APK.
- Adicionado teste de arquitetura `tests/architecture/android-runtime-safety.test.mjs`, ligado ao script `test:android-workflow`.
- Estado local, sem commit ou publicação de APK assinado nesta etapa.

## 01/12/2026 — Tratamento visual pareado do saldo

**Melhoria.** Contas e cartões disponíveis agora compartilham a mesma composição sucinta de ícone, rótulo, valor e acento animado, com cores distintas para cada natureza.
- Contas usam ciano/verde; cartões usam violeta.
- O peso visual das contas continua ligeiramente superior.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Dock de saldo simplificado

**Correção visual.** Removidos o brilho excessivo do ícone e o chip pesado dos cartões; o saldo principal agora usa composição limpa e um acento animado discreto.
- A disponibilidade de cartões continua secundária.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Pulso visual do saldo web

**Melhoria.** O saldo principal ganhou um pulso luminoso discreto no ícone de banco, deixando o dock mais vivo sem competir com o valor.
- A animação funciona em desktop largo, respeita redução de movimento e não altera o mobile.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Hierarquia visual do saldo

**Melhoria.** O saldo das contas agora é o foco principal do dock; cartões disponíveis aparecem como informação secundária, com contraste e peso reduzidos.
- Ícones padrão de banco e Carteira distinguem as duas informações.
- Sem alteração nos valores ou consultas financeiras.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Cartão preferido visível na primeira posição

**Correção.** A preferência do cartão agora altera a ordem visual da fileira: o cartão padrão aparece realmente primeiro e recebe o selo “Padrão”.
- O cartão mais usado continua sendo o padrão quando não existe escolha salva.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Cartão padrão e controles mais claros

**Melhoria.** A tela de Cartões permite escolher o cartão ativo e memoriza essa preferência por usuário; sem preferência, o cartão com maior uso atual é exibido primeiro.
- O cartão aberto por link direto continua tendo prioridade.
- Os controles web ficaram agrupados e “Pagar fatura” voltou ao destaque verde.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Simetria do resumo da Visão geral

**Melhoria.** Os painéis de Contas e Cartões agora compartilham a mesma altura no desktop largo, com os links inferiores alinhados.
- O mobile mantém a altura natural de cada painel.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Ícone padrão e destaque no saldo

**Melhoria.** O resumo de saldo usa o ícone padrão da Carteira e um destaque visual sutil para facilitar sua identificação na navegação web.
- Sem alteração nos valores, consultas ou regras financeiras.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Saldo também visível na Visão geral

**Melhoria.** O resumo de saldo ocupa o espaço livre da navegação também na Visão geral em telas web largas; no mobile não é exibido nessa barra.
- Sem alteração nos valores, consultas ou regras financeiras.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Saldo integrado à navegação da Carteira

**Melhoria.** Em telas web largas, o saldo em contas e a disponibilidade de cartões ocupam o espaço livre à direita das abas da Carteira. Em telas menores, o resumo permanece abaixo da navegação.
- A mudança é somente de composição visual; valores, consultas e regras financeiras permanecem iguais.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Resumo superior da Carteira mais compacto

**Melhoria.** O seletor de mês e o resumo de saldo ficaram mais baixos e ganharam ícones e acentos visuais distintos para reduzir a aparência chapada da tela de Contas.
- Os números e projeções não foram alterados.
- Mobile mantém áreas de toque e empilhamento responsivo.
- TypeScript e testes visuais/arquiteturais específicos passaram. Sem commit ou publicação nesta etapa.

## 01/12/2026 — Contas e extrato adaptáveis no desktop

**Melhoria.** A tela de Contas mantém o estado vazio empilhado e, quando existem lançamentos, divide contas à esquerda e extrato à direita, sem alterar o mobile.
- O topo organiza mês, saldo atual e previsão lado a lado em telas largas.
- A grade de contas reduz para duas colunas quando compartilha espaço com o extrato.
- TypeScript e testes de arquitetura da Carteira passaram. Sem commit ou publicação nesta etapa.

## 01/12/2026 — Resumo de contas mais limpo

- Correção: removido o texto auxiliar abaixo de “Saldo atual” e “Previsto” na tela de Contas. Os valores e cálculos permanecem inalterados.
- Sem commit ou publicação nesta etapa.

## 01/12/2026 — Abas do dashboard restritas ao celular

- Correção: o seletor "Contratos / Balanço" fica visível apenas abaixo de 768px. Tablet e PC exibem simultaneamente a lista de contratos e o balanço lateral; o seletor compartilhado não consegue mais sobrescrever o breakpoint.
- Teste de arquitetura cobre o componente e a regra CSS responsiva. Sem alteração de dados, regras financeiras ou versão do aplicativo.

## 01/12/2026 — Marca atual na inicialização

- Correção: abertura, login e estilos do cabeçalho usam o símbolo atual do ícone do aplicativo, sem fundo quadrado, preservando a animação.
- Teste de arquitetura compara os traçados com o ícone oficial e verifica as referências compartilhadas. Validação da entrega registrada em `docs/CARTEIRA_CONTINUIDADE.md`. Sem mudança de versão ou publicação de APK.

## 30/11/2026 — Sincronização da Carteira e confirmação de reajustes

- Integração com Claude e ChatGPT (código pronto, DESLIGADO por `CHAT_INTEGRATION_ENABLED = false`): migration `20261203000100` (links pessoais com hash, auditoria, aprovações, ferramentas da Carteira; limites de 60/min e 200 lançamentos/dia), função de borda `capitalflow-mcp` (MCP e OpenAPI) e tela Carteira → Integrações (entrada em Perfil → Interface). Dinheiro (pagar fatura, transferir, pagar conta) só após aprovação no app. Testes: 9 de protocolo/contrato e 17 cenários em PostgreSQL local. Migration aplicada e registrada em produção em 03/12; a função `capitalflow-mcp` ainda não foi publicada (a publicação foi negada pelo sistema de permissões). Regra travada em teste: o chat só age sobre o usuário dono do link. Ver `docs/INTEGRACAO_CHAT.md`.

- Vistoria de ícones com dados reais (somente leitura): lista "Próximos compromissos" da visão geral passou a usar o ícone do serviço/credor (antes mostrava a inicial, ex.: I e M para I_mais e Microsoft); categorias "Movimentação interna de Capital", "Auditoria", "Outras receitas", "Despesas" e "Recebimento" ganharam ícone próprio; "UberRides" passa a ser reconhecido; ícones genéricos dos cabeçalhos de Nova despesa recorrente, Receita fixa, Novo compromisso, Nova conta a pagar, Novo cartão e Recebimento trocados pelos do app. Verificação: build, tsc, lint, test:quality/wallet/architecture/wallet-visual-next/financial/i18n/ui-copy e carga do app compilado em navegador de teste sem erros. Pendências conhecidas: diálogos nativos (confirm/alert) no formulário de contrato; restos do vínculo conta↔fonte (WalletCapitalLinks, aviso em QuickIncomeModal, selo em AccountDetailsPage); ícones genéricos em ModalGroups, convite de pagamento, LoanForm e checkout; descrições de compras de cartão sem ícone de serviço.

- Seleção vertical de cartões: a pilha passou a ficar acima do cabeçalho (z-[2500]) e a rolar até o topo (container com `my-auto` no lugar de `justify-center`, que cortava o início da lista); arrastar a lista para cima deixou de fechar a seleção (fecha ao tocar fora ou com Esc). Conferido em navegador de teste com 12 cartões; não verificado em aparelho.

- Ícones: bancos BV e BMG (logotipos do pacote logos-bancos-br, MIT) e ícones de serviços nas contas a pagar e nas recorrências, pelo nome do credor ou da despesa (empresa): Netflix, Spotify, YouTube, HBO Max, Apple TV/Music, Paramount+, Crunchyroll, Deezer, Tidal, Google, Apple, iCloud, Dropbox, GitHub, Notion, Claude, WhatsApp, Telegram, PlayStation, Steam, Uber, iFood, Vivo e outros (marcas do simple-icons, CC0) e Microsoft/Xbox desenhado no app; Disney+, Prime Video, Amazon, Globoplay, Claro, TIM, Oi e I_mais usam etiqueta com iniciais por não haver marca vetorial livre; correspondência só por palavras inteiras. Código: `utils/serviceLogoRegistry.ts`, `components/wallet/ServiceLogo.tsx`, `assets/serviceLogoAssets.ts`, `assets/bankLogoAssetsC.ts`.

- Reajuste: verifica o saldo no servidor antes de registrar a diferença, reutiliza o identificador de uma solicitação sem confirmação durante a sessão da tela e consulta a operação após falha ou timeout. Após confirmação, atualiza em segundo plano sem prender o modal.
- Sincronização global: preserva dados já carregados diante de falha temporária de conexão, distinguindo falhas explícitas de autenticação e autorização.
- Carteira: rejeita snapshots substituídos, protege gravações offline contra invalidação, serializa a atualização do IndexedDB e reduz pré-carregamentos repetidos. Visão geral e detalhes descartam respostas fora de ordem.
- Commits funcionais: `39272c60`, `ffd22866`, `dd5a62a1`, `f819237e`, `0d8c8b70`, `6fe30478`, `c2817de2`, `a8bca6a9`. Teste de regressão adicionado em `55f11352`.
- Sem alteração de dados, RPCs, migrations ou RLS. A verificação prévia do saldo não equivale a compare-and-swap atômico no banco; o identificador pendente não persiste após fechamento da tela. Build, gates, revisão independente, deploy e APK não confirmados. Rollback: reverter os commits desta sequência.

## 30/11/2026 — Independência entre Carteira e Fontes: emissão por conta, cartão, fonte ou Capital padrão

- Teclado (correção do sintoma real: a folha/formulário sobe e some da visão ao abrir o teclado): `interactive-widget=resizes-content` no viewport; janelas e folhas passam a seguir a área visível (variáveis `--cf-vv-top`/`--cf-vv-height` e `data-keyboard-open`, em `utils/keyboardAwareFocus.ts` e `index.css`); a folha Editar lançamento rola por dentro (`max-h-full overflow-y-auto`). Não verificado em aparelho.

- Teclado nos formulários: (1) Android — com o teclado aberto o recuo inferior da barra de navegação sai (`MainActivity`), eliminando a faixa vazia entre o formulário e o teclado (exige novo APK); (2) em todo o app, o campo que recebe foco é levado ao centro da área visível depois que o teclado abre (`utils/keyboardAwareFocus.ts`, instalado em `main.tsx`). Não verificado em aparelho.

- Português do Brasil e dados órfãos: (1) migration `20261130000500` (aplicada e registrada em produção) troca a observação automática "Imported from PDF (installments…)" por "Importado do PDF (parcelas… a …)", traduz as mensagens de erro da importação de fatura de cartão e converte as observações já gravadas; (2) a tela da conta não mostra mais "Fonte Capital indisponível" quando a fonte foi arquivada ou não existe, e o seletor de origem do contrato não trata conta ligada a fonte arquivada como espelhada; (3) ícones próprios para Salário, Pensão, Investimentos, Reserva, Cartão de crédito, Saldo inicial, Transferência interna e Pagamento de contrato (antes etiqueta genérica); ícone genérico do cabeçalho de Editar cartão trocado. Pendentes em inglês no banco (fora da importação): mensagens de erro de `support_ticket_close/reopen`, `rpc_adjust_balances`, `campaign_add_message` e `create_sign_token`.

- Carteira, Transferir / Movimentar: ícones genéricos trocados pelos do app (transferir, PIX, cartão/fatura com o logo do banco, seletores com ícone de banco), botão Confirmar sem o ícone de prédio, textos de apoio neutros e sem jargão, espaçamento entre abas e aviso. Confirmar continua à direita (regra do dono).

- Despesas recorrentes: gerenciar pelo botão de engrenagem da recorrência (editar valor/dia/credor/origem com efeito nos vencimentos futuros sem pagamento; pausar; encerrar serviço com último mês; arquivar; excluir sem pagamentos; remover um vencimento). Migration `20261130000400` (colunas `end_month`/`archived_at` e 5 funções; geração respeita encerramento e arquivamento) aplicada e registrada em produção; testada em PostgreSQL local (`tests/db/recurring/test_recurring_management.py`, 10 cenários). Vencimento 06/11 da Internet (I_mais) cancelado em produção por pedido do dono. Radar de 10 dias: a lista de contas mostra vencidas e as que vencem em até 10 dias, com os meses à frente recolhidos em "Próximos vencimentos"; aviso no celular quando a conta entra no radar (10 dias antes) e no dia, e lembrete na visão geral.

- Despesas recorrentes: ao cadastrar com um dia de vencimento que já passou neste mês, o formulário pergunta se a recorrência começa no próximo mês (padrão) ou se lança também o vencimento deste mês em atraso; antes sempre começava no mês atual e gerava o vencimento passado. Sem migration (start_month já era aceito).

- Carteira, visão geral: o cartão Contas passa a mostrar as 4 contas de maior saldo (antes cortava as 4 primeiras e só depois ordenava, deixando contas com saldo de fora e contas zeradas na frente).

- Flux (assistente) desativado por decisão do dono até responder com precisão: `FLUX_ASSISTANT_ENABLED = false` em `src/constants/featureFlags.ts` impede a montagem do `MasterMascot` no `AppShell` (botão, balões e conversa). Nenhum código do Flux foi removido; para religar, trocar a chave para `true`.

- Carteira (celular): arrastar o cartão da frente para baixo abre a seleção rápida com os cartões reais empilhados na vertical, no estilo da carteira do celular (cor e logo de cada cartão, faixa de cima visível); um toque traz o cartão para a frente. O arrasto para o lado continua. Sem texto explicativo; teclado: seta para baixo. O cartão passou a `touch-none` para receber o gesto vertical.

- Carteira: seletor de categorias de despesa ampliado de 11 para 33 opções (Supermercado, Combustível, Farmácia, Vestuário, Beleza, Viagem, Pets, Filhos, Presentes, Academia, Internet e telefone, Energia, Água, Impostos e taxas, Seguros, Jogos, Bar e bebidas, Estacionamento, Reformas, Móveis, Doações, Trabalho) e 11 novos grupos de ícones por palavra-chave; categorias já salvas não mudam.

- Carteira: o canal em tempo real (14 tabelas) é fechado após 60 s com o app em segundo plano e reaberto ao voltar, com nova leitura dos dados; reduz o vai-e-vem de assinaturas no Supabase Realtime.

- Importação de fatura Itaú em PDF: leitura só da coluna de lançamentos (os quadros de limite/encargos ao lado encerravam o histórico antes da 1ª compra e a leitura retornava 0 compras), parcelas futuras e página de simulação deixam de entrar, ano da compra segue o vencimento em listas crescentes e o marcador `Total …` passou a encerrar o histórico (regex `totais?` não casava `total`).

- Seletor de origem do Novo Contrato: conta/cartão sem rótulo ganham nome de reserva e fontes que apenas espelham uma conta/cartão já selecionável deixam de repetir no grupo "vínculo anterior".

**Novidade (banco + interface).** O novo contrato passa a ser emitido diretamente por **conta** ou **cartão** da Minha Carteira, por **fonte independente** ou pelo **Capital padrão**, sem criar, vincular ou debitar fonte intermediária. Antes, contas e cartões apareciam só para consulta.
- **Banco (aplicado e registrado):** `20261130000100` (`create_contract_atomic_v2` + `contratos.funding_origin_kind/id`), `20261130000200` (`delete_contract_atomic` devolve pela origem real; remove `contract_creation_requests` e rotas), `20261130000300` (`private.ensure_contract_source` e 10 motores de recebimento/prévia com chamadas aditivas). A v1 e os contratos legados não mudam.
- **Cliente:** `domain/finance/contractFundingOrigin.ts` (valor do seletor leva o tipo `ACCOUNT:`/`CARD:`), `LoanFormFinancialSection`, `useLoanForm`, `loanForm.mapper/validators`, `contracts.service` (ramo `create_contract_atomic_v2`). Fonte vinculada/cartão-fonte segue o fluxo anterior.
- **Regras:** conta debita `personal_wallet_accounts`; cartão cria a compra (principal + custo, 1 a 120 parcelas) e não recompõe limite no recebimento; saldos e disponibilidades podem ficar negativos, com aviso contábil e sem bloqueio.
- **Provas:** `tests/db/direct-origin/` (13 grupos, PostgreSQL real com o esquema clonado de produção, 3 execuções seguidas, inclui concorrência com duas conexões e rollback forçado); definições em produção conferidas idênticas às testadas.
- **Limitações:** o recebimento sem destino cai no Capital padrão (criado no 1º recebimento); com destino em conta, o roteador passa pelo Capital padrão (efeito líquido zero); juros vão ao lucro do perfil; redução de capital, aporte legado (`process_lend_more_atomic`) e `process_contract_capital_edit_v1` não atendem contrato de origem direta antes do 1º recebimento (falham com erro explícito); estorno de recebimento segue recusando devolver principal quando a fonte não tem saldo; "compra já cobrada" só em fonte vinculada. Sem teste de interface ponta a ponta nem em aparelho.
- **Rollback:** reverter o commit do cliente; no banco, reaplicar as definições anteriores (v2 e colunas podem permanecer sem efeito).

## 30/11/2026 — Correção crítica: emissão atômica de contrato falhava em todo contrato novo

**Correção (banco).** `create_contract_atomic_v1`, usada por toda emissão de contrato desde a publicação da emissão atômica, falhava com `null value in column "portal_view_count" violates not-null constraint`: `jsonb_populate_record` não aplica `DEFAULT` de colunas `NOT NULL`, e `portal_view_count`, `portal_view_limit` e `capital_only_recovery` não eram informadas. Migration `20261130000050_fix_contract_creation_v1_not_null_defaults.sql` passa os padrões da tabela (0, 5 e false); nenhuma outra regra da função mudou.
- **Evidência:** reproduzido em PostgreSQL local com o esquema clonado de produção (erro idêntico) e corrigido (contrato, parcela e débito da fonte criados). Em produção, `contract_creation_requests` tinha 0 registros e nenhum contrato foi criado após a publicação da v1. Não foi possível reproduzir o erro direto em produção (chamada de teste bloqueada); a conclusão vem do clone e do estado dos dados.
- **Aplicação:** migration aplicada em produção e registrada em `schema_migrations`; definição conferida (baseline idêntica à de produção antes do ajuste), permissões `anon` negado e `authenticated` concedido.
- **Rollback:** reaplicar a definição anterior da função (sem as três chaves), o que reintroduz a falha.

## 29/11/2026 — Saldos reais e origem padrão na abertura de contrato (correção parcial)

- O seletor consulta o catálogo de origens autorizado por perfil, apresenta contas e cartões reais, inclusive saldos negativos e recursos sem vínculo, sem classificar fontes BANK como contas. Saldo ausente fica indisponível; cada recurso conserva sua identidade. Fontes históricas e emissão pelo cartão anteriormente vinculado permanecem disponíveis pelo fluxo já existente.
- Novo contrato começa no Capital padrão, não na primeira fonte cadastrada; atualização de fontes não reinicia o formulário. A emissão direta de conta/cartão ainda exige RPC transacional de criação e integração de recebimentos/estornos: não habilitada nesta correção. Não substituir o ID de um recurso pelo ID de uma fonte arbitrária. Nenhuma RPC, RLS, saldo ou histórico alterado.
- Testes estruturais focados realizados; Quality Gates completo, revisão independente e teste em dispositivo físico ainda pendentes. Rollback por git revert; sem rollback de dados necessário.


## 29/11/2026 — Fatura paga não dispara mais aviso de fechamento

**Correção.** Cartões cuja fatura do ciclo já foi paga ou está zerada não disparam mais avisos de `"Fatura vai fechar"` nem `"Fatura fecha hoje"`:
- **APK Android (`features/notifications/domain/nativeReminderPlan.ts`):** lembretes de fechamento agora só são agendados para ciclos com fatura em aberto (`invoiceDues`), alinhando o comportamento com o aviso de vencimento.
- **Sino do app e Web Push (`supabase/migrations/20261129191500_skip_paid_invoice_close_reminders.sql`):** incluído `'CLOSE'` no filtro `wallet_effective_cycle_amount <= 0` de `sync_wallet_notification_lifecycle` e `wallet_invoice_push_reminders` (migration no repositório; pendente de aplicação no Supabase remoto).
- **Testes:** `tests/notifications/native-reminder-plan.test.ts` (5/5), `npm run lint`, `npm run test:architecture`. Rollback: `git revert`.

## 29/11/2026 — Aportes diretos pela Carteira e disponibilidade negativa

**Melhoria.** Aportes roteados para conta ou cartão agora alteram diretamente o recurso escolhido, sem criar novas fontes-espelho e sem bloquear uma posição negativa.
- A migration remota `20261129183842_wallet_capital_advance_v1_direct_origins` atualizou `process_wallet_capital_advance_v1` para preservar `source_id` nulo nas rotas diretas; rotas históricas com espelho continuam reversíveis.
- `list_capital_advance_origins_v1` passou a exibir a disponibilidade líquida negativa do cartão, sem converter o valor para zero.
- Validações do domínio deixaram de tratar saldo/limite insuficiente como autorização bancária; valores da operação continuam positivos, com centavos e custos do cartão validados.
- Testes focados de aportes e cartão: 17/17 aprovados. Sem publicação web/Android nesta etapa; sem commit por solicitação.



## 29/11/2026 — Telas de contratos e capital sem seletores nativos

**Melhoria.** As listas do sistema nas telas de contratos e capital passaram para o seletor padrão do CapitalFlow ou para botões lado a lado.
- `PaymentManagerModal`: meio de pagamento com ícone por forma (PIX, dinheiro, transferência, cartão, boleto, outro).
- `ModalGroups`: tipo da fonte com ícones, acesso privado da carteira, destino do resgate (saque externo ou fonte, com logo) e conta da Carteira com logo.
- `RenegotiationModal`: periodicidade, aplicação e base dos juros em botões lado a lado. `AgreementView`: frequência do recálculo em botões.
- Novo `SourceOptionLogo` (logo do banco pelo nome ou ícone do tipo, como no card de fontes), também aplicado às listas de fonte em criar e editar conta.
- Somente visual: valores, RPCs, migrations e regras financeiras inalterados. `npm run test:quality` passou numa cópia limpa da `main` só com estas mudanças; revisão independente sem bloqueios. Conferido no navegador local (resgate, sem confirmar). Celular físico não testado. Rollback: `git revert` do commit.

## 29/11/2026 — Capital padrão e emissão atômica sem origem

**Novidade.** Contratos novos podem ser emitidos sem uma fonte cadastrada: a RPC transacional cria ou reutiliza um Capital padrão por perfil, debita esse recurso e registra o lançamento inicial na mesma transação.
- A migration foi aplicada remotamente e registrada como `20261129182050_contract_creation_atomic_v1_default_capital`.
- O índice único parcial garante no máximo um Capital padrão por perfil; contratos históricos não foram reclassificados.
- O servidor valida titularidade, principal, chave de idempotência e os campos permitidos do contrato; cartão continua exigindo origem explícita.
- Frontend: o seletor exibe “Capital padrão” e a ausência de origem deixa de bloquear empréstimos comuns. O build e a suíte financeira passaram; não houve publicação web/Android nesta etapa.
- Limitações: origens diretas de conta/cartão, recebimentos roteados e desvinculação histórica ainda exigem etapas próprias.


## 29/11/2026 — Janelas da Carteira sem seletores nativos

**Melhoria.** As janelas da Carteira que ainda usavam a lista suspensa nativa do sistema ou bolinhas de rádio passaram para o seletor padrão do CapitalFlow (`SelectOptionList`) ou para botões segmentados (`cf-seg`), com logo do banco em contas e cartões.
- Convertidas: criar conta (instituição com logos, tipo, PIX, fonte de capital, cartão vinculado, bandeira), detalhes da conta, contas a pagar (painel e página), despesas e receitas recorrentes, saldos iniciais do cartão, exclusão de parcelas no extrato da fatura, cadastro de cartão (conta vinculada e bandeira), importação e leitor de extrato (modo e categoria por linha, com ícone da categoria), arquivo recebido no celular, ações rápidas e atividade da conta.
- `SelectOptionList` ganhou `required`/`name` opcionais (campo oculto mantém a validação nativa do formulário). Novo `walletOriginOptions` padroniza a lista "conta ou cartão" com grupos e logos.
- `pages/PersonalWalletPage.tsx` não foi alterada: não é usada por nenhuma rota.
- Somente visual: valores enviados, RPCs, migrations e regras financeiras inalterados. Testes de harness ajustados para acionar o seletor novo pelo nome (mesma verificação). `npm run test:quality` passou numa cópia limpa da `main` só com estas mudanças (fixtures SQL com LF, como no CI). Conferido no navegador local; celular físico não testado. Rollback: `git revert` do commit.

## 29/11/2026 — Correção do botão Confirmar Aporte (data de hoje + feedback visível)

**Correção.** Corrigidos dois problemas que impediam ou silenciavam a confirmação do Novo Aporte:
- `NewAporteModal.tsx` enviava `operationDate = todayManaus` por padrão, fazendo `contractsService.addAporte` tratar qualquer aporte de hoje como opção estendida (`normalizedDate !== null`) e recusar o fallback para a assinatura remota de 9 parâmetros. Agora a data de hoje não bloqueia o fallback (somente data retroativa real, parcelamento > 1x ou repasse de taxa exigem a assinatura estendida).
- O botão **Confirmar Aporte** não fica mais silenciosamente `disabled` em validação e o alerta de erro agora aparece fixo no rodapé diretamente acima do botão (sem ficar escondido no fim do scroll).
- **Testes:** `npm run lint`, `npm run test:financial`, `npm run test:wallet-visual-next`. Rollback: `git revert`.

## 29/11/2026 — Compatibilidade de aportes com o schema remoto

**Correção.** O serviço de aportes identifica quando a RPC remota ainda possui a assinatura legada de nove parâmetros. Aportes sem opções estendidas usam essa assinatura de forma explícita; data retroativa, parcelamento e repasse de taxa não são descartados e exibem uma mensagem clara enquanto a versão estendida não estiver publicada.
- Nenhuma migration nova foi aplicada nesta correção. A candidata `20261129043000_wallet_capital_advance_v1_card_options.sql` permanece pendente porque ainda precisa ser revisada para aceitar saldos negativos e origens diretas sem fontes-espelho.
- Testes: `npm run test:financial` passou, incluindo os cenários de aportes, cartão, reversão e 50.000 cenários determinísticos.

## 29/11/2026 — Transferências contábeis aceitam saldo negativo

**Correção.** A transferência interna entre uma fonte de capital independente e uma conta da Minha Carteira agora registra também fontes com saldo zero ou negativo. O saldo insuficiente gera aviso não bloqueante e não autoriza cartão como dinheiro, crédito externo ou cobertura automática.
- Migration aplicada no Supabase: `allow_negative_capital_source_wallet_transfer` (registrada remotamente em `20261129180217`), com lock transacional, idempotência, auditoria, proteção de espelhos, conta arquivada/oculta e privilégios `anon=false`/`authenticated=true` verificados.
- O botão de Fontes continua disponível com total positivo igual a zero; a prévia mostra a posição posterior e identifica quando ficará negativa. A operação continua sendo `CAPITAL_TRANSFER`, sem receita ou lucro.
- Testes: arquitetura/PGlite da transferência 6/6; `test:wallet-settlement` passou nos casos de domínio e arquitetura, mas a fixture local já alterada `tests/fixtures/sql/capital-source-transfer-baseline.sql` produz hash diferente do contrato esperado pelo teste isolado de concorrência. `test:wallet-visual-next` 74/74; overview 8/8; pages 13/13; invoice-cycle 10/10; build passou. `test:quality` não é declarado verde por essa interferência local.
- Esta etapa não ativa Capital padrão, emissão atômica de contratos, origens diretas de empréstimos/aportes ou desvinculação histórica; essas mudanças exigem revisão de schema/RPC e gates próprios. Sem deploy Cloudflare/Android nesta etapa.

## 29/11/2026 — Listas de contas com logo do banco no padrão novo

**Melhoria.** O pagamento de fatura e outras janelas da Carteira passam a mostrar o logo da instituição em cada conta das listas de seleção, como já acontecia no lançamento rápido.
- Novo componente compartilhado `components/wallet/WalletAccountLogo.tsx` (logo do banco ou ícone de carteira para dinheiro em espécie).
- `PayInvoiceModal`: logo em cada conta de origem, ícone próprio para o registro manual, ícone `AppIcon` no cabeçalho, botões Total/Mínimo/Cancelar/Registrar com animação de toque e escolha do saldo restante como lista com ícones (sem rádio nativo).
- Logo também em `QuickIncomeModal`, `CapitalSourceTransferModal`, `AccountMovementModal` e na conta vinculada do `CardEditModal`.
- Somente visual: nenhuma regra de pagamento, RPC, migration ou cálculo alterado. Verificado no navegador local com a lista aberta (sem registrar pagamento). `npm run test:quality` passou (inclui `test:wallet-visual-next`). Não verificado em celular físico. Rollback: `git revert` do commit.

## 29/11/2026 — Ações da Carteira ao alcance do polegar

**Melhoria.** Na fatura atual, fechamento e vencimento ficam à esquerda do botão verde de pagamento; datas empilham apenas em telas estreitas para evitar sobreposição. Nas despesas de conta/cartão, entradas e movimentações, a confirmação fica à direita e usa o texto Confirmar; o modo salvar e continuar permanece disponível. Nenhum cálculo, RPC, condição de pagamento ou handler financeiro foi alterado. Teste de regressão de layout adicionado; validação CI e revisão independente pendentes no momento do commit.

## 29/11/2026 — Corrigir registro das notificações locais no APK

- A dependência `@capacitor/local-notifications@8.3.1` já estava instalada, mas a lista explícita de plugins do Capacitor permitia apenas `@capacitor/app`. Isso interrompia a sincronização Android antes da montagem do APK.
- Incluído `@capacitor/local-notifications` em `capacitor.config.json`, mantendo o plugin de navegação, o identificador do pacote, a assinatura permanente e todas as verificações obrigatórias do workflow. Acrescentado teste de regressão no gate Android.
- Verificação isolada da configuração: falha na configuração anterior e aprovação na nova, sem outras mudanças de configuração. Checkout local indisponível por DNS; gates completos e revisão independente deste commit pendentes. A integração direta solicitada serve para reexecutar a validação e a compilação protegida pelo CI; não comprova publicação.
- Sem alteração de dependências, regras financeiras, RPCs, RLS ou migrations. Rollback: reverter o commit, sabendo que a configuração anterior impede a publicação do APK com notificações locais.

## 29/11/2026 — Redução de requisições automáticas no Supabase e correção de notificações push (Web/Mobile)

**Correção.** Eliminados loops contínuos de consultas/reconexões Realtime no Supabase e corrigido o disparo de notificações push na versão web mobile e no APK Android:
- **Loop global de notificações e Realtime:** estabilizados callbacks via `useCallback`/`useRef` em `App.tsx`, `hooks/useAppNotifications.ts` e `layout/AppShell.tsx`, eliminando reconexão dos canais `notification-center-*`, `global-urgent-alerts-*` e `support-notifications-main-*` e consultas repetidas em `notificacoes` e `mensagens_suporte` a cada re-render.
- **Polling e rajadas no foco:** removido `setInterval(..., 3000)` com `select('*')` em `pages/ClientsPage.tsx` (agora busca apenas colunas necessárias no mount e ao voltar à aba com cooldown de 60s); removido `setInterval` de 45s em `pages/LegalPage.tsx`; adicionados cooldowns em `useAppNotifications.ts` (5 min para `sync_wallet_notification_lifecycle`), `PlatformAdminMfa.tsx` (5 min no `focus` para não-admins / 30s para admins) e `useWalletAccess.ts` (60s no `focus`); pausado polling com aba oculta em `OperatorSupportChat.tsx`, `usePortalUnread.ts` e `supportAdapter.ts`.
- **Push Mobile Web e Android nativo:** `hooks/useNetworkSync.ts` agora depende apenas de `activeUser?.id` e registra inscrição push silenciosamente apenas quando a permissão já está concedida (sem auto-prompt bloqueado em iOS/Chrome mobile); `services/pushSubscription.service.ts` deduplica `upsert` na sessão e bloqueia perfil `DEMO`; `services/notification.service.ts` passa a suportar `@capacitor/local-notifications` no APK Android, usa `navigator.serviceWorker.ready`, `tag` único por alerta e `data.url` no Web Mobile.
- **Sem alteração** em migrations, RPCs, ledger ou regras financeiras. Rollback: `git revert` do commit.

## 29/11/2026 — Emissão atômica em validação local

**Correção candidata, não publicada.** Corrigidos INSERT composto e mapeamento do número da parcela na nova RPC. Teste SQL em PGlite passou para emissão, replay e rollback por parcela inválida. Validação completa de autorização, cartão, concorrência e schema remoto permanece pendente; resultados anteriores dos gates não homologam estas correções.

## 29/11/2026 - Emissao de contrato atomica

**Correcao.** A criacao de contrato novo agora envia contrato, parcelas e efeito financeiro para `create_contract_atomic_v1`, com replay pelo ID da requisicao e uma unica transacao para fonte ou cartao. A migration esta apenas no repositorio; nao foi aplicada ao banco remoto.
- O aporte roteado ja existente em `main` foi preservado; nao foi duplicado.
- `npm run lint`, `npm run test:quality` e `npm run test:wallet-visual-next` passaram; o Quality Gates registrou apenas avisos/itens TODO preexistentes.
- Rollback: remover a chamada da RPC e aplicar migration corretiva; nao reverter dados financeiros ja confirmados.

## 29/11/2026 — Recuperação seletiva de sincronização da Carteira

**Correção.** Recuperada a atualização das referências bancárias dos cartões via Realtime, com revalidação ao retornar ao aplicativo ou à conexão, descarte de listeners e reutilização do cálculo projetado ao alternar cartões. Incluído teste determinístico de 50.000 cenários financeiros.
- A migration `20261123103500_wallet_bank_facts_realtime_publication.sql` é candidata no código e não foi aplicada ao banco nesta etapa.
- Não houve alteração de registros, pagamentos, estornos, ledger ou RLS.
- Build completo, gates, revisão independente, banco remoto, deploy e aparelho físico ainda precisam de verificação.

## 29/11/2026 — Formulário de contrato no padrão do app

**Melhoria (só interface).** `components/forms/LoanFormFinancialSection.tsx` e `.preview.tsx`: modalidade (Mensal, Quinzenal, Semanal, Parcelado, Diário), forma de lançamento (cartão ou débito), modo de cálculo do cartão e juros em % ou R$ usam o seletor padrão `cf-seg-tab` com ícones próprios; títulos "Condições" e "Condições do parcelamento" e ícones de prazo, vencimento, recebimento e fonte de capital trocados de ícones genéricos para os próprios; rótulos em letra miúda e caixa alta passam a texto normal legível. A melhoria anterior (0a65863) tinha sido desfeita pela reversão dd3a00a e usava ícones genéricos. Nenhuma regra de cálculo alterada.
- **Testes:** lint, test:quality, test:i18n, test:ui-copy, test:wallet-visual-next e build passaram; conferido no app local (Ajustar contrato). Não validado em celular físico.

## 29/11/2026 — Ajustar contrato: aumento de capital vira aporte com origem e custo do cartão

**Correção.** Na janela "Ajustar Contrato", quando o capital aumenta, a diferença já era registrada como aporte, mas pela RPC antiga (`process_contract_capital_edit_v1`), que debitava a fonte do contrato e ignorava o custo do cartão. Agora a janela mostra a origem do aporte (contas e cartões da Carteira e fontes independentes, mesma lista do Novo Aporte) e, no cartão, custo, taxa e total cobrado (`LoanFundingCostFields`). Ao salvar, `contractsService.saveLoan` chama `addAporte` (`process_wallet_capital_advance_v1`, sem alteração): o contrato recebe o valor do aporte e o cartão a compra com o custo (ex.: 500 no contrato, 500 + taxa no cartão). Redução de capital segue pela RPC antiga. O botão Novo Aporte do contrato permanece como atalho.
- **Arquivos:** `components/forms/CapitalAdvanceOriginFields.tsx` (novo), `LoanFormFinancialSection.tsx`, `LoanForm.tsx`, `features/loans/hooks/useLoanForm.ts`, `services/contracts.service.ts`, `domain/finance/capitalAdvanceOrigins.ts`.
- **Sem alteração** em migration, RPC, RLS ou ledger. Parcelamento da compra no cartão do aporte não foi incluído (exigiria nova versão da RPC).
- **Revisão independente** (agente separado): aprovado com ressalvas; corrigidos o total do cartão desatualizado ao mudar o valor e o rascunho entre contratos.
- **Testes:** `test:quality` 1225/1235 (10 TODO conhecidos), `test:financial` 66/66, `test:wallet-visual-next` 74/74, build. Não validado em celular físico nem no navegador com dados reais.
- **Rollback:** reverter o commit.

## 28/11/2026 — Novo aporte integrado à Minha Carteira

**Correção:** origem do aporte separa contas, cartões e fontes independentes; consulta saldo/limite do banco, reutiliza logotipos, identifica negativos e não permite escolher cartão sem vínculo válido. Contas e cartões elegíveis sem fonte anterior ganham vínculo somente na operação confirmada. A RPC transacional atualiza o contrato e parcela, registra uma única saída na conta ou compra à vista no cartão (total com taxa opcional), ou debita somente a fonte independente. Saldo independente pode ficar negativo; saldo em conta e limite do cartão são validados no servidor. Estorno segue a origem real, protegido contra duplicidade e edição/exclusão avulsa; compra paga ou conciliada exige tratamento próprio. Nenhum saldo histórico reconciliado, nenhuma compra antiga relançada. O custo do cartão fica registrado no lançamento e na auditoria do aporte, sem reescrever condições originais do contrato. O fluxo de edição de capital antigo e clientes desatualizados não foram migrados neste escopo.
- Migrações `20261128223029_wallet_routed_capital_advance_v1` e `20261128223449_protect_wallet_advance_linked_movements` aplicadas. Testes SQL transacionais com fixtures fictícias e rollback passaram: três origens, limite, saldo negativo, cartão e conta vinculados e sem vínculo, taxa, idempotência, conflito de chave, bloqueio de acesso entre usuários, proteção de lançamentos vinculados e estornos. Consulta autenticada validou a lista real. 14 verificações isoladas das funções de seleção/validação passaram. Testes de regressão adicionados ao gate financeiro. Anon EXECUTE revogado nas novas RPCs; advisor conferido. Checkout local indisponível por DNS, portanto lint/build/gates integrados, revisão independente e renderização em aparelho não executados antes do commit. CI, deploy e APK precisam de confirmação. Rollback por migração corretiva compatível com vínculos existentes, jamais reabrir estorno financeiro incorreto.

## 29/11/2026 — Documentos impressos não executam código do cadastro

**Correção de segurança (só app; sem migração, RPC ou RLS).** Antes, nome, endereço e documento do cliente (inclusive do link público de cadastro) entravam sem tratamento nos documentos jurídicos, recibos e cobrança Pix, abertos numa janela do próprio app; um nome com código podia rodar com acesso à sessão.
- Novo `utils/safeDocument.ts`: `escapeHtml`/`escapeTemplateData` (texto tratado na entrada dos modelos), `sanitizePrintableDocument` (DOMPurify no documento final, também em HTML antigo salvo), `sanitizeEditableDocument` (editor de minuta, mantém estilos) e `openPrintableDocument` (o app imprime e liga botões `data-cf-print`, sem script dentro do documento).
- Aplicado em nota promissória, confissão (com assinaturas), mútuo, notificação, quitação, promissória do sistema, relatório DRE, recibo, cobrança Pix (QR agora desenhado pelo app, sem script externo), impressão de documentos salvos (Jurídico e Portal), assinatura pública e prévias em `iframe` (com `sandbox`, sem scripts).
- Cadastro pelo link público recusa `< > { }` e caracteres de controle em nome e endereço (reforço no navegador).
- O hash SHA-256 dos documentos usa os dados (snapshot), não o HTML: documentos já assinados não mudam.
- **Testes:** `tests/security/print-document-xss.test.ts` (nome malicioso em todos os modelos, limpeza do HTML salvo e varredura de toda saída de HTML; falha no código antigo e passa no novo), dentro de `test:ai-security`. Conferido no navegador local: o nome malicioso aparece como texto, nenhum código roda, estilos, QR e botão de imprimir são mantidos. Revisão independente: aprovado com ressalvas baixas, depois de corrigir duas saídas apontadas na primeira rodada. Não validado em celular físico.
- **Pendente:** validação do cadastro público também na função do servidor (`client-registration`), que exige publicar a função.

## 28/11/2026 — Carteira: fatura atual em destaque, saldo previsto nas contas e navegação por mês

**Novidade (só interface, somente leitura; sem migração, RPC, RLS ou ledger).**
- `features/wallet/domain/walletMonthView.ts` (novo, funções puras): navegação de meses, horizonte da previsão e itens do mês. Mês atual mantém os próximos 30 dias mais vencidos (comportamento anterior). Mês futuro: previsão acumulada de hoje até o fim do mês escolhido, com receitas fixas uma vez por mês a partir do cadastro e sem repetir mês já recebido. Mês passado: sem previsão; lista o que venceu ou entrou no mês com a situação (pago, em aberto, vencido, recebido). Reaproveita `calculateWalletBalance` e `calculateAccountProjections`.
- Seletor mensal compartilhado (`WalletMonthSelector`, `useWalletSelectedMonth`, guardado na sessão do navegador) na Visão geral, Contas e Pagar, com atalho "Hoje".
- Visão geral: balanço e vencimentos do mês escolhido; indicadores de hoje (guia de gastos, resumo do topo) continuam no mês atual.
- Contas: "Saldo atual (hoje)" e "Previsto" no topo e em cada conta (`AccountCardStack` com `forecast`), com legenda de origem e período.
- Pagar: vencimentos do mês escolhido (faturas, contas a pagar e saídas pendentes) com total em aberto e pago.
- Cartões: bloco "Fatura atual" abaixo da pilha de cartões com valor, situação, fechamento, vencimento, prévia da próxima fatura e ação "Pagar fatura"; fluxos existentes preservados.
- **Testes:** `tests/wallet/wallet-month-view.test.ts` (7), `wallet-month-selector-render.test.tsx`, novo caso em `account-card-stack-order.test.tsx` e em `wallet-overview-account-identity.test.ts`, só com dados fictícios. Gates passando: lint, test:quality, test:wallet-visual-next, test:i18n, test:ui-copy, test:wallet-overview, test:wallet-pages, test:wallet-invoice-cycle, test:financial, test:wallet-statement-import e build. Revisão independente: aprovado com ressalvas (corrigidas). Render no navegador não conferido com dados reais (sessão sem login; modo demonstração não abre a Carteira). Não validado em celular físico.
- **Limitação:** despesas recorrentes entram na previsão quando já geradas como conta a pagar (hoje até 3 meses à frente).
## 28/11/2026 — Credenciais privadas e MFA seletivo

**Segurança:** senhas e códigos legados passam a hashes bcrypt em tabela privada com RLS e sem acesso dos clientes. Valores antigos verificados antes da remoção do texto claro; novas escritas legadas são capturadas e protegidas. Login legado mantém a verificação e o limite persistente. A gestão de credencial legada exige administrador da plataforma e não altera a senha do Supabase Auth. Preparada verificação em duas etapas TOTP apenas para SUPER_ADMIN, com ativação voluntária após comprovação do fator e da sessão AAL2. Depois da ativação, os privilégios globais que consultam `is_platform_super_admin` exigem AAL2 e fator verificado. O fluxo de desafio fica fora do App. Sem bloqueio prévio à inscrição. Nenhuma alteração de saldos/contratos.
- Migrações `20261128204920_p0_hash_legacy_profile_credentials` e `20261128205004_p0_stage_platform_admin_mfa_activation` aplicadas. Testes SQL passaram: ausência de texto claro, acesso privado, senha fictícia correta/incorreta, rejeição de redefinição por operador, proteção de MFA contra ativação sem fator e usuário comum, acesso administrativo preservado antes da inscrição e bloqueio de AAL1 após ativação simulada com rollback. Nenhum fator real inscrito ou ativado. Testes estáticos adicionados. Gates locais, revisão independente e login real em aparelho não executados; verificar CI e versão publicada antes de ativar. MFA não é uma auditoria completa de todas as RPCs; recuperação de fator exige intervenção segura de proprietário. Chaves externas e webhooks não rotacionados nesta etapa. Frases de recuperação antigas e contas sem vínculo Auth requerem migração própria.

## 28/11/2026 — Fechamento de rotas legadas e validação de interface

**Correção:** duas RPCs legadas de login sem consumidores ativos identificados foram restringidas ao serviço, evitando caminhos paralelos ao limitador. Extraída a validação de e-mail para utilitário sem mudar a expressão regular, corrigindo falso positivo de `test:ui-copy` após a aprovação de i18n e build Web no pipeline anterior. Migração `20261128201712_p0_close_unused_legacy_login_paths` aplicada e permissões verificadas. Gates locais/revisão independente indisponíveis; confirmar CI e APK. Nenhum dado ou credencial alterado.

## 28/11/2026 — Isolamento de administração e reforço da segurança Web

**Segurança:** acesso global reservado ao administrador da plataforma; demais perfis mantêm escopo próprio e vínculos autorizados. Login legado limitado a oito tentativas por perfil em 15 minutos, com contador persistente protegido. Cabeçalhos Web contra enquadramento, MIME sniffing, objetos ativos e referência excessiva; CSP parcial, sem restringir scripts, redes ou imagens nesta etapa. Corrigidas duas mensagens de senha que quebraram o teste i18n da publicação anterior, com dicionários PT/EN/ES, sem remover testes. Migração `20261128201341_p0_scope_global_admin_and_limit_legacy_login` aplicada. Testes SQL transacionais passaram para isolamento, acesso global legítimo, limitação de tentativas e proteção do contador. Sem mudanças permanentes em dados financeiros. Gates locais e revisão independente indisponíveis; validar CI, deploy e APK. Rotação de chaves, MFA, eliminação de PINs legados, CSP completa e webhooks dependem de validação adicional.

## 28/11/2026 — Contenção de segurança P0

**Segurança:** privilégios administrativos não são mais concedidos automaticamente no cadastro ou na recuperação do perfil. Campos de identidade protegidos no servidor. RPCs legadas restritas ao serviço; ajuste de saldo preserva RLS. API administrativa não redefine senhas. Convites validados sem expor lista e vinculados por token e sessão autenticada, com e-mail confirmado. Novos membros usam senha do Auth; o login legado apenas resolve uma identidade já vinculada, sem provisionar ou redefinir senha. Nenhuma movimentação financeira alterada. Testes transacionais iniciais e permissões verificados; testes integrados, entrega Web/APK e fluxo completo de novos convites ainda devem ser verificados. Rotação de credenciais, MFA e migração completa de PINs pendentes.

## 28/11/2026 — Aviso de fatura fechada e intervalo até o vencimento

**Melhoria:** o fechamento do ciclo gera um evento próprio (`CLOSED`) na data de fechamento, substituindo o aviso antecipado. O evento expira no dia seguinte e a cobrança volta a ser lembrada somente na janela de três dias do vencimento, se houver saldo a pagar. A Carteira, a central e o gerador de push utilizam a mesma distinção. O push de fechamento reutiliza a tag do aviso antecipado para substituí-lo. Fechamento determinado pelo ciclo cadastrado, sem confirmação de horário bancário. Sem alterações financeiras.
- Migração `20261128190629_invoice_closed_distinct_notification_event` aplicada e Edge Function de lembretes atualizada (versão 2; JWT mantido). Teste SQL transacional passou para transição, retirada do aviso anterior, idempotência e rollback; consulta do gerador push comprovou fechamento, intervalo sem alertas e vencimento. Regressões de frontend incluídas; gates integrados e revisão independente não executados localmente. Entrega efetiva ao aparelho e deploy web/APK não confirmados. Retry e reativação após estorno continuam pendentes.
- Rollback: revert do frontend, restaurar código e SQL anteriores por migração corretiva compatível com histórico CLOSED, sem excluir notificações.

## 28/11/2026 — Ciclo de vida dos alertas (etapa 1)

**Correção:** o sino consulta o ciclo e saldo em aberto no servidor, atualiza a contagem diária, encerra avisos expirados ou quitados e preserva o histórico. Duplicidades de fatura e marcos de cobrança passam a ser bloqueadas por identidade do evento, com serialização no banco. Dispensa de um marco não silencia o seguinte. Atualização a cada minuto em primeiro plano, foco/retorno ao app e tratamento de UPDATE em Realtime. Fechamento no dia da virada do ciclo também aparece na Carteira. Nenhuma mudança em saldos, pagamentos ou contratos.
- Migração aplicada: `20261128185138_notification_event_lifecycle_and_deduplication`. Testes SQL transacionais passaram para atualização de texto, duplicidade, expiração, repetição, isolamento por perfil e rollback; 8 verificações isoladas do helper passaram. Regressões adicionadas. Execução anônima revogada. Revisão independente e gates completos locais não realizados; verificar CI, deploy e APK separadamente.
- Limitações: entrega push nativa, retry de envio, atualização imediata por mutação de pagamento e reativação após estorno permanecem para etapa posterior. A data prevista de fechamento não comprova fechamento oficial do banco. Sem exclusão de histórico.
- Rollback: reverter frontend e, se necessário, retirar trigger/RPC por migração corretiva, preservando histórico e metadados de resolução.

## 28/11/2026 — Campos financeiros com indicadores integrados

**Melhoria de interface.** Percentuais confirmados exibem o símbolo junto ao número (30%, 30,5%), sem casas decimais desnecessárias. A edição aceita vírgula, ponto e símbolo percentual; o valor entregue aos cálculos permanece numérico. O campo de juros ganha largura com colunas equilibradas e empilhamento abaixo de 360 px. O capital exibe R$ junto ao valor confirmado, preservando a máscara por centavos durante a edição. Calculadora mantida. Rótulos mais legíveis e orientação de ajuste de capital em toda a largura. Nenhum cálculo financeiro, RPC ou dado alterado.
- **Validação:** 21 casos isolados passaram usando a função de exibição candidata e o parser existente com sintaxe de tipos removida. Regressões estáticas e de percentuais adicionadas à suíte. Checkout local indisponível por DNS; suíte React, gates completos, revisão independente e validação visual em aparelho físico não executados. Verificar CI e deploy separadamente.
- **Rollback:** reverter o commit; nenhuma migração necessária.

## 28/11/2026 — Ajuste atômico de capital e fontes negativas

**Correção:** restaura a regra de saldo negativo nas fontes, que havia regredido no Supabase. O ajuste manual de capital usa uma RPC transacional, com confirmação do saldo negativo, validação do capital anterior e idempotência. Redução corrige o desembolso, sem simular um recebimento. Juros de ciclos mensal, semanal e quinzenal sem ajustes parciais são recalculados sobre o principal em aberto; demais modalidades preservam os encargos já contratados. Ciclos parcialmente liquidados e operações com acordo/proposta ativos são protegidos. Alterações cadastrais simultâneas devem ser salvas separadamente. Estorno do aporte restaura também os juros quando recalculados. Removido o fallback de redução com múltiplas escritas independentes.
- Migrações aplicadas: `20261128180800_restore_negative_capital_and_atomic_contract_edit` e `20261128181018_validate_contract_capital_edit_finite_values`.
- **Validação real:** testes transacionais no Supabase (aumento com confirmação, recusa sem confirmação, juros, redução, repetição, conflito de capital anterior, estorno e rollback), isolamento de outro perfil, rejeição de NaN e ausência de EXECUTE para anon nas três RPCs. Nenhum contrato ou movimentação financeira de teste permaneceu alterado. Gates completos do frontend e revisão independente não executados localmente (checkout indisponível); verificar CI antes de declarar release.
- **Rollback:** reverter o commit de frontend e, se necessário, restaurar as definições anteriores das RPCs por migração corretiva, sem apagar lançamentos realizados durante a vigência.

## 28/11/2026 — Fatura do cartão: categorias legíveis e "Próximas faturas" que fecha com o limite

**Melhoria (só interface).** `features/wallet/pages/WalletCardsPage.tsx`: "Gastos da fatura por categoria" passa a usar a lista (`layout="list"` de `CategoryBreakdownPanel`) no lugar do carrossel de anéis, que cortava nomes e valores no celular. O quadro "Próximas faturas" passa a somar também as parcelas futuras informadas na abertura do cartão (`initial_future_installments_balance`), só na fatura atual, com a legenda do que está incluído. Antes ele mostrava só as faturas lançadas, e a soma fatura + próximas faturas não fechava com o limite utilizado, que já incluía essa abertura (`invoiceStatementDomain.ts`, `futureCommitments`).
- **Sem mudança** em cálculo de limite, fatura, ledger, RPC, migration ou RLS; leitura apenas.
- **Testes:** `tests/wallet/wallet-ui-architecture.test.ts` (novo caso); `test:wallet-visual-next`, `test:wallet-pages`, `test:wallet-overview`, `test:wallet-invoice-cycle` sem falhas. Não validado em celular físico nem no navegador com dados reais.
- **Rollback:** reverter o commit; sem efeito em banco.

## 27/11/2026 — Fluidez da interface e taxas fracionárias

**Melhoria:** tokens de movimento compartilhados para botões, seletores e modais, com desaceleração e suporte a movimento reduzido. Cabeçalho e auditoria do contrato passam a usar os SVGs próprios. **Correção:** digitação decimal explícita de taxas (25,5%, 2,75%, 0,5%) sem máscara de centavos; quantias monetárias preservam o comportamento anterior. Colagem e expressões continuam disponíveis. Sem mudanças no Supabase, rotas, dependências ou contratos existentes.
- Integração dos candidatos `3193699` e `f696a8f` solicitada expressamente pelo proprietário. Testes isolados registrados nas etapas anteriores; suíte integrada e revisão independente não executadas antes da integração por limitação do ambiente. CI e publicação devem ser conferidos separadamente.

## 27/11/2026 — Contas com maior saldo primeiro

**Melhoria (só interface).** `components/wallet/AccountCardStack.tsx`: "Suas contas" passa a listar a conta com mais saldo primeiro (comparação em centavos; empate em ordem alfabética). Novo teste `tests/wallet/account-card-stack-order.test.tsx` incluído em `test:wallet-visual-next`.

## 27/11/2026 — Fundo dos botões de movimentar conta

**Melhoria (só interface, registro retroativo do commit e47e683).** `components/wallet/AccountActivityPanel.tsx`: Receita, Receber, Despesa, Pagar e Transferir deixam o fundo quase preto com borda forte por placas levemente elevadas (`bg-slate-800/45` com contorno sutil), realce azul do padrão da Carteira na opção aberta e animação do ícone ao tocar. Conferido no app local; não validado em celular físico.

## 27/11/2026 — Editar conta reconhece o cartão já cadastrado

**Correção (só interface).** `components/wallet/AccountDetailsPage.tsx`: quando a conta já tem cartão (vinculado à conta ou do mesmo banco sem conta definida), a edição não pergunta mais "Possui cartão de crédito"; mostra o cartão vinculado com o limite real dele e explica que o limite usado nas contas é o do cartão. O "Limite de crédito informado" da conta era só anotação (não entrava em cálculo) e deixa de ser salvo nesse caso, evitando dois limites diferentes.
- **Testes:** conferido no app local com conta e cartão do mesmo banco; `test:quality` e build. Não validado em celular físico.

- **Melhoria (27/11/2026):** em Movimentar conta, Despesa inclui a opção Pago todo mês para cadastrar despesas fixas e dívidas recorrentes no mesmo formulário.

- **Melhoria (27/11/2026):** o atalho Receita abre direto no formulário. A opção Recebo todo mês muda o cadastro para receita fixa na mesma tela.

- **Melhoria (27/11/2026):** categorias com seletor por ícones em movimentações, despesas e compromissos. Despesas fixas usam a janela compartilhada, e os atalhos distinguem Receita avulsa de Receita fixa.

- **Melhoria (27/11/2026):** os atalhos de movimentação da conta ocupam três colunas e são mais compactos no celular.

## 29/11/2026 — Novo Aporte com data retroativa, parcelamento no cartão (2x–48x) e repasse opcional de taxa

**Novidade (RPC + interface, com autorização expressa).** `supabase/migrations/20261129043000_wallet_capital_advance_v1_card_options.sql`, `domain/finance/capitalAdvanceOrigins.ts`, `services/contracts.service.ts`, `components/modals/NewAporteModal.tsx`, `components/LoanForm.tsx` e `components/modals/wrappers/LoanModalsWrapper.tsx`:
- Adicionado atalho **Novo Aporte** direto no cabeçalho de **Ajustar Contrato**.
- Evoluída a RPC `process_wallet_capital_advance_v1` (com defaults retrocompatíveis) para aceitar `p_operation_date` (data retroativa), `p_card_installments` (1 a 48x na fatura do cartão) e `p_pass_card_fee_to_client` (repassar taxa do cartão ao cliente na parcela escolhida, com snapshot em `meta.before`/`meta.after` preservando estorno atômico via `reverse_capital_advance_v4`).
- Atualizado `NewAporteModal` com `FinancialCalculatorInput`, seletor de data, `LoanFundingCostFields`, parcelamento na fatura e toggle de repasse de taxa, além do reset completo de estado ao trocar de contrato.
- **Nota operacional:** a migration `20261129043000_wallet_capital_advance_v1_card_options.sql` precisa ser aplicada no Supabase para ativar os novos parâmetros em produção.

## 28/11/2026 — Correção do gerador de Pix direto (chave celular no padrão Bacen +55)

**Correção.** `utils/pixGenerator.ts` e `components/modals/InstallmentPixModal.tsx`: corrigido bug em `normalizePixKey` que tratava chaves celulares de 11 dígitos sem `+55` como CPF (código de telefone de 11 dígitos era inalcançável), fazendo bancos rejeitarem o QR Code / Copia e Cola. Agora valida CPF por módulo 11, formata celulares no padrão E.164 (`+55...`), calcula tamanho EMV e CRC16-CCITT em bytes UTF-8 e oferece alternância rápida `Celular (+55) / CPF` no modal para chaves de 11 dígitos. Adicionados testes em `tests/pix/pix-generator.test.ts`.

## 28/11/2026 — Campo único de devedor, alinhamento de datas e contraste dos botões de modalidade

**Melhoria (só interface).** `components/forms/LoanFormClientSection.tsx` e `components/forms/LoanFormFinancialSection.tsx`: unificados o menu antigo de seleção e o campo de nome do devedor em um único combobox (digitar para buscar/criar + seta para abrir a lista completa); alinhados verticalmente os campos `Data do empréstimo` e `Vencimento (1º)`; melhorado o contraste visual dos botões de modalidade (`Mensal`, `Quinzenal`, `Semanal`, `Parcelado`, `Diário`) sobre bandeja escura (`slate-950`) com superfície própria nos botões inativos (`slate-800/55`).

## 27/11/2026 — Formulários com campos curtos lado a lado (Carteira, Empréstimos, Simulador, Perfil e Lembretes)

**Melhoria (só interface).** Campos naturalmente curtos que antes empilhavam em largura total passaram a ficar lado a lado em 21 formulários do app:
- **Carteira:** `BankAccountDetailsFields.tsx` (`Agência + Dígito`, `Número da conta + Dígito + Operação`, cheque especial), `AccountDetailsPage.tsx` (`Apelido + Banco`, `Tipo de conta + Tipo da chave PIX`, além da correção do texto cortado no seletor de logotipo/imagem), `QuickExpenseModal.tsx` (`Data + Conta de Origem` lado a lado no modo Conta/PIX), `CreateAccountModal.tsx` (`Tipo de Conta + Saldo Inicial`, `Fechamento + Vencimento`, `Bandeira + Final`), `WalletCardsPage.tsx` (`Final + Limite total`, `Fechamento + Vencimento`, `Validade mês + ano`), `CardInitialBalancesModal.tsx`, `CardOpeningFields.tsx`, `AccountMovementModal.tsx`, `AccountPendingOperations.tsx`, `RecurringIncomePanel.tsx`, `RecurringObligationsPanel.tsx`, `WalletPayablesPanel.tsx`, `InvoiceOverrideModal.tsx`, `QuickIncomeModal.tsx`, `QuickWalletActionsModal.tsx` e `WalletPayablesPage.tsx`.
- **Empréstimos, Pagamentos e Simulador:** `LoanFormFinancialSection.tsx` (`Principal + Juros`, `Data Empréstimo + Vencimento (1º)`, `Multa + Mora`, `Data + Valor cobrado`, parcelas), `SimulatorPanel.tsx`, `PaymentRegistrationForm.tsx` e `PaymentOfferModal.tsx`.
- **Perfil, Cobrança e Lembretes:** `ProfilePage.tsx` (`Juros + Multa + Mora` e `Meta de Capital + Meta de Lucro`), `CollectionAutomation.tsx`, `ScopedCollectionAutomation.tsx` e `ReminderFormModal.tsx`.

## 27/11/2026 — Editor de posição direto na barra superior (Web) e limpeza de menus no Perfil

**Melhoria (só interface).** `layout/HeaderBar.tsx`, `layout/AppShell.tsx`, `layout/navigationPreferences.ts`, `App.tsx`, `pages/ProfilePage.tsx`: removida a lista manual "Personalizar Menus" (`Barra Superior (Fixo)` / `Menu Lateral`) de **Perfil → Preferências & Menus** em Web e Mobile; adicionado editor inline de posição por arraste direto na barra superior desktop (botão grade `⋮⋮` → arrastar abas → `Concluir`/`Cancelar`), alinhado ao editor já existente na barra inferior mobile e reutilizando `saveNavConfig` com persistência local + sincronização.

## 27/11/2026 — Cidade e Estado (UF) lado a lado no Perfil

**Melhoria (só interface).** `pages/ProfilePage.tsx`: campos **Cidade** e **Estado (UF)** passam a ficar lado a lado também no celular (`grid-cols-[minmax(0,1fr)_5.5rem]`), preservando a grade `4 + 2` em telas maiores.

## 27/11/2026 — Animação dos ícones mais visível

**Melhoria (só interface).** `index.css`: ao ativar uma aba, o ícone inteiro dá um pulo (`cf-icon-pop`, 560 ms, até 122% com leve giro), além das partes internas, que agora têm amplitude maior e duram 680 ms. Ícone do cabeçalho entra de 60% com giro (620 ms). Ao passar o mouse, o ícone sobe e cresce 16%; ao tocar no celular, afunda para 82%. Movimento reduzido continua desligando tudo. Vale para barra inferior, abas da Carteira e cabeçalhos de página. **Correção:** o cabeçalho do Atendimento (`features/support/OperatorSupportChat.tsx`) usava um ícone genérico (lucide `MessageCircle` em círculo azul) e passou ao ícone próprio `assistant` no fundo escuro, igual às outras páginas e à aba Chat. Abas Ativos/Clientes (`ChatSidebar.tsx`) no padrão das abas da Carteira (ícones próprios `chat`/`clients`, texto normal, realce azul), "Gerenciar conversas" com ícone próprio `trash` e texto normal, e botões do topo (voltar, tema, fechar) no quadrado neutro `rounded-xl` da Central de Alertas. **Varredura dos outros botões:** novas classes compartilhadas `cf-seg`/`cf-seg-tab` (`index.css`, ativo por `data-active`) no padrão das abas da Carteira, aplicadas aos seletores Contratos/Balanço do Painel (`DashboardPage.tsx`, `DashboardLayout.tsx`), Mensal/Diário/Calculadora (`CalculatorModal.tsx`), Pagar diária/Amortizar (`FlexibleDailyScreen.tsx`), Pix direto/InfinitePay (`InstallmentPixModal.tsx`) e Documento/Assinaturas/Auditoria (`LegalDocumentModal.tsx`), com ícones próprios no lugar dos genéricos. Botões de ação em caixa alta com letra miúda passaram a texto normal `text-sm font-semibold` (`AgreementView`, `PaymentRegistrationForm`, `NotificacaoCobrancaView`, `MasterScreen`, `LegalContractPage`, `LegalPage`, `AIAssistantModal`); cores de significado (juros em laranja, quitação em verde) mantidas.
- **Testes:** animação conferida no app local (valores de transform durante a animação); `test:quality`, `test:wallet-visual-next` e build. Não validado em celular físico.

## 27/11/2026 — Fontes de Capital no padrão da lista de contas da Carteira

**Melhoria (só interface).** `components/cards/SourceCard.tsx`: logo do banco preenchendo o quadro de 48 px (prioridade sobre imagem enviada quando o nome é de banco conhecido), faixa lateral na cor da marca, nome em texto normal com `MarqueeText`, tipo e contratos em texto normal, ícones próprios por tipo quando não há logo e ações reduzidas a editar/excluir (os contratos abrem os detalhes). Removidos o ícone apagado no canto e a busca de logos externos (clearbit). `utils/bankLogoRegistry.ts`: apelido exato "nu" → Nubank.
- **Testes:** `test:quality`, `test:wallet-visual-next`, `test:wallet-statement-import` e build passaram; conferido no app local em 375 px. Não validado em celular físico.

- **Melhoria (27/11/2026):** os anéis de gastos preenchem até a participação da categoria ao entrar na área visível, e os ícones de navegação têm movimentos mais nítidos.

## 27/11/2026 — Animações dos ícones de navegação

**Melhoria.** Os ícones da barra inferior e da Carteira animam suas partes internas ao ativar uma aba. Os cabeçalhos ganham entrada e a Carteira usa um indicador deslizante na aba ativa. Os movimentos são únicos por ativação e respeitam a preferência de movimento reduzido.

## 27/11/2026 — Nome longo em botão pequeno rola sozinho

**Melhoria (só interface).** Novo `components/ui/MarqueeText.tsx`: quando o texto não cabe, desliza devagar até o fim e volta, com pausa nas pontas; quando cabe, fica parado; com "reduzir movimento" ligado, mostra reticências como antes (`@keyframes cf-marquee` em `index.css`). Aplicado na escolha de categoria (`CategoryIconPicker.tsx`), na faixa de categorias (`CategoryBreakdownPanel.tsx`) e nos rótulos da barra inferior (`layout/BottomNav.tsx`).
- **Testes:** type-check, `test:quality`, `test:wallet-visual-next` e build passaram. Não validado em celular físico.

## 27/11/2026 — Padronização dos ícones na Central de Alertas, Carteira e Painel

**Melhoria (só interface).** Adicionados os ícones próprios `bell` (com variante `onColor`) e `bulb` em `components/icons/AppIcons.tsx`:
- **Central de Alertas (`layout/HeaderBar.tsx` e `components/notifications/NotificationAvatar.tsx`):** cabeçalho com o ícone próprio `bell` sem moldura e título em texto normal; lixeira e fechar no mesmo botão neutro `h-9 w-9 rounded-xl`; sino na barra superior no tamanho padronizado (inclusive mobile); todos os avatares de notificação (foto, iniciais, logo do banco e ícone) no mesmo quadro `h-10 w-10 rounded-xl`, com o logo do banco preenchendo o quadro e reconhecimento do banco na mensagem (`C6 Bank`, etc.).
- **Barra de navegação inferior (`layout/BottomNav.tsx`):** no padrão da barra da Carteira — ícones de 27 px, botões maiores (`min-w-[76px]`, `min-h-[3.75rem]`), rótulo em texto normal (sem caixa alta) e realce do ativo igual ao da Carteira.
- **Carteira e Painel:** substituídos os ícones genéricos/pequenos de **Saúde financeira** (`WalletSpendingGuide.tsx`), **Contas** e **Cartões** (`WalletOverviewSummary.tsx`), **Compromissos** (`WalletOverviewPage.tsx`, `WalletPayablesPage.tsx`), **Visão do mês** (`WalletReportPage.tsx`), **Ações rápidas `+`** (`WalletExpenseFab.tsx`), **Balanço Mensal** (`MonthlyBalanceReport.tsx`) e indicadores do **Painel** (`DashboardPage.tsx`).
- **Lançamento rápido (`QuickExpenseModal.tsx`):** campos **Iniciar na parcela** e **De (Total de parcelas)** posicionados lado a lado (`grid-cols-2`) também no celular, e **Data da Compra** movida para dentro do bloco **Fatura do cartão** no modo cartão para ser configurada junto ao ciclo e às parcelas sem passar batida.

## 27/11/2026 — Auditor IA, gráfico Evolução, compromissos da Carteira e risco de clientes

**Correção.**
- `domain/dashboard/stats.ts`: `LOAN_INITIAL`/`LOAN_CREATED`/`APORTE` passam a contar como saída no gráfico **Evolução** (a série Saídas ficava zerada); estatísticas expõem `lateCount`, `exposureShare`, `topDebtorsShare` e `topLateLoans`. Cores da rosca alinhadas aos ícones dos filtros (em dia verde, atrasado âmbar, quitado índigo, renegociado roxo; vermelho fica para atraso crítico).
- `features/dashboard/AIBalanceInsight.tsx` + `services/internalAI.service.ts`: o **Veredito do Auditor IA** usa os mesmos números do Balanço/Saúde da Carteira (`buildDashboardStats`) e os Recebimentos do mês (`buildMonthlyBalances`), sem cálculo paralelo; acusa concentração crítica quando a exposição ao risco passa de 50% do capital ou os 3 maiores devedores passam de 40%.
- `components/wallet/walletBalanceDomain.ts` + `WalletOverviewPage.tsx`: **Compromissos (próx. 30 dias)** — faturas, contas a pagar e pendentes que vencem nos próximos 30 dias (mais os vencidos) entram no previsto; antes só o mês corrente, e uma fatura vencendo no início do mês seguinte mostrava R$ 0.
- `pages/ClientsPage.tsx`: risco do cliente considera só contratos não arquivados com saldo em aberto; sem contrato aberto mostra "Sem histórico". Rótulo "CRÍTICO" com acento.
- `layout/AppShell.tsx`: espaço inferior maior no conteúdo para os botões flutuantes não cobrirem o fim da página.
- Inclui no código os botões do topo de Clientes e ícones `portal`/`userPlus` (Antigravity), já descritos na entrada "Botões e ícones do cabeçalho de Clientes".
- **Testes:** novo `tests/financial/dashboard-auditor-consistency.test.ts` (3/3) e teste de horizonte de 30 dias (4/4 no arquivo). `test:quality`, `test:wallet-visual-next` (62), `test:wallet-statement-import` (78), `test:wallet-invoice-cycle` (10), `test:financial`, testes de arquitetura da fatura, `npm audit --omit=dev --audit-level=high` e build passaram. Sem migração nem alteração de RPC. Não verificado em celular físico.

## 27/11/2026 — Botões e ícones do cabeçalho de Clientes

**Melhoria (só interface).** `pages/ClientsPage.tsx` e `components/icons/AppIcons.tsx`: botões **Novo Link de Inscrição**, **Excluir Vários** e **Novo Cliente** padronizados em altura única (`h-9`, `whitespace-nowrap`, sem quebra em duas linhas) e atualizados com os ícones próprios (`portal`, `trash` e `userPlus`, com variante clara `onColor` sobre botões coloridos).

## 27/11/2026 — Perfil → Atualizações com uma entrada por dia

- `src/constants/changelog.ts`: as 14 entradas de 27/11 e as 7 de 26/11 foram reunidas em uma entrada por dia (todos os itens mantidos, sem repetição, novidades primeiro). Lista: 36 → 17 entradas.

## 27/11/2026 — Ícones na conta: movimentar, categorias e extrato

**Melhoria (só interface).** `components/wallet/AccountActivityPanel.tsx`: botões Receita, Receber, Despesa, Pagar e Transferir com ícones próprios; lista de categorias com o ícone colorido de cada categoria; linhas do extrato com o ícone da categoria (borda verde para entrada, vermelha para saída) no lugar da seta genérica.
- **Testes:** `test:quality`, `test:wallet-visual-next`, Carteira e build passaram; conferido no app local em 411 px.

## 27/11/2026 — Contraste dos ícones próprios e remoção de botão redundante de atualizar

**Melhoria (só interface).** `AppIcon` (`components/icons/AppIcons.tsx`) recebeu a variante clara `onColor` (cores claras/brancas no próprio SVG, sem moldura extra) para os ícones sobre botões coloridos ativos nas abas **Contratos/Balanço** (`pages/DashboardPage.tsx`), nos filtros do painel (**Todos**, **Pagos**, **Arquivados**, etc. em `components/dashboard/DashboardControls.tsx`) e nas abas ativas do cabeçalho (`layout/HeaderBar.tsx`). Removido também o botão redundante de atualizar do cabeçalho do **Extrato Financeiro** (`pages/FinancialStatementPage.tsx`), já coberto pelo gesto de puxar para atualizar.

## 27/11/2026 — Ícones próprios: menus, contrato, painel, jurídico, simulador e atendimento

**Melhoria (só interface).** O conjunto `components/icons/AppIcons.tsx` ganhou os ícones que faltavam e `components/icons/brandIcons.tsx` expõe os mesmos nomes dos ícones genéricos desenhando a versão própria (trocar o import aplica o padrão).
- Aplicado em: menu principal (`NavHub`), abas do topo no computador (`HeaderBar`), ações do contrato (Editar, WhatsApp, Portal, Promissória, Anexar, Notas), ícone de situação do contrato, ações da parcela (Pix, Condição, Receber, Detalhes), indicadores e gráficos do painel, veredito da IA, protocolos do Jurídico, simulador, atendimento e cartões de lucro.
- Ícones de controle (setas, carregando, fechar, lixeira) continuam de traço.
- **Testes:** `test:quality`, `test:wallet-visual-next`, Carteira e build passaram.

## 27/11/2026 — Ícones próprios no app todo

**Melhoria (só interface).** `components/icons/AppIcons.tsx`: conjunto de ícones desenhados, coloridos por área, no lugar dos ícones genéricos de traço. Aplicado na barra inferior (Painel, Carteira, Capital, Clientes, Extrato, Simulador, Jurídico, Assistente), nos cabeçalhos das páginas (ícone em quadro escuro), nas abas Contratos/Balanço, nos filtros de contratos (Todos, Atrasados, Críticos, Renegociados, Em dia, Pagos, Arquivados) e nas abas do Perfil.
- **Testes:** `test:quality`, `test:wallet-visual-next`, Carteira e build passaram; conferido no app local em 411 px. A proteção de codificação aponta `accountStatementDomain.ts` (falha antiga, não alterada aqui).

## 27/11/2026 — Ajustes do Antigravity integrados (cartões e conta)

**Melhorias (só interface), feitas localmente no Antigravity em 26/11 e integradas após testes.**
- **Frente do cartão** (`components/wallet/BankStack.tsx`): Limite, Gasto e Restante lado a lado, com tamanho que se ajusta à largura do cartão; sem o desenho do chip. Sem resposta do banco o Restante mostra "—", nunca a estimativa provisória; a origem (banco ou estimado) fica no título do campo.
- **Editor de cartão** (`components/wallet/CardEditModal.tsx`): 12 cores prontas além da cor personalizada (mesmo campo `primary_color`); removido o bloco amarelo de aviso.
- **Página de cartões** (`features/wallet/pages/WalletCardsPage.tsx`): removido o aviso repetido de fatura vazia.
- **Conta** (`components/wallet/AccountDetailsPage.tsx`): no celular, atalho "Despesa" curto e opções no botão de três pontos.
- Testes de arquitetura ajustados ao novo formato (`wallet-pages`, `wallet-card-web-layout`, `wallet-ui-architecture`). Os registros originais estavam espalhados entre entradas antigas; consolidados aqui.
- **Testes:** `test:quality`, `test:wallet-visual-next`, Carteira, importação, ciclo e proteções da fatura passaram. Sem aparelho físico.

## 27/11/2026 — Ícones próprios na Carteira e aviso no celular por cartão

- **Ícones das abas** (`components/wallet/WalletNavIcons.tsx`): Geral, Cartões, Contas e Pagar ganham desenhos próprios e coloridos no lugar dos ícones genéricos.
- **Aviso no celular por cartão:** em Editar cartão, "Avisar no celular quando a fatura for fechar ou vencer". Migration `20261127200000_wallet_card_push_reminders_toggle.sql` (aplicada e registrada; só `authenticated`).
- **Testes:** visual, proteções da fatura e build passaram; conferido no app local em 411 px.

## 27/11/2026 — Notificação push de fatura (Fase 2.4B)

**Novidade.** Migrations `20261127180000_wallet_invoice_push_reminders.sql` e `20261127190000_wallet_push_reminders_cron_auth.sql` (aplicadas e registradas em produção) e Edge Function `wallet-invoice-reminders` (publicada pelo painel).
- O banco lista, pela regra de ciclo de cada cartão, a fatura que fecha ou vence em até 3 dias (vencimento só com valor a pagar); cada aviso é enviado uma única vez (`personal_wallet_push_reminders_sent`). Coluna `push_reminders` por cartão (padrão ligado; botão na tela ainda não feito).
- Rotina diária `pg_cron` às 08:00 (Manaus) chama a função via `pg_net`. A função mantém a verificação de JWT (chave pública do app guardada no Vault) e exige o segredo próprio da rotina, também no Vault. Texto sem valores. Inscrições expiradas são removidas.
- **Verificado em produção:** chamada de teste respondeu 200 (`1` aviso, enviado a `8` aparelhos inscritos).

## 27/11/2026 — Unificação de contratos com juros normais

**Novidade (decisão do proprietário).** Migration `20261127160000_unify_contracts_keep_interest.sql` (aplicada e registrada em produção antes do código): `unify_contracts_keep_interest` soma o principal de contratos **mensais** do mesmo cliente no contrato principal; juros e mora em aberto (que já incluem os juros do mês de cada contrato) ficam na 1ª parcela com o novo vencimento; taxa, multa e mora do contrato principal continuam valendo nos ciclos seguintes. Uma transação, idempotente por `request_id`; recusa acordo ativo, outro cliente, contrato não mensal e contrato principal sem taxa. Atualiza `next_due_date`. Registro próprio no extrato ("Contratos somados (juros normais)"), sem o "Desfazer" da unificação congelada.
- Tela: opção "Somar contratos e manter os juros" com primeiro vencimento e resumo curto.
- **Revisão independente:** aprovada com ressalvas; corrigidos juros do mês em dobro, contratos não mensais, taxa zerada, próximo vencimento e tipo próprio no extrato. Mantido (regra geral do sistema): multa e mora de atraso incidem sobre principal + encargos da parcela.
- **Testes:** `tests/agreements/unify-contracts-keep-interest.test.ts` 4/4 (agora em `test:financial`), passos de teste do CI, visual e build. Produção: versão registrada, função só para `authenticated`.

## 27/11/2026 — Regra do cartão em toda a Carteira e textos mais limpos

**Fase 1 concluída (só interface).** Importação de fatura (`FlatSmartStatementReader`, mês e vencimento sugeridos), linha do tempo (`walletTimeline`), aviso de fatura fechada/paga e ferramentas de antecipar/levar restante (`minhasFinancasWalletTools`) passam a usar a regra de ciclo de cada cartão (fechamento dinâmico, dia útil, fechamento do mês). Para cartões em dia fixo, nada muda.

**Textos:** removido "auditável" das telas (termo técnico) e o texto explicativo do saldo inicial; o "Saldo inicial" virou um botão ao lado de "Importar PDF".

- **Testes:** `test:wallet-statement-import`, `test:wallet-invoice-cycle`, proteções da fatura, `test:wallet-visual-next`, Carteira e build passaram. `test:quality` local falha só em `wallet-expense-sheet-navigation` ("Registrar despesa"), por alteração local da barra de ações da conta que **não** faz parte deste commit.

## 27/11/2026 — Logos dos bancos preenchendo o quadro

**Melhoria (só interface).** Os SVGs dos bancos traziam margem interna (logos em bloco ocupavam ~65% do arquivo) e alguns são só o símbolo, escuro e sem fundo (C6, Nubank), que sumiam no tema escuro. A lista de contas ainda punha um quadro dentro de outro.
- `assets/bankLogoBounds.ts`: área desenhada de cada um dos 22 logos, medida renderizando os SVGs; `resolveBankLogoDisplay` (`utils/bankLogoRegistry.ts`) recorta o viewBox: logo em bloco preenche o quadro; logo só com símbolo fica centralizado sobre fundo claro.
- Logos com cantos transparentes (círculo do Bradesco; cantos arredondados de Itaú, Inter, PicPay, PagBank, InfinitePay e Jota) recebem no fundo a cor da própria borda, ficando todos no mesmo quadrado arredondado.
- `components/wallet/BankLogo.tsx` usa o recorte (inclusive no cartão); `components/wallet/AccountCardStack.tsx` sem o quadro duplo e com ícone próprio para carteira física.
- **Testes:** `test:quality`, `test:wallet-visual-next`, Carteira, passos de teste do CI e build passaram; conferido no app local em 411 px (Visão geral e Cartões).

## 27/11/2026 — Excluir vários de uma vez e notificações com identidade

**Novidade: excluir vários lançamentos da fatura.** Migration `20261127140000_wallet_delete_wrong_expenses_batch.sql` (aplicada e registrada antes do código): `personal_wallet_delete_wrong_expenses(uuid[], uuid)` apaga a lista numa única transação, reaproveitando a exclusão individual (mesmas travas e recusas); se um não puder ser apagado, nada é apagado e o motivo aparece. Ordem estável por cartão; até 200 por vez; repetição responde pelos recibos. Tela: "Selecionar" no extrato da fatura, caixas de seleção, "Selecionar todos" (sem parcelas pagas) e confirmação. A seleção é limpa ao trocar de mês ou de cartão.

**Melhoria: notificações.** `components/notifications/NotificationAvatar.tsx` + `layout/HeaderBar.tsx`: foto do cliente (ou iniciais), logo do banco do cartão ou ícone do tipo, com cor por significado (vai vencer, vence hoje, vencida, fatura, pagamento, cadastro) na faixa lateral e no indicador. Os avisos de cobrança guardam nome e foto do cliente nos metadados (RLS de `notificacoes` restringe ao perfil e equipe).

**Correção: aviso de fatura repetido.** O identificador do aviso não era UUID e era gravado vazio, quebrando a deduplicação e o "lido". Agora usa UUID estável por cartão e data (`stableReminderUuid`) e confere no banco se já avisou (`notificationCenterService.existsForItem`) antes de criar. Avisos de fatura dispensados antes desta versão podem aparecer uma última vez.

- **Revisão independente:** aprovado com ressalvas; corrigidos seleção ao trocar de mês, ordem por cartão e "selecionar todos" com parcela paga.
- **Correção de registro:** a entrada anterior ("Lançamento errado é apagado do registro") informava contagens de testes erradas; corrigidas para 8/8 e 16/16.
- **Testes:** `wallet-delete-wrong-entries` 9/9 (lote tudo ou nada e repetição), Carteira 466/466, `test:quality`, `test:wallet-visual-next`, passos de teste do CI, `npm audit` e build passaram. Sem aparelho físico.

## 27/11/2026 — Tela da conta mais limpa

**Melhoria (só interface).** `components/wallet/AccountDetailsPage.tsx`, `components/wallet/AccountPendingOperations.tsx`.
- Botão **"Pendente"** nas ações da conta, ao lado de "Movimentar", abre o lançamento pendente numa janela. O bloco "Pendentes" sem o texto explicativo e só aparece quando há pendências (com Efetivar e Cancelar).
- Titular, CPF/CNPJ e dados bancários saíram da tela principal da conta; continuam em **Editar conta**.
- **Testes:** `test:quality`, `test:wallet-visual-next`, Carteira, passos de teste do CI e build passaram; conferido no app local em 411 px sem salvar dados.

## 27/11/2026 — Lançamento errado é apagado do registro

**Mudança de regra (decisão do proprietário):** "Excluir" passa a apagar do banco o que foi inserido por engano, para não restar registro cancelado que gere dúvida em auditorias. Migration `20261127120000_wallet_delete_wrong_entries.sql`, aplicada e registrada em produção antes do código. `PRODUCT.md` e a skill da Carteira atualizados.
- `personal_wallet_delete_wrong_expense`: compra do cartão sai com parcelas e marcação de importação; posição do cartão recalculada. Travas na ordem do pagamento de fatura (cartão → parcelas → compra). Recusa parcela paga, vínculo com empréstimo/conta a pagar e compra gerada por "levar o restante" ou antecipação com desconto.
- `personal_wallet_delete_wrong_operation`: movimentação manual da conta sai e o saldo é devolvido na mesma transação; par já anulado sai inteiro sem mexer no saldo. Recusa pagamento de fatura, transferência, saldo inicial/ajuste, estorno, anulado sem par, conta arquivada, entrada já gasta e vínculo com receita fixa, capital, cartão ou pendente efetivado.
- `personal_wallet_cancel_installments` (só esta / esta e as seguintes) apaga as parcelas em vez de cancelar; sem parcelas restantes, a compra inteira sai.
- Repetição da mesma requisição responde "já apagado" por `personal_wallet_deletion_receipts` (só identificadores, sem valor nem descrição).
- Fatura consolidada mantém a exclusão própria (`removeCardEntry` → `cancelExpense`). Pagamentos, empréstimos e faturas pagas continuam corrigidos por estorno rastreável.
- **Revisão independente:** reprovada na 1ª rodada (corrida com pagamento de fatura, estorno de reabertura apagável, compras de "levar o restante"/antecipação, fatura consolidada); corrigido e aprovado com ressalvas na 2ª. Ressalvas aceitas: repetição da exclusão por parcela não confere a opção; compra em mês consolidado por valor fechado não reduz esse mês.
- **Testes:** `wallet-delete-wrong-entries` 8/8 e `wallet-atomic-card-operations` 16/16 (corrigido em 27/11: o registro anterior dizia 10/10 e 17/17) (Postgres em memória, funções reais); Carteira 464/464; `test:quality`, `test:wallet-visual-next`, `test:wallet-statement-import`, `test:wallet-invoice-cycle`, proteções da fatura, `npm audit` e build passaram. Produção: versão registrada, 3 funções só para `authenticated`. Registros cancelados antigos (16 compras e 1 par anulado) **não foram apagados**: dependem de autorização própria.

## 27/11/2026 — CI: Quality Gates e APK voltam a rodar

- **Causa:** desde o commit `7792f44` (Fase 1), `tests/architecture/wallet-invoice-editor-regression.test.mjs` exigia a chamada exata `getInvoiceCycleDates(statementMonth, …, savedInvoiceFacts?.due_date)`, sem o cartão que a Fase 1 passou a enviar. O teste falhava só no CI (fica fora de `npm run test:quality`), deixando o Quality Gates vermelho; o workflow do APK exige o Quality Gates do commit exato aprovado, então **nenhum APK foi gerado de `7792f44` a `2690812`**. Os registros anteriores afirmaram gates locais aprovados, mas não incluíam esse teste.
- **Correção:** a proteção aceita o parâmetro opcional do cartão; a precedência do vencimento exato continua exigida. Nenhum código de produção mudou.
- **Verificado localmente:** `test:wallet-statement-import`, `test:wallet-invoice-cycle`, `wallet-invoice-editor-regression`, `wallet-issuer-invoice-atomic`, `agent-pr-gate`, `npm audit --omit=dev --audit-level=high`, `npm run test:quality` e `npm run build` passaram. `test:load` (precisa do preview) não foi rodado localmente.

## 27/11/2026 — Fase 2 finalizada: pendente/efetivado, saldo previsto por conta e lembretes no sino

**Novidade: lançamento pendente na conta (2.3B)** — migration `20261127090000_wallet_pending_account_operations.sql`, aplicada e registrada em produção **antes** do código.
- Tabela `personal_wallet_pending_operations` (RLS: dono + `can_access_personal_wallet`) e RPCs `personal_wallet_create_pending_operation`, `personal_wallet_post_pending_operation` (total ou parcial; cria a operação normal da conta e atualiza o saldo na mesma transação, mesma trava por dono das operações de conta, idempotente por `request_id`) e `personal_wallet_cancel_pending_operation` (cancela só o restante).
- Pendente não altera saldo nem extrato. A anulação manual (`personal_wallet_void_manual_operation`) passa a recusar movimentações criadas ao efetivar um pendente (trava acrescentada à definição em produção, preservando o acesso `can_access_personal_wallet`).
- Tela da conta: bloco "Pendentes" com "+ Lançamento pendente", "Efetivar" (valor e data, parcial permitido) e "Cancelar" (`components/wallet/AccountPendingOperations.tsx`).

**Novidade: saldo previsto por conta (2.3A)** — `calculateAccountProjections` em `components/wallet/walletBalanceDomain.ts`: saldo atual + receitas fixas a receber + entradas pendentes − saídas pendentes − contas a pagar − faturas até o fim do mês, por conta; itens sem conta vão para "Sem conta definida" e a soma bate com a "Sobra prevista". Visão geral → Balanço do mês → "Saldo previsto por conta". O total do balanço passa a incluir os pendentes.

**Novidade: lembretes de fatura no sino (2.4A)** — `features/wallet/utils/invoiceReminders.ts` (regra compartilhada com a Visão geral): fatura que fecha ou vence em até 3 dias, sem valores no texto, uma vez por cartão e data. Na Visão geral, o aviso de vencimento só aparece se a fatura ainda tem valor.

- **Revisão independente:** aprovado com ressalvas. Corrigidos: ordem de publicação (migration antes do código), soma por conta com contas ocultas por reinício, anulação de parte efetivada, categoria na repetição da chave, envio duplo simultâneo, lembrete de vencimento sem valor na Visão geral e leitura de lembretes sem internet. Limitações aceitas: pendente de entrada pode duplicar uma receita fixa se o usuário cadastrar os dois (aviso na tela); no sino o aviso de vencimento não confere se a fatura já foi paga.
- **2.4B (notificação push) não entregue:** exige nova Edge Function e agendamento diário no Supabase com chaves VAPID; não há acesso de publicação de funções nesta sessão.
- **Testes:** `wallet-pending-operations` 8/8 (Postgres em memória com funções reais), `wallet-account-projection-and-reminders` 3/3, Carteira 455/455, `npm run test:quality` exit 0, `npm run test:wallet-visual-next` 62/62. Produção: versão registrada, RLS ativo, 0 linhas, 3 funções só para `authenticated`, trava de anulação presente. App local: soma por conta = total; bloco Pendentes exibido; nenhum dado criado. Sem aparelho físico.

## 26/11/2026 — Importação por CSV/XLSX, senha de PDF e texto correto da unificação

**Novidade: CSV e XLSX na importação de extrato e fatura** (`utils/statementSpreadsheet.ts`, ligado em `parseSmartFinancialDocument`).
- Leitura 100% local. Detecta o cabeçalho (data, descrição, valor; ou crédito/débito separados; parcela), separador `;` `,` ou tab, aspas, UTF-8 ou Windows-1252, datas dd/mm/aaaa, ISO, Date e número do Excel, valores "R$ 1.234,56", "1,234.56", "(25,00)" e "25,90 D".
- Cartão segue a regra do OFX: compra positiva, pagamento/estorno/crédito negativo e desmarcado; faturas que exportam compras negativas são invertidas pela maioria. Linhas de saldo/total são ignoradas. `.xls` antigo pede conversão para `.xlsx` ou `.csv`.
- Campo de arquivo dos dois importadores aceita `.csv` e `.xlsx`; textos atualizados.

**Melhoria: PDF com senha.** A leitura com senha já funcionava (verificado com PDF de teste criptografado: pede senha, recusa a errada, lê com a certa), mas o pedido aparecia como erro vermelho acima de um campo fácil de não ver. Agora o aviso vermelho dá lugar ao campo de senha em destaque, com o cursor já nele.

**Correção: texto da unificação de contratos** (`features/agreements/components/RenegotiationModal.tsx`). A opção "Unificar contratos sem novo parcelamento" dizia manter "a cobrança normal dos juros", mas a RPC `normal_unify_contracts` zera taxa, multa e mora e congela o saldo (`normalUnificationFrozen`). Renomeada para "Somar contratos com saldo congelado" e textos corrigidos; regra e banco não mudaram. Unificação com juros normais continuando **não existe** e depende de nova RPC (aguarda autorização).

- **Testes:** `tests/wallet/statement-spreadsheet.test.ts` 8/8; `npm run test:wallet-statement-import` 78/78; `npm run test:quality` exit 0; `npm run test:wallet-visual-next` 62/62; `wallet-import-contract` 4/4. No app local: CSV fictício lido (2 itens, 1 compra) sem salvar; PDF fictício com senha desbloqueado. Sem aparelho físico.

## 26/11/2026 — Conta e cartão no mesmo cadastro, visíveis

**Melhoria (somente interface; usa as RPCs já existentes `personal_wallet_create_complete_card_with_new_account` e `personal_wallet_create_account_with_existing_card`, de 05/11).**
- **Novo cartão:** a escolha "Conta do banco deste cartão" saiu de "Mais informações" e virou três opções visíveis — Sem conta, Conta que já tenho, Criar conta junto. O nome da nova conta é sugerido pelo banco do cartão. Dia do fechamento e do vencimento também ficam visíveis. Arquivo: `features/wallet/pages/WalletCardsPage.tsx`.
- **Nova conta:** "Cartão de crédito desta conta" saiu de "Mais opções bancárias" e virou três opções visíveis — Sem cartão, Cartão que já tenho, Criar cartão junto. O cartão criado junto agora aceita dia do fechamento, dia do vencimento e bandeira (antes só nome, limite e final). Arquivo: `components/wallet/CreateAccountModal.tsx`.
- Cada opção explica o que fica para depois: saldo, Pix e dados bancários em Contas; fatura atual e compras parceladas na tela Cartões; regra de fechamento em Editar cartão.
- **Testes:** `npm run test:quality` exit 0; `npm run test:wallet-visual-next` 62/62; `npm run test:wallet-card-opening` 8 + 13 passaram; conferido no app local em 411 px sem salvar dados. Sem validação em aparelho físico.

## 26/11/2026 — Correções de tela no contrato (celular)

**Correções (somente interface, sem mudança de regra ou banco).**
- **Janela de recebimento deslocada:** `components/ui/Modal.tsx` — no celular o painel padrão agora ocupa a largura toda (largura máxima só a partir de `sm`); antes ficava preso em `max-w-sm`/`max-w-md` encostado à esquerda em telas maiores que 384 px. A variante da Carteira mantém o tamanho flutuante.
- **Extrato recente travando a rolagem:** `components/cards/components/LedgerList.tsx` — removida a rolagem interna (`max-h` + `overscroll-contain`) que prendia o toque dentro do card; mostra os 5 lançamentos mais recentes e um botão "Ver extrato completo".
- **Texto técnico em inglês no extrato:** `utils/auditHelpers.ts` (`humanizeAuditText`) — remove "pelo Payment Engine V4" das notas gravadas, corrige "Unificacao" e formata valores como "R$ 1.300,00". O texto gravado no banco não foi alterado.
- **Quadro Capital/Encargos/Original desalinhado:** `components/cards/LoanCardComposition/Header.tsx` — três colunas fixas em uma linha ("Valor original" à direita) em vez de 2+1 no celular.
- **Testes:** `npm run test:quality` exit 0; `npm run test:wallet-visual-next` exit 0; conferido no app local em 411 px (modal ocupa 0–411 px, extrato sem rolagem interna e sem texto em inglês). Sem validação em aparelho físico.

## 26/11/2026 — Fase 2: considerar no limite, reabrir fatura e lembrete de fechamento

**Novidades (migration `20261126180000_wallet_limit_flag_and_reopen_invoice.sql`, aplicada e registrada em produção antes do código).**
- **"Considerar no limite do cartão?"** (`affects_limit`, padrão sim): botão "No limite / Fora do limite" em cada compra da fatura (`personal_wallet_set_expense_affects_limit`). Fora do limite, a compra continua somando na fatura, mas sai do limite comprometido (`private.wallet_recalculate_card_position` e `getCardCreditPosition`). Meses consolidados por valor fechado e compras absorvidas por consolidação de abertura não são subtraídos.
- **Reabrir fatura paga** (`personal_wallet_reopen_invoice`): estorna os pagamentos da fatura sem apagar nada — devolve o valor às contas de origem com lançamento de estorno (par compensado com o pagamento, fora do extrato, como no estorno manual), marca o pagamento como estornado (`reversed_at`) e volta as parcelas do mês a pendente. Recusa fatura sem pagamento, fatura cujo restante foi levado para outra fatura e outro usuário. Pagamentos estornados deixam de aparecer nas telas e não contam como fatura paga no roteamento e na antecipação.
- **Lembrete de fechamento** na Visão geral: cartões cuja fatura fecha em até 3 dias, pela regra de ciclo de cada cartão. Vencimentos próximos já apareciam no guia da Visão geral. Saldo previsto do mês (item 2.3A do plano) já existia no balanço da Visão geral; nada foi duplicado.
- **Revisão independente:** aprovado com ressalvas, sem bloqueantes. Corrigidos: subtração do limite em mês consolidado, conta inexistente no estorno, estorno de pagamento antigo sem operação de conta, repetição da chave em outra fatura, botão de limite em consolidação e texto do aviso.
- **Limitações registradas:** fluxos antigos de consolidar, corrigir vencimento e confirmar fatura do banco continuam tratando como "paga" uma fatura com pagamento estornado (só bloqueiam mais); com fatura vencida em aberto, o limite comprometido da tela (que soma vencidas) e o do banco (que começa no mês atual) já divergiam antes e o recurso novo segue cada base.
- **Testes:** `tests/wallet/wallet-limit-flag-and-reopen.test.ts` 5/5 (Postgres em memória com funções reais); testes TS da Carteira 422/422; `npm run test:quality` exit 0; `npm run test:wallet-visual-next` 62/62. Verificado em produção: coluna e funções criadas, só `authenticated` executa, nenhum lançamento fora do limite e nenhum pagamento estornado (nada mudou para quem não usa).

## 26/11/2026 — Fase 1: ciclo do cartão (fechamento dinâmico, dia útil, fechamento do mês, regra por mês)

**Novidades (migration `20261126160000_wallet_card_cycle_rules.sql`, aplicada e registrada em produção).**
- **Resolvedor único** `private.wallet_card_cycle_dates` (SQL) e `resolveCardCycleDates` (`components/wallet/invoiceStatementDomain.ts`): precedência fechamento/vencimento informados para o mês → regra vigente no mês → modo → dia útil. O roteamento de compras (`private.wallet_card_first_due_date`) passa a usá-lo, por mês de vencimento.
- **Fechamento dinâmico:** modo "alguns dias antes do vencimento" (1 a 20 dias), além do dia fixo.
- **Vencimento em dia útil:** opção por cartão; sábado, domingo e feriados nacionais (fixos, Carnaval, Sexta-feira Santa e Corpus Christi) passam para o próximo dia útil. Feriados estaduais e municipais não entram (aviso na tela).
- **Fechamento deste mês:** ação na fatura para informar a data real em que o banco fechou; vale só para aquele mês (`personal_wallet_set_invoice_closing_date`, coluna `closing_date` em `personal_wallet_card_invoice_facts`).
- **Regra vale do mês em diante:** tabela `personal_wallet_card_cycle_settings` (RLS: só leitura do dono). Mudar fechamento, vencimento, modo ou dia útil grava uma regra nova a partir da fatura aberta pela regra anterior; faturas anteriores mantêm a regra antiga. Carga inicial: a regra atual de cada cartão vale para todo o histórico.
- **Tela do cartão** (`CardEditModal.tsx`): escolha do modo de fechamento, dias antes do vencimento e vencimento em dia útil (`personal_wallet_set_card_cycle_rules`).
- **Comportamento alterado de propósito:** o vencimento informado pelo banco para um mês passa a valer também no roteamento (uma compra numa fatura fechada, feita entre o vencimento nominal e o vencimento real informado, continua nessa fatura). Cartões com dia fixo mantêm exatamente o mês de fatura de antes — conferido em produção: 0 divergências em 41 datas por cartão. Cartão sem dia de fechamento ou vencimento mantém o ciclo pelo mês civil.
- **Revisão independente:** reprovada na primeira versão (funções novas restritas ao administrador apesar da Carteira aberta a todos; código dependente da migration). Corrigido: `can_access_personal_wallet()`, migration aplicada antes do código, regra nova começando na fatura aberta, valor em edição com precedência sobre o vencimento salvo, cartões sem dias preservados, validação do fechamento contra o vencimento informado.
- **Testes:** `tests/wallet/wallet-card-cycle-rules.test.ts` 10/10 (mesmos casos no Postgres em memória e no TS: 6 regras × 8 meses × 8 datas de compra, feriados, fechamento do mês, histórico, gatilho); testes TS da Carteira 416/416 após ajuste das guardas de consulta; `npm run test:quality` exit 0; `npm run test:wallet-visual-next` 62/62.
- **Limitações:** telas de importação (`FlatSmartStatementReader`, `walletTimeline`, ferramentas de `minhasFinancasWalletTools`) ainda calculam o ciclo pelo dia fixo; salvar o cartão grava os dados gerais e a regra do ciclo em duas chamadas (se a segunda falhar, a mensagem aparece e a regra pode ser salva de novo).

## 26/11/2026 — Contrato com mais de uma fonte volta a funcionar

**Correção (migration `20261126140000_restore_loan_funding_allocations.sql`, aplicada e registrada em produção).** `finalize_loan_funding_allocations_v1`, chamada por `services/contracts.service.ts` ao criar contrato com mais de uma fonte de capital, não existia no banco: a migration de 17/11 que a criava nunca foi aplicada inteira. O contrato era gravado, mas a saída das fontes falhava. A função foi restaurada a partir daquele arquivo, com a compra no cartão usando a data do empréstimo (`start_date`). Verificado no banco: função criada, executável só por `authenticated`, versão registrada. A migration `20261119220000_open_personal_wallet_to_all_users` tem conteúdo idêntico ao do banco, mas a versão **não foi registrada** no histórico (registro pendente de autorização). Testes: `tests/financial/card-funded-loan-wallet-charge.test.ts` 11/11. Contratos criados antes desta correção com várias fontes não foram alterados.

## 26/11/2026 — Fase 0: operações de cartão em uma única transação

**Correções (migration `20261126120000_wallet_atomic_card_operations.sql`).** Três operações que a tela montava com várias chamadas separadas passam a ser uma única RPC transacional e idempotente:
- **Restante da fatura** (`personal_wallet_roll_invoice_remainder`): levar o restante para a próxima fatura ou parcelá-lo quita o restante e lança o valor no destino na mesma transação. Antes, a segunda etapa recebia um `request_id` inválido (`uuid:roll-clear`) e sempre falhava; o pagamento principal ficava registrado e o restante permanecia na fatura atual. O servidor confere o saldo restante enviado pela tela e recusa se mudou; o parcelamento usa a categoria "Parcelamento de fatura".
- **Antecipação de parcelas** (`personal_wallet_advance_installments`): move as próximas parcelas para a fatura escolhida, preservando a compra e a numeração (5/10 continua 5/10); o desconto vira crédito na mesma fatura. Antes, a compra era cancelada e recriada em até três lançamentos, sem proteção contra repetição. Fatura já paga não é reaberta.
- **Excluir parcelas** (`personal_wallet_cancel_installments`): "só esta" ou "esta e as seguintes" cancela as parcelas escolhidas e mantém as demais, inclusive as pagas; o total da compra passa a ser o das parcelas restantes. Antes, a compra era cancelada e recriada.
- **Tela** (`features/wallet/pages/WalletCardsPage.tsx`, `services/personalWallet.service.ts`): cada ação chama só a RPC correspondente.
- **Testes:** `tests/wallet/wallet-atomic-card-operations.test.ts` (Postgres em memória com as funções reais das migrations: valores, repetição, falha sem efeito parcial, outro usuário, guarda contra chamadas encadeadas na tela).

## 25/11/2026 — Migrations da Carteira aplicadas no Supabase de produção

**Banco de produção atualizado; sem mudança de código.** Aplicadas, nesta ordem, as migrations que estavam pendentes, cada uma em transação e registrada em `supabase_migrations.schema_migrations` com a versão do arquivo:
- `20261124120000_wallet_purchase_date_invoice_routing` — fatura escolhida pela data da compra, com fechamento exclusivo (`private.wallet_card_first_due_date`, `wallet_card_due_in_month`, `wallet_card_cycle_due_for_date`).
- `20261124150000_wallet_edit_expense_preserve_installments` — edição só de texto preserva as parcelas; a recriação mantém a numeração original.
- `20261125090000_card_funded_loan_uses_start_date` — compra no cartão de empréstimo financiado usa `start_date` (limitada a hoje).

**Verificação antes de aplicar:** as versões remotas de `wallet_card_first_due_date` (19/11) e `finalize_card_funded_loan_v1` (22/11, conferida pelo tamanho idêntico do corpo) eram as bases das novas migrations; a coluna `contratos.start_date` existe. **Verificação depois de aplicar:** as três versões estão registradas; as funções `private.*` não são executáveis por `anon` nem por `authenticated`; as RPCs públicas são executáveis só por `authenticated`; o teste do ciclo com um cartão fictício (fecha dia 24, vence dia 5) dá 23/11 → vencimento em 05/12 e 24/11 → vencimento em 05/01. Nenhum dado existente foi alterado. Aplicado pelo SQL Editor do painel, porque o conector do Supabase não estava disponível na sessão. Migrations locais antigas que não aparecem no histórico remoto (17/11 e 19/11) não foram tocadas.

## 25/11/2026 — Cartões no modo web e data da compra de empréstimo financiado por cartão

**Código na main (produção); migration ainda não aplicada no Supabase.**
- **Cartões no computador (mouse e tela a partir de 1024 px):** todos os cartões aparecem lado a lado; clicar seleciona, setas do teclado trocam, o cartão inclina seguindo o cursor e o verso abre pelo botão "Ver verso". Copiar final, titular e validade e "Detalhes" ficam abaixo da fileira. A área de cartões ocupa a largura toda e a fatura fica logo abaixo. No celular continua a pilha com deslizar e tocar para virar (`components/wallet/BankStack.tsx`, `features/wallet/pages/WalletCardsPage.tsx`).
- **Cartão mais claro:** a legenda "Disponível · banco dd/mm" sai do cartão e dá lugar a "Limite disponível" (a origem do valor fica no texto ao passar o mouse). Cada cartão ganha o medidor "Gasto R$ X · N% do limite" com barra, âmbar a partir de 85%, calculado a partir do disponível exibido; o cartão mantém a proporção real (1,586:1). A frente ficou só com o que informa: selo discreto do banco (nova variante `emblem` em `BankLogo`), bandeira quando cadastrada (sem o texto genérico "CRÉDITO"), limite, número e medidor; titular e validade passam ao verso, com botões de copiar, e o símbolo de aproximação foi retirado.
- **Correção visual no celular:** o rótulo do disponível passa a ocupar uma linha e o espaçamento interno foi reduzido, para que titular e validade não fiquem cortados no cartão estreito.
- **Correção — data da compra de empréstimo financiado por cartão** (migration `20261125090000_card_funded_loan_uses_start_date.sql`, **não aplicada**): `finalize_card_funded_loan_v1` usava a data de criação do contrato no sistema; agora usa a data do empréstimo (`start_date`), limitada a hoje. O modo "cobrança bancária já realizada" segue usando a data informada da cobrança. Testes em Postgres de memória (`tests/financial/card-funded-loan-wallet-charge.test.ts`).

## 24/11/2026 — Ícones de categoria com medidor nos cartões, contas e relatório

**Código em revisão (branch `feat/wallet-category-icons`).** Categorias de despesa ganham ícone e cor próprios (`features/wallet/domain/walletCategoryVisual.ts`, ícones `lucide-react`, licença ISC; nenhum arquivo de outro aplicativo é usado) e um anel medidor com a fatia da categoria no total do período (`components/wallet/CategoryGaugeIcon.tsx`).

- **Cartões:** faixa "Gastos da fatura por categoria" com as parcelas do ciclo selecionado; créditos/estornos e saldo consolidado de abertura ficam fora.
- **Contas:** lista "Despesas do mês por categoria" no detalhe da conta, com gasto médio por dia; transferências, pagamentos de fatura, receitas e lançamentos anulados ficam fora.
- **Nova despesa:** escolha de categoria por grade de ícones (`CategoryIconPicker`), mantendo "+ Nova" para categorias próprias.
- **Relatório:** rosca de participação por categoria e ícones na lista.
- **Visão geral:** "Despesas por categoria" com ícone e anel por categoria e barras na cor da categoria.
- **Correção — gastos pagos pela conta:** o resumo de despesas do mês (Visão geral e Relatório) só lia compras de cartão e mostrava "Conta 0%". Agora inclui operações `EXPENSE` saídas de conta, sem transferências, pagamentos de fatura e lançamentos anulados (`getWalletSpendingOverview`). A leitura rápida da Visão geral passa a trazer só essas despesas desde o mês anterior, com 8 colunas; o modo offline deriva do snapshot completo.
- **Classificação automática ampliada** (`classifyStatementDescription`): IOF, encargos, juros e rotativo → "Juros e encargos"; parcelamento da fatura → "Parcelamento de fatura"; Detran/IPVA/IPTU → "Impostos e taxas"; serviços digitais (Google, YouTube, iCloud etc.) → "Assinaturas"; abreviações de delivery/restaurante/hipermercado → "Alimentação". Pagamentos a pessoas e intermediadores continuam em "Outros".
- **Edição sem destruir parcelas** (migration `20261124150000_wallet_edit_expense_preserve_installments.sql`, **não aplicada**): `personal_wallet_update_expense_idempotent` deixa de apagar e recriar parcelas quando só descrição, categoria ou observação mudam; quando valor, data ou mês da fatura mudam, recria mantendo a numeração original (11/18 continua 11/18). Mesma assinatura, permissões, idempotência e trava de limite. Teste: `tests/wallet/wallet-edit-expense-preserve-installments.test.ts`.
- Cálculo em centavos com percentuais que somam 100 (`walletCategoryBreakdown.ts`). Somente leitura: sem orçamento, sem mudança de dados, RPC, migration ou RLS. Testes em `tests/wallet/wallet-category-visuals.test.ts`. Sem validação em aparelho físico.

## 24/11/2026 — Corrigir ciclo de fatura, fatura atual, previsão e disponível dos cartões

**Código em revisão (branch `fix/wallet-cycle-logic`; migration ainda não aplicada no Supabase).** Correções de lógica da Carteira encontradas em auditoria somente leitura de um cartão real:

- **Compra lançada com atraso:** `private.wallet_card_first_due_date` (migration `20261124120000_wallet_purchase_date_invoice_routing.sql`) deixa de usar `greatest(data_compra, hoje)`. A compra vai para a fatura da data da compra; se essa fatura já fechou, só a recebe enquanto não venceu e não tem pagamento registrado/parcela quitada. Fatura vencida ou paga não é reaberta (vai para a aberta), preservando o cadastro de parcelados antigos. O limite da situação inicial do cartão continua respeitado. Espelho no frontend: `resolvePurchaseInvoiceMonth` e `getSettledInvoiceMonths` (`components/wallet/invoiceStatementDomain.ts`), usados por `QuickExpenseModal` e `QuickWalletActionsModal`.
- **Trava de data no lançamento rápido alinhada:** em fatura fechada, a data máxima passa a ser a véspera do fechamento (`lastPurchaseDate`) e a compra no próprio dia do fechamento é tratada como da fatura seguinte, coerente com o roteamento.
- **Fechamento exclusivo:** compra feita no dia do fechamento entra na fatura seguinte; no dia do fechamento a fatura aparece como fechada (`getPurchaseInvoiceMonth`, `resolveInvoiceCycleState`, `checkClosedOrPaidInvoiceWarning` e a nova função SQL).
- **Fatura atual:** `getCardCreditPosition` usa a primeira fatura com saldo ainda não vencida; sobras de faturas vencidas aparecem em `overdueInvoices`. O total comprometido do limite não muda.
- **Previsão do mês:** faturas e contas a pagar vencidas e não pagas passam a entrar na projeção (Visão geral, `walletBalanceDomain`, `PersonalWalletPage`).
- **Disponível do banco:** a referência bancária salva é reduzida pelas compras registradas depois dela com data posterior ao dia da referência e identificada como "Banco · dd/mm + lançamentos". Pagamentos não são somados para não superestimar o disponível.
- **Tela da fatura (Cartões):** o valor principal passa a ser o saldo lançado no app; o total informado pelo banco aparece como "banco informou". A fatura é nomeada pelo mês de vencimento ("Fatura dez/2026", com "Fecha 24/11 · vence 03/12/2026") e a tela abre na fatura a pagar (fechada e ainda não vencida), não na próxima. O disponível passa a ser rotulado "Disponível · banco dd/mm + lançamentos". O aviso de diferença da fatura desconta as compras lançadas depois da referência do banco e só aparece quando sobra diferença não explicada, sugerindo conferir compra repetida ou ajuste do banco.
- **Revisão de integração:** o cálculo da diferença também desconta pagamentos registrados após a referência bancária; um pagamento parcial reduz a diferença pelo valor pago. A trava de compra posterior ao fechamento funciona mesmo antes de a data de fechamento chegar no calendário atual. Na edição de compra importada (ex.: 11/18), recria apenas as parcelas restantes até 18/18. Edições que reduzem uma posição acima do limite são permitidas, e vencimentos explícitos não contornam o mês mínimo de abertura do cartão.
- **Não alterado:** lançamentos, saldos, pagamentos, ledger, RLS, contratos e dados existentes. A migration só substitui a função de roteamento e cria duas funções auxiliares privadas.
- **Testes:** testes de ciclo, referência bancária/pagamentos, parcelas importadas, classificação e fechamento executados; veja resultados completos em `docs/CARTEIRA_CONTINUIDADE.md`. Sem validação em aparelho físico.

## 24/11/2026 — Apresentação bancária do extrato, lançamento rápido e navegação da Carteira

**Código em revisão.** Refinados a barra de busca/resumo em linha única (inclusive no celular) em `AccountActivityPanel.tsx` e `CardInvoiceStatement.tsx`, as validações do `QuickExpenseModal.tsx` / `FinancialCalculatorInput.tsx` e o atalho principal `MY_WALLET` em `App.tsx`:
- **Navegação da Carteira:** clicar em **Carteira** na barra inferior ou no topo enquanto um cartão, conta ou subpágina (`/carteira/*`) está aberto agora leva diretamente para `/carteira/visao-geral` sem navegar para `/` nem acionar o retorno involuntário ao Painel (`goBackPage()`).
- **Extratos:** busca e resumo lado a lado em `grid-cols-[minmax(0,1fr)_auto]`, valores monetários com `tabular-nums`, espaçamento de sinal (`+ R$` / `− R$`), proteção `PrivateMoney`, ícone direcional e ações `Editar` / `Excluir` na mesma linha sem pílula redundante `Movimentação` em despesas.
- **Lançamento rápido:** campo monetário passa a bloquear letras na digitação e na colagem (`isAllowedFinancialInputDraft`), a categoria acompanha automaticamente a descrição reconhecida (ex.: `Google` → `Serviços`, sem sobrescrever escolha manual), e faturas fechadas/vencidas/pagas limitam a data da compra ao dia do fechamento (`max`), exibindo alerta curto de uma linha e impedindo gravar compra posterior ao fechamento naquele ciclo. Nenhuma alteração em cálculos contábeis, saldos, RPCs, migrações ou RLS.

## 23/11/2026 — Melhorar a leitura do cabeçalho de empréstimos

**Código em revisão.** O resumo de capital, encargos e valor original foi reorganizado em blocos próprios quando o cartão está expandido; identificador e valor principal permanecem em áreas separadas. Alteração de apresentação no componente `LoanCardComposition/Header.tsx`; sem mudança de cálculo ou persistência.

## 23/11/2026 — Corrigir carregamento de telas no PWA

**Código em revisão.** Falhas no CacheStorage ao procurar ou gravar um chunk JavaScript não bloqueiam mais a resposta da rede. Isso evita que quota cheia ou erro local de cache impeça a abertura de páginas carregadas sob demanda, incluindo Administração. Cobertura de regressão adicionada para falhas de leitura e gravação. `npm run test:wallet-pwa-legal`, `npm run build` e `npm run test:quality` passaram; revisão independente sem bloqueios. Não houve validação no PWA instalado ou em dispositivo. Sem alterações financeiras, Supabase, dados ou rotas.

Registro das alterações entregues ao CapitalFlow. A data identifica a integração no código; a publicação web e a release Android são verificadas separadamente. Novos commits não implicam automaticamente incremento da versão numerada.

## 22/11/2026 — Evitar oscilação entre limite estimado e referência bancária

**Código em revisão.** A tela Cartões usa imediatamente as referências existentes no snapshot da Carteira e não apresenta uma estimativa provisória enquanto a leitura específica do cartão estiver pendente. Resultados atrasados são isolados por cartão e geração do snapshot; cartão e resumo compartilham a seleção de referência da Visão geral. Estados de ausência, consulta e falha são distintos. Nenhum dado, limite, fatura, pagamento, contrato, RLS ou migração foi modificado. Testes e revisão independente são necessários antes do merge.

## 22/11/2026 — Fluxo dos atalhos e estado do canal Android

**Implementação em revisão:** o toque no corpo da notificação abre a Visão geral, enquanto os botões exclusivos continuam abrindo, respectivamente, gastos e entradas. O estado do canal é reconsultado ao retornar das configurações do Android, com proteção contra respostas atrasadas; bloqueio do sistema não aparece falsamente como "Ativada". O reinício não publica ações antes da autenticação. Sem serviços permanentes ou mudanças em Supabase, saldos, RLS ou contratos. Teste no aparelho, revisão independente e publicação assinada requerem evidência separada.

## 22/11/2026 — Ajuste do destaque de notificações Android

**Código em revisão (não implica APK publicado).** A notificação do lançamento rápido em modo destacado deixa de aplicar `setSilent(true)` incondicional; o modo normal continua de baixa importância e silencioso. Preservados o canal secundário de importância padrão, a ausência de som e vibração, a permissão e os canais bloqueados pelo usuário. O Perfil passa a exibir a importância efetiva do canal e abrir as configurações nativas para ajuste de prioridade. O Android/One UI decide a ordem final. Sem alterações financeiras, backend, RLS ou de permissão adicional. Testes automatizados e revisão independente pendentes de comprovação pelo CI.

## 22/11/2026 — Coerência dos valores e retorno hierárquico na Carteira

**Código:** nova correção na `main`, sem incremento de versão numerada nem alterações de dados financeiros.

- **Valores:** Visão geral, lista de cartões e detalhes reutilizam a mesma referência bancária mais recente, datada, ou o valor estimado quando não há observação válida. Totais mistos são identificados como tal; não substituem reconciliação financeira.
- **Origem dos dados:** a consulta rápida de Visão geral aproveita a busca já existente de fatos bancários para trazer a referência datada. Ao abrir, revalida o resumo e informa falha se os dados não puderem ser sincronizados. Cache e modo offline preservados.
- **Navegação:** acesso direto ao cartão ou conta passa por lista de Cartões/Contas no histórico. Voltar no Android e no detalhe retorna à seção, depois à Visão geral, depois ao Painel; deep links sem histórico usam fallback local seguro.
- **Arquivos:** `features/wallet/domain/cardAvailablePresentation.ts`, `services/personalWallet.service.ts`, `features/wallet/services/walletOfflineStore.ts`, `features/wallet/pages/WalletOverviewPage.tsx`, `features/wallet/components/WalletOverviewSummary.tsx`, `features/wallet/pages/WalletCardsPage.tsx`, `features/wallet/pages/WalletAccountsPage.tsx`, `features/wallet/WalletModule.tsx`, `components/wallet/BankStack.tsx`, `features/wallet/components/WalletBalanceDock.tsx`.
- **Testes:** `tests/wallet/card-available-presentation.test.ts`, `tests/wallet/wallet-summary-render.test.tsx`, `tests/architecture/wallet-detail-navigation.test.mjs` e regressões de cache/cálculo; execução de CI pendente antes da aprovação.

**Limites:** observação bancária não é consulta em tempo real. Divergências entre o banco e o ledger continuam explicitamente identificadas. Sem alterações de saldos, contratos, parcelas, RLS ou migrações. Teste visual no aparelho ainda pendente.

## 22/11/2026 — Cartões, empréstimos e lançamento rápido Android

**Status de código:** integrado na `main`; versão exibida no Perfil `3.5.0`. Os commits não representam, isoladamente, novo APK assinado.

| Entrega | Código |
| --- | --- |
| Empréstimo financiado pelo cartão pode conciliar compra já cobrada, com data, valor, identificação e controle de idempotência; a finalização não debita novamente o capital da fonte. A migração foi aplicada e verificada no Supabase em 22/11. | [`3665703`](https://github.com/socrateslever1/CapitalFlow/commit/366570372e82cba3950515ae7d27f3327465cc63), [`b781da5`](https://github.com/socrateslever1/CapitalFlow/commit/b781da59539c29afb329d006f3f2c8df5599377c), [`7f0246a`](https://github.com/socrateslever1/CapitalFlow/commit/7f0246acebf7ddfa468ac81d62c2ebc8e5305e78). |
| Cartões: diferenças de faturas calculadas descontando créditos/estornos, limite do banco apresentado separadamente do estimado, atualização manual da referência datada e formatação da data em Manaus. | [`48d92e8`](https://github.com/socrateslever1/CapitalFlow/commit/48d92e8902b7509c85ded5a2deb813a1be502724), [`e7628bb`](https://github.com/socrateslever1/CapitalFlow/commit/e7628bb208a2822db1cac15e58aea9a42fdaa524), [`cfc98cf`](https://github.com/socrateslever1/CapitalFlow/commit/cfc98cf27c2ee843cb93ef31c487dc1e9227a65d). |
| Configuração de lançamento rápido movida do topo do Perfil para Preferências & Menus, com menos texto e mesma ação. | [`19c304f`](https://github.com/socrateslever1/CapitalFlow/commit/19c304f273763f921412c9fe9018316aa4d8b2f0). |
| Notificação Android mais compacta, distinção visual dos atalhos e opção explícita de destaque sem som/vibração, respeitando canais bloqueados. O Android controla a posição final. | [`3c29710`](https://github.com/socrateslever1/CapitalFlow/commit/3c297100200e947a3580405779a53ce9d4714b02). |

**Evidência de integração:** para `3c29710`, os checks `agent-execution-contract`, `build-finance-architecture`, `wallet-functional-regression`, `load-smoke`, `ai-routing`, `android-debug` e Cloudflare Pages concluíram com sucesso. **Limitação:** `android-debug` não comprova APK release assinado ou validação visual em aparelho. Divergências bancárias preexistentes continuam pendentes de conciliação; nenhum acerto artificial de saldos é descrito como realizado.

## 21/11/2026 — Busca, faturas e experiência mobile

**Status de código:** integrado na `main`, sem confirmação de incremento da versão numerada.

| Entrega | Commits |
| --- | --- |
| Buscas no extrato por valores, datas e demais campos; pesquisa de contratos sem ficar coberta pelo teclado e ações flutuantes do Android. | `e27d168`, `cc42057` |
| Faturas com informações principais mais compactas; detalhes recolhíveis, logotipos bancários e abertura de fatura detalhável; vencimento exato do emissor preservado. | `dba2d78`, `f1eedb5`, `dc33e2f`, `82eaa15`, `02c592f`, `dd4cd9b` |
| Logotipos de instituição nos lançamentos e seletores; contexto de origem e saldo projetado em transferências. | `95d4174`, `75c8f33`, `603c4f0`, `156f611` |
| Registro manual de despesa mais resiliente a esperas e categorias sugeridas conforme descrição. | `452a334` |

**Validação:** registro retrospectivo baseado nos commits listados; os resultados individuais dos pipelines de 21/11 não foram revalidados nesta regularização. Sem alegação de teste visual em aparelho.

## 20/11/2026 — Operações e conciliação da Carteira

**Status de código:** integrado na `main`, sem confirmação de incremento da versão numerada.

| Entrega | Commits |
| --- | --- |
| Expansão dos componentes modulares de Carteira, gestão de clientes/grupos e composições de empréstimos. | `e6ff510`, `e256a37`, `011e5a2` |
| Navegação para contas, edição auditável e descrições financeiras; separação de desembolsos financiados em cartão dos extratos de contas bancárias. | `a9cb6bf`, `015d688`, `98e1730`, `4910da1` |
| Mecanismos de conciliação de débitos duplicados vinculados a empréstimos no cartão, com estorno auditável. | `66972c2` |
| Ajustes de testes de regressão da fatura para Quality Gates e compilação Android. | `b2e74ce` |

**Validação:** resumo de alterações rastreadas no repositório; a existência dessas correções não significa que todas as operações históricas estejam conciliadas.

## 19/11/2026 — Vínculo cartão/contrato (PicPay) e sincronização entre páginas

**Código:** integrado na `main` pelo commit `18d91d1`. Sem alteração de migrations, RPCs, ledger, RLS ou dados históricos.

| Mudança | Onde foi alterado |
| --- | --- |
| Elimina alerta falso de saldo/carteira negativa quando o contrato usa fonte `CARD` (ou `MISTO` com `CREDIT_CARD`) e bloqueia a combinação inválida `CARD + Débito em conta`. | `features/loans/domain/cardFundingSource.ts`, `features/loans/hooks/useLoanForm.ts`, `features/loans/domain/loanForm.validators.ts`, `components/forms/LoanFormFinancialSection.tsx`. |
| Pré-validação do vínculo `capital_source_wallet_references` → `personal_wallet_cards` (cartão ativo e limite disponível em centavos) antes de gravar novo contrato no cartão. | `services/contracts.service.ts`, `features/loans/domain/contractSaveError.ts`. |
| Barramento central de sincronização entre páginas e funções (`wallet-updated`, `sync-requested`, `source-origins-updated`) conectado em emissão de contrato, aporte, transferência Capital ↔ Carteira, vínculos e modais da Carteira. | `utils/appSyncEvents.ts`, `hooks/controllers/useLoanController.ts`, `components/modals/NewAporteModal.tsx`, `components/sources/SourceWalletReferencePanel.tsx`, `features/wallet/components/CapitalSourceTransferModal.tsx`, `components/wallet/QuickExpenseModal.tsx`, `features/wallet/components/QuickIncomeModal.tsx`, `components/wallet/AccountActivityPanel.tsx`, `components/wallet/AccountMovementModal.tsx`, `components/wallet/CardEditModal.tsx`. |
| Testes de contrato/cartão e conexões de sincronização entre páginas. | `tests/architecture/app-sync-connections.test.ts`, `tests/financial/loan-origin-and-card-defaults.test.ts`, `tests/wallet/loan-financial-calculator.test.ts`. |

**Validação:** `tests/architecture/app-sync-connections.test.ts` (2/2), `npm run test:quality` completo (`exit code 0`, incluindo `tsc -b && vite build`, testes financeiros, arquiteturais, i18n, UI copy e Carteira) e `git diff --check`. Sem validação visual em aparelho físico.

## 19/11/2026 — Carteira: seletores, lançamentos e apresentação

**Código:** [PR #138](https://github.com/socrateslever1/CapitalFlow/pull/138), integrado na `main` pelo commit `aa7bad8`. O commit seguinte `7a193ec` apenas disparou uma nova tentativa de publicação. Nenhum dos dois contém imagens de `.codex-attachments/` na árvore final.

| Mudança | Onde foi alterado |
| --- | --- |
| Lista de opções compartilhada para formulários, com fechamento por Escape/clique fora e ocultação de valores quando a privacidade está ativa. | `components/ui/SelectOptionList.tsx`; uso em `components/forms/LoanFormFinancialSection.tsx`, `components/wallet/AccountActivityPanel.tsx` e outros formulários da Carteira. |
| Registro rápido de despesa e receita com seleção de conta, cartão, origem e categoria mais clara. Categorias personalizadas ficam isoladas por perfil; o campo de nova categoria continua editável mesmo ao coincidir com uma opção existente. | `components/wallet/QuickExpenseModal.tsx`, `features/wallet/components/QuickIncomeModal.tsx`, `features/wallet/utils/walletCustomCategories.ts`, `components/wallet/accountCategorySelection.ts`, `components/wallet/AccountActivityPanel.tsx`. |
| Seleção de destino de recebimento simplificada, com ação de limpar; ajustes nas telas de movimentação, fatura e cartão. | `components/wallet/ReceiptDestinationSelector.tsx`, `components/wallet/AccountMovementModal.tsx`, `components/wallet/PayInvoiceModal.tsx`, `components/wallet/CardEditModal.tsx`, `features/wallet/components/CapitalSourceTransferModal.tsx`. |
| Descrições mais curtas no extrato e explicação de compras parceladas pelo valor original, sem apresentá-las como parcelas vencidas. | `components/wallet/accountStatementDomain.ts`, `features/wallet/components/WalletSpendingGuide.tsx`, `features/wallet/domain/walletSpendingInsights.ts`. |
| Exibição de `%` no campo de taxa e ajuste do espaço inferior da Carteira no celular. | `components/forms/FinancialCalculatorInput.tsx`, `layout/AppShell.tsx`. |
| Testes de isolamento, privacidade, categoria personalizada, operações e recibos. | `tests/wallet/`, `tests/architecture/quick-receipt-destination-ui.test.mjs`, `package.json`. |

**Validação:** os sete checks do PR passaram, incluindo Cloudflare Pages no preview e Android debug. O `test:quality` completo passou na `main` no commit `7a193ec`. A [release Android assinada](https://github.com/socrateslever1/CapitalFlow/releases/tag/android-signed-beta) foi publicada a partir desse commit: pacote `com.socrateslever.capitalflow`, `versionCode 100586`, com APK e SHA-256.

**Pendente:** o check do Cloudflare Pages para a publicação de produção falhou imediatamente nos commits `aa7bad8` e `7a193ec`; o preview do PR passou. O erro detalhado exige consulta aos logs da [publicação no Cloudflare](https://dash.cloudflare.com/?to=/0d878b1f166abfbb2f7c17538d6509b8/pages/view/capflow/41aa312d-e850-4a6f-a45f-3eb07c9ab56d). Não houve validação em aparelho físico.
