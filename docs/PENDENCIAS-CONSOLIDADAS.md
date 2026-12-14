# Pedidos reais do Sócrates — verificados nas conversas do ChatGPT (14/12/2026)

Correção da lista anterior: aquela misturava sugestões do assistente com pedidos dele.
Esta lista contém só o que ele pediu, com as palavras dele. Entrega só conta publicada E validada no aparelho.

## Regras que ele deu
- "Corrija sem quebrar o sistema" / "Trabalhe nisso sem quebrar o sistema"
- "Não execute merge, deploy ou mudanças no banco de produção sem autorização" (out/2026; depois ele passou a pedir merge na main explicitamente)
- Consolidar/unificar: "consolide tudo", "multiplos comits cada uma mod diferente nao unifica", "Verifique as comit espalhadas", "Veja os comits do capitalflow, o que esta no maian e o que esta fora"
- "Então reauna todas mundancas, verifique a integridade, a arquitetura, a engenharia se esta tudo ok" (07/12)
- "Então não deixe regredir" (07/12) — origem do laboratório de regressão
- Finalizar pendências e colocar na main + APK: repetido em 11, 12, 13 e 14/12 ("Finaliza as pendências de implementação", "Realiza a finalização das pendências... e coloca no main", "resolva essas pendências aí e coloca publicação no ar", "não esquece que tem que colocar isso também no Supabase")
- "Liste todos os pedidos que ja pedi e não foi antendido" (06/12)

## Correções e funções pedidas por ele
- Compromissos/faturas confusos: "extremamente confunso. Muita informacao"; fatura mês 10 paga mês 11
- Editar compromissos/dívidas e opções com ícones, sem fugir do padrão: "Nao vou conseguir mesmo editar isso? Vao ficar diferentes mesmo?", "Essas opções estao feias, de verdade, sem ícones", "Lembre que nao pode fugir muito do padrão"
- Instalação em outro celular e em rede diferente: "corrija a instalação do capitalflow que nao esta instalando em outro celular"
- Recebimentos: "O que combinamos", "Pra onde foi a outra parte", "Analise onde esta o pagamento recebido … foi pra onde?"
- Página do CapitalFlow no GitHub, com telas de verdade: "crie uma pagina no github", "faltou mais detalhes, mais telas de verdade, ficou genérico"
- Descrição empresarial do CapitalFlow para WhatsApp (08/12)
- "Configura o mcp" (12/12)
- Aparência sem slop, padrão visual estabelecido, alinhamento, textos explicativos removidos, botão voltar no padrão e do lado certo
- Atualização: "Não esta compilando a atualização"; remover buscador de atualização, "deixa atualização notificar naturalmente"
- Ao receber parcela: "cade o seletor de fonte ou conta?"
- Simulador: fontes bancárias/cartão/conta na simulação; zero que não apaga e campo que começa em zero em vez de vazio; porcentagem sem contar juros além de 30 dias; varredura completa do módulo atrás de erros
- Botões do CapitalFlow corrigidos junto com o ajuste do SimpleCapital (dívida legada quitada/juntada), mobile e web, sem quebrar o resto
- Auditoria de refatoração de arquivos com muitas funções (aceitou plano em etapas)
- "corrija o adicionar WhatsApp, não está funcionando. E a mudança no fab esta feia" (12/12)
- Identidade visual nova com a geometria exata da marca; merge na main incluindo a identidade
- FAB restaurado: "um FAB q fecha total e fica so um + para reabrir. Resteire full esse fab"
- Efeito na abertura do app; depois: remover/refazer a abertura ("alguem pediu a abertura?")
- Fundo preto dos ícones corrigido (fazia par com o fundo da página)
- Portal do cliente mostrando os contratos, não um valor só; parcelas associadas ao contrato certo
- Tela de condição de recebimento provando que mudou; Quality Gates resolvido e integração na main
- Padronização dos cabeçalhos das janelas suspensas e aviso antes de sair na web mobile — "Nada do que foi pedido foi aplicado" (14/12 1h01, ainda pendente segundo ele)

## Aceitou sugestão do assistente (não partiu dele)
- Não remover a Fonte de Capital: "Melhor deixar então"
- Embutir correções futuras nas PRs citadas pelo agente (#147/#156): "Ok, fica de olho, quando entrar as correções novas, vc ja embute essas"
- Modernização visual proposta em 07/12: "Implementa" / "Perfeiro. Implementa tudo"
- Ideias de plugin/conexão: "Me de idias, cuida" — a proposta "CapitalFlow Connect" foi do assistente

## Não é pedido dele (não cobrar como pedido)
- Reunir tudo na PR #147: não encontrado nas conversas; a #147 foi criada pelo assistente após "Corrija sem quebrar o sistema" (03/12)
- Congelamento de função nova: decisão registrada com a Maitê em 07/12, não ordem no ChatGPT
- InfinitePay individual/fallback, CRM, régua de cobrança, FCM, cache criptografado, QR Code, homologação completa: levantamento/sugestão do assistente, sem pedido dele localizado

## Especificação dele (14/12/2026, com prints)
- Padronização dos cabeçalhos das janelas, com ícone redondo com animação ao abrir.
- Janelas das subpáginas em janela suspensa (flutuante), não tela cheia.
- Aviso antes de sair na web mobile (pedido de 14/12 1h01, ainda não aplicado segundo ele).
- Nos prints de 14/12 os cabeçalhos estão inconsistentes: "Condição de recebimento", "Ajustar Contrato" e "Novo Aporte" têm caixa de ícone; "Registrar recebimento", "Mensagens do contrato", "Notas" e "Renegociar dívida" não têm ícone. Rodapés também variam: CANCELAR em largura total, "Fechar" em texto, botões duplos em Notas.

## Atualização 14/12/2026
- [x] Cabeçalhos padronizados (ícone redondo animado) e janelas suspensas: PR #176 mergeada na main (967ae1ea), CI verde, validado pelo Sócrates no aparelho ("Ficou bom").
