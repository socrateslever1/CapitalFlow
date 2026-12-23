import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bankNoticeOriginNote, collectExistingWalletEntries, findBankNoticeDuplicate, findCrossSourceDuplicate,
  hasBankNoticeOrigin, type BankNoticeForMatch, type ExistingWalletEntry,
} from '../../features/wallet/domain/bankNoticeDuplicates';

// Valores, nomes e finais fictícios. 21/12/2026 15:00 em Manaus = 19:00 UTC.
const AT = Date.parse('2026-12-21T19:00:00Z');
const notice = (over: Partial<BankNoticeForMatch> = {}): BankNoticeForMatch => ({
  cents: 5250, at: AT, mode: 'CARD', institution: 'Bradesco',
  cardLastFour: '0000', merchant: 'LOJA EXEMPLO', ...over,
});
const entry = (over: Partial<ExistingWalletEntry> = {}): ExistingWalletEntry => ({
  id: 'entry-1', kind: 'CARD', description: 'Loja Exemplo', amountCents: 5250,
  dateIso: '2026-12-21', createdAtMs: AT + 5 * 60_000, cardLastFour: '0000',
  institutionTexts: ['Bradesco', 'bradesco', 'Cartão principal'], notes: null, ...over,
});

test('duplicado cruzado: lançamento do outro app marca a sugestão como já lançada', () => {
  const match = findBankNoticeDuplicate(notice(), [entry()]);
  assert.ok(match);
  assert.equal(match.entry.id, 'entry-1');
  assert.ok(match.reasons.includes('mesmo valor'));
  assert.ok(match.reasons.includes('cartão final 0000'));
});

test('sem final/estabelecimento na notificação, valor+dia+cartão+banco bastam', () => {
  const match = findBankNoticeDuplicate(
    notice({ cardLastFour: null, merchant: null }),
    [entry({ description: 'Despesa identificada por notificação do Bradesco', cardLastFour: null })],
  );
  assert.ok(match);
});

test('conta/Pix: operação de conta do mesmo banco e dia casa', () => {
  const match = findBankNoticeDuplicate(
    notice({ mode: 'ACCOUNT', institution: '99Pay', cardLastFour: null, merchant: null, cents: 1370 }),
    [entry({
      kind: 'ACCOUNT', description: 'Pix mercado (notificação bancária)', amountCents: 1370,
      cardLastFour: null, institutionTexts: ['99Pay', null, 'Conta 99'],
    })],
  );
  assert.ok(match);
  assert.ok(match.reasons.includes('origem: notificação bancária'));
});

test('compra igual legítima no mesmo dia: marca, mas a saída é lançar mesmo assim', () => {
  // Segunda compra idêntica (mesmo valor/loja/cartão) gera a mesma sugestão:
  // o domínio só sinaliza o casamento; a tela mantém "Lançar mesmo assim"
  // sempre disponível (travado em android-bank-notifications.test.mjs).
  const first = entry({ id: 'primeira' });
  const match = findBankNoticeDuplicate(notice(), [first]);
  assert.ok(match, 'sinaliza provável duplicidade');
  assert.equal(match.entry.description, 'Loja Exemplo', 'mostra qual lançamento casou');
});

test('sem falso positivo: valor diferente ou data distante não casam', () => {
  assert.equal(findBankNoticeDuplicate(notice(), [entry({ amountCents: 5251 })]), null);
  assert.equal(findBankNoticeDuplicate(notice(), [entry({ dateIso: '2026-12-18' })]), null);
  assert.equal(findBankNoticeDuplicate(notice(), [entry({ dateIso: '2026-12-25' })]), null);
});

test('sem falso positivo: final do cartão ou banco divergentes não casam', () => {
  assert.equal(findBankNoticeDuplicate(notice(), [entry({ cardLastFour: '9999' })]), null);
  assert.equal(findBankNoticeDuplicate(notice(), [entry({
    cardLastFour: null, institutionTexts: ['Nubank', 'nubank', 'Roxinho'],
  })]), null);
});

test('compra antiga de mesmo valor no dia não marca notificação nova', () => {
  // Lançamento criado 20h antes da notificação, sem banco/final conhecidos:
  // valor+dia sozinhos não bastam.
  const old = entry({
    createdAtMs: AT - 20 * 3_600_000, cardLastFour: null,
    institutionTexts: [null, null, 'Cartão'], description: 'Padaria',
  });
  assert.equal(findBankNoticeDuplicate(notice({ cardLastFour: null, merchant: null }), [old]), null);
});

test('dia vizinho só casa com corroboração forte (final + banco)', () => {
  assert.ok(findBankNoticeDuplicate(notice(), [entry({ dateIso: '2026-12-20' })]));
  assert.equal(findBankNoticeDuplicate(
    notice({ cardLastFour: null, merchant: null }),
    [entry({ dateIso: '2026-12-20', cardLastFour: null })],
  ), null);
});

test('marca de origem é gravável e reconhecível sem migration', () => {
  const note = bankNoticeOriginNote('Bradesco');
  assert.ok(hasBankNoticeOrigin(note));
  assert.ok(hasBankNoticeOrigin('Mercado (notificação bancária)'));
  assert.ok(!hasBankNoticeOrigin('Mercado'));
  assert.ok(!hasBankNoticeOrigin(null));
});

test('coleta da fonte comum ignora crédito de fatura, abertura, cancelado e estornado', () => {
  const entries = collectExistingWalletEntries({
    accounts: [{ id: 'acc-1', nickname: 'Conta', bank_name: 'Bradesco', account_type: 'CHECKING', balance: 0 }],
    cards: [{
      id: 'card-1', nickname: 'Principal', issuer: 'Bradesco', brand: null, last_four: '0000',
      credit_limit: 0, used_limit: 0, closing_day: null, due_day: null, current_bill: 0, status: 'ACTIVE',
    }],
    expenses: [
      { id: 'ok', description: 'Loja Exemplo', amount: 52.5, category: 'Compras', expense_date: '2026-12-21', due_date: null, status: 'PENDING', installment_count: 1, card_id: 'card-1', created_at: '2026-12-21T19:05:00Z' },
      { id: 'credito', description: 'Crédito', amount: 52.5, category: 'Compras', expense_date: '2026-12-21', due_date: null, status: 'PENDING', installment_count: 1, card_id: 'card-1', is_invoice_credit: true },
      { id: 'abertura', description: 'Abertura', amount: 52.5, category: 'Compras', expense_date: '2026-12-21', due_date: null, status: 'PENDING', installment_count: 1, card_id: 'card-1', is_opening_summary: true },
      { id: 'cancelada', description: 'Cancelada', amount: 52.5, category: 'Compras', expense_date: '2026-12-21', due_date: null, status: 'CANCELED', installment_count: 1, card_id: 'card-1' },
    ],
    accountOperations: [
      { id: 'op-ok', request_id: 'r1', operation_type: 'EXPENSE', from_account_id: 'acc-1', to_account_id: null, amount: 13.7, description: 'Pix', category: 'Outros', operation_date: '2026-12-21', created_at: '2026-12-21T19:01:00Z' },
      { id: 'op-estornada', request_id: 'r2', operation_type: 'EXPENSE', from_account_id: 'acc-1', to_account_id: null, amount: 13.7, description: 'Pix', category: 'Outros', operation_date: '2026-12-21', voided_at: '2026-12-21T20:00:00Z', created_at: '2026-12-21T19:01:00Z' },
      { id: 'op-entrada', request_id: 'r3', operation_type: 'INCOME', from_account_id: null, to_account_id: 'acc-1', amount: 13.7, description: 'Recebido', category: 'Outros', operation_date: '2026-12-21', created_at: '2026-12-21T19:01:00Z' },
    ],
  });
  assert.deepEqual(entries.map(e => e.id).sort(), ['ok', 'op-ok']);
  assert.equal(entries.find(e => e.id === 'ok')?.amountCents, 5250);
  assert.equal(entries.find(e => e.id === 'ok')?.cardLastFour, '0000');
});

test('mesma compra de duas fontes: uma sugestão marcada duplicada, não dois lançamentos', () => {
  const bradesco = notice({ id: 'a', packageName: 'com.bradesco', institution: 'Bradesco' });
  const samsung = notice({
    id: 'b', packageName: 'com.samsung.android.spay', institution: 'Samsung Pay',
    at: AT + 60_000, cardLastFour: null, merchant: null,
  });
  const cross = findCrossSourceDuplicate(samsung, [bradesco, samsung]);
  assert.ok(cross);
  assert.equal(cross.id, 'a');
  // Valor diferente ou mesma fonte não é duplicidade cruzada.
  assert.equal(findCrossSourceDuplicate(samsung, [notice({ id: 'c', packageName: 'com.bradesco', cents: 5251 })]), null);
  assert.equal(findCrossSourceDuplicate(samsung, [notice({ id: 'd', packageName: 'com.samsung.android.spay', institution: 'Samsung Pay' })]), null);
  // Corrida Uber x cartão: mesmo valor perto no tempo também cruza.
  const uber = notice({ id: 'e', packageName: 'com.ubercab', institution: 'Uber', merchant: null, cardLastFour: null });
  assert.equal(findCrossSourceDuplicate(uber, [bradesco])?.id, 'a');
});
