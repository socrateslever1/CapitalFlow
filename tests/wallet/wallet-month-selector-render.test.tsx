import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WalletMonthSelector } from '../../features/wallet/components/WalletMonthSelector';

test('seletor mensal mostra o mês, a situação e o atalho Hoje só fora do mês atual', () => {
  const current = renderToStaticMarkup(<WalletMonthSelector month="2026-11" today="2026-11-28" onChange={() => {}} />);
  assert.ok(current.includes('Novembro de 2026') && current.includes('Mês atual'));
  assert.ok(!current.includes('>Hoje<'));
  assert.ok(current.includes('aria-label="Mês anterior"') && current.includes('aria-label="Próximo mês"'));
  const future = renderToStaticMarkup(<WalletMonthSelector month="2027-01" today="2026-11-28" onChange={() => {}} />);
  assert.ok(future.includes('Janeiro de 2027') && future.includes('Previsão') && future.includes('>Hoje<'));
  const past = renderToStaticMarkup(<WalletMonthSelector month="2026-09" today="2026-11-28" onChange={() => {}} />);
  assert.ok(past.includes('Mês encerrado'));
});
