import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bankNoticeAutoSheetEnabledKey, bankNoticeCanReview, flipBankNoticeDirection,
  matchBankNoticeAccount, matchBankNoticeAccountCandidates,
  normalizeBankNoticeStatus, parseBankNoticeAutoSheetEnabled, recentBankNotices,
  suggestClientByPayer, suggestInvoicePayment, suggestReceiptDescription,
} from '../../features/wallet/domain/bankNoticeReview';

// Todos os nomes, bancos e valores são fictícios.
const cards = [
  { id: 'card-a', nickname: 'Cartão Exemplo', issuer: 'Banco Exemplo', institution_key: 'banco-exemplo', last_four: '0000', status: 'ACTIVE' },
  { id: 'card-b', nickname: 'Outro Cartão', issuer: 'Banco Distinto', institution_key: 'banco-distinto', last_four: '1111', status: 'ACTIVE' },
];
const cycles = [
  { cardId: 'card-a', dueMonth: '2027-01-01', amountCents: 123456 },
  { cardId: 'card-a', dueMonth: '2027-02-01', amountCents: 50000 },
  { cardId: 'card-b', dueMonth: '2027-01-01', amountCents: 123456 },
];
const notice = (over: Record<string, unknown> = {}) => ({
  institution: 'Banco Exemplo', cents: 123456, at: Date.UTC(2026, 11, 23, 12),
  mode: 'ACCOUNT' as const, direction: 'OUT' as const, ...over,
});

test('1. saída com valor exato da fatura do mesmo banco classifica pagamento de fatura', () => {
  const suggestion = suggestInvoicePayment(notice(), cards, cycles);
  assert.equal(suggestion.classified, true);
  assert.equal(suggestion.reason, 'exact-amount');
  assert.equal(suggestion.cardId, 'card-a');
  assert.equal(suggestion.dueMonth, '2027-01-01');
  assert.equal(suggestion.aboveInvoice, false);
});

test('1. valor igual em fatura de outro banco não classifica', () => {
  const suggestion = suggestInvoicePayment(
    notice({ institution: 'Banco Sem Cartão' }), cards, cycles);
  assert.equal(suggestion.classified, false);
});

test('1. texto de fatura com valor divergente classifica p/ baixa parcial', () => {
  const suggestion = suggestInvoicePayment(
    notice({ cents: 60000, invoiceHint: true }), cards, cycles);
  assert.equal(suggestion.classified, true);
  assert.equal(suggestion.reason, 'invoice-text');
  assert.equal(suggestion.cardId, 'card-a');
  assert.equal(suggestion.dueMonth, '2027-01-01');
  assert.equal(suggestion.aboveInvoice, false);
});

test('1. valor acima da fatura gera aviso; recebimento nunca é fatura', () => {
  const above = suggestInvoicePayment(
    notice({ cents: 200000, invoiceHint: true }), cards, cycles);
  assert.equal(above.aboveInvoice, true);
  assert.equal(suggestInvoicePayment(
    notice({ direction: 'IN', invoiceHint: true }), cards, cycles).classified, false);
});

test('1. duas faturas do mesmo banco com mesmo valor: ambíguo, pré-seleciona a mais antiga', () => {
  const suggestion = suggestInvoicePayment(notice(), cards, [
    ...cycles, { cardId: 'card-a', dueMonth: '2026-12-01', amountCents: 123456 },
  ]);
  assert.equal(suggestion.ambiguous, true);
  assert.equal(suggestion.dueMonth, '2026-12-01');
});

test('2. inverter direção troca recebimento e pagamento sem perder valor', () => {
  const flipped = flipBankNoticeDirection(notice({ direction: 'IN', mode: 'CARD' }));
  assert.equal(flipped.direction, 'OUT');
  assert.equal(flipped.mode, 'ACCOUNT');
  assert.equal(flipped.cents, 123456);
  assert.equal(flipBankNoticeDirection(flipped).direction, 'IN');
});

test('4. folha automática só itens dos últimos 7 dias e padrão ligada', () => {
  const now = Date.UTC(2026, 11, 23, 12);
  const items = [
    { id: 'hoje', at: now - 3_600_000 },
    { id: 'seis-dias', at: now - 6 * 86_400_000 },
    { id: 'oito-dias', at: now - 8 * 86_400_000 },
  ];
  assert.deepEqual(recentBankNotices(items, now).map(i => i.id), ['hoje', 'seis-dias']);
  assert.equal(parseBankNoticeAutoSheetEnabled(null), true);
  assert.equal(parseBankNoticeAutoSheetEnabled('1'), true);
  assert.equal(parseBankNoticeAutoSheetEnabled('0'), false);
  assert.notEqual(bankNoticeAutoSheetEnabledKey('u1'), bankNoticeAutoSheetEnabledKey('u2'));
});

test('5. pagador pré-sugere cliente único; ambíguo ou parcial não pré-seleciona', () => {
  const clients = [
    { id: 'c1', name: 'Cliente Exemplo da Silva' },
    { id: 'c2', name: 'Cliente Exemplo Souza' },
    { id: 'c3', name: 'Outra Pessoa Fictícia' },
  ];
  assert.equal(suggestClientByPayer('CLIENTE EXEMPLO DA SILVA', clients).clientId, 'c1');
  assert.equal(suggestClientByPayer('Outra Pessoa', clients).clientId, 'c3');
  const ambiguous = suggestClientByPayer('Cliente Exemplo', clients);
  assert.equal(ambiguous.clientId, null);
  assert.equal(ambiguous.candidateIds.length, 2);
  assert.equal(suggestClientByPayer('Cliente', clients).clientId, null);
  assert.equal(suggestClientByPayer(null, clients).clientId, null);
  // Item 39: força e ambiguidade explícitas para a tela sinalizar.
  assert.equal(suggestClientByPayer('CLIENTE EXEMPLO DA SILVA', clients).strength, 'exact');
  assert.equal(ambiguous.ambiguous, true);
  assert.equal(ambiguous.strength, 'strong');
  // Nome abreviado único é chute fraco pré-selecionado e sinalizado.
  const weak = suggestClientByPayer('Outra P', clients);
  assert.equal(weak.clientId, 'c3');
  assert.equal(weak.strength, 'weak');
  assert.equal(weak.ambiguous, false);
  // Abreviado que casa com dois nunca pré-seleciona em silêncio.
  const weakAmbiguous = suggestClientByPayer('Cliente E', clients);
  assert.equal(weakAmbiguous.clientId, null);
  assert.equal(weakAmbiguous.ambiguous, true);
  // Apelido do contrato (nome do devedor) casa igual ao cadastro.
  const byAlias = suggestClientByPayer('Devedor Apelido Fictício', [
    { id: 'c9', name: 'Cadastro Diferente', aliases: ['Devedor Apelido Fictício'] },
  ]);
  assert.equal(byAlias.clientId, 'c9');
  assert.equal(byAlias.strength, 'exact');
});

test('6. estados do histórico: confirmada/vinculada não reoferece, ignorada pode lançar depois', () => {
  assert.equal(normalizeBankNoticeStatus('CONFIRMED'), 'CONFIRMED');
  assert.equal(normalizeBankNoticeStatus('lixo'), 'PENDING');
  assert.equal(bankNoticeCanReview('PENDING'), true);
  assert.equal(bankNoticeCanReview('IGNORED'), true);
  assert.equal(bankNoticeCanReview('CONFIRMED'), false);
  assert.equal(bankNoticeCanReview('LINKED'), false);
});

test('7. lista densa agrupa por dia de Manaus com total líquido', async () => {
  const { groupBankNoticesByDay } = await import(
    '../../features/wallet/domain/bankNoticeReview');
  // 25/12/2026 12:00 em Manaus = 16:00 UTC.
  const now = Date.UTC(2026, 11, 25, 16);
  const items = [
    { id: 'a', at: Date.UTC(2026, 11, 25, 15), cents: 1000, direction: 'OUT' as const },
    { id: 'b', at: Date.UTC(2026, 11, 25, 14), cents: 2500, direction: 'IN' as const },
    // 24/12 23:30 em Manaus (ontem), ainda 25/12 em UTC.
    { id: 'c', at: Date.UTC(2026, 11, 25, 3, 30), cents: 700, direction: 'OUT' as const },
    { id: 'd', at: Date.UTC(2026, 11, 20, 15), cents: 900, direction: 'OUT' as const },
  ];
  const groups = groupBankNoticesByDay(items, now);
  assert.deepEqual(groups.map(g => g.label), ['Hoje', 'Ontem', 'dom 20/12']);
  assert.deepEqual(groups[0].items.map(i => i.id), ['a', 'b']);
  assert.equal(groups[0].inCents, 2500);
  assert.equal(groups[0].outCents, 1000);
  assert.equal(groups[0].netCents, 1500);
  assert.equal(groups[1].netCents, -700);
});

test('8. origem identificada: conta do banco pré-seleciona só com casamento único', () => {
  const accounts = [
    { id: 'acc-a', nickname: 'Conta Exemplo', bank_name: 'Banco Exemplo', institution_key: 'banco-exemplo' },
    { id: 'acc-b', nickname: 'Conta Distinta', bank_name: 'Banco Distinto', institution_key: 'banco-distinto' },
    { id: 'acc-c', nickname: 'Conta Arquivada', bank_name: 'Banco Exemplo', institution_key: 'banco-exemplo', archived_at: '2026-01-01' },
  ];
  // Instituição fora da tabela de apelidos casa pelo nome do banco.
  assert.equal(matchBankNoticeAccount(notice({ direction: 'IN' }), accounts)?.id, 'acc-a');
  assert.deepEqual(
    matchBankNoticeAccountCandidates(notice(), accounts).map(a => a.id), ['acc-a']);
  // Duas contas do mesmo banco: ambíguo, nenhuma pré-seleciona e as
  // candidatas são expostas p/ a folha ordenar e pedir a escolha.
  const two = [...accounts,
    { id: 'acc-d', nickname: 'Poupança Exemplo', bank_name: 'Banco Exemplo', institution_key: 'banco-exemplo' }];
  assert.equal(matchBankNoticeAccount(notice(), two), null);
  assert.deepEqual(
    matchBankNoticeAccountCandidates(notice(), two).map(a => a.id), ['acc-a', 'acc-d']);
  // Apelido não prova banco: conta de outro banco apelidada com o nome
  // do banco do aviso nunca pré-seleciona (revisão independente).
  assert.equal(matchBankNoticeAccount(
    notice({ institution: 'Nubank' }),
    [{ id: 'y', nickname: 'Conta Nubank', bank_name: 'Banco Distinto', institution_key: 'banco-distinto' }]), null);
  // Sem banco cadastrado, o apelido continua valendo (conta legada).
  assert.equal(matchBankNoticeAccount(
    notice({ institution: 'Nubank' }),
    [{ id: 'z', nickname: 'Conta Nubank' }])?.id, 'z');
  // Prefixo não é mesmo banco: "Banco Exemplo" ≠ "Banco Exemplo Mais".
  assert.equal(matchBankNoticeAccount(notice(),
    [{ id: 'w', nickname: 'Conta Mais', bank_name: 'Banco Exemplo Mais' }]), null);
  assert.equal(matchBankNoticeAccount(notice(),
    [{ id: 'v', nickname: 'Conta Financeira', bank_name: 'Exemplo Financeira' }]), null);
  // Apelido nomeado pelo usuário não prova banco desconhecido.
  assert.equal(matchBankNoticeAccount(
    notice({ institution: 'Banco Desconhecido' }),
    [{ id: 'x', nickname: 'Conta do Banco Desconhecido', bank_name: 'Outro Banco' }]), null);
});

test('8. corrida 99 e carteira Samsung Pay nunca pré-selecionam conta', () => {
  const accounts = [
    { id: 'acc-99', nickname: '99Pay', bank_name: '99Pay', institution_key: '99pay' },
    { id: 'acc-samsung', nickname: 'Samsung Pay', bank_name: 'Samsung Pay' },
  ];
  assert.equal(matchBankNoticeAccount(notice({ institution: '99 (corridas)' }), accounts), null);
  assert.deepEqual(matchBankNoticeAccountCandidates(
    notice({ institution: '99 (corridas)' }), accounts), []);
  assert.equal(matchBankNoticeAccount(notice({ institution: 'Samsung Pay' }), accounts), null);
  // Aviso da própria 99Pay continua casando.
  assert.equal(matchBankNoticeAccount(notice({ institution: '99Pay' }), accounts)?.id, 'acc-99');
});

test('9. descrição sugerida: quem mandou + modalidade, editável', () => {
  assert.equal(suggestReceiptDescription({
    isPix: true, payer: 'Cliente Exemplo da Silva', modality: 'INTEREST',
    installmentNumber: 3, recurring: true,
  }), 'Pix recebido de Cliente Exemplo da Silva — juros, renovação do contrato (parcela 3)');
  assert.equal(suggestReceiptDescription({
    isPix: true, payer: 'Cliente Exemplo', modality: 'FULL', installmentNumber: 3,
  }), 'Pix recebido de Cliente Exemplo — quitação (parcela 3)');
  assert.equal(suggestReceiptDescription({
    payer: 'Cliente Exemplo', modality: 'PARTIAL', installmentNumber: 2, agreement: true,
  }), 'Recebimento de Cliente Exemplo — pagamento parcial (parcela 2 do acordo)');
  assert.equal(suggestReceiptDescription({ isPix: true }), 'Pix recebido');
  assert.equal(suggestReceiptDescription({
    clientName: 'Cliente Exemplo', modality: 'INTEREST_LATE', recurring: true,
  }), 'Recebimento de Cliente Exemplo — juros e atraso, renovação do contrato');
});
