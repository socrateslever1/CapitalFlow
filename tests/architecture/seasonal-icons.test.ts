import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { seasonalThemeAt } from '../../components/icons/seasonal.tsx';

// Manaus = UTC-4: 16:00Z = 12:00 em Manaus.
test('Natal: 01/12 até 26/12 às 12h de Manaus, depois volta ao normal', () => {
  assert.equal(seasonalThemeAt(new Date('2026-12-22T13:15:00Z')), 'natal');
  assert.equal(seasonalThemeAt(new Date('2026-12-01T04:00:00Z')), 'natal');
  assert.equal(seasonalThemeAt(new Date('2026-11-30T23:59:00Z')), null);
  assert.equal(seasonalThemeAt(new Date('2026-12-26T15:59:00Z')), 'natal');
  assert.equal(seasonalThemeAt(new Date('2026-12-26T16:00:00Z')), null);
  assert.equal(seasonalThemeAt(new Date('2026-12-27T16:00:00Z')), null);
});

test('Ano Novo: 28/12 até 02/01 às 12h de Manaus, depois volta ao normal', () => {
  assert.equal(seasonalThemeAt(new Date('2026-12-28T03:59:00Z')), null);
  assert.equal(seasonalThemeAt(new Date('2026-12-28T04:00:00Z')), 'ano-novo');
  assert.equal(seasonalThemeAt(new Date('2027-01-01T16:00:00Z')), 'ano-novo');
  assert.equal(seasonalThemeAt(new Date('2027-01-02T15:59:00Z')), 'ano-novo');
  assert.equal(seasonalThemeAt(new Date('2027-01-02T16:00:00Z')), null);
  assert.equal(seasonalThemeAt(new Date('2027-06-15T16:00:00Z')), null);
});

test('selo ligado nos ícones de categoria e do app, com relógio de virada', () => {
  const cat = readFileSync(new URL('../../components/icons/CategoryIcons.tsx', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../../components/icons/AppIcons.tsx', import.meta.url), 'utf8');
  const seasonal = readFileSync(new URL('../../components/icons/seasonal.tsx', import.meta.url), 'utf8');
  assert.match(cat, /SeasonalBadge/);
  assert.match(app, /SeasonalBadge/);
  assert.match(seasonal, /America\/Manaus/);
  assert.match(seasonal, /60000/);
});
