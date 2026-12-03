import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const read = (file) => readFileSync(file, 'utf8');
test('launch and chrome share the current app icon geometry without its background', () => {
  const icon = read('public/brand/capitalflow-app-icon.svg');
  const mark = read('public/brand/capitalflow-mark-dark.svg');
  const paths = (svg) => [...svg.matchAll(/<path[^>]+>/g)].map(([path]) => path);
  assert.deepEqual(paths(mark), paths(icon));
  assert.equal(paths(mark).length, 3);
  assert.ok(!mark.includes('<rect'));
  assert.ok(mark.includes('id="flow"'));
  for (const file of ['components/ui/LoadingScreen.tsx', 'brand.css']) {
    assert.ok(read(file).includes('/brand/capitalflow-mark-dark.svg'), file);
  }
});

test('CF symbol is drawn with smooth paths, not image crops or a hidden background', () => {
  const mark = read('public/brand/capitalflow-mark-dark.svg');
  const loader = read('public/brand/capitalflow-loader.svg');
  const paths = svg => [...svg.matchAll(/<path[^>]+>/g)].map(([path]) => path);
  assert.deepEqual(paths(loader), paths(mark));
  assert.equal(paths(mark).length, 3);
  for (const path of paths(mark)) assert.match(path, /C(?=\d)/);
  assert.doesNotMatch(mark, /<(?:image|rect|clipPath|mask|use|foreignObject)\b|data:image|href=/i);
  assert.match(loader, /prefers-reduced-motion/);
  const generator = read('scripts/android/install_launcher_icon.py');
  assert.match(generator, /GLYPH = ROOT \/ 'public\/brand\/capitalflow-mark-dark.svg'/);
  assert.match(generator, /glyph_svg = GLYPH\.read_text/);
});
test('launch surface is opaque and clips all animation within its own viewport', () => {
  const screen = read('components/ui/LoadingScreen.tsx');
  const css = read('brand.css');
  assert.match(screen, /cf-launch-screen fixed inset-0/);
  assert.match(css, /\.cf-launch-screen\s*\{[^}]*isolation: isolate;[^}]*contain: paint;[^}]*background-color: #020617;/);
  assert.match(css, /\.cf-launch-sequence\s*\{[^}]*width: min\(100%, 390px\);[^}]*overflow: hidden;/);
  assert.doesNotMatch(css, /mix-blend-mode|cf-launch-logo-shine/);
  assert.doesNotMatch(screen, /cf-launch-logo-shine/);
  assert.match(read('public/service-worker.js'), /capitalflow-v\d+-full-app-precache/);
});

test('native splash has its own safe canvas, launcher density and launch theme', () => {
  const splash = read('public/brand/capitalflow-splash.svg');
  const mark = read('public/brand/capitalflow-mark-dark.svg');
  const paths = value => [...value.matchAll(/<path[^>]+>/g)].map(([path]) => path);
  assert.deepEqual(paths(splash), paths(mark));
  assert.match(splash, /scale\(\.78\)/);
  assert.doesNotMatch(splash, /<(?:image|rect|clipPath|mask)\b/);
  const generator = read('scripts/android/install_launcher_icon.py');
  assert.match(generator, /cf_splash_mark\.png/);
  assert.match(generator, /windowSplashScreenAnimatedIcon/);
  assert.match(generator, /if configured == 0/);
  for (const size of [192, 512]) {
    const bytes = readFileSync('public/icon-' + size + '.png');
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16), size);
    assert.equal(bytes.readUInt32BE(20), size);
    assert.equal(bytes[25], 2, 'PWA maskable icon must have an opaque RGB background');
  }
  assert.match(read('components/ui/LoadingScreen.tsx'), /__CAPITALFLOW_BUILD_ID__/);
});
