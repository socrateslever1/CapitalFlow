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
  assert.match(paymentsBlock, /<ChatIntegrationEntry \/>/);
  assert.doesNotMatch(interfaceBlock, /<ChatIntegrationEntry \/>/);
});

test('Perfil sincroniza seção com ?secao= e respeita histórico de voltar', () => {
  const profile = read('pages/ProfilePage.tsx');
  assert.match(profile, /useSearchParams/);
  assert.match(profile, /searchParams\.get\('secao'\)/);
  assert.match(profile, /capitalflow:back/);
});

test('useNavigationStack volta pelo caminho real percorrido e nunca desvia para NavHub', () => {
  const stack = read('hooks/useNavigationStack.ts');
  assert.doesNotMatch(stack, /openNavHub\(\)/);
  assert.match(stack, /const newStack = stack\.slice\(0, -1\)/);
});

test('WalletIntegrationsPage oferece botão Voltar pelo histórico do roteador', () => {
  const page = read('features/wallet/pages/WalletIntegrationsPage.tsx');
  assert.match(page, /routerNavigate\(-1\)/);
  assert.match(page, /<SystemBackButton onClick=\{handleGoBack\} \/>/);
  assert.ok(page.indexOf('<SystemBackButton') < page.indexOf('<WalletPageFrame'));
  assert.match(page, /else onNavigate\('visao-geral'\)/);
});
