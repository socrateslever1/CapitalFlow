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
