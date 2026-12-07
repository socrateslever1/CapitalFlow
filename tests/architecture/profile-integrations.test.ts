import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(path:string)=>readFileSync(path,'utf8');
test('integration settings preserve profile navigation and do not mount unfinished forms',()=>{
 const page=read('pages/ProfilePage.tsx');
 assert.match(page,/Integrações <span/);
 assert.doesNotMatch(page,/Pagamentos Real/);
 assert.doesNotMatch(page,/<WhatsAppConfig/);
 for(const label of ['Dados do perfil','Perfil e segurança','Dados da conta','Financeiro e metas','Preferências e menus','Atualizações','WhatsApp','CRM']) assert.ok(page.includes(label),label);
 assert.match(page,/<InfinitePayConfig key=\{profileEditForm.id\}/);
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
 assert.match(client,/if \(config && !String\(config.infinitepay_handle/);
 assert.match(ui,/dialog==='disconnect'/);
 assert.match(ui,/await paymentConfigService.disconnectInfinitePayConfig\(profileId\)/);
 assert.match(ui,/lock.current = true/);
 assert.match(ui,/Cobranças já emitidas podem continuar válidas/);
});
