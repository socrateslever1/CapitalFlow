import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupItauLeftColumnRows, isItauInvoiceText, parseStatementLines } from '../../utils/walletStatementPdf';

// Dados fictícios que reproduzem o layout de duas colunas: lançamentos à esquerda, quadros de limite à direita.
const item = (str: string, x: number, y: number) => ({ str, transform: [1, 0, 0, 1, x, y] });
const page2 = [
  item('Lançamentos: compras e saques', 133, 660),
  item('DATA', 133, 650), item('ESTABELECIMENTO', 161, 650), item('VALOR EM R$', 289, 650),
  item('Limites de crédito', 352, 650),
  item('01/10', 133, 630), item('Loja Exemplo 02/03', 161, 630), item('81,16', 316, 630), item('Limite total de crédito', 352, 631),
  item('vestuário CIDADE', 161, 620),
  item('25/10', 133, 611), item('Lanche Exemplo', 161, 611), item('36,00', 314, 611),
  item('Juros do rotativo', 351, 529), item('0,00', 533, 529),
  item('L', 120, 440), item('Total dos lançamentos atuais', 133, 440), item('117,16', 310, 440),
  item('Compras parceladas - próximas faturas', 133, 420),
  item('01/10', 133, 400), item('Loja Exemplo 03/03', 161, 400), item('81,16', 316, 400),
];

test('fatura Itaú: lê só a coluna de lançamentos e para no total, sem importar parcelas futuras', () => {
  assert.equal(isItauInvoiceText([{ text: 'Banco Itaú S.A. 341-7' }, { text: 'Lançamentos: compras e saques' }]), true);
  const lines = [
    { key: 'v', text: 'Vencimento: 02/12/2026' },
    ...groupItauLeftColumnRows(page2, 2, 595),
  ];
  const { rows } = parseStatementLines(lines, 'CARD', { fixedDateCeiling: true });
  assert.deepEqual(rows.map(row => [row.date, row.amount, row.description]), [
    ['2026-10-01', 81.16, 'Loja Exemplo 02/03'],
    ['2026-10-25', 36, 'Lanche Exemplo'],
  ]);
  assert.equal(rows[0].installmentNumber, 2);
  assert.equal(rows.reduce((sum, row) => sum + row.amount, 0), 117.16);
});

test('lista em ordem crescente mantém o ano da fatura em todas as linhas', () => {
  const { rows } = parseStatementLines([
    { key: 'v', text: 'Vencimento: 02/01/2027' },
    { key: 'h', text: 'Lançamentos: compras e saques' },
    { key: 'a', text: '10/12 Loja A 10,00' },
    { key: 'b', text: '20/12 Loja B 20,00' },
    { key: 'c', text: '28/12 Loja C 30,00' },
  ], 'CARD', { fixedDateCeiling: true });
  assert.deepEqual(rows.map(row => row.date), ['2026-12-10', '2026-12-20', '2026-12-28']);
});
