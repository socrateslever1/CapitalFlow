import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { isKeyboardOpen } from '../../utils/keyboardAwareFocus';

test('teclado: o campo focado é levado para a área visível em todos os formulários', () => {
  const helper = fs.readFileSync('utils/keyboardAwareFocus.ts', 'utf8');
  const main = fs.readFileSync('main.tsx', 'utf8');
  assert.match(helper, /addEventListener\('focusin'/);
  assert.match(helper, /visualViewport\?\.addEventListener\('resize'/);
  assert.match(helper, /scrollIntoView\(\{ block: 'center'/);
  assert.match(helper, /:not\(\[type="checkbox"\]\)/);          // caixas de marcar não rolam a tela
  assert.match(main, /installKeyboardAwareFocus\(\);/);
});

test('teclado: a barra de navegação não deixa faixa vazia acima do teclado no Android', () => {
  const activity = fs.readFileSync('native/android/MainActivity.java', 'utf8');
  assert.match(activity, /windowInsets\.isVisible\(WindowInsetsCompat\.Type\.ime\(\)\)/);
  assert.match(activity, /final int bottomBars = imeVisible \? 0 : bars\.bottom;/);
});

test('teclado: janelas seguem a área visível em vez de subir para fora da tela', () => {
  assert.equal(isKeyboardOpen(800, 790), false);
  assert.equal(isKeyboardOpen(800, 480), true);
  const html = fs.readFileSync('index.html', 'utf8');
  const css = fs.readFileSync('index.css', 'utf8');
  const helper = fs.readFileSync('utils/keyboardAwareFocus.ts', 'utf8');
  const sheet = fs.readFileSync('components/wallet/ExpenseEditModal.tsx', 'utf8');
  assert.match(html, /interactive-widget=resizes-content/);
  assert.match(helper, /--cf-vv-height/);
  assert.match(helper, /data-keyboard-open/);
  assert.match(css, /html\[data-keyboard-open="true"\] \[role="dialog"\]\[aria-modal="true"\]\.fixed \{\s*top: var\(--cf-vv-top, 0px\);\s*height: var\(--cf-vv-height, 100%\);/);
  assert.match(sheet, /<form[^>]*onSubmit=\{submit\} className="relative flex max-h-full w-full flex-col overflow-hidden/);
  assert.match(sheet, /<footer className="grid shrink-0/);
});
