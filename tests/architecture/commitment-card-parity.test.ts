import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { WalletPayablesPanel } from '../../components/wallet/WalletPayablesPanel';
import type { PersonalWalletPayable, WalletRecurringObligation } from '../../services/personalWallet.service';

const read = (filePath: string) => readFileSync(filePath, 'utf8');

test('dívidas e recorrências compartilham CommitmentCard no conceito A', () => {
  const shared = read('components/wallet/CommitmentCard.tsx');
  const payables = read('components/wallet/WalletPayablesPanel.tsx');
  const recurring = read('components/wallet/RecurringObligationsPanel.tsx');
  const page = read('features/wallet/pages/WalletPayablesPage.tsx');

  for (const panel of [payables, recurring]) {
    assert.match(panel, /import \{CommitmentCard\} from '\.\/CommitmentCard'/);
    assert.match(panel, /<CommitmentCard/);
    assert.doesNotMatch(panel, /mt-2 flex flex-wrap items-center gap-1 border-t border-slate-800 pt-1/);
  }

  assert.match(shared, /<CreditorLogo size="sm"/);
  assert.match(shared, /min-h-11 min-w-11/);
  assert.match(shared, /<Pencil size=\{17\}/);
  assert.match(shared, /<Trash2 size=\{17\}/);
  assert.match(shared, /aria-describedby=\{action\.describedBy\}/);
  assert.match(shared, /disabled=\{action\.disabled\}/);
  assert.match(shared, /ml-auto min-h-11 rounded-lg bg-emerald-700/);
  assert.match(shared, /'Pagar'/);

  assert.match(payables, /text-rose-300/);
  assert.match(payables, /Venc\./);
  assert.match(payables, /Recorrente · dia \{recurringObligation\.due_day\}/);
  assert.doesNotMatch(payables, /'Saldo devedor'/);

  const nav = page.match(/<nav aria-label="Seções de Compromissos"[\s\S]*?<\/nav>/)?.[0] ?? '';
  assert.doesNotMatch(nav, /grid-cols-2/);
  assert.match(nav, /flex flex-nowrap items-center gap-2 overflow-x-auto/);
  assert.match(nav, /aria-\[current=page\]:bg-blue-600 aria-\[current=page\]:text-white/);
  assert.match(nav, /walletPayablesTabParams\(searchParams, 'timeline'\)/);
  assert.match(nav, /aria-current=\{activeTab === 'timeline'/);
  assert.match(nav, /<Clock3 /);
});

test('card de dívida renderiza valor rosa, vencimento, status no detalhe e selo de recorrência', () => {
  const sampleObligation: WalletRecurringObligation = {
    id: 'rec-ficticia',
    owner_user_id: 'usuario-ficticio',
    kind: 'EXPENSE',
    creditor_name: 'Fornecedor Exemplo',
    creditor_type: 'COMPANY',
    description: 'Assinatura mensal fictícia',
    category: 'Assinaturas',
    amount: 42,
    due_day: 12,
    origin_type: 'ACCOUNT',
    origin_account_id: 'conta-ficticia',
    origin_card_id: null,
    start_month: '2026-01-01',
    end_month: null,
    active: true,
    archived_at: null,
    created_at: '2025-01-01',
  };
  const payables: PersonalWalletPayable[] = [
    {
      id: 'div-atrasada',
      creditor_name: 'Fornecedor Exemplo',
      creditor_type: 'COMPANY',
      description: 'Assinatura mensal fictícia',
      amount: 42,
      total_amount: 42,
      outstanding_balance: 42,
      due_date: '2025-01-12',
      status: 'PENDING',
      interest_rate: 0,
      fine_percent: 0,
      created_at: '2025-01-01',
      updated_at: '2025-01-01',
    },
    {
      id: 'div-parcial',
      creditor_name: 'Prestador Fictício',
      creditor_type: 'PERSON',
      description: 'Serviço parcelado de exemplo',
      amount: 100,
      total_amount: 100,
      outstanding_balance: 60,
      due_date: '2025-01-15',
      status: 'PARTIAL',
      interest_rate: 0,
      fine_percent: 0,
      created_at: '2025-01-01',
      updated_at: '2025-01-01',
    },
  ];
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/carteira/dividas?aba=dividas'] },
      React.createElement(WalletPayablesPanel, {
        payables,
        accounts: [],
        cards: [],
        saving: false,
        showCreateButton: false,
        onPay: async () => {},
        recurringObligationsByPayable: new Map([['div-atrasada', sampleObligation]]),
        recurringTabSearch: '?aba=recorrentes',
      }),
    ),
  );

  assert.match(html, /Passivo aberto/);
  assert.match(html, /Vencido/);
  assert.doesNotMatch(html, /Próximos 30 dias/);
  assert.doesNotMatch(html, />Saldo devedor</);
  assert.match(html, /text-rose-300/);
  assert.match(html, /Atrasado · Venc\. 12\/01\/2025/);
  assert.match(html, /Parcial · Total/);
  assert.match(html, /Venc\. 15\/01\/2025/);
  assert.match(html, /Recorrente · dia 12/);
  assert.match(html, /aria-label="Editar dívida"/);
  assert.match(html, /aria-label="Excluir dívida"/);
  assert.match(html, /aria-label="Pagar dívida"/);
});
