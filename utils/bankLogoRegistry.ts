import { logo99Pay } from '../assets/bankLogo99Pay';
import { bankLogoAssetsA } from '../assets/bankLogoAssetsA';
import { bankLogoAssetsB } from '../assets/bankLogoAssetsB';
import { bankLogoAssetsC } from '../assets/bankLogoAssetsC';
import { bankLogoBounds } from '../assets/bankLogoBounds';

/**
 * Logos estão incorporados ao bundle, sem CDNs ou solicitações externas.
 * Arquivos SVG auditados em rzmt/logos-bancos-br (MIT); correspondência ISPB.
 * Chave/identidade bancária NÃO é determinada a partir deste logotipo.
 */
export type BankBrand = { id: string; name: string; ispb: string; aliases: string[] };
export const BANK_CATALOG: BankBrand[] = [
  {
    "id": "nubank",
    "name": "Nubank",
    "ispb": "18236120",
    "aliases": [
      "nu pagamentos",
      "nu",
      "roxinho",
      "nubank"
    ]
  },
  {
    "id": "bb",
    "name": "Banco do Brasil",
    "ispb": "00000000",
    "aliases": [
      "banco do brasil",
      "bb"
    ]
  },
  {
    "id": "caixa",
    "name": "Caixa",
    "ispb": "00360305",
    "aliases": [
      "caixa economica federal",
      "caixa"
    ]
  },
  {
    "id": "bradesco",
    "name": "Bradesco",
    "ispb": "60746948",
    "aliases": [
      "banco bradesco",
      "bradesco"
    ]
  },
  {
    "id": "itau",
    "name": "Itaú",
    "ispb": "60701190",
    "aliases": [
      "itau unibanco",
      "itau"
    ]
  },
  {
    "id": "santander",
    "name": "Santander",
    "ispb": "90400888",
    "aliases": [
      "banco santander",
      "santander"
    ]
  },
  {
    "id": "inter",
    "name": "Inter",
    "ispb": "00416968",
    "aliases": [
      "banco inter",
      "inter"
    ]
  },
  {
    "id": "c6",
    "name": "C6 Bank",
    "ispb": "31872495",
    "aliases": [
      "c6 bank",
      "banco c6",
      "c6"
    ]
  },
  {
    "id": "picpay",
    "name": "PicPay",
    "ispb": "22896431",
    "aliases": [
      "picpay",
      "pic pay"
    ]
  },
  {
    "id": "recargapay",
    "name": "RecargaPay",
    "ispb": "11275560",
    "aliases": [
      "recargapay",
      "recarga pay"
    ]
  },
  {
    "id": "mercadopago",
    "name": "Mercado Pago",
    "ispb": "10573521",
    "aliases": [
      "mercado pago",
      "mercadopago"
    ]
  },
  {
    "id": "pagbank",
    "name": "PagBank",
    "ispb": "08561701",
    "aliases": [
      "pagbank",
      "pagseguro"
    ]
  },
  {
    "id": "neon",
    "name": "Neon",
    "ispb": "20855875",
    "aliases": [
      "neon pagamentos",
      "neon"
    ]
  },
  {
    "id": "pan",
    "name": "Banco Pan",
    "ispb": "59285411",
    "aliases": [
      "banco pan",
      "pan"
    ]
  },
  {
    "id": "btg",
    "name": "BTG Pactual",
    "ispb": "30306294",
    "aliases": [
      "btg pactual",
      "btg"
    ]
  },
  {
    "id": "sicredi",
    "name": "Sicredi",
    "ispb": "01181521",
    "aliases": [
      "sicredi"
    ]
  },
  {
    "id": "sicoob",
    "name": "Sicoob",
    "ispb": "02038232",
    "aliases": [
      "sicoob"
    ]
  },
  {
    "id": "stone",
    "name": "Stone",
    "ispb": "16501555",
    "aliases": [
      "stone pagamentos",
      "stone"
    ]
  },
  {
    "id": "infinitepay",
    "name": "InfinitePay",
    "ispb": "18189547",
    "aliases": [
      "infinitepay",
      "infinite pay",
      "infity pay",
      "infitypay",
      "cloudwalk"
    ]
  },
  {
    "id": "jota",
    "name": "Jota",
    "ispb": "00000001",
    "aliases": [
      "jota",
      "jojta",
      "banco jota",
      "jota pagamentos"
    ]
  },
  {
    "id": "original",
    "name": "Banco Original",
    "ispb": "92894922",
    "aliases": [
      "banco original",
      "original"
    ]
  },
  {
    "id": "amazonia",
    "name": "Banco da Amazônia",
    "ispb": "04902979",
    "aliases": [
      "banco da amazonia",
      "basA"
    ]
  },
  {
    "id": "bv",
    "name": "Banco BV",
    "ispb": "59588111",
    "aliases": [
      "bv",
      "banco bv",
      "banco votorantim",
      "votorantim",
      "bv financeira"
    ]
  },
  {
    "id": "bmg",
    "name": "Banco BMG",
    "ispb": "61186680",
    "aliases": [
      "bmg",
      "banco bmg"
    ]
  },
  {
    id: '99pay', name: '99Pay', ispb: '24313102',
    aliases: ['99pay', '99 pay', '99pay ip', '99pay ip s a', '99 pay ip s a',
      '99pay instituicao de pagamento s a', '99 pay instituicao de pagamento s a', '24313102'],
  },
];
const svgs: Record<string,string> = { ...bankLogoAssetsA, ...bankLogoAssetsB, ...bankLogoAssetsC };
const cache = new Map<string,string>();
export function normalizeBankName(value: string | null | undefined): string {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
}
type ExtraLogo = { names: string[]; url: string };
declare const __BANK_ICONS__: ExtraLogo[] | undefined;

// Somente imagens incluídas no build. A busca nunca altera a identidade bancária.
export function indexBankIcons(entries: readonly ExtraLogo[]) {
  const index = new Map<string, string | null>();
  for (const { names, url } of entries) {
    for (const name of names) {
      const key = normalizeBankName(name);
      if (!key) continue;
      index.set(key, index.has(key) && index.get(key) !== url ? null : url);
    }
  }
  return index;
}
const extraIcons = indexBankIcons(typeof __BANK_ICONS__ === 'undefined' ? [] : __BANK_ICONS__);
export function findBankBrand(value: string | null | undefined): BankBrand | null {
  const normalized = normalizeBankName(value);
  if (!normalized) return null;
  // Exact names/explicit aliases only: don't mistake "Internet" for Banco Inter.
  return BANK_CATALOG.find(bank => bank.aliases.some(alias =>
    normalized === normalizeBankName(alias) ||
    normalized === 'banco ' + normalizeBankName(alias) ||
    normalized === normalizeBankName(alias) + ' sa'
  )) || null;
}
export function resolveBankLogo(...names: (string | null | undefined)[]): string | null {
  for (const name of names) {
    const brand = findBankBrand(name);
    if (brand?.id === '99pay') return logo99Pay;
    if (!brand || !svgs[brand.id]) {
      const url = extraIcons.get(normalizeBankName(name));
      if (url) return url;
      continue;
    }
    if (!cache.has(brand.id)) cache.set(brand.id,'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgs[brand.id]));
    return cache.get(brand.id)!;
  }
  return null;
}
const displayCache = new Map<string, { url: string; tile: boolean; bg?: string }>();

/** Recorta o viewBox para a área desenhada: o logo preenche o quadro (bloco) ou fica centralizado com respiro (símbolo). */
function croppedSvg(svg: string, box: [number, number, number, number], tile: boolean) {
  const match = svg.match(/viewBox="([^"]+)"/);
  const [vx, vy, vw, vh] = (match ? match[1] : '0 0 512 512').split(/[\s,]+/).map(Number);
  let x = vx + box[0] * vw, y = vy + box[1] * vh;
  let w = (box[2] - box[0]) * vw, h = (box[3] - box[1]) * vh;
  if (!tile) {
    const side = Math.max(w, h) * 1.28;
    x -= (side - w) / 2; y -= (side - h) / 2; w = side; h = side;
  }
  const viewBox = [x, y, w, h].map(value => Math.round(value * 100) / 100).join(' ');
  const withBox = match ? svg.replace(match[0], `viewBox="${viewBox}"`) : svg.replace('<svg', `<svg viewBox="${viewBox}"`);
  return withBox.replace(/<svg([^>]*?)\swidth="[^"]*"/, '<svg$1').replace(/<svg([^>]*?)\sheight="[^"]*"/, '<svg$1');
}

/** Logo pronto para exibir: recortado e com a indicação se precisa de fundo claro. */
export function resolveBankLogoDisplay(...names: (string | null | undefined)[]): { url: string; tile: boolean; bg?: string } | null {
  for (const name of names) {
    const brand = findBankBrand(name);
    if (brand?.id === '99pay') return { url: logo99Pay, tile: true, bg: '#ffdc00' };
    if (!brand || !svgs[brand.id]) {
      const url = extraIcons.get(normalizeBankName(name));
      if (url) return { url, tile: false };
      continue;
    }
    if (!displayCache.has(brand.id)) {
      const bounds = bankLogoBounds[brand.id];
      const svg = bounds ? croppedSvg(svgs[brand.id], bounds.box, bounds.tile) : svgs[brand.id];
      displayCache.set(brand.id, { url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), tile: bounds ? bounds.tile : true, bg: bounds?.bg });
    }
    return displayCache.get(brand.id)!;
  }
  return null;
}

export function getBankLogo(...names: (string | null | undefined)[]): string | null {
  return resolveBankLogo(...names);
}
