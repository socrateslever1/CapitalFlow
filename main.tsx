import React from 'react';
import { installDiagnosticCapture, localDiagnostics } from './services/localDiagnostics';
import { App as CapacitorApp } from '@capacitor/app';
import { installKeyboardAwareFocus } from './utils/keyboardAwareFocus';
import { createRoot } from 'react-dom/client';
import './index.css';
import './brand.css';
import { BrowserRouter, useNavigate } from 'react-router-dom';
import { App } from './App';
import { PlatformAdminMfaGate } from './features/auth/PlatformAdminMfa';
import { AppErrorBoundary } from './components/system/AppErrorBoundary';
import { Capacitor } from '@capacitor/core';
import { hasIncomingWalletFile } from './features/wallet/walletFileInboxBridge';
import { platformAdminService } from './services/platformAdmin.service';

/** Opening a Gmail attachment starts the relevant wallet route, including cold launch. */
// Capacitor delivers retained notification actions on cold start as well as resume.
const NativeReminderRouter: React.FC = () => {
  const navigate = useNavigate();
  const navigateRef = React.useRef(navigate);
  navigateRef.current = navigate;
  React.useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android' || !Capacitor.isPluginAvailable('LocalNotifications')) return;
    let active = true;
    let handle: { remove: () => Promise<void> } | undefined;
    void import('@capacitor/local-notifications').then(async ({ LocalNotifications }) => {
      if (!active) return;
      const subscription = await LocalNotifications.addListener('localNotificationActionPerformed', event => {
        if (!active) return;
        const extra = event.notification.extra as { source?: string; url?: unknown; profileId?: string; eventKey?: string } | undefined;
        if (!extra || !['capitalflow-vencimentos', 'capitalflow-acao'].includes(extra.source || '') || typeof extra.url !== 'string') return;
        if (!/^\/(?:carteira\/(?:dividas|cartoes)|contrato\/[a-f0-9-]+)(?:\?[^#]*)?$/i.test(extra.url)) return;
        // Ignore a retained notification from another signed-in profile.
        let current: string | undefined;
        try { current = JSON.parse(localStorage.getItem('cm_session') || 'null')?.profileId; } catch { return; }
        if (!current || extra.profileId !== current) return;
        if (extra.eventKey && /^(wallet|billing):[a-zA-Z0-9_:-]{1,240}$/.test(extra.eventKey)) {
          const key = 'cm_notification_reads_v2:' + current;
          try {
            const receipts = JSON.parse(localStorage.getItem(key) || '{}');
            localStorage.setItem(key, JSON.stringify({ ...receipts, [extra.eventKey]: Date.now() }));
          } catch { /* live receipt remains available */ }
          window.dispatchEvent(new CustomEvent('capitalflow:notification-read', { detail: { profileId: current, eventKey: extra.eventKey } }));
        }
        navigateRef.current(extra.url);
      });
      if (active) handle = subscription;
      else void subscription.remove();
    }).catch(() => undefined);
    return () => { active = false; void handle?.remove(); };
  }, []);
  return null;
};

const NativeWalletImportRouter: React.FC = () => {
  const navigate = useNavigate();
  React.useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
    let active = true;
    const check = async () => {
      try {
          if (active && await hasIncomingWalletFile() && await platformAdminService.isSuperAdmin()) {
            navigate('/carteira/cartoes', { replace: false });
          }
        } catch { /* The inbox displays its own read error after wallet opens. */ }
      };
      void check();
      window.addEventListener('capitalflow:file-arrived', check);
      window.addEventListener('focus', check);
      return () => {
        active = false; window.removeEventListener('capitalflow:file-arrived', check);
        window.removeEventListener('focus', check);
      };
    }, [navigate]);
  return null;
};

// Android WebView is positioned below system bars by the native window.
// CSS safe-area padding on the body would add a second blank top strip.
if (typeof document !== 'undefined' && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
  document.body.dataset.capacitorAndroid = 'true';
}

installDiagnosticCapture();
if (Capacitor.isNativePlatform()) {
  void CapacitorApp.getInfo().then(info => localDiagnostics.setNativeVersion(info.version, info.build)).catch(() => undefined);
}
// Previous builds stored unrestricted error messages/stacks in this legacy key.
try { localStorage.removeItem('cm_last_boot_error'); } catch { /* Storage may be disabled. */ }
console.log('CapitalFlow: Booting main.tsx...');
if (typeof window !== 'undefined') {
  (window as any).__BOOT_LOG = (msg: string) => console.log(`[BOOT_TRACE] ${msg}`);
  (window as any).__BOOT_LOG('Check 1: main.tsx loaded');
}

const removeExternalBuilderBadge = () => {
  if (typeof document === 'undefined') return;

  const matchesBuilderBadge = (element: Element) => {
    const text = (element.textContent || '').trim().toLowerCase();
    const href = element instanceof HTMLAnchorElement ? element.href.toLowerCase() : '';
    return text.includes('made with manus') || text === 'manus' || href.includes('manus');
  };

  const removeMatches = (root: ParentNode = document) => {
    root.querySelectorAll?.('a, button, div, span').forEach((element) => {
      if (matchesBuilderBadge(element)) element.remove();
    });
  };

  removeMatches();
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      mutation.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return;
        if (matchesBuilderBadge(node)) node.remove();
        else removeMatches(node);
      });
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  window.setTimeout(() => observer.disconnect(), 10_000);
};

removeExternalBuilderBadge();

const isDevCacheResetting =
  typeof window !== 'undefined' && (window as any).__CF_DEV_CACHE_RESETTING__;

if (isDevCacheResetting) {
  console.log('CapitalFlow: dev cache reset in progress; render skipped.');
} else {
  const rootElement = document.getElementById('root');
  if (!rootElement) {
    console.error('CapitalFlow: Could not find root element to mount to');
    throw new Error('Could not find root element to mount to');
  }

  const root = createRoot(rootElement);
  root.render(
    <React.StrictMode>
      <AppErrorBoundary>
        <BrowserRouter>
          <NativeReminderRouter />
          <PlatformAdminMfaGate>
            <NativeWalletImportRouter />
            <App />
          </PlatformAdminMfaGate>
        </BrowserRouter>
      </AppErrorBoundary>
    </React.StrictMode>
  );
  console.log('CapitalFlow: Render initiated.');
}

if (typeof window !== 'undefined') installKeyboardAwareFocus();

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.DEV) {
  console.info('[PWA] Desativado no localhost durante o desenvolvimento; o service worker é validado apenas no build de produção.');
  window.addEventListener('load', async () => {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));

    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  });
}

// O Capacitor serve o bundle de https://localhost; o SW da versao SaaS nao deve
// interceptar rotas locais nem disputar o ciclo de atualizacao do APK.
const isNativeCapacitor = typeof window !== 'undefined' &&
  Boolean((window as any).Capacitor?.isNativePlatform?.());

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.PROD && !isNativeCapacitor) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'PUSH_NAVIGATE' && typeof event.data?.url === 'string') {
      const target = new URL(event.data.url, window.location.origin);
      if (target.origin !== window.location.origin) return;

      const nextPath = `${target.pathname}${target.search}${target.hash}`;
      const currentPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (nextPath === currentPath) return;

      window.history.pushState({}, '', nextPath);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  });

  const registerServiceWorker = async () => {
    try {
      const registration = await navigator.serviceWorker.register('/service-worker.js', {
        updateViaCache: 'none',
      });

      // A instalação do SW guarda apenas o shell. Depois da primeira pintura
      // preparamos TODAS as páginas JS/CSS e mídias públicas do build.
      // Isso não interfere no consentimento do usuário para ativar uma versão.
      const precacheAllAssets = async () => {
        const ready = await navigator.serviceWorker.ready;
        ready.active?.postMessage({ type: 'CACHE_ALL_ASSETS' });
        // Versions opened before this release only understand the old message.
        ready.active?.postMessage({ type: 'CACHE_WALLET_ASSETS' });
      };
      void precacheAllAssets().catch(() => undefined);
      void registration.update().catch(() => undefined);

      const checkForUpdate = () => {
        if (document.visibilityState !== 'visible') return;
        void registration.update().catch(() => undefined);
        void precacheAllAssets().catch(() => undefined);
      };

      document.addEventListener('visibilitychange', checkForUpdate);
      window.addEventListener('online', checkForUpdate);
      window.setInterval(checkForUpdate, 30 * 60 * 1000);
    } catch (error) {
      console.error('Falha ao registrar service worker:', error);
    }
  };

  if (document.readyState === 'complete') {
    void registerServiceWorker();
  } else {
    window.addEventListener('load', () => {
      void registerServiceWorker();
    }, { once: true });
  }
}
