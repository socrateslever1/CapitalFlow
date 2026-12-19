import React, { useEffect, useState } from 'react';
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Download, RefreshCw } from 'lucide-react';
import { friendlyAndroidUpdateError } from '../../utils/androidUpdateMessages';
import { getPublicAppOrigin } from '../../utils/publicAppUrl';
import { localDiagnostics } from '../../services/localDiagnostics';
import {
  ANDROID_MANIFEST_URL, parseAndroidUpdateManifest, type AndroidUpdateManifest,
} from '../../utils/androidUpdateManifest';

const RELEASE_API = 'https://api.github.com/repos/socrateslever1/CapitalFlow/releases/tags/android-signed-beta';
const RELEASE_ASSET_PATH = '/socrateslever1/CapitalFlow/releases/download/android-signed-beta/CapitalFlow-Android.apk';

type Update = AndroidUpdateManifest & { downloadUrl: string };
type NativeInstallStatus = { stage: string; message?: string };
type InAppInstaller = {
  prepareUpdate: (options: { versionCode: number; sha256: string; certificateSha256: string; size: number }) => Promise<{ stage: string; versionCode: number }>;
  downloadAndInstall: (options: { versionCode: number; sha256: string; certificateSha256: string; size: number }) => Promise<{ stage: string }>;
  consumeInstallStatus: () => Promise<NativeInstallStatus>;
};
const apkInstaller = registerPlugin<InAppInstaller>('CapitalFlowApkInstaller');

let sharedUpdate: Update | null = null;
const updateSubscribers = new Set<(next: Update | null) => void>();
function publishSharedUpdate(next: Update | null) {
  sharedUpdate = next;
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
    // O download continua bloqueado no nativo até o manifesto completo
    // validar hash/certificado/tamanho — nunca baixa pacote incompatível.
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
function checkRelease(force = false): Promise<void> {
  if (releaseRequest) return releaseRequest;
  if (!navigator.onLine || (!force && Date.now() - lastCheck < 60_000)) return Promise.resolve();
  lastCheck = Date.now();
  const request = (async () => {
    try {
      const info = await App.getInfo();
      const installedCode = Number(info.build);
      if (!Number.isSafeInteger(installedCode) || installedCode < 1) return;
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
      const best = sharedUpdate && sharedUpdate.versionCode > latest.versionCode ? sharedUpdate : latest;
      if (best.versionCode <= installedCode) { publishSharedUpdate(null); return; }
      if (sharedUpdate?.versionCode === best.versionCode && sharedUpdate.sha256 === best.sha256) return;
      if (!best.sha256 || !best.certificateSha256 || !best.size) {
        // Sem manifesto completo não baixa nada; a próxima checagem
        // automática tenta de novo quando a publicação terminar.
        return;
      }
      const prepared = await apkInstaller.prepareUpdate({
        versionCode: best.versionCode, sha256: best.sha256,
        certificateSha256: best.certificateSha256, size: best.size,
      });
      if (prepared.stage === 'READY' && prepared.versionCode === best.versionCode) publishSharedUpdate(best);
    } catch (error) {
      localDiagnostics.record('interface', error);
    }
  })().finally(() => { if (releaseRequest === request) releaseRequest = null; });
  releaseRequest = request;
  return request;
}
export function useAndroidNativeUpdateAvailable(): boolean {
  const [available, setAvailable] = useState<boolean>(() =>
    Boolean(sharedUpdate)
  );
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
    let active = true;
    let resumeListener: { remove: () => Promise<void> } | null = null;
    const syncFromShared = (next: Update | null) => {
      if (active) setAvailable(Boolean(next));
    };
    updateSubscribers.add(syncFromShared);
    syncFromShared(sharedUpdate);
    void checkRelease(true);
    const interval = window.setInterval(() => { void checkRelease(false); }, 60_000);
    void App.addListener('resume', () => { void checkRelease(true); }).then(handle => {
      if (!active) { void handle.remove(); return; }
      resumeListener = handle;
    }).catch(() => undefined);
    const onOnline = () => { void checkRelease(true); };
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      updateSubscribers.delete(syncFromShared);
      window.clearInterval(interval);
      window.removeEventListener('online', onOnline);
      if (resumeListener) void resumeListener.remove();
    };
  }, []);
  return available;
}

/** Native APK update discovery: compare the signed release versionCode with App.getInfo().build. */
export const AndroidNativeUpdateNotice: React.FC<{ placement: 'notifications' }> = () => {
  const [update, setUpdate] = useState<Update | null>(() => sharedUpdate);
  const [installing, setInstalling] = useState(false);
  const [installError, setInstallError] = useState<string|null>(null);
  const [installNotice, setInstallNotice] = useState<string|null>(null);
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
    let active = true;
    let listener: { remove: () => Promise<void> } | null = null;
    let statusTimer: number | undefined;

    const onSharedUpdate = (next: Update | null) => {
      if (!active) return;
      setUpdate(next);
    };
    updateSubscribers.add(onSharedUpdate);
    onSharedUpdate(sharedUpdate);

    const readInstallStatus = async () => {
      try {
        const status = await apkInstaller.consumeInstallStatus();
        if (!active) return;
        if (status.stage === 'ERROR') {
          setInstallError(friendlyAndroidUpdateError(status.message));
          setInstallNotice(null);
        } else if (status.stage === 'AWAITING_CONFIRMATION') {
          setInstallNotice('Confirme a instalação na tela do Android.');
        } else if (status.stage === 'SUCCESS') {
          setInstallError(null);
          setInstallNotice('Atualização instalada. Abra novamente o CapitalFlow.');
          void check();
        }
      } catch {
        // Old builds lack the status method. They still receive the normal update notice.
      }
    };

    const check = () => checkRelease(true);
    void check();
    void readInstallStatus();
    void App.addListener('resume', () => {
      void check();
      void readInstallStatus();
      // Installer results can be delivered after the activity resumes.
      if (statusTimer !== undefined) window.clearTimeout(statusTimer);
      statusTimer = window.setTimeout(() => { if (active) void readInstallStatus(); }, 1500);
    }).then(handle => {
      if (!active) { void handle.remove(); return; }
      listener = handle;
    }).catch(() => {});
    const onOnline = () => { void check(); };
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      updateSubscribers.delete(onSharedUpdate);
      if (statusTimer !== undefined) window.clearTimeout(statusTimer);
      window.removeEventListener('online', onOnline);
      if (listener) void listener.remove();
    };
  }, []);

  const install = async () => {
    if (installing || !update) return;
    setInstalling(true);
    setInstallError(null);
    setInstallNotice(null);
    try {
      // Reuse the prepared APK and revalidate SHA, cert and version before installation.
      // Starting a system session is not proof that Android installed anything.
      await apkInstaller.downloadAndInstall({
        versionCode: update.versionCode, sha256: update.sha256,
        certificateSha256: update.certificateSha256, size: update.size,
      });
      setInstallNotice('O Android vai concluir a atualização. Confirme se for solicitado.');
    } catch (error) {
      setInstallError(friendlyAndroidUpdateError(error));
    } finally {
      setInstalling(false);
    }
  };

  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android' || !update) return null;

  return <section aria-label="Atualização do aplicativo Android"
    className="mx-2 mb-2 min-w-0 max-w-full break-words rounded-xl border border-cyan-500/25 bg-cyan-950/20 p-3 [overflow-wrap:anywhere]">
    <div className="flex items-center gap-2 text-xs font-bold text-cyan-200">
      <RefreshCw size={16}/> Atualização disponível
    </div>
    <p className="mt-1 text-xs leading-relaxed text-slate-300">
      Versão {update.versionName} baixada e verificada. Pronta para instalar sem apagar seus dados.
    </p>
    {update.changelog && <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-400">{update.changelog}</p>}
    {installError && <p role="alert" className="mt-2 break-words text-xs leading-relaxed text-rose-300 [overflow-wrap:anywhere]">{installError}</p>}
    {installNotice && !installError && <p role="status" aria-live="polite" className="mt-2 break-words text-xs leading-relaxed text-cyan-100">{installNotice}</p>}
    <div className="mt-2 flex flex-wrap items-center gap-3">
      <button type="button" disabled={installing} onClick={() => { void install(); }}
        className="inline-flex min-h-10 min-w-0 max-w-full flex-wrap items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-center text-xs font-semibold text-white disabled:opacity-50">
        {installing ? <RefreshCw size={15} className="animate-spin"/> : <Download size={15}/>}
        {installing ? 'Preparando instalação…' : installError ? 'Tentar novamente' : 'Instalar atualização'}
      </button>
    </div>
  </section>;
};
