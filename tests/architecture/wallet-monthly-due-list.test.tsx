import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  WalletMonthlyDueList,
  describeDueDate,
  resolveMonthDueItemAction,
} from '../../features/wallet/components/WalletMonthlyDueList';
import type { WalletMonthItem } from '../../features/wallet/domain/walletMonthView';

const sampleItems: WalletMonthItem[] = [
  {
    id: 'invoice-paid:card-a:2026-12',
    kind: 'INVOICE',
    title: 'Fatura Cartao Exemplo A',
    date: '2026-12-02',
    amount: 300,
    status: 'PAID',
    accountId: 'acc-1',
  },
  {
    id: 'payable:div-ficticia-1',
    kind: 'PAYABLE',
    title: 'Energia Residencial',
    date: '2026-12-05',
    amount: 100,
    status: 'OVERDUE',
    accountId: null,
  },
  {
    id: 'invoice:card-b:2026-12',
    kind: 'INVOICE',
    title: 'Fatura Cartao Exemplo B',
    date: '2026-12-10',
    amount: 100,
    status: 'OPEN',
    accountId: 'acc-1',
  },
];

test('describeDueDate formata datas relativas sem alterar itens pagos', () => {
  assert.equal(describeDueDate('2026-12-07', '2026-12-07', 'OPEN'), 'Vence hoje · 07/12/2026');
  assert.equal(describeDueDate('2026-12-08', '2026-12-07', 'OPEN'), 'Vence amanhã · 08/12/2026');
  assert.equal(describeDueDate('2026-12-10', '2026-12-07', 'OPEN'), 'Vence em 3 dias · 10/12/2026');
  assert.equal(describeDueDate('2026-12-05', '2026-12-07', 'OVERDUE'), 'Venceu há 2 dias · 05/12/2026');
  assert.equal(describeDueDate('2026-12-02', '2026-12-07', 'PAID'), 'Venc. 02/12/2026');
});

test('resolveMonthDueItemAction direciona faturas, contas e pendentes corretamente', () => {
  assert.deepEqual(resolveMonthDueItemAction(sampleItems[0]), { kind: 'CARD' });
  assert.deepEqual(resolveMonthDueItemAction(sampleItems[1]), { kind: 'PAYABLE', targetId: 'div-ficticia-1' });
  assert.deepEqual(
    resolveMonthDueItemAction({ ...sampleItems[1], id: 'pending:op-1', kind: 'PENDING_OUT' }),
    { kind: 'ACCOUNT' }
  );
});

test('WalletMonthlyDueList agrupa A pagar antes de Pagos, exibe KPIs, progresso e filtros', () => {
  const html = renderToStaticMarkup(
    React.createElement(WalletMonthlyDueList, {
      month: '2026-12',
      today: '2026-12-07',
      items: sampleItems,
      monthSelector: React.createElement('div', null, 'Seletor'),
      onSelectItem: () => {},
    })
  );

  assert.match(html, /Vencimentos de dezembro de 2026/);
  assert.match(html, /Em aberto/);
  assert.match(html, /Pago no mês/);
  assert.match(html, /Total do mês/);
  assert.match(html, /60% pago/);
  assert.match(html, /role="progressbar"/);
  assert.match(html, /Todos \(3\)/);
  assert.match(html, /Em aberto \(2\)/);
  assert.match(html, /Pagos \(1\)/);
  assert.match(html, /lg:grid-cols-2/);

  const openSectionIdx = html.indexOf('A pagar (2)');
  const paidSectionIdx = html.lastIndexOf('Pagos (1)');
  assert.ok(openSectionIdx > 0 && paidSectionIdx > openSectionIdx, 'Grupo A pagar deve aparecer antes de Pagos');
});

test('WalletMonthlyDueList com hideOpenPayables evita duplicar conta aberta, preserva totais e recolhe pagos', () => {
  const html = renderToStaticMarkup(
    React.createElement(WalletMonthlyDueList, {
      month: '2026-12',
      today: '2026-12-07',
      items: sampleItems,
      hideOpenPayables: true,
      monthSelector: React.createElement('div', null, 'Seletor'),
      onSelectItem: () => {},
    })
  );

  // Totais mensais continuam somando tudo (300 pago / 500 total = 60% pago)
  assert.match(html, /60% pago/);
  // Fatura em aberto aparece, mas a conta a pagar aberta (Energia Residencial) não duplica
  assert.match(html, /Fatura Cartao Exemplo B/);
  assert.doesNotMatch(html, /Energia Residencial/);
  // Pagos aparece recolhido como botão expansível
  assert.match(html, /Pagos no mês \(1\)/);
  assert.match(html, /aria-expanded="false"/);
});

test('WalletMonthlyDueList nunca exibe 100% pago enquanto houver valor em aberto', () => {
  const html = renderToStaticMarkup(
    React.createElement(WalletMonthlyDueList, {
      month: '2026-12',
      today: '2026-12-07',
      items: [
        { id: 'invoice-paid:c1:2026-12', kind: 'INVOICE', title: 'Fatura Exemplo', date: '2026-12-02', amount: 996, status: 'PAID', accountId: null },
        { id: 'payable:p1', kind: 'PAYABLE', title: 'Conta Exemplo', date: '2026-12-10', amount: 4, status: 'OPEN', accountId: null },
      ],
      monthSelector: React.createElement('div', null, 'Seletor'),
    })
  );
  assert.match(html, /99% pago/);
  assert.doesNotMatch(html, /100% pago/);
});

test('WalletMonthlyDueList exibe estado vazio amigavel quando nao ha vencimentos', () => {
  const html = renderToStaticMarkup(
    React.createElement(WalletMonthlyDueList, {
      month: '2026-12',
      today: '2026-12-07',
      items: [],
      monthSelector: React.createElement('div', null, 'Seletor'),
    })
  );
  assert.match(html, /Nada vence neste mês\./);
});
