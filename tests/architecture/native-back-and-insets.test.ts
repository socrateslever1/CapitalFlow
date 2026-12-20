import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { getRouteBackFallback, resolveBackTarget } from '../../utils/nativeBackNavigation';
import { allowNextDocumentExit, handleDocumentExit } from '../../utils/webExitGuard';
import { createCardBackRegistry } from '../../utils/cardBackNavigation';
import { nextNavigationStack } from '../../utils/navigationStack';

const read = (path: string) => readFileSync(path, 'utf8');

test('hardware back prioritizes modal, nav hub, nested route, tab and final exit', () => {
  const base = { hasModal: false, hubOpen: false, pathname: '/', activeTab: 'DASHBOARD' };
  assert.equal(resolveBackTarget(base), 'exit-dialog');
  assert.equal(resolveBackTarget({ ...base, pathname: '/painel' }), 'exit-dialog');
  assert.equal(resolveBackTarget({ ...base, pathname: '/painel', canGoBackTab: true }), 'tab');
  assert.equal(resolveBackTarget({ ...base, canGoBackTab: true }), 'tab', 'home must go back through earlier tabs');
  assert.equal(resolveBackTarget({ ...base, activeTab: 'CLIENTS' }), 'tab');
  assert.equal(resolveBackTarget({ ...base, pathname: '/carteira/cartoes' }), 'route');
  assert.equal(resolveBackTarget({ ...base, hubOpen: true, activeTab: 'CLIENTS' }), 'hub');
  assert.equal(resolveBackTarget({ ...base, hasModal: true, hubOpen: true, pathname: '/carteira/cartoes' }), 'modal');
  assert.equal(getRouteBackFallback('/carteira/cartoes'), '/carteira/visao-geral');
  assert.equal(getRouteBackFallback('/contrato/abc'), '/painel');
  assert.equal(getRouteBackFallback('/carteira/visao-geral'), '/painel');
});

test('the canonical dashboard route confirms exit after internal back targets are exhausted', () => {
  const base = { hasModal: false, hubOpen: false, pathname: '/painel', activeTab: 'DASHBOARD' };
  assert.equal(resolveBackTarget(base), 'exit-dialog');
  assert.equal(resolveBackTarget({ ...base, canGoBackTab: true }), 'tab');
  assert.equal(resolveBackTarget({ ...base, hubOpen: true }), 'hub');
  assert.equal(resolveBackTarget({ ...base, hasModal: true }), 'modal');
  assert.equal(resolveBackTarget({ ...base, pathname: '/extrato' }), 'route');
});

test('only Capacitor Android receives hardware back; button exits only after explicit confirmation', () => {
  const hook = read('hooks/useExitGuard.ts');
  const app = read('App.tsx');
  const popup = read('components/system/ExitConfirmDialog.tsx');
  assert.match(hook, /Capacitor\.isNativePlatform\(\).*Capacitor\.getPlatform\(\) === 'android'/);
  assert.match(hook, /NativeApp\.addListener\('backButton',/);
  assert.match(hook, /requestDialogBack\(\)/);
  assert.match(hook, /capitalflow:back/);
  assert.match(hook, /options\.navigate\(-1\)/);
  assert.match(hook, /options\.goBackTab\(\)/);
  assert.match(hook, /setShowExitConfirm\(true\)/);
  assert.match(hook, /const confirmExit = useCallback/);
  assert.match(hook, /NativeApp\.exitApp\(\)/);
  assert.doesNotMatch(hook, /lastBackPress|Pressione novamente para sair/);
  assert.match(app, /<ExitConfirmDialog open=\{showExitConfirm\}/);
  assert.match(popup, /role="alertdialog"/);
  assert.match(popup, /aria-modal="true"/);
  assert.match(popup, /Continuar no app/);
  assert.match(popup, />\s*Sair\s*</);
  assert.match(app, /previousPathnameRef/, 'restores previous tab when nested wallet route ends');
});

test('native button plugin is in the bundle and checked after Capacitor sync', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.match(pkg.optionalDependencies['@capacitor/app'], /^8\./);
  assert.match(pkg.optionalDependencies['@capacitor/core'], /^8\./);
  assert.match(pkg.devDependencies['@capacitor/android'], /^8\./);
  assert.match(pkg.devDependencies['@capacitor/cli'], /^8\./);
  const workflow = read('.github/workflows/android-apk.yml');
  assert.match(workflow, /'@capacitor\/core','8\.6\.0'/);
  assert.match(workflow, /'@capacitor\/android','8\.6\.0'/);
  assert.match(workflow, /'@capacitor\/app','8\.1\.2'/);
  assert.match(workflow, /npx cap sync android/);
  assert.match(workflow, /capacitor\.plugins\.json/);
  assert.match(workflow, /p\.pkg==='@capacitor\/app'/);
  assert.match(workflow, /assembleRelease/);
});

test('safe-area top space is owned by body once in web and APK', () => {
  const html = read('index.html');
  const header = read('layout/HeaderBar.tsx');
  const shell = read('layout/AppShell.tsx');
  const css = read('index.css');
  const main = read('main.tsx');
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /padding: env\(safe-area-inset-top\)/);
  assert.doesNotMatch(header, /border-b border-slate-800 pt-safe/);
  assert.match(shell, /cf-app-shell/);
  assert.match(css, /\.cf-app-shell\s*\{/);
  assert.match(css, /calc\(100dvh - env\(safe-area-inset-top/);
  assert.match(css, /orientation: landscape/);
  assert.match(main, /document\.body\.dataset\.capacitorAndroid = 'true'/);
  assert.match(css, /body\[data-capacitor-android="true"\]/);
  assert.match(css, /padding: 0/);
  assert.match(css, /height: 100dvh/);
  assert.match(css, /@media \(max-height: 560px\)/);
});

test('Android 15+ system back is intercepted in native activity before default exit', () => {
  const activity = read('native/android/MainActivity.java');
  const patch = read('scripts/android/apply-native-shell.py');
  const hook = read('hooks/useExitGuard.ts');
  const workflow = read('.github/workflows/android-apk.yml');
  assert.match(activity, /extends BridgeActivity/);
  assert.match(activity, /getOnBackPressedDispatcher\(\)\.addCallback/);
  assert.match(activity, /new OnBackPressedCallback\(true\)/);
  assert.match(activity, /triggerWindowJSEvent\("capitalflow:android-back"\)/);
  assert.match(hook, /window\.addEventListener\('capitalflow:android-back'/);
  assert.match(hook, /window\.removeEventListener\('capitalflow:android-back'/);
  assert.match(patch, /android:enableOnBackInvokedCallback/);
  assert.match(patch, /"false"/);
  assert.match(workflow, /python3 scripts\/android\/apply-native-shell\.py/);
  assert.match(workflow, /getOnBackPressedDispatcher/);
});

test('back from wallet to dashboard does not loop back into the wallet', () => {
  // Painel -> Carteira empilha; Voltar desempilha a rota e a aba volta a
  // DASHBOARD: a pilha tem que desempilhar junto, senão o próximo Voltar
  // no Painel retorna pra Carteira em ping-pong infinito.
  let stack = ['DASHBOARD'];
  stack = nextNavigationStack(stack, 'MY_WALLET');
  assert.deepEqual(stack, ['DASHBOARD', 'MY_WALLET']);
  stack = nextNavigationStack(stack, 'DASHBOARD');
  assert.deepEqual(stack, ['DASHBOARD'], 'retorno ao Painel desempilha a Carteira');
  // No Painel com pilha esgotada, Voltar oferece sair — nunca reentra na Carteira.
  assert.equal(
    resolveBackTarget({
      hasModal: false, hubOpen: false, pathname: '/painel',
      activeTab: 'DASHBOARD', canGoBackTab: stack.length > 1,
    }),
    'exit-dialog',
  );
  // Caminho mais longo também desempilha passo a passo, sem crescer.
  let deep = ['DASHBOARD'];
  for (const tab of ['MY_WALLET', 'CLIENTS', 'MY_WALLET', 'DASHBOARD']) {
    deep = nextNavigationStack(deep, tab);
  }
  assert.deepEqual(deep, ['DASHBOARD']);
  // Aba repetida no topo não duplica; aba nova de verdade empilha.
  assert.deepEqual(nextNavigationStack(['DASHBOARD'], 'DASHBOARD'), ['DASHBOARD']);
  assert.deepEqual(
    nextNavigationStack(['DASHBOARD', 'MY_WALLET'], 'CLIENTS'),
    ['DASHBOARD', 'MY_WALLET', 'CLIENTS'],
  );
  const hook = read('hooks/useNavigationStack.ts');
  assert.match(hook, /nextNavigationStack\(prev, activeTab\)/);
});

test('back from dashboard preserves earlier pages until tab history is exhausted', () => {
  const stack = read('hooks/useNavigationStack.ts');
  const app = read('App.tsx');
  const hook = read('hooks/useExitGuard.ts');
  assert.match(stack, /const canGoBackPage = stack\.length > 1/);
  assert.match(stack, /if \(stack\.length <= 1\) return/);
  assert.doesNotMatch(stack, /if \(activeTab === 'DASHBOARD'\) return/);
  assert.match(app, /canGoBackTab: canGoBackPage/);
  assert.match(hook, /canGoBackTab: options\.canGoBackTab/);
});

test('status/navigation bars and cutouts use native dynamic WindowInsets without double CSS padding', () => {
  const activity = read('native/android/MainActivity.java');
  const css = read('index.css');
  const html = read('index.html');
  assert.match(activity, /WindowCompat\.setDecorFitsSystemWindows\(getWindow\(\), false\)/);
  assert.match(activity, /findViewById\(android\.R\.id\.content\)/);
  assert.match(activity, /ViewCompat\.setOnApplyWindowInsetsListener\(content/);
  assert.match(activity, /WindowInsetsCompat\.Type\.systemBars\(\)/);
  assert.match(activity, /WindowInsetsCompat\.Type\.displayCutout\(\)/);
  assert.match(activity, /view\.setPadding\(/);
  assert.match(activity, /initialTop \+ bars\.top/);
  // Com o teclado aberto o recuo da barra de navegação sai (senão sobra uma faixa vazia acima do teclado).
  assert.match(activity, /windowInsets\.isVisible\(WindowInsetsCompat\.Type\.ime\(\)\)/);
  assert.match(activity, /final int bottomBars = imeVisible \? 0 : bars\.bottom;/);
  assert.match(activity, /initialBottom \+ bottomBars/);
  assert.match(activity, /initialLeft \+ bars\.left/);
  assert.match(activity, /initialRight \+ bars\.right/);
  assert.match(activity, /new WindowInsetsCompat\.Builder\(windowInsets\)/);
  assert.match(activity, /setInsets\(insetTypes, Insets\.NONE\)/);
  assert.match(activity, /ViewCompat\.requestApplyInsets\(content\)/);
  assert.doesNotMatch(activity, /WindowInsetsCompat\.CONSUMED/, 'do not swallow IME/keyboard updates');
  assert.match(css, /body\[data-capacitor-android="true"\]\s*\{\s*padding:\s*0/);
  assert.match(html, /viewport-fit=cover/);
});

test('expanded card consumes back exactly once; next back reaches the home exit guard', () => {
  const registry = createCardBackRegistry();
  const calls: string[] = [];
  const dispose = registry.register(() => { calls.push('collapse'); return true; }, 1);
  assert.equal(registry.request(), true);
  assert.deepEqual(calls, ['collapse']);
  dispose();
  assert.equal(registry.request(), false);
  assert.equal(resolveBackTarget({hasModal:false,hubOpen:false,pathname:'/',activeTab:'DASHBOARD'}), 'exit-dialog');
});

test('nested group back order is action panel, child contract, then group even if parent registered last', () => {
  const registry = createCardBackRegistry();
  const calls: string[] = [];
  const child = registry.register(() => { calls.push('child'); return true; }, 1);
  const parent = registry.register(() => { calls.push('group'); return true; });
  const panel = registry.register(() => { calls.push('panel'); return true; }, 2);
  assert.equal(registry.request(), true); panel();
  assert.equal(registry.request(), true); child();
  assert.equal(registry.request(), true); parent();
  assert.deepEqual(calls, ['panel','child','group']);
  assert.equal(registry.request(), false);
});

test('hidden retained dashboard cards and disposed handlers never intercept navigation', () => {
  const registry = createCardBackRegistry();
  const hidden = registry.register(() => false, 2);
  let count = 0;
  const visible = registry.register(() => { count++; return true; }, 1);
  assert.equal(registry.request(), true);
  visible(); visible();
  assert.equal(registry.request(), false);
  hidden();
  assert.equal(count, 1);
});

test('real cards reuse collapse behavior and global guard checks cards before route, tab and exit', () => {
  const guard = read('hooks/useExitGuard.ts');
  const card = read('components/cards/LoanCard.tsx');
  const group = read('components/cards/ClientGroupCard.tsx');
  const hook = read('components/cards/hooks/useExpandedCardBack.ts');
  const position = guard.indexOf('if (requestCardBack()) return;');
  assert.ok(position > guard.indexOf("if (target === 'hub')"));
  for (const next of ["if (target === 'route')", "if (target === 'tab')", 'setShowExitConfirm(true)']) {
    assert.ok(position < guard.indexOf(next));
  }
  assert.match(card, /useExpandedCardBack\(isExpanded, cardRef, handleToggleExpand, 1\)/);
  assert.match(group, /useExpandedCardBack\(canCloseGroup && hasActionPanel, cardRef, closeActionPanels, 2\)/);
  assert.match(group, /group\.isStandalone && group\.loans\.length === 1/);
  assert.match(hook, /getClientRects\(\)\.length === 0/);
  assert.match(hook, /isConnected/);
});

test('most recent card wins equal priority; disposing twice is harmless', () => {
  const registry = createCardBackRegistry();
  const calls: string[] = [];
  const first = registry.register(() => { calls.push('first'); return true; });
  const second = registry.register(() => { calls.push('second'); return true; });
  assert.equal(registry.request(), true);
  second(); second();
  assert.equal(registry.request(), true);
  first();
  assert.equal(registry.request(), false);
  assert.deepEqual(calls, ['second','first']);
});

test('authenticated browser home re-arms the back anchor after local Back', () => {
  const guard = read('hooks/useExitGuard.ts');
  const routes = read('hooks/appTabRoutes.ts');
  assert.match(routes, /isDashboardRoute/);
  assert.match(guard, /isDashboardRoute\(options\.pathname\)/);
  assert.match(guard, /isDashboardRoute\(window\.location\.pathname\)/);
  assert.match(guard, /cfBackBase: true/);
  assert.match(guard, /addEventListener\('pointerdown', ensureAnchor/);
  assert.match(guard, /event\.state\?\.cfBackBase/);
  assert.match(guard, /ensureAnchor\(\);\s*backRef\.current\(\)/);
  assert.match(guard, /window\.history\.go\(-2\)/);
});

test('document exit warns, explicit exit bypasses once, expired permission cannot bypass', () => {
  const makeEvent = () => {
    let prevented = false;
    const event = { returnValue: 'initial', preventDefault: () => { prevented = true; } };
    return { event: event as unknown as BeforeUnloadEvent, prevented: () => prevented };
  };
  const normal = makeEvent();
  handleDocumentExit(normal.event, 1000);
  assert.equal(normal.prevented(), true);
  assert.equal(normal.event.returnValue, '');
  allowNextDocumentExit(2000);
  const confirmed = makeEvent();
  handleDocumentExit(confirmed.event, 2100);
  assert.equal(confirmed.prevented(), false);
  const second = makeEvent();
  handleDocumentExit(second.event, 2200);
  assert.equal(second.prevented(), true);
  allowNextDocumentExit(3000);
  const expired = makeEvent();
  handleDocumentExit(expired.event, 5000);
  assert.equal(expired.prevented(), true);
  const source = read('hooks/useExitGuard.ts');
  assert.match(source, /if \(isNativeAndroid \|\| isPublicView \|\| !activeUser\) return/);
  assert.match(source, /handleDocumentExit\(event\)/);
  assert.match(source, /removeEventListener\('beforeunload', onBeforeUnload\)/);
  assert.match(source, /allowNextDocumentExit\(\)/);
});
