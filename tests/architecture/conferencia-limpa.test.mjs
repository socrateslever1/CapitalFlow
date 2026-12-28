import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');

/**
 * Conferência limpa (pedidos do proprietário 27/12/2026 21:36–21:38
 * Manaus, prints da tela, paridade SimpleCapital 1.5.58): "folha" sai
 * do nome da configuração (Avisos ao abrir o app), os textos de aviso
 * em vermelho/âmbar de origem/confiança saem da tela por completo
 * (sugestão segue pré-selecionada e corrigível; erro real continua) e
 * o cliente não ocupa a tela — só o sugerido/escolhido com selo e
 * Trocar abrindo busca/lista recolhida.
 */
test('configuração sem folha: Avisos ao abrir o app', () => {
  const page = read('features/wallet/pages/WalletBankNotificationsPage.tsx');
  assert.match(page, /Avisos ao abrir o app/);
  assert.doesNotMatch(page, /Folha automática/);
  const changelog = read('src/constants/changelog.ts');
  assert.doesNotMatch(changelog, /folha/i);
});

test('conferência sem textos de origem/confiança, sugestão preservada', () => {
  const shared = read('features/wallet/components/BankNoticeSuggestion.tsx');
  const review = shared.slice(shared.indexOf('export const BankNoticeReview'),
    shared.indexOf('const timeManaus'));
  for (const gone of [
    /contas desse banco — escolha a certa/,
    /conta não identificada/,
    /conta ou cartão a conferir/,
    /banco do cartão a conferir/,
    /ainda não é pagamento/,
    /confira se o valor é o da parcela/,
    /Provável duplicidade de outra fonte/,
    /Lançar mesmo assim continua possível/,
    /Valor igual ao de uma fatura/,
  ]) assert.doesNotMatch(review, gone);
  // Pré-seleção continua: conta/cartão do banco e candidatas primeiro.
  assert.match(review, /matchBankNoticeAccount\(item, data\.accounts\)/);
  assert.match(review, /matchBankNoticeCard\(item, data\.cards\)/);
  assert.match(review, /matchBankNoticeAccountCandidates\(item, data\.accounts\)/);
  // Erro real/bloqueio continua visível.
  assert.match(review, /maior que o saldo desta fatura/);
  assert.match(review, /<FormErrorSummary/);
  // Veredito continua na lista do radar/histórico.
  assert.match(shared, /Já existe lançamento igual:/);
  assert.match(shared, /Provável duplicidade: também avisado pelo/);
});

test('cliente numa linha só: selo Sugerido, Trocar com busca recolhida', () => {
  const income = read('features/wallet/components/QuickIncomeModal.tsx');
  for (const gone of [
    /cliente sugerido pelo nome/,
    /mais de um cliente com esse/,
    /nenhum\s+cliente com esse nome/,
    /Contrato sugerido pelo valor do aviso/,
    /Quem mandou:/,
  ]) assert.doesNotMatch(income, gone);
  assert.match(income, /Nenhum cliente escolhido/);
  assert.match(income, /Sugerido/);
  assert.match(income, /selectedClient \? 'Trocar' : 'Escolher'/);
  assert.match(income, /aria-label="Buscar cliente"/);
  assert.match(income, /clientPickerOpen &&/);
  assert.match(income, /setClientPickerOpen\(false\)/);
  assert.match(income, /Nenhum cliente encontrado\./);
  // Sugestão pelo pagador continua pré-selecionando; ambíguo não vincula.
  assert.match(income, /suggestClientByPayer\(/);
  assert.match(income, /suggestion\.candidateIds\.includes\(client\.id\)/);
});
