import React, { useId } from 'react';
export function invalidFieldClass(base: string, invalid: boolean): string {
  return invalid ? base + ' !border-rose-500 !ring-1 !ring-rose-500/50 focus:!border-rose-500 focus:!ring-rose-500' : base;
}
export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} role="alert" className="mt-1 text-xs font-medium text-rose-300">{message}</p> : null;
}
export function useFieldErrorId() { return useId(); }

/**
 * Resumo de erro da folha, renderizado imediatamente acima do botão no
 * rodapé FIXO (padrão único das folhas de conferência/pagamento/
 * recebimento, 25/12/2026): salvar sem conta/cartão nunca fica
 * silencioso nem fora da tela — o campo faltante também é destacado
 * (borda vermelha + FieldError + rolagem até ele). Sem mensagem, nada
 * renderiza e o rodapé não ganha altura morta.
 */
export function FormErrorSummary({ message }: { message?: string }) {
  return message ? <p role="alert" className="mb-2 rounded-lg border border-rose-500/50 bg-rose-950/40 px-3 py-2 text-xs font-semibold leading-snug text-rose-200">{message}</p> : null;
}

/** Rola o campo faltante para dentro da folha (sem rolar a página). */
export function scrollFieldIntoView(element: HTMLElement | null | undefined) {
  if (!element || typeof element.scrollIntoView !== 'function') return;
  element.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
