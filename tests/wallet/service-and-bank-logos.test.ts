import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findService } from '../../utils/serviceLogoRegistry';
import { collectBankIcons } from '../../scripts/bankIconCatalog';
import { indexBankIcons, findBankBrand, resolveBankLogoDisplay } from '../../utils/bankLogoRegistry';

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

test('99Pay usa a marca local em todas as grafias, sem confundir corridas e outros bancos', () => {
  for (const name of ['99Pay', '99 Pay', '99-PAY', '99pay IP S.A.', '99PAY INSTITUIÇÃO DE PAGAMENTO S.A.', '24313102']) {
    assert.equal(findBankBrand(name)?.id, '99pay', name);
    assert.ok(resolveBankLogoDisplay(name)?.url.startsWith('data:image/png;base64,'), name);
  }
  assert.equal(resolveBankLogoDisplay('99 (corridas)'), null);
  assert.equal(resolveBankLogoDisplay('99'), null);
  assert.equal(resolveBankLogoDisplay('outro', '99Pay')?.url, resolveBankLogoDisplay('99 Pay')?.url);
});

test('catálogo complementar só busca PNG de ISPB ausente e rejeita caminhos e formatos inválidos', async () => {
  const bank = (ispb: string) => ({ ispb, displayName: 'Exemplo', logo: { png: 'logos/png/' + ispb + '.png' } });
  const requests: string[] = [];
  const icons = await collectBankIcons([{ ispb: '00000001' }], async input => {
    const url = String(input);
    requests.push(url);
    if (url.endsWith('bancos.json')) return Response.json({ banks: [
      bank('00000001'), bank('00000002'), bank('00000002'), bank('00000003'), bank('../x'),
      { ...bank('00000004'), logo: { png: 'https://example.invalid/img.png' } },
    ] });
    if (url.endsWith('00000002.png')) return new Response(Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAQAAAAEAAQMAAABmvDolAAAAA1BMVEUAAACnej3aAAAAH0lEQVR4nO3BAQ0AAADCoPdPbQ43oAAAAAAAAAAAvg0hAAAB8Wch7gAAAABJRU5ErkJggg==', 'base64')));
    return new Response('<html>não é uma imagem</html>');
  });
  assert.equal(requests.length, 3);
  assert.equal(icons.length, 1);
  assert.match(icons[0].url, /^\/assets\/banks\/[a-f0-9]+-00000002\.png$/);
  assert.equal(indexBankIcons(icons).get('exemplo'), icons[0].url);
  assert.deepEqual(await collectBankIcons([], async () => { throw new Error('offline'); }), []);
});

test('correspondência automática rejeita homônimos e buscas parciais', () => {
  const index = indexBankIcons([{ names: ['Ágil', 'Banco Exemplo'], url: '/a.png' },
    { names: ['Agil', 'Outro'], url: '/b.png' }]);
  assert.equal(index.get('agil'), null);
  assert.equal(index.get('banco exemplo'), '/a.png');
  assert.equal(index.get('exemplo'), undefined);
});
