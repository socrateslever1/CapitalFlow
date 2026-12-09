# Auditoria unslop: CapitalFlow

Auditoria somente de código. Nenhum arquivo do projeto foi editado. Nenhum render visual foi feito.

## Método e limites

- Contagens por padrão de busca (ripgrep), não por leitura linha a linha. Onde a leitura foi parcial, a classificação está marcada como **provisória**.
- Padrão "estreito": `animate-pulse`, `transition-all`, `shadow-[`, `bg-gradient`, `text-transparent`, `text-gradient`, emojis e `!` em texto de interface.
- Padrão "amplo": padrão estreito + `uppercase` + `font-black` + `font-extrabold`. Inclui muitos rótulos que são só `uppercase` em formulários, então sobe a contagem sem indicar um sinal de slop por si só.
- A contagem da ClientsPage foi 39 com o padrão estreito e 71 com o amplo. Esta tabela usa o amplo quando o número aparece, e diz qual padrão foi usado.
- Contagens de carteira (`features/wallet/pages`), padrão amplo: WalletCardsPage 56, WalletBankNotificationsPage 11, WalletPayablesPage 10, WalletAccountsPage 8, WalletIntegrationsPage 7, WalletOverviewPage 15, WalletReportPage 5, WalletIncomePage 3, WalletChargePage 0.
- Números de WalletOverviewPage variam: 17 em um padrão mais largo, 15 no padrão amplo desta rodada.

## Conflito com DESIGN.md (decisão do usuário)

`DESIGN.md` documenta como identidade a existir justamente vários sinais que a skill unslop remove:

- títulos em caixa alta, com tracking largo e peso 900 (`page-title`, `card-title`, `PageHeader`);
- cabeçalho de modal com gradiente azul, slate e esmeralda, e título com `bg-clip-text`;
- brilhos coloridos (`shadow-[0_0_10px_rgba(59,130,246,0.5)]` em `StatCard`);
- `animate-pulse` em ícones de estado vazio.

O próprio `DESIGN.md` diz: "Não transformar esta documentação em autorização para redesenhar, normalizar ou alterar a interface existente." Por isso esta auditoria **não resolve o conflito**. Três opções, para decidir antes de qualquer edição:

1. **Manter a identidade atual** e aplicar só o que não é identidade: texto de copy, `transition-all`, sombras e brilhos fora de componentes-base, e sinais de polimento em telas isoladas.
2. **Aplicar unslop completo** nos componentes compartilhados (`Modal`, `StatCard`, `PageHeader`, `Button`) e atualizar `DESIGN.md` para refletir a nova direção.
3. **Aplicar em telas isoladas primeiro** (landing page, depois telas de carteira), sem tocar em componentes compartilhados até a decisão.

Recomendação: opção 3, com a landing page como piloto, porque é a única tela classificada como pesada e fica isolada.

## 1. Tabela de telas

Classificação: **pesado** (slop pesado), **leve** (polimento), **ok**. "Provisório" = não lido por completo.

| Tela | Arquivo | Classificação | Principais sinais |
|---|---|---|---|
| Landing comercial | `pages/Public/CommercialLandingPage.tsx` | **pesado** | Título com gradiente de texto (`text-gradient`, `text-gradient-purple`); pílula de 9px em caixa alta; mockup com texto de placeholder e sombra `shadow-2xl shadow-black/80`; ícone `Zap` com `animate-pulse`; CTA em `uppercase text-xs`; `transition-all`; três cards de recursos idênticos; copy de "validade jurídica inquestionável" (claim não verificável); título "Recursos Construídos para Escalar" (chavão) |
| Autenticação | `features/auth/AuthScreen.tsx` | leve | Botões `font-black uppercase` (L464, L543, L552, L562, L569, L793, L799, L819); `shadow-lg` em botões (L543, L552); título `text-[26px] font-black uppercase tracking-tight` (L739); rótulo `uppercase tracking-[0.16em]` (L742) |
| Dashboard (pages) | `pages/DashboardPage.tsx` | leve | `transition-all font-black uppercase tracking-wider` em botões (L96, L127); `animate-pulse` no ícone de estado vazio (L143); cabeçalhos em caixa alta (L236, L253, L260); rótulos de stat `text-[9px] font-black uppercase` (L286, L305, L326, L346). Skeletons (L60–77) são normais |
| Dashboard (features) | `features/dashboard/pages/DashboardPage.tsx` | provisório, leve | 2 hits no padrão amplo. Não confirmado se é a rota ativa; verificar qual `DashboardPage` está em uso |
| Navegação principal | `layout/NavHub.tsx` | leve | `transition-all` (L91, L114); rótulos `text-[11px] font-black uppercase tracking-widest` (L119, L130, L136); textos fixos "Simulador" e "Extrato" fora de i18n (L130, L136) |
| Clientes | `pages/ClientsPage.tsx` | leve | 71 hits no padrão amplo (39 no estreito). Toasts com `!` (L189, L196, L210: "copiado com sucesso!"); "Documento Jurídico Criado com Sucesso!" em caixa alta (L758); botão `text-[9px] font-black uppercase` (L773); Não lida por completo |
| Relatórios | `features/reports/pages/ReportsPage.tsx` | leve (provisório) | Barra com `bg-gradient-to-r from-indigo-600 to-indigo-400` e `shadow-[0_0_10px_rgba(79,70,229,0.3)]` (L246); copy "Sua saúde financeira está excelente!" com `!` (L268); 32 hits no padrão amplo. Não lida por completo |
| Carteira: visão geral | `features/wallet/pages/WalletOverviewPage.tsx` | leve | Skeleton com `animate-pulse` (L264, normal); 15 hits no padrão amplo. Não lida por completo |
| Carteira: cartões | `features/wallet/pages/WalletCardsPage.tsx` | **pesado (provisório)** | 56 hits no padrão amplo, o maior da carteira. Não lida. Pode ser só densidade de formulário; confirmar antes de classificar |
| Carteira: notificações bancárias | `features/wallet/pages/WalletBankNotificationsPage.tsx` | leve (provisório) | 11 hits no padrão amplo. Não lida |
| Carteira: contas a pagar | `features/wallet/pages/WalletPayablesPage.tsx` | leve (provisório) | 10 hits no padrão amplo. Não lida |
| Carteira: contas | `features/wallet/pages/WalletAccountsPage.tsx` | leve (provisório) | 8 hits no padrão amplo. Não lida |
| Carteira: integrações | `features/wallet/pages/WalletIntegrationsPage.tsx` | leve (provisório) | 7 hits no padrão amplo. Não lida |
| Carteira: relatório | `features/wallet/pages/WalletReportPage.tsx` | leve (provisório) | 5 hits no padrão amplo. Não lida |
| Carteira: receitas | `features/wallet/pages/WalletIncomePage.tsx` | ok (provisório) | 3 hits no padrão amplo. Não lida |
| Carteira: cobrança | `features/wallet/pages/WalletChargePage.tsx` | ok (provisório) | 0 hits no padrão amplo. Não lida |
| Administração da plataforma | `pages/PlatformAdminPage.tsx` | leve (provisório) | 30 hits no padrão amplo, mas 0 no padrão estreito: sinal de rótulo em caixa alta, não de efeito. Não lida |
| Jurídico | `pages/LegalPage.tsx` | leve (provisório) | 47 hits no padrão amplo; cabeçalho com gradiente `from-blue-950/80 via-slate-900 to-rose-950/80`, borda `border-2` e `shadow-xl` (L243); títulos "Documentos jurídicos" (L370). Não lida |

Componentes compartilhados, corrigir uma vez:

| Componente | Arquivo | Sinais |
|---|---|---|
| StatCard | `components/StatCard.tsx` | `transition-all duration-300` (L44) com `hover:border-${colorBase}-500/40` dinâmico; título `font-black uppercase tracking-[0.15em]` (L61); rótulo `text-[8px]` (L69); rótulo `text-[9px]` (L84); brilho `shadow-[0_0_10px_rgba(59,130,246,0.5)]` na barra (L90) |
| Modal | `components/ui/Modal.tsx` | Cabeçalho `bg-gradient-to-r from-blue-950/50 via-slate-900 to-emerald-950/30` (L140); linha de topo em gradiente (L141); título com `bg-clip-text text-transparent` (L147); rótulo `text-[11px] font-bold uppercase` (L183) |
| PageHeader | `components/ui/PageHeader.tsx` | Título e subtítulo em caixa alta (L29, L32) |
| WalletPageFrame | `features/wallet/components/WalletPageFrame.tsx` | `animate-pulse` no skeleton (L30). Normal, não é slop |

## 2. Direção proposta por tela

Base comum: o produto é gestão de recebíveis e clientes para crédito. O mundo é o do livro-caixa e do extrato: papel de registro, linhas finas, números alinhados. Caráter: **sóbrio, exato, confiável**. Assinatura: uma linha fina de lançamento (uma régua de extrato) usada em listas e no cabeçalho de seções de dinheiro. Momentos de cor: gráfico de fluxo e o documento gerado (contrato, recibo), que já são o conteúdo central.

**Landing comercial (pesado)**
- Personagem: contabilidade limpa, com calor de papel. Não tecnológico.
- Assinatura: a régua de extrato, como divisor entre a dor (inadimplência) e a solução.
- Momentos de cor: um mockup real da carteira com dados plausíveis (valores e nomes fictícios, sem dados reais) como única peça rica. Cards de recursos saem da repetição: um card maior com o exemplo de cobrança, e dois menores e diferentes.
- Hero: texto alinhado à esquerda, título curto e específico, sem gradiente. Um CTA principal e um link secundário de login.

**Autenticação (leve)**
- Personagem: formal e direta, como um formulário de banco.
- Assinatura: a régua fina no cabeçalho do formulário.
- Momentos de cor: nenhum. Manter o fundo neutro.

**Dashboard (leve)**
- Personagem: número primeiro, sem enfeite.
- Assinatura: a régua de extrato nos rótulos de seção.
- Momentos de cor: o gráfico principal de fluxo, com uma série em destaque e o resto em tons neutros.

**Navegação principal (leve)**
- Personagem: densa e quieta.
- Assinatura: nenhuma. Navegação não deve competir.
- Momentos de cor: nenhum.

**Clientes (leve)**
- Personagem: lista de pessoas com status claro.
- Assinatura: status como ponto pequeno, não como badge colorido.
- Momentos de cor: o documento jurídico gerado, com a prova visível.

**Relatórios (leve)**
- Personagem: análise que fala com clareza.
- Assinatura: escala de inadimplência em uma linha.
- Momentos de cor: o gráfico de inadimplência ao longo do tempo, uma cor com sentido.

**Carteira (todas)**
- Personagem: extrato e saldo, sem chrome.
- Assinatura: a régua de lançamento em listas de transações.
- Momentos de cor: a visão geral, com o saldo e o gráfico de entradas e saídas.

**Administração e jurídico (leve)**
- Personagem: tabela e documento. Ferramenta de trabalho, não vitrine.
- Assinatura: nenhuma além da régua nos cabeçalhos.
- Momentos de cor: nenhum. Manter neutro.

## 3. Ordem de passadas recomendada

As nove passadas da skill, na ordem: Espaçamento → Cor → Ícones → Copy → Tipo → Layout → Detalhes → Visuais → Movimento.

**Antes de tudo: componentes compartilhados.** Corrigir `Modal`, `StatCard` e `PageHeader` uma vez, e travar o padrão em `tests/architecture/` (rodar com `npm run test:architecture`). Isso depende da decisão sobre o conflito com DESIGN.md.

**Landing comercial (pesado):** todas as nove passadas.
1. Espaçamento: grade de 4px, cards com o mesmo padding.
2. Cor: remover gradiente de texto e sombra `shadow-black/80`.
3. Ícones: `Zap` sem `animate-pulse`; manter um ícone da biblioteca do projeto.
4. Copy: remover "inquestionável" e "Recursos Construídos para Escalar"; corrigir a pílula.
5. Tipo: título em peso 500 a 600 e sentence case.
6. Layout: hero assimétrico, texto à esquerda, mockup com pelo menos metade da largura.
7. Detalhes: três cards diferentes; focus visível.
8. Visuais: um mockup real no lugar do placeholder. Nenhuma imagem gerada sem pedido.
9. Movimento: trocar `transition-all` por propriedades específicas.

**Autenticação, Dashboard, Navegação, Clientes, Relatórios (leves):** polimento.
1. Espaçamento: padronizar paddings e alturas de linha da navegação.
2. Cor: remover `shadow-lg` e brilhos.
3. Copy: remover `!` dos toasts e dos textos de relatório.
4. Tipo: `font-black uppercase` para sentence case em peso 500 a 600.
5. Detalhes: rótulos de stat em tamanho mínimo de 11px.
6. Movimento: `transition-all` para propriedades específicas.
Passadas de visuais e de layout não se aplicam a essas telas.

**Carteira:** mesma ordem das leves. WalletCardsPage primeiro, depois de ler o arquivo inteiro.

**Administração e jurídico:** ler o arquivo inteiro antes; passadas 1, 4 e 9 costumam bastar.

**Componentes compartilhados:** ordem 1, 2, 4, 5, 9. Cada mudança com teste de arquitetura.

## 4. O que não foi verificado visualmente

- Nenhuma tela foi renderizada. Todas as classificações vêm de busca por padrão em código.
- Contagens de telas não lidas são indicativas. Classificações marcadas como provisórias dependem de leitura completa.
- Não está verificado qual `DashboardPage` é a rota ativa.
- Não foram medidos contraste, tamanho de toque, foco ou comportamento em zoom. Isso precisa de uma passada visual.
- Não foi confirmado se as claims da landing ("validade jurídica inquestionável") são verdadeiras. Precisa de confirmação do usuário antes de qualquer alteração.
