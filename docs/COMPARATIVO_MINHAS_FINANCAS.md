# Comparativo da Carteira — CapitalFlow × Minhas Finanças 7.3.0

**Data:** 28/11/2026 · **Fonte:** lista de telas, esquema do banco local, consultas SQL e textos do aplicativo Minhas Finanças (MF) 7.3.0, comparados com o código da Carteira na `main`. Comparação por **função**; nenhum código do MF foi copiado. Sem dados reais.

Legenda: ✅ temos · 🟡 temos em parte · ❌ não temos · ⚪ não precisamos agora.
Itens marcados *(confirmar)* foram vistos só por busca no código e precisam ser conferidos antes de virar tarefa.

## 1. Contas

| Função | MF | CapitalFlow | Observação |
|---|---|---|---|
| Cadastro com banco, logo, tipo, Pix e dados bancários | ✅ | ✅ | Igual ou melhor (logos, dados do titular, Pix com QR). |
| Saldo atual × previsto até o fim do mês | ✅ | ✅ | Fase 2.3 entregue. |
| Lançamentos pendentes por conta | ✅ | ✅ | Efetivação total ou parcial. |
| Saldo inicial do mês ajustável (com observação mensal) | ✅ | 🟡 | Temos "Saldo inicial" único; falta ajustar um mês específico com motivo. |
| Ocultar conta do total / do resumo | ✅ | ❌ | Útil para conta de terceiros ou reserva. |
| Categoria de conta (ex.: investimento, reserva) com rendimento | ✅ | ❌ | MF guarda taxa de rendimento por categoria. |
| Agrupar contas | ✅ | ❌ | |
| Ordem manual e conta padrão | ✅ | 🟡 | Hoje ordenamos por maior saldo; não há ordem manual nem padrão. |
| Arquivar conta | ✅ | 🟡 | Existe arquivamento no recomeço da Carteira *(confirmar por conta)*. |
| Cheque especial por mês | ✅ | 🟡 | Temos campo informativo; não entra no disponível. |
| Diagnóstico "problemas de saldo" | ✅ | ❌ | Tela que aponta lançamentos que distorcem o saldo. |
| Vínculo com fonte de capital e contratos | ❌ | ✅ | Exclusivo do CapitalFlow. |

## 2. Cartão de crédito e faturas

| Função | MF | CapitalFlow | Observação |
|---|---|---|---|
| Fechamento fixo, por dia útil ou N dias antes do vencimento | ✅ | ✅ | Fase 1 entregue. |
| Mudança de ciclo vale do mês em diante | ✅ | ✅ | |
| Limite, vencimento e fechamento **diferentes num mês** | ✅ | 🟡 | Temos fechamento informado para um mês; limite por mês não. |
| Considerar compra no limite (sim/não) | ✅ | ✅ | |
| Pagamento antecipado e estorno na fatura | ✅ | ✅ | Créditos e estornos com saldo credor. |
| Reabrir fatura paga | ✅ | ✅ | |
| Ajustar valor da fatura (diferença do banco) | ✅ | ✅ | `InvoiceOverrideModal`. |
| Importar fatura em PDF (com senha), CSV, XLSX | 🟡 | ✅ | CapitalFlow vai além no PDF. |
| **Histórico de faturas** (lista de meses com total, pago, status) | ✅ | ❌ | Hoje navegamos mês a mês. |
| Anexar o PDF da fatura ao mês | ✅ | ❌ | |
| Gráfico anual por cartão e categorias por cartão | ✅ | ❌ | |
| Arquivar cartão, ordem manual, cartão padrão | ✅ | 🟡 | *(confirmar arquivamento individual)* |
| Cofre de dados do cartão e leitura por câmera | ❌ | ✅ | Exclusivo do CapitalFlow. |
| Aviso de fechamento/vencimento no celular | ✅ | ✅ | Fase 2.4 entregue. |

## 3. Lançamentos (despesas, receitas, transferências)

| Função | MF | CapitalFlow | Observação |
|---|---|---|---|
| Parcelas, parcela inicial, recorrência fixa | ✅ | ✅ | |
| Editar **só um mês** de uma fixa (valor, conta, excluir o mês) | ✅ | 🟡 | *(confirmar)*: vimos ajuste do valor do mês, não troca de conta nem exclusão do mês. |
| Efetivação automática na data | ✅ | ❌ | |
| **Subcategorias** | ✅ | ❌ | |
| **Tags** (hashtags) em lançamentos | ✅ | ❌ | |
| Dividir uma despesa entre várias categorias | ✅ | ❌ | Temos divisão no pagamento de contas a pagar, não por categoria. |
| Juros/encargos e desconto no próprio lançamento | ✅ | 🟡 | Temos nos contratos; na Carteira não. |
| **Transferência recorrente** | ✅ | ❌ | |
| Tarifa ligada à transferência (gera a despesa junto) | ✅ | ❌ | |
| Anexo de comprovante no lançamento | ✅ | 🟡 | Existe em pagamentos de contrato; na despesa da Carteira não. |
| Localização e observação | ✅ | 🟡 | Observação sim; local não. |
| **Busca global** de lançamentos | ✅ | ❌ | |
| **Alteração em lote** (categoria, conta, data) | ✅ | 🟡 | Temos exclusão em lote; não alteração. |
| Sugestões ao digitar (descrição, categoria) | ✅ | 🟡 | Sugestão de categoria por banco; não por histórico. |
| Importar OFX / CSV com modelos | ✅ | ✅ | |
| Importar por notificação do banco | ✅ | ✅ | Página de avisos do banco. |
| NFC-e por QR Code | ✅ | ❌ | |
| Lançamento por voz / foto de recibo com IA | ✅ | 🟡 | Temos leitura inteligente de extrato; não voz. |
| Exclusão definitiva com registro | ❌ | ✅ | Exclusivo do CapitalFlow. |

## 4. Gráficos e relatórios

| Função | MF | CapitalFlow | Observação |
|---|---|---|---|
| Despesas por categoria no mês | ✅ | ✅ | Rosca e anéis. |
| Saúde financeira / guia de gastos | ✅ | ✅ | |
| Receitas × despesas **ao longo do ano** | ✅ | ❌ | |
| Categorias/subcategorias ao longo do ano | ✅ | ❌ | |
| Gráfico anual de contas, cartões, encargos, investimentos | ✅ | ❌ | |
| Finanças dia a dia (gasto diário) | ✅ | ❌ | |
| **Projeção de saldo** futura em gráfico | ✅ | 🟡 | Temos o número previsto do mês, sem gráfico nem meses seguintes. |
| Relatório comparativo entre períodos | ✅ | ❌ | |
| Relatório por período livre, com filtros salvos | ✅ | ❌ | |
| Relatório com IA | ✅ | ❌ | O Auditor IA existe no Painel, não na Carteira. |
| Calendário de vencimentos | ✅ | ❌ | |

## 5. Planejamento

| Função | MF | CapitalFlow | Observação |
|---|---|---|---|
| **Orçamento por categoria** com alerta (padrão 80%) | ✅ | ❌ | Inclui meta em % da receita. |
| Orçamento de receitas | ✅ | ❌ | |
| **Metas / objetivos** com depósitos | ✅ | ❌ | CapitalFlow tem metas de capital/lucro no Perfil, não na Carteira. |
| Calculadora de investimento, conversor de moeda | ✅ | 🟡 | Temos simulador de empréstimo. |

## 6. Outras funções

| Função | MF | CapitalFlow | Precisa? |
|---|---|---|---|
| Vários perfis (ex.: pessoal e empresa) | ✅ | ❌ | Avaliar. |
| PIN de acesso | ✅ | 🟡 | Login com cofre; sem PIN do app. |
| Backup e pontos de restauração | ✅ | 🟡 | Dados na nuvem; sem ponto de restauração pelo usuário. |
| Compartilhar com família | ✅ | ❌ | Avaliar. |
| Open Finance (conexão automática com bancos) | ✅ | ❌ | ⚪ Exige agregador pago e contrato. |
| Kids / mesada | ✅ | ❌ | ⚪ Fora do público do CapitalFlow. |
| Multimoeda e modo viagem | ✅ | ❌ | ⚪ |
| Comando de voz, widgets do Android | ✅ | ❌ | ⚪ Baixa prioridade. |
| Agente de IA externo (MCP) | ✅ | 🟡 | Temos ferramentas n8n/Flux internas. |

## 7. O que precisamos — prioridades sugeridas

**Prioridade 1 (maior ganho no uso diário):**
1. Orçamento por categoria com alerta.
2. Histórico de faturas por cartão (lista de meses, total, pago, aberto).
3. Busca global e alteração em lote (categoria, conta, data).
4. Receitas × despesas e categorias ao longo do ano (gráficos anuais).
5. Transferência recorrente e tarifa junto da transferência.

**Prioridade 2:**
6. Projeção de saldo dos próximos meses em gráfico.
7. Subcategorias e tags.
8. Editar só um mês de uma fixa (conta, valor, excluir o mês) — conferir o que já existe.
9. Ocultar conta do total e ordem manual de contas/cartões.
10. Metas com depósitos.
11. Calendário de vencimentos.

**Prioridade 3:**
12. Anexar comprovante e PDF da fatura.
13. Dividir despesa entre categorias.
14. Relatórios por período com filtros salvos e comparativo.
15. NFC-e por QR Code.
16. Diagnóstico de problemas de saldo.

Qualquer item que mexa em saldo, fatura ou banco segue `docs/AGENT_EXECUTION_CONTRACT.md`: uma RPC transacional e idempotente, autorização expressa e testes financeiros antes de ir para produção.
