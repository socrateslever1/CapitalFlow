import assert from 'node:assert/strict';
import test from 'node:test';
import { getAppTabFromPath, getAppTabRoute, isAppTabRoute } from '../../hooks/appTabRoutes';

test('principal tabs have stable shareable routes', () => {
  assert.equal(getAppTabRoute('DASHBOARD'), '/painel');
  assert.equal(getAppTabRoute('DOSSIER'), '/extrato');
  assert.equal(getAppTabRoute('LEGAL'), '/juridico');
  assert.equal(getAppTabRoute('SUPPORT'), '/chat');
});

test('canonical routes resolve back to the matching tab', () => {
  assert.equal(getAppTabFromPath('/painel'), 'DASHBOARD');
  assert.equal(getAppTabFromPath('/extrato'), 'DOSSIER');
  assert.equal(getAppTabFromPath('/juridico'), 'LEGAL');
  assert.equal(getAppTabFromPath('/chat'), 'SUPPORT');
  assert.equal(getAppTabFromPath('/'), null);
  assert.equal(isAppTabRoute('/carteira/cartoes'), false);
});
