export type ChangelogEntryKind = 'NOVIDADE' | 'MELHORIA' | 'CORRECAO';

export interface ChangelogItem {
  kind: ChangelogEntryKind;
  text: string;
}

export interface ChangelogRelease {
  version: string;
  /** Commit de alteração de código; não representa, por si só, uma release assinada. */
  commit?: string;
  codeOnly?: boolean;
  date: string;
  title: string;
  summary: string;
  items: ChangelogItem[];
}

/**
 * Registro oficial de atualizações exibido na área de Perfil.
 * Adicionar as atualizações mais recentes no topo, mesmo sem nova versão numerada.
 */
export const SYSTEM_CHANGELOG: ChangelogRelease[] = [
  { version: '3.7.40', codeOnly: true, date: '02/01/2027', title: 'Calculadora e botões do contrato arrumados', summary: 'A calculadora dos campos de valor não empurra mais os campos vizinhos nem quebra com botão sozinho: abre como painel flutuante numa linha só. Os botões do contrato (Novo aporte, Editar, Renegociar e Arquivar) dividem a largura por igual, sem vão vazio e sem o Arquivar escondido atrás do botão flutuante.', items: [
    { kind: 'CORRECAO', text: 'Nas condições do parcelamento, abrir a calculadora na Taxa empurrava o Total no cartão para baixo e deixava o ) sozinho numa linha. Agora os operadores flutuam sobre a tela numa linha só, em qualquer largura e tamanho de fonte, e fecham com Esc ou ao sair do campo.' },
    { kind: 'CORRECAO', text: 'Renegociar não fica mais sozinho em meia largura com vão ao lado, e Arquivar entrou na mesma grade dos outros botões em vez de faixa inteira sob o botão +. O resumo do custo no cartão ganhou respiro e divisórias, com os mesmos textos.' },
  ] },
  { version: '3.7.39', codeOnly: true, date: '02/01/2027', title: 'Seletor de fatura não chama aberta de fechada', summary: 'Depois de pagar a fatura do mês, a fatura seguinte ainda aberta aparecia como Fechada e o mês depois dela como atual, um mês cedo. Agora Fechada ou Vencida só aparece depois do fechamento e antes do pagamento; sem fechada pendente, o seletor mostra só a Atual (aberta) e as parcelas dos meses seguintes ficam em Próximas faturas.', items: [
    { kind: 'CORRECAO', text: 'O seletor conferia só os meses, sem conferir a situação da fatura: a atual aberta ganhava o rótulo Fechada e o próximo ciclo com parcela era promovido a atual. Agora a situação é conferida antes do rótulo, nos dois aplicativos, e nenhum lançamento foi alterado.' },
  ] },
  { version: '3.7.38', codeOnly: true, date: '02/01/2027', title: 'Notificação dispensável: deslize, X ou limpar todas', summary: 'As notificações do sino não ficam mais presas: deslize para qualquer lado, toque no X de cada uma ou em Limpar todas. Dispensada não volta ao reabrir — só volta se houver fato novo, como o próximo marco da parcela. Nada é apagado nem baixado.', items: [
    { kind: 'NOVIDADE', text: 'Cada notificação ganhou um X grande e o deslize agora funciona para os dois lados, com limiar curto. O botão de limpar ganhou texto: Limpar todas.' },
    { kind: 'CORRECAO', text: 'Notificação dispensada de tipo antigo voltava depois de 48 horas sem nada ter mudado. Agora o recibo de dispensa dura toda a janela do aviso; só fato novo traz de volta. Dispensar não apaga parcela nem dá baixa — tocar na notificação continua abrindo o item.' },
  ] },
  { version: '3.7.37', codeOnly: true, date: '02/01/2027', title: 'Mudança de outro aparelho aparece na tela aberta', summary: 'O canal ao vivo agora cobre o app inteiro, não só a Carteira: lançamento feito em outro aparelho ou pela IA aparece na tela aberta, sem atualizar na mão. Se a conexão cair, ela volta sozinha e busca o que mudou.', items: [
    { kind: 'CORRECAO', text: 'Antes, fora da Carteira a mudança externa só aparecia depois de atualizar a tela, e clientes, contratos e acordos nunca chegavam ao vivo. Agora chegam em qualquer tela.' },
    { kind: 'CORRECAO', text: 'Se o canal ao vivo cair, ele reabre sozinho com espera crescente e, ao reconectar, busca o que mudou durante a queda. Nada duplica na tela: a leitura substitui a lista.' },
  ] },
  { version: '3.7.36', codeOnly: true, date: '30/12/2026', title: 'Tela centrada de novo, sem recuo para a esquerda', summary: 'Desfeita a calha direita que recuava o conteúdo para a esquerda no celular. A tela volta centrada, com a mesma margem dos dois lados.', items: [
    { kind: 'CORRECAO', text: 'O conteúdo não fica mais deslocado para a esquerda com vão na lateral direita: margem igual dos dois lados em todas as telas.' },
  ] },
  { version: '3.7.35', codeOnly: true, date: '30/12/2026', title: 'Conector de IA sem chave no chat e botão Trocar chave', summary: 'As instruções para a IA não levam mais a sua chave: instruções e chave são copiadas separadas, a chave fica mascarada até você revelar e só vai no campo de autenticação da tela de conexão. Cada conexão mostra a última chamada e ganhou Trocar chave.', items: [
    { kind: 'CORRECAO', text: 'Antes, o texto pronto para colar na IA levava a chave dentro dele e no endereço. Agora as instruções vão sem chave e a chave é copiada separada, mascarada até revelar, com o aviso: nunca cole a chave em chat, ela fica exposta no histórico da conversa.' },
    { kind: 'MELHORIA', text: 'Botão Trocar chave em cada conexão: nasce uma chave nova com o mesmo nome e permissões e a anterior para de funcionar na hora. Se a chave vazar ou você perder, troque sem refazer a conexão.' },
    { kind: 'MELHORIA', text: 'Cada conexão mostra a última chamada daquela chave, com a ferramenta e se foi ok ou recusada. E ao marcar dinheiro direto, sem aprovação, a tela avisa o risco antes de gerar: se a chave vazar, quem tiver a chave movimenta o seu dinheiro.' },
  ] },
  { version: '3.7.34', codeOnly: true, date: '30/12/2026', title: 'Fatura fechada acompanha o novo vencimento do cartão', summary: 'Ao mudar o dia de vencimento ou de fechamento do cartão depois que a fatura já fechou, a fatura fechada que ainda não foi paga passa a mostrar o vencimento novo. Fatura já paga ou vencida continua como estava, sem reescrever histórico.', items: [
    { kind: 'CORRECAO', text: 'Antes, a mudança só valia da fatura seguinte: a fechada ficava com o vencimento antigo mesmo atualizando a tela. Agora ela acompanha a edição do cartão, igual nos dois aplicativos.' },
  ] },
  { version: '3.7.33', codeOnly: true, date: '29/12/2026', title: 'Português em todo diálogo e reteste full fechado', summary: 'Erro do servidor não aparece mais em inglês: vira português ou o aviso da própria tela. O mês do Extrato fala português, os juros previstos recalculam enquanto digita e o valor do contrato é digitado em inteiro, igual ao SimpleCapital.', items: [
    { kind: 'CORRECAO', text: 'Diálogos, avisos e campos de erro traduzem a mensagem crua do servidor (senha fraca, e-mail inválido, sessão expirada e demais casos conhecidos); mensagem em português do servidor passa como veio e inglês desconhecido vira o aviso da tela, nunca inglês na tela.' },
    { kind: 'CORRECAO', text: 'Novo Contrato não fica aberto atrás ao navegar; devedor novo não perde telefone/CPF sob a sugestão; Extrato mostra dezembro de 2026 em português; card mostra o nome completo do cliente.' },
    { kind: 'MELHORIA', text: 'Principal digitado em inteiro (1000 vira R$ 1.000,00) no contrato e no simulador, juros previstos ao vivo, atalho flutuante menor que some ao rolar sem cobrir botões e cabeçalho firme com fonte grande.' },
  ] },
  { version: '3.7.32', codeOnly: true, date: '28/12/2026', title: 'Simplicidade: direção reconhecida e uma interrupção só', summary: 'Quando o aviso já diz o que é (Pix recebido, compra, boleto pago), a conferência não mostra mais o alternador Pagamento/Recebimento: só o caminho discreto para trocar se estiver errado. Ao abrir o app, no máximo uma interrupção: sugestões novas primeiro, lembrete vencido espera a próxima abertura.', items: [
    { kind: 'MELHORIA', text: 'Direção reconhecida pelo tipo do aviso abre direto, igual ao cliente reconhecido. Não era pagamento ou recebimento? O caminho discreto no topo troca, sem botão grande ocupando a tela. Aviso genérico ou sem tipo mantém o alternador.' },
    { kind: 'MELHORIA', text: 'Categoria continua pré-selecionada pela pista do aviso e, sem pista, cai em Outros sem travar a gravação. Ao abrir, sugestões e lembrete não empilham: um só interrompe, o resto fica no sino e nos atalhos.' },
  ] },
  { version: '3.7.31', codeOnly: true, date: '28/12/2026', title: 'Maturação: nada cobre conteúdo, vazio explicado', summary: 'A solidez do SimpleCapital chegou ao CapitalFlow: a Carteira na demonstração explica por que está vazia em vez de mostrar erro em inglês, os atalhos flutuantes nascem recolhidos, a barra inferior mostra todas as abas sem rolagem e as validações falam português na própria tela.', items: [
    { kind: 'CORRECAO', text: 'Minha Carteira no Modo Demonstração não mostra mais erro cru: ela explica que contas e cartões ficam na sua conta e que ali ainda não há nada cadastrado. Sessão expirada também avisa em português.' },
    { kind: 'MELHORIA', text: 'Atalhos flutuantes recolhidos por padrão e recolhem ao rolar: nada fica sobre botões, busca ou detalhes. A barra inferior cabe inteira em qualquer largura, sem esconder Carteira e Chat e sem o botão de organizar cobrindo aba.' },
    { kind: 'CORRECAO', text: 'Novo Contrato valida na própria tela, em português, sem o balão do navegador em inglês; o campo do cliente cabe inteiro com a explicação logo abaixo. O simulador usa o mesmo campo de valor do contrato: digitar vira o mesmo valor nos dois.' },
    { kind: 'CORRECAO', text: 'Cliente sem CPF não ganha mais CPF de zeros nem código 0000 na edição, e o botão da edição diz Salvar alterações. Exclusões nomeiam o item, a lista de clientes vazia explica o próximo passo, o chat na demonstração abre na hora com o vazio explicado e a versão exibida acompanha o histórico.' },
    { kind: 'CORRECAO', text: 'Nome da fonte não aparece cortado e pode ser editado; excluir a fonte fecha a edição junto. Promissória ganhou o acento e voltar de Criar Conta retorna ao login, sem página branca.' },
  ] },
  { version: '3.7.30', codeOnly: true, date: '28/12/2026', title: 'Cliente reconhecido abre direto, sem botão a mais', summary: 'Quando o aviso já reconhece quem mandou o Pix, a conferência abre direto no recebimento do cliente, sem mostrar a escolha entre cliente e entrada comum. Se não for pagamento de cliente, dá para trocar dentro do botão Trocar.', items: [
    { kind: 'CORRECAO', text: 'Cliente reconhecido pelo nome de quem mandou: a tela abre no cliente sugerido, com modalidade e ferramentas, sem o alternador Cliente/Entrada comum ocupando espaço.' },
    { kind: 'MELHORIA', text: 'Não era pagamento de cliente? Dentro do Trocar existe a opção de registrar como entrada comum. Sem reconhecimento, ou com dois clientes de mesmo nome, a escolha continua aparecendo.' },
  ] },
  { version: '3.7.29', codeOnly: true, date: '27/12/2026', title: 'Conferência limpa, sem textos de aviso e sem grade de clientes', summary: 'A configuração agora se chama Avisos ao abrir o app. Na conferência de notificação, os textos de aviso sobre origem e confiança saíram da tela: a conta e o cliente sugeridos continuam pré-selecionados e dá para trocar. O cliente aparece numa linha só, com selo de sugerido e botão Trocar que abre a busca.', items: [
    { kind: 'MELHORIA', text: 'Sem textos vermelhos ou âmbar explicando origem, banco, conta sugerida ou confiança na conferência. Erro de verdade continua aparecendo, como valor maior que o saldo da fatura ou campo faltando.' },
    { kind: 'MELHORIA', text: 'Cliente sugerido ou escolhido numa linha só, com selo Sugerido quando é sugestão. Trocar abre busca e lista recolhida; escolher fecha. Sem cliente sugerido, o campo abre recolhido com busca, e os candidatos de nome repetido vêm primeiro.' },
  ] },
  { version: '3.7.28', codeOnly: true, date: '27/12/2026', title: 'Conta com nome em cima e valor embaixo', summary: 'Nos chips e seletores de conta, o nome fica em cima e o saldo embaixo, então o botão fica mais estreito e cabem mais contas na tela, sem cortar nome nem valor.', items: [
    { kind: 'MELHORIA', text: 'Seletor de conta, destino de recebimento, lista de contas da visão geral e cobrança Pix seguem o mesmo desenho: nome em cima, valor embaixo.' },
    { kind: 'MELHORIA', text: 'No destino de recebimento, as contas viraram chips lado a lado que quebram de linha, em vez de uma linha larga para cada conta.' },
  ] },
  { version: '3.7.27', codeOnly: true, date: '27/12/2026', title: 'Conexão de IA nova nasce pedindo aprovação para mexer em dinheiro', summary: 'Ao criar uma conexão de IA, o padrão agora é pagar, transferir e receber somente com a sua aprovação no app. Dinheiro direto, sem aprovação, só se você marcar de propósito.', items: [
    { kind: 'CORRECAO', text: 'Antes, a nova conexão já nascia com dinheiro direto pré-marcado. Agora nasce no modo com aprovação; a opção direta continua na tela, mas nunca vem marcada sozinha.' },
  ] },
  { version: '3.7.26', codeOnly: true, date: '27/12/2026', title: 'Consumo por período saiu da frente e mora no relatório', summary: 'A seção Consumo por período não fica mais na frente da visão geral da Carteira: ela vive dentro do Relatório da Carteira, onde não atrapalha, com os mesmos períodos, separação consumo/retornável e teto.', items: [
    { kind: 'CORRECAO', text: 'No SimpleCapital a seção vazava por cima da tela de empréstimo; nos dois aplicativos ela saiu da frente. Aqui, o cartão Consumo por período fica no Relatório da Carteira, no fluxo da tela, sem ficar sobreposto a tela nenhuma.' },
    { kind: 'MELHORIA', text: 'Nada se perdeu: períodos Hoje/7/15/30 dias/Mês, consumo separado do retornável e o teto de consumo continuam iguais, só mudaram de lugar. O Cofrinho segue na visão geral.' },
  ] },
  { version: '3.7.25', codeOnly: true, date: '26/12/2026', title: 'Recebimento de cliente com ferramentas na tela da notificação', summary: 'Ao conferir um Pix recebido, a tela já sugere o cliente pelo nome de quem mandou e traz modalidade, forma, conta e encargos na mesma tela — inclusive pagar só os juros renovando o contrato.', items: [
    { kind: 'CORRECAO', text: 'A tela de conferência ficou simples: quem mandou, valor, instituição e conta reconhecidas no topo, sem textos longos e sem botão cortado.' },
    { kind: 'NOVIDADE', text: 'Se o aviso traz o nome de quem mandou, o cliente já vem sugerido (nome abreviado vem sinalizado para conferir; se houver dois clientes com o mesmo nome, você escolhe). O contrato que casa com o valor também pode vir sugerido.' },
    { kind: 'NOVIDADE', text: 'A descrição também vem sugerida pelo aviso — quem mandou e a modalidade, como juros renovando o contrato — e você pode editar antes de registrar.' },
    { kind: 'NOVIDADE', text: 'Modalidade na própria tela: integral, só juros renovando o contrato, juros + atraso ou parcial, com valor, forma de recebimento (Pix, dinheiro, transferência, cartão, boleto), conta que recebeu, data e encargos/perdão recolhidos. Nada baixa sem você revisar e registrar.' },
  ] },
  { version: '3.7.24', codeOnly: true, date: '26/12/2026', title: 'Leitor de notificações reconhece mais e detecta seus bancos', summary: 'O aplicativo detecta quais bancos e financeiras estão instalados, oferece ligar a leitura de todos e reconhece o tipo de cada aviso: gasto, recebimento, pagamento de fatura, aviso de fatura, Pix para quem e categoria provável.', items: [
    { kind: 'NOVIDADE', text: 'Detecção automática: na configuração das Notificações bancárias, os aplicativos financeiros instalados neste aparelho aparecem primeiro, com selo de instalado, e um botão liga a leitura de todos de uma vez. Banco novo instalado aparece como aviso para você ligar ou dispensar — nada é lido sem você ligar, e a autorização no Android continua sendo sua.' },
    { kind: 'NOVIDADE', text: 'Reconhecimento mais completo: cada aviso diz o que é (compra no cartão, Pix enviado ou recebido, boleto, saque, tarifa, salário, estorno, corrida), para quem foi ou de quem veio, se saiu da conta ou do cartão — e quando isso não veio no aviso, ele diz para conferir em vez de chutar calado. Aviso de fatura que fechou ou vence não vira gasto: entra como aviso para você pagar quando quiser.' },
    { kind: 'MELHORIA', text: 'Categoria provável com motivo: supermercado, farmácia, combustível, delivery e assinaturas já abrem na categoria certa, escrita na linha e na tela de conferência, e dá para trocar antes de confirmar. Continua tudo sugestão: nada lança sozinho e nenhum dado sai do aparelho.' },
  ] },
  { version: '3.7.23', codeOnly: true, date: '26/12/2026', title: 'Botões não somem mais atrás do teclado', summary: 'Na janela de arquivar contrato, Cancelar e Confirmar ficam fixos acima do teclado e o aplicativo diz o que falta para confirmar. A mesma correção foi aplicada nas outras janelas com campo de texto.', items: [
    { kind: 'CORRECAO', text: 'Arquivar contrato: com o teclado aberto, Cancelar e Confirmar continuam visíveis e alcançáveis; a justificativa mostra o erro no próprio campo, com o mínimo de 10 caracteres, e o botão apagado explica o que falta em vez de ficar mudo.' },
    { kind: 'CORRECAO', text: 'Varredura em todas as janelas parecidas: zerar dados, excluir conta, mensagens, depósito e cobrança PIX, faturas, editar lançamento, corrigir fatura, lembrete, termos, assinatura e importações ganharam botão fixo acima do teclado e motivo visível quando a ação está bloqueada.' },
  ] },
  { version: '3.7.22', codeOnly: true, date: '26/12/2026', title: 'Compra parcelada e banco reconhecidos', summary: 'O aplicativo reconhece parcela 2 de 10, mostra o total da compra e o banco em cada lançamento, sem contar o total de novo todo mês.', items: [
    { kind: 'NOVIDADE', text: 'Compra parcelada no cartão agora é reconhecida como parcela: qual número, de quantas e o valor total da compra. Vale na notificação do banco, no lançamento manual quando você escreve a parcela na descrição e na importação de fatura ou extrato. As parcelas futuras ficam vinculadas à mesma compra e o gasto conta uma vez só — o total não se repete a cada mês.' },
    { kind: 'NOVIDADE', text: 'Quando o texto é ambíguo, como um "2/10" solto, o aplicativo sinaliza para você conferir se o valor é o da parcela ou o total da compra, em vez de chutar. Na conferência dá para corrigir número, total e sentido do valor antes de confirmar.' },
    { kind: 'MELHORIA', text: 'O banco ou cartão de origem aparece em toda notificação e lançamento: no radar, no histórico, no extrato da conta, no extrato da fatura e na linha do tempo. Quando a conta correspondente é única, ela já vem escolhida; se houver mais de uma, o aplicativo pede a sua escolha.' },
  ] },
  { version: '3.7.22', codeOnly: true, date: '25/12/2026', title: 'Conferir notificação sem botão duplicado', summary: 'Um Confirmar só, sempre visível no rodapé, com a conta do banco do aviso já escolhida e erro claro se faltar escolher.', items: [
    { kind: 'CORRECAO', text: 'Na tela de conferir notificação de recebimento apareciam dois botões de confirmar e um deles nem clicava. Agora é um só, fixo no rodapé da janela, sem rolar junto com a página — vale para recebimento, pagamento e recebimento de cliente. A descrição também subiu para antes das categorias, onde você lê primeiro.' },
    { kind: 'MELHORIA', text: 'O aplicativo agora identifica o banco e o cartão de origem do aviso e já deixa a conta correspondente escolhida quando ela é única — dá para trocar tocando nela. Se houver mais de uma conta daquele banco, ele mostra as candidatas primeiro e pede a sua escolha; se não encontrar nenhuma, avisa em vez de chutar.' },
    { kind: 'CORRECAO', text: 'Salvar sem escolher conta, cartão ou fatura não fica mais em silêncio: a mensagem aparece logo acima do botão Confirmar e o campo que falta fica destacado em vermelho. O mesmo cuidado entrou nas telas de despesa, transferência, pagamento de fatura, recebimento de cliente e pagamento de dívida.' },
    { kind: 'MELHORIA', text: 'Cada categoria ganhou um ícone próprio e diferente das outras: venda não é mais a sacola de compras, doação não é mais a caixa de presente, filhos não repetem família e pensão não repete recebimentos.' },
  ] },
  { version: '3.7.22', codeOnly: true, date: '25/12/2026', title: 'Gasto de fato separado do dinheiro que volta', summary: 'Empréstimo a cliente não é mais gasto pessoal: consumo, retornável e transferência aparecem separados, com teto de consumo configurável.', items: [
    { kind: 'NOVIDADE', text: 'O cartão de gasto virou Consumo por período: só gasto de fato. Empréstimo e capital que saem para cliente aparecem em linha própria como retornável (a receber, volta com juros), junto do que já voltou de clientes. Transferência entre suas contas e pagamento de fatura também ficam fora do gasto, em linha separada. Vale para hoje, 7, 15, 30 dias e mês, para a reflexão, para o relatório e para as categorias — inclusive lançamentos antigos, sem apagar nem mudar valor nenhum.' },
    { kind: 'NOVIDADE', text: 'Na visão geral entrou Emprestado a clientes: quanto saiu emprestado, quanto já voltou (principal e juros juntos) e a diferença entre os dois, sem fingir que ela é o saldo exato a receber. E o teto de consumo: você define quanto pode gastar por dia e por semana (começa em R$ 150 por dia e R$ 700 por semana, dá para mudar ou desligar) e o aplicativo avisa quando estiver perto ou estourar — contando só consumo, nunca empréstimo retornável, e sem bloquear lançamento.' },
    { kind: 'MELHORIA', text: 'Na conferência de notificação, a classificação agora é Consumo, Retornável, Transferência ou Fatura — você corrige a natureza da saída na mesma janela. Lançamento antigo com categoria genérica de empréstimo fica sinalizado como a conferir dentro do consumo, em vez de mudar de lado em silêncio.' },
  ] },
  { version: '3.7.22', codeOnly: true, date: '25/12/2026', title: 'Radar de notificações bem mais enxuto', summary: 'Cada sugestão vira uma linha compacta agrupada por dia: os 7 itens cabem na tela de uma vez.', items: [
    { kind: 'MELHORIA', text: 'A tela "No radar — para conferir" trocou os cartões grandes por linhas compactas: ícone da fonte, descrição uma vez só, valor em destaque e hora. Antes cabiam 4 sugestões na tela; agora cabem 7, agrupadas por Hoje, Ontem e data, com o total do dia no cabeçalho do grupo.' },
    { kind: 'MELHORIA', text: 'Para conferir, basta tocar na linha — acabou o botão Conferir gigante repetido em cada item. Ignorar e Vincular continuam ali, em botões compactos do tamanho certo do dedo. O histórico e a tela automática de possíveis gastos e ganhos usam o mesmo padrão enxuto.' },
  ] },
  { version: '3.7.22', codeOnly: true, date: '25/12/2026', title: 'O sino avisa antes de baixar a atualização', summary: 'Atualização aparece no sino na hora, com progresso do download e erro visível se algo falhar.', items: [
    { kind: 'CORRECAO', text: 'Antes, o sino só mostrava a atualização depois que o download silencioso terminava — se a rede falhasse no meio, a nova versão simplesmente não aparecia. Agora, assim que uma versão nova é encontrada, o sino acende com "Atualização disponível" e a versão, antes de baixar qualquer coisa.' },
    { kind: 'MELHORIA', text: 'O download mostra o progresso de verdade, em porcentagem e tamanho, depois a verificação de segurança e o aviso de pronta para instalar. Se der erro de rede, de verificação ou de instalação, a mensagem fica visível no sino com o botão Tentar de novo — mesmo fechando e reabrindo o aplicativo, ela não some em silêncio.' },
  ] },
  { version: '3.7.22', codeOnly: true, date: '25/12/2026', title: 'Notificações bancárias com a tela limpa', summary: 'Sem pilha de cabeçalhos: voltar no título, conteúdo primeiro e barra inferior respirando.', items: [
    { kind: 'MELHORIA', text: 'A tela de notificações bancárias não empilha mais Minha Carteira, abas e saldos acima do conteúdo. Agora ela abre direto no título, com o botão de voltar redondo ao lado, e as sugestões aparecem logo abaixo. Relatório da Carteira e Conexões com IA ganharam o mesmo cabeçalho limpo.' },
    { kind: 'MELHORIA', text: 'O botão + flutuante saiu dessas telas de conferência, então ele não cobre mais nenhum cartão. A barra inferior ficou mais espaçada, com botões maiores e mais fáceis de tocar, e as abas da Carteira também cresceram para o tamanho certo do dedo.' },
  ] },
  { version: '3.7.22', codeOnly: true, date: '24/12/2026', title: 'Notificações bancárias compactas', summary: 'Radar mais baixo e direto: ícone de cada fonte, veredito curto e histórico sem repetir pendentes.', items: [
    { kind: 'MELHORIA', text: 'A tela de notificações bancárias ficou compacta: sem texto cortado, sem selos repetidos e com botões proporcionais. Samsung Pay, Uber e 99 corridas ganharam ícone próprio reconhecível, no lugar das iniciais genéricas.' },
    { kind: 'MELHORIA', text: 'O histórico agora fica recolhido e mostra só o que já foi tratado (confirmada, ignorada ou vinculada) — o que está pendente aparece uma vez só, no radar. O valor mostra o sinal: verde com + no recebimento, − no pagamento.' },
  ] },
  { version: '3.7.22', codeOnly: true, date: '24/12/2026', title: 'Data em toda tela de pagamento e recebimento', summary: 'Pagamento de fatura e as outras telas mostram a data, já preenchida, e ela vale no lançamento.', items: [
    { kind: 'CORRECAO', text: 'A tela Pagamento de fatura ganhou o campo Data do pagamento, visível e editável, já preenchido com hoje (ou com a data da notificação, quando você confere pelo radar). A data escolhida é a que fica registrada no extrato.' },
    { kind: 'CORRECAO', text: 'Na conferência de notificação, a data mostrada agora também vale para a baixa de fatura — antes ela era ignorada. A aba Pagar fatura da movimentação de conta ganhou o mesmo campo.' },
    { kind: 'CORRECAO', text: 'Recebimento de cliente, transferência de capital, receita fixa e baixa de cobrança Pix também mostram a data do recebimento/movimentação, pré-preenchida e editável, e registram nessa data.' },
  ] },
  { version: '3.7.22', codeOnly: true, date: '23/12/2026', title: 'Conferência em uma janela só', summary: 'Notificação se confere numa tela suspensa única, com valor preenchido e categorias do lado certo.', items: [
    { kind: 'CORRECAO', text: 'Conferir uma notificação não tem mais dois passos: direção, classificação, conta ou cartão, categoria, valor, data e descrição ficam na mesma janela suspensa, e você confirma direto. O valor da notificação já vem preenchido.' },
    { kind: 'CORRECAO', text: 'Categoria agora respeita o tipo da operação: recebimento só mostra categoria de receita (nada de contas da casa) e despesa só de despesa — empréstimo concedido é saída, recebimento de cliente é entrada. Sem categoria repetida e sem rótulo cortado.' },
    { kind: 'MELHORIA', text: 'Ícones de categoria redesenhados pelo tema: Outros virou caixa organizadora com etiqueta e empréstimo virou contrato com a moeda saindo ou entrando. A janela de despesa também ficou suspensa sobre a tela.' },
  ] },
  { version: '3.7.22', codeOnly: true, date: '23/12/2026', title: 'Radar de notificações completo', summary: 'Fatura, cliente, histórico e direção trocável na conferência das notificações.', items: [
    { kind: 'NOVIDADE', text: 'Pagamento que casa com fatura do mesmo banco classifica como pagamento de fatura, com cartão e fatura pré-selecionados e trocáveis; a baixa é parcial quando o valor é menor e nunca acontece sozinha.' },
    { kind: 'NOVIDADE', text: 'Na conferência dá para inverter recebimento e pagamento, e o recebimento de cliente pré-sugere o cliente pelo nome do pagador, inclusive parcela de acordo com destino escolhido.' },
    { kind: 'MELHORIA', text: 'As notificações não somem ao sair do app: ficam guardadas com histórico consultável (pendente, confirmada, ignorada ou vinculada) para lançar ou vincular depois.' },
    { kind: 'MELHORIA', text: 'Os avisos de possíveis gastos e ganhos ao abrir o app podem ser desligados na configuração da seção e só mostra itens dos últimos 7 dias; os bancos monitorados ficam nessa configuração, com as notificações primeiro na tela.' },
  ] },
  { version: '3.7.22', codeOnly: true, date: '23/12/2026', title: 'Ícones dos bancos', summary: 'A carteira e as notificações reconhecem o 99Pay e mais instituições.', items: [
    { kind: 'CORRECAO', text: 'O 99Pay ganhou seu ícone na carteira e na bandeja de notificações.' },
    { kind: 'MELHORIA', text: 'A busca de ícones consulta uma lista ampliada no próprio aplicativo.' },
  ] },
  { version: '3.7.22', codeOnly: true, date: '23/12/2026', title: 'Escolha da conta de entrada', summary: 'Você escolhe a conta antes de confirmar cada entrada comum.', items: [
    { kind: 'CORRECAO', text: 'Se faltar a conta, a lista de destinos abre sem salvar o lançamento.' },
    { kind: 'MELHORIA', text: 'A bandeja de notificações bancárias usa a mesma janela das demais ações da carteira.' },
  ] },
  { version: '3.7.22', codeOnly: true, date: '23/12/2026', title: 'Sugestões aparecem sozinhas no celular', summary: 'Ao abrir o app, possíveis gastos e ganhos das notificações sobem numa janela para conferir ou ignorar.', items: [{ kind: 'NOVIDADE', text: 'No celular (APK), ao abrir o CapitalFlow logado, se houver sugestões novas das notificações dos bancos, elas aparecem automaticamente numa tela suspensa — com o aviso se já existe lançamento igual, se é provável duplicidade ou se é novo. Você pode conferir e confirmar, vincular ao que já existe, ignorar um a um ou ignorar tudo. Se fechar sem tratar, ela não volta no mesmo dia para os mesmos itens; sugestão nova pode aparecer. No computador nada muda e nada lança sozinho.' }] },
  { version: '3.7.22', codeOnly: true, date: '23/12/2026', title: 'Receber valor com todas as contas', summary: 'O seletor mostra todas as contas e já vem na conta do banco que notificou.', items: [{ kind: 'CORRECAO', text: 'Na tela Receber valor, o seletor Conta que recebeu o valor agora lista todas as suas contas ativas, da de maior saldo para a menor, com o saldo em cada uma — toque para trocar. E quando o recebimento vem de uma notificação (ex.: Pix recebido no Nubank), a conta pré-selecionada é a daquele banco, não outra qualquer. Confira a conta antes de confirmar, como sempre.' }] },
  { version: '3.7.22', codeOnly: true, date: '22/12/2026', title: 'Samsung Pay, Uber e 99 nas notificações', summary: 'Compra pelo Samsung Pay e corrida paga também viram sugestão.', items: [{ kind: 'MELHORIA', text: 'Em Notificações bancárias, marque Samsung Pay: a compra por aproximação que o Samsung Wallet notifica (estabelecimento e valor) vira sugestão de despesa no cartão para você conferir e confirmar. Pontos, cashback e ofertas continuam ignorados. Uber e 99 (corridas) também entram: recibo de corrida paga vira sugestão já na categoria Transporte. Tudo cai numa caixa só, o radar: cada sugestão mostra se já existe lançamento igual, se é provável duplicidade da mesma compra notificada por outra fonte (ex.: Bradesco e Samsung Pay) ou se é nova — aí você confirma, vincula ao existente ou ignora. Atualize pelo sino, marque as fontes que você usa e faça uma compra/corrida de teste.' }] },
  { version: '3.7.22', codeOnly: true, date: '22/12/2026', title: 'Notificações de gasto e recebimento', summary: 'Pix recebido também vira sugestão; RecargaPay entrou na lista.', items: [{ kind: 'CORRECAO', text: 'O leitor de notificações só reconhecia gasto — recebimento era descartado. Agora Pix recebido, transferência recebida e venda aprovada viram sugestão de receita para conferir, e compra/débito/Pix enviado seguem como despesa. RecargaPay e Bradesco Cartões entraram na lista de bancos (marque os que você usa), o leitor reconecta sozinho após atualizar o app, e a tela mostra em destaque se faltar autorizar no Android ou ligar a captura.' }] },
  { version: '3.7.22', codeOnly: true, date: '22/12/2026', title: 'Leitor de notificações detectando de verdade', summary: 'A captura não desliga mais sozinha ao abrir o app.', items: [{ kind: 'CORRECAO', text: 'Nas Notificações bancárias, restaurar a sessão ao abrir o app desligava a captura sem avisar — bancos marcados, mas nada detectado. Agora o opt-in sobrevive à abertura e ao retorno do mesmo usuário, notificações já na bandeja do Android também viram sugestão ao ativar, e a tela avisa em destaque quando os bancos estão marcados mas a captura está desligada.' }] },
  { version: '3.7.22', codeOnly: true, date: '22/12/2026', title: 'Emissão só com saldo ou limite suficiente', summary: 'Contrato novo não deixa mais a fonte, a conta ou o cartão negativos.', items: [{ kind: 'CORRECAO', text: 'Ao emitir um contrato, o CapitalFlow confere o saldo da fonte ou da conta (e o limite disponível do cartão) antes de gravar: se não cobrir o valor, a emissão é barrada com a mensagem mostrando o disponível e o necessário. Aporte saldo na origem ou escolha outra para emitir.' }] },
  { version: '3.7.22', codeOnly: true, date: '22/12/2026', title: 'Ícone de Natal e Ano Novo', summary: 'O ícone do app e o logo ganham gorro e estrela nas festas, e voltam sozinhos.', items: [{ kind: 'NOVIDADE', text: 'Até 26/12 ao meio-dia (horário de Manaus), o ícone de lançamento do CapitalFlow e o logo CF no topo usam gorro de Natal; de 28/12 até 02/01 ao meio-dia, estrela dourada de Ano Novo. Fora dessas datas, tudo volta ao normal automaticamente. Os demais ícones do app não mudam. Depois de atualizar, abra o app uma vez para o ícone da tela inicial trocar.' }] },
  { version: '3.7.22', codeOnly: true, date: '21/12/2026', title: 'Notificação já lançada não duplica', summary: 'Compra confirmada num app aparece como já lançada no outro.', items: [{ kind: 'NOVIDADE', text: 'Nas Notificações bancárias, se a mesma compra já foi lançada — inclusive pelo SimpleCapital — a sugestão ganha o selo Já lançado, mostra qual lançamento casou e sugere descartar. Se foi outra compra igual no mesmo dia, o botão Lançar mesmo assim continua ali. Ao confirmar, o lançamento guarda a marca de que veio de notificação bancária.' }] },
  { version: '3.7.22', codeOnly: true, date: '21/12/2026', title: "Enxugamento 5/5: tela mais limpa", summary: "Jurídico e Simulador saíram da barra; gateways, restaurar backup e cofre foram para o Avançado.", items: [{ kind: 'MELHORIA', text: "Jurídico continua no menu lateral e o Simulador abre pelo botão Simular antes no Novo Contrato. No Perfil, gateways de pagamento e restaurar backup ficam recolhidos em Avançado (conexões com IA seguem visíveis); o cofre do cartão também recolheu na edição. Idioma fixo em português. Nenhum dado foi apagado." }] },
  { version: '3.7.22', codeOnly: true, date: '21/12/2026', title: "Enxugamento 4/5: importador único", summary: "Os dois leitores de fatura/extrato viraram um só, com os mesmos modos e conferências.", items: [{ kind: 'MELHORIA', text: "Importação de fatura e extrato agora usa um único leitor (inline ou modal), mantendo duplicidades, senha de PDF, modos de lançamento e consentimento para imagem de conta." }] },
    { version: '3.7.22', codeOnly: true, date: '21/12/2026', title: "Relatórios sem duplicação", summary: "Saiu a tela de relatórios duplicada e a antiga \"inteligência\".", items: [{ kind: 'MELHORIA', text: "O Extrato continua sendo a tela de entradas e saídas, o balanço do mês continua no Painel e o relatório da Carteira continua na Carteira. Saíram só as cópias antigas que mostravam os mesmos números em outro lugar." }] },
    { version: '3.7.22', codeOnly: true, date: '21/12/2026', title: "Sem loja de módulos", summary: "Jurídico, Simulador, Carteira e Chat abrem direto, sem instalar nada.", items: [{ kind: 'MELHORIA', text: "A loja de módulos saiu: não precisa mais \"instalar\" para abrir Jurídico, Simulador, Minha Carteira ou Chat — são telas normais do app, pelo menu lateral e pelas barras. Seus dados e preferências foram preservados; a Carteira segue respeitando o acesso do seu plano." }] },
    { version: '3.7.22', codeOnly: true, date: '21/12/2026', title: "App mais enxuto", summary: "Saiu código que nenhuma tela usava.", items: [{ kind: 'MELHORIA', text: "Removemos telas antigas que não abriam em lugar nenhum e abas duplicadas do menu. Suas configurações e a ordem das abas continuam valendo: quem tinha a aba antiga salva cai direto na tela certa (Perfil ou Extrato)." }] },
    { version: '3.7.22', codeOnly: true, date: '21/12/2026', title: 'Fatura fechada e atual lado a lado', summary: 'O seletor de faturas saiu do esconderijo.', items: [{ kind: 'CORRECAO', text: 'No detalhe do cartão, o seletor mostra “Fechada” e “Atual (aberta)” com os totais, um toque para trocar, e “Todas” para consultar os outros meses. A fechada fica em destaque até vencer ou ser paga, porque é a que precisa pagar.' }] },
  { version: '3.7.22', codeOnly: true, date: '21/12/2026', title: 'Notificações do Bradesco, 99Pay e InfinitePay', summary: 'O leitor de notificações bancárias agora aceita os bancos que você usa.', items: [{ kind: 'MELHORIA', text: 'Em Minha Carteira > + > Notificações bancárias, selecione Bradesco, 99Pay ou InfinitePay (além de Nubank, C6, Inter, PicPay e Mercado Pago), autorize o acesso no Android e ative a captura: compra aprovada com notificação vira sugestão de despesa para você conferir e confirmar — nada é lançado sozinho.' }] },
  { version: '3.7.22', codeOnly: true, date: '21/12/2026', title: 'Reflexão de gastos', summary: 'O cartão de gasto agora diz se você gastou mais ou menos que no período anterior — e o que puxou a diferença.', items: [{ kind: 'NOVIDADE', text: 'No “Gasto por período” (Hoje, 7 dias, 30 dias e o novo Mês), uma frase compara com o período anterior equivalente e lista as 3 categorias que mais subiram em reais. Em 15 dias continua só o total.' }, { kind: 'CORRECAO', text: '“Gasto” virou uma regra só em toda a Carteira: compra no cartão pelo valor total na data da compra, despesa paga da conta, dívida paga e PIX/TED. O painel mensal por categoria e o cartão por período não se contradizem mais — quando os totais diferem, é só a janela (dias corridos até hoje ou mês-calendário), indicada na tela.' }] },
  { version: '3.7.22', codeOnly: true, date: '20/12/2026', title: 'Voltar sem loop', summary: 'Voltar da Carteira pro Painel não fica mais indo e voltando.', items: [{ kind: 'CORRECAO', text: 'Ao clicar em voltar na Carteira, você chega ao Painel e fica nele; o próximo voltar segue o fluxo normal de saída, sem reabrir a Carteira sozinho.' }] },
  { version: '3.7.22', codeOnly: true, date: '20/12/2026', title: 'Gasto por período, cofrinho e acordo com entrada', summary: 'Veja quanto gastou hoje e nos últimos 7, 15 ou 30 dias, guarde para metas e receba a entrada do acordo na conta.', items: [{ kind: 'NOVIDADE', text: 'Na Carteira, o gasto por período mostra Hoje, 7, 15 e 30 dias — no total, dentro de cada conta e de cada cartão. Transferência entre suas contas e pagamento de fatura não contam como gasto novo.' }, { kind: 'NOVIDADE', text: 'Cofrinho com metas: crie uma meta, guarde e retire de qualquer conta vendo o progresso. Guardar não é gasto e retirar não é receita.' }, { kind: 'CORRECAO', text: 'Ao fechar um acordo com entrada, escolha a conta que recebe: o valor entra na carteira na hora, junto com o acordo, sem risco de duplicar se tentar de novo.' }] },
  { version: '3.7.22', codeOnly: true, date: '20/12/2026', title: 'Ícones de categoria novos', summary: 'Desenhos próprios e legíveis no círculo pequeno; família são pessoas de verdade.', items: [{ kind: 'MELHORIA', text: 'As categorias principais ganharam ícones próprios em silhueta cheia, iguais aos do SimpleCapital. Família agora são duas pessoas adultas com uma criança à frente.' }] },
  { version: '3.7.22', codeOnly: true, date: '19/12/2026', title: 'Atualização Android destravada', summary: 'A versão nova do APK volta a aparecer para atualizar.', items: [{ kind: 'CORRECAO', text: 'O aviso de atualização podia ficar preso na versão anterior mesmo com APK novo publicado; agora vale sempre a versão mais nova publicada.' }] },
  { version: '3.7.22', codeOnly: true, date: '19/12/2026', title: 'Prazo extra no cliente e agenda do celular', summary: 'Botão Prazo extra de verdade no contêiner do cliente, com lembrete na agenda.', items: [{ kind: 'CORRECAO', text: 'O botão Prazo do contêiner, que só filtrava contratos vencendo e parecia não fazer nada, foi removido.' }, { kind: 'NOVIDADE', text: 'No lugar dele, Prazo extra abre a estrutura completa de dar prazo do contrato escolhido — data, congelar ou deixar juros correndo, observação e cancelamento — e, ao salvar, oferece criar o lembrete na agenda do celular para o dia do vencimento.' }] },
  { version: '3.7.22', codeOnly: true, date: '19/12/2026', title: 'Consolidação e recuperação de senha', summary: 'Atualização Android mais segura e link de senha funcionando.', items: [{ kind: 'CORRECAO', text: 'O link de recuperação de senha agora abre a tela para definir a nova senha, com aviso claro se o link expirar.' }, { kind: 'MELHORIA', text: 'A atualização do Android confere assinatura, versão e arquivo antes de instalar, atualizando por cima sem apagar dados.' }, { kind: 'MELHORIA', text: 'Portal mostra todos os contratos, inclusive quitados, cada um com suas parcelas.' }] },
  { version: '3.7.22', codeOnly: true, date: '19/12/2026', title: 'Limite utilizado dos cartões corrigido', summary: 'Valor usado e disponível do banco são informações distintas.', items: [{ kind: 'CORRECAO', text: 'O valor usado reflete os lançamentos em aberto. Depois de um pagamento, o disponível fica identificado como estimativa até uma nova confirmação bancária.' }] },
  { version: '3.7.22', codeOnly: true, date: '19/12/2026', title: 'Carrossel completo de cartões', summary: 'Todos os cartões da Visão geral estão disponíveis na rolagem horizontal.', items: [{ kind: 'CORRECAO', text: 'Removido o limite de quatro cartões; a ordenação por crédito disponível continua funcionando.' }] },
  { version: '3.7.22', codeOnly: true, date: '18/12/2026', title: 'Radar de dívidas compacto', summary: 'Menos espaço vazio na Carteira e contagem correta de compromissos em aberto.', items: [{ kind: 'CORRECAO', text: 'O aviso e o botão de próximos vencimentos ocupam uma faixa compacta e o histórico continua disponível.' }] },
  { version: '3.7.22', codeOnly: true, date: '17/12/2026', title: 'Botões dos cards ajustados', summary: 'Ações compactas não cortam nem deixam texto escapar.', items: [{ kind: 'CORRECAO', text: 'PIX, Receber e Detalhes agora ocupam células proporcionais e protegem seus rótulos em cards estreitos.' }] },
  { version: '3.7.22', codeOnly: true, date: '17/12/2026', title: 'Consulta de atualização Android restaurada', summary: 'Consulta de versão oficial migrada para manifesto estático sem limite de requisições.', items: [{ kind: 'CORRECAO', text: 'A consulta oficial de versão do aplicativo Android agora usa manifesto estático publicado na release, evitando indisponibilidade por limite de requisições no servidor web.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Atualização e instalação Android aprimoradas', summary: 'Download mais estável por versão imutável, mensagens claras e validação reforçada antes da publicação.', items: [{ kind: 'CORRECAO', text: 'O instalador Android informa claramente quando uma atualização já está sendo preparada, sem confundir com erro de conexão, e o download do APK não é interrompido por timeout em conexões móveis lentas.' }, { kind: 'MELHORIA', text: 'Cada atualização assinada passa a usar arquivos próprios por versão (evitando conflito durante publicações), o APK é validado em emulador e no endereço público antes/depois de sair e exibe a versão correta do CapitalFlow nas configurações do Android.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Perfil e fim do Painel ajustados', summary: 'Sem faixa sobreposta no Perfil e sem espaço vazio no fim do Painel.', items: [{ kind: 'CORRECAO', text: 'Removida a faixa sobreposta do botão “Salvar Alterações” no Perfil (web e celular) e reduzido o espaço vazio exagerado no fim da rolagem do Painel.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Painel desktop com duas rolagens', summary: 'Contratos e Balanço rolam separadamente no desktop.', items: [{ kind: 'CORRECAO', text: 'No desktop, o cabeçalho, os filtros e o título do Balanço permanecem fixos; contratos e indicadores têm rolagens independentes. Celular e tablet mantêm o comportamento responsivo anterior.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Sessão preservada sem conexão', summary: 'Internet instável não tira você da conta.', items: [{ kind: 'CORRECAO', text: 'Falhas temporárias, timeout, servidor indisponível e token de acesso expirado agora mantêm o perfil local em modo de leitura, com sincronização retomada automaticamente quando a conexão volta. Apenas logout explícito ou refresh token comprovadamente revogado encerra a sessão.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Menus personalizados persistentes', summary: 'A ordem escolhida no menu superior continua após recarregar.', items: [{ kind: 'CORRECAO', text: 'A organização do menu superior agora é salva no campo correto do perfil, sem sobrescrever a configuração do menu lateral; a preferência permanece após recarregar.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Rotas principais na URL', summary: 'Painel, Extrato, Jurídico e Chat podem ser abertos e compartilhados por endereço.', items: [{ kind: 'MELHORIA', text: 'As telas principais agora refletem a URL em `/painel`, `/extrato`, `/juridico` e `/chat`; abrir um desses endereços restaura a tela correta, e a raiz antiga continua funcionando.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Atividade das conexões com IA', summary: 'Cada acesso fica associado à conexão correta e o último uso é reconciliado.', items: [{ kind: 'CORRECAO', text: 'A atividade recente agora identifica a conexão pelo vínculo seguro da auditoria, e “Último uso” considera o horário mais recente do token ou da auditoria. Registros antigos sem vínculo não expõem nenhuma credencial.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Extrato reconciliado', summary: 'Estornos agora baixam entradas, capital e lucro como no Painel.', items: [{ kind: 'CORRECAO', text: 'O Extrato usa a mesma projeção do Painel: recebimentos e estornos são calculados com sinal em centavos, e o período mostra os estornos já abatidos das entradas.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Auditor protegido e atrasos consistentes', summary: 'O modo sigiloso oculta o Auditor IA e os filtros contam os mesmos contratos.', items: [{ kind: 'CORRECAO', text: 'O Veredito do Auditor IA não é executado nem exibido no modo sigiloso, inclusive quando uma resposta antiga chega depois. A aba Atrasados agora inclui contratos críticos e usa a mesma regra da Saúde da Carteira, sem contar fontes de teste ou contratos unificados.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Negociação mais organizada', summary: 'Condições ficam dentro de Negociação e as mudanças são explicadas uma vez.', items: [{ kind: 'MELHORIA', text: 'O botão solto “Condição” foi removido das parcelas: a modalidade agora fica dentro de “Negociação”. Um aviso por usuário explica a reorganização e os novos caminhos.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Avisos claros em português e módulos sem rede', summary: 'Notificações corretas em português e módulos protegidos contra quedas de Wi-Fi.', items: [{ kind: 'CORRECAO', text: 'Quedas de internet agora são comunicadas claramente em português como falha de conexão (sem URL técnica nem toast vermelho duplicado com o app aberto), e a Loja/Menu de módulos mostram “Sem conexão” com “Tentar novamente” em vez de “Instalar” enquanto o estado não pôde ser verificado.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Login resistente à conexão', summary: 'Instabilidade não bloqueia o formulário nem o app.', items: [{ kind: 'CORRECAO', text: 'Falhas temporárias do servidor agora aparecem como conexão pausada, mantendo o login disponível e preservando o app autenticado para nova tentativa.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Boot resistente à rede', summary: 'Falha temporária não apaga a sessão local.', items: [{ kind: 'CORRECAO', text: 'Quando a consulta do perfil falha por instabilidade de rede, o CapitalFlow preserva a sessão local, pausa a validação e permite retomar sem sair da conta.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Loja de módulos mais segura', summary: 'Falha de conexão não apaga os módulos instalados.', items: [{ kind: 'CORRECAO', text: 'A Loja de módulos preserva o estado já confirmado quando a renovação da sessão falha temporariamente e mostra uma mensagem clara para tentar novamente.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Negociação do contrato', summary: 'As modalidades ficam reunidas em uma única janela.', items: [{ kind: 'MELHORIA', text: 'O contrato agora tem um único botão “Renegociar” que abre uma janela suspensa com renegociação, prazo extra e recebimento somente do capital, preservando os fluxos e validações existentes.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Sessão mais resistente', summary: 'Instabilidade breve não tira você da conta.', items: [{ kind: 'CORRECAO', text: 'Falhas temporárias ao validar o acesso não encerram mais a sessão local; o logout automático só ocorre quando o refresh token é comprovadamente inválido ou expirado.' }] },
  { version: '3.7.22', codeOnly: true, date: '16/12/2026', title: 'Janela de Perfil compacta', summary: 'O botão de salvar fica visível ao editar o perfil.', items: [{ kind: 'CORRECAO', text: 'O painel de edição do Perfil agora usa a altura disponível da tela, rolagem interna e rodapé fixo com “Salvar Alterações”, preservando os campos e o salvamento existentes.' }] },
  { version: '3.7.22', codeOnly: true, date: '17/12/2026', title: 'Confirmação ao voltar no Painel', summary: 'O Painel da web no celular pede confirmação antes de sair.', items: [{ kind: 'CORRECAO', text: 'O botão Voltar continua fechando janelas e voltando entre telas; quando não há mais para onde voltar no Painel, pede confirmação para sair.' }] },
  { version: '3.7.22', codeOnly: true, date: '15/12/2026', title: 'Atualização e portal corrigidos', summary: 'Atualização automática confiável e todos os contratos no portal.', items: [{ kind: 'CORRECAO', text: 'A atualização do Android agora confere versão, arquivo e assinatura antes de baixar e instalar, sem apagar seus dados.' }, { kind: 'CORRECAO', text: 'No portal, cada contrato mostra suas próprias parcelas, valores e status, sem misturar saldos.' }, { kind: 'MELHORIA', text: 'Janelas suspensas com cabeçalho padronizado e Voltar fechando a janela primeiro.' }] },
  { version: '3.7.22', codeOnly: true, date: '14/12/2026', title: 'Trocar o devedor do contrato', summary: 'Fonte antiga arquivada não trava mais a edição.', items: [{ kind: 'CORRECAO', text: 'Ajustar Contrato não bloqueia mais salvar a troca de devedor quando a fonte original do capital foi arquivada ou removida; o histórico da fonte é preservado e só mexer nas fontes/valores exige uma fonte ativa.' }] },
  { version: '3.7.22', codeOnly: true, date: '14/12/2026', title: 'Maior saldo e maior crédito primeiro', summary: 'Contas e cartões ordenados do maior para o menor.', items: [{ kind: 'MELHORIA', text: 'Na Carteira, as contas aparecem primeiro as de maior saldo e os cartões primeiro os de maior crédito disponível, tanto no resumo da Visão geral quanto nas listas completas.' }] },
  { version: '3.7.22', codeOnly: true, date: '14/12/2026', title: 'Conector do Gemini', summary: 'Outra opção em Conexões com IA, com as explicações de como faz.', items: [{ kind: 'NOVIDADE', text: 'Conexões com IA ganhou a opção "Conector do Gemini", ao lado do prompt de GPT/Claude/Muse, explicando o passo a passo na tela do Gemini (+ Personalizado, colar a URL do servidor, aprovar o consentimento) com URL e instruções sem chave. O cadastro no Gemini é só pela web e pode não aparecer conforme a conta, a região ou o idioma.' }] },
  { version: '3.7.22', codeOnly: true, date: '14/12/2026', title: 'IA com acesso total e Gemini', summary: 'O assistente opera a Carteira inteira e o Gemini passa a conectar.', items: [{ kind: 'NOVIDADE', text: 'Conexões com IA: o Gemini conecta pelo endereço da ajuda (Apps personalizados) e você autoriza colando o link pessoal; Claude e ChatGPT seguem como antes.' }, { kind: 'CORRECAO', text: 'Na autorização do Gemini, a permissão de movimentar dinheiro sem aprovação nunca vem marcada: é você quem marca, se confiar. E o nome do aplicativo é avisado como declarado por ele, sem verificação.' }, { kind: 'NOVIDADE', text: 'A IA agora também edita e exclui lançamentos, cria e arquiva contas e cartões, ajusta saldo com registro, mexe em recorrências e agendamentos, gera extrato e documentos e simula a melhor forma de pagar (conta à vista ou cartão) antes de lançar.' }, { kind: 'CORRECAO', text: 'Conexão do Gemini: corrigidos o registro do aplicativo (que quebrava no servidor) e os endereços de descoberta, que saíam sem o https. A correção aguarda revisão antes de ir ao ar de novo.' }, { kind: 'CORRECAO', text: 'Extrato e documento da IA: recebimento de empréstimo e sincronização de capital positiva contam como entrada (antes caíam como despesa), e o resumo de aprovação nunca esconde valor gigante atrás de símbolos.' }] },
  { version: '3.7.22', codeOnly: true, date: '14/12/2026', title: 'Não perder o que você preencheu', summary: 'Confirmação antes de fechar formulário alterado.', items: [{ kind: 'MELHORIA', text: 'Fechar uma tela de lançamento ou edição com alterações não salvas agora pede confirmação, para não perder o preenchimento sem querer.' }, { kind: 'CORRECAO', text: 'Os botões Fechar/Cancelar próprios dessas telas também pedem confirmação, arrastar de dentro para fora não fecha a janela e trocar de aba não apaga o que você já preencheu.' }] },
  { version: '3.7.22', codeOnly: true, date: '14/12/2026', title: 'Prazo extra', summary: 'Prazo combinado sem cobrança, com opção de congelar o valor.', items: [{ kind: 'NOVIDADE', text: 'Dê um prazo extra ao cliente: alertas e cobrança pausam até a data e o contrato ganha filtro e selo próprios. Sem congelar, juros e encargos continuam correndo; com "Congelar tudo", o valor de hoje fica travado até a data.' }, { kind: 'CORRECAO', text: 'No diário livre/fixo, o valor congelado inclui os juros diários já corridos até o dia da concessão, igual ao total devido de hoje.' }, { kind: 'CORRECAO', text: 'Cancelar o prazo e dar um novo na mesma sessão funciona de verdade: cada operação confirmada ganha um identificador novo, sem reaproveitar o anterior.' }] },
  { version: '3.7.22', codeOnly: true, date: '14/12/2026', title: 'Saída sem confirmação dupla', summary: 'Confirmar saída uma vez só.', items: [{ kind: 'CORRECAO', text: 'Ao confirmar a saída pelo Voltar, o navegador não pede confirmação de novo.' }] },
  { version: '3.7.21', codeOnly: true, date: '14/12/2026', title: 'Conexões com IA corrigidas', summary: 'A tela abre pela sua sessão, sem depender da Carteira.', items: [{ kind: 'CORRECAO', text: 'Conexões com IA no Perfil não ficam mais indisponíveis para o dono da conta; erro e sessão inativa têm botão para tentar novamente.' }] },
  { version: '3.7.21', codeOnly: true, date: '14/12/2026', title: 'Aviso ao fechar', summary: 'Confirmação ao fechar e observação limitada.', items: [{ kind: 'MELHORIA', text: 'A web avisa antes de fechar e a observação do recebimento aceita até 500 caracteres.' }] },
  { version: '3.7.21', codeOnly: true, date: '14/12/2026', title: 'Cabeçalhos padronizados', summary: 'Janelas suspensas com ícone redondo animado.', items: [{ kind: 'MELHORIA', text: 'Todas as janelas abrem flutuando, com o mesmo cabeçalho e ícone redondo que anima ao abrir.' }] },
  { version: '3.7.21', codeOnly: true, date: '13/12/2026', title: 'Atendimento e menu de módulos', summary: 'Transição entre menu e atendimento sem sobreposição.', items: [{ kind: 'CORRECAO', text: 'O menu de módulos fecha ao abrir o atendimento.' }] },
  { version: '3.7.21', codeOnly: true, date: '13/12/2026', title: 'Proteção de saída e cabeçalhos', summary: 'Confirmação de saída web e títulos consistentes.', items: [{ kind: 'CORRECAO', text: 'Alerta de saída do site, ícones e cabeçalhos compartilhados.' }] },
  { version: '3.7.21', codeOnly: true, date: '13/12/2026', title: 'Janelas e cabeçalhos', summary: 'Janelas suspensas e cabeçalhos consistentes.', items: [{ kind: 'MELHORIA', text: 'Ícones circulares animados, ações sem duplicação e padrão compartilhado de títulos.' }] },
  { version: '3.7.21', codeOnly: true, date: '13/12/2026', title: 'Retorno web e recebimento de acordo', summary: 'Janela flutuante e confirmação de saída no painel web.', items: [{ kind: 'CORRECAO', text: 'Recebimento de acordo com valor em centavos e ação fixa.' }] },
  { version: '3.7.20', codeOnly: true, date: '13/12/2026', title: 'Recebimento rápido em janela', summary: 'Recebimento em janela flutuante com ação fixa.', items: [{ kind: 'CORRECAO', text: 'Calendário único, data atual e valor de quitação personalizado com revisão.' }] },
  { version: '3.7.19', codeOnly: true, date: '13/12/2026', title: 'Fundo original', summary: 'Restauradas as cores históricas do aplicativo.', items: [{ kind: 'CORRECAO', text: 'Fundo de inicialização e carregamento restaurado, mantendo a marca transparente e o ícone azul.' }] },
  { version: '3.7.19', codeOnly: true, date: '13/12/2026', title: 'Recebimento negociado', summary: 'Valor final editável e condições mais compactas.', items: [{kind:'MELHORIA',text:'Quitação por valor negociado após revisão, com rejeição de divergência de saldo.'}] },
  { version: '3.7.19', codeOnly: true, date: '13/12/2026', title: 'Condição de recebimento', summary: 'Janela flutuante, calendário e navegação simplificados.', items: [{kind:'CORRECAO',text:'Removido retorno redundante do rodapé, datas atuais para condições novas e vencidas e campos de calendário sem aparência de seletor.'}] },
  {
    version: '3.7.19', codeOnly: true, date: '13/12/2026',
    title: 'Contratos no portal do cliente',
    summary: 'Parcelas e valores separados por contrato, inclusive os parcelados.',
    items: [{ kind: 'CORRECAO', text: 'Associação de parcelas, seleção de pagamento e cache do portal corrigidos; dados incompletos não indicam quitação.' }],
  },
  {
    version: '3.7.19', codeOnly: true, date: '13/12/2026',
    title: 'Identidade visual integrada',
    summary: 'Símbolo transparente e ícone azul próprio.',
    items: [{ kind: 'CORRECAO', text: 'Retirado fundo escuro do símbolo interno; ícones Android e PWA redesenhados com gradiente azul.' }],
  },
  {
    version: '3.7.19', codeOnly: true, date: '13/12/2026',
    title: 'Animação de carregamento restaurada',
    summary: 'Transição suave do nome CapitalFlow para o monograma oficial.',
    items: [{ kind: 'CORRECAO', text: 'Retirada a introdução separada; efeito integrado ao carregamento existente.' }],
  },
  {
    version: '3.7.19', codeOnly: true, date: '13/12/2026',
    title: 'Recebimentos e conexões de IA',
    summary: 'Formulário compacto, máscara monetária e navegação corrigida.',
    items: [{ kind: 'MELHORIA', text: 'Recebimento com valores em reais e opções de dispensa mais claras.' }, { kind: 'CORRECAO', text: 'Conexões de IA no Perfil e retorno Android da abertura durante autenticação.' }],
  },
  {
    version: '3.7.19', codeOnly: true, date: '13/12/2026',
    title: 'Abertura animada CapitalFlow',
    summary: 'Transição vetorial local do arco financeiro para o CF.',
    items: [{ kind: 'MELHORIA', text: 'Moedas e gráfico se dissolvem no monograma; abertura pode ser pulada.' }],
  },
  {
    version: '3.7.19', codeOnly: true, date: '13/12/2026',
    title: 'Conexões com IA mais simples',
    summary: 'Lista compacta, prompt único e retorno padronizado.',
    items: [
      { kind: 'MELHORIA', text: 'Conexões, permissões e auditoria em uma tela mais enxuta; prompt pronto para copiar.' },
      { kind: 'CORRECAO', text: 'Botão Voltar no padrão do sistema, à esquerda.' },
    ],
  },
  {
    version: '3.7.19', codeOnly: true, date: '13/12/2026',
    title: 'Nova identidade visual CapitalFlow',
    summary: 'Monograma CF branco e verde-esmeralda e nova abertura estática.',
    items: [
      { kind: 'MELHORIA', text: 'Novo símbolo no login, cabeçalho padrão, carregamento e ícones do aplicativo.' },
    ],
  },
  {
    version: '3.7.19', codeOnly: true, date: '13/12/2026',
    title: 'Restauração dos atalhos flutuantes',
    summary: 'Retorno ao conjunto circular original.',
    items: [
      { kind: 'CORRECAO', text: 'Atalhos de contrato, lembretes e atendimento voltaram ao formato circular; recolhidos deixam somente o pequeno botão de mais.' },
    ],
  },
  {
    version: '3.7.19', codeOnly: true, date: '13/12/2026',
    title: 'Detalhes do contrato mais legíveis',
    summary: 'Resumo financeiro compacto e ações rápidas padronizadas.',
    items: [
      { kind: 'MELHORIA', text: 'Saldo total destacado e composição da dívida com ícones e valores alinhados.' },
      { kind: 'MELHORIA', text: 'Cobrar, Pix, Editar e Extrato com botões maiores e melhor leitura.' },
    ],
  },
  {
    version: '3.7.19', codeOnly: true, date: '12/12/2026',
    title: 'Ações rápidas e importação de WhatsApp',
    summary: 'Atalhos com identidade visual e importação de um contato selecionado.',
    items: [
      { kind: 'MELHORIA', text: 'Ações rápidas com ícones, descrições e contadores; fecham ao tocar fora ou voltar.' },
      { kind: 'CORRECAO', text: 'Cadastro e empréstimos usam a agenda do dispositivo quando disponível; falhas orientam a digitação manual.' },
    ],
  },
  {
    version: '3.7.19', codeOnly: true, date: '11/12/2026',
    title: 'Navegação web e carregamento dos módulos',
    summary: 'As abas padrão voltam à barra superior e o carregamento dos módulos fica claro.',
    items: [
      { kind: 'CORRECAO', text: 'Abas padrão ausentes são recuperadas sem alterar a ordem personalizada que já estava salva.' },
      { kind: 'CORRECAO', text: 'A verificação da sessão, do acesso, a consulta e a gravação encerram após 15 segundos sem resposta.' },
    ],
  },
  {
    version: '3.7.9', codeOnly: true, date: '11/12/2026',
    title: 'Instruções prontas para a IA',
    summary: 'Ao criar o link, um botão copia endereço, chave e instruções num texto só; links revogados saem da lista.',
    items: [
      { kind: 'MELHORIA', text: 'Botão único "Copiar instruções para a IA"; as opções de cópia separada foram removidas.' },
      { kind: 'CORRECAO', text: 'Links revogados deixam de aparecer entre as conexões.' },
    ],
  },
  {
    version: '3.7.19', codeOnly: true, date: '10/12/2026',
    title: 'Arquivamento e doações confirmadas',
    summary: 'Contratos arquivados ficam separados dos ativos; doações só notificam após confirmação da InfinitePay.',
    items: [
      { kind: 'CORRECAO', text: 'Grupos não somam dívida arquivada como ativa e não oferecem cobrança ou renegociação em lote desses contratos.' },
      { kind: 'MELHORIA', text: 'O saldo residual de contrato arquivado continua consultável, mas suas ações ficam bloqueadas.' },
      { kind: 'CORRECAO', text: 'O webhook valida o recebedor e o valor confirmado, com notificações idempotentes para reentregas.' },
    ],
  },
  {
    version: '3.7.19', codeOnly: true, date: '10/12/2026',
    title: 'Sincronização segura sem sessão',
    summary: 'O app mantém os dados locais quando a sessão expira e volta a sincronizar depois do login.',
    items: [
      { kind: 'CORRECAO', text: 'Sem sessão autenticada vigente, o app pausa a leitura remota em vez de consultar tabelas como usuário anônimo.' },
      { kind: 'MELHORIA', text: 'Ao restaurar a autenticação, o CapitalFlow tenta novamente a sincronização; dados locais permanecem preservados.' },
    ],
  },
  {
    version: '3.7.19', codeOnly: true, date: '10/12/2026',
    title: 'Loja de módulos por perfil',
    summary: 'Ative e desative funções do CapitalFlow; a escolha acompanha seu perfil entre dispositivos.',
    items: [
      { kind: 'NOVIDADE', text: 'Jurídico, Simulador, Minha Carteira e Chat têm ações de Instalar e Desinstalar na Loja e no menu lateral.' },
      { kind: 'MELHORIA', text: 'Novos usuários começam com o fluxo essencial de empréstimos; usuários atuais mantêm as funções disponíveis.' },
      { kind: 'MELHORIA', text: 'Desinstalar remove acesso à tela e preserva os dados. SimpleCapital segue em preparação.' },
    ],
  },
  {
    version: '3.7.19', codeOnly: true, date: '10/12/2026',
    title: 'Rótulo da gaveta atualizado',
    summary: 'O cabeçalho e os estados da navegação lateral agora usam a linguagem de módulos.',
    items: [
      { kind: 'CORRECAO', text: 'Cabeçalho com ícone próprio de módulos; recursos aparecem como “Instalado” e o diálogo tem nome acessível alinhado ao conteúdo.' },
    ],
  },
  {
    version: '3.7.19', codeOnly: true, date: '10/12/2026',
    title: 'Módulos organizados no menu lateral',
    summary: 'Os módulos principais ganharam uma seção própria; configurações ficam separadas.',
    items: [
      { kind: 'MELHORIA', text: 'Jurídico, Simulador, Minha Carteira e Chat aparecem como módulos ativos no menu.' },
      { kind: 'MELHORIA', text: 'SimpleCapital fica sinalizado como em preparação até sua integração estar disponível.' },
    ],
  },
  {
    version: '3.7.19', codeOnly: true, date: '10/12/2026',
    title: 'Cabeçalho mais claro e atualização recuperável',
    summary: 'A navegação ficou mais sóbria e os avisos da Carteira permitem tentar atualizar novamente.',
    items: [
      { kind: 'MELHORIA', text: 'Estados ativos sem gradientes nem brilhos decorativos; metadados com leitura mais confortável.' },
      { kind: 'MELHORIA', text: 'A Visão geral da Carteira oferece nova tentativa quando a atualização falha e respeita movimento reduzido.' },
    ],
  },
  {
    version: '3.7.19', codeOnly: true, date: '10/12/2026',
    title: 'Transferência nas ações rápidas da Carteira',
    summary: 'Transferir entre contas ficou acessível no menu rápido, com carregamento cancelável e navegação por teclado.',
    items: [
      { kind: 'MELHORIA', text: 'O menu rápido abre o modal existente de transferência e atualiza a Carteira após salvar.' },
      { kind: 'MELHORIA', text: 'Setas, Home e End navegam pelas ações; o foco retorna ao botão ao fechar o menu ou o modal.' },
    ],
  },
  {
    version: '3.7.19', codeOnly: true, date: '09/12/2026',
    title: 'Carteira e Jurídico mais claros e seguros',
    summary: 'Melhorias na Carteira, na organização jurídica dos documentos e na ativação protegida dos módulos e integrações.',
    items: [
      { kind: 'CORRECAO', text: 'Contratos ativos deixaram de aparecer como notas existentes sem terem sido geradas; a geração explícita registra a nota no histórico e permite imprimi-la.' },
      { kind: 'CORRECAO', text: 'O seletor da Confissão mostra somente clientes com contratos ativos.' },
      { kind: 'CORRECAO', text: 'Notas promissórias não preenchem localidade presumida; a emissão exige os dados jurídicos obrigatórios.' },
      { kind: 'CORRECAO', text: 'A área operacional respeita os perfis e vínculos da equipe; a gestão geral fica nas funções administrativas.' },
      { kind: 'MELHORIA', text: 'Ações flutuantes consolidadas em um único botão contextual e cabeçalhos/cards simplificados sem gradientes nem brilhos excessivos.' },
      { kind: 'MELHORIA', text: 'Despesas rápidas na Carteira fecham imediatamente com atualização otimista em memória e descrição automática inteligente quando deixada em branco.' },
      { kind: 'MELHORIA', text: 'Avisos de rede e sincronização da Carteira unificados em uma única faixa discreta.' },
      { kind: 'CORRECAO', text: 'Extrato Financeiro (DRE) conectado aos dados reais dos contratos e operações, removendo os números fictícios estáticos.' },
      { kind: 'MELHORIA', text: 'Menu principal liberado também no celular para dar acesso a todos os menus disponíveis na versão web, e atalho Ajustes unificado com Perfil.' },
      { kind: 'MELHORIA', text: 'Carteira mais sóbria: fatura sem repetições, prévia compacta de 5 compromissos, filtros alinhados e extrato móvel com superfícies sólidas.' },
      { kind: 'CORRECAO', text: 'Sem uma fonte ativa de Caixa Livre, o valor disponível é zero em vez de reaproveitar interest_balance legado.' },
      { kind: 'CORRECAO', text: 'Recalcular contratos não altera saldo financeiro; esse valor continua sob responsabilidade das operações transacionais.' },
      { kind: 'CORRECAO', text: 'O saldo usa somente a fonte marcada como Caixa Livre ou nomeada exatamente “Caixa Livre”, evitando incluir capital de fontes chamadas Disponível, Lucro ou Balance.' },
      { kind: 'CORRECAO', text: 'Fontes arquivadas ou de teste são ignoradas e o valor exibido fica alinhado à fonte única debitada nos resgates.' },
      { kind: 'MELHORIA', text: 'A Store separa recursos nativos, controles por perfil e ferramentas futuras; conexões de IA iniciam em modo consulta com aprovação para ações financeiras.' },
    ],
  },
  {
    version: '3.7.19', codeOnly: true, date: '08/12/2026',
    title: 'Store e conexões de IA amadurecidas',
    summary: 'A Store separa módulos ativos, recursos por perfil e futuras extensões; a conexão com IA começa protegida por consulta.',
    items: [
      { kind: 'MELHORIA', text: 'Módulos nativos mostram quando estão disponíveis por padrão nesta fase e a Store reserva “Adicionar” para ferramentas futuras.' },
      { kind: 'MELHORIA', text: 'Novos links de IA começam em modo consulta, com explicação de permissões e aprovação obrigatória para ações financeiras.' },
    ],
  },
  {
    version: '3.7.18', codeOnly: true, date: '08/12/2026',
    title: 'Estabilização de datas, segurança e Compromissos mais diretos',
    summary: 'Datas de vencimento e ofertas unificadas no horário de Manaus, dependências de produção sem vulnerabilidades e tela de Compromissos mais compacta.',
    items: [
      { kind: 'CORRECAO', text: 'Unificada a data civil (America/Manaus) em filtros, portal, cartões, ferramentas de IA e automações, evitando virada antecipada do dia após as 20h.' },
      { kind: 'CORRECAO', text: 'Corrigido o percentual pago em Compromissos para nunca exibir 100% enquanto ainda houver valor em aberto.' },
      { kind: 'MELHORIA', text: 'Adicionados botões diretos "+ Nova dívida" e "+ Nova recorrência" e faixa de resumo compacta no celular em Compromissos.' },
      { kind: 'MELHORIA', text: 'Atualizadas dependências transitivas de planilhas para zerar vulnerabilidades de produção mantendo a exportação e importação Excel intactas.' },
    ],
  },
  {
    version: '3.7.17', codeOnly: true, date: '08/12/2026',
    title: 'Store de módulos na Administração',
    summary: 'A Administração agora apresenta a Store CapitalFlow e separa módulos ativos de ferramentas em planejamento.',
    items: [
      { kind: 'NOVIDADE', text: 'Catálogo com Fontes múltiplas e Minha Carteira, contagem de perfis ativos e atalho para ativar ou desativar cada recurso por usuário.' },
      { kind: 'MELHORIA', text: 'Jurídico, Simulador, Chat e novas ferramentas aparecem como planejados até que registro, backend e autorização estejam prontos.' },
    ],
  },
  {
    version: '3.7.16', codeOnly: true, date: '08/12/2026',
    title: 'Central financeira no Perfil',
    summary: 'O Perfil agora conecta configurações, posição financeira, tendências e atalhos para os módulos relacionados.',
    items: [
      { kind: 'MELHORIA', text: 'Financeiro & Metas ganhou indicadores read-only, gráfico de movimentação, progresso de metas e links para Painel, Extrato, Inteligência e Minha Carteira.' },
    ],
  },
  {
    version: '3.7.15', codeOnly: true, date: '08/12/2026',
    title: 'WhatsApp gateway removido',
    summary: 'O gateway de WhatsApp adicionado na madrugada foi revertido por decisão do proprietário.',
    items: [
      { kind: 'CORRECAO', text: 'Removidos o gateway de WhatsApp e a skill de recomendações de automação: função nova durante o congelamento e cliente não oficial.' },
    ],
  },
  {
    version: '3.7.14', codeOnly: true, date: '08/12/2026',
    title: 'Mensagem de acesso mais segura',
    summary: 'O login não revela se um e-mail está cadastrado.',
    items: [
      { kind: 'CORRECAO', text: 'E-mails inexistentes, senhas incorretas e e-mails não confirmados recebem a mesma orientação neutra.' },
    ],
  },
  {
    version: '3.7.12', codeOnly: true, date: '07/12/2026',
    title: 'Limite de cadastro traduzido',
    summary: 'O bloqueio temporário do cadastro agora mostra o tempo de espera.',
    items: [
      { kind: 'CORRECAO', text: 'Mensagens de rate limit do Supabase são apresentadas no idioma escolhido, sem exibir erro técnico bruto.' },
    ],
  },
  {
    version: '3.7.11', codeOnly: true, date: '07/12/2026',
    title: 'Vencimento de fatura corrigido',
    summary: 'Fatura pendente passa a vencer em janeiro de 2027.',
    items: [
      { kind: 'CORRECAO', text: 'O ciclo da fatura pendente foi alinhado ao vencimento de 07/01/2027 sem alterar valores ou pagamentos já registrados.' },
    ],
  },
  {
    version: '3.7.10', codeOnly: true, date: '07/12/2026',
    title: 'Mensagem de login esclarecida',
    summary: 'Falhas de autenticação agora exibem uma orientação neutra e segura.',
    items: [
      { kind: 'CORRECAO', text: 'A mensagem não acusa usuário ou senha e não revela se uma conta existe.' },
    ],
  },
  {
    version: '3.7.9', codeOnly: true, date: '07/12/2026',
    title: 'Mínimo de senha administrativa ajustado',
    summary: 'Senhas administrativas agora aceitam no mínimo 6 caracteres com confirmação.',
    items: [
      { kind: 'CORRECAO', text: 'O painel e a validação do Supabase Auth usam o mesmo mínimo de 6 caracteres, sem alterar o controle exclusivo do superadministrador.' },
    ],
  },
  {
    version: '3.7.8', codeOnly: true, date: '07/12/2026',
    title: 'Redefinição de senha administrativa corrigida',
    summary: 'O administrador agora redefine a senha real de login do usuário com segurança.',
    items: [
      { kind: 'CORRECAO', text: 'A nova senha informada na gestão de usuários é aplicada ao Supabase Auth com hash seguro, fica mascarada no formulário e exige autorização do superadministrador.' },
    ],
  },
  {
    version: '3.7.8', codeOnly: true, date: '07/12/2026',
    title: 'Navegação mais limpa em Compromissos',
    summary: 'Abas em linha única, resumos compactos e cartões padronizados entre Dívidas e Recorrentes.',
    items: [
      { kind: 'MELHORIA', text: 'Vencimentos, Dívidas e Recorrentes agora ficam em uma única linha de pílulas, com acesso rápido ao histórico pelo ícone de relógio.' },
      { kind: 'MELHORIA', text: 'Cartões de dívidas e recorrências compartilham o mesmo visual compacto, com valor e vencimento à direita e ações rápidas no rodapé.' },
    ],
  },
  {
    version: '3.7.8', codeOnly: true, date: '07/12/2026',
    title: 'Recorrências identificadas em Dívidas',
    summary: 'As contas geradas por recorrência mostram no card o dia do modelo.',
    items: [
      { kind: 'CORRECAO', text: 'Toque no selo Recorrente para abrir a aba Recorrentes. O pagamento continua na aba Dívidas.' },
    ],
  },
  {
    version: '3.7.8', codeOnly: true, date: '07/12/2026',
    title: 'Edição mais fácil em Compromissos',
    summary: 'Edite ou abra a confirmação de exclusão direto no cartão da recorrência.',
    items: [
      { kind: 'MELHORIA', text: 'Editar, Excluir e Gerenciar aparecem juntos no cartão da recorrência.' },
      { kind: 'MELHORIA', text: 'A edição de dívidas segue a organização dos demais formulários de Compromissos.' },
    ],
  },
  {
    version: '3.7.8', codeOnly: true, date: '07/12/2026',
    title: 'Compromissos organizados por abas',
    summary: 'Acesse Vencimentos, Dívidas, Recorrentes e Linha do tempo pelo menu de Compromissos.',
    items: [
      { kind: 'MELHORIA', text: 'A Carteira explica onde aparecem as contas geradas por uma recorrência.' },
      { kind: 'CORRECAO', text: 'Editar e Excluir continuam visíveis e explicam quando estão indisponíveis.' },
      { kind: 'CORRECAO', text: 'Recorrências encerradas em meses anteriores saem do resumo mensal ativo.' },
    ],
  },
  {
    version: '3.7.8', codeOnly: true, date: '07/12/2026',
    title: 'Contas a pagar mais compactas',
    summary: 'Corrija valores e vencimentos e retire dívidas incorretas dos compromissos ativos.',
    items: [{ kind: 'MELHORIA', text: 'Editar, excluir, histórico e pagar ficam juntos quando o banco suporta as novas ações. Pagamentos anteriores são preservados.' }, { kind: 'CORRECAO', text: 'A verificação de suporte não interrompe a visualização dos compromissos quando o aparelho está sem internet.' }],
  },
  { version: '3.7.8', codeOnly: true, date: '07/12/2026', title: 'Formulários mais claros e integrações protegidas', summary: 'Confira erros diretamente no campo e gerencie suas conexões.', items: [{ kind: 'CORRECAO', text: 'Campos inválidos de cobranças, transferências, despesas, receitas e faturas são destacados e explicados no local. A cobrança e a conexão com assistentes ganham proteções adicionais.' }] },
  {
    version: '3.7.8', codeOnly: true, date: '07/12/2026',
    title: 'Integrações da conta mais simples',
    summary: 'Gerencie a InfinitePay e encontre as configurações da conta com facilidade.',
    items: [{ kind: 'MELHORIA', text: 'A conexão InfinitePay ganha gerenciamento e desconexão. WhatsApp e CRM ficam em revisão.' }],
  },
  {
    version: '3.7.8', codeOnly: true, date: '06/12/2026',
    title: 'Movimente sua conta com mais facilidade',
    summary: 'As ações vêm primeiro; toque nos títulos para revelar explicações.',
    items: [{ kind: 'MELHORIA', text: 'Importar fica junto das outras ações. Imagens da conta podem ser analisadas com autorização e conferência de receitas e despesas.' }],
  },
  {
    version: '3.7.8', codeOnly: true, date: '06/12/2026',
    title: 'Proteção adicional na conexão com assistentes',
    summary: 'Solicitações inválidas são rejeitadas antes de alcançar a Carteira.',
    items: [{ kind: 'CORRECAO', text: 'A conexão com assistentes valida solicitações e limita o volume de mensagens sem alterar as permissões de cada link.' }],
  },
  {
    version: '3.7.8', codeOnly: true, date: '06/12/2026',
    title: 'Aprovações sem repetição indevida',
    summary: 'Solicitações repetidas pelo assistente não criam outra aprovação.',
    items: [{ kind: 'CORRECAO', text: 'A conexão também respeita o bloqueio da Carteira pelo administrador.' }],
  },
  {
    version: '3.7.8', codeOnly: true, date: '05/12/2026',
    title: 'Gerencie as movimentações pelo extrato',
    summary: 'Consulte a origem, edite lançamentos manuais e estorne transferências ou pagamentos de dívidas com segurança.',
    items: [
      { kind: 'NOVIDADE', text: 'Toque no lançamento para consultar seus detalhes ou acessar a dívida, fatura ou contrato correspondente.' },
      { kind: 'NOVIDADE', text: 'Estorne transferências e pagamentos de dívidas, inclusive quando pagos por mais de uma conta ou cartão. O histórico é preservado.' },
      { kind: 'MELHORIA', text: 'Em cada dívida, consulte os pagamentos e as origens, inclusive os pagamentos estornados.' },
      { kind: 'CORRECAO', text: 'Pagamentos de dívidas não são mais identificados como pagamentos de fatura.' },
    ],
  },
  {
    version: '3.7.8', codeOnly: true, date: '04/12/2026',
    title: 'Trilha das compras por categoria',
    summary: 'Toque em uma categoria de gasto para ver cada compra que compõe o valor.',
    items: [
      { kind: 'NOVIDADE', text: 'Categorias da visão geral, do relatório, da fatura e da conta abrem a lista de compras com data, origem, parcela e valor.' },
    ],
  },
  {
    version: '3.7.7', codeOnly: true, date: '04/12/2026',
    title: 'Ícone para cliente sem foto',
    summary: 'Quando o cliente não tem foto, aparece um ícone de pessoa no lugar das iniciais.',
    items: [
      { kind: 'MELHORIA', text: 'Notificações, lista e detalhe de clientes e chat de suporte usam o ícone de pessoa quando não há foto.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '04/12/2026',
    title: 'Detalhe da conta alinhado à Carteira',
    summary: 'A tela de uma conta agora usa a mesma largura das outras páginas da Carteira.',
    items: [
      { kind: 'CORRECAO', text: 'O detalhe da conta deixou de ficar estreito e centralizado; agora acompanha o contêiner padrão da Carteira.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '04/12/2026',
    title: 'Conecte o CapitalFlow ao Claude e ao ChatGPT',
    summary: 'Lance gastos e consulte a Carteira conversando, com links que você controla.',
    items: [
      { kind: 'NOVIDADE', text: 'Em Perfil, Interface, Claude e ChatGPT: crie um link pessoal e conecte o assistente para consultar e lançar despesas e receitas.' },
      { kind: 'NOVIDADE', text: 'Pagar fatura, transferir e pagar conta só acontecem depois da sua aprovação no app.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '03/12/2026',
    title: 'Total do contrato calculado certo',
    summary: 'O cartão do contrato agora mostra o total que já foi recebido mais o que falta.',
    items: [
      { kind: 'CORRECAO', text: 'O rótulo "Valor original" virou "Total do contrato" e o valor passou a somar o que já foi pago com o saldo em aberto.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '03/12/2026',
    title: 'Entrada, cartões e contratos mais certos',
    summary: 'O site volta a abrir na tela de entrada e o deslize de cartões passa por todos.',
    items: [
      { kind: 'CORRECAO', text: 'O site deixou de abrir direto na conta de demonstração: a demonstração vale só para a aba em que foi aberta.' },
      { kind: 'CORRECAO', text: 'Ao deslizar os cartões, agora passa por todos, e não só pelos dois primeiros.' },
      { kind: 'CORRECAO', text: 'No cartão do contrato, o botão de expandir não cobre mais o ícone.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '03/12/2026',
    title: 'Correções de permissões e trilha jurídica',
    summary: 'Despesas de cartão sem identificador voltam a funcionar e a trilha jurídica volta a ser registrada.',
    items: [
      { kind: 'CORRECAO', text: 'Lançar despesa de cartão pelo ajuste de fatura e pelo lançamento rápido deixou de dar erro de permissão.' },
      { kind: 'CORRECAO', text: 'O registro de auditoria dos documentos jurídicos voltou a ser gravado e aparece no relatório.' },
      { kind: 'CORRECAO', text: 'O botão de desfazer unificação de contratos foi ocultado, pois a função não existe no banco.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '03/12/2026',
    title: 'Pagamento de conta a pagar volta a funcionar',
    summary: 'Pagar uma dívida com o saldo de uma conta deixou de dar erro de permissão.',
    items: [
      { kind: 'CORRECAO', text: 'Pagar uma conta a pagar usando o saldo de uma conta voltou a funcionar (dava erro de permissão).' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '03/12/2026',
    title: 'Resumos inteligentes da Carteira',
    summary: 'Cinco resumos para contas, cartões e Visão geral, com histórico e categorias interativas.',
    items: [
      { kind: 'MELHORIA', text: 'Compare períodos, confira gastos por categoria e consulte os lançamentos do resumo.' },
      { kind: 'MELHORIA', text: 'Veja entradas, saídas, compromissos, limites e recorrências cadastradas sem duplicar gastos.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '02/12/2026',
    title: 'Voltar fecha o cartão aberto',
    summary: 'O retorno respeita os cartões expandidos antes de sair da tela ou do aplicativo.',
    items: [
      { kind: 'CORRECAO', text: 'Ao voltar, o cartão de contrato é recolhido sem perder a posição da lista.' },
      { kind: 'CORRECAO', text: 'Grupos de contratos e seus painéis fecham uma camada por vez.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '02/12/2026',
    title: 'Integração e estabilidade no Android',
    summary: 'Avisos, sincronização, atualização e importação mais consistentes no aplicativo.',
    items: [
      { kind: 'CORRECAO', text: 'Os avisos respeitam o perfil ativo e os marcos de cobrança do acordo vigente.' },
      { kind: 'MELHORIA', text: 'A consulta de novas versões tem tempo limite e evita requisições duplicadas.' },
      { kind: 'MELHORIA', text: 'O diagnóstico inclui a revisão do aplicativo e a importação evita leituras simultâneas.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '02/12/2026',
    title: 'Menos notificações repetidas',
    summary: 'Avisos lidos deixam de reaparecer no sino durante o mesmo evento.',
    items: [
      { kind: 'CORRECAO', text: 'Ao abrir ou dispensar um aviso, a leitura é registrada e duplicatas são descartadas.' },
      { kind: 'MELHORIA', text: 'Novos vencimentos e marcos de atraso continuam gerando alertas próprios.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '02/12/2026',
    title: 'Nova apresentação da marca CapitalFlow',
    summary: 'Marca redesenhada, ícones e tela de abertura consistentes no navegador e no Android.',
    items: [
      { kind: 'CORRECAO', text: 'A abertura nativa utiliza uma versão própria do símbolo, centralizada na área segura.' },
      { kind: 'MELHORIA', text: 'Os ícones do aplicativo e a abertura utilizam a mesma identidade e mostram o build instalado.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, commit: 'de4ff6f2', date: '02/12/2026',
    title: 'Notificações que abrem o compromisso certo',
    summary: 'Os novos avisos apontam para a conta, fatura ou contrato que motivou o alerta.',
    items: [
      { kind: 'CORRECAO', text: 'Ao tocar no aviso de uma conta a pagar, o app destaca o compromisso correspondente.' },
      { kind: 'CORRECAO', text: 'Os alertas de cartão e de parcela passam a apontar para o cartão ou contrato específico.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, commit: '426ae989', date: '02/12/2026',
    title: 'Publicação de atualizações Android',
    summary: 'Correção do processo de testes e compilação das atualizações do aplicativo.',
    items: [
      { kind: 'CORRECAO', text: 'Novas alterações não cancelam os testes necessários à publicação do aplicativo.' },
      { kind: 'MELHORIA', text: 'A compilação aguarda a aprovação dos testes e mantém a assinatura permanente do instalador.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Lembretes concentrados no sino',
    summary: 'A Visão geral ficou mais limpa e o balanço passou a destacar cada natureza com sua própria cor.',
    items: [
      { kind: 'MELHORIA', text: 'Lembretes de faturas e contas não são duplicados na tela; Recursos, Compromissos e Sobra permanecem alinhados.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Ícones do saldo ampliados',
    summary: 'Os ícones de banco e crédito acompanham melhor os valores no desktop.',
    items: [
      { kind: 'CORRECAO', text: 'Ícones ampliados com escala responsiva para não aumentar excessivamente o mobile.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Ícones e títulos do saldo alinhados',
    summary: 'Contas e crédito usam colunas simétricas, tipografia igual e ícones maiores.',
    items: [
      { kind: 'MELHORIA', text: 'Os ícones entram suavemente ao trocar de tela; o movimento é desativado com redução de movimento.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Rótulo de crédito simplificado',
    summary: 'Cartões disponíveis agora aparecem como Crédito disponível, sem terminologia técnica.',
    items: [
      { kind: 'CORRECAO', text: 'Conta e crédito usam a mesma tipografia; o crédito recebeu destaque azul, sem rosa.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Rótulo de cartões mais legível',
    summary: 'O texto de cartões disponíveis ficou menor e mais contrastado.',
    items: [
      { kind: 'CORRECAO', text: 'O rótulo auxiliar ganhou contraste para facilitar a leitura sem aumentar o peso visual.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Estabilidade e integração do aplicativo Android',
    summary: 'Corrigidos links gerados pelo aplicativo Android, segurança de dependências e proteções nativas.',
    items: [
      { kind: 'CORRECAO', text: 'Links de cobrança PIX e recuperação de senha enviados pelo aplicativo Android agora usam o endereço público oficial.' },
      { kind: 'CORRECAO', text: 'O aplicativo Android em produção não ativa mais comportamento de desenvolvimento local e ganhou proteção extra em plugins nativos.' },
      { kind: 'CORRECAO', text: 'Atualizadas dependências de produção com correções de segurança para destravar a geração do APK.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Tratamento visual pareado do saldo',
    summary: 'Contas e cartões usam a mesma linguagem visual, com cores e animações próprias.',
    items: [
      { kind: 'MELHORIA', text: 'Saldo em contas usa ciano/verde; cartões disponíveis usam violeta e permanecem com peso secundário.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Dock de saldo simplificado',
    summary: 'O resumo ficou mais limpo, com saldo principal destacado e cartão em segundo plano.',
    items: [
      { kind: 'CORRECAO', text: 'Removidos efeitos e contêineres pesados; a animação ficou restrita a um acento fino no saldo.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Pulso visual do saldo web',
    summary: 'O ícone do saldo principal ganhou uma animação luminosa discreta no desktop.',
    items: [
      { kind: 'MELHORIA', text: 'O pulso reforça a presença do saldo sem animar a disponibilidade de cartões ou interferir no mobile.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Hierarquia visual do saldo',
    summary: 'O saldo das contas ganhou destaque e os cartões disponíveis ficaram em segundo plano.',
    items: [
      { kind: 'MELHORIA', text: 'Ícones de banco e Carteira e pesos visuais diferentes separam saldo efetivo de disponibilidade de crédito.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Cartão preferido na primeira posição',
    summary: 'O cartão escolhido aparece primeiro na fileira e recebe o selo Padrão.',
    items: [
      { kind: 'CORRECAO', text: 'A preferência deixou de ser apenas interna: a ordem visual agora acompanha o cartão escolhido.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Cartão padrão e controles mais claros',
    summary: 'O cartão mais usado aparece primeiro e a escolha do usuário fica salva por perfil.',
    items: [
      { kind: 'MELHORIA', text: 'Clique, setas e seleção vertical atualizam o cartão preferido; links diretos continuam respeitados.' },
      { kind: 'MELHORIA', text: 'Ações do cartão ficaram agrupadas e o pagamento de fatura usa destaque verde.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Simetria do resumo da Visão geral',
    summary: 'Contas e Cartões ficam alinhados pela mesma altura em telas web largas.',
    items: [
      { kind: 'MELHORIA', text: 'Os links inferiores dos dois painéis terminam na mesma linha no desktop; o mobile mantém altura natural.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Ícone padrão e destaque no saldo',
    summary: 'O saldo da Carteira ganhou o ícone padrão e um destaque visual discreto.',
    items: [
      { kind: 'MELHORIA', text: 'O destaque facilita localizar o resumo sem alterar o comportamento em telas menores.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Saldo também visível na Visão geral',
    summary: 'O resumo de saldo aparece na navegação da Carteira em telas web largas.',
    items: [
      { kind: 'MELHORIA', text: 'A Visão geral usa o espaço livre à direita das abas; o mobile permanece sem esse resumo extra.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Saldo integrado à navegação da Carteira',
    summary: 'Em telas largas, o saldo ocupa o espaço livre à direita das abas sem apertar o layout mobile.',
    items: [
      { kind: 'MELHORIA', text: 'O resumo de saldo fica dentro da barra de navegação no desktop e permanece abaixo dela em telas menores.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Resumo da Carteira mais compacto',
    summary: 'Mês, saldo atual e previsão ocupam menos altura e têm identificação visual própria.',
    items: [
      { kind: 'MELHORIA', text: 'Ícones de calendário, carteira e tendência ajudam a distinguir cada informação sem alterar os valores.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Contas e extrato adaptáveis',
    summary: 'No desktop, contas e extrato aproveitam a largura disponível quando há movimentações; o estado vazio continua simples.',
    items: [
      { kind: 'MELHORIA', text: 'Contas ficam à esquerda e o extrato à direita somente quando existem lançamentos.' },
      { kind: 'MELHORIA', text: 'O mobile mantém o layout empilhado.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Resumo de contas mais limpo',
    summary: 'A tela de Contas ficou mais direta, sem texto auxiliar abaixo dos valores.',
    items: [
      { kind: 'CORRECAO', text: 'Removida a explicação adicional do saldo e da previsão, sem alterar os cálculos.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Dashboard separado por dispositivo',
    summary: 'Contratos e Balanço ficam juntos em tablet e lado a lado no PC; a troca de abas permanece no celular.',
    items: [
      { kind: 'CORRECAO', text: 'A opção Contratos / Balanço foi restrita ao celular e não aparece mais sobre o dashboard de tablet ou computador.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Logo atual na abertura',
    summary: 'A inicialização agora mostra a marca atual do CapitalFlow.',
    items: [
      { kind: 'CORRECAO', text: 'Logo de abertura, login e cabeçalho padronizada com a marca atual, preservando a animação de inicialização.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Ícones certos nos próximos compromissos',
    summary: 'Internet, Microsoft e outras contas mostram o ícone do serviço, e mais categorias têm ícone próprio.',
    items: [
      { kind: 'CORRECAO', text: 'Na visão geral, contas como Internet (I_mais) e Assinatura (Microsoft) mostram o ícone do serviço em vez de uma letra.' },
      { kind: 'MELHORIA', text: 'Categorias como Auditoria, Despesas, Outras receitas e Recebimento têm ícone próprio, e janelas de cadastro da Carteira usam os ícones do app.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Pilha de cartões rola e aparece por cima',
    summary: 'A seleção rápida de cartões deixou de ficar atrás do cabeçalho e agora rola.',
    items: [
      { kind: 'CORRECAO', text: 'A seleção rápida de cartões passou a aparecer acima do cabeçalho e permite rolar até o último cartão.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '01/12/2026',
    title: 'Ícones de BV, BMG e serviços',
    summary: 'Bancos BV e BMG e serviços como Netflix e Microsoft ganharam ícone.',
    items: [
      { kind: 'NOVIDADE', text: 'Os bancos BV e BMG agora têm logotipo.' },
      { kind: 'NOVIDADE', text: 'Contas a pagar e recorrências mostram o ícone do serviço (Netflix, Spotify, Microsoft e outros) pelo nome do credor.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, commit: 'a8bca6a9', date: '30/11/2026',
    title: 'Sincronização dos saldos da Carteira',
    summary: 'Melhorias na confirmação de reajustes e na atualização dos dados da Carteira.',
    items: [
      { kind: 'CORRECAO', text: 'Reajustes confirmados deixam de aguardar o carregamento completo da Carteira.' },
      { kind: 'CORRECAO', text: 'Uma resposta antiga não deve substituir os valores já atualizados.' },
      { kind: 'MELHORIA', text: 'Falhas temporárias de conexão preservam os dados já carregados, e o app reduz atualizações repetidas.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '30/11/2026',
    title: 'Teclado não atrapalha mais os formulários',
    summary: 'O campo em que você digita fica visível e some a faixa vazia acima do teclado.',
    items: [
      { kind: 'CORRECAO', text: 'Ao abrir o teclado, o campo em edição é levado para a área visível em todos os formulários.' },
      { kind: 'CORRECAO', text: 'No Android, deixou de aparecer uma faixa vazia entre o formulário e o teclado.' },
      { kind: 'CORRECAO', text: 'Ao abrir o teclado, as janelas e telas de edição ficam na área visível em vez de subirem para fora da tela.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '30/11/2026',
    title: 'Textos em português e menos restos antigos',
    summary: 'Observações de importação em português, sem fontes que não existem mais e com ícones próprios.',
    items: [
      { kind: 'CORRECAO', text: 'As observações geradas ao importar fatura em PDF agora ficam em português, inclusive as já gravadas.' },
      { kind: 'CORRECAO', text: 'A tela da conta deixou de mostrar aviso de fonte de capital que já não existe.' },
      { kind: 'MELHORIA', text: 'Categorias como Salário, Pensão, Investimentos, Cartão de crédito e Saldo inicial têm ícone próprio.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '30/11/2026',
    title: 'Tela de transferência no padrão do app',
    summary: 'Transferir / Movimentar ganhou os ícones e o visual do restante da Carteira.',
    items: [
      { kind: 'MELHORIA', text: 'A tela Transferir / Movimentar usa os ícones do app e o logo do banco nas faturas, com textos mais simples.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '30/11/2026',
    title: 'Recorrências sob controle e radar de contas',
    summary: 'Edite, pause, encerre, arquive e exclua recorrências; contas avisam 10 dias antes.',
    items: [
      { kind: 'NOVIDADE', text: 'Despesas recorrentes agora podem ser editadas, pausadas, encerradas, arquivadas ou excluídas, e um vencimento específico pode ser removido.' },
      { kind: 'NOVIDADE', text: 'Contas a pagar avisam quando entram no radar, 10 dias antes do vencimento, e os próximos meses ficam recolhidos até você abrir.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '30/11/2026',
    title: 'Recorrência não nasce em atraso',
    summary: 'Despesa recorrente com dia já passado pergunta se começa no próximo mês.',
    items: [
      { kind: 'CORRECAO', text: 'Ao cadastrar uma despesa recorrente cujo dia deste mês já passou, o app pergunta: começar no próximo mês (padrão) ou lançar o vencimento em atraso.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '30/11/2026',
    title: 'Contas com mais saldo primeiro',
    summary: 'A visão geral lista primeiro as contas com mais dinheiro.',
    items: [
      { kind: 'CORRECAO', text: 'Na visão geral da Carteira, as contas com maior saldo aparecem primeiro, e as zeradas deixam de ocupar o lugar de contas com fundos.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '30/11/2026',
    title: 'Flux desativado por enquanto',
    summary: 'O assistente Flux deixou de aparecer no app até ficar preciso.',
    items: [
      { kind: 'MELHORIA', text: 'O assistente Flux foi desativado temporariamente: o botão e os balões não aparecem mais.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '30/11/2026',
    title: 'Seleção rápida de cartões',
    summary: 'Arraste o cartão para baixo para escolher outro cartão na pilha vertical.',
    items: [
      { kind: 'NOVIDADE', text: 'Na Carteira, arrastar o cartão para baixo abre os cartões empilhados na vertical para trocar de cartão com um toque.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '30/11/2026',
    title: 'Mais categorias e ícones na Carteira',
    summary: 'O seletor de categorias de despesa ganhou 22 opções novas, cada uma com ícone próprio.',
    items: [
      { kind: 'NOVIDADE', text: 'Novas categorias de despesa com ícone: Supermercado, Combustível, Farmácia, Vestuário, Beleza, Viagem, Pets, Filhos, Presentes, Academia, Seguros, Jogos e outras.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '30/11/2026',
    title: 'Carteira poupa conexão em segundo plano',
    summary: 'A atualização em tempo real da Carteira pausa quando o app fica em segundo plano.',
    items: [
      { kind: 'MELHORIA', text: 'Com o app em segundo plano a Carteira para de escutar alterações e, ao voltar, atualiza os dados.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '30/11/2026',
    title: 'Fatura Itaú em PDF volta a ser lida',
    summary: 'A importação encontra as compras da fatura do Itaú.',
    items: [
      { kind: 'CORRECAO', text: 'Faturas do Itaú em PDF agora têm as compras do mês reconhecidas; parcelas de faturas futuras não entram na importação.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '30/11/2026',
    title: 'Contas e cartões financiam contratos direto',
    summary: 'Novo contrato por conta, cartão, fonte ou Capital padrão, sem fonte intermediária.',
    items: [
      { kind: 'NOVIDADE', text: 'No novo contrato, contas e cartões da Minha Carteira agora podem ser escolhidos como origem do dinheiro, sem precisar de fonte de capital vinculada.' },
      { kind: 'MELHORIA', text: 'Saldo da conta ou disponibilidade do cartão negativos são aceitos: o app avisa antes de confirmar, mas não bloqueia.' },
      { kind: 'CORRECAO', text: 'Excluir um contrato devolve o valor para a conta ou o cartão de onde ele saiu.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '30/11/2026',
    title: 'Novo contrato volta a ser emitido',
    summary: 'Corrigida uma falha que impedia a emissão de contratos novos.',
    items: [
      { kind: 'CORRECAO', text: 'Corrigida a falha que impedia emitir contratos novos depois da emissão atômica: o contrato, as parcelas e a saída do capital agora são gravados juntos.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Saldos e origens no novo contrato',
    summary: 'Contas e cartões reais aparecem separados das fontes, com seus próprios saldos.',
    items: [
      { kind: 'CORRECAO', text: 'Novos contratos começam no Capital padrão, sem selecionar uma fonte automaticamente.' },
      { kind: 'CORRECAO', text: 'Os saldos de contas são consultados na Carteira. A emissão direta ainda não está disponível.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Fatura paga não gera mais aviso de fechamento',
    summary: 'Avisos de fechamento de fatura agora respeitam se o ciclo já foi quitado.',
    items: [
      { kind: 'CORRECAO', text: 'Faturas já pagas ou zeradas não agendam nem disparam mais alertas de "Fatura vai fechar" ou "Fatura fecha hoje".' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Aportes diretos pela Carteira',
    summary: 'Contas e cartões podem registrar aportes diretamente, inclusive quando a disponibilidade fica negativa.',
    items: [
      { kind: 'MELHORIA', text: 'A conta ou cartão escolhido não cria uma nova fonte de capital espelho.' },
      { kind: 'MELHORIA', text: 'A disponibilidade líquida negativa do cartão permanece visível no seletor.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Contratos e capital no padrão novo',
    summary: 'Pagamento de parcela, fontes, resgate, renegociação e acordo usam as listas e botões do CapitalFlow.',
    items: [
      { kind: 'MELHORIA', text: 'Meio de pagamento da parcela com ícone de cada forma.' },
      { kind: 'MELHORIA', text: 'Tipo da fonte, destino do resgate e conta da Carteira com ícones e logo do banco.' },
      { kind: 'MELHORIA', text: 'Periodicidade e juros da renegociação e frequência do acordo viraram botões lado a lado.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Capital padrão para novos empréstimos',
    summary: 'Agora é possível emitir um empréstimo sem cadastrar uma fonte antes; o servidor registra o Capital padrão por perfil.',
    items: [
      { kind: 'NOVIDADE', text: 'O seletor oferece Capital padrão, criado automaticamente apenas quando a operação realmente precisa dele.' },
      { kind: 'CORRECAO', text: 'A emissão valida a operação inteira em uma transação idempotente; cartão continua exigindo uma origem explícita.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Carteira inteira no padrão novo',
    summary: 'As listas e escolhas das janelas da Carteira agora seguem o mesmo visual, com logo de banco e ícones.',
    items: [
      { kind: 'MELHORIA', text: 'Criar conta, editar conta, contas a pagar, recorrentes, cartões e importação de extrato sem listas do sistema: seletor padrão com logo de cada banco.' },
      { kind: 'MELHORIA', text: 'Escolhas de dois valores (despesa ou dívida, pessoa ou empresa, fatura aberta ou fechada) viraram botões lado a lado.' },
      { kind: 'MELHORIA', text: 'Categoria de cada linha do extrato importado aparece com o ícone da categoria.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Confirmação de Novo Aporte corrigida',
    summary: 'Confirmar Aporte volta a funcionar com a data de hoje e exibe qualquer aviso diretamente acima do botão.',
    items: [
      { kind: 'CORRECAO', text: 'Aportes feitos na data de hoje agora funcionam normalmente com a assinatura atual do servidor.' },
      { kind: 'MELHORIA', text: 'Erros de validação ou do servidor no Novo Aporte agora aparecem visíveis logo acima do botão Confirmar Aporte.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Aportes compatíveis com a versão do servidor',
    summary: 'Aportes antigos continuam funcionando quando o servidor ainda não possui a assinatura estendida.',
    items: [
      { kind: 'CORRECAO', text: 'Opções novas de data, parcelamento e taxa não são mais ignoradas silenciosamente quando a versão do servidor ainda não as suporta.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Transferências com saldo negativo',
    summary: 'A transferência interna registra fontes zeradas ou negativas sem confundir saldo contábil com crédito bancário.',
    items: [
      { kind: 'CORRECAO', text: 'Saldo insuficiente agora é um aviso não bloqueante; a fonte pode ficar negativa e a operação permanece auditável.' },
      { kind: 'MELHORIA', text: 'A seleção de transferência continua disponível quando o total positivo das fontes é zero.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Contas com logo do banco nas listas',
    summary: 'O pagamento de fatura e outras janelas da Carteira mostram o logo de cada conta ao escolher a origem ou o destino.',
    items: [
      { kind: 'MELHORIA', text: 'Pagamento de fatura no padrão novo: logo de cada conta, ícone no registro manual e escolha do saldo restante com ícones.' },
      { kind: 'MELHORIA', text: 'Logo do banco também em receita rápida, transferência entre fontes, movimentação de conta e conta vinculada do cartão.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Ações da Carteira mais acessíveis',
    summary: 'Confirmações à direita e botão de pagamento da fatura junto das datas.',
    items: [{ kind: 'MELHORIA', text: 'Botões de confirmação mais curtos e posicionados para uso com uma mão.' }],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Correção da compilação do Android',
    summary: 'Ajustado o registro dos avisos de vencimento no aplicativo Android.',
    items: [{ kind: 'CORRECAO', text: 'Corrigida a configuração que impedia a geração do instalador com notificações locais.' }],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Menos consumo de rede e push ajustado no celular',
    summary: 'Eliminadas consultas automáticas repetidas no servidor e corrigido o envio de alertas no navegador mobile e no app Android.',
    items: [
      { kind: 'CORRECAO', text: 'Corrigido loop de reconexão em tempo real e consultas repetidas de notificações, suporte e documentos de clientes.' },
      { kind: 'MELHORIA', text: 'Reduzidas revalidações automáticas ao alternar abas ou janelas e pausadas atualizações em segundo plano.' },
      { kind: 'CORRECAO', text: 'Notificações push no navegador mobile agora usam identificador único por alerta e o teste de push no app Android dispara aviso nativo.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Emissao de contrato mais segura',
    summary: 'Emissão atômica em validação local; publicação pendente.',
    items: [{ kind: 'CORRECAO', text: 'A emissao de contrato novo usa uma operacao idempotente e transacional, evitando contrato salvo sem parcelas ou sem o registro financeiro correspondente.' }],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Sincronização dos cartões',
    summary: 'Os cartões revalidam referências bancárias ao retornar ao aplicativo.',
    items: [{ kind: 'CORRECAO', text: 'A Carteira atualiza referências dos cartões via Realtime e mantém o cálculo projetado ao trocar de cartão.' }],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Formulário de contrato renovado',
    summary: 'Modalidade, forma de lançamento e juros com ícones próprios e texto mais legível.',
    items: [
      { kind: 'NOVIDADE', text: 'Novo Aporte agora tem atalho dentro de Ajustar Contrato e suporta data retroativa, parcelamento na fatura do cartão (2x a 48x) e opção de repassar a taxa do cartão ao cliente.' },
      { kind: 'CORRECAO', text: 'Corrigido o gerador de Pix direto (QR Code e Copia e Cola) para chaves de celular de 11 dígitos, agora formatadas corretamente no padrão +55 aceito pelos bancos.' },
      { kind: 'MELHORIA', text: 'No cadastro de contrato, o cliente agora é escolhido ou digitado em um único campo, as datas ficam alinhadas e os botões de modalidade têm contraste nítido.' },
      { kind: 'MELHORIA', text: 'Novo contrato e Ajustar contrato: escolha de modalidade, cartão ou débito e juros em % ou R$ no mesmo padrão das abas da Carteira, com ícones próprios.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Aporte na edição do contrato',
    summary: 'Ao aumentar o capital em Ajustar Contrato, escolha a origem e some o custo do cartão.',
    items: [
      { kind: 'CORRECAO', text: 'Ao aumentar o capital em Ajustar Contrato, você escolhe a origem do aporte (conta, cartão ou fonte) e, no cartão, o custo é somado: o contrato recebe o valor e o cartão a compra com a taxa.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '28/11/2026',
    title: 'Novo aporte integrado à Carteira',
    summary: 'Escolha contas, cartões e fontes de capital com os valores corretos.',
    items: [{ kind: 'CORRECAO', text: 'O aporte distingue saldo em conta, limite do cartão e saldo de capital, sem debitar duas vezes.' }, { kind: 'MELHORIA', text: 'Origens agrupadas com logotipos, valores negativos destacados e previsão após o aporte.' }],
  },
  {
    version: '3.7.6', codeOnly: true, date: '29/11/2026',
    title: 'Documentos impressos protegidos',
    summary: 'Nome e endereço do cliente aparecem só como texto nos documentos, recibos e cobranças.',
    items: [
      { kind: 'CORRECAO', text: 'Segurança: documentos jurídicos, recibos e cobranças Pix impressos não executam mais código digitado no nome ou endereço do cliente.' },
      { kind: 'MELHORIA', text: 'O cadastro pelo link público recusa símbolos como < e > no nome e no endereço.' },
    ],
  },
  {
    version: '3.7.6', codeOnly: true, date: '28/11/2026',
    title: 'Proteção de credenciais e verificação em duas etapas',
    summary: 'Credenciais antigas protegidas e autenticação reforçada para administração da plataforma.',
    items: [{ kind: 'CORRECAO', text: 'Senhas e códigos antigos deixam de ser exibidos nos dados dos perfis.' }, { kind: 'MELHORIA', text: 'O administrador da plataforma pode configurar um aplicativo autenticador, sem afetar os demais usuários.' }],
  },
  {
    version: '3.7.6',
    codeOnly: true,
    date: '28/11/2026',
    title: 'Reforço de login',
    summary: 'Proteção das rotas antigas e manutenção da validação de e-mail.',
    items: [{ kind: 'CORRECAO', text: 'Rotas antigas de autenticação foram restringidas e a validação de e-mail foi reorganizada sem alterar seu comportamento.' }],
  },
  {
    version: '3.7.6',
    codeOnly: true,
    date: '28/11/2026',
    title: 'Proteção de contas e acesso',
    summary: 'Isolamento reforçado entre contas e proteção contra tentativas repetidas de login.',
    items: [{ kind: 'CORRECAO', text: 'Permissões administrativas são limitadas ao nível autorizado, e o login legado possui limite de tentativas.' }, { kind: 'MELHORIA', text: 'Proteções adicionais na versão Web e mensagens de senha traduzidas.' }],
  },
  {
    version: '3.7.6',
    codeOnly: true,
    date: '28/11/2026',
    title: 'Proteção de acesso',
    summary: 'Reforço de autorização, identidade e convites.',
    items: [{ kind: 'CORRECAO', text: 'Proteção adicional contra alterações indevidas de perfis, convites e operações financeiras.' }],
  },
  {
    version: '3.7.6',
    codeOnly: true,
    date: '28/11/2026',
    title: 'Faturas fechadas',
    summary: 'Aviso de fechamento concluído e lembretes apenas perto do vencimento.',
    items: [
      { kind: 'MELHORIA', text: 'No dia do fechamento, o aviso informa que a fatura está fechada pelo ciclo cadastrado. Depois, só volta a lembrar perto do vencimento se houver saldo a pagar.' },
    ],
  },
  {
    version: '3.7.6',
    codeOnly: true,
    date: '28/11/2026',
    title: 'Alertas atualizados',
    summary: 'Avisos de faturas e cobranças acompanham a data e evitam duplicidades.',
    items: [
      { kind: 'CORRECAO', text: 'Alertas de faturas são atualizados conforme o dia e deixam de aparecer quando expiram ou quando a fatura é quitada.' },
      { kind: 'CORRECAO', text: 'O mesmo evento não gera registros repetidos, e dispensar um aviso de cobrança não silencia o próximo marco.' },
    ],
  },
  {
    version: '3.7.6',
    codeOnly: true,
    date: '28/11/2026',
    title: 'Valores e taxas mais legíveis',
    summary: 'Campos financeiros com símbolos integrados e melhor distribuição do espaço.',
    items: [
      { kind: 'MELHORIA', text: 'Juros exibem 30% ou 30,5% junto ao número, com campo mais amplo e digitação decimal.' },
      { kind: 'MELHORIA', text: 'Capital exibe R$ junto ao valor confirmado, preservando a digitação por centavos e a calculadora.' },
    ],
  },
  {
    version: '3.7.6',
    codeOnly: true,
    date: '28/11/2026',
    title: 'Ajuste seguro de capital',
    summary: 'Edição de capital com saldo negativo permitido e registro financeiro seguro.',
    items: [
      { kind: 'CORRECAO', text: 'Ajustes de capital podem deixar a fonte negativa após confirmação, sem bloquear a operação indevidamente.' },
      { kind: 'CORRECAO', text: 'Aumentos e reduções de capital são gravados em uma única operação, com juros do ciclo recalculados quando aplicável e mensagens claras de erro.' },
    ],
  },
  {
    version: '3.7.6',
    codeOnly: true,
    date: '27/11/2026',
    title: 'Carteira completa e visual novo',
    summary: 'Pendentes, previsto por conta, aviso de fatura no celular, exclusão definitiva, unificação com juros e ícones novos no app.',
    items: [
      { kind: 'NOVIDADE', text: 'Carteira: escolha o mês e veja a previsão de saldo, faturas, contas e receitas daquele mês. Meses passados mostram o que foi pago e o que ficou em aberto.' },
      { kind: 'NOVIDADE', text: 'Contas mostram o saldo de hoje e o previsto, separados.' },
      { kind: 'MELHORIA', text: 'Cartões: a fatura atual aparece em destaque, com situação, fechamento, vencimento e a próxima fatura.' },
      { kind: 'MELHORIA', text: 'Na fatura do cartão, os gastos por categoria aparecem em lista legível, sem texto cortado no celular.' },
      { kind: 'CORRECAO', text: 'Em Cartões, Próximas faturas passa a incluir as parcelas futuras informadas na abertura do cartão, fechando com o limite utilizado.' },
      { kind: 'CORRECAO', text: 'Juros, multa e demais taxas aceitam decimais como 25,5% sem deslocar a vírgula como nos valores em reais.' },
      { kind: 'MELHORIA', text: 'Botões e janelas com resposta mais suave ao toque e ícones próprios no formulário de contrato, respeitando a opção de reduzir movimento.' },
      { kind: 'MELHORIA', text: 'Em Suas contas, a conta com mais dinheiro aparece primeiro.' },
      { kind: 'MELHORIA', text: 'Botões Receita, Receber, Despesa, Pagar e Transferir da conta com fundo mais leve, no padrão da Carteira.' },
      { kind: 'MELHORIA', text: 'Campos curtos nos formulários (agência e dígito, conta e operação, datas, valores, taxas, vencimentos e horários) agora ficam lado a lado em vez de ocupar a tela inteira.' },
      { kind: 'CORRECAO', text: 'Corrigido o texto cortado no botão de escolher logotipo/imagem ao editar uma conta na Carteira.' },
      { kind: 'CORRECAO', text: 'Editar conta mostra o cartão já cadastrado e o limite real dele, sem perguntar de novo se a conta tem cartão.' },
      { kind: 'NOVIDADE', text: 'Na versão Web, organize a posição das abas direto na barra superior clicando no botão de grade e arrastando os botões (no celular, segue direto na barra inferior).' },
      { kind: 'MELHORIA', text: 'Removida a lista antiga de menus no Perfil; a organização das abas agora acontece direto nos botões da barra.' },
      { kind: 'MELHORIA', text: 'No Perfil, os campos Cidade e Estado (UF) agora ficam lado a lado também no celular.' },
      { kind: 'MELHORIA', text: 'Ícones dos botões e das abas animam de forma bem visível ao tocar, abrir ou passar o mouse.' },
      { kind: 'CORRECAO', text: 'O ícone do topo do Atendimento agora é o mesmo da aba Chat, no padrão das outras páginas.' },
      { kind: 'CORRECAO', text: 'Atendimento: abas Ativos e Clientes, Gerenciar conversas e botões do topo no mesmo padrão da Carteira.' },
      { kind: 'MELHORIA', text: 'Seletores do Painel, Simulador, Pix, cobrança diária e documentos jurídicos no mesmo padrão das abas da Carteira, com letra normal e ícones próprios.' },
      { kind: 'NOVIDADE', text: 'Em Editar cartão, escolha se quer receber no celular o aviso de fatura desse cartão.' },
      { kind: 'NOVIDADE', text: 'Notificação no celular, todo dia às 8h, quando a fatura vai fechar ou vencer, sem mostrar valores.' },
      { kind: 'NOVIDADE', text: 'Na unificação, escolha "Somar contratos e manter os juros": o principal é somado e os juros continuam todo mês.' },
      { kind: 'NOVIDADE', text: 'No extrato da fatura, toque em Selecionar para excluir vários lançamentos de uma vez.' },
      { kind: 'NOVIDADE', text: 'Registre entradas e saídas pendentes na conta e efetive quando acontecerem, inteiras ou em parte. Pendente não mexe no saldo.' },
      { kind: 'NOVIDADE', text: 'Veja o saldo previsto de cada conta até o fim do mês, na Visão geral.' },
      { kind: 'NOVIDADE', text: 'O sino avisa quando a fatura de um cartão vai fechar ou vencer nos próximos 3 dias.' },
      { kind: 'CORRECAO', text: 'Veredito do Auditor IA usa os mesmos números do Balanço e da Saúde da Carteira, e avisa quando o risco está concentrado.' },
      { kind: 'CORRECAO', text: 'O gráfico Evolução volta a mostrar as Saídas dos empréstimos novos.' },
      { kind: 'CORRECAO', text: 'Carteira: Compromissos agora somam o que vence nos próximos 30 dias, incluindo faturas do início do mês seguinte.' },
      { kind: 'CORRECAO', text: 'Cliente sem contrato em aberto mostra "Sem histórico" em vez de um risco antigo.' },
      { kind: 'MELHORIA', text: 'Cores do gráfico de status iguais às dos filtros, e os botões flutuantes não cobrem mais o fim da página.' },
      { kind: 'MELHORIA', text: 'Alertas com todos os ícones no mesmo quadro (foto, iniciais, logo do banco) e botões do topo iguais.' },
      { kind: 'MELHORIA', text: 'Barra de baixo com botões e ícones maiores, no mesmo padrão da Carteira.' },
      { kind: 'MELHORIA', text: 'Fontes de Capital com o logo do banco, faixa de cor e nomes no mesmo padrão das contas da Carteira.' },
      { kind: 'MELHORIA', text: 'Nomes compridos em botões pequenos (como categorias) passam devagar para ler inteiro.' },
      { kind: 'MELHORIA', text: 'Ícones da barra inferior, da Carteira e dos cabeçalhos ganham movimento ao trocar de tela. Na Carteira, o indicador desliza até a aba ativa.' },
      { kind: 'MELHORIA', text: 'Os anéis de gastos preenchem até o percentual de cada categoria quando entram na área visível.' },
      { kind: 'MELHORIA', text: 'Os atalhos para movimentar a conta ficam em três colunas no celular.' },
      { kind: 'MELHORIA', text: 'Categorias com ícones na Carteira. Em Movimentar conta, toque em Receita para registrar uma entrada ou cadastrar uma receita mensal.' },
      { kind: 'MELHORIA', text: 'Em Movimentar conta, marque Pago todo mês no formulário de Despesa para cadastrar uma recorrência.' },
      { kind: 'MELHORIA', text: 'No lançamento no cartão, a Data da Compra agora fica dentro do bloco Fatura do cartão, junto com o ciclo e os campos de parcelas lado a lado.' },
      { kind: 'MELHORIA', text: 'Saúde financeira, Contas, Cartões, Compromissos, Relatório e ações rápidas da Carteira atualizados para os ícones próprios.' },
      { kind: 'MELHORIA', text: 'Botões do topo de Clientes (Link de Inscrição, Excluir Vários e Novo Cliente) em altura uniforme, sem quebrar linha e com ícones próprios.' },
      { kind: 'MELHORIA', text: 'Receita, Receber, Despesa, Pagar e Transferir ganharam ícones próprios, e o extrato mostra o ícone da categoria.' },
      { kind: 'MELHORIA', text: 'Melhor contraste dos ícones nas abas Contratos/Balanço, nos filtros do painel (Todos, Pagos, etc.) e nas abas ativas do topo.' },
      { kind: 'MELHORIA', text: 'Removido o botão redundante de atualizar no cabeçalho do Extrato Financeiro, já coberto pelo gesto de puxar para atualizar.' },
      { kind: 'MELHORIA', text: 'Ícones próprios no menu, nas ações do contrato e da parcela, no painel, no jurídico, no simulador e no atendimento.' },
      { kind: 'MELHORIA', text: 'Ícones desenhados para cada área do app, no menu, nos cabeçalhos, nos filtros de contratos e no perfil.' },
      { kind: 'MELHORIA', text: 'A frente do cartão mostra Limite, Gasto e Restante lado a lado.' },
      { kind: 'MELHORIA', text: 'Escolha uma de 12 cores prontas para o cartão ou uma cor personalizada.' },
      { kind: 'MELHORIA', text: 'No celular, os atalhos da conta ocupam menos espaço.' },
      { kind: 'MELHORIA', text: 'Geral, Cartões, Contas e Pagar ganharam ícones próprios e coloridos.' },
      { kind: 'MELHORIA', text: 'Importar fatura e a linha do tempo usam o fechamento e o vencimento configurados em cada cartão.' },
      { kind: 'MELHORIA', text: 'Saldo inicial virou um botão simples, sem texto técnico.' },
      { kind: 'MELHORIA', text: 'Logos de bancos maiores e centralizados nas contas e nos cartões; o C6 e o Nubank ficam visíveis no fundo escuro.' },
      { kind: 'MELHORIA', text: 'Notificações mostram o logo do banco, a foto do cliente e uma cor para cada tipo de aviso.' },
      { kind: 'MELHORIA', text: 'O lançamento pendente agora tem botão próprio nas ações da conta; a lista só aparece quando há pendências.' },
      { kind: 'MELHORIA', text: 'Nome, CPF e dados bancários do titular saíram da tela principal e ficam em Editar conta.' },
      { kind: 'MELHORIA', text: 'Excluir uma compra do cartão, uma parcela ou uma movimentação da conta apaga o registro, sem deixar lançamento cancelado.' },
      { kind: 'MELHORIA', text: 'O que já foi pago ou está ligado a outro registro continua protegido e é desfeito pelo estorno próprio.' },
      { kind: 'CORRECAO', text: 'O aviso de fatura não aparece mais repetido.' },
    ],
  },
  {
    version: '3.5.3',
    codeOnly: true,
    date: '26/11/2026',
    title: 'Cartões, contas e importação',
    summary: 'Ciclo do cartão mais flexível, conta e cartão no mesmo cadastro, planilhas na importação e ajustes de tela.',
    items: [
      { kind: 'NOVIDADE', text: 'Importe extratos e faturas em CSV ou Excel (.xlsx), com leitura no próprio aparelho.' },
      { kind: 'NOVIDADE', text: 'Marque uma compra como fora do limite: ela continua na fatura, mas não consome o limite do cartão.' },
      { kind: 'NOVIDADE', text: 'Reabra uma fatura paga: o pagamento volta para a conta e as compras voltam a ficar pendentes, sem apagar o histórico.' },
      { kind: 'NOVIDADE', text: 'A Visão geral avisa quando a fatura de um cartão fecha nos próximos 3 dias.' },
      { kind: 'NOVIDADE', text: 'Escolha se a fatura fecha em um dia fixo ou alguns dias antes do vencimento.' },
      { kind: 'NOVIDADE', text: 'Vencimento em fim de semana ou feriado nacional pode passar para o próximo dia útil.' },
      { kind: 'NOVIDADE', text: 'Informe o fechamento real de uma fatura específica, sem mudar o cartão.' },
      { kind: 'MELHORIA', text: 'Quando o PDF tem senha, o campo para digitar aparece em destaque no lugar do erro.' },
      { kind: 'MELHORIA', text: 'No cadastro do cartão, escolha logo: sem conta, conta que já tem ou criar a conta junto.' },
      { kind: 'MELHORIA', text: 'No cadastro da conta, o cartão criado junto já aceita dia do fechamento, vencimento e bandeira.' },
      { kind: 'MELHORIA', text: 'Mudar fechamento ou vencimento do cartão vale da fatura aberta em diante; faturas anteriores continuam como estavam.' },
      { kind: 'CORRECAO', text: 'A opção de somar contratos agora informa corretamente que o saldo fica congelado, sem novos juros.' },
      { kind: 'CORRECAO', text: 'A janela de registrar recebimento ocupa a tela toda no celular, sem ficar deslocada.' },
      { kind: 'CORRECAO', text: 'O extrato recente do contrato não trava mais a rolagem da página e mostra os últimos lançamentos com opção de ver todos.' },
      { kind: 'CORRECAO', text: 'O extrato não mostra mais nomes técnicos em inglês e exibe valores no formato brasileiro.' },
      { kind: 'CORRECAO', text: 'O resumo Capital, Encargos e Valor original aparece alinhado em uma linha.' },
      { kind: 'CORRECAO', text: 'Contratos com mais de uma fonte de capital voltam a registrar a saída de cada fonte; no cartão, a compra usa a data do empréstimo.' },
      { kind: 'CORRECAO', text: 'Levar o restante da fatura para a próxima ou parcelá-lo voltou a funcionar.' },
      { kind: 'CORRECAO', text: 'Antecipar parcelas mantém a compra e a numeração original; o desconto aparece como crédito na fatura.' },
      { kind: 'CORRECAO', text: 'Excluir só uma parcela, ou ela e as seguintes, não recria mais a compra e preserva as parcelas pagas.' },
    ],
  },
  {
    version: '3.5.0',
    codeOnly: true,
    date: '25/11/2026',
    title: 'Regras da fatura em vigor',
    summary: 'As correções de fatura, edição de lançamento e data de empréstimo no cartão passaram a valer no servidor.',
    items: [
      { kind: 'CORRECAO', text: 'Compras vão para a fatura da data da compra; compra feita no dia do fechamento entra na fatura seguinte.' },
      { kind: 'CORRECAO', text: 'Trocar só a descrição, a categoria ou a observação de um lançamento não refaz mais as parcelas.' },
      { kind: 'CORRECAO', text: 'Empréstimos novos pagos no cartão geram a compra com a data do empréstimo.' },
    ],
  },
  {
    version: '3.5.0',
    codeOnly: true,
    date: '25/11/2026',
    title: 'Cartões lado a lado no computador',
    summary: 'No computador os cartões aparecem juntos, com medidor de limite; empréstimos pagos no cartão usam a data do empréstimo.',
    items: [
      { kind: 'MELHORIA', text: 'No computador, todos os cartões aparecem lado a lado: clique para escolher, use as setas para trocar e veja o verso por botão.' },
      { kind: 'NOVIDADE', text: 'Cada cartão mostra o gasto, o limite disponível e uma barra com quanto do limite já foi usado.' },
      { kind: 'MELHORIA', text: 'O cartão ficou mais limpo: proporção real, logotipo discreto e sem informações vazias na frente; titular e validade ficam no verso.' },
      { kind: 'CORRECAO', text: 'Empréstimo pago no cartão passa a gerar a compra com a data do empréstimo, e não com a data em que foi digitado.' },
    ],
  },
  {
    version: '3.5.0',
    codeOnly: true,
    date: '24/11/2026',
    title: 'Carteira: faturas e categorias mais claras',
    summary: 'Ciclos mais fiéis ao banco, categorias visuais e lançamentos rápidos mais claros.',
    items: [
      { kind: 'NOVIDADE', text: 'A fatura do cartão mostra os gastos por categoria, com ícone e anel medidor.' },
      { kind: 'NOVIDADE', text: 'O detalhe da conta mostra as despesas do mês por categoria, com gasto médio por dia.' },
      { kind: 'MELHORIA', text: 'Na nova despesa, a categoria é escolhida por ícones.' },
      { kind: 'MELHORIA', text: 'O relatório ganhou um gráfico de rosca por categoria.' },
      { kind: 'MELHORIA', text: 'A Visão geral mostra as despesas por categoria com ícone e anel medidor.' },
      { kind: 'CORRECAO', text: 'Despesas pagas pela conta passam a contar no resumo de gastos do mês, que antes mostrava só o cartão.' },
      { kind: 'MELHORIA', text: 'Importações reconhecem mais categorias, como juros e encargos do cartão, impostos e assinaturas digitais.' },
      { kind: 'CORRECAO', text: 'Editar a descrição ou a categoria de uma compra parcelada não renumera mais as parcelas.' },
      { kind: 'CORRECAO', text: 'Compra feita antes do fechamento e lançada depois entra na fatura certa, enquanto ela ainda não venceu nem foi paga.' },
      { kind: 'CORRECAO', text: 'Compra feita no dia do fechamento passa para a fatura seguinte, como no banco.' },
      { kind: 'CORRECAO', text: 'Sobras de faturas antigas não ocupam mais o lugar da fatura atual.' },
      { kind: 'CORRECAO', text: 'A previsão do mês passa a considerar faturas e contas atrasadas ainda não pagas.' },
      { kind: 'MELHORIA', text: 'O disponível informado pelo banco é atualizado com as compras lançadas depois dele.' },
      { kind: 'MELHORIA', text: 'A fatura do cartão mostra o valor lançado em destaque, é nomeada pelo mês de vencimento e abre na fatura a pagar.' },
      { kind: 'MELHORIA', text: 'O disponível do cartão é identificado como tal, e o aviso da fatura só aparece quando há diferença que as compras novas não explicam.' },
      { kind: 'CORRECAO', text: 'A edição de compra importada reconstrói somente as parcelas restantes, sem criar parcelas acima do total.' },
      { kind: 'CORRECAO', text: 'A conferência da fatura desconta pagamentos feitos após a referência bancária.' },
      { kind: 'CORRECAO', text: 'A edição reduz compromissos acima do limite e vencimentos informados respeitam o mês mínimo de abertura.' },
      { kind: 'CORRECAO', text: 'Tocar em Carteira com um cartão ou conta abertos agora retorna à Visão geral da Carteira, sem sair para o Painel.' },
      { kind: 'CORRECAO', text: 'Campo de valor bloqueia letras ao digitar ou colar, aceitando somente números e operações válidas.' },
      { kind: 'MELHORIA', text: 'A categoria da despesa muda automaticamente conforme a descrição (como Google, Uber ou Farmácia), respeitando alterações manuais.' },
      { kind: 'CORRECAO', text: 'Em fatura fechada ou vencida, a data da compra fica limitada até o fechamento com aviso curto e objetivo.' },
      { kind: 'MELHORIA', text: 'Busca e resultado/total ficam na mesma linha horizontal no celular e no computador, nas contas e na fatura do cartão.' },
    ],
  },
  {
    version: '3.5.0',
    codeOnly: true,
    date: '23/11/2026',
    title: 'Resumo mais legível nos cartões de empréstimo',
    summary: 'Capital, encargos e valor original aparecem em áreas próprias no cartão expandido.',
    items: [
      { kind: 'MELHORIA', text: 'O cabeçalho separa os valores do resumo e deixa o principal mais fácil de localizar.' },
    ],
  },
  {
    version: '3.5.0',
    codeOnly: true,
    date: '23/11/2026',
    title: 'Carregamento mais resiliente no PWA',
    summary: 'Falhas no cache local não impedem mais abrir páginas online.',
    items: [
      { kind: 'CORRECAO', text: 'Páginas carregadas sob demanda continuam abrindo quando o navegador não consegue ler ou gravar um arquivo no cache.' },
    ],
  },
  {
    version: '3.5.0',
    codeOnly: true,
    date: '22/11/2026',
    title: 'Limite bancário estável na Carteira',
    summary: 'Evita exibir um limite estimado temporário ao abrir o cartão.',
    items: [
      { kind: 'CORRECAO', text: 'Referência bancária já registrada aparece desde o primeiro carregamento do cartão.' },
      { kind: 'MELHORIA', text: 'Na ausência de referência em cache, a tela informa que está conferindo antes de apresentar estimativas.' },
    ],
  },
  {
    version: '3.5.0',
    codeOnly: true,
    date: '22/11/2026',
    title: 'Atalhos Android e leitura do estado',
    summary: 'Toque na notificação abre a Carteira; botões lançam gasto ou entrada.',
    items: [
      { kind: 'CORRECAO', text: 'O toque fora dos dois atalhos abre a Visão geral da Carteira, não o formulário de despesa.' },
      { kind: 'MELHORIA', text: 'A situação do canal é reconsultada ao voltar do Android e informa quando as notificações estiverem bloqueadas.' },
    ],
  },
  {
    version: '3.5.0',
    codeOnly: true,
    date: '22/11/2026',
    title: 'Destaque de notificações Android',
    summary: 'Ajuste do destaque e acesso à prioridade definida no aparelho.',
    items: [
      { kind: 'CORRECAO', text: 'O destaque da notificação não é mais silenciado artificialmente pelo próprio aplicativo.' },
      { kind: 'MELHORIA', text: 'O Perfil informa a importância da notificação e abre sua configuração no Android.' },
    ],
  },
  {
    version: '3.5.0',
    codeOnly: true,
    date: '22/11/2026',
    title: 'Valores coerentes e navegação por etapas na Carteira',
    summary: 'Limites bancários e estimativas identificados corretamente, com Voltar pelo histórico da Carteira.',
    items: [
      { kind: 'CORRECAO', text: 'O limite exibido na Visão geral acompanha a referência datada da tela Cartões; sem referência válida, aparece como estimado.' },
      { kind: 'MELHORIA', text: 'Os totais de cartões identificam quando somam valores informados pelo banco e valores estimados. A Visão geral revalida os dados ao entrar.' },
      { kind: 'CORRECAO', text: 'Voltar agora percorre cartão, lista de Cartões, Visão geral e Painel. A navegação das contas recebe o mesmo tratamento.' },
    ],
  },
  {
    version: '3.5.0',
    commit: '3c297100200e947a3580405779a53ce9d4714b02',
    date: '22/11/2026',
    title: 'Cartões, empréstimos e atalhos do Android',
    summary: 'Conciliação de compras já feitas no cartão, informações bancárias mais claras e notificação de lançamento rápido simplificada.',
    items: [
      { kind: 'CORRECAO', text: 'Empréstimos financiados por cartão não descontam novamente o capital da fonte. Compras já cobradas podem ser registradas mediante data, valor e identificação bancária.' },
      { kind: 'MELHORIA', text: 'O limite informado pelo banco tem data e identificação próprias e não é confundido com o limite estimado pelos lançamentos.' },
      { kind: 'CORRECAO', text: 'Diferenças de fatura passam a descontar créditos e estornos, sem contá-los como novas compras.' },
      { kind: 'MELHORIA', text: 'Lançamento rápido foi movido para Preferências & Menus. A notificação Android agora tem texto reduzido, ações distintas e destaque opcional silencioso.' },
    ],
  },
  {
    version: '3.5.0',
    commit: 'dd4cd9b8c76ae05e72697cbffde913402f665bbd',
    date: '21/11/2026',
    title: 'Pesquisa, faturas e cartões mais organizados',
    summary: 'Busca mais abrangente e menos informações repetidas na Carteira, com ajustes para utilização no Android.',
    items: [
      { kind: 'MELHORIA', text: 'Extratos permitem buscar valores e datas. Pesquisa de contratos foi ajustada para não ficar encoberta pelo teclado no Android.' },
      { kind: 'MELHORIA', text: 'Fatura atual em destaque; dados secundários recolhidos em Detalhes e Valores do banco.' },
      { kind: 'CORRECAO', text: 'Logotipos de bancos e cartões reaproveitados nos seletores e lançamentos; transferências exibem conta de origem e saldo.' },
      { kind: 'CORRECAO', text: 'Registro manual de despesas com tratamento de espera e sugestões de categoria pela descrição.' },
    ],
  },
  {
    version: '3.5.0',
    commit: '66972c275',
    date: '20/11/2026',
    title: 'Organização e conciliação da Carteira',
    summary: 'Aprimoramentos de navegação, extratos e tratamento auditável de operações financiadas por cartão.',
    items: [
      { kind: 'MELHORIA', text: 'Navegação entre contas, revisão de descrições financeiras e edição com histórico.' },
      { kind: 'CORRECAO', text: 'Desembolsos financiados por cartão não devem aparecer como gastos de conta bancária.' },
      { kind: 'CORRECAO', text: 'Mecanismos auditáveis para tratar débitos duplicados relacionados a empréstimos financiados no cartão.' },
    ],
  },
  {
    version: '3.5.0',
    date: '19/11/2026',
    title: 'Minha Carteira liberada para todos e melhorias em faturas',
    summary: 'A gestão pessoal de contas, cartões e faturas agora está disponível para todos os usuários autenticados, com leitura local de extratos e alertas mais precisos.',
    items: [
      { kind: 'NOVIDADE', text: 'Minha Carteira liberada para todos os perfis autenticados, com isolamento individual de contas, cartões, despesas e faturas.' },
      { kind: 'NOVIDADE', text: 'Nova tela de Histórico de Atualizações no Perfil para acompanhar as novidades de cada versão.' },
      { kind: 'MELHORIA', text: 'Importação de faturas e extratos em arquivos OFX e PDF com texto 100% local no dispositivo, com busca por descrição, data, valor ou parcela e comparação automática com o total da fatura.' },
      { kind: 'MELHORIA', text: 'Lançamentos e parcelamentos no cartão passam a usar a fatura aberta atual como padrão, preservando a data original da compra e evitando gravações acidentais em faturas antigas.' },
      { kind: 'MELHORIA', text: 'Confirmações internas no lugar de janelas nativas do navegador e contraste aprimorado nos ícones de calendário no tema escuro.' },
      { kind: 'CORRECAO', text: 'Alertas de contratos já quitados ou encerrados não são mais exibidos após a baixa da parcela.' },
      { kind: 'CORRECAO', text: 'Detector de faturas ampliado para Bradesco, PicPay, Santander, Banco do Brasil, Inter e Caixa, evitando falsos alertas de banco divergente.' },
    ],
  },
  {
    version: '3.4.0',
    date: '16/11/2026',
    title: 'Janelas suspensas, extrato geral das contas e digitação por centavos',
    summary: 'Navegação mais enxuta no celular e experiência padronizada para digitação de valores monetários em toda a plataforma.',
    items: [
      { kind: 'NOVIDADE', text: 'Extrato geral das contas na Carteira com busca rápida e navegação direta para o detalhe da conta.' },
      { kind: 'MELHORIA', text: 'Ações de contas e importação de faturas passaram a abrir em janelas suspensas adaptadas ao teclado no celular.' },
      { kind: 'MELHORIA', text: 'Calculadora monetária padronizada com deslocamento automático de centavos em expressões e colagem de valores em reais.' },
      { kind: 'MELHORIA', text: 'Seleção de conta ou fonte de destino opcional no recebimento de parcelas e saques de lucro.' },
    ],
  },
  {
    version: '3.3.0',
    date: '14/11/2026',
    title: 'Lançamentos fixos embutidos na conta e padronização de datas',
    summary: 'Receitas e despesas recorrentes agora ficam organizadas dentro de cada conta, com datas de negócio alinhadas ao fuso de Manaus.',
    items: [
      { kind: 'NOVIDADE', text: 'Receitas fixas e despesas recorrentes integradas diretamente no detalhe da conta de origem ou destino.' },
      { kind: 'MELHORIA', text: 'Datas de vencimento de acordos, contas a pagar e régua de cobrança padronizadas no calendário de Manaus.' },
      { kind: 'MELHORIA', text: 'Nova apresentação na tela de entrada explicando o fluxo completo de gestão de contratos, fontes e carteira.' },
    ],
  },
];
