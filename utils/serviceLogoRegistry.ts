import { serviceSvgAssets } from '../assets/serviceLogoAssets';
import { normalizeBankName } from './bankLogoRegistry';

/**
 * Serviços de assinatura, streaming e telefonia/internet reconhecidos pelo nome do credor ou da despesa.
 * - svg: marca vetorial do pacote simple-icons (CC0), em assets/serviceLogoAssets.ts;
 * - microsoft: quatro quadrados desenhados aqui;
 * - monogram: etiqueta com as iniciais, para quem não tem marca vetorial livre disponível.
 * Só correspondência por palavras inteiras (ex.: "Internet" não vira "Inter").
 */
export type ServiceLogoKind =
  | { kind: 'svg'; id: string; title: string; hex: string; path: string }
  | { kind: 'microsoft'; id: 'microsoft'; title: string }
  | { kind: 'monogram'; id: string; title: string; text: string; bg: string };

type ServiceEntry = { id: string; title: string; aliases: string[]; mono?: { text: string; bg: string } };

const SERVICES: ServiceEntry[] = [
  { id: 'netflix', title: 'Netflix', aliases: ['netflix', 'netflix com'] },
  { id: 'spotify', title: 'Spotify', aliases: ['spotify'] },
  { id: 'youtube', title: 'YouTube', aliases: ['youtube', 'youtube premium', 'youtube music'] },
  { id: 'hbomax', title: 'HBO Max', aliases: ['hbo max', 'hbomax'] },
  { id: 'appletv', title: 'Apple TV', aliases: ['apple tv', 'appletv'] },
  { id: 'applemusic', title: 'Apple Music', aliases: ['apple music'] },
  { id: 'paramountplus', title: 'Paramount+', aliases: ['paramount', 'paramount plus'] },
  { id: 'crunchyroll', title: 'Crunchyroll', aliases: ['crunchyroll'] },
  { id: 'deezer', title: 'Deezer', aliases: ['deezer'] },
  { id: 'tidal', title: 'Tidal', aliases: ['tidal'] },
  { id: 'soundcloud', title: 'SoundCloud', aliases: ['soundcloud'] },
  { id: 'audible', title: 'Audible', aliases: ['audible'] },
  { id: 'twitch', title: 'Twitch', aliases: ['twitch'] },
  { id: 'googleplay', title: 'Google Play', aliases: ['google play'] },
  { id: 'google', title: 'Google', aliases: ['google', 'google one', 'google cloud'] },
  { id: 'apple', title: 'Apple', aliases: ['apple', 'apple com bill', 'apple services'] },
  { id: 'icloud', title: 'iCloud', aliases: ['icloud'] },
  { id: 'dropbox', title: 'Dropbox', aliases: ['dropbox'] },
  { id: 'github', title: 'GitHub', aliases: ['github'] },
  { id: 'notion', title: 'Notion', aliases: ['notion'] },
  { id: 'claude', title: 'Claude', aliases: ['claude'] },
  { id: 'anthropic', title: 'Anthropic', aliases: ['anthropic'] },
  { id: 'zoom', title: 'Zoom', aliases: ['zoom'] },
  { id: 'whatsapp', title: 'WhatsApp', aliases: ['whatsapp'] },
  { id: 'telegram', title: 'Telegram', aliases: ['telegram'] },
  { id: 'playstation', title: 'PlayStation', aliases: ['playstation', 'psn', 'ps plus'] },
  { id: 'steam', title: 'Steam', aliases: ['steam'] },
  { id: 'duolingo', title: 'Duolingo', aliases: ['duolingo'] },
  { id: 'udemy', title: 'Udemy', aliases: ['udemy'] },
  { id: 'coursera', title: 'Coursera', aliases: ['coursera'] },
  { id: 'ifood', title: 'iFood', aliases: ['ifood'] },
  { id: 'uber', title: 'Uber', aliases: ['uber', 'uber one', 'uberrides', 'uber rides', 'uber eats', 'ubereats'] },
  { id: 'vivo', title: 'Vivo', aliases: ['vivo', 'vivo fibra', 'telefonica vivo'] },
  { id: 'microsoft', title: 'Microsoft', aliases: ['microsoft', 'microsoft 365', 'office 365', 'microsoft office', 'xbox', 'xbox game pass', 'onedrive', 'outlook'] },
  { id: 'disneyplus', title: 'Disney+', aliases: ['disney', 'disney plus'], mono: { text: 'D+', bg: '#113CCF' } },
  { id: 'primevideo', title: 'Prime Video', aliases: ['prime video', 'amazon prime', 'amazon prime video'], mono: { text: 'P', bg: '#00A8E1' } },
  { id: 'amazon', title: 'Amazon', aliases: ['amazon', 'amazon br'], mono: { text: 'a', bg: '#232F3E' } },
  { id: 'globoplay', title: 'Globoplay', aliases: ['globoplay', 'globo play'], mono: { text: 'G', bg: '#E4002B' } },
  { id: 'claro', title: 'Claro', aliases: ['claro', 'claro tv', 'net claro'], mono: { text: 'C', bg: '#DA291C' } },
  { id: 'tim', title: 'TIM', aliases: ['tim', 'tim brasil'], mono: { text: 'TIM', bg: '#0A3A9E' } },
  { id: 'oi', title: 'Oi', aliases: ['oi', 'oi fibra'], mono: { text: 'oi', bg: '#F7B500' } },
  { id: 'imais', title: 'I_mais', aliases: ['i mais', 'imais', 'i_mais'], mono: { text: 'i+', bg: '#0F766E' } },
];

const tokens = (value: string) => normalizeBankName(value).split(' ').filter(Boolean);
const containsPhrase = (haystack: string[], phrase: string[]) => {
  if (!phrase.length || phrase.length > haystack.length) return false;
  for (let start = 0; start <= haystack.length - phrase.length; start += 1) {
    if (phrase.every((word, offset) => haystack[start + offset] === word)) return true;
  }
  return false;
};

export function findService(...names: (string | null | undefined)[]): ServiceLogoKind | null {
  for (const name of names) {
    const words = tokens(String(name || ''));
    if (!words.length) continue;
    // A frase mais longa vence ("apple music" antes de "apple").
    let best: { entry: ServiceEntry; length: number } | null = null;
    for (const entry of SERVICES) {
      for (const alias of entry.aliases) {
        const phrase = tokens(alias);
        if (containsPhrase(words, phrase) && (!best || phrase.length > best.length)) best = { entry, length: phrase.length };
      }
    }
    if (!best) continue;
    const { entry } = best;
    if (entry.id === 'microsoft') return { kind: 'microsoft', id: 'microsoft', title: entry.title };
    const asset = serviceSvgAssets[entry.id];
    if (asset) return { kind: 'svg', id: entry.id, title: entry.title, hex: asset.hex, path: asset.path };
    if (entry.mono) return { kind: 'monogram', id: entry.id, title: entry.title, text: entry.mono.text, bg: entry.mono.bg };
  }
  return null;
}

export const SERVICE_CATALOG_SIZE = SERVICES.length;
