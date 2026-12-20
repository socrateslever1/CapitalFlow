/**
 * Read-only public release discovery.
 *
 * Primary source is the complete signed release manifest asset
 * (android-update.json) served from the GitHub CDN — no GitHub API rate
 * limit (the previous API-only lookup returned 503 in production when the
 * shared egress IP was throttled). It is validated against the pinned
 * public identity before anything is relayed. Fallbacks, in order: the
 * static CapitalFlow-Android-release.json manifest, then the GitHub API.
 * The response keeps the legacy `body`/`assets` fields so already
 * installed builds keep discovering updates. The native installer still
 * revalidates APK hash, package, versionCode and certificate.
 */
const MANIFEST_URL = 'https://github.com/socrateslever1/CapitalFlow/releases/download/android-signed-beta/android-update.json';
const MANIFEST = 'https://github.com/socrateslever1/CapitalFlow/releases/download/android-signed-beta/CapitalFlow-Android-release.json';
const API = 'https://api.github.com/repos/socrateslever1/CapitalFlow/releases/tags/android-signed-beta';
const APK = 'https://github.com/socrateslever1/CapitalFlow/releases/download/android-signed-beta/CapitalFlow-Android.apk';
const APPLICATION_ID = 'com.socrateslever.capitalflow';
const CHANNEL = 'android-signed-beta';
const CERTIFICATE_SHA256 = 'd878990798ba77e325ac3385b571fa24fa589eed358cada6705ab8ab5363ae5d';
const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' };
const HEX64 = /^[a-f\d]{64}$/i;
const UPSTREAM_TIMEOUT_MS = 8_000;

type Manifest = {
  applicationId: string; channel: string; versionName: string; versionCode: number;
  url: string; size: number; sha256: string; certificateSha256: string;
  commit: string; publishedAt: string; changelog: string;
};
type ValidRelease = { code: number; commit: string; sha256?: string };

function validManifest(payload: unknown): Manifest | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const m = payload as Record<string, unknown>;
  const manifest: Manifest = {
    applicationId: String(m.applicationId || ''),
    channel: String(m.channel || ''),
    versionName: String(m.versionName || ''),
    versionCode: Number(m.versionCode),
    url: String(m.url || ''),
    size: Number(m.size),
    sha256: String(m.sha256 || '').toLowerCase(),
    certificateSha256: String(m.certificateSha256 || '').toLowerCase(),
    commit: String(m.commit || '').toLowerCase(),
    publishedAt: String(m.publishedAt || ''),
    changelog: typeof m.changelog === 'string' ? m.changelog.trim() : '',
  };
  if (manifest.applicationId !== APPLICATION_ID || manifest.channel !== CHANNEL) return null;
  if (manifest.certificateSha256 !== CERTIFICATE_SHA256) return null;
  if (!Number.isSafeInteger(manifest.versionCode) || manifest.versionCode < 100001) return null;
  if (manifest.versionName !== `1.0.${manifest.versionCode - 100000}`) return null;
  if (manifest.url !== APK) return null;
  if (!Number.isSafeInteger(manifest.size) || manifest.size < 100000 || manifest.size > 150 * 1024 * 1024) return null;
  if (!HEX64.test(manifest.sha256) || !/^[a-f\d]{40}$/.test(manifest.commit)) return null;
  if (!manifest.publishedAt || Number.isNaN(Date.parse(manifest.publishedAt))) return null;
  if (!manifest.changelog || manifest.changelog.length > 2000) return null;
  return manifest;
}

function isTrustedUrl(rawUrl: string, allowHost: (host: string) => boolean): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && allowHost(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function isManifestHost(host: string): boolean {
  return host === 'github.com' || host.endsWith('.githubusercontent.com');
}

function isGitHubApiHost(host: string): boolean {
  return host === 'api.github.com';
}

function parseReleaseManifest(payload: unknown): ValidRelease | null {
  if (!payload || typeof payload !== 'object') return null;
  const data = payload as { versionCode?: unknown; commit?: unknown; sha256?: unknown; packageName?: unknown; apkUrl?: unknown };
  if (typeof data.versionCode !== 'number' || !Number.isSafeInteger(data.versionCode) || data.versionCode < 1) return null;
  if (typeof data.commit !== 'string' || !/^[0-9a-f]{40}$/.test(data.commit)) return null;
  if (typeof data.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(data.sha256)) return null;
  if (data.packageName !== APPLICATION_ID || data.apkUrl !== APK) return null;
  return { code: data.versionCode, commit: data.commit, sha256: data.sha256 };
}

function parseGitHubApiRelease(payload: unknown): ValidRelease | null {
  if (!payload || typeof payload !== 'object') return null;
  const release = payload as { body?: string; draft?: boolean; assets?: Array<{ name: string; browser_download_url: string; state?: string; size?: number }> };
  const version = /versionCode:\s*(\d+)/.exec(release.body || '');
  const commit = /Origem: commit ([0-9a-f]{40})/.exec(release.body || '');
  const asset = release.assets?.find(a => a.name === 'CapitalFlow-Android.apk' && a.browser_download_url === APK && a.state === 'uploaded' && Number(a.size) > 0);
  const checksum = release.assets?.find(a => a.name === 'CapitalFlow-Android.apk.sha256' && a.state === 'uploaded');
  const code = Number(version?.[1]);
  if (release.draft || !Number.isSafeInteger(code) || code < 1 || !commit || !asset || !checksum) return null;
  return { code, commit: commit[1] };
}

async function fetchJsonWithTimeout(
  url: string,
  accept: string,
  redirect: RequestRedirect,
  allowHost: (host: string) => boolean,
): Promise<{ status: number; data: unknown }> {
  const requestUrl = new URL(url);
  requestUrl.searchParams.set('_cf_check', String(Date.now()));
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const upstream = await fetch(requestUrl.toString(), {
      headers: {
        Accept: accept,
        'User-Agent': 'CapitalFlow-release-check',
        'Cache-Control': 'no-cache',
      },
      signal: timeout.signal,
      redirect,
    });
    if (!isTrustedUrl(upstream.url || '', allowHost)) {
      await upstream.body?.cancel();
      throw new Error('untrusted redirect');
    }
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return { status: upstream.status, data: null };
    }
    return { status: upstream.status, data: await upstream.json() };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchApkSize(): Promise<number | null> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const upstream = await fetch(APK, {
      method: 'HEAD',
      headers: { 'User-Agent': 'CapitalFlow-release-check', 'Cache-Control': 'no-cache' },
      signal: timeout.signal,
      redirect: 'follow',
    });
    if (!isTrustedUrl(upstream.url || '', isManifestHost) || !upstream.ok) return null;
    const size = Number(upstream.headers.get('content-length'));
    return Number.isSafeInteger(size) && size >= 100000 && size <= 150 * 1024 * 1024 ? size : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const onRequestGet = async (): Promise<Response> => {
  try {
    // Manifesto completo (android-update.json) e manifesto estático da
    // release (CapitalFlow-Android-release.json, publicado pelo workflow a
    // cada APK) são consultados juntos: vence o versionCode maior. Sem
    // isso, um android-update.json defasado escondia a release nova e o
    // smoke de distribuição falhava mesmo com APK publicado.
    let fullManifest: Manifest | null = null;
    try {
      const fullRes = await fetchJsonWithTimeout(MANIFEST_URL, 'application/json', 'follow', isManifestHost);
      if (fullRes.status === 200) fullManifest = validManifest(fullRes.data);
    } catch (error) {
      if (error instanceof Error && error.message === 'untrusted redirect') throw error;
    }
    let staticRelease: ValidRelease | null = null;
    try {
      const manifestRes = await fetchJsonWithTimeout(MANIFEST, 'application/json', 'follow', isManifestHost);
      if (manifestRes.status === 200) staticRelease = parseReleaseManifest(manifestRes.data);
    } catch (error) {
      if (error instanceof Error && error.message === 'untrusted redirect') throw error;
    }
    if (staticRelease && (!fullManifest || staticRelease.code > fullManifest.versionCode)) {
      if (fullManifest && staticRelease.sha256) {
        // Release nova ainda sem manifesto completo: monta o manifesto a
        // partir do estático validado + identidade pinada; o instalador
        // nativo revalida hash, pacote, versão e certificado do arquivo.
        const size = await fetchApkSize();
        if (size) {
          const manifest: Manifest = {
            applicationId: APPLICATION_ID,
            channel: CHANNEL,
            versionName: `1.0.${staticRelease.code - 100000}`,
            versionCode: staticRelease.code,
            url: APK,
            size,
            sha256: staticRelease.sha256,
            certificateSha256: CERTIFICATE_SHA256,
            commit: staticRelease.commit,
            publishedAt: new Date().toISOString(),
            changelog: 'Atualização do CapitalFlow Android.',
          };
          return new Response(JSON.stringify({
            ...manifest,
            body: 'versionCode: ' + manifest.versionCode,
            assets: [{ name: 'CapitalFlow-Android.apk', browser_download_url: APK }],
          }), { headers: HEADERS });
        }
      }
      return new Response(JSON.stringify({
        body: 'versionCode: ' + staticRelease.code,
        commit: staticRelease.commit,
        assets: [{ name: 'CapitalFlow-Android.apk', browser_download_url: APK }],
      }), { headers: HEADERS });
    }
    if (fullManifest) {
      return new Response(JSON.stringify({
        ...fullManifest,
        body: 'versionCode: ' + fullManifest.versionCode,
        assets: [{ name: 'CapitalFlow-Android.apk', browser_download_url: APK }],
      }), { headers: HEADERS });
    }
    // Último recurso: API do GitHub.
    const apiRes = await fetchJsonWithTimeout(API, 'application/vnd.github+json', 'error', isGitHubApiHost);
    if (apiRes.status !== 200) throw new Error('upstream');
    const parsed = parseGitHubApiRelease(apiRes.data);
    if (!parsed) throw new Error('invalid release');
    return new Response(JSON.stringify({
      body: 'versionCode: ' + parsed.code,
      commit: parsed.commit,
      assets: [{ name: 'CapitalFlow-Android.apk', browser_download_url: APK }],
    }), { headers: HEADERS });
  } catch {
    return new Response(JSON.stringify({ error: 'Versão temporariamente indisponível.' }), { status: 503, headers: HEADERS });
  }
};
