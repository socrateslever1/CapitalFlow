import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAiStatementRows, parseStatementOfx, parseSmartFinancialDocument, detectStatementImageMime } from '../../utils/statementSmartReader';
import { formatCardSummaryForClipboard, copyCardDataToClipboard, copyCardFieldToClipboard, copyCardLastFourToClipboard } from '../../utils/cardClipboard';
import type { PersonalWalletCard } from '../../services/personalWallet.service';

test('OFX Parser - extrai transações bancárias e de cartão com custo R$ 0,00', async () => {
  const sampleOfxContent = `
OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
  <SIGNONMSGSRSV1>
    <SONRS>
      <STATUS><CODE>0<SEVERITY>INFO</STATUS>
      <DTSERVER>20261025120000[-03:EST]
      <LANGUAGE>POR
      <FI><ORG>Nubank<FID>260</FI>
    </SONRS>
  </SIGNONMSGSRSV1>
  <BANKMSGSRSV1>
    <STMTTRNRS>
      <STMTRS>
        <CURDEF>BRL
        <BANKTRANLIST>
          <STMTTRN>
            <TRNTYPE>DEBIT
            <DTPOSTED>20261020120000
            <TRNAMT>-45.90
            <FITID>nubank-tx-001
            <NAME>UBER TRIP SAO PAULO
          </STMTTRN>
          <STMTTRN>
            <TRNTYPE>DEBIT
            <DTPOSTED>20261021120000
            <TRNAMT>-180.50
            <FITID>nubank-tx-002
            <NAME>SUPERMERCADO PAO DE ACUCAR
            <MEMO>COMPRA 01/03
          </STMTTRN>
          <STMTTRN>
            <TRNTYPE>CREDIT
            <DTPOSTED>20261022120000
            <TRNAMT>3500.00
            <FITID>nubank-tx-003
            <NAME>SALARIO EMPRESA XYZ
          </STMTTRN>
        </BANKTRANLIST>
      </STMTRS>
    </STMTTRNRS>
  </BANKMSGSRSV1>
</OFX>
`;

  const dummyFile = {
    name: 'extrato_nubank.ofx',
    type: 'application/x-ofx',
    text: async () => sampleOfxContent,
    arrayBuffer: async () => Buffer.from(sampleOfxContent),
  } as unknown as File;

  // Teste para CARTÃO
  const cardResult = await parseStatementOfx(dummyFile, 'CARD');
  assert.equal(cardResult.sourceType, 'OFX');
  assert.equal(cardResult.costLabel, 'R$ 0,00 (Processamento Local)');
  assert.equal(cardResult.institutionDetected, 'Nubank');
  assert.equal(cardResult.rows.length, 3);

  // Primeira compra Uber (valor positivo para cartão de crédito)
  const uberRow = cardResult.rows.find(r => r.description.includes('UBER'));
  assert.ok(uberRow);
  assert.equal(uberRow.amount, 45.90);
  assert.equal(uberRow.category, 'Transporte');

  // Compra parcelada Supermercado
  const marketRow = cardResult.rows.find(r => r.description.includes('SUPERMERCADO'));
  assert.ok(marketRow);
  assert.equal(marketRow.amount, 180.50);
  assert.ok(['Alimentação', 'Compras'].includes(marketRow.category));
  assert.equal(marketRow.installmentNumber, 1);
  assert.equal(marketRow.installmentTotal, 3);

  // Teste para CONTA BANCÁRIA (ACCOUNT)
  const accountResult = await parseStatementOfx(dummyFile, 'ACCOUNT');
  const salaryRow = accountResult.rows.find(r => r.description.includes('SALARIO'));
  assert.ok(salaryRow);
  assert.equal(salaryRow.amount, 3500.00);
  assert.equal(salaryRow.category, 'Salário');
});

test('Smart Financial Document Dispatcher - despacha OFX automaticamente', async () => {
  const sampleOfx = `
<OFX>
  <BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
    <STMTTRN>
      <TRNTYPE>DEBIT
      <DTPOSTED>20261010120000
      <TRNAMT>-89.90
      <FITID>tx-test-01
      <NAME>FARMACIA RAIA
    </STMTTRN>
  </BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;

  const ofxFile = {
    name: 'fatura_inter.ofx',
    type: 'application/octet-stream',
    text: async () => sampleOfx,
    arrayBuffer: async () => Buffer.from(sampleOfx),
  } as unknown as File;

  const res = await parseSmartFinancialDocument(ofxFile, 'CARD');
  assert.equal(res.sourceType, 'OFX');
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].description, 'FARMACIA RAIA');
  assert.equal(res.rows[0].category, 'Saúde');
  assert.equal(res.rows[0].amount, 89.90);
});

test('OFX merchant categories share transport and food detection', async () => {
  const content = `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
    <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261021120000<TRNAMT>-22.50<FITID>food-1<NAME>99Food pedido</STMTTRN>
    <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261022120000<TRNAMT>-120.00<FITID>bus-1<NAME>EUCATUR PASSAGEM</STMTTRN>
  </BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  const file = { name: 'categorias.ofx', type: 'application/x-ofx', arrayBuffer: async () => Buffer.from(content) } as unknown as File;
  const result = await parseStatementOfx(file, 'CARD');
  assert.deepEqual(result.rows.map(row => row.category), ['Alimenta\u00e7\u00e3o', 'Transporte']);
});

test('AI statement rows reject missing structure, impossible dates and invalid amounts', () => {
  assert.throws(() => normalizeAiStatementRows(undefined, 'hash'), /sem transações estruturadas/);
  const normalized = normalizeAiStatementRows([
    { date: '2026-02-30', description: 'Data impossível', amount: 10 },
    { date: '2026-10-20', description: 'Valor inválido', amount: 'não é valor' },
    { date: '2026-10-21', description: 'Compra válida', amount: 12.345 },
  ], 'hash');
  assert.equal(normalized.skipped, 2);
  assert.equal(normalized.rows.length, 1);
  assert.equal(normalized.rows[0].date, '2026-10-21');
  assert.equal(normalized.rows[0].amount, 12.35);
  assert.equal(normalized.rows[0].selected, false);
});

test('known local merchant rules override generic AI category labels', () => {
  const normalized = normalizeAiStatementRows([
    { date: '2026-10-21', description: '99Food pedido', amount: 22.5, category: 'Outros' },
  ], 'hash');
  assert.equal(normalized.rows[0].category, 'Alimenta\u00e7\u00e3o');
});

test('Card Clipboard Utility - formata e permite copiar dados do cartão para uso na carteira', async () => {
  const dummyCard: PersonalWalletCard = {
    id: 'card-123',
    nickname: 'Nubank Ultravioleta',
    issuer: 'Nubank',
    brand: 'Mastercard Black',
    last_four: '8899',
    credit_limit: 25000,
    used_limit: 4500,
    available_limit: 20500,
    closing_day: 1,
    due_day: 10,
    current_bill: 4500,
    status: 'ACTIVE',
  };

  const formatted = formatCardSummaryForClipboard(dummyCard);
  assert.ok(formatted.includes('Nubank Ultravioleta'));
  assert.ok(formatted.includes('Mastercard Black'));
  assert.ok(formatted.includes('8899'));
  // The established clipboard summary contains identification, not invoice dates.
  assert.ok(!formatted.includes('Dia 10'));
  assert.ok(!formatted.includes('Dia 1'));

  // Mock navigator.clipboard para ambiente Node.js de teste
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    value: {
      writeText: async () => {},
    },
    configurable: true,
    writable: true,
  });

  try {
    const copyResult = await copyCardDataToClipboard(dummyCard);
    assert.equal(copyResult.success, true);
    assert.ok(copyResult.message.includes('copiados'));

    // Validação de cópia dos 4 dígitos
    const lastFourResult = await copyCardLastFourToClipboard('8899');
    assert.equal(lastFourResult.success, true);
    assert.ok(lastFourResult.message.includes('8899'));

    const fieldResult = await copyCardFieldToClipboard('Vencimento', 'Dia 10');
    assert.equal(fieldResult.success, true);
    assert.equal(fieldResult.message, 'Vencimento copiado.');

    const emptyFieldResult = await copyCardFieldToClipboard('Vencimento', '');
    assert.equal(emptyFieldResult.success, false);
    assert.equal(emptyFieldResult.message, 'Vencimento não informado.');
  } finally {
    // Cleanup
  }
});

test('account image rows fail closed on unknown direction, conflicting signs and fractional cents', () => {
  const item = { date: '2026-10-21', description: 'Movimentação fictícia' };
  const result = normalizeAiStatementRows([
    { ...item, amount: 100, direction: 'INCOME' },
    { ...item, amount: -25.12, direction: 'EXPENSE' },
    { ...item, amount: 10, direction: 'UNKNOWN' },
    { ...item, amount: -12, direction: 'INCOME' },
    { ...item, amount: 5.123, direction: 'INCOME' },
    { ...item, amount: '20', direction: 'INCOME' },
  ], 'hash', true);
  assert.equal(result.skipped, 4);
  assert.deepEqual(result.rows.map(row => [row.amount, row.selected, row.confidence]), [[100, false, 'REVIEW'], [-25.12, false, 'REVIEW']]);
});
test('image dispatch blocks without explicit account consent and keeps card restrictions', async () => {
  const file = new File(['synthetic'], 'synthetic.png', { type: 'image/png' });
  await assert.rejects(parseSmartFinancialDocument(file, 'ACCOUNT'), /Autorize/);
  await assert.rejects(parseSmartFinancialDocument(file, 'CARD', { cloudConsent: true }), /desativada/);
});

test('image MIME is checked from bytes rather than filename or declared type', () => {
  assert.equal(detectStatementImageMime(Uint8Array.from([137,80,78,71,13,10,26,10])), 'image/png');
  assert.equal(detectStatementImageMime(Uint8Array.from([255,216,255])), 'image/jpeg');
  assert.equal(detectStatementImageMime(Uint8Array.from([82,73,70,70,0,0,0,0,87,69,66,80])), 'image/webp');
  assert.equal(detectStatementImageMime(new TextEncoder().encode('<html>')), null);
  assert.equal(detectStatementImageMime(new Uint8Array()), null);
});
test('unsupported or oversized image is rejected before any provider call', async () => {
  await assert.rejects(parseSmartFinancialDocument(new File(['not an image'], 'fake.png', {type:'image/png'}), 'ACCOUNT', {cloudConsent:true}), /Imagem inválida/);
  await assert.rejects(parseSmartFinancialDocument(new File([new Uint8Array(5*1024*1024+1)], 'large.png', {type:'image/png'}), 'ACCOUNT', {cloudConsent:true}), /5 MB/);
});
