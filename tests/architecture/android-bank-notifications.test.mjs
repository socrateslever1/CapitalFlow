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
  assert.match(src, /MAX_PENDING = 40/);
  assert.match(src, /RETENTION = 72L/);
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
  assert.match(shared, /<QuickExpenseModal/);
  assert.match(shared, /requireExplicitDestination/);
  assert.match(screen, /setBankNoticePackages/);
  assert.match(screen, /openBankNoticeSettings/);
  assert.match(shared, /dismissBankNotice\(item\.id\)/);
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
  // Continuam fora: OTP, login, estorno, saldo/limite sem despesa, oferta.
  assert.ok(!accepts('Seu código de autenticação é 123456. Compra de R$ 52,50'));
  assert.ok(!accepts('Estorno de compra R$ 52,50 realizado'));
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
  assert.ok(!acceptsIn('Estorno de R$ 52,50 recebido'));
  assert.match(src, /put\("direction", income \? "IN" : "OUT"\)/);
  assert.match(bridge, /direction\?: 'IN' \| 'OUT'/);
  assert.match(shared, /item\.direction === 'IN'/);
  assert.match(shared, /<QuickIncomeModal/);
  assert.match(income, /notificationPrefill/);
  // Listener reconecta após atualização do APK sem mexer na permissão.
  assert.match(plugin, /requestRebind/);
  // Passo dele no aparelho impossível de perder.
  assert.match(screen, /Autorizar no Android agora/);
  assert.match(screen, /Ligar captura de gastos e recebimentos/);
  assert.match(screen, /não marcados/);
});
