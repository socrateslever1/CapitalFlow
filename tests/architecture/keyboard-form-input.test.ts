import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';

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
