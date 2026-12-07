import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, MemoryRouter } from 'react-router-dom';
import { WalletPayablesPanel } from '../../components/wallet/WalletPayablesPanel';
import { resolveWalletPayablesTab, walletPayablesTabParams } from '../../features/wallet/domain/walletPayablesNavigation';
import type { PersonalWalletPayable } from '../../services/personalWallet.service';
import { RecurringObligationsPanel } from '../../components/wallet/RecurringObligationsPanel';
import { recurringObligationFixture } from './fixtures/recurring-obligation';

const recurring = readFileSync('components/wallet/RecurringObligationsPanel.tsx', 'utf8');
const payables = readFileSync('components/wallet/WalletPayablesPanel.tsx', 'utf8');
const actionRow = 'mt-2 flex flex-wrap items-center gap-1 border-t border-slate-800 pt-1';
const card = recurring.slice(recurring.indexOf('visibleItems.map(item=>'), recurring.indexOf('{archivedItems.length>0'));
const revisionForm = payables.match(/<form id="revise-payable-form"[\s\S]*?<\/form>/)?.[0] ?? '';

test('o card de recorrência renderiza Editar, Excluir e Gerenciar com alvos de toque', () => {
  const html = renderToStaticMarkup(React.createElement(RecurringObligationsPanel, {
    items: [recurringObligationFixture], accounts: [], cards: [], onSaved: async () => {},
  }));
  assert.ok(html.includes(`class="${actionRow}"`));
  assert.match(html,/<summary[^>]*aria-label="Opções do compromisso"/);
  for (const [label, color] of [
    ['Editar recorrência', 'text-blue-300'],
    ['Excluir recorrência', 'text-rose-300'],
    [`Gerenciar ${recurringObligationFixture.description}`, 'ml-auto'],
  ]) {
    const button = html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))?.[0] ?? '';
    assert.match(button, label.startsWith('Gerenciar')?/min-h-11/:/min-h-11 min-w-11/, label);
    assert.ok(button.includes(color), label);
    assert.doesNotMatch(button, /\bdisabled(?:=|\s|>)/, label);
  }
});

test('dívidas e recorrências usam o componente único para layout e ações', () => {
  for (const [source, type] of [[payables, 'dívida'], [card, 'recorrência']]) {
    assert.match(source, /<CommitmentCard/);
    assert.ok(source.includes("label:'Editar "+type+"'"));
    assert.ok(source.includes("label:'Excluir "+type+"'"));
  }
  const shared=readFileSync('components/wallet/CommitmentCard.tsx','utf8');
  assert.ok(shared.includes(actionRow));
  assert.match(shared,/min-h-11 min-w-11/);
});

test('a edição da dívida conserva os cinco campos e a nota de pagamento em um grid', () => {
  assert.match(revisionForm, /className="grid gap-3 sm:grid-cols-2"/);
  assert.match(revisionForm, />Credor<input[\s\S]*>Descrição<input[\s\S]*<CategoryPickerField className="sm:col-span-2"[\s\S]*>Valor total<FinancialCalculatorInput[\s\S]*>Vencimento<input[\s\S]*sm:col-span-2">Já pago:/);
  assert.match(revisionForm, /role="alert" className="[^"]*sm:col-span-2"/);
});

test('as ações diretas usam o editor e a confirmação do modelo sem depender da revisão da dívida', () => {
  assert.ok(card.includes("edit={{label:'Editar recorrência',disabled:busy,onClick:()=>startEdit(item)}}"));
  assert.ok(card.includes("remove={{label:'Excluir recorrência',disabled:busy,onClick:()=>openManage(item.id, { confirmDelete: true })}}"));
  assert.match(recurring, /const openManage=.*confirmDelete=false.*setConfirmDelete\(confirmDelete\)/);
  assert.doesNotMatch(card, /revisionAvailable|payableRevisionAvailable/i);
  assert.match(recurring, /personalWalletService\.updateRecurringObligation\(editingId,/);
  assert.match(recurring, /personalWalletService\.deleteRecurringObligation\(managed.id\)/);
});

const recurringPayable: PersonalWalletPayable = {
  id: 'pagavel-ficticio', creditor_name: recurringObligationFixture.creditor_name,
  creditor_type: 'COMPANY', description: recurringObligationFixture.description,
  amount: 23.45, total_amount: 23.45, outstanding_balance: 23.45,
  due_date: '2026-01-02', status: 'PENDING', interest_rate: 0, fine_percent: 0,
  created_at: '2026-01-01',
};
const commitmentsUrl = '/carteira/compromissos?aba=dividas&divida=pagavel-ficticio&mes=2026-01';
const recurringTabSearch = '?' + walletPayablesTabParams(
  new URL(commitmentsUrl, 'https://example.test').searchParams, 'recorrentes',
).toString();

function renderPayable(recurringObligationsByPayable = new Map<string, typeof recurringObligationFixture>()) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[commitmentsUrl]}>
      <WalletPayablesPanel payables={[recurringPayable]} accounts={[]} cards={[]} saving={false}
        onPay={async () => {}} recurringObligationsByPayable={recurringObligationsByPayable}
        recurringTabSearch={recurringTabSearch} />
    </MemoryRouter>,
  );
}

test('o pagável vinculado mantém a ação de pagar e mostra o dia do modelo no selo âmbar', () => {
  const html = renderPayable(new Map([[recurringPayable.id, recurringObligationFixture]]));
  assert.match(html, /class="[^"]*text-amber-300[^"]*">Recorrente · dia 15<\/span>/);
  assert.match(html, /<button[^>]*aria-label="Pagar dívida"/);
});

test('o link do selo leva à aba Recorrentes e preserva o mês', async () => {
  const html = renderPayable(new Map([[recurringPayable.id, recurringObligationFixture]]));
  const href = html.match(/<a[^>]*href="([^"]+)"[^>]*><span[^>]*>Recorrente · dia 15/)?.[1];
  assert.ok(href);
  const router = createMemoryRouter([{ path: '/carteira/compromissos', element: null }], {
    initialEntries: [commitmentsUrl],
  });
  try {
    await router.navigate(href.replaceAll('&amp;', '&'));
    const params = new URLSearchParams(router.state.location.search);
    assert.equal(resolveWalletPayablesTab(params), 'recorrentes');
    assert.equal(params.get('mes'), '2026-01');
    assert.equal(params.has('divida'), false);
  } finally {
    router.dispose();
  }
});

test('um pagável com os mesmos dados do modelo fica sem selo quando seu ID não tem vínculo', () => {
  const html = renderPayable(new Map([['outro-pagavel-ficticio', recurringObligationFixture]]));
  assert.ok(html.includes(recurringPayable.description));
  assert.doesNotMatch(html, /Recorrente · dia/);
});
