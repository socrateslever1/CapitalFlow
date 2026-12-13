import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const read = file => readFileSync(file, 'utf8');
const paths = svg => [...svg.matchAll(/<path[^>]*\bd="([^"]+)"/g)].map(match => match[1]);
test('all official surfaces share the exact four approved CF paths', () => {
  const mark = read('public/brand/capitalflow-mark-dark.svg');
  const logo = read('components/branding/LogoCF.tsx');
  assert.equal(paths(mark).length, 4);
  assert.deepEqual(paths(logo), paths(mark));
  // The upper terminal is a concave Bézier, not a diagonal or a tapered crescent.
  assert.equal(paths(mark)[0], 'M134.4 66.88 C124.16 60.16 112.64 56.64 100.16 56.64 C65.168 56.64 36.8 85.008 36.8 120 C36.8 154.992 65.168 183.36 100.16 183.36 C102.4 183.36 104.64 183.264 106.88 182.944 L106.88 159.68 C104.64 160.096 102.4 160.32 100.16 160.32 C77.888 160.32 59.84 142.272 59.84 120 C59.84 97.728 77.888 79.68 100.16 79.68 C105.92 79.68 111.68 80.96 116.8 83.2 C121.28 76.16 127.68 70.72 134.4 66.88 Z');
  for (const variant of ['app-icon','loader','splash','mark-light','monochrome']) {
    assert.deepEqual(paths(read('public/brand/capitalflow-' + variant + '.svg')), paths(mark));
  }
  assert.match(mark, /viewBox="0 0 240 240"/);
  for (const color of ['#0E5A38','#1B8A5A','#26A96C','#34D399','#0B462B']) {
    assert.ok(mark.includes(color) && logo.includes(color));
  }
  assert.match(logo, /useId\(\)/);
  assert.doesNotMatch(mark, /<(?:image|rect|clipPath|mask|use|foreignObject)\b|data:image|href=/i);
  for (const path of paths(mark)) assert.match(path, /C\s*(?=\d)/);
  assert.match(read('features/auth/AuthScreen.tsx'), /<LogoCF className="h-full w-full" showBackground/);
  assert.match(read('layout/HeaderBar.tsx'), /activeUser\?\.logoUrl \? \(/);
  assert.match(read('components/ui/LoadingScreen.tsx'), /<LogoCF/);
});
test('launch surface remains opaque and native icons retain safe canvas', () => {
  const screen = read('components/ui/LoadingScreen.tsx');
  const css = read('brand.css');
  assert.match(screen, /cf-launch-screen fixed inset-0/);
  assert.match(css, /\.cf-launch-screen\s*\{[^}]*isolation: isolate;[^}]*contain: paint;[^}]*background-color: #060D1A;/);
  assert.match(css, /\.cf-launch-sequence\s*\{[^}]*width: min\(100%, 390px\);[^}]*overflow: hidden;/);
  assert.doesNotMatch(css, /mix-blend-mode|cf-launch-logo-shine/);
  const splash = read('public/brand/capitalflow-splash.svg');
  assert.match(splash, /scale\(\.78\)/);
  assert.doesNotMatch(splash, /<(?:image|rect|clipPath|mask)\b/);
  assert.match(read('public/brand/capitalflow-loader.svg'), /prefers-reduced-motion/);
  const generator = read('scripts/android/install_launcher_icon.py');
  assert.match(generator, /GLYPH = ROOT \/ 'public\/brand\/capitalflow-mark-dark.svg'/);
  assert.match(generator, /glyph_svg = GLYPH\.read_text/);
  assert.match(generator, /cf_splash_mark\.png/);
  assert.match(generator, /windowSplashScreenAnimatedIcon/);
  assert.match(generator, /if configured == 0/);
  for (const size of [192, 512]) {
    const bytes = readFileSync('public/icon-' + size + '.png');
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16), size);
    assert.equal(bytes.readUInt32BE(20), size);
    assert.equal(bytes[25], 2);
  }
  assert.match(screen, /__CAPITALFLOW_BUILD_ID__/);
});
test('intro uses approved video when packaged and local animated vector otherwise', () => {
  const main = read('main.tsx');
  const intro = read('components/branding/LaunchSplash.tsx');
  const vector = read('components/branding/LaunchFinancialMark.tsx');
  const vite = read('vite.config.ts');
  assert.match(main, /<\/PlatformAdminMfaGate>\s*<LaunchSplash \/>\s*<\/BrowserRouter>/);
  for (const token of ['HAS_VIDEO ? \'waiting\' : \'vector\'','HAS_VIDEO && phase !== \'vector\'','muted autoPlay playsInline','onEnded={dismiss}','Pular abertura','registerDialogBack(dismiss)','prefers-reduced-motion: reduce','location.pathname !== \'/\'','HARD_LIMIT_MS = 12000','clearTimeout']) assert.ok(intro.includes(token), token);
  assert.match(vector, /<LogoCF/);
  assert.ok(vector.includes(paths(read('components/branding/LogoCF.tsx'))[0]));
  assert.match(vector, /R\$/);
  assert.match(read('brand.css'), /@keyframes cf-financial-dissolve/);
  assert.match(vite, /fs.existsSync\(splashPath\)/);
  assert.ok(vite.includes('8c2dd7590d1a41f538b510c46c096a20e56d1dcbd80f0648300f8d68851a353e'));
  assert.match(read('public/service-worker.js'), /pathname === '\/assets\/splash-cf\.mp4'\) return/);
});

test('intro consumes native Android return even while App is unmounted for MFA', () => {
  const intro = read('components/branding/LaunchSplash.tsx');
  assert.ok(intro.includes("addEventListener('capitalflow:android-back', onNativeBack, true)"));
  assert.ok(intro.includes("removeEventListener('capitalflow:android-back', onNativeBack, true)"));
  assert.match(intro, /if \(!element.open\) return;\s*event.preventDefault\(\);\s*event.stopImmediatePropagation\(\);\s*dismiss\(\)/);
});
