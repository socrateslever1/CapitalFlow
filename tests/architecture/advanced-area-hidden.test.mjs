import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(path, 'utf8');

test('Jurídico e Simulador fora da navegação padrão, acessíveis pelo menu/Novo Contrato', () => {
  const nav = read('layout/navigationPreferences.ts');
  const def = nav.slice(nav.indexOf('DEFAULT_MOBILE_NAV'), nav.indexOf('ADVANCED_TABS'));
  assert.doesNotMatch(def, /'LEGAL'|'SIMULATOR'/);
  assert.match(nav, /ADVANCED_TABS[^=]*= Object\.freeze\(\['LEGAL', 'SIMULATOR'\]\)/);
  const appState = read('hooks/useAppState.ts');
  assert.match(appState, /DEFAULT_HUB: AppTab\[\] = \['DOSSIER', 'SOURCES', 'PROFILE'\]/);
  // Acesso preservado: menu lateral e Novo Contrato.
  const menu = read('layout/AppMenu.tsx');
  assert.match(menu, /tab: 'LEGAL'/);
  assert.match(menu, /tab: 'SIMULATOR'/);
  const loanForm = read('components/LoanForm.tsx');
  assert.match(loanForm, /Simular antes/);
  assert.match(loanForm, /onOpenSimulator/);
  const wrapper = read('components/modals/wrappers/LoanModalsWrapper.tsx');
  assert.match(wrapper, /setActiveTab\?\.\('SIMULATOR'\)/);
  // Telas e documentos intactos.
  assert.equal(existsSync('features/legal'), true);
  assert.equal(existsSync('features/simulator/SimulatorPanel.tsx'), true);
});

test('gateways e restaurar backup atrás de Avançado recolhido; IA visível', () => {
  const profile = read('pages/ProfilePage.tsx');
  const chat = profile.indexOf('<ChatIntegrationEntry');
  const gateways = profile.indexOf('Avançado — gateways de pagamento');
  const infinitePay = profile.indexOf('<InfinitePayConfig');
  assert.ok(chat > 0 && gateways > chat && infinitePay > gateways,
    'conexões com IA visíveis; InfinitePay dentro do Avançado');
  assert.doesNotMatch(profile, /<MercadoPagoConfig|<WhatsAppConfig|<AsaasConfig/);
  const restore = profile.indexOf('Avançado — restaurar backup');
  const restoreButton = profile.indexOf('Restaurar JSON');
  assert.ok(restore > 0 && restoreButton > restore, 'restaurar escondido no Avançado');
  assert.match(profile, /onChange=\{handleRestoreBackup\}/); // handler preservado
  assert.match(profile, /Exportar Backup Completo/);
  assert.match(profile, /Importar Planilha \(Excel\)/);
});

test('cofre de cartão oculto sem apagar dados', () => {
  const cards = read('features/wallet/pages/WalletCardsPage.tsx');
  assert.doesNotMatch(cards, />Dados do cartão</);
  assert.match(cards, /<CardVaultModal/); // fluxo opt-in pós-criação preservado
  const editor = read('components/wallet/CardEditModal.tsx');
  const advanced = editor.indexOf('Avançado — cofre do cartão');
  const vaultButton = editor.indexOf('Número completo e código de segurança');
  assert.ok(advanced > 0 && vaultButton > advanced);
  assert.equal(existsSync('components/wallet/CardVaultModal.tsx'), true);
  assert.equal(existsSync('components/wallet/CardProtectedFields.tsx'), true);
});

test('EN/ES congelados: sem seletor de idioma, dicionários retidos', () => {
  assert.doesNotMatch(read('pages/ProfilePage.tsx'), /<LanguageSelector/);
  assert.doesNotMatch(read('features/auth/AuthScreen.tsx'), /<LoginLanguageSwitcher/);
  assert.equal(existsSync('i18n/locales/en.ts'), true);
  assert.equal(existsSync('i18n/locales/es.ts'), true);
});
