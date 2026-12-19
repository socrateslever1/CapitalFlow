import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

const modal=readFileSync('components/ui/Modal.tsx','utf8');
const offer=readFileSync('components/cards/components/PaymentOfferModal.tsx','utf8');
const web=readFileSync('components/system/AppUpdateBanner.tsx','utf8');
const native=readFileSync('components/system/AndroidNativeUpdateNotice.tsx','utf8');
const browser=readFileSync('components/system/AndroidApkNotice.tsx','utf8');

test('payment condition uses floating modal and no redundant footer navigation',()=>{
  assert.match(offer,/variant="wallet"/);
  assert.match(offer,/footerMode="custom"/);
  assert.match(offer,/title="Condição de recebimento"/);
  assert.match(offer,/Quitar por/);
  assert.match(offer,/BrazilianCentsInput/);
  const footer = offer.slice(offer.indexOf('footer={'),offer.indexOf('</div>}>'));
  assert.doesNotMatch(footer,/Voltar|onClick=\{onClose\}/);
  assert.match(footer,/Enviar para o portal/);
  assert.match(footer,/Cancelar condição ativa/);
  assert.match(modal,/h-auto max-h-full rounded-2xl/);
  assert.match(modal,/footerMode === 'default'/);
});
test('date controls remove native appearance while preserving calendar indicator and custom calendar',()=>{
  const css=readFileSync('index.css','utf8');
  assert.match(css,/input\[type="date"\][^{]*\{[^}]*-webkit-appearance: none;[^}]*appearance: none;/);
  assert.match(css,/input\[type="date"\]::-webkit-calendar-picker-indicator/);
  assert.match(offer,/<Calendar size=\{16\}/);
  assert.match(offer,/key:'agreedDate'/);
  assert.match(offer,/key:'validUntil'/);
  assert.match(offer,/appearance-none rounded-md/);
  assert.match(offer,/\[&::-webkit-calendar-picker-indicator\]:opacity-0/);
  const dates = offer.slice(offer.indexOf("key:'agreedDate'"), offer.indexOf('Observações e histórico'));
  assert.doesNotMatch(dates,/<ChevronDown/);
});
test('browser gets only web-refresh, Android web can download APK in site and native gets APK installer',()=>{
  assert.match(web,/Capacitor\.isNativePlatform\(\)/);
  assert.match(web,/Atualizar agora/);
  assert.match(native,/await apkInstaller\.downloadAndInstall\(\{/);
  assert.match(native,/certificateSha256: update\.certificateSha256/);
  assert.match(native,/parseAndroidUpdateManifest/);
  assert.match(native,/Capacitor\.getPlatform\(\) !== 'android'/);
  assert.match(browser,/isAndroidSaaSBrowser/);
  assert.match(browser,/ANDROID_APK_DOWNLOAD_URL = '\/api\/android\/apk'/);
  assert.match(browser,/download="CapitalFlow-Android\.apk"/);
  assert.doesNotMatch(browser,/target="_blank"/);
  // Copy de UX não deve conter instruções internas da implementação.
  assert.match(browser,/Instale o CapitalFlow no seu celular para acessar com mais facilidade\./);
  assert.equal((browser.match(/Instalar aplicativo/g) || []).length, 1);
  assert.doesNotMatch(browser,/O arquivo será baixado pelo próprio site|sem abrir outra página|Baixar sem sair do CapitalFlow/);
});
test('Cloudflare binary proxy enforces official immutable URL, HTTPS, max size, download disposition',()=>{
  const proxy=readFileSync('functions/api/android/apk.ts','utf8');
  assert.match(proxy,/https:\/\/github\.com\/socrateslever1\/CapitalFlow\/releases\/download\/android-signed-beta\/CapitalFlow-Android\.apk/);
  assert.match(proxy,/MAX_APK_BYTES/);
  assert.match(proxy,/contentLength > MAX_APK_BYTES/);
  assert.match(proxy,/protocol !== 'https:'/);
  assert.match(proxy,/Content-Disposition/);
  assert.match(proxy,/new Response\(bounded/);
  assert.doesNotMatch(proxy,/302|status:\s*3\d\d/);
  const serviceWorker=readFileSync('public/service-worker.js','utf8');
  assert.match(serviceWorker,/url\.pathname === '\/api\/android\/apk'/);
  assert.match(serviceWorker,/if \(isSameOrigin && url\.pathname === '\/api\/android\/apk'\) return/);

});

test('wallet card keeps Save as the sole default footer action; explicit Cancel retains responsive cells', () => {
  const page = readFileSync('features/wallet/pages/WalletCardsPage.tsx','utf8');
  assert.match(page, /title="Novo cartão"[\s\S]+?footer=\{<button[^>]+form="new-wallet-card-form"/);
  assert.match(modal, /footer && showCancel \? 'sm:grid-cols-2'/);
  assert.match(modal, /const showCancel = footerMode === 'default' \|\| \(footerMode !== 'custom' && \(!!cancelLabel \|\| guardUnsavedChanges\)\)/);
  const card = page.slice(page.indexOf('title="Novo cartão"'), page.indexOf('footer={<button type="submit" form="new-wallet-card-form"'));
  assert.ok(card.length > 0);
  assert.doesNotMatch(card, /footerMode="default"|cancelLabel=/);
  assert.match(modal, /data-modal-footer-actions/);
  assert.match(modal, /sm:col-start-2 sm:row-start-1/);
  assert.match(modal, /sm:col-start-1 sm:row-start-1/);
  assert.match(modal, /\[&>\*\]:min-w-0 \[&>\*\]:max-w-full/);
  assert.doesNotMatch(modal, /sm:flex-row-reverse|sm:flex-1/);
  assert.match(modal, /showCancel && <button/);
});

test('contract expand control keeps a discreet glyph and a full touch target', () => {
  const header = readFileSync('components/cards/LoanCardComposition/Header.tsx', 'utf8');
  assert.match(header, /aria-expanded=\{Boolean\(isExpanded\)\}/);
  assert.match(header, /group\/expand inline-flex size-11 shrink-0 touch-manipulation items-center justify-center/);
  assert.match(header, /inline-flex size-6 items-center justify-center rounded-md/);
  assert.match(header, /ChevronDown size=\{18\} strokeWidth=\{2\}/);
  assert.match(header, /isExpanded \? 'rotate-180' : ''/);
  assert.match(header, /flex items-center justify-end gap-1 max-w-\[9\.5rem\]/);
  assert.doesNotMatch(header, /ml-1\.5 flex h-8 w-8 shrink-0/);
});

test('support chat and module drawer cannot remain open together', () => {
  const ui = readFileSync('hooks/useUiState.ts', 'utf8');
  const app = readFileSync('App.tsx', 'utf8');
  const hub = readFileSync('layout/NavHubController.tsx', 'utf8');
  assert.match(ui, /if \(type === 'SUPPORT_CHAT'\) setShowNavHub\(false\);\s*setActiveModal/);
  assert.match(app, /const openNavHub = useCallback\(\(\) => \{\s*if \(ui\.activeModal\?\.type === 'SUPPORT_CHAT'\) ui\.closeModal\(\);\s*ui\.setShowNavHub\(true\)/);
  assert.match(app, /onOpenNav=\{openNavHub\}/);
  assert.match(hub, /if \(!ui\.showNavHub \|\| ui\.activeModal\?\.type === 'SUPPORT_CHAT'\) return null/);
  assert.match(hub, /const handleNavNavigate = [^\n]+\n\s*ui\.setShowNavHub\(false\)/);
});
