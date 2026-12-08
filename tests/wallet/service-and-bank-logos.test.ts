import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findService } from '../../utils/serviceLogoRegistry';
import { findBankBrand, resolveBankLogoDisplay } from '../../utils/bankLogoRegistry';

test('bancos BV e BMG têm logotipo', () => {
  for (const name of ['BV', 'Banco BV', 'Banco Votorantim', 'BMG', 'Banco BMG']) {
    assert.ok(findBankBrand(name), name);
    assert.ok(resolveBankLogoDisplay(name)?.url.startsWith('data:image/svg+xml'), name);
  }
  assert.equal(findBankBrand('Internet'), null);   // continua sem confundir com Banco Inter
});

test('serviços: Netflix, outros streamings, Microsoft e I_mais são reconhecidos pelo nome', () => {
  assert.equal(findService('Netflix')?.id, 'netflix');
  assert.equal(findService('NETFLIX.COM')?.id, 'netflix');
  assert.equal(findService('Spotify')?.kind, 'svg');
  assert.equal(findService('Disney+')?.id, 'disneyplus');
  assert.equal(findService('Amazon Prime Video')?.id, 'primevideo');
  assert.equal(findService('Globoplay')?.id, 'globoplay');
  assert.equal(findService('Microsoft 365')?.kind, 'microsoft');
  assert.equal(findService('Xbox Game Pass')?.kind, 'microsoft');
  assert.equal(findService('I_mais', 'Internet')?.id, 'imais');
  assert.equal(findService('Apple Music')?.id, 'applemusic');   // frase mais longa vence "Apple"
  assert.equal(findService('Apple')?.id, 'apple');
  assert.equal(findService('DL *UberRides')?.id, 'uber');
});

test('serviços: só palavras inteiras, sem falsos positivos', () => {
  assert.equal(findService('Padaria Maxima'), null);
  assert.equal(findService('Internet'), null);
  assert.equal(findService('Moisés'), null);
  assert.equal(findService('Estimativa do mês'), null);
  assert.equal(findService(''), null);
});
