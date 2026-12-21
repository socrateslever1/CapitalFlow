import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import type { NavigateFunction } from 'react-router-dom';
import { allowNextDocumentExit, handleDocumentExit } from '../utils/webExitGuard';
import { requestDialogBack } from '../utils/dialogNavigation';
import { requestCardBack } from '../utils/cardBackNavigation';
import { getRouteBackFallback, resolveBackTarget } from '../utils/nativeBackNavigation';
import { isDashboardRoute } from './appTabRoutes';

interface BackNavigationOptions {
  pathname: string;
  navigate: NavigateFunction;
  goBackTab: () => void;
  canGoBackTab: boolean;
}

export const useExitGuard = (
  activeUser: any,
  activeTab: string,
  setActiveTab: (tab: any) => void,
  isPublicView: boolean,
  showToast: (msg: string, type?: any) => void,
  ui: any,
  options: BackNavigationOptions,
) => {
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const exitOpenRef = useRef(false);
  const confirmedExitRef = useRef(false);
  const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

  const cancelExit = useCallback(() => {
    exitOpenRef.current = false;
    setShowExitConfirm(false);
  }, []);

  const confirmExit = useCallback(() => {
    exitOpenRef.current = false;
    setShowExitConfirm(false);
    // Saída já confirmada no diálogo do app: não pedir a confirmação
    // nativa do navegador de novo no beforeunload.
    confirmedExitRef.current = true;
    // Se a navegação continuar dentro do app, o bypass expira: o aviso
    // ao fechar volta a valer nas próximas vezes.
    window.setTimeout(() => { confirmedExitRef.current = false; }, 1500);
    if (isNativeAndroid) {
      void NativeApp.exitApp();
    } else {
      allowNextDocumentExit();
      // A confirmed browser exit may cross the document boundary. The root
      // anchor adds exactly one entry, so skip it and its underlying home entry.
      if (window.history.state?.cfBackAnchor && window.history.length > 2) {
        window.history.go(-2);
      } else if (window.history.state?.cfBackAnchor) {
        window.location.replace('about:blank');
      } else {
        window.close();
      }
    }
  }, [isNativeAndroid]);

  const backRef = useRef<() => void>(() => {});
  backRef.current = () => {
    // Second back press while the confirmation is displayed dismisses it.
    if (exitOpenRef.current) {
      cancelExit();
      return;
    }

    // Registered dialogs and local pages have first priority.
    if (requestDialogBack()) return;

    const backRequest = new Event('capitalflow:back', { cancelable: true });
    if (!window.dispatchEvent(backRequest)) return;

    const target = resolveBackTarget({
      hasModal: !!ui?.activeModal,
      hubOpen: !!ui?.showAppMenu,
      pathname: options.pathname,
      activeTab,
      canGoBackTab: options.canGoBackTab,
    });

    if (target === 'modal') {
      ui?.closeModal?.();
      return;
    }
    if (target === 'hub') {
      ui?.setShowAppMenu?.(false);
      return;
    }
    // Inline cards are not browser history entries. Close a visible card
    // before leaving its page; hidden retained dashboard cards never consume Back.
    if (requestCardBack()) return;

    if (target === 'route') {
      const index = Number(window.history.state?.idx ?? 0);
      // The wallet is a real set of React Router routes, not one fake tab.
      // A direct link has no previous in-app route and uses a safe fallback.
      if (index > 0) {
        options.navigate(-1);
      } else {
        const fallback = getRouteBackFallback(options.pathname);
        options.navigate(fallback, { replace: true });
        if (fallback === '/') setActiveTab('DASHBOARD');
      }
      return;
    }
    if (target === 'tab') {
      // Uses the existing local navigation stack, not an unconditional
      // return to the dashboard that would lose intermediate pages.
      options.goBackTab();
      return;
    }

    // Only the genuine home screen can offer to exit the native process.
    exitOpenRef.current = true;
    setShowExitConfirm(true);
  };

  // Native Capacitor back button/Android gesture is not a browser popstate.
  // Keep ONE listener and dispatch to the latest React navigation state.
  useEffect(() => {
    if (!isNativeAndroid) return;
    let disposed = false;
    let listener: { remove: () => Promise<void> } | null = null;
    void NativeApp.addListener('backButton', () => backRef.current())
      .then(handle => {
        if (disposed) void handle.remove();
        else listener = handle;
      })
      .catch(error => console.error('[ANDROID_BACK] Nao foi possivel registrar o retorno nativo', error));

    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Android desktop / physical keyboard; Android gesture uses the plugin.
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      event.preventDefault();
      backRef.current();
    };
    const onNativeBack = () => backRef.current();
    // MainActivity intercepts Android 15+ gestures before the system can close
    // the process. Keep Capacitor App listener as a secondary compatibility path.
    window.addEventListener('capitalflow:android-back', onNativeBack);
    window.addEventListener('keydown', onEscape);
    return () => {
      disposed = true;
      window.removeEventListener('capitalflow:android-back', onNativeBack);
      window.removeEventListener('keydown', onEscape);
      if (listener) void listener.remove();
    };
  }, [isNativeAndroid]);

  // Protect the authenticated home in browser tabs as well as installed PWAs.
  // Real nested Router entries retain normal browser history semantics.
  useEffect(() => {
    if (isNativeAndroid || isPublicView || !activeUser || !isDashboardRoute(options.pathname)) return;
    const ensureAnchor = () => {
      if (!isDashboardRoute(window.location.pathname) || window.history.state?.cfBackAnchor) return;
      window.history.replaceState({ ...(window.history.state || {}), cfBackBase: true }, '', window.location.href);
      window.history.pushState({ ...(window.history.state || {}), cfBackBase: false, cfBackAnchor: true }, '', window.location.href);
    };
    const onPopState = (event: PopStateEvent) => {
      if (!isDashboardRoute(window.location.pathname) || !event.state?.cfBackBase || event.state?.cfBackAnchor) return;
      // Re-arm before local back handlers: a second Back must not leave the site.
      ensureAnchor();
      backRef.current();
    };
    // Chrome may skip history entries created before user interaction.
    // Create the root guard on first interaction in ordinary browser tabs.
    if (window.matchMedia('(display-mode: standalone)').matches || navigator.userActivation?.hasBeenActive) ensureAnchor();
    window.addEventListener('pointerdown', ensureAnchor, { passive: true });
    window.addEventListener('click', ensureAnchor, true);
    window.addEventListener('keydown', ensureAnchor);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('pointerdown', ensureAnchor);
      window.removeEventListener('click', ensureAnchor, true);
      window.removeEventListener('keydown', ensureAnchor);
      window.removeEventListener('popstate', onPopState);
    };
  }, [isNativeAndroid, isPublicView, !!activeUser, options.pathname]);

  // Aviso ao fechar a aba/janela (pedido do Sócrates, 14/12/2026): o
  // navegador só permite a confirmação nativa dele nesse momento; a
  // confirmação própria do app cobre o Voltar na página inicial.
  // Saída já confirmada e reload de atualização explícito têm permissão
  // única e curta (webExitGuard) e não pedem a confirmação de novo.
  useEffect(() => {
    if (isNativeAndroid || isPublicView || !activeUser) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (confirmedExitRef.current) return;
      handleDocumentExit(event);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isNativeAndroid, isPublicView, !!activeUser]);

  // Preserve the existing protection against accidental browser refreshes.
  useEffect(() => {
    if (isNativeAndroid || !activeUser || isPublicView) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'F5' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'r')) {
        event.preventDefault();
        showToast('Atualização bloqueada para manter o sistema online. Use o menu para sair.', 'warning');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeUser, isNativeAndroid, isPublicView, showToast]);

  return { showExitConfirm, cancelExit, confirmExit };
};
