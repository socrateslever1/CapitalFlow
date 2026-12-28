import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { formatCardAvailableOrigin } from '../../features/wallet/domain/cardAvailablePresentation';
import { maskDocument, maskDocumentPartial, maskPhone, maskPhonePartial } from '../../utils/formatters';

test('item 7: rótulo de estimativa exibe Disponível (estimado) e telas separam Limite total', () => {
  assert.equal(formatCardAvailableOrigin(null), 'Disponível (estimado)');

  const overview = readFileSync('features/wallet/components/WalletOverviewSummary.tsx', 'utf8');
  const cardsPage = readFileSync('features/wallet/pages/WalletCardsPage.tsx', 'utf8');
  assert.match(overview, /Limite total/);
  assert.match(cardsPage, /Limite total:/);
});

test('item 8: Simulador mantém estado neutro com dica antes da interação do usuário', () => {
  const simulator = readFileSync('features/simulator/SimulatorPanel.tsx', 'utf8');
  assert.match(simulator, /hasInteractedWithAmount/);
  assert.match(simulator, /Informe o valor do capital para ver o resultado da simulação\./);
  assert.match(simulator, /Informe o pagamento desejado para simular o capital liberável\./);
});

test('item 9: Chat exibe skeleton/carregamento e erro específico antes do estado vazio Nenhuma conversa ainda', () => {
  const chat = readFileSync('features/support/OperatorSupportChat.tsx', 'utf8');
  const sidebar = readFileSync('features/support/components/ChatSidebar.tsx', 'utf8');
  assert.match(chat, /isLoadingLists/);
  assert.match(chat, /isLoading=\{isLoadingLists\}/);
  assert.match(chat, /loadError=\{loadError\}/);
  assert.match(chat, /translateServerMessage\(error\)/);
  assert.match(sidebar, /isLoading \?/);
  assert.match(sidebar, /Carregando conversas…/);
  assert.match(sidebar, /loadError && displayList\.length === 0/);
  assert.match(sidebar, /Tentar novamente/);
  assert.ok(sidebar.indexOf('Carregando conversas…') < sidebar.indexOf('loadError && displayList.length === 0'));
  assert.ok(sidebar.indexOf('loadError && displayList.length === 0') < sidebar.indexOf('Nenhuma conversa ainda'));
});

test('item 4: Caixa Livre explica ausência de fonte, desabilita Resgatar sem saldo/fonte e Capital isola fonte de teste', () => {
  const profitCard = readFileSync('components/cards/ProfitCard.tsx', 'utf8');
  const dashboardPage = readFileSync('pages/DashboardPage.tsx', 'utf8');
  const dashboardSidebar = readFileSync('components/dashboard/DashboardSidebar.tsx', 'utf8');
  const sourcesPage = readFileSync('pages/SourcesPage.tsx', 'utf8');
  const sourceCard = readFileSync('components/cards/SourceCard.tsx', 'utf8');

  assert.match(profitCard, /const hasEligibleSource = hasProfitSource \?\? balance > 0/);
  assert.match(profitCard, /const canWithdraw = hasEligibleSource && balance > 0/);
  assert.match(profitCard, /Sem fonte Caixa Livre ativa/);
  assert.match(profitCard, /Fonte: \$\{sourceName\}/);
  assert.match(profitCard, /disabled=\{!canWithdraw\}/);

  assert.match(dashboardPage, /resolveProfitBalance\(sources, activeUser\)/);
  assert.match(dashboardPage, /hasProfitSource=\{profitPosition\.mode === 'SOURCE'\}/);
  assert.match(dashboardSidebar, /resolveProfitBalance\(sources, activeUser\)/);
  assert.match(dashboardSidebar, /hasProfitSource=\{profitPosition\.mode === 'SOURCE'\}/);

  assert.match(sourcesPage, /const operationalSources = displayedSources\.filter\(source => !isTestSource\(source\)\)/);
  assert.match(sourcesPage, /const testSources = displayedSources\.filter\(isTestSource\)/);
  assert.match(sourcesPage, /Fontes de teste \(fora dos cálculos financeiros\)/);
  assert.match(sourceCard, /Fonte de teste/);
});

test('item 5 parcial: lista de clientes mascara parcialmente CPF e telefone e ficha mantém completo', () => {
  assert.equal(maskDocumentPartial('12345678901', false), '•••.456.789-••');
  assert.equal(maskDocumentPartial('12345678901', true), '•••.•••.•••-••');
  assert.equal(maskDocumentPartial('12345678000199', false), '••.345.678/••••-••');
  assert.equal(maskDocument('12345678901', false), '123.456.789-01');

  assert.equal(maskPhonePartial('92991234567', false), '(92) •••••-4567');
  assert.equal(maskPhonePartial('9232345678', false), '(92) ••••-5678');
  assert.equal(maskPhonePartial('92991234567', true), '(••) •••••-••••');
  assert.equal(maskPhone('92991234567', false), '(92) 99123-4567');

  const clientsPage = readFileSync('pages/ClientsPage.tsx', 'utf8');
  assert.match(clientsPage, /maskDocumentPartial\(\(client as any\)\.document, isStealthMode\)/);
  assert.match(clientsPage, /maskPhonePartial\(client\.phone, isStealthMode\)/);
  assert.match(clientsPage, /maskDocument\(selectedClient\.document, isStealthMode\)/);
  assert.match(clientsPage, /maskPhone\(selectedClient\.phone, isStealthMode\)/);
});
