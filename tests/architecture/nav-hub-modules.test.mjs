import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const navHub = readFileSync('layout/NavHub.tsx', 'utf8');

test('menu lateral concentra os módulos solicitados e remove atalhos duplicados', () => {
  for (const [tab, label] of [
    ['LEGAL', 'Jurídico'],
    ['SIMULATOR', 'Simulador'],
    ['MY_WALLET', 'Minha Carteira'],
    ['SUPPORT', 'Chat'],
  ]) {
    assert.match(navHub, new RegExp(`tab: '${tab}' as AppTab, label: '${label}'`));
  }
  assert.match(navHub, /Módulos/);
  assert.doesNotMatch(navHub, /Menu principal/);
  assert.match(navHub, /aria-label="Módulos e configurações"/);
  assert.match(navHub, /Blocks/);
  assert.match(navHub, /Desinstalar/);
  assert.match(navHub, /Instalar/);
  assert.doesNotMatch(navHub, />Ativo</);
  assert.match(navHub, /onNavigate\('PROFILE'\)/);
  assert.match(navHub, /SimpleCapital/);
  assert.match(navHub, /disabled/);
  assert.match(navHub, /Em preparação/);
  assert.doesNotMatch(navHub, /Painel Geral|Minha Carteira.*DRE Financeiro|Ferramentas|DRE Financeiro|Inteligência/);
});

test('destinos ativos continuam navegáveis; SimpleCapital não oferece rota fictícia', () => {
  assert.match(navHub, /onNavigate\(tab\)/);
  const labelIndex = navHub.indexOf('aria-label="SimpleCapital, em preparação"');
  const buttonStart = navHub.lastIndexOf('<button', labelIndex);
  const buttonEnd = navHub.indexOf('</button>', labelIndex) + '</button>'.length;
  const simpleCapital = navHub.slice(buttonStart, buttonEnd);
  assert.match(simpleCapital, /disabled/);
  assert.doesNotMatch(simpleCapital, /onNavigate/);
});
