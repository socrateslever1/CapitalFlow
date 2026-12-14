import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { registerDialogBack } from '../../utils/dialogNavigation';

/**
 * Anti-fechar acidental (pedido do Sócrates, 14/12/2026): formulário de
 * lançamento/edição com alterações não salvas pede confirmação antes de
 * fechar, no mesmo padrão visual do aviso de saída (ExitConfirmDialog).
 *
 * Detecção de "sujo" padrão: fotografia dos campos do formulário ao abrir
 * (inputs, textarea, select, contenteditable, seletores com
 * aria-pressed/aria-checked e elementos com data-dirty-value) comparada com
 * o estado no momento de fechar. Enquanto o usuário não interage, a
 * fotografia acompanha o preenchimento programático (edição carregada,
 * data de hoje, pré-seleções), então campo que muda sozinho não marca sujo.
 * Formulário com abas/estado fora do DOM pode passar `unsavedChanges`
 * explícito, que então é a fonte única da decisão.
 */

export type FormFieldSnapshot = Record<string, string>;

const FIELD_SELECTOR = [
  'input',
  'textarea',
  'select',
  '[contenteditable="true"]',
  '[aria-pressed]',
  '[aria-checked]',
  '[data-dirty-value]',
].join(',');

const IGNORED_INPUT_TYPES = new Set(['button', 'submit', 'reset', 'image', 'search']);

type SnapshotField = {
  key?: string;
  value: string;
  ignore?: boolean;
};

/** Valor "vazio" não marca sujo quando o campo aparece/some (seção condicional). */
const isMeaningful = (value: string) => value !== '' && value !== 'false';

export const isDirtySnapshot = (
  baseline: FormFieldSnapshot | null,
  current: FormFieldSnapshot,
): boolean => {
  if (!baseline) return false;
  const keys = new Set([...Object.keys(baseline), ...Object.keys(current)]);
  for (const key of keys) {
    const before = baseline[key];
    const after = current[key];
    if (before === after) continue;
    // Campo que apareceu ou sumiu (aba/seção condicional) só conta se o
    // valor presente tiver conteúdo; aparecer vazio não é alteração.
    if (before === undefined && !isMeaningful(after)) continue;
    if (after === undefined && !isMeaningful(before)) continue;
    return true;
  }
  return false;
};

export const snapshotFromFields = (fields: SnapshotField[]): FormFieldSnapshot => {
  const snapshot: FormFieldSnapshot = {};
  fields.forEach((field, index) => {
    if (field.ignore) return;
    const key = field.key || `#${index}`;
    // Chaves repetidas (ex.: radios do mesmo grupo) acumulam em ordem.
    snapshot[key] = key in snapshot ? `${snapshot[key]}|${field.value}` : field.value;
  });
  return snapshot;
};

const fieldKey = (element: Element): string | undefined => {
  const explicit = element.getAttribute('data-dirty-key')
    || element.getAttribute('name')
    || element.id
    || element.getAttribute('aria-label');
  return explicit ? `${element.tagName.toLowerCase()}:${explicit}` : undefined;
};

const fieldValue = (element: Element): string => {
  if (element.hasAttribute('data-dirty-value')) {
    return element.getAttribute('data-dirty-value') || '';
  }
  if (element instanceof HTMLInputElement) {
    if (element.type === 'checkbox' || element.type === 'radio') {
      return element.checked ? element.value || 'true' : '';
    }
    if (element.type === 'file') {
      return Array.from(element.files || []).map(file => file.name).join(',');
    }
    return element.value;
  }
  if (element instanceof HTMLTextAreaElement) return element.value;
  if (element instanceof HTMLSelectElement) {
    return Array.from(element.selectedOptions).map(option => option.value).join(',');
  }
  if (element.getAttribute('contenteditable') === 'true') return element.textContent || '';
  return element.getAttribute('aria-pressed')
    ?? element.getAttribute('aria-checked')
    ?? '';
};

export const snapshotFormFields = (root: ParentNode): FormFieldSnapshot => {
  const fields: SnapshotField[] = [];
  root.querySelectorAll(FIELD_SELECTOR).forEach(element => {
    if (element.hasAttribute('data-dirty-ignore')) return;
    if (element instanceof HTMLInputElement && IGNORED_INPUT_TYPES.has(element.type)) return;
    // Somente leitura é exibição (ex.: código copia-e-cola), não edição.
    if ((element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) && element.readOnly) return;
    fields.push({ key: fieldKey(element), value: fieldValue(element) });
  });
  return snapshotFromFields(fields);
};

/**
 * Fechamento guardado exposto aos descendentes do Modal (footer
 * customizado e filhos): botão próprio de Fechar/Cancelar dentro de
 * formulário guardado NUNCA chama o onClose direto — usa este pedido,
 * que passa pela confirmação de descarte. Modal aninhado sobrescreve o
 * contexto com o fechamento dele.
 */
const GuardedCloseContext = createContext<(() => void) | null>(null);

export const GuardedCloseProvider: React.FC<{
  requestClose: () => void;
  children: React.ReactNode;
}> = ({ requestClose, children }) => (
  <GuardedCloseContext.Provider value={requestClose}>{children}</GuardedCloseContext.Provider>
);

/** Pedido guardado de fechamento do Modal ancestral, ou null fora dele. */
export const useGuardedCloseRequest = (): (() => void) | null => useContext(GuardedCloseContext);

/**
 * Botão de Fechar/Cancelar para footer customizado/filhos de formulário
 * guardado: fecha pelo pedido guardado do Modal. Sem Modal ancestral,
 * usa `onClick` (fallback explícito); sem os dois, fica desabilitado em
 * vez de fechar sem guarda.
 */
export const GuardedCloseButton: React.FC<{
  className?: string;
  disabled?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
}> = ({ className, disabled, onClick, children }) => {
  const requestClose = useGuardedCloseRequest();
  const handler = requestClose ?? onClick;
  return (
    <button type="button" className={className} disabled={disabled || !handler} onClick={handler}>
      {children}
    </button>
  );
};

/**
 * Toque fora só fecha se o gesto COMEÇOU fora: pressionar dentro do
 * formulário (selecionar texto, arrastar) e soltar fora dispara click no
 * backdrop (ancestral comum), mas não é intenção de fechar.
 */
export const shouldCloseOnBackdrop = (gesture: {
  pointerDownOnBackdrop: boolean;
  clickOnBackdrop: boolean;
}): boolean => gesture.pointerDownOnBackdrop && gesture.clickOnBackdrop;

/** Handlers de backdrop (pointerdown + click) para Modal e sheets. */
export const useBackdropCloseHandlers = (
  requestClose: () => void,
  enabled = true,
): {
  onPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  onClick: (event: React.MouseEvent<HTMLElement>) => void;
} => {
  const pointerDownOnBackdrop = useRef(false);
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;
  return {
    onPointerDown: event => {
      pointerDownOnBackdrop.current = event.target === event.currentTarget;
    },
    onClick: event => {
      event.stopPropagation();
      const startedOnBackdrop = pointerDownOnBackdrop.current;
      pointerDownOnBackdrop.current = false;
      if (enabled && shouldCloseOnBackdrop({
        pointerDownOnBackdrop: startedOnBackdrop,
        clickOnBackdrop: event.target === event.currentTarget,
      })) {
        requestCloseRef.current();
      }
    },
  };
};

interface UnsavedChangesConfirmProps {
  open: boolean;
  onContinue: () => void;
  onDiscard: () => void;
}

/** Mesmo padrão visual do ExitConfirmDialog, com foco na opção segura. */
export const UnsavedChangesConfirm: React.FC<UnsavedChangesConfirmProps> = ({
  open, onContinue, onDiscard,
}) => {
  const continueButton = useRef<HTMLButtonElement>(null);
  const discardButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  // Arrastar de dentro para fora não dispensa; só gesto que começa fora.
  const backdropHandlers = useBackdropCloseHandlers(onContinue);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement;
    continueButton.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/80 px-4 py-6 backdrop-blur-sm"
      role="presentation"
      {...backdropHandlers}
      onKeyDown={event => {
        // Foco preso nas duas opções enquanto a confirmação está aberta.
        if (event.key !== 'Tab') return;
        event.preventDefault();
        const next = document.activeElement === continueButton.current
          ? discardButton.current : continueButton.current;
        next?.focus();
      }}
    >
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        data-unsaved-changes-confirm="true"
        className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl sm:p-6"
      >
        <h2 id={titleId} className="text-lg font-bold text-white">Descartar alterações?</h2>
        <p id={descriptionId} className="mt-2 text-sm leading-relaxed text-slate-300">
          Você fez alterações que ainda não foram salvas. Se fechar agora, elas serão perdidas.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button
            ref={continueButton}
            type="button"
            onClick={onContinue}
            className="min-h-11 rounded-xl border border-slate-600 px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-blue-400"
          >
            Continuar editando
          </button>
          <button
            ref={discardButton}
            type="button"
            onClick={onDiscard}
            className="min-h-11 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-rose-300"
          >
            Descartar
          </button>
        </div>
      </section>
    </div>
  );
};

export type CloseDecision = 'blocked' | 'dismiss-confirm' | 'confirm' | 'close';

/** Decisão de um pedido de fechamento (X, Cancelar, fora, Esc, voltar). */
export const decideClose = (state: {
  busy: boolean;
  confirmOpen: boolean;
  dirty: boolean;
}): CloseDecision => {
  if (state.busy) return 'blocked';
  if (state.confirmOpen) return 'dismiss-confirm';
  return state.dirty ? 'confirm' : 'close';
};

export interface UnsavedCloseGuardOptions {
  /** Liga a guarda. Desligada, requestClose fecha direto. */
  enabled: boolean;
  /** Salvando: fechar fica bloqueado, como já acontece nos modais. */
  busy?: boolean;
  /**
   * Sujo explícito calculado pelo formulário (abas/estado fora do DOM).
   * Quando definido, é a fonte única; quando omitido, vale a fotografia
   * dos campos dentro de containerRef.
   */
  unsavedChanges?: boolean;
  /** Muda quando o formulário troca de contexto sem desmontar (ex.: aba). */
  resetKey?: string | number;
}

export interface UnsavedCloseGuard {
  /** Ref de callback: aceita form, section ou div como contêiner do formulário. */
  containerRef: (element: HTMLElement | null) => void;
  confirmOpen: boolean;
  isDirty: () => boolean;
  /**
   * Pede para fechar: limpo fecha direto; sujo abre a confirmação e só
   * executa `close` se o usuário descartar. Com a confirmação aberta,
   * um novo pedido (Esc/voltar) apenas a dispensa, mantendo a edição.
   * Salvar com sucesso não passa por aqui: o pai desmonta o formulário.
   */
  requestClose: (close: () => void) => void;
  continueEditing: () => void;
  discard: () => void;
}

const INTERACTIVE_SELECTOR = 'button, input, select, textarea, label, [contenteditable="true"], [aria-pressed], [aria-checked], [role="radio"], [role="switch"]';

export const useUnsavedCloseGuard = ({
  enabled, busy = false, unsavedChanges, resetKey,
}: UnsavedCloseGuardOptions): UnsavedCloseGuard => {
  const containerNodeRef = useRef<HTMLElement | null>(null);
  const containerRef = useCallback((element: HTMLElement | null) => {
    containerNodeRef.current = element;
  }, []);
  const baselineRef = useRef<FormFieldSnapshot | null>(null);
  const interactedRef = useRef(false);
  const pendingCloseRef = useRef<(() => void) | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const stateRef = useRef({ enabled, busy, unsavedChanges, confirmOpen });
  stateRef.current = { enabled, busy, unsavedChanges, confirmOpen };

  // Troca de contexto (aba/modo) sem desmontar: nova fotografia inicial.
  useEffect(() => {
    baselineRef.current = null;
    interactedRef.current = false;
    pendingCloseRef.current = null;
    setConfirmOpen(false);
  }, [resetKey]);

  // Antes da primeira interação, a fotografia acompanha o preenchimento
  // programático; depois, congela no estado inicial do usuário.
  useEffect(() => {
    if (!enabled || interactedRef.current || !containerNodeRef.current) return;
    baselineRef.current = snapshotFormFields(containerNodeRef.current);
  });

  useEffect(() => {
    const container = containerNodeRef.current;
    if (!enabled || !container) return;
    const markInteracted = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && target.closest(INTERACTIVE_SELECTOR)) {
        interactedRef.current = true;
      }
    };
    // Captura: congela a fotografia antes de o clique/tecla mudar o estado.
    container.addEventListener('pointerdown', markInteracted, true);
    container.addEventListener('keydown', markInteracted, true);
    container.addEventListener('input', markInteracted, true);
    container.addEventListener('change', markInteracted, true);
    return () => {
      container.removeEventListener('pointerdown', markInteracted, true);
      container.removeEventListener('keydown', markInteracted, true);
      container.removeEventListener('input', markInteracted, true);
      container.removeEventListener('change', markInteracted, true);
    };
  }, [enabled]);

  const isDirty = useCallback((): boolean => {
    const state = stateRef.current;
    if (!state.enabled) return false;
    if (state.unsavedChanges !== undefined) return state.unsavedChanges;
    if (!containerNodeRef.current) return false;
    return isDirtySnapshot(baselineRef.current, snapshotFormFields(containerNodeRef.current));
  }, []);

  const requestClose = useCallback((close: () => void) => {
    const state = stateRef.current;
    const decision = decideClose({
      busy: state.busy, confirmOpen: state.confirmOpen, dirty: isDirty(),
    });
    if (decision === 'blocked') return;
    if (decision === 'dismiss-confirm') {
      pendingCloseRef.current = null;
      setConfirmOpen(false);
      return;
    }
    if (decision === 'confirm') {
      pendingCloseRef.current = close;
      setConfirmOpen(true);
      return;
    }
    close();
  }, [isDirty]);

  const continueEditing = useCallback(() => {
    pendingCloseRef.current = null;
    setConfirmOpen(false);
  }, []);

  const discard = useCallback(() => {
    const close = pendingCloseRef.current;
    pendingCloseRef.current = null;
    setConfirmOpen(false);
    close?.();
  }, []);

  return { containerRef, confirmOpen, isDirty, requestClose, continueEditing, discard };
};

/**
 * Para sheets customizados (fora do Modal compartilhado): liga o voltar do
 * Android/navegador e o Esc ao mesmo pedido guardado de fechamento.
 * Retorna o pedido de fechamento para X, Cancelar e toque fora.
 */
export const useGuardedSheetClose = (
  guard: UnsavedCloseGuard,
  onClose: () => void,
  enabled = true,
): (() => void) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const requestClose = useCallback(
    () => guard.requestClose(() => onCloseRef.current()),
    [guard.requestClose],
  );
  useEffect(() => {
    if (!enabled) return;
    const registration = registerDialogBack(requestClose);
    const onKeyDown = (event: KeyboardEvent) => {
      // Modal aninhado já tratou o Esc (preventDefault) ou não é o topo.
      if (event.key !== 'Escape' || event.defaultPrevented || !registration.isTop()) return;
      event.preventDefault();
      requestClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      registration.dispose();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [requestClose, enabled]);
  return requestClose;
};
