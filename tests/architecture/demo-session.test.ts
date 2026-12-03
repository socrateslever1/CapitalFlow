import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { dropStaleDemoSession, startDemoSession, endDemoTab, isDemoTabActive } from '../../features/auth/demoSession';

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
};

test('demonstração: só vale na aba em que foi aberta; visita nova cai na tela de login', () => {
  const local = memory(); const tab = memory();
  startDemoSession(local as any, tab as any);
  assert.equal(isDemoTabActive(tab as any), true);
  assert.equal(dropStaleDemoSession(local as any, tab as any), false);          // recarregar na mesma aba mantém a demonstração
  assert.ok(local.getItem('cm_session'));
  const newVisit = memory();                                                     // outra visita: sem a marca da aba
  assert.equal(dropStaleDemoSession(local as any, newVisit as any), true);
  assert.equal(local.getItem('cm_session'), null);
  endDemoTab(tab as any);
  assert.equal(isDemoTabActive(tab as any), false);
});

test('demonstração: sessões reais nunca são descartadas por essa regra', () => {
  const local = memory(); const tab = memory();
  local.setItem('cm_session', JSON.stringify({ profileId: '1f0d3c1e-8a0e-4c6c-9d3e-2b8d6f0c1a11', ts: 1 }));
  assert.equal(dropStaleDemoSession(local as any, tab as any), false);
  assert.ok(local.getItem('cm_session'));
  local.setItem('cm_session', 'lixo-que-nao-e-json');
  assert.equal(dropStaleDemoSession(local as any, tab as any), false);
});

test('a leitura da sessão local descarta a demonstração antiga e o botão usa a sessão por aba', () => {
  const auth = fs.readFileSync('features/auth/useAuth.ts', 'utf8');
  const screen = fs.readFileSync('features/auth/AuthScreen.tsx', 'utf8');
  assert.match(auth, /const readLocalProfileId = \(\) => \{\s*dropStaleDemoSession\(\);/);
  assert.match(auth, /endDemoTab\(\);/);
  assert.match(screen, /startDemoSession\(\);/);
  assert.doesNotMatch(screen, /localStorage\.setItem\('cm_session', JSON\.stringify\(\{ profileId: 'DEMO'/);
});
