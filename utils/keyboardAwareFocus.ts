/**
 * O campo que recebe o foco nunca pode ficar atrás do teclado: depois que o teclado abre (e a área visível
 * encolhe), o campo é levado para o centro da área rolável mais próxima. Vale para todos os formulários.
 */
const EDITABLE = 'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="range"]):not([type="file"]), textarea, select, [contenteditable="true"]';

export const isKeyboardEditable = (element: Element | null): element is HTMLElement =>
  Boolean(element && element instanceof HTMLElement && element.matches(EDITABLE));

const reveal = (element: HTMLElement) => {
  if (!element.isConnected || document.activeElement !== element) return;
  const viewport = window.visualViewport;
  const visibleBottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight);
  const rect = element.getBoundingClientRect();
  const hidden = rect.bottom > visibleBottom - 8 || rect.top < (viewport?.offsetTop ?? 0) + 8;
  if (!hidden) return;
  element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
};

export function installKeyboardAwareFocus(target: Window = window): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (delay: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      const active = target.document.activeElement;
      if (isKeyboardEditable(active)) reveal(active);
    }, delay);
  };
  const onFocusIn = (event: FocusEvent) => { if (isKeyboardEditable(event.target as Element)) schedule(320); };
  const onViewportResize = () => schedule(80);
  target.document.addEventListener('focusin', onFocusIn);
  target.visualViewport?.addEventListener('resize', onViewportResize);
  return () => {
    if (timer) clearTimeout(timer);
    target.document.removeEventListener('focusin', onFocusIn);
    target.visualViewport?.removeEventListener('resize', onViewportResize);
  };
}
