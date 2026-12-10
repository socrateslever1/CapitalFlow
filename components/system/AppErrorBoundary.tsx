import React, { ReactNode } from 'react';
import { localDiagnostics } from '../../services/localDiagnostics';

interface Props {
  children?: ReactNode;
}

type ErrorKind = 'offline' | 'server' | 'asset' | 'generic';

interface State {
  hasError: boolean;
  message: string;
  stack?: string;
  kind: ErrorKind;
}

const CHUNK_ERROR_PATTERN = /failed to fetch dynamically imported module|importing a module script failed|loading chunk/i;
const NETWORK_ERROR_PATTERN = /failed to fetch|networkerror|load failed|network request failed|err_connection|err_network|err_internet|timeout|aborted/i;

const classifyError = (message: string): ErrorKind => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  if (CHUNK_ERROR_PATTERN.test(message)) return 'asset';
  if (NETWORK_ERROR_PATTERN.test(message)) return 'server';
  return 'generic';
};

const COPY: Record<ErrorKind, { title: string; body: string }> = {
  offline: {
    title: 'Sem conexão com a internet',
    body: 'Verifique o Wi‑Fi ou os dados móveis. Quando a conexão voltar, tente novamente.',
  },
  server: {
    title: 'O servidor do CapitalFlow não respondeu',
    body: 'Ele pode estar fora do ar ou em manutenção. Aguarde alguns minutos e tente novamente.',
  },
  asset: {
    title: 'Não foi possível carregar um arquivo do CapitalFlow',
    body: 'Pode ser uma atualização publicada agora ou o servidor fora do ar. Tente novamente.',
  },
  generic: {
    title: 'Não foi possível carregar esta página',
    body: 'Ocorreu um problema inesperado. Tente novamente para continuar utilizando o CapitalFlow.',
  },
};

export class AppErrorBoundary extends React.Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
    kind: 'generic'
  };

  public props: Props;

  constructor(props: Props) {
    super(props);
    this.props = props;
    this.state = { hasError: false, message: '', kind: 'generic' };
  }

  static getDerivedStateFromError(err: any): State {
    localDiagnostics.record('react', err);
    console.error('AppErrorBoundary: Caught error', err);
    const message = String(err?.message || err || 'Erro desconhecido');
    return {
      hasError: true,
      message,
      stack: String(err?.stack || ''),
      kind: classifyError(message)
    };
  }

  componentDidCatch() {
    void this.confirmServerReachability();
  }

  /** Diferencia "servidor fora do ar" de um erro pontual da página, pingando a origem. */
  private async confirmServerReachability() {
    if (this.state.kind !== 'server' && this.state.kind !== 'asset') return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(`${location.origin}/?health=${Date.now()}`, {
        method: 'HEAD',
        cache: 'no-store',
        signal: controller.signal
      });
      if (response.ok || response.status < 500) {
        if (this.state.kind === 'server') this.setState({ kind: 'generic' });
        return;
      }
      this.setState({ kind: 'server' });
    } catch {
      this.setState({ kind: navigator.onLine === false ? 'offline' : 'server' });
    } finally {
      window.clearTimeout(timer);
    }
  }

  private async clearBrowserStateAndReload() {
    try {

      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((registration) => registration.unregister()));
      }

      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.filter((key) => key.startsWith('capitalflow-')).map((key) => caches.delete(key)));
      }
    } finally {
      const url = new URL(location.href);
      url.searchParams.set('cache_reset', Date.now().toString());
      location.replace(url.toString());
    }
  }

  private isChunkLoadError() {
    return CHUNK_ERROR_PATTERN.test(this.state.message);
  }

  private async recoverFromChunkLoadError() {
    const recoveryKey = 'capitalflow-chunk-recovery-v1';
    if (sessionStorage.getItem(recoveryKey) === 'done') {
      location.reload();
      return;
    }

    sessionStorage.setItem(recoveryKey, 'done');
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((registration) => registration.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.filter((key) => key.startsWith('capitalflow-')).map((key) => caches.delete(key)));
      }
    } finally {
      const url = new URL(location.href);
      url.searchParams.set('__asset_recovery', Date.now().toString());
      location.replace(url.toString());
    }
  }

  private handleRetry = () => {
    if (this.isChunkLoadError() && navigator.onLine !== false && this.state.kind !== 'server') {
      void this.recoverFromChunkLoadError();
      return;
    }
    this.setState({ hasError: false, message: '', kind: 'generic' });
  };

  render() {
    if (this.state.hasError) {
      const copy = COPY[this.state.kind];
      return (
        <div style={{ 
          minHeight: '100vh', 
          background: '#020617', 
          color: '#e2e8f0', 
          padding: 24, 
          fontFamily: 'system-ui, -apple-system, sans-serif',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center'
        }}>
          <div style={{ 
            maxWidth: 600, 
            width: '100%',
            background: '#0b1220',
            padding: 40,
            borderRadius: 32,
            border: '1px solid #1e293b',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)'
          }}>
            <div style={{ 
              width: 64, 
              height: 64, 
              background: '#ef444420', 
              borderRadius: 20, 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              margin: '0 auto 24px',
              color: '#ef4444'
            }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
            </div>

            <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 12, color: 'white', letterSpacing: '-0.025em' }}>
              {copy.title}
            </h1>
            
            <p style={{ fontSize: 14, color: '#94a3b8', marginBottom: 24, lineHeight: 1.6 }}>
              {copy.body}
            </p>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                style={{
                  flex: 1,
                  minWidth: 130,
                  padding: '14px 18px',
                  borderRadius: 16,
                  background: '#2563eb',
                  color: 'white',
                  fontWeight: 800,
                  border: 0,
                  cursor: 'pointer',
                  fontSize: 13,
                  transition: 'all 0.2s'
                }}
                onClick={this.handleRetry}
              >
                Tentar Novamente
              </button>
              <button
                style={{
                  flex: 1,
                  minWidth: 130,
                  padding: '14px 18px',
                  borderRadius: 16,
                  background: '#334155',
                  color: 'white',
                  fontWeight: 800,
                  border: 0,
                  cursor: 'pointer',
                  fontSize: 13,
                  transition: 'all 0.2s'
                }}
                onClick={() => location.reload()}
              >
                Recarregar
              </button>
              <button
                style={{
                  padding: '14px 18px',
                  borderRadius: 16,
                  background: '#1e293b',
                  color: '#94a3b8',
                  fontWeight: 800,
                  border: 0,
                  cursor: 'pointer',
                  fontSize: 13
                }}
                onClick={() => void this.clearBrowserStateAndReload()}
              >
                Limpar Cache
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children || null;
  }
}
