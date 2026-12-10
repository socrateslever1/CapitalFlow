# Loja de módulos por perfil

## Intenção

Organizar o CapitalFlow em um núcleo de empréstimos com funções essenciais sempre disponíveis e módulos opcionais que cada perfil pode instalar ou desinstalar pela Loja. “Instalar” habilita uma função já entregue no CapitalFlow; não baixa código executável. A Loja também será o ponto de entrada para futuras ferramentas publicadas no produto.

## Regras confirmadas pelo proprietário

- Quem já usa o sistema continua com a configuração atual.
- Novos perfis começam somente com o necessário para operar empréstimos.
- Cada usuário organiza os módulos do próprio perfil.
- Desinstalar remove acesso e navegação do módulo, mas preserva seus dados.
- Jurídico, Simulador, Minha Carteira e Chat são opcionais para novos perfis.
- SimpleCapital só entra quando o proprietário avisar que sua integração está pronta.

## Núcleo proposto

Manter sempre disponível Painel Geral, Clientes, Contratos e seus detalhes, Capital e Configurações. Estes recursos não podem ser desinstalados. O núcleo conserva cadastro, contratação, acompanhamento de parcelas e recebimentos. Áreas auxiliares sem as quais esse ciclo funciona não entram no pacote básico de novos perfis na primeira etapa.

## Experiência

- O cabeçalho da gaveta usa **Módulos** como título principal, sem repetir o nome do aplicativo, e um ícone próprio que represente blocos modulares.
- A lateral mostra os módulos instalados e oferece acesso à Loja e Configurações.
- Cada módulo instalado tem uma ação visível e nomeada **Desinstalar** na própria linha. A Loja lista os módulos disponíveis com **Instalar** e os instalados com **Desinstalar**; não depende de ícone sem rótulo ou de status passivo. O salvamento é confirmado; falha de rede não muda o estado visual para sucesso.
- A instalação aparece na navegação desktop e móvel. Desinstalar oculta o módulo e bloqueia sua abertura por rota direta, oferecendo retorno ao núcleo ou à Loja.
- Se desinstalar o módulo aberto, a tela fecha e a navegação segue para a Loja; o estado é revalidado ao voltar ao app.
- Reinstalar recupera acesso aos dados existentes. Nenhuma operação financeira ou dado do módulo é apagado.
- Em novos perfis, o catálogo começa com o núcleo; os quatro módulos opcionais começam não instalados. Perfis existentes recebem preferências que preservam as opções atualmente disponíveis.

## Limites e segurança

- Estado das instalações pertence à identidade autenticada que usa o perfil e sincroniza entre dispositivos via Supabase.
- A preferência de instalação fica numa tabela própria e separada de `user_modulos`, `profile_feature_access` e flags administrativas. `user_modulos` continua como autorização de backend/Carteira; marcar um item como instalado não concede licença, privilégio financeiro nem acesso a dados de outro usuário.
- A tabela existente `user_modulos` tem escrita self-service revogada e é consultada por RPCs financeiras. A Loja não reabre sua escrita nem muda essas RPCs; usa a tabela de preferências somente para estado e navegação do app.
- Se a autorização administrativa de um módulo estiver negada, a Loja informa “Acesso não liberado” e impede instalá-lo. A preferência de instalação não concede autorização de servidor.
- O catálogo de módulos disponíveis fica registrado no código nesta primeira fase; a Store não carrega plugins arbitrários nem executa código enviado por terceiros.
- A instalação controla navegação e acesso à interface, sem substituir RLS e autorização já exigidas pelos dados do módulo.
- Sem cobrança ou plano pago nesta etapa. Sem alteração de dados financeiros, contratos, ledger ou histórico.
- Módulos futuros só aparecem como instaláveis após seu código, rotas e autorização estarem prontos. SimpleCapital fica fora desta implementação.

## Abordagens consideradas

1. **Campo de lista no perfil:** menor mudança, mas mistura instalação de produto com dados cadastrais e dificulta crescer o catálogo.
2. **Tabela separada de instalações por perfil (recomendação):** mantém a relação usuário–módulo explícita, permite políticas RLS próprias e cresce para ferramentas futuras sem transformar uma coluna de perfil em catálogo.
3. **Flags administrativas existentes:** não representam uma escolha feita pelo próprio usuário e seus padrões globais não distinguem perfis antigos de novos; não atende a regra solicitada.

**Escolha técnica proposta:** tabela separada ligada a `auth.users`, usando `auth.uid()` como chave de isolamento, em linha com a tabela atual `user_modulos`. Uma migration preencherá o estado dos usuários existentes para preservar as opções atuais e deixará novas identidades sem módulos opcionais. A instalação é uma preferência de navegação, separada da autorização para dados. A migration será revisada e testada localmente; aplicá-la no Supabase remoto continua uma etapa explícita, depois de validar schema, políticas e compatibilidade.

## Critérios de aceite

1. Perfil existente mantém os módulos disponíveis antes da atualização.
2. Perfil novo usa o núcleo e não vê módulos opcionais até instalá-los.
3. Instalar/desinstalar salva no Supabase e sobrevive a novo login e outro dispositivo.
4. Módulo desinstalado não abre por navegação direta; reinstalar restaura acesso.
5. Dados e histórico do módulo permanecem intactos após desinstalar e reinstalar.
6. Um perfil não consegue consultar ou alterar instalações de outro perfil.
7. Desktop e Android/WebView apresentam os mesmos módulos e estados.
8. Jurídico, Simulador, Minha Carteira e Chat funcionam como módulos opcionais; SimpleCapital não aparece como instalável.
9. `FLOW`/Inteligência e `REPORTS`/DRE permanecem como estão para perfis existentes e não fazem parte do núcleo nem do catálogo inicial de novos perfis.

## Fora de escopo

Cobrança, marketplace de terceiros, execução/instalação de código remoto, remoção física de funcionalidades do bundle, migração de dados financeiros e ativação do SimpleCapital.

## Decisões do construtor

- Usar a identidade autenticada como chave de instalação por perfil, pois os módulos atuais e suas regras de acesso já se vinculam a `auth.uid()`.
- Manter preferências da Loja distintas de entitlements administrativos e de acesso aos dados, pois o banco proíbe self-service na tabela sensível `user_modulos`.
- O núcleo proposto é o menor fluxo visível de operação: Painel, Clientes, Contratos e Capital. Áreas auxiliares não nomeadas pelo proprietário ficam fora da migração inicial e não são removidas de usuários atuais.
- Perfis existentes recebem instalados os quatro módulos nomeados que já estavam disponíveis; no caso da Carteira, respeitar também o bloqueio administrativo existente.
- Desinstalar o módulo atualmente aberto redireciona a mesma sessão à Loja. Módulo sem autorização administrativa mostra bloqueio, sem declarar instalação bem-sucedida.
- A Loja mostra somente os quatro módulos nomeados. As preferências ocultas `intelligence` e `reports` preservam essas rotas para perfis existentes; perfis novos não recebem tais registros e ficam fora do catálogo inicial.

## Decisão de compatibilidade na implementação

A tabela de preferências também aceita `reports` e `intelligence` como chaves internas. A migration as preenche para identidades já existentes, junto com as opções atuais; o catálogo nunca as exibe. Identidades criadas depois da migration não recebem esses registros. Assim, as funções antigas permanecem como estão para os atuais sem entrar no pacote básico de novos usuários.

## Aprovação e limite de aplicação

Desenho aprovado pelo proprietário em 10/12/2026: iniciar implementação da Loja com instalação e desinstalação explícitas por perfil, cabeçalho “Módulos” com ícone próprio e preservação de dados. A autorização cobre criar e validar a migration como parte da feature; aplicar no Supabase remoto só depois de inspecionar o alvo e os gates locais, sem executar alteração de dados financeiros.
