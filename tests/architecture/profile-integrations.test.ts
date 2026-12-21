import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(path:string)=>readFileSync(path,'utf8');
test('integration settings preserve profile navigation and do not mount unfinished forms',()=>{
 const page=read('pages/ProfilePage.tsx');
 assert.match(page,/Integrações da conta<\/h3>/);
 assert.doesNotMatch(page,/Pagamentos Real/);
 assert.doesNotMatch(page,/<WhatsAppConfig/);
 for(const label of ['Dados do Perfil','Segurança & Conta','Dados & Exportação','Financeiro & Metas','Preferências & Menus','Atualizações','WhatsApp','CRM']) assert.ok(page.includes(label),label);
 assert.match(page,/<InfinitePayConfig key=\{profileEditForm.id\}/);
 assert.ok(page.indexOf('Avançado — gateways de pagamento') < page.indexOf('<InfinitePayConfig'),
   'InfinitePay atrás do Avançado recolhido');
 assert.ok(page.indexOf('<ChatIntegrationEntry') < page.indexOf('Avançado — gateways de pagamento'),
   'conexões com IA continuam visíveis');
 assert.doesNotMatch(page,/max-h-\[calc\(100dvh-11rem\)\]/);
 assert.doesNotMatch(page,/sticky[^>]*bottom-0[\s\S]*Salvar Alterações/);
 assert.match(page,/border-t border-slate-800 flex justify-end[\s\S]*Salvar Alterações/);
});
test('disconnect persists an explicit empty tag and checkout does not revive global fallback',()=>{
 const service=read('services/paymentConfig.service.ts');
 const edge=read('supabase/functions/infinitepay-create-checkout/index.ts');
 const client=read('services/infinitepay.service.ts');
 const ui=read('features/profile/components/InfinitePayConfig.tsx');
 assert.match(service,/disconnectInfinitePayConfig[\s\S]*infinitepay_handle: ''[\s\S]*\.select\('infinitepay_handle'\)\.single\(\)/);
 assert.match(edge,/config \? config.infinitepay_handle : GLOBAL_INFINITEPAY_HANDLE/);
 assert.match(edge,/if \(configError\) return json/);
 assert.doesNotMatch(edge,/config\?\.infinitepay_handle \|\| GLOBAL/);
 const server=read('server.ts');
 assert.match(server,/functions\/v1\/infinitepay-create-checkout/);
 assert.match(server,/authorization\.startsWith\("Bearer "\)/);
 assert.match(server,/handle: _untrustedHandle/);
 assert.doesNotMatch(server,/api\.checkout\.infinitepay\.io\/links/);
 assert.doesNotMatch(client,/fetch\('\/api\/infinitepay\/checkout'/);
 assert.match(client,/CHECKOUT_UNCONFIRMED/);
 assert.match(ui,/dialog==='disconnect'/);
 assert.match(ui,/await paymentConfigService.disconnectInfinitePayConfig\(profileId\)/);
 assert.match(ui,/lock.current = true/);
 assert.match(ui,/Cobranças já emitidas podem continuar válidas/);
});
