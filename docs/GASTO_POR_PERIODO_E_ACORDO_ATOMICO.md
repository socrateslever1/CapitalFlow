# Gasto por período e acordo atômico (20/12/2026)

## Gasto por período

Filtro Hoje / 7 / 15 / 30 dias / Mês na seção inicial da Carteira (tudo), dentro de
cada conta e de cada cartão (`WalletSpendingPeriodCard` +
`features/wallet/domain/walletSpendingPeriod.ts`, somente leitura).

- Janelas corridas inclusivas terminando hoje em America/Manaus
  (Hoje = 1 dia; Semana = últimos 7 dias). Futuro não entra.
- Gasto = despesa efetivada na data do lançamento: compra no cartão pelo valor
  total na data da compra (parcelada entra inteira ao ser feita), despesa paga
  direto da conta, operação `EXPENSE`, `PAYMENT` de "Contas a pagar" (dívida
  paga) e `EXTERNAL_TRANSFER` (PIX/TED a terceiro), não anulados.
- Nunca gasto novo: transferência entre contas próprias, pagamento de fatura
  (a compra já contou no cartão), cofrinho, empréstimo concedido, capital,
  receita, pendente/agendado, cancelado/estornado, fatura consolidada/crédito.

## Acordo atômico

`create_agreement_atomic_v2` (migration
`20261220020000_agreement_atomic_v2.sql`): uma RPC transacional e idempotente
por `p_request_id` faz cancelar acordo anterior, criar acordo + parcelas,
contrato `EM_ACORDO`, congelar parcelas abertas, marcar contratos legados da
unificação e gravar o ledger. Retry com o mesmo request devolve o mesmo acordo
sem duplicar nada; request reutilizado para outro contrato/perfil é erro.

Entrada (`down_payment > 0`): exige a conta escolhida no modal e credita essa
conta na mesma transação (conta espelhada move a fonte junto). Auditoria
capital/juros separada: a entrada abate primeiro juros/encargos da base e o
resto é capital (sem juros: tudo capital), gravado em
`acordo_pagamentos.principal_amount/late_fee_amount` e em
`transacoes AGREEMENT_PAYMENT principal_delta/interest_delta`, além da
operação `RECEIPT` na conta. A RPC valida a composição contra
`principal_base`/`interest_base + late_fee_base` e que as parcelas somam o
total negociado (a entrada é à parte das parcelas).

Fallback seguro: se a RPC não existir no banco (`PGRST202`), o frontend usa o
fluxo antigo completo — nesse caso, como antes, a entrada não credita a
carteira. Qualquer outro erro da RPC aborta sem escrita parcial.

## Reflexão de gastos e regra única (21/12/2026)

A regra acima é a definição única de gasto da Carteira
(`features/wallet/domain/walletSpendingCanonical.mjs`), usada também pelo
resumo mensal por categoria e pelo painel de evolução/categorias (janela
mês-calendário, rotulada; encargos são subconjunto do total). Dentro do
cartão, Hoje/7/30 dias e Mês trazem a reflexão determinística
(`walletSpendingReflection.ts`, sem LLM): veredito de uma frase contra o
período anterior equivalente (mês = mesmos dias do mês anterior) e as 3
categorias que mais subiram em R$. 15 dias mostra só o total.
