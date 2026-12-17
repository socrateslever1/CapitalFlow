/** Read-only public release discovery. The native installer still verifies the APK, checksum and certificate. */
const API = 'https://api.github.com/repos/socrateslever1/CapitalFlow/releases/tags/android-signed-beta';
const APK = 'https://github.com/socrateslever1/CapitalFlow/releases/download/android-signed-beta/CapitalFlow-Android.apk';
const MANIFEST = 'https://github.com/socrateslever1/CapitalFlow/releases/download/android-signed-beta/CapitalFlow-Android-release.json';
const PACKAGE = 'com.socrateslever.capitalflow';
const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' };
const UPSTREAM_TIMEOUT_MS = 8_000;

type ValidRelease = { code: number; commit: string };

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
  if (data.packageName !== PACKAGE || data.apkUrl !== APK) return null;
  return { code: data.versionCode, commit: data.commit };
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

export const onRequestGet = async (): Promise<Response> => {
  try {
    // Preferir o manifesto estatico publicado na release (CDN GitHub sem rate limit de 60 req/h da REST API).
    try {
      const manifestRes = await fetchJsonWithTimeout(MANIFEST, 'application/json', 'follow', isManifestHost);
      if (manifestRes.status === 200) {
        const parsed = parseReleaseManifest(manifestRes.data);
        if (parsed) {
          return new Response(JSON.stringify({
            body: 'versionCode: ' + parsed.code,
            commit: parsed.commit,
            assets: [{ name: 'CapitalFlow-Android.apk', browser_download_url: APK }],
          }), { headers: HEADERS });
        }
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'untrusted redirect') throw error;
    }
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
