# Captura de notificações bancárias — Android

## Objetivo e limites
O módulo `WalletBankNotifications` é nativo Android, **opt-in** e isolado da LLM.
O Android requer autorização manual em **Configurações > Acesso a notificações**.
A permissão é abrangente no sistema operacional: o serviço pode receber notificações de vários apps,
mas o código descarta todas imediatamente, exceto as dos pacotes explicitamente selecionados.
Mesmo nesses apps, só considera textos com indicação de despesa e quantia monetária.

Fontes reconhecíveis (catálogo de 33 pacotes, conferidos nas listagens
oficiais da Play Store em 26/12/2026): Bradesco, Bradesco Cartões, Nubank,
C6 Bank, Inter, PicPay, Mercado Pago, 99Pay, InfinitePay, RecargaPay,
Itaú, Banco do Brasil, CAIXA, CAIXA Tem, Santander, PagBank, Sicoob,
Sicredi, Banrisul, Neon, next, Digio, Safra, Banco PAN, Banco BMG,
BTG Pactual, XP, Stone, Samsung Pay/Wallet, Google Carteira, Uber e
99 corridas. Estar no catálogo não liga leitura nenhuma.

**Detecção automática (item 37):** a tela mostra quais fontes do catálogo
estão instaladas neste aparelho (consulta ao PackageManager; o `<queries>`
do manifesto espelha o catálogo para o Android 11+ enxergar os pacotes),
instaladas primeiro com selo "instalado", e oferece "Ligar leitura de
todos os instalados" num toque. Fonte instalada, não marcada e nunca
apresentada vira aviso visível "Novo app financeiro detectado" com
"Ligar leitura"/"Agora não" — **nunca é lida em silêncio**. Captura exige
sempre os três: autorização manual no Android, captura ligada e fonte
marcada por ele.

**Reconhecimento determinístico (regras locais, sem IA):** tipo do aviso
(compra no cartão, pagamento em conta, Pix/transferência enviada/recebida,
pagamento de fatura, aviso de fatura — fechou/vence, não é gasto nem
pagamento —, estorno/reembolso, salário/benefício, boleto, saque,
tarifa/encargo, recarga, corrida, venda, compra parcelada com ambiguidade
sinalizada), instituição de origem com conta/cartão correspondente só
quando único, conta × cartão explícito ou chute sinalizado ("conta ou
cartão a conferir"; carteira avisa que o banco não veio), quem
mandou/recebeu quando o texto traz, e categoria provável pelo
tipo/estabelecimento com motivo escrito. Tudo é sugestão para confirmar;
nada lança sozinho. Plano de IA (local × nuvem, custo, o que sairia) em
`docs/PLANO_IA_NOTIFICACOES.md`, aguardando aprovação do proprietário —
nenhum dado financeiro sai do aparelho.

## Funcionamento
1. Entrar no CapitalFlow e abrir **Minha Carteira > + > Notificações bancárias**.
2. Selecionar os bancos que deseja monitorar; tocar em **Configurar no Android** e autorizar o CapitalFlow.
3. Habilitar **Capturar sugestões de despesas**.
4. Fazer uma compra real de teste no aplicativo de um dos bancos permitidos, com notificação ativada.
5. Voltar ao CapitalFlow; a sugestão aparece com banco, valor, tipo provável e data.
6. Selecionar **Conferir lançamento**; confirmar conta ou cartão, tipo, data, categoria e valor.
7. Somente ao confirmar no formulário existente é que a despesa será escrita via RPCs existentes.

O módulo nativo processa notificações recebidas com serviço ligado, sem consultar Supabase.
Códigos de autenticação, login, ofertas, pontos/cashback, limite aprovado e
agendamentos são ignorados por filtros conservadores. Não há garantia de reconhecimento de todos os formatos, compras por SMS
ou notificações ocultas por configurações de privacidade. A captura não lê o histórico anterior
à autorização, apenas eventos futuros. Android/ROM podem limitar a entrega em segundo plano.

## Segurança
- Não solicita leitura de SMS nem permissão de acessibilidade.
- Não armazena texto bruto, número completo de cartão, remetentes, OTP ou credenciais.
- Persiste somente hash do evento, pacote, instituição, tipo do aviso, modo
  (conta/cartão e se veio explícito), data, centavos, final do cartão,
  estabelecimento curto, quem mandou/recebeu e parcela reconhecida, numa fila
  **AES-256-GCM / Android Keystore**. Texto bruto nunca persiste.
- Até 300 itens, histórico consultável por 90 dias, com filtro de repetição.
- Dados não são transmitidos para a Edge Function, LLM ou Supabase.
- A sessão é vinculada ao perfil autenticado; sair não apaga fila/histórico
  cifrados (só o mesmo perfil lê), outro usuário apaga e nasce desligado.
- Se não houver autorização, opt-in ou bancos autorizados, **não captura nada**.
- Valor ou banco da notificação nunca bastam para registrar, pagar ou reconciliar uma transação.
- A idempotência do formulário usa identificador estável derivado do hash do evento para impedir
  lançamento duplicado no fluxo de confirmação; conferência cruzada de extratos continua necessária.

## Arquivos
- `native/android/WalletBankNotificationStore.java`: classificação, armazenamento cifrado, limpeza, deduplicação.
- `native/android/WalletBankNotificationListenerService.java`: callback do Android.
- `native/android/WalletBankNotificationsPlugin.java`: bridge Capacitor.
- `scripts/android/apply-native-shell.py`: montagem nativa e manifesto.
- `features/wallet/bankNotificationsBridge.ts`: API tipada JS.
- `features/wallet/pages/WalletBankNotificationsPage.tsx`: consentimento, seletor de bancos, fila, revisão.
- `components/wallet/QuickExpenseModal.tsx`: pré-preenchimento sem auto-salvamento.
- `tests/architecture/android-bank-notifications.test.mjs`: verificação dos limites e integração.

## Homologação
Verificar `test:bank-notifications`, `test:quality`, compilação Android e assinatura.
Testes de fluxo real devem ser feitos em um dispositivo físico com perfil autenticado:
permissão recusada, concedida e revogada; tela em segundo plano; banco não selecionado;
notificação de compra versus OTP/PIX recebido; repetição; troca de usuário; revisão com
seleção de destino e conferência de duplicidades. Nada foi ativado no aparelho remotamente.
