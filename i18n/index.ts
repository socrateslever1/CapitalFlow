/**
 * Sistema de idiomas do CapitalFlow.
 * - Português do Brasil é o padrão e a fonte de todas as chaves.
 * - A interface usa pt-BR; preferências antigas são normalizadas e `<html lang>` é atualizado.
 * - Formatação de moeda e datas NÃO muda com o idioma: continua no padrão brasileiro (R$, dd/mm/aaaa).
 */
import { ptBR, type MessageKey } from './locales/pt-BR';
import { en } from './locales/en';
import { es } from './locales/es';

export type { MessageKey };
/** Idiomas que a interface pode selecionar atualmente. */
export type Language = 'pt-BR';
/** Locales retidos para traduções explícitas e testes dos dicionários legados. */
export type TranslationLanguage = Language | 'en' | 'es';

export const DEFAULT_LANGUAGE: Language = 'pt-BR';
export const LANGUAGES: ReadonlyArray<{ code: Language; name: string }> = [
  { code: 'pt-BR', name: 'Português (Brasil)' },
];

const DICTIONARIES: Record<TranslationLanguage, Record<MessageKey, string>> = { 'pt-BR': ptBR, en, es };
const STORAGE_KEY = 'capitalflow:language';

export const isLanguage = (value: unknown): value is Language =>
  value === 'pt-BR';

const readStored = (): Language => {
  try {
    const storage = globalThis.localStorage;
    const value = storage?.getItem(STORAGE_KEY);
    if (isLanguage(value)) return value;
    if (value) storage?.setItem(STORAGE_KEY, DEFAULT_LANGUAGE);
    return DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
};

let current: Language = readStored();
const listeners = new Set<() => void>();

const applyDocumentLanguage = (lang: Language) => {
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
};
applyDocumentLanguage(current);

export const getLanguage = (): Language => current;

export const setLanguage = (lang: Language): void => {
  if (!isLanguage(lang) || lang === current) return;
  current = lang;
  try { globalThis.localStorage?.setItem(STORAGE_KEY, lang); } catch { /* armazenamento indisponível: vale só nesta sessão */ }
  applyDocumentLanguage(lang);
  listeners.forEach(listener => listener());
};

export const subscribeLanguage = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** Traduz uma chave; aceita variáveis no formato {nome}. Sem tradução, cai no português. */
export const translate = (key: MessageKey, vars?: Record<string, string | number>, lang: TranslationLanguage = current): string => {
  const template = DICTIONARIES[lang]?.[key] ?? ptBR[key] ?? key;
  return vars ? template.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? `{${name}}`)) : template;
};

/** Nome de uma tela/aba do menu. Nunca devolve o código interno (ex.: "SUPPORT"). */
export const navLabel = (tab: string, options: { short?: boolean; lang?: TranslationLanguage } = {}): string => {
  const lang = options.lang ?? current;
  if (options.short && `navShort.${tab}` in ptBR) return translate(`navShort.${tab}` as MessageKey, undefined, lang);
  if (`nav.${tab}` in ptBR) return translate(`nav.${tab}` as MessageKey, undefined, lang);
  return translate('nav.HUB', undefined, lang);
};

const SERVER_MESSAGE_RULES: ReadonlyArray<[RegExp, MessageKey]> = [
  [/failed to fetch|fetch failed|networkerror|network request failed|load failed|err_internet|err_network|err_connection|err_name_not_resolved|econnrefused|enotfound|socket hang up|net::/i, 'errors.network'],
  [/invalid login credentials/i, 'errors.invalidLogin'],
  [/email not confirmed/i, 'errors.emailNotConfirmed'],
  [/jwt expired|invalid jwt|refresh token|session (?:expired|not found)|auth session missing/i, 'errors.sessionExpired'],
  [/row-level security|permission denied|not authori[sz]ed|unauthori[sz]ed|forbidden/i, 'errors.permission'],
  [/duplicate key|already exists|already registered/i, 'errors.duplicate'],
  [/timed? ?out|timeout|aborterror|the operation was aborted/i, 'errors.timeout'],
  [/violates foreign key/i, 'errors.linkedRecord'],
  [/violates (?:check|not-null) constraint|invalid input syntax|invalid input value/i, 'errors.invalidData'],
  [/rate limit|too many requests/i, 'errors.rateLimit'],
  [/edge function|internal server error|bad gateway|service unavailable|gateway timeout/i, 'errors.server'],
  // Paridade com o SimpleCapital 1.5.64: mesmos casos conhecidos do Supabase/Auth.
  [/password should be at least|weak password|password.*too (short|weak)/i, 'errors.weakPassword'],
  [/unable to validate email|invalid email|email address.*invalid/i, 'errors.invalidEmail'],
  [/signup.*disabled|signups not allowed|email.*disabled|provider.*not enabled/i, 'errors.signupClosed'],
  [/does not exist|schema cache|could not find the function/i, 'errors.unavailable'],
  [/not authenticated/i, 'errors.sessionExpired'],
  [/user already registered|already been registered/i, 'errors.duplicate'],
];

const PORTUGUESE_MARKERS = /[áàâãéêíóôõúç]|\b(não|nao|você|voce|para|com|sem|uma?|dos?|das?|pelo|pela|que|erro|falha|falhou|conta|valor|tente|novamente|saldo|contrato|cliente|parcela|pagamento|recebimento|vencimento|insuficiente|encontrad[oa]|permitido|obrigat[óo]rio|inv[áa]lido|sincronize|confira|revise|digite|escolha|pode|deve)\b/i;
const ENGLISH_MARKERS = /\b(the|and|you|your|this|that|with|from|will|would|can|cannot|can't|not|are|is|was|were|been|have|has|please|enter|select|choose|required|invalid|error|failed|failure|try|again|account|amount|date|name|value|found|missing|unable|could not|not found|is not|does not|unexpected|must|should|only|when|before|after|between|already|exists|denied|expired|unknown|exception|undefined|null|user|password)\b/i;

/**
 * Converte mensagens técnicas (geralmente em inglês, vindas do Supabase, da rede ou do navegador)
 * em texto compreensível no idioma escolhido. Mensagens já em português passam sem alteração.
 */
export const translateServerMessage = (message: unknown, lang: TranslationLanguage = current): string => {
  const raw = message instanceof Error ? message.message
    : typeof message === 'string' ? message
    : message && typeof message === 'object' && typeof (message as { message?: unknown }).message === 'string'
      ? (message as { message: string }).message : '';
  const text = raw.trim();
  if (!text) return translate('errors.generic', undefined, lang);
  for (const [pattern, key] of SERVER_MESSAGE_RULES) if (pattern.test(text)) return translate(key, undefined, lang);
  if (lang === 'pt-BR' && !PORTUGUESE_MARKERS.test(text) && ENGLISH_MARKERS.test(text)) return translate('errors.generic', undefined, lang);
  return text;
};

/**
 * Mensagem de erro para diálogo/aviso/campo, com texto de reserva da tela.
 * Paridade com o SimpleCapital 1.5.64 (`sbErrorMessage`): caso conhecido vira
 * português, português da RPC passa como veio, inglês desconhecido vira a
 * reserva — nunca inglês cru na tela com o app em pt-BR. Outros idiomas
 * mantêm o comportamento anterior (mensagem como veio).
 */
export const serverErrorMessage = (error: unknown, fallback?: string): string => {
  const raw = error instanceof Error ? error.message
    : typeof error === 'string' ? error
    : error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string'
      ? (error as { message: string }).message : '';
  const text = raw.trim();
  if (!text) return fallback || translate('errors.generic');
  for (const [pattern, key] of SERVER_MESSAGE_RULES) if (pattern.test(text)) return translate(key);
  if (current === 'pt-BR' && !PORTUGUESE_MARKERS.test(text) && ENGLISH_MARKERS.test(text)) {
    return fallback || translate('errors.generic');
  }
  return text;
};
