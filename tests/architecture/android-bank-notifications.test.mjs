import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(path, 'utf8');

test('o leitor nativo usa opt-in e permissão exclusiva do Android', () => {
  const service = read('native/android/WalletBankNotificationListenerService.java');
  const bridge = read('native/android/WalletBankNotificationsPlugin.java');
  const shell = read('scripts/android/apply-native-shell.py');
  const main = read('native/android/MainActivity.java');
  assert.match(shell, /android.permission.BIND_NOTIFICATION_LISTENER_SERVICE/);
  assert.match(shell, /android.service.notification.NotificationListenerService/);
  assert.match(shell, /android:name=".WalletBankNotificationListenerService"/);
  assert.match(main, /registerPlugin\(WalletBankNotificationsPlugin\.class\)/);
  assert.match(bridge, /ACTION_NOTIFICATION_LISTENER_SETTINGS/);
  assert.match(bridge, /getEnabledListenerPackages/);
  assert.match(service, /WalletBankNotificationStore.capture\(/);
  assert.match(shell, /WalletBankNotificationStore.java/);
  assert.match(shell, /WalletBankNotificationsPlugin.java/);
  assert.match(shell, /WalletBankNotificationListenerService.java/);
  assert.doesNotMatch(service, /startForeground|sendBroadcast\(/);
});

test('somente bancos permitidos, sem tokens, e sugestões cifradas e limitadas', () => {
  const src = read('native/android/WalletBankNotificationStore.java');
  assert.match(src, /getBoolean\("enabled", false\)/);
  assert.match(src, /getStringSet\("packages"/);
  assert.match(src, /!enabled\(context\)/);
  assert.match(src, /label\(pkg\) == null/);
  assert.match(src, /packages\(context\).contains\(pkg\)/);
  assert.match(src, /BLOCKED\.matcher\(raw\)\.find\(\)/);
  assert.match(src, /AMOUNT\.matcher\(raw\)/);
  assert.match(src, /"AndroidKeyStore"/);
  assert.match(src, /"AES\/GCM\/NoPadding"/);
  assert.match(src, /MAX_ITEMS = 300/);
  assert.match(src, /RETENTION = 90L/);
  assert.match(src, /put\("cents", cents\)/);
  assert.doesNotMatch(src, /put\("raw"|put\("title"|put\("message"|Log\.d\(/);
  assert.match(src, /setProfile\(Context context, String profile\)/);
  assert.match(src, /putBoolean\("enabled", false\)/);
  assert.match(src, /"seen"/);
  for (const pkg of ['com.bradesco', 'com.pay99.wallet', 'io.cloudwalk.infinitepaydash',
    'com.nu.production', 'com.c6bank.app', 'br.com.intermedium', 'com.picpay',
    'com.mercadopago.wallet', 'com.recarga.recarga', 'br.com.bradesco.cartoes',
    'com.samsung.android.spay', 'com.samsung.android.spayfw', 'com.ubercab', 'com.taxis99']) assert.ok(src.includes(`"${pkg}"`), pkg);
  for (const label of ['Bradesco', '99Pay', 'InfinitePay', 'RecargaPay', 'Samsung Pay', 'Uber', '99 (corridas)']) assert.ok(src.includes(`"${label}"`), label);
});

test('tela de revisão exige confirmação e usa escrita financeira existente', () => {
  const screen = read('features/wallet/pages/WalletBankNotificationsPage.tsx');
  // Cartão/veredito/conferência vivem no componente compartilhado com a folha automática.
  const shared = read('features/wallet/components/BankNoticeSuggestion.tsx');
  const modal = read('components/wallet/QuickExpenseModal.tsx');
  const routes = read('features/wallet/routes.tsx');
  const menu = read('features/wallet/components/WalletExpenseFab.tsx');
  const shell = read('layout/AppShell.tsx');
  assert.match(routes, /route === 'notificacoes'/);
  assert.match(routes, /segment === 'notificacoes'/);
  assert.doesNotMatch(read('features/wallet/WalletModule.tsx'), /notificacoes'.*WALLET_ROUTES/);
  assert.match(menu, /Notificações bancárias/);
  assert.match(screen, /<BankNoticeReview/);
  // Conferência em uma janela suspensa só: sem passo "Continuar" para
  // outra janela; direção, classificação, conta/cartão, categoria,
  // valor pré-preenchido, data e descrição na mesma folha.
  assert.doesNotMatch(shared, /<QuickExpenseModal|<PayInvoiceModal/);
  assert.doesNotMatch(shared, />\s*Continuar\s*</);
  assert.match(shared, /<QuickIncomeForm/);
  assert.match(shared, /<CategoryPickerField value=\{category\}/);
  assert.match(shared, /bankNoticePrefillAmountText\(item\.cents\)/);
  assert.match(shared, /'Confirmar'/);
  assert.match(shared, /personalWalletService\.recordAccountOperation\(/);
  assert.match(shared, /personalWalletService\.createExpense\(/);
  assert.match(shared, /personalWalletService\.payInvoicePartial\(/);
  assert.doesNotMatch(shared, /variant="fullscreen"/);
  assert.match(screen, /setBankNoticePackages/);
  assert.match(screen, /openBankNoticeSettings/);
  assert.match(shared, /resolveBankNotice\(item\.id, 'CONFIRMED'\)/);
  assert.match(modal, /notificationPrefill\?/);
  assert.match(modal, /requireExplicitDestination/);
  assert.match(modal, /if \(!selectedAccountId\)/);
  assert.match(modal, /if \(!selectedCardId\)/);
  assert.match(shell, /bindBankNotificationsProfile\(next\)/);
  // Logout real desvincula; restaurar sessão não pode desligar a captura.
  assert.match(shell, /bankNoticeProfileRef/);
  assert.doesNotMatch(shell, /return \(\) => \{ void bindBankNotificationsProfile\(null\)/);
  assert.doesNotMatch(screen, /supabase\.from\(|supabase\.rpc\(/);
  assert.doesNotMatch(screen, /createExpense\(|recordAccountOperation\(/);
});

test('ponte nativa não envia conteúdo de notificações para servidor ou LLM', () => {
  const bridge = read('features/wallet/bankNotificationsBridge.ts');
  assert.match(bridge, /registerPlugin<NativeBankPlugin>\('WalletBankNotifications'\)/);
  assert.match(bridge, /Capacitor\.getPlatform\(\) === 'android'/);
  assert.doesNotMatch(bridge, /fetch\(|supabase|gemini|openrouter|Groq/);
});

test('duplicidade cruzada: já lançado com saída clara e marca de origem', () => {
  const screen = read('features/wallet/pages/WalletBankNotificationsPage.tsx');
  const shared = read('features/wallet/components/BankNoticeSuggestion.tsx');
  const domain = read('features/wallet/domain/bankNoticeDuplicates.ts');
  const modal = read('components/wallet/QuickExpenseModal.tsx');
  const bridge = read('features/wallet/bankNotificationsBridge.ts');
  const store = read('native/android/WalletBankNotificationStore.java');
  // Sugestão conferida contra a fonte comum e selada, sem bloquear lançar.
  assert.match(shared, /findBankNoticeDuplicate\(item, existingEntries\)/);
  assert.match(shared, /collectExistingWalletEntries\(snapshot\)/);
  assert.match(shared, /Já existe lançamento igual/);
  assert.match(shared, /Provável duplicidade/);
  assert.match(shared, /findCrossSourceDuplicate\(item, items\)/);
  assert.match(shared, /Vincular ao existente/);
  assert.match(screen, /No radar/);
  assert.match(shared, /Lançar mesmo assim/);
  assert.match(shared, /duplicate\.entry\.description/);
  assert.match(shared, /bankNoticeOriginNote\(item\.institution\)/);
  // Regra: valor exato, dia, final/banco divergentes excluem.
  assert.match(domain, /entry\.amountCents !== notice\.cents/);
  assert.match(domain, /noticeLastFour !== entry\.cardLastFour/);
  assert.match(domain, /institution === 'mismatch'\) return null/);
  assert.match(domain, /BANK_NOTICE_ORIGIN_TAG/);
  // Marca gravada sem migration: observações no cartão, sufixo na conta.
  assert.match(modal, /originNote\?: string/);
  assert.match(modal, /BANK_NOTICE_ACCOUNT_SUFFIX/);
  assert.match(modal, /originPending/);
  // Final/estabelecimento estruturados na fila cifrada; texto bruto fora.
  assert.match(store, /put\("cardLastFour", cardLastFour\)/);
  assert.match(store, /put\("merchant", merchant\)/);
  assert.doesNotMatch(store, /put\("raw"|put\("title"|put\("message"/);
  assert.match(bridge, /cardLastFour\?: string/);
  assert.match(bridge, /merchant\?: string/);
});

test('extrator de final e estabelecimento reconhece redação típica', () => {
  const src = read('native/android/WalletBankNotificationStore.java');
  const grab = name => {
    const m = src.match(new RegExp(`Pattern ${name} = Pattern\\.compile\\(\\s*"((?:[^"\\\\]|\\\\.)*)"`));
    assert.ok(m, name);
    return new RegExp(m[1].replace(/\\\\/g, '\\'), 'iu');
  };
  const lastFour = grab('CARD_LAST_FOUR');
  const merchant = grab('MERCHANT_AFTER_EM');
  const labeled = grab('MERCHANT_LABEL');
  const text = 'Bradesco Compra aprovada no cartão final 0000 de R$ 52,50 em LOJA EXEMPLO';
  assert.equal(text.match(lastFour)[1], '0000');
  assert.equal(text.match(merchant)[1].trim(), 'LOJA EXEMPLO');
  assert.equal('Compra de R$ 10,00 no cartão ****1234'.match(lastFour)[2], '1234');
  assert.equal('Pagamento aprovado. Estabelecimento: Padaria Exemplo, valor R$ 9,00'
    .match(labeled)[1].trim(), 'Padaria Exemplo');
});

test('classificador reconhece compra do Bradesco sem afrouxar OTP/saldo', () => {
  const src = read('native/android/WalletBankNotificationStore.java');
  const grab = name => {
    const m = src.match(new RegExp(`Pattern ${name} = Pattern\\.compile\\(\\s*"((?:[^"\\\\]|\\\\.)*)"`));
    assert.ok(m, name);
    return new RegExp(m[1].replace(/\\\\/g, '\\'), 'iu');
  };
  const purchase = grab('PURCHASE');
  const blocked = grab('BLOCKED');
  const amount = grab('AMOUNT');
  const accepts = text => purchase.test(text) && !blocked.test(text) && amount.test(text);
  // Redação típica do Bradesco (valores fictícios).
  assert.ok(accepts('Bradesco Compra aprovada no cartão final 0000 de R$ 52,50 em LOJA EXEMPLO'));
  assert.ok(accepts('Compra aprovada R$ 21,00. Limite disponível R$ 1.000,00'));
  assert.ok(accepts('Transação aprovada no débito de R$ 15,75'));
  assert.ok(accepts('Você pagou R$ 13,70 via Pix'));
  // Continuam fora: OTP, login, saldo/limite sem despesa, oferta.
  assert.ok(!accepts('Seu código de autenticação é 123456. Compra de R$ 52,50'));
  // Item 37: estorno não é gasto — a direção de entrada vence e vira
  // sugestão REFUND (ver teste de recebimento), nunca despesa.
  const income = grab('INCOME');
  assert.ok(income.test('Estorno de compra R$ 52,50 realizado'));
  assert.ok(!accepts('Seu saldo é R$ 1.000,00'));
  assert.ok(!accepts('Limite disponível de R$ 1.000,00'));
  assert.ok(!accepts('Oferta: compra com desconto de R$ 50,00'));
});

test('captura sobrevive à restauração de sessão e varre a bandeja', () => {
  const store = read('native/android/WalletBankNotificationStore.java');
  const service = read('native/android/WalletBankNotificationListenerService.java');
  const plugin = read('native/android/WalletBankNotificationsPlugin.java');
  const screen = read('features/wallet/pages/WalletBankNotificationsPage.tsx');
  // Mesmo perfil voltando mantém o opt-in; outro usuário nasce desligado.
  assert.match(store, /last_profile/);
  assert.match(service, /onListenerConnected/);
  assert.match(service, /getActiveNotifications/);
  assert.match(service, /EXTRA_TEXT_LINES/);
  assert.match(plugin, /scanActive\(\)/);
  assert.match(screen, /captura está desligada/);
  // Valor sem centavos também é despesa; OTP segue fora.
  const grab = name => {
    const m = store.match(new RegExp(`Pattern ${name} = Pattern\\.compile\\(\\s*"((?:[^"\\\\]|\\\\.)*)"`));
    assert.ok(m, name);
    return new RegExp(m[1].replace(/\\\\/g, '\\'), 'iu');
  };
  const amount = grab('AMOUNT');
  assert.equal('Compra aprovada de R$ 35 em LOJA'.match(amount)[1], '35');
  assert.equal('Compra de R$ 1.234,56'.match(amount)[1], '1.234,56');
});

test('recebimento vira sugestão de receita, gasto segue despesa', () => {
  const src = read('native/android/WalletBankNotificationStore.java');
  const bridge = read('features/wallet/bankNotificationsBridge.ts');
  const screen = read('features/wallet/pages/WalletBankNotificationsPage.tsx');
  const shared = read('features/wallet/components/BankNoticeSuggestion.tsx');
  const income = read('features/wallet/components/QuickIncomeModal.tsx');
  const plugin = read('native/android/WalletBankNotificationsPlugin.java');
  const grab = name => {
    const m = src.match(new RegExp(`Pattern ${name} = Pattern\\.compile\\(\\s*"((?:[^"\\\\]|\\\\.)*)"`));
    assert.ok(m, name);
    return new RegExp(m[1].replace(/\\\\/g, '\\'), 'iu');
  };
  const incomePattern = grab('INCOME');
  const blocked = grab('BLOCKED');
  const amount = grab('AMOUNT');
  const acceptsIn = text => incomePattern.test(text) && !blocked.test(text) && amount.test(text);
  assert.ok(acceptsIn('Pix recebido de R$ 100,00'));
  assert.ok(acceptsIn('Você recebeu um Pix de R$ 250,50'));
  assert.ok(acceptsIn('Transferência recebida: R$ 80,00'));
  assert.ok(acceptsIn('Venda aprovada de R$ 59,90 na InfinitePay'));
  assert.ok(!acceptsIn('Seu código é 123456. Pix recebido de R$ 100,00'));
  // Item 37: estorno/reembolso é dinheiro voltando — vira sugestão de
  // recebimento tipo REFUND para ele confirmar (nunca lança sozinho);
  // antes era descartado em silêncio.
  assert.ok(acceptsIn('Estorno de R$ 52,50 recebido'));
  assert.ok(acceptsIn('Salário creditado: R$ 6.000,00'));
  assert.match(src, /put\("direction", income \? "IN" : "OUT"\)/);
  assert.match(bridge, /direction\?: 'IN' \| 'OUT'/);
  assert.match(shared, /direction === 'IN'/);
  assert.match(shared, /<QuickIncomeForm/);
  assert.match(income, /notificationPrefill/);
  // Listener reconecta após atualização do APK sem mexer na permissão.
  assert.match(plugin, /requestRebind/);
  // Passo dele no aparelho impossível de perder.
  assert.match(screen, /Autorizar no Android/);
  assert.match(screen, /Ligar captura/);
  assert.match(screen, /Instaladas e não lidas \(não marcadas\)/);
});

test('seis ajustes do radar: fatura, inversão, persistência, folha, cliente e histórico', () => {
  const store = read('native/android/WalletBankNotificationStore.java');
  const plugin = read('native/android/WalletBankNotificationsPlugin.java');
  const bridge = read('features/wallet/bankNotificationsBridge.ts');
  const shared = read('features/wallet/components/BankNoticeSuggestion.tsx');
  const page = read('features/wallet/pages/WalletBankNotificationsPage.tsx');
  const income = read('features/wallet/components/QuickIncomeModal.tsx');
  const domain = read('features/wallet/domain/bankNoticeReview.ts');
  // 1. Pagamento de fatura: classificação, cartão/fatura trocáveis, RPC oficial.
  assert.match(store, /INVOICE_HINT/);
  assert.match(store, /put\("invoiceHint", true\)/);
  assert.match(domain, /suggestInvoicePayment/);
  assert.match(shared, /Pagamento de fatura/);
  // Folha única: baixa de fatura na mesma janela, RPC oficial e
  // request_id idempotente derivado da notificação.
  assert.match(shared, /payInvoicePartial\(\s*invoiceCardId, selectedCycle\.dueMonth,/);
  assert.match(shared, /const requestId = useMemo\(\(\) => notificationRequestId\(item\.id\)/);
  assert.match(shared, /maior que o saldo desta fatura/);
  assert.match(shared, /classification === 'INVOICE'/);
  // 2. Direção trocável com veredito recalculado sobre a direção efetiva.
  assert.match(domain, /flipBankNoticeDirection/);
  assert.match(shared, /export function useBankNoticeVerdicts/);
  assert.match(shared, /label="Direção"/);
  // 3. Persistência: sair não apaga, outro usuário apaga; notificações
  // primeiro e checkboxes na configuração da seção.
  assert.match(store, /Sair do app\/logout não apaga a fila/);
  assert.match(store, /Outro usuário: nada atravessa/);
  assert.ok(page.indexOf('No radar — para conferir') < page.indexOf('Configuração da seção'));
  assert.ok(page.indexOf('Histórico de notificações') < page.indexOf('Configuração da seção'));
  assert.match(page, /Bancos e aplicativos monitorados/);
  // 4. Avisos ao abrir o app ligável nas configurações, padrão ligada
  // (27/12/2026: "folha" sai do nome).
  assert.match(page, /Avisos ao abrir o app/);
  assert.doesNotMatch(page, /Folha automática/);
  assert.match(domain, /parseBankNoticeAutoSheetEnabled/);
  // 5. Cliente pelo pagador, parcela/acordo pela RPC oficial, destino.
  assert.match(store, /put\("payer", payer\)/);
  assert.match(domain, /suggestClientByPayer/);
  assert.match(income, /suggestClientByPayer\(notificationPrefill\?\.payer/);
  assert.match(income, /confirmAgreementReceipt\(\s*agreement, installment, amount, forgiveAgreementLateFee, destination, receiptDate\)/);
  assert.match(income, /AgreementReceiptDestinationField/);
  assert.match(income, /capitalflow:payment-recorded/);
  // Item 39: ferramentas na própria folha, sem abrir outra janela;
  // modalidade só juros renovando, forma, conta e perdão embutidos.
  assert.doesNotMatch(income, /openModal\('PAYMENT'\)/);
  assert.doesNotMatch(income, /Abrir opções de recebimento/);
  assert.match(income, /<PaymentManagerModal[\s\S]*?embedded/);
  assert.match(income, /initialAmount: noticeAmount/);
  const payment = read('components/modals/PaymentManagerModal.tsx');
  assert.match(payment, /Só juros · renovar/);
  assert.match(payment, /Forma de recebimento/);
  assert.match(payment, /Conta que recebeu/);
  assert.match(payment, /Encargos e perdão/);
  assert.match(payment, /matchBankNoticeAccount\(/);
  // 27/12/2026: sem banner de sugestão; selo + Trocar com busca.
  assert.doesNotMatch(income, /mais de um cliente com esse/);
  assert.doesNotMatch(income, /cliente sugerido pelo nome/);
  assert.match(income, /Buscar cliente/);
  // Descrição também: sugerida (quem mandou + modalidade), editável,
  // gravada como motivo da operação oficial.
  assert.match(payment, /Descrição do recebimento/);
  assert.match(payment, /suggestReceiptDescription/);
  assert.match(domain, /juros, renovação do contrato/);
  const service = read('services/payments.service.ts');
  assert.match(service, /params\.description/);
  // 6. Histórico com estados; descartar não falsifica; fonte desmarcada fica.
  assert.match(store, /static synchronized JSONArray history/);
  assert.match(store, /Descartar remove só o registro do histórico/);
  assert.match(store, /inclusive de fonte desmarcada depois da captura/);
  assert.match(plugin, /listHistory/);
  assert.match(plugin, /resolveNotice/);
  assert.match(plugin, /discardNotice/);
  assert.match(bridge, /listBankNoticeHistory/);
  assert.match(page, /Histórico de notificações/);
  assert.match(shared, /BANK_NOTICE_STATUS_LABEL\[status\]/);
  // Confirmada/vinculada nunca reoferece para lançar.
  assert.match(domain, /bankNoticeCanReview/);
  assert.match(store, /Confirmada\/vinculada\\s+\\* nunca volta a pendente|nunca volta a pendente/);
});

test('extrator de pagador e dica de fatura reconhece redação típica', () => {
  const src = read('native/android/WalletBankNotificationStore.java');
  const grab = name => {
    const m = src.match(new RegExp(`Pattern ${name} = Pattern\\.compile\\(\\s*"((?:[^"\\\\]|\\\\.)*)"`));
    assert.ok(m, name);
    return new RegExp(m[1].replace(/\\\\/g, '\\'), 'iu');
  };
  const payer = grab('PAYER_AFTER_DE');
  const payerLabel = grab('PAYER_LABEL');
  const invoice = grab('INVOICE_HINT');
  assert.equal('Pix recebido de R$ 200,00 de CLIENTE EXEMPLO DA SILVA'.match(payer)[1].trim(),
    'CLIENTE EXEMPLO DA SILVA');
  assert.equal('Você recebeu R$ 50,00. Pagador: Pessoa Fictícia'.match(payerLabel)[1].trim(),
    'Pessoa Fictícia');
  // Item 39: quem mandou em mais redações (nome já sugere o cliente).
  const payerPixDe = grab('PAYER_PIX_DE');
  const payerSent = grab('PAYER_SENT');
  const payerLower = grab('PAYER_AFTER_DE_LOWER');
  assert.equal('Pix de Cliente Exemplo da Silva no valor de R$ 400,00'.match(payerPixDe)[1].trim(),
    'Cliente Exemplo da Silva');
  assert.equal('Cliente Exemplo da Silva enviou R$ 400,00 para você'.match(payerSent)[1].trim(),
    'Cliente Exemplo da Silva');
  assert.equal('Você recebeu um Pix de R$ 400,00 de cliente exemplo da silva'.match(payerLower)[1].trim(),
    'cliente exemplo da silva');
  assert.equal('Recebimento Pix Origem: Cliente Exemplo'.match(payerLabel)[1].trim(),
    'Cliente Exemplo');
  assert.match(src, /cleanPayer/);
  assert.ok(invoice.test('Pagamento de fatura realizado de R$ 1.234,56'));
  assert.ok(invoice.test('Fatura do cartão paga: R$ 100,00'));
  assert.ok(!invoice.test('Compra aprovada de R$ 100,00'));
});

test('redesign compacto 24/12: sem redundância, histórico só de tratados e recolhido', () => {
  const page = read('features/wallet/pages/WalletBankNotificationsPage.tsx');
  const shared = read('features/wallet/components/BankNoticeSuggestion.tsx');
  // Descrição curta e sem os textões repetidos do print.
  assert.match(page, /Sugestões das fontes marcadas — nada lança sozinho/);
  assert.doesNotMatch(page, /Tudo que as fontes marcadas notificam/);
  assert.doesNotMatch(shared, /nenhum lançamento igual encontrado\. Confira no banco/);
  // Sem selo NOVO/PENDENTE redundante no cartão.
  assert.doesNotMatch(shared, />Novo</);
  assert.match(shared, /status !== 'PENDING'/);
  // Histórico: só tratados (pendente não repete o radar), recolhido por padrão.
  assert.match(page, /treatedHistory/);
  assert.match(page, /normalizeBankNoticeStatus\(item\.status\) !== 'PENDING'/);
  assert.match(page, /useState\(false\);\n  const \[autoSheetEnabled/);
  assert.match(page, /historyOpen/);
  assert.doesNotMatch(page, /\['PENDING', BANK_NOTICE_STATUS_LABEL/);
  // Veredito curto preservado e ações proporcionais.
  assert.match(shared, /Já existe lançamento igual:/);
  assert.match(shared, /Provável duplicidade: também avisado pelo/);
  assert.doesNotMatch(shared, /Conferir e confirmar lançamento/);
  // Sem corte: linhas com truncate/min-w-0 e valor com sinal da direção.
  assert.match(shared, /min-w-0 truncate/);
  assert.match(shared, /incoming \? '\+ ' : '− '/);
});

test('redesign bonito 25/12: sub-seção sem pilha de cabeçalhos, voltar integrado e sem FAB sobre o conteúdo', () => {
  const module_ = read('features/wallet/WalletModule.tsx');
  const frame = read('features/wallet/components/WalletPageFrame.tsx');
  const page = read('features/wallet/pages/WalletBankNotificationsPage.tsx');
  const report = read('features/wallet/pages/WalletReportPage.tsx');
  const integrations = read('features/wallet/pages/WalletIntegrationsPage.tsx');
  const bottomNav = read('layout/BottomNav.tsx');
  // Sub-seções fora das abas escondem Minha Carteira + abas + saldos no mobile.
  assert.match(module_, /isSubSection = route === 'notificacoes' \|\| route === 'relatorio' \|\| route === 'integracoes'/);
  assert.match(module_, /isSubSection \? 'hidden lg:block'/);
  assert.match(module_, /isSubSection \? 'hidden lg:flex' : 'grid'/);
  assert.match(module_, /route !== 'visao-geral' && !isSubSection/);
  // FAB genérico fora das sub-seções: não cobre cartão nem aponta para a própria tela.
  assert.match(module_, /\{!isSubSection && <WalletExpenseFab \/>\}/);
  // Abas da Carteira com alvo de 48px.
  assert.match(module_, /min-h-12 min-w-0 flex-col/);
  // Cabeçalho enxuto: voltar de 48px na mesma linha do título, sem botão solto.
  assert.match(frame, /onBack/);
  assert.match(frame, /h-12 w-12 shrink-0 items-center justify-center rounded-full/);
  assert.match(frame, /aria-label="Voltar"/);
  for (const sister of [page, report, integrations]) {
    assert.match(sister, /onBack=/);
    assert.doesNotMatch(sister, /> Voltar|SystemBackButton/);
  }
  // Barra inferior inteira na tela (maturação SC 28/12/2026): as 6 abas
  // dividem a largura sem rolagem e o grip tem coluna própria, sem cobrir aba.
  assert.match(bottomNav, /min-h-14 min-w-0 flex-1/);
  assert.doesNotMatch(bottomNav, /overflow-x-auto/);
});

test('radar denso: linha compacta agrupada por dia, sem cartão nem botão gigante', () => {
  const shared = read('features/wallet/components/BankNoticeSuggestion.tsx');
  const page = read('features/wallet/pages/WalletBankNotificationsPage.tsx');
  const sheet = read('features/wallet/components/BankNoticeAutoSheet.tsx');
  const domain = read('features/wallet/domain/bankNoticeReview.ts');
  // Agrupamento por dia de Manaus com contagem/total no cabeçalho do grupo.
  assert.match(domain, /groupBankNoticesByDay/);
  assert.match(domain, /'Hoje'/);
  assert.match(domain, /'Ontem'/);
  assert.match(shared, /groupBankNoticesByDay\(items\)/);
  assert.match(shared, /group\.netCents/);
  // Linha de 56px tocável abre a conferência; secundárias de 48px.
  assert.match(shared, /min-h-\[56px\] min-w-0 flex-1 items-center/);
  assert.match(shared, /min-h-\[56px\] w-12 shrink-0 flex-col/);
  assert.match(shared, /divide-y divide-slate-800\/70/);
  // Fonte uma vez só: título igual à fonte não repete na meta.
  assert.match(shared, /title === item\.institution \? \[\] : \[item\.institution\]/);
  // Nenhuma função escondida: vincular/ignorar/descartar seguem acessíveis.
  assert.match(shared, /aria-label=\{`Ignorar: \$\{title\}`\}/);
  assert.match(shared, /aria-label=\{`Descartar do histórico: \$\{title\}`\}/);
  assert.match(shared, /'Vincular ao existente'/);
  // Sem o cartão alto com botões de largura repetidos por item.
  assert.doesNotMatch(shared, /primaryClass|secondaryClass/);
  assert.doesNotMatch(shared, /rounded-xl border border-slate-700\/80 bg-slate-950 p-2\.5/);
  // Radar, histórico e folha automática no mesmo padrão compacto.
  assert.match(page, /<BankNoticeList items=\{items\}/);
  assert.match(page, /<BankNoticeList items=\{visibleHistory\}/);
  assert.match(sheet, /<BankNoticeList items=\{items\} verdicts=\{verdicts\} grouped=\{false\}/);
});

test('item 32: parcela e instituição reconhecidas em radar, conferência, manual, importação e listas', () => {
  const store = read('native/android/WalletBankNotificationStore.java');
  const bridge = read('features/wallet/bankNotificationsBridge.ts');
  const shared = read('features/wallet/components/BankNoticeSuggestion.tsx');
  const domain = read('features/wallet/domain/installmentRecognition.ts');
  const manual = read('components/wallet/QuickExpenseModal.tsx');
  // Parser nativo guarda só número/total/sentido; ambíguo sinalizado.
  for (const name of ['INSTALLMENT_EXPLICIT', 'INSTALLMENT_PER', 'INSTALLMENT_TOTAL',
    'INSTALLMENT_BARE', 'INSTALLMENT_LOOSE_X']) assert.match(store, new RegExp(name));
  assert.match(store, /put\("installmentNumber", installmentNumber\)/);
  assert.match(store, /"AMBIGUOUS"/);
  assert.match(bridge, /installmentAmountKind\?:/);
  // Radar/histórico/folha (mesma linha): instituição + parcela + total.
  assert.match(shared, /installmentHintLabel/);
  assert.match(shared, /total <PrivateMoney/);
  // Conferência: pré-preenchido corrigível, uma despesa só com restantes vinculadas.
  assert.match(shared, /recognizedInstallment/);
  assert.match(shared, /resolveCardInstallmentPlan/);
  assert.match(shared, /plan\.remainingTotalAmount/);
  assert.match(shared, /buildCardExpenseNotes\(bankNoticeOriginNote\(item\.institution\), plan\)/);
  assert.match(shared, /accountInstitutionLabel\(account\)/);
  assert.match(shared, /cardInstitutionLabel\(card\)/);
  // Manual reconhece na descrição sem atropelar ajuste manual.
  assert.match(manual, /parseInstallmentText\(description, 'manual'\)/);
  assert.match(manual, /installmentTouchedRef/);
  assert.match(manual, /Compra parcelada reconhecida/);
  // Importação usa o parser compartilhado nos três leitores.
  for (const file of ['utils/statementSmartReader.ts', 'utils/walletStatementPdf.ts',
    'utils/statementSpreadsheet.ts']) {
    assert.match(read(file), /parseInstallmentText\(.*'statement'\)/, file);
  }
  assert.match(read('components/wallet/WalletStatementImport.tsx'), /total da compra/);
  // Vínculo das futuras na importação: RPC atômica já existente recebe
  // número/total e grava compra + parcelas restantes numa transação.
  assert.match(read('components/wallet/WalletStatementImport.tsx'),
    /recordAndImportCardStatementPurchase\(\{[\s\S]*installmentNumber: row\.installmentNumber/);
  assert.match(read('services/personalWallet.service.ts'),
    /personal_wallet_record_card_purchase_atomic[\s\S]*p_installment_number/);
  // Listas mostram instituição: extrato conta/fatura e linha do tempo.
  assert.match(read('components/wallet/AccountActivityPanel.tsx'), /accountInstitutionLabel\(account\)/);
  assert.match(read('components/wallet/CardInvoiceStatement.tsx'), /institutionLabel/);
  assert.match(read('features/wallet/domain/walletTimeline.ts'), /institutionLabel/);
  assert.match(domain, /nunca chuta em silêncio|nunca.*chut/i);
});

test('item 37: catálogo detectável, fonte nova sinalizada, reconhecimento determinístico', () => {
  const store = read('native/android/WalletBankNotificationStore.java');
  const plugin = read('native/android/WalletBankNotificationsPlugin.java');
  const shell = read('scripts/android/apply-native-shell.py');
  const page = read('features/wallet/pages/WalletBankNotificationsPage.tsx');
  const bridge = read('features/wallet/bankNotificationsBridge.ts');
  // Catálogo expandido (pacotes conferidos na Play em 26/12/2026).
  for (const pkg of ['com.itau', 'br.com.bb.android', 'br.com.gabba.Caixa', 'br.gov.caixa.tem',
    'com.santander.app', 'br.com.uol.ps.myaccount', 'br.com.sicoobnet', 'br.com.sicredimobi.smart',
    'br.com.banrisul', 'br.com.neon', 'br.com.bradesco.next', 'br.com.digio',
    'br.livetouch.safra.net', 'br.com.bancopan.cartoes', 'br.com.bancobmg.bancodigital',
    'com.btg.pactual.digital.mobile', 'br.com.xp.carteira', 'co.stone.banking.mobile.flagship',
    'com.google.android.apps.walletnfcrel']) {
    assert.ok(store.includes(`"${pkg}"`), pkg);
    // <queries> espelha o catálogo: detecção de instalado no Android 11+.
    assert.ok(shell.includes(`"${pkg}"`), `queries ${pkg}`);
  }
  assert.match(shell, /<queries>/);
  // Detecção automática + fonte nova nunca silenciosa: instalada e não
  // marcada só entra na leitura por toque dele (ligar ou dispensar).
  assert.match(plugin, /getPackageInfo\(pkg, 0\)/);
  assert.match(plugin, /newSources/);
  assert.match(plugin, /acknowledgeNewSources/);
  assert.match(store, /seen_sources/);
  assert.match(page, /Novo app financeiro detectado/);
  assert.match(page, /Ligar leitura de todos os instalados/);
  assert.match(page, /instalado/);
  // Captura continua exigindo marcada + ligada + permissão do Android.
  assert.match(store, /packages\(context\).contains\(pkg\)/);
  assert.match(page, /openBankNoticeSettings/);
  // Reconhecimento: tipo, contraparte, conta×cartão conhecido/ambíguo,
  // aviso de fatura separado de gasto e de pagamento.
  for (const kind of ['INVOICE_NOTICE', 'INVOICE_PAYMENT', 'PIX_OUT', 'PIX_IN',
    'SALARY', 'REFUND', 'BOLETO', 'WITHDRAWAL', 'FEE', 'RIDE']) {
    assert.ok(store.includes(`"${kind}"`), kind);
  }
  assert.match(store, /counterparty/);
  assert.match(store, /modeKnown/);
  assert.match(store, /INVOICE_NOTICE\.matcher/);
  assert.doesNotMatch(store, /put\("raw"|Log\.d\(/);
  // Nenhum envio para fora: ponte sem rede/LLM (plano de IA é documento).
  assert.doesNotMatch(bridge, /fetch\(|supabase|gemini|openrouter|Groq/i);
});
