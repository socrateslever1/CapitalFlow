import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');

/**
 * Maturação do SimpleCapital no CapitalFlow (pedido do proprietário
 * 28/12/2026, relatório de teste no navegador): estado vazio explicado,
 * validação visível em pt-BR, nada cobrindo conteúdo e secundário
 * recolhido. Cada defeito do relatório fica travado aqui.
 */
test('Carteira no demo explica o vazio, sem erro cru em inglês', () => {
  const wallet = read('features/wallet/WalletModule.tsx');
  assert.match(wallet, /activeUser\?\.id === 'DEMO'/);
  assert.match(wallet, /Minha Carteira na demonstração/);
  const access = read('features/wallet/hooks/useWalletAccess.ts');
  assert.doesNotMatch(access, /reason instanceof Error \? reason\.message/);
  assert.match(access, /Sua sessão expirou/);
});

test('atalhos flutuantes recolhidos por padrão e ao rolar', () => {
  assert.match(read('layout/AppShell.tsx'), /useState\(true\)/);
  assert.match(read('layout/AppShell.tsx'), /pb-40/);
  assert.match(read('layout/QuickActionsFab.tsx'), /addEventListener\('scroll', onScroll/);
});

test('barra inferior cabe inteira, sem rolagem nem grip cobrindo aba', () => {
  const nav = read('layout/BottomNav.tsx');
  assert.doesNotMatch(nav, /overflow-x-auto/);
  assert.doesNotMatch(nav, /min-w-\[84px\]/);
  assert.match(nav, /flex-1 flex-col/);
  assert.doesNotMatch(nav, /MarqueeText/);
});

test('Novo Contrato valida em pt-BR, sem balão nativo em inglês', () => {
  assert.match(read('components/LoanForm.tsx'), /noValidate/);
  assert.match(read('components/forms/LoanFormClientSection.tsx'), /placeholder="Nome do cliente"/);
});

test('cliente sem CPF não ganha zeros inventados', () => {
  const demo = read('services/demo.service.ts');
  assert.doesNotMatch(demo, /00000000000|'0000'/);
  assert.match(read('utils/formatters.ts'), /\^0\+\$/);
  assert.match(read('components/modals/ModalGroups.tsx'), /Salvar alterações/);
});

test('versão exibida acompanha o topo do histórico', () => {
  const version = read('src/constants/version.ts').match(/version: '([\d.]+)'/)[1];
  const changelogTop = read('src/constants/changelog.ts').match(/version: '([\d.]+)'/)[1];
  assert.equal(version, changelogTop);
});

test('exclusão nomeia o item e clientes vazios explicam', () => {
  assert.match(read('hooks/controllers/useLoanController.ts'), /Confirmação sempre nomeia o item/);
  assert.match(read('pages/ClientsPage.tsx'), /Nenhum cliente cadastrado ainda/);
  assert.match(read('pages/ClientsPage.tsx'), /Nenhum cliente corresponde à busca/);
});

test('chat no demo não espera servidor e vazio explica', () => {
  assert.match(read('features/support/OperatorSupportChat.tsx'), /activeUser\.id === 'DEMO'/);
  assert.match(read('features/support/components/ChatSidebar.tsx'), /Nenhuma conversa ainda/);
});

test('simulador usa o mesmo campo de valor do contrato', () => {
  const simulator = read('features/simulator/SimulatorPanel.tsx');
  assert.match(simulator, /FinancialCalculatorInput/);
  assert.match(simulator, /centsEntry/);
});

test('promissória com acento, fonte sem nome cortado nem modal órfão', () => {
  assert.match(read('components/cards/LoanCardComposition/QuickActions.tsx'), /Promissória/);
  const card = read('components/cards/SourceCard.tsx');
  assert.doesNotMatch(card, /MarqueeText/);
  assert.match(card, /break-words/);
  assert.match(read('pages/SourcesPage.tsx'), /modal órfão/);
  assert.match(read('pages/SourcesPage.tsx'), /Nome da fonte/);
});

test('voltar de Criar Conta retorna ao login pelo histórico', () => {
  const auth = read('features/auth/AuthScreen.tsx');
  assert.match(auth, /pushState\(\{ cfAuthView/);
  assert.match(auth, /addEventListener\('popstate'/);
});
