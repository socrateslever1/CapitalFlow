import test from 'node:test';
import assert from 'node:assert/strict';
import { seasonalThemeAt } from '../../utils/seasonalTheme';

test('seasonalThemeAt ativa e encerra automaticamente os feriados no fuso America/Manaus', () => {
  assert.equal(seasonalThemeAt(new Date('2026-12-01T04:00:00Z')), 'natal');
  assert.equal(seasonalThemeAt(new Date('2026-12-26T15:59:00Z')), 'natal');
  assert.equal(seasonalThemeAt(new Date('2026-12-26T16:00:00Z')), null);

  assert.equal(seasonalThemeAt(new Date('2026-12-28T04:00:00Z')), 'ano-novo');
  assert.equal(seasonalThemeAt(new Date('2027-01-02T15:59:00Z')), 'ano-novo');
  assert.equal(seasonalThemeAt(new Date('2027-01-02T16:00:00Z')), null);

  // 2027: Páscoa = 28/03 -> Carnaval 05/02..10/02 12h, Páscoa 26/03..29/03 12h
  assert.equal(seasonalThemeAt(new Date('2027-02-05T04:00:00Z')), 'carnaval');
  assert.equal(seasonalThemeAt(new Date('2027-02-10T15:59:00Z')), 'carnaval');
  assert.equal(seasonalThemeAt(new Date('2027-02-10T16:00:00Z')), null);
  assert.equal(seasonalThemeAt(new Date('2027-03-28T16:00:00Z')), 'pascoa');
  assert.equal(seasonalThemeAt(new Date('2027-03-29T16:00:00Z')), null);

  // Dia das Mães (09/05/2027), Namorados (12/06), São João (15..30/06)
  assert.equal(seasonalThemeAt(new Date('2027-05-09T16:00:00Z')), 'dia-das-maes');
  assert.equal(seasonalThemeAt(new Date('2027-06-12T16:00:00Z')), 'dia-dos-namorados');
  assert.equal(seasonalThemeAt(new Date('2027-06-14T16:00:00Z')), null);
  assert.equal(seasonalThemeAt(new Date('2027-06-15T16:00:00Z')), 'sao-joao');
  assert.equal(seasonalThemeAt(new Date('2027-06-30T16:00:00Z')), null);

  // Dia dos Pais (08/08/2027), Independência (07/09), Halloween (31/10)
  assert.equal(seasonalThemeAt(new Date('2027-08-08T16:00:00Z')), 'dia-dos-pais');
  assert.equal(seasonalThemeAt(new Date('2027-09-07T16:00:00Z')), 'independencia');
  assert.equal(seasonalThemeAt(new Date('2027-10-31T16:00:00Z')), 'halloween');
  assert.equal(seasonalThemeAt(new Date('2027-11-01T16:00:00Z')), null);
});
