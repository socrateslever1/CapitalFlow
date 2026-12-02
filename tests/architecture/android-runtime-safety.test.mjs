import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(path, 'utf8');

test('isDev nunca trata o WebView nativo Capacitor em https://localhost como ambiente de desenvolvimento', () => {
  const isDevSource = read('utils/isDev.ts');
  assert.match(isDevSource, /isNativePlatform/);
  const authScreen = read('features/auth/AuthScreen.tsx');
  assert.match(authScreen, /from ['"]\.\.\/\.\.\/utils\/isDev['"]/);
  assert.doesNotMatch(authScreen, /const isDev\s*=\s*window\.location\.hostname/);
});

test('cobrança PIX e recuperação de senha não vazam https://localhost do APK em links externos', () => {
  const pixCharge = read('components/wallet/WalletPixCharge.tsx');
  assert.match(pixCharge, /getPublicAppOrigin/);
  assert.doesNotMatch(pixCharge, /origin:\s*window\.location\.origin/);

  const useAuth = read('features/auth/useAuth.ts');
  assert.match(useAuth, /getPublicAppOrigin/);
  assert.match(useAuth, /Capacitor\.isNativePlatform\(\)\s*\?\s*getPublicAppOrigin\(\)\s*:\s*window\.location\.origin/);
  assert.match(useAuth, /redirectTo:\s*`\$\{redirectOrigin\}\/reset-password`/);
});

test('plugins nativos Android protegem getActivity() e getIntent() contra null', () => {
  const quickAccess = read('native/android/WalletQuickAccessPlugin.java');
  assert.doesNotMatch(quickAccess, /getActivity\(\)\.getIntent\(\)\./);
  assert.match(quickAccess, /if\s*\(intent\s*==\s*null\)/);

  const fileInbox = read('native/android/WalletFileInboxPlugin.java');
  assert.doesNotMatch(fileInbox, /getActivity\(\)\.getIntent\(\)/);
  assert.doesNotMatch(fileInbox, /getActivity\(\)\.runOnUiThread\(/);

  const installer = read('native/android/CapitalFlowApkInstallerPlugin.java');
  assert.doesNotMatch(installer, /getActivity\(\)\.startActivity\(/);
});

test('não empacota public/images/logo-icon.png vazio (0 bytes) no APK', () => {
  if (existsSync('public/images/logo-icon.png')) {
    assert.ok(statSync('public/images/logo-icon.png').size > 0, 'public/images/logo-icon.png não pode ter 0 bytes');
  }
});

test('pushSubscriptionService desativa Web Push via Service Worker no APK Capacitor nativo', () => {
  const pushService = read('services/pushSubscription.service.ts');
  assert.match(pushService, /isNativePlatform/);
  assert.match(pushService, /typeof Notification === 'undefined'/);
});
