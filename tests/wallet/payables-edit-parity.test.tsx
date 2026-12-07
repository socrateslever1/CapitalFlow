import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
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
