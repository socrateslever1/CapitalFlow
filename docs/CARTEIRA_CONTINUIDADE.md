# Continuidade Técnica — CapitalFlow (Arquivo Ativo)

## 13/12/2026 — Portal: parcelas por contrato (candidato PR #173)
- Associação por loan_id e rejeição de snapshots antigos. No SHA 43237b5: PASS build, arquitetura financeira, regressão funcional e testes específicos do portal; FAIL agent-execution-contract por registro incompleto da revisão. Codex apontou dois P1: privacidade das fixtures e changelog interno. Valores agora sintéticos e os dois registros atualizados; nova execução e revisão necessárias. Checkout real não executado. Sem alteração de RPC, ledger ou dados; rollback por revert.

## 13/12/2026 — Conexões IA compactas
- Interface reduzida, prompt existente como ação principal e fallback de cópia manual apenas durante criação; chave não persistida. Permissões e operações existentes preservadas. SystemBackButton à esquerda. PR #168 integrado; candidato combinado #170 inclui #169 (Perfil independente, URL na hidratação, ordem da declaração corrigida), recebimento compacto com BrazilianCentsInput, dispensa compartilhada e retorno da intro durante MFA. Sem alteração de dados ou regras; PASS estrutural RED/GREEN, arquitetura financeira, AI Routing e configuração do servidor; FAIL gate documental por snapshot anterior à atualização do PR; nova execução com descrição completa, suíte funcional, revisão e APK pendentes; sem alteração de banco ou regras financeiras. Rollback por revert.

## 13/12/2026 — Marca CF e FAB
- FAB histórico c4a67c2 com recolhimento total, estado e contadores preservados; revisão P2 corrigida também para notificações e diálogos fora de Modal. Marca estática canônica (quatro curvas, dois gradientes), teste Android atualizado do antigo vetor 512 para 240 e igualdade dos caminhos; densidades, assinatura e empacotamento mantidos. PR #168 integrado (31bc46e; gates e Codex aprovados), arquivos e changelog reconciliados. Marca e FAB integrados em 5da50a5, APK 100989 publicado. PR #170 integrado em cf11c9f com CI e revisão aprovados; proprietário rejeitou intro independente. Candidato seguinte remove LaunchSplash, vídeo/temporizadores e desenho de moedas; recupera sequência histórica nome → CF no LoadingScreen, sem espera artificial. RED/GREEN estrutural, CI/revisão e inspeção visual pendentes; sem banco ou regra financeira; rollback por revert.

## 13/12/2026 — Detalhes do contrato
- Ajuste visual restrito ao resumo e ações rápidas: saldo total em destaque, linhas compactas, ícones sem decoração excessiva, componente de botão comum. Valores e privacidade permanecem via formatMoney; callbacks e bloqueios preservados. Verificação estrutural; CI, revisão e validação visual em aparelho pendentes. Sem alterações financeiras; rollback por revert.

## 13/12/2026 — Ações rápidas e WhatsApp (PR #163)
- FAB e seletor de contato compartilhados; ponte Android por seleção explícita. Revisão Codex do fc9d3a6: P2 de troca de perfil; tokens invalidados ao trocar perfil/formulário ou desmontar. CI anterior: build financeiro e carga PASS; navegação, documentação e contrato de PR FAIL, Android não compilado. Asserções reconectadas sem remover proteção; nova revisão e CI pendentes. Sem gateway, banco ou regra financeira; rollback por revert.

## 11/12/2026 — Barra superior e módulos: corrige aba única “Extrato” completando destinos padrão sem reordenar; Hub/Loja distinguem “Carregando” e “Salvando”; sessão, acesso, leitura e gravação expiram em 15s. Navegação 4/4, `test:module-store`, Quality Gates, TypeScript, APK assinado e smoke Android passaram. Cloudflare Pages publicou o bundle correspondente. Sem mudança de banco/regra financeira. Rollback por revert do código e logs.
- **11/12/2026 — Conexões de IA:** link criado tem um único botão que copia endereço com chave, orientações e regras; alerta de segredo e limites das conversas comuns do ChatGPT/Gemini preservado; links revogados somem da lista. `test:chat-integration` (14/14), `test:ui-copy` (420 arquivos), `test:wallet` (596 testes), `test:wallet-visual-next` (77/77), `npx tsc --noEmit -p .`, `npm run test:quality` e `git diff --check` aprovados. Revisão independente sem bloqueadores. Sem mudança no banco ou em regras financeiras. Rollback: reverter este commit.
## 10/12/2026 — Bloqueio de leitura remota sem sessão
- Evidência: chamadas GET `/rest/v1/clientes` responderam HTTP 401, Postgres SQLSTATE `42501`, `permission denied for table clientes`, role `authenticator`; o papel `authenticated` tem grants CRUD e anon não tem. Causa: `syncFullData` ignorava sessão ausente e iniciava `fetchRemoteSnapshot`. Agora a leitura exige sessão ativa e usuário validado no Supabase antes de consultar perfil/dados; retry também exige a mesma identidade inicial, impedindo troca de conta durante a sincronização. Sem autenticação, mantém Dexie/cache, pausa o sync e tenta novamente após `cm_auth_restored`. Código: `3b0cd4177e50f374c909bc3470a677e90060c5d0`. `sync-auth-guard` (3/3), `test:architecture`, `test:wallet-visual-next`, `test:module-store`, `test:quality` e `git diff --check` aprovados; revisão independente sem novos bloqueios. CI desse SHA: Quality Gates #1148 e CapitalFlow Android APK #910 passaram. Limitação: troca de identidade no retry é coberta por teste unitário e ordem arquitetural, sem teste end-to-end do serviço. Sem mudança em grants, RLS ou dados. Rollback por revert do commit; nenhum rollback de banco.
## 10/12/2026 — Loja de módulos por perfil
- Migration `20261210222905` aplicada em produção. `user_module_installations` tem RLS `auth.uid()` e grant CRUD apenas authenticated; 108 preferências backfilled (18 usuários × 6 chaves), sem reabrir `user_modulos` nem mudar entitlements/RPCs. Loja com Jurídico, Simulador, Minha Carteira e Chat; desinstalar bloqueia rotas e preserva dados; Flow/DRE mantidos só para atuais; SimpleCapital em preparação. Integração: `cdfad93dc7999922a6d3303851c48fa417412f51` (produção `main`); Quality Gates, AI Routing Check e Android APK passaram nesse SHA. `test:module-store`, `test:architecture`, `test:quality`, `test:wallet-visual-next` (77/77), TypeScript e revisão independente aprovados. Docker indisponível para teste local do DB; teste autenticado entre usuários não executado. Rollback por revert e remoção reversível da tabela, sem dados financeiros envolvidos.
## 09–10/12/2026 — Jurídico, isolamento e release candidate
- Notas promissórias são geradas sob demanda e exigem localidade informada; Confissão lista só clientes com contratos ativos. `get_accessible_ids()` sem bypass está na migration já aplicada; índice UNIQUE confirmado. Ação rápida da Carteira reaproveita o modal existente, abre sob demanda, preserva estilo/scroll e mantém retorno de foco após fechar; carga e erro usam diálogo acessível com cancelar/fechar. O núcleo do PR #156 já está em `main`; não mesclar sua branch antiga, cujo merge removeria mudanças posteriores. PR #147 segue isolado: replay DB sem baseline e altera migration, fora do escopo. Em 10/12, cabeçalho compartilhado ficou sem brilho/gradiente, textos auxiliares mais legíveis e retry local da Visão geral passou a indicar atualização e respeitar movimento reduzido; a gaveta do menu agora agrupa os módulos ativos e deixa Configurações separado, com SimpleCapital indicado como em preparação. O rótulo residual “Menu principal” foi corrigido para “Módulos”, com ícone próprio e estado “Instalado”; teste arquitetural 2/2 e revisão independente aprovados. Sem mudanças financeiras. Para a organização inicial: `test:quality` e build concluídos, `test:wallet-visual-next` 77/77 e `git diff --check` aprovados; navegador indisponível e sem inspeção em aparelho. Rollback: reverter NavHub e registros desta organização. Consolidação: contratos arquivados por flag/status mantêm saldo, mas ficam fora de recebimento, cobrança, edição, alertas e totais ativos; webhook SimpleCapital valida via payment_check, resolve um administrador sem ambiguidade, usa notificações idempotentes e responde HTTP 503 enquanto pendente. Schema consultado em leitura; sem migration ou escrita. Testes focados 24/24, `npm run test:quality` aprovado (inclui build) e `npm run test:wallet-visual-next` 77/77; `tsc` e `git diff --check` aprovados. Revisão independente sem P0/P1; pendentes deploy da Edge Function e workflows da main. CLI Deno ausente localmente; não houve transação real porque o provedor não oferece sandbox.
- A worktree jurídica suja foi preservada; o comportamento ativo já está na `main`, enquanto a cópia pendente reverte partes do cabeçalho atual. Evidências: ação rápida 5/5, Carteira 595/595, visual-next 77/77, TypeScript e `npm run test:quality` aprovados; revisão independente aprovada sem P0/P1. Nenhuma escrita no Supabase, RPC, migration, saldo ou histórico. Sem validação visual física. Rollback: `git revert` do commit da ação rápida.
## 09/12/2026 — Ajuste do resumo e filtros após retorno visual

- Reduzido o espaçamento vertical antes do resumo da Carteira, com título e instituição na mesma linha. O seletor de mês e os períodos agora compartilham altura, borda e fundo; identidade de conta/cartão ficou menor e mais compacta.
- Restaurado o cartão padrão de “Operações financeiras”, após a versão em linha simples destoar dos painéis usados na Carteira.
- Escopo somente visual; cálculos, dados, ações e navegação permanecem iguais. `git diff --check` aprovado; testes, build e inspeção no navegador não executados. Revisão independente pendente. Rollback: reverter `features/wallet/components/WalletInsightsButton.tsx`, `features/wallet/components/WalletInsightsPanel.tsx` e os registros nos changelogs.

## 09/12/2026 — Hierarquia visual da fatura do cartão
- O resumo da fatura usa o logo do emissor, mês e status com a cor correspondente, dentro do painel padrão. Quando o resumo já mostra o ciclo atual, a linha duplicada com o mesmo valor e estado deixa de aparecer. A seção abaixo foi nomeada “Lançamentos da fatura”.
- “Gastos por categoria” não repete o total da fatura; os ícones coloridos de cada categoria foram mantidos. Sem alteração de cálculos, dados ou operações. `git diff --check` aprovado; testes/build e inspeção visual não executados; revisão independente pendente. Rollback: reverter `features/wallet/pages/WalletCardsPage.tsx`, `components/wallet/CategoryBreakdownPanel.tsx` e os dois registros.

## 09/12/2026 — Primeira passada visual anti-template na Carteira
- Escopo: botão global de ações rápidas da Carteira, ícone de dinheiro em espécie, estados de carregamento/erro e superfícies das linhas do extrato no celular. Cores passaram a usar superfícies sólidas e menos sombras; o filete decorativo em gradiente das linhas foi removido. Ações, rotas, componentes financeiros, dados, cálculos e regras não mudaram.
- Em `WalletInsightsPanel.tsx`, o resumo deixou de repetir o mês no título e os filtros de mês/duração ficaram agrupados em vez de ancorados em extremos opostos da tela.
- A análise não repete recorrências já disponíveis em Compromissos nem mostra um segundo saldo grande da fatura; custos financeiros ganharam descrição clara e a metodologia detalhada virou conteúdo recolhível. Prévia da Visão geral limitada a cinco itens com link à lista completa. Fatura atual sem painel aninhado; lista de lançamentos reorganizada em colunas compactas no desktop e mantém botões maiores no celular.
- Triage do hook de design: a faixa colorida decorativa em `index.css` era ruído visual real e foi removida. Nenhum achado foi suprimido; a nova varredura automática informou que não encontrou problemas determinísticos. Sem alteração de banco, RLS, ledger ou histórico.
- Evidência: revisão do diff; testes, build e validação visual em dispositivo não executados nesta etapa. Revisão independente pendente. Rollback: reverter `index.css`, `components/wallet/AccountCardStack.tsx`, `components/wallet/CardInvoiceStatement.tsx`, `features/wallet/WalletModule.tsx`, `features/wallet/components/WalletExpenseFab.tsx`, `features/wallet/components/WalletInsightsButton.tsx`, `features/wallet/components/WalletInsightsPanel.tsx`, `features/wallet/pages/WalletCardsPage.tsx`, `features/wallet/pages/WalletOverviewPage.tsx` e os dois registros de changelog.

## 09/12/2026 — Caixa Livre: saldo canônico e reconciliação de saídas

- Causa/correção: sem fonte ativa, o cartão recaía para `perfis.interest_balance`, que foi calculado por rotina legada incompleta. O cartão e o resgate agora mostram somente saldo da fonte canônica ativa; se ela não existir, disponível = R$ 0,00. “Recalcular contratos” não tenta regravar o saldo por meio de um ledger parcial e informa que não alterou a Caixa Livre. Nenhum dado financeiro foi escrito. Evidências: `npm run test:financial` aprovado; `npm run test:wallet-visual-next` aprovado (77/77); `npm run test:quality` concluído sem falhas; revisão independente aprovada após ajuste da mensagem; `git diff --check` aprovado. Sem escrita no Supabase nem validação em dispositivo físico. Rollback: reverter `utils/profitBalance.ts`, `services/maintenance.service.ts`, `hooks/controllers/useLoanController.ts`, o teste e os dois changelogs.

## 08/12/2026 — Store e conexões de IA amadurecidas

- `pages/PlatformAdminPage.tsx` agora diferencia módulos nativos disponíveis por padrão (`Minha Carteira`, `Jurídico`, `Simulador` e `Chat e atendimento`), controles administrativos preparados para o mecanismo real de acesso e futuras extensões da Store. O controle de perfil desconectado da `Minha Carteira` foi removido; “Ativar” significa liberar acesso a uma função já presente; “Adicionar à Store” fica reservado para ferramentas novas.
- `features/wallet/pages/WalletIntegrationsPage.tsx` virou hub de conexão com novos links em `read`, explicação de permissões e aprovação obrigatória para ações financeiras. Sem alteração de RPC/migration/RLS/ledger/saldos; rollback por reversão dos dois arquivos e changelogs. Evidências: `lint`, `test:quality`, `test:wallet-visual-next` (77/77), `test:ui-copy`, `test:chat-integration` e revisão independente; sem validação física.

## 08/12/2026 — Datas Manaus, segurança npm e Compromissos compactos

- Datas: 7 arquivos migrados para `businessDateInManaus`; auditoria com 23/23 e 0 TODOs. Edge Functions `ai-assistant` e `capitalflow-n8n-tools` ainda exigem deploy Supabase. Dependências transitivas atualizadas via overrides; `npm audit --omit=dev` zerado e planilhas 8/8.
- UX Compromissos: faixa móvel compacta + trava `99% pago` com saldo aberto em `WalletMonthlyDueList.tsx`; botões explícitos `+ Nova dívida` e `+ Nova recorrência`. Gates: `test:quality` exit 0, `test:wallet-visual-next` 77/77, `npm audit --omit=dev` 0 vulnerabilidades. Sem validação física nem alteração de RPC/migration. Rollback: `git revert`.

## 08/12/2026 — Store de módulos na Administração

- `pages/PlatformAdminPage.tsx` ganhou a Store CapitalFlow, lista `MULTI_SOURCE_FUNDING` e `PERSONAL_WALLET`, calcula perfis ativos e mantém ativação via `platform_admin_set_feature`; Jurídico, Simulador, Chat e Nova ferramenta seguem como planejamento sem chave, RPC, rota ou botão falso.
- Nenhuma migration, RPC, RLS, ledger, saldo ou regra de carteira foi alterada. Rollback: reverter `pages/PlatformAdminPage.tsx` e as entradas dos dois changelogs.
- Evidências: `npm run lint`; `npm run test:quality` (concluído sem falhas); `npm run test:wallet-visual-next` (77/77); `npm run test:architecture`; `npm run test:ui-copy`. Revisão independente: aprovada, sem P0/P1; P2 tratado no atalho com módulo em foco. Validação visual em dispositivo físico não realizada.

## 08/12/2026 — Central financeira no Perfil
- A seção Financeiro & Metas ganhou indicadores read-only, gráfico e metas a partir de `sources`, `loans.installments` e `loans.ledger`, com aviso sobre projeções e atalhos `DASHBOARD`, `DOSSIER`, `REPORTS` e `MY_WALLET`; sem mudança de RPC/migration/RLS/ledger/saldos.
- Evidências: `npm run lint`; `npm run test:financial`; `npm run test:quality` (concluído sem falhas); `npm run test:wallet-visual-next` (77/77). Revisão independente final: aprovada quanto aos critérios funcionais e de segurança, sem bloqueador funcional identificado. `git diff --check` ainda acusa trailing whitespace em linhas novas do `ProfileContainer.tsx` por finais de linha mistos; não foi normalizado para evitar alteração ampla de formatação. Validação visual em dispositivo físico não realizada.
- Rollback: reverter as alterações em `pages/ProfilePage.tsx`, `containers/ProfileContainer.tsx`, `App.tsx` e os registros desta entrada.
## 08/12/2026 — WhatsApp gateway removido
- Branch `fix/revert-whatsapp-gateway-20261208`, base `origin/main` (`976de2df`). Revert do commit `878ccd73` por decisão do proprietário (08/12/2026): função nova durante o congelamento de estabilização (nenhuma função nova até a Fase 4 concluir) e cliente Baileys não oficial.
- Mudanças: removidos os 12 arquivos criados pelo commit — a skill `.agents/skills/claude-automation-recommender/` (SKILL.md + 5 referências) e `automation/whatsapp-gateway/` (servidor, núcleo, testes, instalador, README e `package.json`). O gateway era código dormente, sem importação ou referência no aplicativo; nenhuma funcionalidade, teste ou dependência do app foi alterada. Os demais commits diretos da madrugada (`9a08d1a3`, `819a85cf`, `47c7f205`, `976de2df`) permanecem intactos.
- Gates: `npm run test:quality` (código 0, 1.403 passagens, 10 TODOs preexistentes de auditoria, 0 falhas) e `npm run test:wallet-visual-next` (77/77), `git diff --check` (0 ocorrências).
- Limitações e rollback: sem validação visual em aparelho físico (não aplicável — remoção de código dormente, sem UI). Revisão independente: Claude Code via npx (08/12/2026) — APROVADO, sem P0/P1. Rollback por `git revert` deste commit (reaplicar `878ccd73`), sem reversão de dados ou migration. Observação: a versão `3.7.13` nunca existiu (salto pré-existente 3.7.12 → 3.7.14 vindo do `976de2df`); a `3.7.15` deste revert segue corretamente a `3.7.14`.
## 08/12/2026 — Mensagem de acesso não enumera contas
- O login converte `email not confirmed` para a mesma mensagem neutra usada em credenciais incorretas, evitando revelar se o e-mail existe; teste arquitetural dedicado adicionado.
## 07/12/2026 — Limite de cadastro traduzido
- O cadastro e a recuperação de acesso convertem o rate limit do Supabase para mensagem localizada e preservam o tempo informado pelo servidor; não há bypass do bloqueio antiabuso.
## 07/12/2026 — Vencimento de fatura corrigido
- Escopo: corrigir uma fatura pendente para o ciclo `2027-01-01`, vencimento `2027-01-07` e fechamento `2026-12-30`.
- Dados: somente a parcela pendente foi reposicionada; a parcela paga de dezembro permaneceu intacta. Nenhum valor, pagamento ou saldo foi alterado.
- Código: o ciclo canônico permanece mensal; migrations `20261207140000_allow_next_month_invoice_due_date.sql` e `20261207150000_restore_invoice_due_month_guard.sql` foram aplicadas, com a guarda final restaurada. O ajuste foi feito movendo a parcela pendente para janeiro.
## 07/12/2026 — Mensagem de login esclarecida
- O texto de credenciais inválidas foi substituído por uma orientação neutra nos três idiomas, sem enumeração de contas; o fluxo Auth e o controle de acesso permanecem inalterados.
> Histórico anterior a 29/11/2026 arquivado em [`docs/archive/CARTEIRA_CONTINUIDADE_HISTORICO_ATE_2026_11_28.md`](./archive/CARTEIRA_CONTINUIDADE_HISTORICO_ATE_2026_11_28.md).
> Histórico de 29/11/2026 (dois blocos mais antigos) arquivado em 08/12/2026 em [`docs/archive/CARTEIRA_CONTINUIDADE_HISTORICO_2026_11_29.md`](./archive/CARTEIRA_CONTINUIDADE_HISTORICO_2026_11_29.md).
> **Regra:** manter este arquivo enxuto (< 400 linhas) para que qualquer agente (Antigravity, Codex, Claude) leia 100% do estado atual.

## 07/12/2026 — Redefinição administrativa de senha

## 07/12/2026 — Mínimo de senha administrativa ajustado

- Escopo: alinhar painel e RPC para aceitar senha administrativa a partir de 6 caracteres, mantendo confirmação, máscara, limite máximo de 72 bytes e autorização por `is_platform_super_admin()`.
- Migration: `20261207130000_relax_admin_password_minimum.sql`, aplicada no Supabase.
- Sem alteração de dados financeiros, perfis ou permissões; rollback por reversão da migration e do commit correspondente.

- Escopo: corrigir o fluxo de gestão de acesso para que uma nova senha informada por superadministrador altere a senha real do Supabase Auth.
- Alterações: o painel `PlatformAdminPage` e `hooks/controllers/useAdminController.ts` chamam `platformAdminService.resetUserPassword`; o formulário confirma a nova senha; migration `20261207120000_fix_admin_auth_password_reset.sql` grava bcrypt em `auth.users` com autorização `is_platform_super_admin()`.
- Segurança: nenhum saldo, ledger, RPC financeiro ou perfil de terceiros foi alterado; senha não é armazenada em texto claro.
- Evidência: migration aplicada no projeto CapitalFlow; função verificada como `SECURITY DEFINER`, sem execução para `anon`, com execução para `authenticated`; `npx tsc --noEmit`, `npm run test:architecture`, `npm run test:wallet-visual-next` e `npm run test:quality` concluídos com sucesso. `git diff --check` bruto reporta apenas CRLF preexistente nos arquivos Windows; com a política `cr-at-eol`, não há erro semântico de whitespace. Rollback: reverter a migration e o commit correspondente.

## 07/12/2026 — Navegação da Carteira no conceito A (aba Pagar / Compromissos)

- Branch `fix/wallet-nav-conceito-a-20261207`, base `origin/main` (`e9f15f59`). Escopo restrito a layout/navegação de `/carteira/dividas`, sem alterar regras financeiras, cálculos, RPCs, migrations, RLS ou saldos.
- Mudanças: (1) `WalletPayablesPage` trocou a grade 2x2 por uma linha horizontal de pílulas (`Vencimentos`, `Dívidas`, `Recorrentes`, ativa em `bg-blue-600 text-white`, rolagem horizontal sem quebra) com botão-ícone `Clock3` ao fim abrindo `timeline` (`?aba=timeline`), preservando `walletPayablesNavigation.ts` e deep links (`?aba=`, `?divida=`, `?mes=`, `?acao=novo-compromisso`); (2) removidos título "Compromissos", descrição e botão superior "Novo compromisso" do `WalletPageFrame` (criação mantida via FAB global `?acao=novo-compromisso`, com `pb-10` extra no conteúdo); (3) resumos de Vencimentos, Dívidas e Recorrentes convertidos em faixa fina de uma linha, sem parágrafos explicativos longos nem cabeçalho "Contas a pagar"; (4) novo componente compartilhado `components/wallet/CommitmentCard.tsx` adotado em `WalletPayablesPanel` e `RecurringObligationsPanel` no layout do conceito A (logo `sm`, valor à direita com vencimento/status no detalhe, selo clicável `Recorrente · dia` preservado, editar/excluir `min-h-11 min-w-11` e botão verde `Pagar` / `Gerenciar`); (5) geração manual de recorrências movida para botão-ícone `CalendarDays` na faixa de resumo, preservando a geração automática na montagem/criação; (6) testes atualizados e novo `tests/architecture/commitment-card-parity.test.ts` ligado ao `test:architecture`.
- Gates: `npx tsc --noEmit` (0 erros), suítes direcionadas `payables-domain` + `payable-revisions` + `payables-edit-parity` (15/15), `commitment-card-parity.test.ts` (2/2), `npm run test:wallet-pages` (15/15), `npm run test:wallet-visual-next` (77/77), `npm run test:quality` (código 0, 1.403 passagens, 10 TODOs preexistentes, 0 falhas, build web aprovado) e `git diff --check` (0 ocorrências).
- Limitações e rollback: sem validação visual em aparelho físico; revisão independente pendente. Rollback por `git revert` do commit, sem reversão de dados ou migration.

## 07/12/2026 — Correção: selo de recorrência em Dívidas

- Commit desta entrada na branch `fix/wallet-recurring-badge-20261207`, base `e01491da`. Os dois P1s da revisão da #154 foram corrigidos. O snapshot lê as emissões recorrentes em uma consulta paginada com a RLS existente. Dívidas identifica o pagável pelo vínculo da emissão e mostra o dia do modelo. O selo abre Recorrentes, preservando os parâmetros das abas e removendo o destaque de dívida conforme a navegação existente. O botão Pagar permanece no card. O histórico da #154 registra os pareceres e o estado da revisão.
- Gates: `npx tsc --noEmit` (0 erros), `npm run test:wallet-visual-next` (77/77), `npm run test:wallet-pages` (15/15), `npx tsx --test tests/wallet/payables-domain.test.ts tests/wallet/payable-revisions.test.ts tests/wallet/recurring-obligation-management.test.ts` (12/12), `npx tsx --test tests/wallet/payables-edit-parity.test.tsx` (7/7), `npm run test:wallet-overview` (9/9), `npm run test:wallet-invoice-cycle` (10/10), `npm run test:quality` (código 0, 1.401 passagens, 10 TODOs preexistentes de auditoria de datas e 0 falhas, com build web aprovado) e `git diff --check` (0 ocorrências).
- O clique foi exercitado em DOM simulado com dados fictícios. A política WebGL do ambiente bloqueou a inicialização do Chromium. Não houve validação visual em aparelho físico. A revisão independente deste commit está pendente. Rollback por revert do commit, sem reversão de dados ou migrações.

## 07/12/2026 — Paridade de edição em Compromissos

- Branch `fix/wallet-payables-edit-parity-20261207`, base `883239f7`. O commit desta entrada expõe Editar, Excluir e Gerenciar no rodapé da recorrência. Excluir abre a confirmação existente. A edição da dívida usa grid responsivo e preserva os cinco campos editáveis. A RPC da dívida não aceita Origem. Editar e Excluir na aba Dívidas continuam visíveis com ajuda e desabilitados em produção até a aplicação da migration `20261207043000` e a confirmação de disponibilidade da RPC. A edição do modelo usa a RPC de recorrência existente.
- Gates: `npx tsc --noEmit` PASS (0 erros), `test:wallet-visual-next` PASS (77/77), `test:wallet-pages` PASS (14/14), quatro suítes direcionadas PASS (16/16), `git diff --check` PASS (0 ocorrências). `npm run test:quality` completo PASS (código 0, 1.397 passagens, 10 TODOs preexistentes de auditoria de datas e 0 falhas nos resumos do Node, build web aprovado).
- Chromium local bloqueado na inicialização pela política WebGL do ambiente. A validação visual em aparelho físico fica para Sócrates no APK novo. Revisão independente pendente. Rollback por revert do commit de interface, sem reversão de dados ou migration.

## 07/12/2026 — Abas de Compromissos e modelos recorrentes

- Branch `feat/wallet-compromissos-menus-20261207` sobre `a1e0f594`. Abas por `aba`, com Vencimentos por padrão, `divida` prioritário para destaque, `mes` para seleção mensal e `acao=novo-compromisso` para abrir o seletor. O cadastro pontual abre a dívida criada. Editar e Excluir têm ajuda quando falta suporte confirmado, callback ou versão do registro. O pagável pontual é inserido diretamente. A geração usa trava por perfil e vínculo único por modelo/mês, gravando o pagável e seu vínculo em uma transação. O snapshot traz os modelos e pagáveis sem o vínculo de origem. A interface explica a relação no texto da tela. Pausar ou arquivar mantém os lançamentos já gerados. Encerrar remove vencimentos posteriores sem pagamento registrado, e excluir o modelo remove seus lançamentos quando elegível. A edição do modelo alcança vencimentos elegíveis a partir do mês atual. Editar o pagável só afeta aquele registro. Corrigido o resumo visual que incluía modelos encerrados em meses anteriores com `active=true`. Os tipos Despesa e Dívida continuam somados. A divergência específica observada na tela não é verificável por inspeção de código. Houve revisão independente do Codex antes da entrega, com ajustes em resposta ao parecer conforme o registro do coordenador anterior. Em 07/12/2026, a revisão independente do Antigravity identificou dois P1s, o vínculo recorrente ausente no card e esta afirmação sobre a revisão, ambos corrigidos neste commit. A nova revisão independente deste commit estava pendente no momento da escrita. PASS em `npx tsc --noEmit`, seis suítes direcionadas (31/31), `npm run test:wallet-visual-next` (77/77), `git diff --check` e `npm run test:quality` (código 0, 1.393 passagens, 10 TODOs de auditoria preexistentes e zero falhas nos resumos do Node, com build web aprovado). Nenhuma alteração em RPCs, migrations, RLS, saldos ou regras financeiras. Rollback por revert do commit de entrega, sem reversão de dados. Pendente homologar web/Android, APK assinado e aparelho físico. A edição e a exclusão continuam dependentes da capacidade de revisão no banco.

## 07/12/2026 — Compromissos compactos e revisão

- Cards menores com ações em linha, edição do credor, descrição, categoria, valor e vencimento e exclusão por cancelamento, preservando histórico. RPC nova com autorização explícita, trava por proprietário e linha, versão otimista, idempotência e snapshots privados antes/depois. Total deve permanecer maior que pagamentos ativos; divergência de saldo recusa revisão, exclusão exige estorno prévio. Preserva origem, recorrência, pagamentos e saldos. Ambas as páginas usam o componente. Teste SQL versionado para banco isolado; migration não aplicada, CI/revisão pendentes. CI anterior falhou em TS2551 (payablePaymentSources ausente na tipagem legada); corrigido. Controles novos consultam capacidade de revisão em RPC somente leitura, permanecendo ocultos em bancos anteriores ou indisponíveis. Publicar RPC antes de habilitar as ações. Rollback frontend por revert, manter auditoria e estados cancelados.

- Rebase sobre 7d4076d preserva as mudanças de Integrações e validação contextual. CI e revisão do SHA e8c33b1 aprovados; conjunto rebaseado requer novos gates. A compactação é independente da RPC; edição e exclusão permanecem condicionadas à capacidade do banco. Nenhuma migration aplicada. Criado workflow PostgreSQL 16 descartável específico (fixture de colunas e constraints inspecionadas, autorização e pagamento canônico copiados do banco; nenhuma informação real). Testa migration exata, RLS de leitura representativa, pagamento parcial, cancelamento, replay, versão e módulo desativado. Não equivale a homologação completa do esquema Supabase; resultado pendente.

## 07/12/2026 — Consolidação segura

- Reúne PR #152 e transporte MCP #149 (aprovado em 57254b5 sobre base anterior) sem substituir mudanças Smart Reveal da main. Validação de campos compartilhada (PIX, transferência, despesa, receita manual e pagamento de fatura): borda vermelha, aria-invalid e aria-describedby; erros de rede/operação permanecem gerais. Corrigido registro obrigatório do checkout nos dois changelogs. Os PRs de revisão de passivos e aprovações MCP no banco exigem homologação SQL isolada; não incluídos nesta publicação para não habilitar RPCs indisponíveis. Laboratório #147 permanece bloqueado por baseline. CI e revisão do conjunto pendentes; sem alteração de dados, migrations ou saldos. Publicar Edge Functions após gates e antes de frontend que dependa da desconexão. Não confundir CI anterior com aprovação do conjunto.

## 07/12/2026 — Integrações da conta

- Aba PAYMENTS renomeada para Integrações; layout compacto, configurações em modal e navegação preservada, sem nova seção bancária. WhatsApp/CRM em revisão visual; não apagar credenciais nem mudar automações. Desconexão persiste tag vazia, sem deletar registros; Edge Function deve tratar vazio como bloqueio e não recorrer ao handle global. Revisão independente encontrou rota Express alternativa e instrução antiga. Rota passa a delegar ao mesmo checkout autoritativo, com credenciais e sem handle fornecido pelo cliente; cliente não tenta outro backend após falha ambígua, evitando cobranças repetidas. Rótulo antigo removido integralmente; teste de arquitetura incluído no gate de qualidade. Configuração Express ausente falha fechado. Não modificar webhook, pagamentos existentes, RPC ou schema. Publicar Edge Function compatível antes do frontend; testes, revisão e deploy pendentes. Rollback da interface por revert; não reverter o bloqueio no servidor enquanto houver tags vazias, para evitar reativação indevida.

## 06/12/2026 — Proteção do transporte MCP

- Causa: `tools/call` aceitava mensagem sem ID e disparava RPC; `req.text()` carregava todo o corpo antes de medir caracteres UTF-16, não bytes. Correção: validar envelope/ID/argumentos, ignorar notificações antes do dispatch, limitar bytes UTF-8 durante leitura e processar lotes legados limitados em sequência. Sem alterar as 11 ferramentas, escopos, RPCs, RLS ou saldos. Testes adversos em `tests/integrations/chat-connector.test.ts`. CI run 47610927766: wallet-functional-regression, build-finance-architecture e load-smoke PASS; testes novos 12/13 do MCP e suite visual aprovados. Codex independente aprovou c8889bd sem apontamentos. Gate documental FAIL por falta de identificação textual do revisor no corpo original do PR; descrição corrigida com evidência. Nova execução obrigatória para o SHA atualizado; publicação da Edge Function ainda pendente. Rollback: reverter commit e republicar versão anterior da função após verificar compatibilidade. Não se afirma homologação física ou ausência total de regressões.

## 06/12/2026 — Smart Reveal e importação da conta

- Ações antes da categoria; sexto botão Importar; saldo inicial e exportação preservados. SmartReveal reutilizável em cabeçalhos com ajuda opcional, fechado por padrão, sem ocultar valores, alertas, consentimento ou decisões. Respeita redução de movimento, teclado e acessibilidade. Imagens apenas para ACCOUNT e após consentimento explícito por arquivo via proxy Gemini autenticado; direção conhecida e coerente com sinal, data válida e centavos exatos; linhas não selecionadas inicialmente. PDF nativo, OFX, QFX, CSV e XLSX mantidos; XLS antigo requer conversão, não é anunciado como aceito. A assinatura binária da imagem é verificada antes do envio e linhas omitidas são sinalizadas. O fluxo existente grava linhas do extrato, não movimenta saldo bancário automaticamente; sem alterações de RPC/schema. Testes de regressão adicionados; CI inicial 47700261990 detectou TS2367 no ramo de imagem restrito a ACCOUNT, corrigido em 895effc. Rótulo do extrato tornou-se neutro para todos os formatos, mantendo as asserções de origem e sinal. CI final, revisão, Android e análise de imagem no provedor real pendentes. Rollback por revert, sem migration.

## 06/12/2026 — Aprovações e permissões MCP

- Defeito reproduzido em produção com dados fictícios e ROLLBACK: duas chamadas idênticas de transferência geraram dois pedidos. A função existente também não consultava a autorização da Carteira nas leituras. Não havia grupos duplicados nem pedidos pendentes reais na consulta inicial. Candidato SQL replica a assinatura e o corpo vigente, serializa por token antes das contagens, valida acesso ao módulo e reutiliza a solicitação anterior pelo request ID ou janela móvel de 120 segundos. O índice único recusa duplicatas históricas, sem apagá-las. Teste em pg_temp com ROLLBACK PASS: dois perfis fictícios, escopos, despesa repetida, aprovação idêntica/entre janelas/distinta, negativa de outro perfil, saldos e bloqueio das cinco leituras com Carteira desativada. Teste versionado em `tests/db/integration/mcp_approval_safety.sql`. Sem aplicação da migration, sem alterações em registros reais. Revisão Codex identificou inversão de locks entre aprovação (wallet lock → FK KEY SHARE no token) e chamada (token FOR UPDATE → wallet lock). Substituído por FOR NO KEY UPDATE, que serializa chamadas sem conflitar com FK KEY SHARE. Concorrência multissessão, índice e revisão do SHA final ainda pendentes. Rollback: migration corretiva preservando trilha de aprovações; nunca apagar registros para satisfazer índice.

## 05/12/2026 — Extrato e estornos vinculados

- Migration `20261205205237_wallet_statement_linked_reversals` registrada e aplicada no banco. RPCs `personal_wallet_reverse_statement_operation` e `personal_wallet_reverse_payable_payment` usam auth.uid, autorização da Carteira, trava por titular, compensação idempotente e rollback integral. Sem exclusão física dos pagamentos ou das operações originais. Não estornar compras com parcelas liquidadas nem registros cuja origem não possa ser comprovada. A edição de contrato e a reabertura de fatura continuam usando os fluxos canônicos.
- Vínculo de fonte dividida persistido por `account_operation_id`; um vínculo legado foi recuperado por xid e timestamp transacional iguais, proprietário, conta, valor e correspondência recíproca. Não houve mudança em saldo histórico.
- Verificação em produção: `tests/db/integration/wallet_statement_linked_reversals.sql` PASS com dados fictícios, papel authenticated, estorno de transferência após consumo do saldo, dívida simples, dívida dividida conta+cartão, idempotência, negação de outro perfil e ROLLBACK. Conferido zero usuários QA residuais; anon não executa RPC, authenticated não executa helper privado. Testes de UI e CI do último commit ainda exigem confirmação.
- Rollback do frontend via revert; não remover a migration/colunas após estornos reais, pois contêm a auditoria. Se necessário, desabilitar somente o acesso às novas RPCs em migration corretiva após avaliar efeitos. Nenhum estorno real foi solicitado ou executado nesta entrega.

## 03/12/2026 — Resumos financeiros em cinco escopos

- 11/12: Integração com IA: modal "Link criado" tem o botão que copia instruções prontas (`buildAssistantPrompt`) com endereço+chave+regras; só frontend. Lembrete: chave colada em conversa pública deve ser revogada.
- 04/12: Categorias de gasto clicáveis com trilha de compras (`CategoryEntriesTrail`, `entries` em `SpendingCategory`/`CategorySlice`); `spendingOperations` passou a trazer `description`. Só leitura.
- 04/12: Cliente sem foto mostra o ícone `components/ui/PersonGlyph.tsx` (não mais iniciais) em notificações, clientes e chat de suporte; travado em `tests/architecture/person-glyph.test.ts`.
- 04/12: Conexão com Claude/ChatGPT mais simples: guia reduzido a uma linha com passo a passo recolhido, nome do link já preenchido, aviso de que o link só enxerga a Carteira pessoal, e entrada visível no fim da visão geral da Carteira (além de Perfil → Preferências & Menus). Teste novo trava o escopo: só tabelas e funções `personal_wallet_*` (nunca contratos, clientes, fontes ou perfis); o link é `cfk_…`, não uma chave do Supabase.
- 04/12: Correção visual da Carteira: `components/wallet/AccountDetailsPage.tsx` deixou de usar `mx-auto max-w-4xl` e passou a ocupar `w-full min-w-0`, alinhando o detalhe da conta ao `WalletPageFrame` usado pelas outras páginas. Teste: novo caso em `tests/wallet/wallet-ui-architecture.test.ts`. Sem alteração financeira, de banco ou de navegação. Rollback: reverter o commit.

- 04/12: Integração com Claude e ChatGPT LIGADA: função `capitalflow-mcp` publicada pelo dono e conferida (OpenAPI 200; sem link 401; link falso recusado pelo banco em MCP e REST; 11 ferramentas listadas) e `CHAT_INTEGRATION_ENABLED = true`. Pendente: primeiro teste real com um link no Claude/ChatGPT.

- 03/12: Cartão do contrato: rótulo "Valor original" trocado por "Total do contrato" e cálculo corrigido: em contratos mensais/semanais/diários o valor vinha do campo `total_to_receive`, uma projeção que muda com renovações e multa e não fecha com o extrato (ex.: principal 1000, campo 1400, pago 520, saldo 1232 mostrava 1400); agora é recebido + saldo em aberto (`domain/finance/contractTotal.ts`); parcelado fixo segue a soma do cronograma. Teste: `tests/financial/contract-total.test.ts`. Sem mudança no banco.

- 03/12: Três correções reportadas: (1) modo demonstração passa a valer só na aba em que foi aberto (`features/auth/demoSession.ts`): antes a marca `cm_session = DEMO` ficava para sempre no navegador e a visita seguinte caía direto na demonstração, sem a tela de login; agora uma demonstração antiga é descartada ao abrir e a saída da conta limpa a marca; (2) pilha de cartões: o deslize alternava só entre os dois primeiros porque a escolha virava a âncora da ordem (a lista girava a cada troca); a âncora agora só vem do cartão preferido ao abrir; (3) cabeçalho do contrato: o botão de expandir deixou de ficar sobre o ícone (virou botão próprio à direita) e o código do contrato fica na mesma linha do resumo. Testes: `tests/architecture/demo-session.test.ts`, `tests/wallet/wallet-card-web-layout.test.ts`.

- 03/12: Correções da auditoria (03/12): (1) migration `20261203000300` aplicada: despesa de cartão sem request id (ajuste de fatura, lançamento rápido) passa a funcionar; (2) migration `20261203000400` aplicada: trilha jurídica volta a ser gravada por `registrar_log_juridico` de 5 argumentos (perfil vem da sessão; versão antiga forjável só para service_role), `legalDocuments.logAction` passou a usar a função e a leitura do relatório jurídico usa `documento_id`/`timestamp_assinatura`; (3) botão "desfazer unificação normal" ocultado: não existe backend e a unificação não guarda o estado anterior, então nenhuma reversão fiel é possível; (4) novos testes de contrato: toda RPC chamada pelo app deve existir em migration (`tests/architecture/rpc-contract.test.mjs`) e a trilha jurídica (`legal-log-contract.test.mjs`); testes de banco como papel `authenticated` real (`test_create_expense_definer.py`, `test_legal_log.py`). Pendentes por decisão do dono: aplicar `20261113200000_terms_acceptance_audit` (aceite de termos; negada pelo sistema de permissões), seis migrations antigas com objetos ausentes, DELETE sem política em `payment_intents` (sem FK; só deixa intenções órfãs) e reversão de unificação (exige retrato do estado anterior na unificação).

- 03/12: Auditoria de permissões e contratos app↔banco (somente leitura): (1) `personal_wallet_create_expense` de 11 argumentos (despesa de cartão sem request id: ajuste de fatura, lançamento rápido, página antiga) falha com "permission denied for schema private"; migration `20261203000300` criada e testada em PostgreSQL local, NÃO aplicada em produção (aguarda autorização); (2) `registrar_log_juridico` exige `p_profile_id` que o app não envia e seu corpo grava em colunas inexistentes de `logs_assinatura`; `legalDocuments.logAction` também insere colunas inexistentes e não há política de INSERT: logs jurídicos nunca são gravados (falha silenciosa), precisa de decisão do dono; (3) RPCs chamadas pelo app e inexistentes: `reverse_normal_unification` (sem migration no repositório) e `accept_platform_terms` (migration `20261113200000` não aplicada; o app tem fallback); (4) 6 migrations do repositório com objetos ausentes em produção: multi_source, statement_installments, capital_balance_sync, wallet_bank_details_valid, notify_super_admins_new_signup, terms_acceptance_audit; (5) `payment_intents` e `logs_assinatura` recebem DELETE do app sem política (no-op silencioso). Sem outras lacunas: 157 RPCs conferidas, 0 funções com direitos de quem chama tocando tabelas sem permissão (após a correção do pay_payable).

- 03/12: Correção em produção: pagar conta a pagar com saldo de uma conta falhava com "permission denied for table personal_wallet_account_operations" porque `personal_wallet_pay_payable` rodava com os direitos de quem chama (sem INSERT nessa tabela). Migration `20261203000200` (aplicada e registrada) a torna security definer, como `pay_payable_from_card` e `pay_payable_split`, mantendo o filtro pelo dono e passando a respeitar a Carteira desativada. Regressão: `tests/db/integration/test_pay_payable_definer.py` (como papel `authenticated` real) e `tests/wallet/pay-payable-definer.test.ts`. Pagamento com cartão não era afetado.

- Um painel lazy, acionado nas três páginas da Carteira; escopos individual/consolidado, data final e 1/3/6/12 meses. Histórico mensal selecionável, fluxo de contas, categorias com anel e drilldown, logos e recorrências ativas cadastradas. Saldos/limites atuais reutilizam fonte canônica; faturas a pagar do mês final usam ciclo efetivo; previsão de 30 dias usa buildWalletMonthProjection. Consumo de cartão por parcela do ciclo e conta por EXPENSE; não conta pagamento de fatura, transferência, créditos, overrides e estornos como consumo. Categorias financeiras segregadas; dados sem vínculo ou conciliação podem ficar de fora. Sem gravações/migrations. Modo privacidade oculta gráficos e detalhes. Modal compartilhado preserva voltar.
- Oito verificações do motor em V8 (conteúdo final blob 8e8406a4) aprovadas; testes em tests/wallet/wallet-insights.test.mjs. Clone bloqueado por DNS; npm test:quality/test:wallet-visual-next, revisão independente e render no APK não executados localmente. CI e publicação precisam ser confirmados. Análise determinística, não integração nova com Flux; recorrências cadastradas, não inferência. Rollback: reverter commit, APK monotônico.

## 02/12/2026 — Retorno dos cartões expandidos

- Causa: o guard de saída considerava modais, menu, rota e aba, mas não a expansão local dos contratos. O painel permanece montado quando oculto. Registro local com prioridade de painel de ação > contrato interno > grupo; rejeita elementos desconectados e sem retângulos visíveis. O guard consulta o registro depois de modal/menu e antes de rota/aba/saída. Reutiliza a ação de recolher com âncora de scroll. Sem mudanças no banco, dados ou regras financeiras.
- 4/4 testes locais Node do registro (blob 478a8398, compilado com tsc --strict), regressões em native-back-and-insets.test.ts. Clone falhou por DNS, logo gates locais completos e revisão independente não executados; confirmar CI, assinatura e APK. Teste autenticado de card em aparelho físico pendente. Rollback: reverter commit; APK com versionCode monotônico.

## 02/12/2026 — Integração nativa Android

- Agenda serializada por perfil, descarte por evento e marcos D-2/D0/D+1/D+15 a partir do acordo vigente. Reconexão, proteção contra resposta de outro perfil e limpeza local da Carteira no logout. Consulta compartilhada de versão, endpoint próprio com fallback, importação em blocos, diagnóstico do build e teste em emulador do APK assinado. Sem alteração de regra ou registro financeiro.
- Seis testes locais do endpoint aprovados (blob 14e7fc74). Auditoria do catálogo e das RPCs de notificações realizada. A migration de notificação falhou no conector; reconsulta confirmou que não foi aplicada. Não revogar RPCs públicas sem revisar portal/assinaturas. FCM, criptografia de cache, validação E2E autenticada e revisão independente continuam pendentes. CI integral e APK novo não confirmados. Detalhes e rollback em docs/ANDROID_INTEGRATION_AUDIT.md.

## 02/12/2026 — Persistência indevida de notificações lidas

- Diagnóstico: fila sem checagem de leitura, hidratação concorrente de lidas/não lidas e persistência do ID após o clique. RPC de fatura pode recriar evento sem linha não lida. Recibo por perfil e chave do evento, gravação síncrona local e atualização exata do read_at; carrega recibos antes da varredura. Fatura/marco datado: retenção de 7 dias; demais tipos mantêm 48h. Outros marcos/ciclos seguem independentes. Nada de marcar todos apenas ao abrir o sino.
- Testes em notification-lifecycle.test.ts. Sem migration, sem alterações financeiras. O servidor ainda pode recriar linha, cliente reconhece e confirma leitura; não há garantia de supressão de alertas nativos já agendados ou de duplicatas em cliente antigo. Suíte completa local/revisão independente não realizadas; verificar CI e APK. Rollback: reverter commit.

## 02/12/2026 — Marca e recuperação da compilação Android

- Refeito monograma em grade 512, sem recorte. SVG independente de splash, PNGs PWA e variantes claro/mono/loader. Script Android gera ícone de splash por densidade e configura apenas tema de lançamento; mantém assinatura, pacote e versionCode do pipeline existente. O footer usa o identificador de build do Vite.
- Logs confirmados: Quality Gates run 46865772353/job 143406622581, falha única na suíte de 506 testes por rótulo antigo Cartões disponíveis em wallet-payable-split.test.ts; alteração aprovada anteriormente para Crédito disponível consta em changelog. Corrigida expectativa sem remover as outras asserções. Run Android 46865772350 bloqueada pelo gate; release assinada 100759/50bb71ed. Nova execução depende de CI. Não houve alteração de dados, segurança ou regras financeiras.
- Revisão independente e execução integral local indisponíveis (DNS do GitHub); confirmação de nova release e teste físico pendentes. Rollback: reverter este commit.

## 02/12/2026 — Destino de notificações Android e Web Push

- Causa: agenda Android enviava somente source no extra, sem listener de clique; alertas imediatos descartavam callback no fallback nativo/SW. Edge Function de faturas usava rota genérica. Corrigidos payloads, listener, URL do SW, seleção de mês e destaque de compromisso. A função wallet-invoice-reminders v3 foi publicada e relida: ACTIVE, verify_jwt=true, destino inclui card. Sem alterar schema ou registros financeiros.
- Commits de código até `de4ff6f2`; teste em `tests/notifications/native-reminder-plan.test.ts`. Build, gates, revisão independente, publicação web e APK não comprovados. Limitações: aviso antigo sem extra não redireciona; aviso agrupado não identifica contrato único; fechamento web direciona ao cartão sem inferir mês de vencimento. Rollback: reverter commits e republicar função v2 se necessário.

## 02/12/2026 — Pipeline de publicação Android

- Isolada a concorrência de Quality Gates por execução na main; APK mantém serialização de publicação e exige aprovação do SHA exato antes da compilação. Uma suíte completa obrigatória no job de regressão, auditoria e smoke independentes preservados. Espera limitada de 30 min, com retentativas de consultas ao GitHub; adicionados filtros de disparo de domínio/configuração/migrations/gates.
- Commits `4dc11e81`, `fc6a56a4`, `675f9d67`, `426ae989`. Conferidas 14 condições estruturais dos arquivos remotos e as asserções de integração da emissão direta do contrato. O clone local falhou por DNS; npm test:quality, test:wallet-visual-next, revisão independente e logs de execução de push não verificados. Nenhum teste financeiro removido, nenhum dado alterado. O APK depende da conclusão do Actions; assinatura e identidade anteriores preservadas no código.

## 01/12/2026 - Lembretes concentrados no sino

- Removido o painel duplicado de lembretes da `WalletOverviewPage`; a notificação permanece no sino. No balanço, Recursos usa azul, Compromissos rosa/vermelho e Sobra verde, em três colunas no desktop. Sem mudança de cálculo. Estado local, sem commit/publicação.

## 01/12/2026 - Ícones do saldo ampliados

- Ícone `bank` passou para 25px e `wallet` para 23px, com escala adicional no desktop (`lg:scale-110`) e tamanho mais contido em telas menores. Sem mudança de dados. Estado local, sem commit/publicação.

## 01/12/2026 - Ícones e títulos do saldo alinhados

- `WalletBalanceDock` usa grade de duas colunas, títulos iguais, ícone `bank` maior para contas e `wallet` maior para crédito. A entrada dos ícones é animada por rota e respeita `prefers-reduced-motion`. Sem mudança de dados. Estado local, sem commit/publicação.

## 01/12/2026 - Rótulo de crédito simplificado

- `WalletBalanceDock` removeu “(banco/estimado)”, usa `Crédito disponível`, igualou a tipografia dos títulos e trocou o valor violeta por azul. Sem mudança de dados. Estado local, sem commit/publicação.

## 01/12/2026 - Rótulo de cartões mais legível

- O rótulo `Cartões disponíveis` no `WalletBalanceDock` usa tamanho menor (`text-[8px]`) e contraste maior (`text-slate-400`); a observação banco/estimado permanece discreta. Sem mudança de dados. Estado local, sem commit/publicação.

## 01/12/2026 - Tratamento visual pareado do saldo

- `WalletBalanceDock` usa a mesma estrutura para contas e cartões: ícone, rótulo, valor e linha animada. Contas usam verde/ciano; cartões usam violeta, com peso secundário. Sem mudança de dados. Estado local, sem commit/publicação.

## 01/12/2026 - Dock de saldo simplificado

- `WalletBalanceDock` foi reduzido a uma composição horizontal limpa: saldo principal à esquerda, divisor e cartão auxiliar à direita. A animação ficou em um acento fino sob o saldo e permanece restrita ao desktop. Sem mudança de dados. Estado local, sem commit/publicação.

## 01/12/2026 - Correções de runtime, links públicos e auditoria do APK Android

- Pedido: analisar o APK publicado (`versionCode 100757`, commit `6a9c32b0`) e corrigir erros observados e problemas de comportamento do APK com o restante do sistema.
- Causas e correções:
  1. `npm audit --omit=dev --audit-level=high` bloqueava o workflow `CapitalFlow Android APK` (3 vulnerabilidades High em `react-router`, `react-router-dom` e `ws`): corrigido via `npm audit fix` (`0 vulnerabilities`).
  2. `utils/isDev.ts` e `features/auth/AuthScreen.tsx` tratavam `https://localhost` do WebView Capacitor como `isDev`: agora `isNativePlatform()` retorna `false` antes do fallback de hostname e `AuthScreen` reutiliza `utils/isDev`.
  3. `components/wallet/WalletPixCharge.tsx` e `features/auth/useAuth.ts` (`handlePasswordRecovery`) usavam `window.location.origin` e vazavam `https://localhost` em links PIX/recuperação de senha no APK: corrigidos para usar `getPublicAppOrigin()`.
  4. `services/pushSubscription.service.ts`: desativado Web Push via Service Worker no Capacitor nativo (`isSupported()` retorna `false` quando `isNativePlatform()` é verdadeiro) e protegida a leitura de `Notification.permission`, evitando travamento em `await navigator.serviceWorker.ready` no APK (ex.: `HeaderBar.handleTestPush`).
  5. `native/android/WalletQuickAccessPlugin.java`, `WalletFileInboxPlugin.java` e `CapitalFlowApkInstallerPlugin.java` receberam proteção contra `getActivity()`/`getIntent()` nulos.
  6. Removido asset vazio `public/images/logo-icon.png` (0 bytes, sem referências).
  7. Criado `tests/architecture/android-runtime-safety.test.mjs` ligado ao `test:android-workflow` em `package.json`.
- Evidências: `npm audit --omit=dev --audit-level=high` (0 vulnerabilities); `npx tsc --noEmit` (0 erros); `npm run test:android-workflow` (15/15); `npm run test:public-app-links` (3/3); demais testes Android (46/46); `npm run test:wallet-visual-next` (76/76); `npm run build` aprovado dentro de `test:quality`; `git diff --check` limpo nos arquivos editados. `npm run test:quality` falhou apenas em teste preexistente de `services/contracts.service.ts` (`create_contract_atomic_v2`), fora deste escopo.
- Revisão independente: subagente revisor independente aprovou o código funcional/Java e apontou a falta de vínculo de `android-runtime-safety.test.mjs` ao `package.json`, corrigida e revalidada.
- Limitações e estado: sem validação em celular Android físico (único dispositivo ADB conectado é um Galaxy Watch `SM_L315F`). Estado local, sem commit/push nem publicação de novo APK assinado. Rollback: reverter apenas os arquivos listados acima.

## 01/12/2026 - Pulso visual do saldo web

- `WalletBalanceDock` usa `cf-wallet-balance-pulse` somente a partir de `1024px`; a animação respeita `prefers-reduced-motion` e não muda o mobile. Sem alteração de dados. Estado local, sem commit/publicação.

## 01/12/2026 - Hierarquia visual do saldo

- `WalletBalanceDock` destaca o saldo efetivo das contas com maior peso e usa o cartão disponível como bloco secundário discreto. Ícones `bank` e `wallet` distinguem as naturezas. Sem mudança de dados. Estado local, sem commit/publicação.

## 01/12/2026 - Cartão preferido na primeira posição

- `BankStack` agora reordena a fileira para colocar a preferência (ou o cartão mais usado, na ausência dela) na primeira posição e exibe o selo `Padrão`. Estado local, sem commit/publicação.

## 01/12/2026 - Cartão padrão e controles mais claros

- `BankStack` salva a seleção por usuário em `localStorage`; na ausência de preferência, ordena o cartão inicial pelo maior `used_limit`/uso atual. Link direto (`?card=`) tem prioridade.
- Controles de cópia/verso/detalhes ficam agrupados; o pagamento de fatura usa destaque verde. Nenhuma operação financeira foi alterada. Evidências: TypeScript e 36 testes de arquitetura/layout aprovados. Estado local, sem commit/publicação.

## 01/12/2026 - Simetria do resumo da Visão geral

- `WalletOverviewSummary` usa altura compartilhada e rodapé alinhado a partir de `xl`; fora do desktop largo, cada painel mantém sua altura natural. Sem mudança de dados. Estado local, sem commit/publicação.

## 01/12/2026 - Ícone padrão e destaque no saldo

- `WalletBalanceDock` passou a usar `AppIcon name="wallet"`, com halo discreto na superfície e no ícone. Sem mudança de dados ou regras. Estado local, sem commit/publicação.

## 01/12/2026 - Saldo também visível na Visão geral

- O `WalletBalanceDock` agora aceita renderização inline na Visão geral, somente no desktop (`lg`). O mobile mantém a Visão geral sem esse resumo extra.
- Nenhum valor, consulta ou regra financeira foi alterado. Estado local, sem commit/publicação.

## 01/12/2026 - Saldo integrado à navegação da Carteira

- `WalletModule` posiciona o `WalletBalanceDock` dentro do espaço livre à direita das abas em telas largas (`lg`). Em telas menores, mantém o dock abaixo da navegação para preservar o mobile.
- A alteração é visual e não muda consultas, valores, regras financeiras ou permissões. Evidências: TypeScript e testes arquiteturais da Carteira aprovados. Estado local, sem commit/publicação.

## 01/12/2026 - Resumo superior da Carteira mais compacto

- `WalletMonthSelector` ganhou calendário e redução de altura apenas em telas largas (`lg`); o alvo de toque permanece `h-10` no mobile.
- O resumo de saldo em `WalletAccountsPage` ficou mais compacto e usa ícones/acentos distintos para saldo atual e previsão. Nenhum cálculo ou regra financeira foi alterado.
- Evidências: TypeScript aprovado; teste do seletor mensal e arquitetura da Carteira aprovados (18/18). Estado local, sem commit/publicação.

## 01/12/2026 - Contas e extrato adaptáveis no desktop

- `WalletAccountsPage` agora mantém o estado vazio empilhado. Quando há lançamentos, o desktop usa duas colunas: contas à esquerda e extrato à direita, dentro da mesma largura da Carteira; o extrato tem rolagem limitada para não ultrapassar o painel.
- O topo organiza seletor de mês e resumo de saldo lado a lado a partir de `lg`. A grade de contas usa duas colunas no modo dividido; mobile permanece empilhado.
- Nenhum cálculo, RPC ou operação financeira foi alterado. Evidências: TypeScript e testes de arquitetura da Carteira aprovados. Estado local, sem commit/publicação.

## 01/12/2026 - Texto auxiliar removido do resumo de Contas

- Removido o parágrafo explicativo abaixo de “Saldo atual” e “Previsto” em `features/wallet/pages/WalletAccountsPage.tsx`. Os cálculos, projeções e dados exibidos permanecem inalterados.
- Validação estrutural: TypeScript deve ser executado após a alteração. Estado local, sem commit/publicação.

## 01/12/2026 - Separação do dashboard por dispositivo

- Pedido: a troca "Contratos / Balanço" é exclusiva do celular; tablet e PC devem mostrar as duas áreas no mesmo painel.
- Causa: `.cf-seg` definia `display:flex` depois das utilities responsivas, sobrescrevendo `md:hidden` no seletor do dashboard.
- Correção: `cf-dashboard-mobile-switch` mantém o seletor visível abaixo de 768px e o oculta a partir de 48rem. A mesma proteção foi aplicada ao componente compartilhado `DashboardLayout`.
- Impacto esperado: celular mantém a navegação por contexto; tablet exibe lista e balanço empilhados no mesmo painel; PC os exibe lado a lado. Nenhuma regra financeira, API ou dado foi alterado.
- Evidências: `tests/architecture/tablet-card-focus-icon.test.mjs` passou 11/11; `npm run test:wallet-visual-next` passou 74/74; `npm run build` passou com os avisos existentes de chunks grandes; `git diff --check` passou. Sem validação em aparelho físico; rollback removendo a classe/regra CSS.

## 01/12/2026 - Logo atual na abertura

- Pedido: atualizar a logo antiga da inicialização com a marca atual. Aceite: mesmos traçados do app-icon, sem fundo quadrado; preservar animação e URL do precache.
- Mudança: asset compartilhado `public/brand/capitalflow-mark-dark.svg`, consumido pela abertura e pelos estilos de login/cabeçalho. Teste em `tests/architecture/brand-mark.test.mjs`, ligado ao comando de arquitetura. Ambos os changelogs atualizados.
- Evidências: build aprovado (aviso de chunks grandes); arquitetura aprovada; wallet-visual-next 74/74; teste da marca 1/1; diff --check limpo. O gate `npm run test:quality` terminou vermelho por falhas preexistentes do inventário de datas (`utils/loanFilterResolver.ts`, `features/portal/mappers/portalDebtRules.ts`, `components/cards/components/InstallmentGrid.tsx`, `components/cards/hooks/useLoanCardComputed.ts`, `ai/tools/read/tools.ts` e funções Supabase), sem relação com a marca. A primeira execução também teve uma falha de precache causada por dois builds concorrentes; a execução sequencial confirmou o bloqueio real no teste de datas.
- Revisão independente: McClintock encontrou acentos corrompidos e risco de cache com query; ambos corrigidos e reconferidos.
- Estado: alteração local, sem commit/push/deploy/APK nesta entrega. Sem validação visual em navegador ou aparelho. Rollback: restaurar o SVG anterior; não há efeito financeiro.

## 30/11/2026 — Sincronização da Carteira e confirmação de reajustes

- 03/12: Integração com Claude e ChatGPT (código pronto, DESLIGADO por `CHAT_INTEGRATION_ENABLED = false`): migration `20261203000100` (links pessoais com hash, auditoria, aprovações, ferramentas da Carteira; limites de 60/min e 200 lançamentos/dia), função de borda `capitalflow-mcp` (MCP e OpenAPI) e tela Carteira → Integrações (entrada em Perfil → Interface). Dinheiro (pagar fatura, transferir, pagar conta) só após aprovação no app. Testes: 9 de protocolo/contrato e 17 cenários em PostgreSQL local. Migration aplicada e registrada em produção em 03/12; a função `capitalflow-mcp` ainda não foi publicada (publicação negada pelo sistema de permissões). Regra travada em teste: o chat só age sobre o usuário dono do link. Ver `docs/INTEGRACAO_CHAT.md`.

- 01/12: Vistoria de ícones com dados reais (somente leitura): lista "Próximos compromissos" da visão geral passou a usar o ícone do serviço/credor (antes mostrava a inicial, ex.: I e M para I_mais e Microsoft); categorias "Movimentação interna de Capital", "Auditoria", "Outras receitas", "Despesas" e "Recebimento" ganharam ícone próprio; "UberRides" passa a ser reconhecido; ícones genéricos dos cabeçalhos de Nova despesa recorrente, Receita fixa, Novo compromisso, Nova conta a pagar, Novo cartão e Recebimento trocados pelos do app. Verificação: build, tsc, lint, test:quality/wallet/architecture/wallet-visual-next/financial/i18n/ui-copy e carga do app compilado em navegador de teste sem erros. Pendências conhecidas: diálogos nativos (confirm/alert) no formulário de contrato; restos do vínculo conta↔fonte (WalletCapitalLinks, aviso em QuickIncomeModal, selo em AccountDetailsPage); ícones genéricos em ModalGroups, convite de pagamento, LoanForm e checkout; descrições de compras de cartão sem ícone de serviço.

- 01/12: Seleção vertical de cartões: a pilha passou a ficar acima do cabeçalho (z-[2500]) e a rolar até o topo (container com `my-auto` no lugar de `justify-center`, que cortava o início da lista); arrastar a lista para cima deixou de fechar a seleção (fecha ao tocar fora ou com Esc). Conferido em navegador de teste com 12 cartões; não verificado em aparelho.

- 01/12: Ícones: bancos BV e BMG (logotipos do pacote logos-bancos-br, MIT) e ícones de serviços nas contas a pagar e nas recorrências, pelo nome do credor ou da despesa (empresa): Netflix, Spotify, YouTube, HBO Max, Apple TV/Music, Paramount+, Crunchyroll, Deezer, Tidal, Google, Apple, iCloud, Dropbox, GitHub, Notion, Claude, WhatsApp, Telegram, PlayStation, Steam, Uber, iFood, Vivo e outros (marcas do simple-icons, CC0) e Microsoft/Xbox desenhado no app; Disney+, Prime Video, Amazon, Globoplay, Claro, TIM, Oi e I_mais usam etiqueta com iniciais por não haver marca vetorial livre; correspondência só por palavras inteiras. Código: `utils/serviceLogoRegistry.ts`, `components/wallet/ServiceLogo.tsx`, `assets/serviceLogoAssets.ts`, `assets/bankLogoAssetsC.ts`.

- Ajuste de saldo: leitura autenticada antes da RPC, reutilização de request_id enquanto a solicitação permanecer na tela, confirmação por consulta após falha/timeout; a gravação confirmada não espera refresh global. Atualiza a tela com saldo lido do servidor e notifica a Carteira.
- Sincronização global preserva o perfil já carregado se falhar temporariamente a conexão; erros de autenticação explícitos permanecem no tratamento de erro.
- Cache em memória descarta respostas substituídas; persistência no IndexedDB usa transação única e verifica geração. Pré-carregamento coalescido; telas ignoram respostas fora de ordem. Atualizações forçadas online não usam cópia offline como sucesso silencioso.
- Commits: `39272c60`, `ffd22866`, `dd5a62a1`, `f819237e`, `55f11352`, `0d8c8b70`, `6fe30478`, `c2817de2`, `a8bca6a9`. Testes de regressão adicionados, execução integral não comprovada; revisão independente, publicação web e APK pendentes de verificação. O ambiente não conseguiu clonar o GitHub (DNS indisponível); o conector não retornou status de CI.
- Limitações: request_id pendente vive na instância da tela; leitura prévia não garante ajuste absoluto atômico sob escrita simultânea em outro dispositivo. Nenhuma alteração no banco. Rollback por reversão dos commits funcionais e de registro.

## 30/11/2026 — Correção crítica da emissão atômica (create_contract_atomic_v1)

- 30/11: Teclado (correção do sintoma real: a folha/formulário sobe e some da visão ao abrir o teclado): `interactive-widget=resizes-content` no viewport; janelas e folhas passam a seguir a área visível (variáveis `--cf-vv-top`/`--cf-vv-height` e `data-keyboard-open`, em `utils/keyboardAwareFocus.ts` e `index.css`); a folha Editar lançamento rola por dentro (`max-h-full overflow-y-auto`). Não verificado em aparelho.

- 30/11: Teclado nos formulários: (1) Android — com o teclado aberto o recuo inferior da barra de navegação sai (`MainActivity`), eliminando a faixa vazia entre o formulário e o teclado (exige novo APK); (2) em todo o app, o campo que recebe foco é levado ao centro da área visível depois que o teclado abre (`utils/keyboardAwareFocus.ts`, instalado em `main.tsx`). Não verificado em aparelho.

- 30/11: Português do Brasil e dados órfãos: (1) migration `20261130000500` (aplicada e registrada em produção) troca a observação automática "Imported from PDF (installments…)" por "Importado do PDF (parcelas… a …)", traduz as mensagens de erro da importação de fatura de cartão e converte as observações já gravadas; (2) a tela da conta não mostra mais "Fonte Capital indisponível" quando a fonte foi arquivada ou não existe, e o seletor de origem do contrato não trata conta ligada a fonte arquivada como espelhada; (3) ícones próprios para Salário, Pensão, Investimentos, Reserva, Cartão de crédito, Saldo inicial, Transferência interna e Pagamento de contrato (antes etiqueta genérica); ícone genérico do cabeçalho de Editar cartão trocado. Pendentes em inglês no banco (fora da importação): mensagens de erro de `support_ticket_close/reopen`, `rpc_adjust_balances`, `campaign_add_message` e `create_sign_token`.

- 30/11: Carteira, Transferir / Movimentar: ícones genéricos trocados pelos do app (transferir, PIX, cartão/fatura com o logo do banco, seletores com ícone de banco), botão Confirmar sem o ícone de prédio, textos de apoio neutros e sem jargão, espaçamento entre abas e aviso. Confirmar continua à direita (regra do dono).

- 30/11: Despesas recorrentes: gerenciar pelo botão de engrenagem da recorrência (editar valor/dia/credor/origem com efeito nos vencimentos futuros sem pagamento; pausar; encerrar serviço com último mês; arquivar; excluir sem pagamentos; remover um vencimento). Migration `20261130000400` (colunas `end_month`/`archived_at` e 5 funções; geração respeita encerramento e arquivamento) aplicada e registrada em produção; testada em PostgreSQL local (`tests/db/recurring/test_recurring_management.py`, 10 cenários). Vencimento 06/11 da Internet (I_mais) cancelado em produção por pedido do dono. Radar de 10 dias: a lista de contas mostra vencidas e as que vencem em até 10 dias, com os meses à frente recolhidos em "Próximos vencimentos"; aviso no celular quando a conta entra no radar (10 dias antes) e no dia, e lembrete na visão geral.

- 30/11: Despesas recorrentes: ao cadastrar com um dia de vencimento que já passou neste mês, o formulário pergunta se a recorrência começa no próximo mês (padrão) ou se lança também o vencimento deste mês em atraso; antes sempre começava no mês atual e gerava o vencimento passado. Sem migration (start_month já era aceito).

- 30/11: Carteira, visão geral: o cartão Contas passa a mostrar as 4 contas de maior saldo (antes cortava as 4 primeiras e só depois ordenava, deixando contas com saldo de fora e contas zeradas na frente).

- 30/11: Flux (assistente) desativado por decisão do dono até responder com precisão: `FLUX_ASSISTANT_ENABLED = false` em `src/constants/featureFlags.ts` impede a montagem do `MasterMascot` no `AppShell` (botão, balões e conversa). Nenhum código do Flux foi removido; para religar, trocar a chave para `true`.

- 30/11: Carteira (celular): arrastar o cartão da frente para baixo abre a seleção rápida com os cartões reais empilhados na vertical, no estilo da carteira do celular (cor e logo de cada cartão, faixa de cima visível); um toque traz o cartão para a frente. O arrasto para o lado continua. Sem texto explicativo; teclado: seta para baixo. O cartão passou a `touch-none` para receber o gesto vertical.

- 30/11: Carteira: seletor de categorias de despesa ampliado de 11 para 33 opções (Supermercado, Combustível, Farmácia, Vestuário, Beleza, Viagem, Pets, Filhos, Presentes, Academia, Internet e telefone, Energia, Água, Impostos e taxas, Seguros, Jogos, Bar e bebidas, Estacionamento, Reformas, Móveis, Doações, Trabalho) e 11 novos grupos de ícones por palavra-chave; categorias já salvas não mudam.

- 30/11: Carteira: o canal em tempo real (14 tabelas) é fechado após 60 s com o app em segundo plano e reaberto ao voltar, com nova leitura dos dados; reduz o vai-e-vem de assinaturas no Supabase Realtime.

- 30/11: Importação de fatura Itaú em PDF: leitura só da coluna de lançamentos (os quadros de limite/encargos ao lado encerravam o histórico antes da 1ª compra e a leitura retornava 0 compras), parcelas futuras e página de simulação deixam de entrar, ano da compra segue o vencimento em listas crescentes e o marcador `Total …` passou a encerrar o histórico (regex `totais?` não casava `total`). Teste: `tests/wallet/wallet-statement-itau-layout.test.ts` (dados fictícios).

- 30/11: Seletor de origem do Novo Contrato: conta/cartão sem rótulo ganham nome de reserva e fontes que apenas espelham uma conta/cartão já selecionável deixam de repetir no grupo "vínculo anterior". Não verificado visualmente com dados reais.

- **Falha:** toda emissão de contrato pelo app falhava com violação de `NOT NULL` em `portal_view_count` (também `portal_view_limit`, `capital_only_recovery`): `jsonb_populate_record` não aplica `DEFAULT`. O app não tem alternativa quando a RPC falha. Produção tinha 0 registros em `contract_creation_requests` e nenhum contrato novo após a publicação.
- **Correção aplicada em produção:** migration `20261130000050` (somente `create or replace function`, três chaves com os padrões da tabela), registrada em `schema_migrations`; grants conferidos.
- **Evidência:** PostgreSQL local com o esquema clonado de produção (sem dados): falha reproduzida e corrigida. Teste direto em produção bloqueado pelo ambiente; não afirmado.
- **Limitação:** a v1 nunca havia emitido um contrato em produção; outros defeitos latentes do mesmo fluxo só aparecem em uso real. Rollback: reaplicar a definição anterior (reintroduz a falha).

## 30/11/2026 — Independência Carteira × Fontes: emissão direta por conta, cartão, fonte e Capital padrão

- **Pedido:** desvincular de fato Minha Carteira e Fontes; contas e cartões financiam contratos sem fonte intermediária.
- **Banco aplicado e registrado:** `20261130000050` (correção da v1: `NOT NULL` com `jsonb_populate_record`), `…0100` (`create_contract_atomic_v2`), `…0200` (exclusão pela origem real), `…0300` (materialização preguiçosa do Capital padrão + 10 motores). Conferido: 16 funções em produção idênticas às testadas; `anon` negado; nenhum contrato histórico alterado.
- **Prova:** `tests/db/direct-origin/` — 13 grupos em PostgreSQL local com o esquema clonado de produção, 3 execuções seguidas (conta, conta negativa, cartão 800+40 em 3x, cartão negativo, fonte, Capital padrão, recebimento em conta, aporte, estornos, idempotência, concorrência real, rollback forçado, isolamento, legado, validações).
- **Revisão independente:** reprovou na 1ª rodada (reembolso duplicado na exclusão após o 1º recebimento); corrigido junto com ordem de locks, autorização do auxiliar, regra do cartão parcial e validações; demais pontos aceitos ou registrados abaixo.
- **Pendências reais:** crédito direto na conta sem passagem pelo Capital padrão; redução de capital e aporte legado para contrato de origem direta; estorno que recusa devolver principal sem saldo na fonte; indicadores por origem (`funding_origin_*`); desvincular os mecanismos legados (`capital_source_id`, referências); teste de interface ponta a ponta e em aparelho.
- **Rollback:** `git revert` do cliente; funções anteriores no histórico das migrations.

## 29/11/2026 — Correção de asserção após migração de seletor

- CI 46325165317 avançou além do teste de hash financeiro e falhou em wallet-report-access.test.mjs: a asserção esperava disabled no elemento option antigo. WalletCapitalLinks fornece disabled: !selectable ao SelectOptionList, o componente aplica disabled={disabled || option.disabled} ao botão e a validação requestLink rejeita opções não selecionáveis. A asserção passa a verificar toda essa cadeia. Não houve alteração das permissões ou da lógica de vínculo. Gates completos da árvore combinada e revisão independente não verificados.

## 29/11/2026 — Saldos reais e origem padrão na abertura de contrato (correção parcial)

- O seletor consulta o catálogo de origens autorizado por perfil, apresenta contas e cartões reais, inclusive saldos negativos e recursos sem vínculo, sem classificar fontes BANK como contas. Saldo ausente fica indisponível; cada recurso conserva sua identidade. Fontes históricas e emissão pelo cartão anteriormente vinculado permanecem disponíveis pelo fluxo já existente.
- Novo contrato começa no Capital padrão, não na primeira fonte cadastrada; atualização de fontes não reinicia o formulário. A emissão direta de conta/cartão ainda exige RPC transacional de criação e integração de recebimentos/estornos: não habilitada nesta correção. Não substituir o ID de um recurso pelo ID de uma fonte arbitrária. Nenhuma RPC, RLS, saldo ou histórico alterado.
- Testes estruturais focados realizados; Quality Gates completo, revisão independente e teste em dispositivo físico ainda pendentes. Rollback por git revert; sem rollback de dados necessário.

## Estado atual e migrations pendentes no Supabase remoto

- **Migrations candidatas no repositório (NÃO aplicadas no Supabase remoto até autorização/revisão):**
  1. `supabase/migrations/20261123103500_wallet_bank_facts_realtime_publication.sql` (publicação Realtime de fatos bancários dos cartões)
  2. `supabase/migrations/20261129043000_wallet_capital_advance_v1_card_options.sql` (fonte do SQL aplicado remotamente em `20261129183842`; opções estendidas de Novo Aporte e origens diretas)
  3. `supabase/migrations/20261129191500_skip_paid_invoice_close_reminders.sql` (filtra `kind='CLOSE'` por `wallet_effective_cycle_amount <= 0` em `sync_wallet_notification_lifecycle` e `wallet_invoice_push_reminders`)
  3. `supabase/migrations/20261129184500_allow_negative_card_availability.sql` (fonte do SQL aplicado remotamente em `allow_negative_card_availability`)
- **Migrations aplicadas no remoto em 29/11/2026:**
  - `allow_negative_capital_source_wallet_transfer` (20261129180217)
  - `contract_creation_atomic_v1_default_capital` (20261129182050)
- **Regra entre agentes:** consultar `CLAUDE.md` → `AGENTS.md`. Para trabalho paralelo, usar `git worktree` em pasta/branch separada; nunca misturar arquivos não commitados de outra sessão na `main`.

---
> Blocos de 29/11/2026 sobre o hook pre-commit, conversão de seletores, Novo Aporte, separação de modalidades e redução de tráfego foram arquivados em `docs/archive/CARTEIRA_CONTINUIDADE_HISTORICO_2026_11_29.md` para manter este arquivo abaixo de 400 linhas.
