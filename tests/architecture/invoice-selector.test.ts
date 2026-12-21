import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getInvoiceSelectorOptions } from '../../features/wallet/domain/invoiceSelector.ts';

test('fechada a pagar e atual aberta aparecem lado a lado', () => {
  assert.deepEqual(
    getInvoiceSelectorOptions({ payableMonth: '2027-01-01', payableState: 'CLOSED', openMonth: '2027-02-01' }),
    [
      { key: 'payable', dueMonth: '2027-01-01', label: 'Fechada' },
      { key: 'open', dueMonth: '2027-02-01', label: 'Atual (aberta)' },
    ],
  );
});

test('vencida sem pagar continua em destaque e a aberta a um toque', () => {
  assert.equal(
    getInvoiceSelectorOptions({ payableMonth: '2027-01-01', payableState: 'OVERDUE', openMonth: '2027-02-01' })[0].label,
    'Vencida',
  );
});

test('sem fatura fechada, só a atual aberta', () => {
  assert.deepEqual(
    getInvoiceSelectorOptions({ payableMonth: '2027-02-01', payableState: 'OPEN', openMonth: '2027-02-01' }),
    [{ key: 'open', dueMonth: '2027-02-01', label: 'Atual (aberta)' }],
  );
});

test('seletor visível na tela, sem Ver mais escondendo fatura', () => {
  const page = readFileSync(new URL('../../features/wallet/pages/WalletCardsPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /aria-label="Selecionar fatura"/);
  assert.match(page, /getInvoiceSelectorOptions/);
  assert.match(page, />Todas</);
  assert.doesNotMatch(page, /Ver mais \(\{invoiceCycles\.length - 1\}\)/);
  assert.match(page, /em destaque até vencer/);
});
