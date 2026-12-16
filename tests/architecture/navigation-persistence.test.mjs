import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(path, 'utf8');

test('barra móvel usa a ordem de cada perfil e suporta arraste por toque', () => {
 const nav=read('layout/BottomNav.tsx');
 assert.match(nav, /normalizeMobileNavOrder\(mobileNavOrder\)/);
 assert.match(nav, /moveMobileTab\(previous, dragged\.tab, target\)/);
 assert.match(nav, /setPointerCapture/);
 assert.match(nav, /touchAction: 'none'/);
 assert.match(nav, /saveMobileNavOrder\(draftOrder\)/);
 assert.doesNotMatch(nav, /const mobileTabs = \[/);
});
test('salvamento não ignora erros e mantém ordem local quando a rede falha', () => {
 const state=read('hooks/useAppState.ts');
 assert.match(state, /writeStoredNavigation\(profileId/);
 assert.match(state, /\.select\('id'\)\.maybeSingle\(\)/);
 assert.match(state, /retryPendingNavigation\(searchId\)/);
 assert.match(state, /setMobileNavOrder\(mobile\)/);
 assert.doesNotMatch(state, /if \(error\) console\.error\(error\)/);
 const header=read('layout/HeaderBar.tsx');
 assert.match(header,/moveTabInOrder\(previous, dragged\.tab, target\)/);
 assert.match(header,/await saveNavOrder\(draftNavOrder\)/);
 assert.match(header,/disabled=\{savingNav\}/);
 const profile=read('pages/ProfilePage.tsx');
 assert.doesNotMatch(profile,/Barra Superior \(Fixo\)/);
 assert.doesNotMatch(profile,/Personalizar Menus/);
});
test('a preferência móvel é separada da configuração desktop, com RLS existente', () => {
 const migration=read('supabase/migrations/20261106220000_profile_mobile_navigation_order.sql');
 assert.match(migration,/ADD COLUMN IF NOT EXISTS ui_mobile_nav_order/);
 assert.match(migration,/jsonb_array_length/);
 assert.doesNotMatch(migration,/DROP TABLE|DISABLE ROW LEVEL SECURITY/);
 const app=read('App.tsx'),shell=read('layout/AppShell.tsx');
 assert.match(app,/mobileNavOrder=\{mobileNavOrder\}/);
 assert.match(app,/desktopNavOrder=\{visibleDesktopNavOrder\}/);
  assert.match(app,/saveDesktopNavOrder=\{\(nextOrder: AppTab\[\]\) => saveNavConfig\(nextOrder, hubOrder\)\}/);
 assert.match(app,/navOrder=\{visibleHubOrder\}/);
 assert.match(shell,/navOrder=\{desktopNavOrder\}/);
 assert.match(shell,/saveNavOrder=\{saveDesktopNavOrder\}/);
 assert.match(shell,/saveMobileNavOrder=\{saveMobileNavOrder\}/);
 const types=read('types.ts');
 assert.match(types,/ui_mobile_nav_order\?: AppTab\[\]/);
});
test('modo organizar da barra móvel oculta botões flutuantes que cobririam Concluir/Cancelar', () => {
 const nav=read('layout/BottomNav.tsx'),css=read('index.css'),mascot=read('components/ai/MasterMascot.tsx'),walletFab=read('features/wallet/components/WalletExpenseFab.tsx');
 assert.match(nav,/data-editing=\{editing \? 'true' : undefined\}/);
 assert.match(mascot,/className="fab-mascot fixed/);
 assert.match(walletFab,/fab-action-container/);
 assert.match(css,/\.bottom-nav-mobile\[data-editing="true"\]\) \.fab-action-container/);
 assert.match(css,/\.bottom-nav-mobile\[data-editing="true"\]\) \.fab-mascot/);
});

test('busca de contratos no APK não fica encoberta por FAB, mascote ou navegação ao digitar', () => {
 const controls = read('components/dashboard/DashboardControls.tsx');
 const css = read('index.css');
 const shell = read('layout/AppShell.tsx');
 assert.match(controls, /data-dashboard-contract-search/);
 assert.match(controls, /inputMode="search"/);
 assert.match(controls, /enterKeyHint="search"/);
 assert.match(controls, /onChange=\{e => setSearchTerm\(e\.target\.value\)\}/);
 assert.match(controls, /onKeyDown=\{event =>/);
 assert.match(controls, /event\.currentTarget\.blur\(\)/);
 assert.match(controls, /viewport\?\.addEventListener\('resize', onViewportResize\)/);
 assert.match(controls, /viewport\?\.removeEventListener\('resize', onViewportResize\)/);
 assert.match(controls, /input\.scrollIntoView\(\{ block: 'nearest'/);
 assert.match(css, /@media \(max-width: 767px\)/);
 for (const className of ['fab-action-container', 'bottom-nav-mobile', 'fab-mascot']) {
   assert.ok(css.includes('body:has(input[data-dashboard-contract-search]:focus) .' + className));
 }
 assert.match(css, /visibility: hidden;\s*pointer-events: none;/);
 assert.match(shell, /<QuickActionsFab/);
 assert.match(read('layout/QuickActionsFab.tsx'), /fab-action-container fixed/);
 assert.match(shell, /<BottomNav/);
 assert.match(shell, /<MasterMascot/);
});

test('busca não altera o filtro de contratos no domínio nem executa operações financeiras', () => {
 const controls = read('components/dashboard/DashboardControls.tsx');
 const filters = read('domain/filters/loanFilters.ts');
 assert.match(filters, /\(l\.debtorName \|\| ''\)\.toLowerCase\(\)\.includes\(lower\)/);
 assert.match(filters, /debtorDocument/);
 assert.doesNotMatch(controls, /supabase\.(rpc|from)\(/);
});
