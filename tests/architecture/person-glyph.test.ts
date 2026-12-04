import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';

test('cliente sem foto usa o ícone de pessoa, nunca as iniciais', () => {
  assert.ok(fs.existsSync('components/ui/PersonGlyph.tsx'));
  for (const f of ['components/notifications/NotificationAvatar.tsx', 'pages/ClientsPage.tsx', 'features/support/components/ChatSidebar.tsx']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.match(src, /PersonGlyph/, f);
    assert.doesNotMatch(src, /(?:client|selectedClient)\.name\.charAt\(0\)/, f);
    assert.doesNotMatch(src, /const initials = /, f);
  }
});
