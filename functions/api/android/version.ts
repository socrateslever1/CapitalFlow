/** Read-only public release discovery. The native installer still verifies the APK, checksum and certificate. */
const API = 'https://api.github.com/repos/socrateslever1/CapitalFlow/releases/tags/android-signed-beta';
const APK = 'https://github.com/socrateslever1/CapitalFlow/releases/download/android-signed-beta/CapitalFlow-Android.apk';
const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' };
export const onRequestGet = async (): Promise<Response> => {
  try {
    const requestUrl = new URL(API);
    requestUrl.searchParams.set('_cf_check', String(Date.now()));
    const upstream = await fetch(requestUrl.toString(), { cache: 'no-store', headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'CapitalFlow-release-check' }, signal: AbortSignal.timeout(8000), redirect: 'error' });
    if (!upstream.ok) throw new Error('upstream');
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
