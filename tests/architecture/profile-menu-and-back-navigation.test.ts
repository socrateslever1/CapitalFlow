import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

test('Perfil mantém menu lateral uniforme, sem "Outras configurações" em Integrações e com IA em Integrações', () => {
  const profile = read('pages/ProfilePage.tsx');

  assert.doesNotMatch(profile, /Outras configurações/);
  assert.doesNotMatch(profile, /activeSection === 'PAYMENTS' \? 'hidden lg:block/);

  const paymentsStart = profile.indexOf("{activeSection === 'PAYMENTS' && (");
  const interfaceStart = profile.indexOf("{activeSection === 'INTERFACE' && (");
  const securityStart = profile.indexOf("{activeSection === 'SECURITY' && (");
  assert.ok(paymentsStart > 0 && interfaceStart > paymentsStart && securityStart > interfaceStart);

  const paymentsBlock = profile.slice(paymentsStart, interfaceStart);
  const interfaceBlock = profile.slice(interfaceStart, securityStart);

  assert.match(paymentsBlock, /<InfinitePayConfig/);
  assert.match(paymentsBlock, /<ChatIntegrationEntry onConnect=\{openConnections\} \/>/);
  assert.doesNotMatch(interfaceBlock, /<ChatIntegrationEntry\b/);
});

test('Perfil sincroniza seção com ?secao= e respeita histórico de voltar', () => {
  const profile = read('pages/ProfilePage.tsx');
  assert.match(profile, /useSearchParams/);
  assert.match(profile, /searchParams\.get\('secao'\)/);
  assert.match(profile, /capitalflow:back/);
});

test('useNavigationStack volta pelo caminho real percorrido e nunca desvia para o menu', () => {
  const stack = read('hooks/useNavigationStack.ts');
  assert.doesNotMatch(stack, /openAppMenu\(\)/);
  assert.match(stack, /const newStack = stack\.slice\(0, -1\)/);
});

test('WalletIntegrationsPage oferece botão Voltar pelo histórico do roteador', () => {
  const page = read('features/wallet/pages/WalletIntegrationsPage.tsx');
  assert.match(page, /routerNavigate\(-1\)/);
  // Voltar integrado no cabeçalho enxuto da sub-seção (sem botão solto acima).
  assert.match(page, /onBack=\{handleGoBack\}/);
  assert.doesNotMatch(page, /SystemBackButton/);
  assert.match(page, /else onNavigate\('visao-geral'\)/);
});

test('conexões IA abrem no Perfil, com retorno local e compatibilidade de endereço antigo', () => {
  const profile = read('pages/ProfilePage.tsx');
  const entry = read('components/settings/ChatIntegrationEntry.tsx');
  const app = read('App.tsx');
  const access = read('features/profile/components/ProfileChatConnections.tsx');
  const shell = read('layout/AppShell.tsx');
  assert.match(entry, /onClick=\{onConnect\}/);
  assert.doesNotMatch(entry, /\/carteira\/integracoes/);
  assert.match(profile, /params.set\('conexao', 'ia'\)/);
  assert.match(profile, /if \(connectionsOpen\) return <ProfileChatConnections/);
  assert.match(profile, /params.delete\('conexao'\)/);
  assert.match(app, /routerNavigate\('\/\?secao=integracoes&conexao=ia', \{ replace: true \}\)/);
  // Gate só de sessão autenticada: sem módulo Carteira e sem comparar
  // auth.uid() com perfis.id (identificadores diferentes).
  assert.doesNotMatch(access, /useWalletAccess|user_modulos/);
  assert.match(access, /gate\.status === 'authenticated'/);
  assert.match(access, /<Connections key=\{gate\.userId\} onNavigate=\{onBack\} onBack=\{onBack\}/);
  assert.match(shell, /!isSimulator && !isProfileConnections/);
});

test('URL explícita das conexões não é apagada durante hidratação da sessão', () => {
  const app = read('App.tsx');
  const restore = read('hooks/usePersistedTab.ts');
  assert.match(app, /const isProfileConnectionPath = CHAT_INTEGRATION_ENABLED/);
  assert.match(app, /if \(isProfileConnectionPath\) \{\s*if \(!activeUser\) return;/);
  assert.match(app, /usePersistedTab\(activeTab, handleSetActiveTab, isProfileConnectionPath\)/);
  assert.ok(restore.indexOf('if (skipInitialRestore) return;') < restore.indexOf("localStorage.getItem('cm_last_tab')"));
});

test('public-view state is initialized before profile connection route is evaluated', () => {
  const app = read('App.tsx');
  assert.ok(app.indexOf('const isPublicView =') < app.indexOf('const isProfileConnectionPath ='));
});
