import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { XCircle } from 'lucide-react';
import { SystemBackButton } from './SystemBackButton';
import { HeaderIcon } from './PageHeader';
import { AppIcon } from '../icons/AppIcons';
import { registerDialogBack } from '../../utils/dialogNavigation';
import { GuardedCloseProvider, UnsavedChangesConfirm, useBackdropCloseHandlers, useUnsavedCloseGuard } from './unsavedChangesGuard';

export const modalPrimaryActionClass = 'cf-motion-press flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-blue-400 disabled:cursor-not-allowed disabled:opacity-50';
/** Motivo visível de um botão apagado: fica no rodapé fixo, junto da ação, nunca silêncio. */
export const ModalDisabledReason: React.FC<{ reason?: string | null; id?: string }> = ({ reason, id }) => reason ? (
  <p id={id} role="status" data-modal-disabled-reason className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-left text-xs font-medium leading-relaxed text-amber-200">{reason}</p>
) : null;

export const modalSecondaryActionClass = 'cf-motion-press flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-50';

interface ModalProps {
  onClose: () => void;
  onBack?: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  busy?: boolean;
  cancelLabel?: string;
  /** Custom action area owns all buttons, including Cancel. Avoids crowded footers. */
  footerMode?: 'default' | 'custom';
  /** Narrow visual override for a specific modal without changing the shared shell. */
  panelClassName?: string;
  /** Janela suspensa por padrão; tela inteira só com opção explícita (captura/documentos). */
  variant?: 'default' | 'wallet' | 'fullscreen';
  /** Delays onClose briefly so the dialog can leave without interrupting focus/scroll handling. */
  animateClose?: boolean;
  /**
   * Anti-fechar acidental: fechar (X, Cancelar, fora da janela, Esc, voltar)
   * com alterações não salvas pede "Descartar alterações?". Limpo fecha
   * direto; salvar desmonta pelo pai e não pergunta.
   */
  guardUnsavedChanges?: boolean;
  /** Sujo explícito do formulário; quando definido, substitui a fotografia dos campos. */
  unsavedChanges?: boolean;
  /** Troca de contexto sem desmontar (ex.: aba do formulário) reinicia a fotografia. */
  guardResetKey?: string | number;
}
const widths = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl', xl: 'max-w-5xl' };
// Explicit fullscreen viewers occupy the full mobile viewport.
const sheetWidths = { sm: 'sm:max-w-sm', md: 'sm:max-w-md', lg: 'sm:max-w-2xl', xl: 'sm:max-w-5xl' };
let openDialogs = 0;
let previousOverflow = '';
let previousOverscroll = '';

export const Modal: React.FC<ModalProps> = ({ onClose, onBack, title, subtitle, icon, children, footer, compact = false, size = compact ? 'md' : 'lg', busy = false, cancelLabel, footerMode, panelClassName = '', variant = 'wallet', animateClose = false, guardUnsavedChanges = false, unsavedChanges, guardResetKey }) => {
  const titleId = useId();
  const guard = useUnsavedCloseGuard({
    enabled: guardUnsavedChanges, busy, unsavedChanges, resetKey: guardResetKey,
  });
  const panelRef = useRef<HTMLDivElement>(null);
  const setPanelRef = (element: HTMLDivElement | null) => {
    panelRef.current = element;
    guard.containerRef(element);
  };
  // Esc/voltar são registrados uma vez; leem a guarda atual por referência.
  const guardRef = useRef(guard);
  guardRef.current = guard;
  const closeTimer = useRef<number | null>(null);
  const closingRef = useRef(false);
  const [isClosing, setIsClosing] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const callbacks = useRef({ onClose, onBack, busy });
  callbacks.current = { onClose, onBack, busy };
  const originFocus = useRef(typeof document !== 'undefined' ? document.activeElement : null);
  const [viewport, setViewport] = useState<{ height: number; top: number } | null>(null);
  const requestClose = (callback: () => void) => {
    if (callbacks.current.busy || closingRef.current) return;
    if (!animateClose || typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      callback();
      return;
    }
    closingRef.current = true;
    setIsClosing(true);
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      callback();
    }, 200);
  };
  const close = () => guardRef.current.requestClose(() => requestClose(() => callbacks.current.onClose()));
  // Toque fora só fecha (guardado) se o gesto começou fora da janela.
  const backdropHandlers = useBackdropCloseHandlers(close, guardUnsavedChanges);
  const back = () => {
    // Voltar para etapa anterior não perde dados; só o fechamento é guardado.
    if (callbacks.current.onBack && callbacks.current.onBack !== callbacks.current.onClose) {
      if (guardRef.current.confirmOpen) { guardRef.current.continueEditing(); return; }
      requestClose(() => callbacks.current.onBack?.());
      return;
    }
    close();
  };

  useEffect(() => {
    const update = () => {
      if (window.visualViewport) {
        setViewport({
          height: window.visualViewport.height,
          top: window.visualViewport.offsetTop,
        });
      }
    };
    update();
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  useEffect(() => {
    if (openDialogs++ === 0) {
      previousOverflow = document.body.style.overflow;
      previousOverscroll = document.body.style.overscrollBehavior;
      document.body.style.overflow = 'hidden';
      document.body.style.overscrollBehavior = 'none';
      document.body.setAttribute('data-hide-fab', 'true');
    }
    const registration = registerDialogBack(back);
    if (!panelRef.current?.contains(document.activeElement)) titleRef.current?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (!registration.isTop()) return;
      if (event.key === 'Escape') { event.preventDefault(); back(); }
      if (event.key !== 'Tab') return;
      const items = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('button:enabled, input:enabled, select:enabled, textarea:enabled, a[href], [tabindex="0"]') || []).filter(element => element.getClientRects().length > 0);
      const first = items[0];
      const last = items.at(-1);
      if (!first) { event.preventDefault(); titleRef.current?.focus(); return; }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === titleRef.current)) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
      registration.dispose();
      document.removeEventListener('keydown', handleKey);
      if (--openDialogs === 0) {
        document.body.style.overflow = previousOverflow;
        document.body.style.overscrollBehavior = previousOverscroll;
        document.body.removeAttribute('data-hide-fab');
      }
      if (originFocus.current instanceof HTMLElement && originFocus.current.isConnected) originFocus.current.focus();
    };
  }, []);

  const isWalletVariant = variant !== 'fullscreen';
  // Formulário guardado mantém Cancelar (pela guarda); sem guarda, rodapé
  // só com footer/cancelamento explícito, sem botão duplicado.
  const showCancel = footerMode === 'default' || (footerMode !== 'custom' && (!!cancelLabel || guardUnsavedChanges));
  const dialog = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-busy={busy}
      data-modal-open="true"
      data-modal-variant={variant}
      data-modal-state={isClosing ? 'closing' : 'open'}
      className={`cf-motion-dialog fixed inset-0 z-[2000] flex min-h-0 flex-col overflow-hidden bg-slate-950/85 backdrop-blur-sm ${isWalletVariant ? 'items-center justify-center p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:p-4' : 'justify-end sm:items-center sm:justify-center sm:p-4'} motion-safe:transition-opacity motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${isClosing && animateClose ? 'opacity-0' : 'opacity-100'}`}
      style={viewport ? { top: viewport.top, height: viewport.height, bottom: 'auto' } : undefined}
      {...backdropHandlers}
    >
      <GuardedCloseProvider requestClose={close}>
      <div
        ref={setPanelRef}
        data-dialog-panel
        className={`cf-motion-dialog-panel group flex min-h-0 w-full min-w-0 flex-col overflow-hidden bg-slate-900 shadow-2xl ${isWalletVariant ? 'h-auto max-h-full rounded-2xl border border-slate-700/80 sm:max-h-[min(90dvh,960px)]' : 'h-full border-0 border-slate-800 sm:h-auto sm:max-h-[min(90dvh,960px)] sm:rounded-2xl sm:border'} motion-safe:transition-[transform,opacity] motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:animate-none motion-reduce:transition-none ${isClosing && animateClose ? 'translate-y-2 scale-[0.98] opacity-0' : 'translate-y-0 scale-100 opacity-100'} ${isWalletVariant ? widths[size] : sheetWidths[size]} ${panelClassName}`}
      >
        <header className="relative flex shrink-0 flex-col items-start gap-2 overflow-hidden border-b border-slate-800/80 bg-slate-900 px-[16px] sm:px-[24px] py-3.5 sm:py-4">
          {onBack && <SystemBackButton local onClick={back} disabled={busy} />}
          <div className="flex w-full items-center justify-between gap-[12px]">
            <div className="flex min-w-0 flex-1 items-center gap-[12px]">
              <HeaderIcon className="border-slate-700/70 bg-slate-950/70 text-blue-400 shadow-black/30">{icon || <AppIcon name="details" size={26} />}</HeaderIcon>
              <div className="min-w-0 text-left">
                <h2 ref={titleRef} id={titleId} tabIndex={-1} className="page-header-title break-words leading-snug text-white outline-none">{title}</h2>
                {subtitle && <p className="page-header-subtitle mt-0.5 line-clamp-2 text-slate-400">{subtitle}</p>}
              </div>
            </div>
            <button
              type="button"
              onClick={close}
              disabled={busy}
              aria-label="Fechar"
              className="cf-motion-press grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-lg bg-slate-800/70 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400"
            >
              <XCircle size={18} />
            </button>
          </div>
        </header>

        <div
          role="region"
          aria-label={`Conteúdo: ${title}`}
          data-dialog-body
          className="flex-1 min-h-0 min-w-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-4 touch-pan-y [-webkit-overflow-scrolling:touch]"
        >
          <fieldset disabled={busy} className={`min-w-0 border-0 p-0 m-0 ${isWalletVariant ? 'pb-3 sm:pb-6' : 'pb-16 sm:pb-6'}`}>{children}</fieldset>
        </div>

        {(footer || showCancel) && <footer className={`grid min-w-0 shrink-0 grid-cols-1 gap-2 border-t border-slate-800/80 bg-slate-950/95 px-4 py-3 shadow-2xl backdrop-blur-md sm:px-6 sm:py-4 [padding-bottom:max(0.875rem,env(safe-area-inset-bottom))] ${footer && showCancel ? 'sm:grid-cols-2' : ''}`}>
          {footer && (
            <div
              data-modal-footer-actions
              className={`min-w-0 w-full max-w-full [&>*]:min-w-0 [&>*]:max-w-full ${showCancel ? 'sm:col-start-2 sm:row-start-1' : ''}`}
            >
              {footer}
            </div>
          )}
          {showCancel && <button
            type="button" onClick={close} disabled={busy}
            className={`cf-motion-press flex min-h-11 min-w-0 w-full items-center justify-center gap-1 rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-2 text-[11px] font-bold uppercase text-slate-300 transition-colors hover:border-slate-700 hover:bg-slate-800/60 focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-50 ${footer ? 'sm:col-start-1 sm:row-start-1' : 'sm:w-auto sm:justify-self-center sm:px-8'}`}
          >
            <XCircle size={13} /> {cancelLabel || 'Cancelar'}
          </button>}
        </footer>}
      </div>
      <UnsavedChangesConfirm
        open={guard.confirmOpen}
        onContinue={guard.continueEditing}
        onDiscard={guard.discard}
      />
      </GuardedCloseProvider>
    </div>
  );
  // Escape transformed card ancestors and their stacking/overflow contexts.
  return typeof document === 'undefined' ? dialog : createPortal(dialog, document.body);
};
