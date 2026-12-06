import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { SmartReveal } from '../../components/ui/SmartReveal';

test('Smart Reveal hides optional explanations, keeps a semantic title and visible action, respects reduced motion', () => {
  const html = renderToStaticMarkup(<SmartReveal title="Movimentar conta" trailing={<button type="button">Saldo inicial</button>}>Explicação de teste</SmartReveal>);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /aria-hidden="true" inert=""/);
  assert.match(html, /grid-rows-\[0fr\]/);
  assert.match(html, /motion-reduce:transition-none/);
  assert.match(html, /Saldo inicial/);
  assert.match(html, /Explicação de teste/);
});
test('account movement comes before category slot and statement, with a sixth import action', () => {
  const activity = readFileSync('components/wallet/AccountActivityPanel.tsx', 'utf8');
  const details = readFileSync('components/wallet/AccountDetailsPage.tsx', 'utf8');
  assert.ok(activity.indexOf('title="Movimentar conta"') < activity.indexOf('{betweenMovementAndStatement}'));
  assert.ok(activity.indexOf('{betweenMovementAndStatement}') < activity.indexOf('Extrato da conta'));
  assert.match(activity, /sm:grid-cols-6/);
  assert.match(activity, /setImportOpen\(true\)/);
  assert.doesNotMatch(activity, /Importar PDF/);
  assert.match(details, /betweenMovementAndStatement=\{<>[\s\S]*CategoryBreakdownPanel[\s\S]*AccountPendingOperations/);
});
