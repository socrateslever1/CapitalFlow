# Inventário do preview e da integração

Data da verificação: 28/11/2026.

## Linha de base

- Branch atual: `main`.
- `HEAD` local e `origin/main`: `055e417` (`feat(contratos): formulário de contrato com ícones próprios e seletor padrão`).
- Ancestral imediato: `d5ffbfa` (`Ajustar contrato: aumento de capital como aporte com origem e custo do cartão`).
- A `main` também contém `a770edc`, que integrou o fluxo de aporte roteado para contas, cartões e fontes.
- O commit `b1b09e4` citado no relatório foi recuperado em `FETCH_HEAD` para inspeção. Ele é filho direto de `d5ffbfa`, contém 9 arquivos e trata Realtime/revalidação/testes determinísticos; não é um commit de construção do fluxo de aporte.

## Alterações locais preservadas

O worktree não está limpo. Há uma alteração não commitada do usuário em:

- `components/forms/LoanFormClientSection.tsx` — 107 inserções e 61 remoções.

Essa alteração não foi editada, descartada ou incluída em qualquer integração. Ela deve ser comparada com o preview antes de testes que possam depender da tela do contrato.

O plano também referencia mudanças previamente observadas em `LoanFormFinancialSection.tsx` e `LoanFormFinancialSection.preview.tsx`; elas não estão mais presentes no status desta verificação. Não foi feita ação para recuperá-las ou removê-las.

## Refs candidatas

Não existe branch remoto com nome explícito `preview`, `prev` ou `staging`.

| Ref | Base comum | Commits além de `origin/main` | Commits atrás de `origin/main` | Leitura |
|---|---:|---:|---:|---|
| `origin/integration/wallet-agent-changes` | `27f6008` | 9 | 9 | Candidato mais provável para integração antiga da Carteira; contém fatura por data da compra, categorias, importação e correções de parcelas. Não fazer merge integral. |
| `origin/feature/wallet-v7-atomic-release` | `ca4d338` | 1 | 1 | Branch antiga de V7; requer comparação pontual. |
| `origin/feature/wallet-overview-consolidated` | `4c3f131` | 1 | 1 | Branch antiga de Visão geral; requer comparação pontual. |
| `origin/test/real-concurrency-e2e` | `e8afe2f` | 1 | 1 | Candidato para recuperar testes de concorrência, não para integrar produto sem revisão. |
| `origin/claude/brave-gauss-omjewc` | `97af061` | 1 | 1 | Ajustes de testes e gate; comparar sem trazer alterações obsoletas. |

## Commits relevantes do candidato `integration/wallet-agent-changes`

`origin/main..origin/integration/wallet-agent-changes` contém:

1. `6cfdc3c` — fatura pela data da compra, fatura atual, previsão e disponível do cartão.
2. `c43f352` — ícones de categoria e anel medidor.
3. `4c071f2` — classificação de encargos, impostos e assinaturas na importação.
4. `cc3abc5` — edição de lançamento sem recriar/renumerar parcelas.
5. `bb6a5cb` — ícones na Visão geral e gastos pagos pela conta.
6. `cb1a112` — “Outros” por último no seletor de categoria.
7. `12df0da` — merge de ícones de categoria.
8. `4040a8a` — consolidação de correções de fatura, categoria e interface.
9. `282f8a8` — registro de integração e verificação.

## Matriz inicial de integração

| Tema | Evidência encontrada | Decisão inicial | Teste/aceite |
|---|---|---|---|
| Aporte | `a770edc` e `d5ffbfa` já estão na `main`; o relatório cita um patch não localizável | Comparar o formulário local e o preview antes de concluir que falta código | origem conta/cartão/fonte, custo, limite, vínculo, estorno e idempotência |
| Realtime recuperado | `b1b09e4` adiciona `personal_wallet_card_invoice_facts` ao Realtime, refresh em foco/rede/visibilidade, cleanup e `financial-fuzz` | Portar seletivamente após os gates; a migration continua não aplicada | listener único, reconexão, projeção canônica e 50 mil cenários determinísticos |
| Atomicidade de contrato | `services/contracts.service.ts` ainda encadeia gravações | Tratar como bloqueio crítico, sem corrigir nesta tarefa | rollback integral e replay por `request_id` |
| Limite bancário | há commits de projeção e referência em refs antigas; a coluna `available_observed_at` não aparece no código local | confirmar schema remoto e portar somente a lacuna | referência, disponível bancário e estimado consistentes |
| Realtime | migration de Realtime não lista fatos de fatura | confirmar tabela canônica e listener atual | reconexão, cleanup e eventos duplicados |
| UI do contrato | alteração local não commitada em `LoanFormClientSection.tsx` | preservar e incluir na revisão do preview | render mobile/desktop, foco e estados de erro |
| Concorrência | `origin/test/real-concurrency-e2e` contém suíte própria | recuperar testes seletivamente | concorrência real, retry, lock e isolamento |
| Acesso Master | documentação/migration atual divergem da afirmação do relatório | decisão do proprietário antes de alterar RLS | usuário comum, Master e proprietário diferente |

## Decisões de segurança

- Nenhum merge foi feito.
- Nenhuma migration, RPC ou dado de produção foi alterado.
- Nenhuma alteração local do usuário foi descartada.
- A integração do candidato deve ser seletiva, por arquivo/comportamento, depois da comparação com `main`.

## Próximo passo

Comparar o candidato `origin/integration/wallet-agent-changes` e os commits de projeção/concorrência contra o código atual, iniciando pelo fluxo de aporte e pelas alterações locais do formulário. A Tarefa 2 só deve começar depois dessa comparação; a política de acesso Master continua pendente de decisão explícita.
