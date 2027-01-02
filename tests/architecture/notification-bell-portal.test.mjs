import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createElement, isValidElement } from 'react';
import { createPortal } from 'react-dom';

const header = readFileSync('layout/HeaderBar.tsx', 'utf8');

test('React portal is not a valid React element for an AnimatePresence direct child', () => {
  const target = { nodeType: 1 };
  const portal = createPortal(createElement('div', null, 'Alertas'), target);
  assert.equal(isValidElement(portal), false, 'an unwrapped portal is filtered out by AnimatePresence');
});

test('mobile bell wraps motion content inside the portal, never the portal inside AnimatePresence', () => {
  assert.match(
    header,
    /createPortal\(\s*<AnimatePresence[^>]*>\s*\{showNotifications\s*&&\s*renderNotificationList\(true\)\}\s*<\/AnimatePresence>\s*,\s*document\.body\s*\)/,
  );
  assert.doesNotMatch(
    header,
    /<AnimatePresence>\s*\{showNotifications\s*&&[^}]*createPortal\(/,
  );
  assert.match(header, /id="btn-notifications-mobile"/);
  assert.match(header, /id="btn-notifications-desktop"/);
  assert.match(header, /aria-expanded=\{showNotifications\}/);
});

test('portal panel is mobile-only; desktop bell retains its own visible dropdown', () => {
  assert.match(header, /'md:hidden fixed inset-x-3/);
  assert.match(header, /showNotifications\s*&&\s*renderNotificationList\(false\)/);
  assert.match(header, /mobileNotificationPanelRef\.current\?\.contains\(event\.target as Node\)/);
  assert.match(header, /overflow-y-auto overscroll-contain touch-pan-y/);
  assert.match(header, /<AndroidNativeUpdateNotice placement="notifications"\s*\/>/);
  assert.match(header, /<AndroidApkNotice placement="notifications"\s*\/>/);
  assert.match(header, /<AppUpdateBanner placement="notifications"\s*\/>/);
});

test('cada notificação dispensa por deslize (dois lados) ou X, sem apagar dado', () => {
  // Deslizar para qualquer lado, limiar curto, com fundo "Dispensar" dos dois lados.
  assert.match(header, /dragConstraints=\{\{ left: -120, right: 120 \}\}/);
  assert.match(header, /Math\.abs\(info\.offset\.x\) >= 72 \|\| Math\.abs\(info\.velocity\.x\) >= 450/);
  assert.match(header, /dismissBackdrop\('left'\)/);
  assert.match(header, /dismissBackdrop\('right'\)/);
  // Gesto horizontal não briga com a rolagem vertical da lista.
  assert.match(header, /dragDirectionLock/);
  // X por item, alvo de toque de 40px, sem abrir o item ao tocar.
  assert.match(header, /aria-label="Dispensar notificação"/);
  assert.match(header, /h-10 w-10 shrink-0 items-center justify-center rounded-lg[^"]*"\s*\n\s*aria-label="Dispensar notificação"/);
  // Limpar todas com texto visível, não só ícone.
  assert.match(header, /aria-label="Limpar todas as notificações"[\s\S]{0,200}Limpar todas/);
  assert.match(header, /Deslize para o lado ou toque no X para dispensar/);
  // Dispensar só remove do sino (removeNotification); nenhum caminho apaga
  // parcela/lançamento nem dá baixa a partir do item.
  assert.doesNotMatch(header, /markAsPaid|deleteInstallment|removeInstallment/);
});
