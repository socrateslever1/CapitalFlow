/** Read-only public release discovery. The native installer still verifies the APK, checksum and certificate. */
const API = 'https://api.github.com/repos/socrateslever1/CapitalFlow/releases/tags/android-signed-beta';
const APK = 'https://github.com/socrateslever1/CapitalFlow/releases/download/android-signed-beta/CapitalFlow-Android.apk';
const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' };
const UPSTREAM_TIMEOUT_MS = 8_000;

export const onRequestGet = async (): Promise<Response> => {
  try {
    const requestUrl = new URL(API);
    requestUrl.searchParams.set('_cf_check', String(Date.now()));
    // Cloudflare Pages Workers rejeitam RequestInit.cache ('no-store') em runtime;
    // usar cache-buster na query e header Cache-Control: no-cache.
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), UPSTREAM_TIMEOUT_MS);
    let upstream: Response;
    try {
      upstream = await fetch(requestUrl.toString(), {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'CapitalFlow-release-check',
          'Cache-Control': 'no-cache',
        },
        signal: timeout.signal,
        redirect: 'error',
      });
    } finally {
      clearTimeout(timer);
    }
    if (!upstream.ok) {
      await upstream.body?.cancel();
      throw new Error('upstream');
    }
    const release = await upstream.json() as { body?: string; draft?: boolean; assets?: Array<{ name: string; browser_download_url: string; state?: string; size?: number }> };
    const version = /versionCode:\s*(\d+)/.exec(release.body || '');
    const commit = /Origem: commit ([0-9a-f]{40})/.exec(release.body || '');
    const asset = release.assets?.find(a => a.name === 'CapitalFlow-Android.apk' && a.browser_download_url === APK && a.state === 'uploaded' && Number(a.size) > 0);
    const checksum = release.assets?.find(a => a.name === 'CapitalFlow-Android.apk.sha256' && a.state === 'uploaded');
    const code = Number(version?.[1]);
    if (release.draft || !Number.isSafeInteger(code) || code < 1 || !commit || !asset || !checksum) throw new Error('invalid release');
    return new Response(JSON.stringify({ body: 'versionCode: ' + code, commit: commit[1], assets: [{ name: asset.name, browser_download_url: APK }] }), { headers: HEADERS });
  } catch {
    return new Response(JSON.stringify({ error: 'Versão temporariamente indisponível.' }), { status: 503, headers: HEADERS });
  }
};
