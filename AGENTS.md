# CapitalFlow — instruções de continuidade para agentes (Codex, Claude, ChatGPT)

## Contrato operacional obrigatório
- Para qualquer tarefa, usar a skill `.agents/skills/capitalflow-execution-safety/SKILL.md` e seguir `docs/AGENT_EXECUTION_CONTRACT.md`.
- Antes da implementação: preservar o pedido original, delimitar escopo/finalidade e transformar o resultado desejado em critérios de aceite testáveis.
- Depois: revisar diffs por agente/revisor independente, registrar evidências de testes reais e riscos de rollback no PR ou, em commit direto, na mensagem do commit e em `docs/CARTEIRA_CONTINUIDADE.md`. Não inventar aprovação.
- **PR único por ciclo:** antes de aceitar/iniciar nova implementação, consultar o PR ativo, `main`, o checklist e as pendências da continuidade. Havendo ciclo não entregue, não abrir outro PR nem abandonar tarefas anteriores: registrar novos pedidos no mesmo checklist; executar primeiro a correção em andamento e somente depois as complementares autorizadas, no mesmo PR. Sincronizar com `main`, preservar alterações já publicadas e não mesclar branches obsoletas indiscriminadamente. Ciclo só termina com todos os critérios satisfeitos, revisão independente, gates aprovados, migration Supabase aplicada e verificada quando necessária, merge na `main`, deploy oficial verificado e APK assinado/publicado quando aplicável. Se bloqueado, informar causa e manter o ciclo aberto; exceção apenas por autorização expressa do proprietário.
- Todo PR deve passar pelo gate `agent-execution-contract`; este gate não substitui branch protection e revisão externa.
- Operação financeira com várias escritas é sempre uma única RPC transacional e idempotente; nunca uma sequência de chamadas no cliente.
- Repositório público: nunca colocar dados reais (valores, nomes, faturas, identificadores) em código, testes, docs ou commits.
- Alterações contábeis e históricas só mediante autorização expressa, com isolamento por perfil e idempotência.

## Antes de modificar
1. Consulte `PRODUCT.md`, `DESIGN.md`, `docs/CARTEIRA_CONTINUIDADE.md` e o código atual na `main`. Não trabalhe a partir da memória do chat.
2. Determine o escopo exato, os testes relacionados e os contratos afetados. Reutilize componentes compartilhados; preserve recursos existentes.
3. Para interface da Carteira, consulte `.agents/skills/impeccable/SKILL.md` e `.agents/skills/capitalflow-wallet-ux/SKILL.md`. Para ciclo de fatura, limite e novas ferramentas da Carteira, siga `docs/PLANO_CARTEIRA_PARIDADE.md`.
4. **Isolamento entre agentes:** nunca editar em paralelo na mesma pasta (`main`) quando houver arquivos sujos de outra sessão; para trabalho paralelo, usar `git worktree` em branch própria e fazer merge somente após os gates.
5. **Compatibilidade banco ↔ frontend:** nunca publicar frontend exigindo parâmetro/RPC novo sem aplicar a migration ou manter o fluxo padrão funcional na assinatura remota atual (ver topo de `docs/CARTEIRA_CONTINUIDADE.md`).
6. **Padrão no código, não só em texto:** toda correção de padrão visual ou de fluxo (ex.: separação de Contas/Cartões/Fontes, feedback em modais) deve ficar travada em componente compartilhado e teste de arquitetura (`tests/architecture/`).
7. **Paridade Web ↔ Mobile obrigatória:** toda alteração de interface, layout, altura ou rolagem feita na versão web/desktop deve ser verificada e ajustada para não quebrar no mobile/APK (evitando scroll aninhado acidental, altura travada, corte de tela ou espaço vazio excessivo) e vice-versa; isolar ajustes específicos por breakpoint (`lg:` / `< lg`) e travar em teste de arquitetura.
8. **Ações compactas sem texto vazado:** botões de ação em cards estreitos devem usar o componente compartilhado, ocupar a largura da célula com `w-full min-w-0`, organizar somente a quantidade real de ações e proteger os rótulos com `truncate`/adaptação responsiva. É proibido usar uma grade fixa maior que a quantidade de ações ou deixar texto escapar do botão; o teste de arquitetura correspondente deve permanecer atualizado.

## Proteção financeira
- Não modifique RPCs, Supabase migrations, ledger, regras de fatura, liquidação, pagamento, estorno ou RLS sem pedido explícito.
- Nunca confunda saldo de conta com limite de crédito, compra registrada com parcela vencida, ou projeção com saldo efetivo.
- Preserve idempotência, centavos, integridade dos dados, isolamento por usuário e rotas mobile/desktop.
- Não armazene CVC/CVV em claro nem criptografado. Uma mudança envolvendo dados completos do cartão precisa de auditoria específica de segurança.

## Implementação
- Mantenha mudanças pequenas, reversíveis e no domínio correto, sem rewrites desnecessários.
- Não remova testes, workflows ou funcionalidades para obter compilação verde.
- Verifique mudanças anteriores com `git diff` e testes de arquitetura/financeiros/UX pertinentes.
- Qualquer painel financeiro assistivo deve ser READ_ONLY, com legenda clara sobre origem, intervalo e precisão dos valores.

## Registro obrigatório de mudanças
- Toda alteração integrada que afete comportamento, interface, API, Android, Supabase ou regras de domínio deve atualizar **os dois registros no mesmo commit**: `CHANGELOG.md` (técnico, com referências e estados verificados) e `src/constants/changelog.ts` (resumo legível em Perfil → Atualizações).
- Entradas novas no topo, por data, classificadas como novidade, melhoria ou correção. Não expor dados financeiros, nomes ou identificadores de clientes.
- Não tratar commit, build debug ou CI verde como nova versão numerada ou APK assinado; versão só muda quando o processo de versionamento/publicação correspondente for executado.
- `docs/CARTEIRA_CONTINUIDADE.md` é histórico técnico complementar: **não substitui** os dois logs. Atualizações apenas de testes/documentação podem ser agrupadas ao registro funcional associado.
- Se uma alteração ficar sem registro, regularizar retrospectivamente indicando os commits comprovados, sem inventar evidência de testes.

## Mapa do código (Graphify, opcional)
- O grafo fica em `graphify-out/` (ignorado pelo Git, local a cada máquina/sessão). Para gerar: `uv tool install "graphifyy[sql]"` e, na raiz, `graphify extract . --code-only` (local, sem chave de API). Atualizar: `graphify update .`.
- Consultar antes de alterar código compartilhado: `graphify explain "NomeDoComponente"` (quem usa e quais testes dependem) e `graphify path "A" "B"`. Opcional: `GRAPHIFY_QUERY_LOG_DISABLE=1`.
- Não rodar `graphify install`/`graphify hook install` sem alinhar com o dono (alteram configurações e hooks). Não commitar `graphify-out/`. O grafo orienta a busca; a fonte da verdade continua sendo o código e os testes.

## Entrega
- Antes do merge, executar `npm run test:quality`, `npm run test:wallet-visual-next` e testes relevantes.
- Falhas de segurança/dependências são reportadas; não declarar todos os gates aprovados se o Quality Gates estiver vermelho.
- Versão Android: conferir assinatura release, pacote, versão monotônica, commit exato e asset publicado. Build local/debug não comprova release.
- Atualizar `docs/CARTEIRA_CONTINUIDADE.md` com mudanças, commit, testes, limitações e pendências. Nunca afirmar validação visual em celular físico quando não ocorreu.
