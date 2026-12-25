import React, { useEffect, useState } from 'react';
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { AlertTriangle, CheckCircle2, Download, RefreshCw } from 'lucide-react';
import { friendlyAndroidUpdateError } from '../../utils/androidUpdateMessages';
import { getPublicAppOrigin } from '../../utils/publicAppUrl';
import { localDiagnostics } from '../../services/localDiagnostics';
import {
  ANDROID_MANIFEST_URL, parseAndroidUpdateManifest, type AndroidUpdateManifest,
} from '../../utils/androidUpdateManifest';
import {
  ANDROID_UPDATE_STATE_KEY, androidUpdateProgressPercent, androidUpdateRetryAction,
  downloadingAndroidUpdateState,
  errorAndroidUpdateState, formatAndroidUpdateBytes, hasCompleteManifest,
  installingAndroidUpdateState, mergeDetectedAndroidUpdate,
  parsePersistedAndroidUpdateState, readyAndroidUpdateState,
  shouldAutoDownloadAndroidUpdate, type AndroidUpdateErrorPhase,
  type AndroidUpdateState,
} from '../../utils/androidUpdateState';

const RELEASE_API = 'https://api.github.com/repos/socrateslever1/CapitalFlow/releases/tags/android-signed-beta';
const RELEASE_ASSET_PATH = '/socrateslever1/CapitalFlow/releases/download/android-signed-beta/CapitalFlow-Android.apk';

type Update = AndroidUpdateManifest & { downloadUrl: string };
type NativeUpdateState = AndroidUpdateState & { active?: boolean };
type InAppInstaller = {
  prepareUpdate: (options: { versionCode: number; sha256: string; certificateSha256: string; size: number }) => Promise<{ stage: string; versionCode: number }>;
  downloadAndInstall: (options: { versionCode: number; sha256: string; certificateSha256: string; size: number }) => Promise<{ stage: string }>;
  getUpdateState: () => Promise<NativeUpdateState>;
  addListener: (
    eventName: 'updateStateChanged',
    listener: (state: NativeUpdateState) => void,
  ) => Promise<{ remove: () => Promise<void> }>;
};
const apkInstaller = registerPlugin<InAppInstaller>('CapitalFlowApkInstaller');

const isAndroidNative = () =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

function loadPersistedState(): AndroidUpdateState | null {
  try {
    return parsePersistedAndroidUpdateState(
      window.localStorage.getItem(ANDROID_UPDATE_STATE_KEY));
  } catch {
    return null;
  }
}

// Um único estado compartilhado: sino/badge e painel leem o mesmo valor,
// e ele nasce na detecção — antes de qualquer download começar.
let sharedUpdateState: AndroidUpdateState | null =
  typeof window === 'undefined' ? null : loadPersistedState();
const updateSubscribers = new Set<(next: AndroidUpdateState | null) => void>();
function publishSharedUpdateState(next: AndroidUpdateState | null) {
  sharedUpdateState = next;
  try {
    if (next) {
      window.localStorage.setItem(ANDROID_UPDATE_STATE_KEY, JSON.stringify(next));
    } else {
      window.localStorage.removeItem(ANDROID_UPDATE_STATE_KEY);
    }
  } catch {
    // A ponte nativa também persiste; localStorage é a cópia da interface.
  }
  updateSubscribers.forEach((listener) => listener(next));
}

export function parseSignedAndroidRelease(payload: unknown, installedCode: number): Update | null {
  const manifest = parseAndroidUpdateManifest(payload);
  if (manifest) {
    return manifest.versionCode > installedCode ? { ...manifest, downloadUrl: manifest.url } : null;
  }
  if (!payload || typeof payload !== 'object') return null;
  const data = payload as { body?: unknown; draft?: unknown; assets?: unknown };
  if (data.draft === true || !Array.isArray(data.assets)) return null;
  const version = /versionCode:\s*(\d+)/.exec(typeof data.body === 'string' ? data.body : '');
  const versionCode = Number(version?.[1] || 0);
  if (!Number.isSafeInteger(versionCode) || versionCode <= installedCode) return null;
  const asset = data.assets.find(item => item && typeof item === 'object' && item.name === 'CapitalFlow-Android.apk');
  if (typeof asset?.browser_download_url !== 'string') return null;
  try {
    const link = new URL(asset.browser_download_url);
    if (link.protocol !== 'https:' || link.hostname !== 'github.com' || link.pathname !== RELEASE_ASSET_PATH || link.username || link.password || link.search || link.hash) return null;
    // Descoberta legada (release sem manifesto): só sinaliza a versão.
    // Sem manifesto completo não baixa nada — mas a atualização já fica
    // visível no sino, com "Tentar de novo", em vez de sumir em silêncio.
    return {
      applicationId: 'com.socrateslever.capitalflow', channel: 'android-signed-beta',
      versionName: `1.0.${versionCode - 100000}`, versionCode,
      url: link.toString(), downloadUrl: link.toString(),
      size: 0, sha256: '', certificateSha256: '', commit: '',
      publishedAt: '', changelog: '',
    };
  } catch {
    return null;
  }
}

function errorCodeOf(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && /^[A-Z_]{3,40}$/.test(message)) return message;
  }
  return 'CONNECTION';
}

function phaseForDownloadError(code: string): AndroidUpdateErrorPhase {
  if (code === 'VALIDATION') return 'verification';
  if (code === 'PERMISSION') return 'permission';
  return 'download';
}

/** Estado nativo (job em segundo plano, progresso, instalador) manda no estágio. */
function applyNativeState(raw: unknown) {
  const native = parsePersistedAndroidUpdateState(raw);
  if (!native) return;
  const current = sharedUpdateState;
  if (current && native.versionCode < current.versionCode) return;
  if (current && native.versionCode === current.versionCode) {
    // Não deixa uma leitura atrasada apagar erro/pronta já mostrados nem
    // o manifesto completo conhecido pela interface.
    if ((current.stage === 'error' || current.stage === 'ready'
      || current.stage === 'downloading' || current.stage === 'verifying'
      || current.stage === 'installing' || current.stage === 'awaiting-confirmation')
      && native.stage === 'detected') return;
    const nativeActive = Boolean(
      raw && typeof raw === 'object' && (raw as { active?: unknown }).active === true);
    if ((current.stage === 'installing' || current.stage === 'awaiting-confirmation')
      && native.stage === 'ready' && nativeActive) return;
    publishSharedUpdateState({
      ...native,
      size: native.size || current.size,
      sha256: native.sha256 || current.sha256,
      certificateSha256: native.certificateSha256 || current.certificateSha256,
      changelog: native.changelog || current.changelog,
      totalBytes: native.totalBytes || current.totalBytes,
      verified: native.verified || current.verified,
    });
    return;
  }
  publishSharedUpdateState(native);
}

let nativeListenerReady = false;
function ensureNativeListener() {
  if (nativeListenerReady || !isAndroidNative()) return;
  nativeListenerReady = true;
  void apkInstaller.addListener('updateStateChanged', (state) => {
    applyNativeState(state);
  }).catch(() => { nativeListenerReady = false; });
}

async function syncNativeState(): Promise<{ active: boolean }> {
  if (!isAndroidNative()) return { active: false };
  ensureNativeListener();
  try {
    const native = await apkInstaller.getUpdateState();
    applyNativeState(native);
    return { active: native?.active === true };
  } catch {
    // Builds antigos sem o método mantêm o estado persistido da interface.
    return { active: false };
  }
}

/**
 * Download visível: publica "baixando" antes de chamar o nativo e só
 * sai desse estágio para "pronta" ou para erro persistente com retry.
 */
let downloadRequest: Promise<void> | null = null;
function startDownload(state: AndroidUpdateState): Promise<void> {
  if (downloadRequest) {
    // Versão ainda mais nova detectada durante o download atual entra
    // na fila visível e baixa em seguida, sem sumir.
    return downloadRequest.then(() => {
      const current = sharedUpdateState;
      return current && current.versionCode !== state.versionCode
        && shouldAutoDownloadAndroidUpdate(current)
        ? startDownload(current) : undefined;
    });
  }
  if (!hasCompleteManifest(state)) return Promise.resolve();
  publishSharedUpdateState(downloadingAndroidUpdateState(state, Date.now()));
  const request = (async () => {
    try {
      const prepared = await apkInstaller.prepareUpdate({
        versionCode: state.versionCode, sha256: state.sha256,
        certificateSha256: state.certificateSha256, size: state.size,
      });
      const current = sharedUpdateState;
      if (prepared.stage === 'READY' && prepared.versionCode === state.versionCode
        && current?.versionCode === state.versionCode) {
        publishSharedUpdateState(readyAndroidUpdateState(current, Date.now()));
      }
    } catch (error) {
      const code = errorCodeOf(error);
      const current = sharedUpdateState;
      if (code === 'BUSY') {
        // Outro fluxo (job em segundo plano) já está baixando: acompanha.
        const native = await syncNativeState();
        const currentAfterBusy = sharedUpdateState;
        if (!native.active && currentAfterBusy?.versionCode === state.versionCode
          && (currentAfterBusy.stage === 'downloading'
            || currentAfterBusy.stage === 'verifying')) {
          publishSharedUpdateState(errorAndroidUpdateState(
            currentAfterBusy, 'CONNECTION', 'download', Date.now()));
        }
        return;
      }
      if (current?.versionCode === state.versionCode) {
        publishSharedUpdateState(
          errorAndroidUpdateState(current, code, phaseForDownloadError(code), Date.now()));
      }
      localDiagnostics.record('interface', error);
    }
  })().finally(() => { if (downloadRequest === request) downloadRequest = null; });
  downloadRequest = request;
  return request;
}

// One network request for both the bell badge and its panel.
let releaseRequest: Promise<void> | null = null;
let lastCheck = 0;
async function fetchRelease(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const requestUrl = new URL(url);
    requestUrl.searchParams.set('_cf_check', String(Date.now()));
    const response = await fetch(requestUrl.toString(), { headers: { Accept: 'application/json' }, cache: 'no-store', signal: controller.signal });
    if (!response.ok || !(response.headers.get('content-type') || '').includes('json')) throw new Error('Falha na consulta de atualização');
    return await response.json();
  } finally { window.clearTimeout(timer); }
}

/** Falha de consulta nunca apaga atualização conhecida; vira erro visível. */
function markCheckFailure() {
  if (downloadRequest) return;
  const current = sharedUpdateState;
  if (current && (current.stage === 'detected' || current.stage === 'downloading'
    || current.stage === 'verifying')) {
    publishSharedUpdateState(
      errorAndroidUpdateState(current, 'CONNECTION', 'manifest', Date.now()));
  }
}

function checkRelease(force = false): Promise<void> {
  if (releaseRequest) return releaseRequest;
  if (!force && Date.now() - lastCheck < 60_000) return Promise.resolve();
  lastCheck = Date.now();
  const request = (async () => {
    try {
      const native = await syncNativeState();
      const info = await App.getInfo();
      const installedCode = Number(info.build);
      if (!Number.isSafeInteger(installedCode) || installedCode < 1) return;
      if (sharedUpdateState && sharedUpdateState.versionCode <= installedCode) {
        publishSharedUpdateState(null);
        return;
      }
      // Download interrompido sem fluxo ativo (app morto no meio) vira
      // erro visível com retry, nunca "baixando" eterno nem silêncio.
      if (sharedUpdateState && !downloadRequest && !native.active
        && (sharedUpdateState.stage === 'downloading'
          || sharedUpdateState.stage === 'verifying')) {
        publishSharedUpdateState(errorAndroidUpdateState(
          sharedUpdateState, 'CONNECTION', 'download', Date.now()));
      }
      if (!navigator.onLine) { markCheckFailure(); return; }
      const results = await Promise.allSettled([
        fetchRelease(getPublicAppOrigin() + '/api/android/version'),
        fetchRelease(ANDROID_MANIFEST_URL),
        fetchRelease(RELEASE_API),
      ]);
      const releases = results.flatMap(result => {
        if (result.status !== 'fulfilled') return [];
        const release = parseSignedAndroidRelease(result.value, 0);
        return release ? [release] : [];
      });
      if (!releases.length) throw new Error('Não foi possível consultar a versão oficial.');
      // Manifesto completo vence descoberta legada da mesma versão.
      const latest = releases.reduce((best, release) =>
        release.versionCode > best.versionCode ||
        (release.versionCode === best.versionCode && release.sha256 && !best.sha256) ? release : best);
      // A stale endpoint must not remove an already known newer release.
      const known = sharedUpdateState;
      const best = known && known.versionCode > latest.versionCode
        ? { ...latest, ...known, downloadUrl: latest.downloadUrl }
        : latest;
      if (best.versionCode <= installedCode) { publishSharedUpdateState(null); return; }
      // Sino e entrada aparecem AGORA, antes de qualquer download.
      const detected = mergeDetectedAndroidUpdate(sharedUpdateState, best, Date.now());
      publishSharedUpdateState(detected);
      // Erro/pronta/instalando/baixando: a checagem não apaga nem reinicia.
      if (shouldAutoDownloadAndroidUpdate(detected)) {
        await startDownload(detected);
      }
    } catch (error) {
      markCheckFailure();
      localDiagnostics.record('interface', error);
    }
  })().finally(() => { if (releaseRequest === request) releaseRequest = null; });
  releaseRequest = request;
  return request;
}

export function useAndroidNativeUpdateAvailable(): boolean {
  const [available, setAvailable] = useState<boolean>(() =>
    isAndroidNative() && Boolean(sharedUpdateState)
  );
  useEffect(() => {
    if (!isAndroidNative()) return;
    let active = true;
    let resumeListener: { remove: () => Promise<void> } | null = null;
    const syncFromShared = (next: AndroidUpdateState | null) => {
      if (active) setAvailable(Boolean(next));
    };
    updateSubscribers.add(syncFromShared);
    syncFromShared(sharedUpdateState);
    ensureNativeListener();
    void syncNativeState();
    void checkRelease(true);
    const interval = window.setInterval(() => { void checkRelease(false); }, 60_000);
    // Progresso/resultado do nativo enquanto baixa ou instala.
    const progressInterval = window.setInterval(() => {
      const stage = sharedUpdateState?.stage;
      if (stage === 'downloading' || stage === 'verifying'
        || stage === 'installing' || stage === 'awaiting-confirmation') {
        void syncNativeState();
      }
    }, 1_000);
    void App.addListener('resume', () => {
      void syncNativeState();
      void checkRelease(true);
    }).then(handle => {
      if (!active) { void handle.remove(); return; }
      resumeListener = handle;
    }).catch(() => undefined);
    const onOnline = () => { void checkRelease(true); };
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      updateSubscribers.delete(syncFromShared);
      window.clearInterval(interval);
      window.clearInterval(progressInterval);
      window.removeEventListener('online', onOnline);
      if (resumeListener) void resumeListener.remove();
    };
  }, []);
  return available;
}

/** Native APK update: sino avisa na detecção; download e erro são visíveis. */
export const AndroidNativeUpdateNotice: React.FC<{ placement: 'notifications' }> = () => {
  const [state, setState] = useState<AndroidUpdateState | null>(() => sharedUpdateState);
  const [acting, setActing] = useState(false);
  useEffect(() => {
    if (!isAndroidNative()) return;
    let active = true;
    const onSharedUpdate = (next: AndroidUpdateState | null) => {
      if (active) setState(next);
    };
    updateSubscribers.add(onSharedUpdate);
    onSharedUpdate(sharedUpdateState);
    ensureNativeListener();
    void syncNativeState();
    void checkRelease(true);
    return () => {
      active = false;
      updateSubscribers.delete(onSharedUpdate);
    };
  }, []);

  const act = async () => {
    if (acting || !state) return;
    const retry = androidUpdateRetryAction(state);
    if (state.stage === 'detected' && hasCompleteManifest(state)) {
      setActing(true);
      try { await startDownload(state); } finally { setActing(false); }
      return;
    }
    if ((state.stage === 'error' || state.stage === 'detected') && retry === 'check') {
      setActing(true);
      try {
        // Reconsulta sem apagar o erro: só sai dele se o manifesto vier
        // completo e o download começar de verdade.
        publishSharedUpdateState({ ...state, stage: 'detected', errorCode: '', errorPhase: '' });
        await checkRelease(true);
        const current = sharedUpdateState;
        if (current?.stage === 'detected' && !hasCompleteManifest(current)) {
          publishSharedUpdateState(errorAndroidUpdateState(
            current, 'CONNECTION', 'manifest', Date.now()));
        }
      } finally { setActing(false); }
      return;
    }
    if (state.stage === 'error' && retry === 'download') {
      setActing(true);
      try { await startDownload(state); } finally { setActing(false); }
      return;
    }
    if (state.stage !== 'ready' && !(state.stage === 'error' && retry === 'install')) return;
    setActing(true);
    publishSharedUpdateState(installingAndroidUpdateState(state, Date.now()));
    try {
      // Reuse the prepared APK and revalidate SHA, cert and version before installation.
      // Starting a system session is not proof that Android installed anything.
      await apkInstaller.downloadAndInstall({
        versionCode: state.versionCode, sha256: state.sha256,
        certificateSha256: state.certificateSha256, size: state.size,
      });
      await syncNativeState();
      const current = sharedUpdateState;
      if (current?.versionCode === state.versionCode && current.stage === 'installing') {
        publishSharedUpdateState({ ...current, stage: 'awaiting-confirmation' });
      }
    } catch (error) {
      const code = errorCodeOf(error);
      const current = sharedUpdateState;
      if (code === 'BUSY') {
        await syncNativeState();
      } else if (current?.versionCode === state.versionCode) {
        publishSharedUpdateState(errorAndroidUpdateState(
          current, code, code === 'PERMISSION' ? 'permission' : 'install', Date.now()));
      }
    } finally {
      setActing(false);
    }
  };

  if (!isAndroidNative() || !state) return null;

  const percent = androidUpdateProgressPercent(state);
  const busy = acting || state.stage === 'downloading' || state.stage === 'verifying'
    || state.stage === 'installing' || state.stage === 'awaiting-confirmation';
  const tone = state.stage === 'error'
    ? 'border-rose-500/30 bg-rose-950/20'
    : state.stage === 'ready'
      ? 'border-emerald-500/30 bg-emerald-950/20'
      : 'border-cyan-500/25 bg-cyan-950/20';
  const body = (() => {
    switch (state.stage) {
      case 'detected':
        return hasCompleteManifest(state)
          ? 'Nova versão encontrada. O download começa em seguida — acompanhe aqui pelo sino.'
          : 'Nova versão encontrada. Estamos preparando o download seguro; se não avançar, toque em Tentar de novo.';
      case 'downloading':
        return percent === null
          ? 'Baixando a atualização…'
          : `Baixando a atualização… ${percent}% (${formatAndroidUpdateBytes(state.downloadedBytes)} de ${formatAndroidUpdateBytes(state.totalBytes)})`;
      case 'verifying':
        return 'Download concluído. Verificando a segurança do arquivo…';
      case 'ready':
        return `Versão ${state.versionName} baixada e verificada. Pronta para instalar sem apagar seus dados.`;
      case 'installing':
        return 'Instalando a atualização. Confirme apenas se o Android solicitar.';
      case 'awaiting-confirmation':
        return 'Confirme a instalação na tela do Android para concluir.';
      case 'error':
        return 'A atualização continua aqui. Toque em Tentar de novo quando quiser.';
      default:
        return '';
    }
  })();
  const buttonLabel = (() => {
    if (state.stage === 'error') return 'Tentar de novo';
    if (state.stage === 'detected') {
      return hasCompleteManifest(state) ? 'Baixar atualização' : 'Tentar de novo';
    }
    if (state.stage === 'downloading') return 'Baixando…';
    if (state.stage === 'verifying') return 'Verificando…';
    if (state.stage === 'ready') return 'Instalar atualização';
    if (state.stage === 'awaiting-confirmation') return 'Aguardando confirmação…';
    return 'Instalando…';
  })();

  return <section aria-label="Atualização do aplicativo Android"
    className={`mx-2 mb-2 min-w-0 max-w-full break-words rounded-xl border p-3 [overflow-wrap:anywhere] ${tone}`}>
    <div className="flex items-center gap-2 text-sm font-bold text-white">
      {state.stage === 'error'
        ? <AlertTriangle size={17} className="shrink-0 text-rose-300"/>
        : state.stage === 'ready'
          ? <CheckCircle2 size={17} className="shrink-0 text-emerald-300"/>
          : <RefreshCw size={17} className={`shrink-0 text-cyan-200 ${busy ? 'animate-spin' : ''}`}/>}
      <span className="min-w-0">Atualização disponível — versão {state.versionName}</span>
    </div>
    <p role="status" aria-live="polite" className="mt-1 text-xs leading-relaxed text-slate-300">
      {body}
    </p>
    {(state.stage === 'downloading' || state.stage === 'verifying') && (
      <div className="mt-2">
        <div role="progressbar" aria-label="Progresso do download da atualização"
          aria-valuemin={0} aria-valuemax={100}
          {...(percent === null ? {} : { 'aria-valuenow': percent })}
          className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
          {percent === null
            ? <div className="h-full w-1/3 animate-pulse rounded-full bg-cyan-400"/>
            : <div className="h-full rounded-full bg-cyan-400 transition-[width] duration-300"
                style={{ width: `${percent}%` }}/>}
        </div>
        {percent === null && (
          <p className="mt-1 text-[11px] text-slate-400">
            {formatAndroidUpdateBytes(state.downloadedBytes)} baixados
          </p>
        )}
      </div>
    )}
    {state.changelog && state.stage !== 'downloading' && (
      <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-400">{state.changelog}</p>
    )}
    {state.stage === 'error' && (
      <p role="alert" className="mt-2 break-words text-xs font-semibold leading-relaxed text-rose-200 [overflow-wrap:anywhere]">
        {friendlyAndroidUpdateError(state.errorCode)}
      </p>
    )}
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button type="button" disabled={busy} onClick={() => { void act(); }}
        className="inline-flex min-h-12 min-w-0 max-w-full flex-wrap items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-center text-sm font-semibold text-white disabled:opacity-60">
        {busy
          ? <RefreshCw size={16} className="animate-spin"/>
          : <Download size={16}/>}
        {buttonLabel}
      </button>
    </div>
  </section>;
};
