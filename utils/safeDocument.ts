import DOMPurify from 'dompurify';

/**
 * Documentos para imprimir (jurídicos, recibos, cobrança Pix) são montados como HTML
 * e abertos numa janela do próprio app. Qualquer texto vindo de cadastro (nome,
 * endereço, documento) precisa ser tratado como texto, nunca como código: um nome com
 * `<script>` não pode rodar com acesso à sessão do usuário.
 *
 * Duas camadas:
 * 1. `escapeHtml` / `escapeTemplateData`: todo texto entra no modelo já tratado.
 * 2. `sanitizePrintableDocument`: o documento final passa por limpeza que remove
 *    scripts, eventos (`onclick` etc.) e endereços `javascript:` antes de ser exibido.
 */

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
};

export const escapeHtml = (value: unknown): string =>
  value == null ? '' : String(value).replace(/[&<>"']/g, char => HTML_ESCAPES[char]);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

/** Copia os dados do modelo tratando todo texto (inclusive em listas e objetos internos). */
export function escapeTemplateData<T>(data: T): T {
  if (typeof data === 'string') return escapeHtml(data) as T;
  if (Array.isArray(data)) return data.map(item => escapeTemplateData(item)) as T;
  if (isPlainObject(data)) {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) result[key] = escapeTemplateData(value);
    return result as T;
  }
  return data;
}

const PRINT_OPTIONS = {
  WHOLE_DOCUMENT: true,
  USE_PROFILES: { html: true, svg: true },
  ADD_TAGS: ['style', 'meta'],
  ADD_ATTR: ['class', 'style', 'data-cf-print', 'name', 'content', 'charset'],
  // <meta> fica só para charset/viewport; `http-equiv` (redirecionamento) é bloqueado.
  FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'base', 'link', 'noscript'],
  FORBID_ATTR: ['srcdoc', 'formaction', 'http-equiv'],
};

/** Sem DOM (testes/servidor): remove o que pode executar código, por precaução. */
const stripExecutable = (html: string) => html
  .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
  .replace(/<(script|iframe|object|embed|base|link)\b[^>]*>/gi, '')
  .replace(/<meta\b[^>]*http-equiv[^>]*>/gi, '')
  .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  .replace(/(href|src|action)\s*=\s*(["']?)\s*javascript:/gi, '$1=$2#');

export function sanitizePrintableDocument(html: unknown): string {
  if (typeof html !== 'string' || !html) return '';
  if (!DOMPurify.isSupported) return stripExecutable(html);
  const clean = DOMPurify.sanitize(html, PRINT_OPTIONS) as unknown as string;
  return clean.trim().toLowerCase().startsWith('<!doctype') ? clean : '<!doctype html>' + clean;
}

/**
 * Conteúdo de documento aberto no editor (vai para um elemento da própria tela).
 * Mantém os estilos do modelo e remove scripts e eventos, inclusive de HTML antigo salvo.
 */
export function sanitizeEditableDocument(html: unknown): string {
  if (typeof html !== 'string' || !html) return '';
  if (!DOMPurify.isSupported) return stripExecutable(html);
  const { WHOLE_DOCUMENT: _whole, ...options } = PRINT_OPTIONS;
  return DOMPurify.sanitize(html, { ...options, FORCE_BODY: true }) as unknown as string;
}

/**
 * Escreve o documento limpo numa janela (nova ou já aberta pelo chamador, para não ser
 * bloqueada pelo navegador) e imprime pelo próprio app. Botões marcados com
 * `data-cf-print` imprimem ao toque, sem código dentro do documento.
 */
export function openPrintableDocument(html: string, options: { win?: Window | null; autoPrint?: boolean; delayMs?: number } = {}): Window | null {
  const target = options.win ?? window.open('', '_blank');
  if (!target) return null;
  try { target.opener = null; } catch { /* janela já isolada */ }
  target.document.open();
  target.document.write(sanitizePrintableDocument(html));
  target.document.close();
  target.document.querySelectorAll('[data-cf-print]').forEach(button =>
    button.addEventListener('click', () => target.print()));
  if (options.autoPrint !== false) {
    window.setTimeout(() => { try { target.focus(); target.print(); } catch { /* usuário fechou a janela */ } }, options.delayMs ?? 300);
  }
  return target;
}
