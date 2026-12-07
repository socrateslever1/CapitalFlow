import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {WalletCommitmentsNavigation} from '../../features/wallet/components/WalletCommitmentsNavigation';
const render=(activeTab:React.ComponentProps<typeof WalletCommitmentsNavigation>['activeTab'])=>renderToStaticMarkup(<MemoryRouter><WalletCommitmentsNavigation activeTab={activeTab} searchParams={new URLSearchParams('mes=2026-01')} onCreate={()=>{}}/></MemoryRouter>);
test('início tem quatro destinos e uma única criação',()=>{
 const html=render('inicio');
 for(const label of ['Vencimentos','Dívidas avulsas','Dívidas fixas','Linha do tempo'])assert.ok(html.includes(label));
 assert.equal((html.match(/Novo compromisso/g)||[]).length,1);
 assert.equal((html.match(/<a /g)||[]).length,4);
 assert.match(html,/tipo=avulsa/);
 const detail=render('recorrentes');assert.match(detail,/aba=inicio/);assert.doesNotMatch(detail,/Seções de Compromissos/);
});
test('prévia usa fatos reais, explicações recolhidas e histórico sem extrato geral',()=>{
 const page=readFileSync('features/wallet/pages/WalletPayablesPage.tsx','utf8');
 assert.match(page,/monthDue.filter\(item=>item.status==='OPEN'\|\|item.status==='OVERDUE'\)/);
 assert.match(page,/payablesById.get/);assert.match(page,/next.set\('divida',id.slice/);
 assert.match(page,/operations: \[\]/);assert.match(page,/shownTimeline.map/);assert.match(page,/cardInvoiceDates: data.cardInvoiceFacts/);
 assert.match(readFileSync('components/wallet/RecurringObligationsPanel.tsx','utf8'),/<SmartReveal title="Como funcionam as dívidas fixas"/);
 assert.match(readFileSync('features/wallet/components/WalletExpenseFab.tsx','utf8'),/!onCommitments&&<button/);
});
