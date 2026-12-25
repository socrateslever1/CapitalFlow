import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { parsePublishedVersion, isNewPublishedVersion } from '../../utils/appVersion';
import { claimReleaseNotice, releaseNoticeKey, dismissReleaseNotice, isReleaseNoticeDismissed, type NoticeStorage } from '../../utils/releaseNotice';

const read = (file: string) => readFileSync(file, 'utf8');

test('Vite publishes a verifiable marker for every built release', () => {
  assert.ok(existsSync('dist/version.json'), 'Build output missing version.json');
  const payload = JSON.parse(read('dist/version.json'));
  const version = parsePublishedVersion(payload);
  assert.ok(version, 'Malformed version manifest');
  assert.equal(version.buildId, payload.buildId);
  assert.equal(isNewPublishedVersion(payload.buildId, version), false);
  assert.equal(isNewPublishedVersion('old-release-123456', version), true);
  assert.ok(readdirSync('dist/assets').some(name =>
    name.endsWith('.js') && read('dist/assets/' + name).includes(payload.buildId)
  ), 'Published JS bundle must contain the same version ID');
  const config = read('vite.config.ts');
  assert.match(config, /publishedVersionPlugin\(buildId\)/);
  assert.match(config, /__CAPITALFLOW_BUILD_ID__/);
  assert.match(config, /CF_PAGES_COMMIT_SHA/);
});

test('Reject HTML SPA fallbacks, malformed payloads and silent updates', () => {
  for (const input of [
    null, undefined, '', '<html>...', {}, [], { buildId: null },
    { buildId: 'x' }, { version: '123456789012' },
    { buildId: '<script>evil</script>' },
  ]) {
    assert.equal(parsePublishedVersion(input), null);
  }
  assert.equal(isNewPublishedVersion('1234567890', null), false);
  assert.deepEqual(parsePublishedVersion({ buildId: 'build_123456789' }), { buildId: 'build_123456789' });
});

test('Background polling offers a button without forced reloads', () => {
  const banner = read('components/system/AppUpdateBanner.tsx');
  const main = read('main.tsx');
  const sw = read('public/service-worker.js');
  const headers = read('public/_headers');

  assert.doesNotMatch(main, /<AppUpdateBanner\s*\/>/, 'updates must never render as overlays');
  assert.match(banner, /Atualização disponível/);
  assert.match(banner, /Atualizar agora/);
  assert.match(banner, /CHECK_INTERVAL_MS = 60_000/);
  assert.match(banner, /cache: 'no-store'/);
  assert.match(banner, /application\/json/);
  assert.match(banner, /visibilitychange/);
  assert.match(banner, /online/);
  assert.match(banner, /focus/);
  assert.match(banner, /navigator\.onLine/);
  assert.match(banner, /window\.location\.reload\(\)/);
  assert.match(banner, /registration\.waiting\.postMessage\(\{ type: 'SKIP_WAITING' \}\)/);
  assert.match(banner, /dismissReleaseNotice/);
  assert.doesNotMatch(main, /activateWaitingWorker/);
  assert.doesNotMatch(main, /serviceWorker\.addEventListener\('controllerchange'/);
  assert.match(sw, /event\.waitUntil\(cacheAppShell\(\)\)/);
  assert.doesNotMatch(sw, /cacheAppShell\(\)\.then\(\(\) => self\.skipWaiting\(\)\)/);
  assert.match(sw, /event\.data\?\.type === 'SKIP_WAITING'/);
  assert.match(sw, /PUSH_NAVIGATE/);
  assert.match(headers, /\/version\.json\s+Cache-Control: no-store/);
  assert.match(main, /PWA.*Desativado no localhost durante o desenvolvimento/);
});

test('release notices are claimed once for each version and independently for each platform', () => {
  const values = new Map<string, string>();
  const store: NoticeStorage = {
    getItem: key => values.get(key) || null,
    setItem: (key, value) => { values.set(key, value); },
  };
  assert.equal(claimReleaseNotice('web-update', 'release-web-a', store), true);
  assert.equal(claimReleaseNotice('web-update', 'release-web-a', store), false);
  assert.equal(values.get(releaseNoticeKey('web-update')), 'release-web-a');
  assert.equal(claimReleaseNotice('web-update', 'release-web-b', store), true);
  assert.equal(claimReleaseNotice('android-install', 'release-web-b', store), true);
  assert.equal(claimReleaseNotice('android-update', '100245', store), true);
  assert.equal(claimReleaseNotice('android-update', '100245', store), false);
  assert.equal(claimReleaseNotice('android-update', '100246', store), true);
  assert.equal(claimReleaseNotice('web-update', '<script>', store), false);
  assert.equal(claimReleaseNotice('android-update', '', store), false);
});

test('release-specific refusals hide notices until the next release', () => {
  const values = new Map<string, string>();
  const store: NoticeStorage = {
    getItem: key => values.get(key) || null,
    setItem: (key, value) => { values.set(key, value); },
  };
  for (const kind of ['android-install', 'android-update', 'web-update'] as const) {
    assert.equal(isReleaseNoticeDismissed(kind, 'version-200', store), false);
    dismissReleaseNotice(kind, 'version-200', store);
    assert.equal(isReleaseNoticeDismissed(kind, 'version-200', store), true);
    assert.equal(isReleaseNoticeDismissed(kind, 'version-201', store), false);
  }
  assert.equal(isReleaseNoticeDismissed('web-update', 'invalid version', store), false);
});

test('updates only appear inside notification bell and never cover the screen', () => {
  const browser = read('components/system/AndroidApkNotice.tsx');
  const native = read('components/system/AndroidNativeUpdateNotice.tsx');
  const web = read('components/system/AppUpdateBanner.tsx');
  const header = read('layout/HeaderBar.tsx');
  const shell = read('layout/AppShell.tsx');
  const main = read('main.tsx');
  assert(header.includes('<AndroidApkNotice placement="notifications" />'));
  assert(header.includes('<AppUpdateBanner placement="notifications" />'));
  assert(header.includes('<AndroidNativeUpdateNotice placement="notifications" />'));
  assert(!shell.includes('<AndroidApkNotice placement="banner" />'));
  assert(!shell.includes('<AndroidNativeUpdateNotice />'));
  assert(!main.includes('<AppUpdateBanner />'));
  for (const source of [browser, web]) {
    assert.match(source, /dismissReleaseNotice/, 'refusal must persist');
    assert.match(source, /isReleaseNoticeDismissed/, 'dismissed notices stay hidden');
    assert.match(source, /Agora não/, 'refusal action required');
    assert.doesNotMatch(source, /<aside/, 'do not render floating notice');
    assert.doesNotMatch(source, /fixed bottom-/, 'do not render screen overlay');
  }
});


test('public Android version endpoint validates signed-release metadata and fails closed', async () => {
  const { onRequestGet } = await import('../../functions/api/android/version');
  const original = globalThis.fetch;
  const url = 'https://github.com/socrateslever1/CapitalFlow/releases/download/android-signed-beta/CapitalFlow-Android.apk';
  const manifestUrl = 'https://release-assets.githubusercontent.com/capitalflow/CapitalFlow-Android-release.json';
  const fullManifestUrl = 'https://release-assets.githubusercontent.com/capitalflow/android-update.json';
  const apiUrl = 'https://api.github.com/repos/socrateslever1/CapitalFlow/releases/tags/android-signed-beta';
  const withUrl = (response: Response, finalUrl: string) => {
    Object.defineProperty(response, 'url', { value: finalUrl });
    return response;
  };
  const valid = { body: 'Origem: commit ' + 'a'.repeat(40) + '\nversionCode: 100800', draft: false, assets: [
    { name: 'CapitalFlow-Android.apk', browser_download_url: url, state: 'uploaded', size: 123 },
    { name: 'CapitalFlow-Android.apk.sha256', state: 'uploaded' }
  ] };
  const manifest = {
    applicationId: 'com.socrateslever.capitalflow', channel: 'android-signed-beta',
    versionName: '1.0.800', versionCode: 100800, url, size: 10100065,
    sha256: 'b'.repeat(64),
    certificateSha256: 'd878990798ba77e325ac3385b571fa24fa589eed358cada6705ab8ab5363ae5d',
    commit: 'a'.repeat(40), publishedAt: '2026-12-15T03:00:00.000Z',
    changelog: 'Atualização de teste.',
  };
  try {
    globalThis.fetch = async (input: any) => withUrl(new Response(JSON.stringify(
      String(input).includes('android-update.json') ? manifest : valid)), fullManifestUrl);
    const fullResult = await onRequestGet();
    assert.equal(fullResult.status, 200);
    const fullBody = await fullResult.json();
    assert.equal(fullBody.versionCode, 100800);
    assert.equal(fullBody.sha256, manifest.sha256);
    assert.equal(fullBody.body, 'versionCode: 100800');
    globalThis.fetch = async (input) => {
      if (String(input).includes('android-update.json')) {
        return withUrl(new Response('', { status: 404 }), fullManifestUrl);
      }
      if (String(input).includes('CapitalFlow-Android-release.json')) {
        return withUrl(new Response('', { status: 404 }), manifestUrl);
      }
      return withUrl(new Response(JSON.stringify(valid)), apiUrl);
    };
    const result = await onRequestGet();
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.equal((await result.json()).body, 'versionCode: 100800');
    for (const fixture of [
      { ...valid, draft: true }, { ...valid, assets: [valid.assets[0]] },
      { ...valid, assets: [{ ...valid.assets[0], browser_download_url: 'https://invalid.example/apk' }, valid.assets[1]] },
      { ...valid, body: 'versionCode: 0' }
    ]) {
      globalThis.fetch = async (input) => {
        if (String(input).includes('android-update.json')) {
          return withUrl(new Response('', { status: 404 }), fullManifestUrl);
        }
        if (String(input).includes('CapitalFlow-Android-release.json')) {
          return withUrl(new Response('', { status: 404 }), manifestUrl);
        }
        return withUrl(new Response(JSON.stringify(fixture)), apiUrl);
      };
      assert.equal((await onRequestGet()).status, 503);
    }
    globalThis.fetch = async (input) => {
      if (String(input).includes('android-update.json')) {
        return withUrl(new Response('', { status: 404 }), fullManifestUrl);
      }
      if (String(input).includes('CapitalFlow-Android-release.json')) {
        return withUrl(new Response('', { status: 404 }), manifestUrl);
      }
      return withUrl(new Response('', { status: 503 }), apiUrl);
    };
    assert.equal((await onRequestGet()).status, 503);

    // Static release manifest (avoids unauthenticated api.github.com 60 req/h rate limit on Cloudflare).
    const validManifest = {
      versionCode: 101075,
      commit: 'b'.repeat(40),
      sha256: 'c'.repeat(64),
      packageName: 'com.socrateslever.capitalflow',
      apkUrl: url,
    };
    globalThis.fetch = async (input) => {
      if (String(input).includes('android-update.json')) {
        return withUrl(new Response('', { status: 404 }), fullManifestUrl);
      }
      assert.match(String(input), /CapitalFlow-Android-release\.json/);
      return withUrl(new Response(JSON.stringify(validManifest), { status: 200 }), manifestUrl);
    };
    const manifestResult = await onRequestGet();
    assert.equal(manifestResult.status, 200);
    assert.deepEqual(await manifestResult.json(), {
      body: 'versionCode: 101075',
      commit: 'b'.repeat(40),
      assets: [{ name: 'CapitalFlow-Android.apk', browser_download_url: url }],
    });

    // Reject malformed manifest values (boolean/string versionCode, wrong packageName) and fail closed.
    for (const badManifest of [
      { ...validManifest, versionCode: true },
      { ...validManifest, versionCode: '101075' },
      { ...validManifest, packageName: 'com.evil.other' },
      { ...validManifest, sha256: 'not-a-sha' },
    ]) {
      globalThis.fetch = async (input) => {
        if (String(input).includes('android-update.json')) {
          return withUrl(new Response('', { status: 404 }), fullManifestUrl);
        }
        if (String(input).includes('CapitalFlow-Android-release.json')) {
          return withUrl(new Response(JSON.stringify(badManifest), { status: 200 }), manifestUrl);
        }
        return withUrl(new Response('', { status: 403 }), apiUrl);
      };
      assert.equal((await onRequestGet()).status, 503);
    }

    // Reject untrusted redirect host (both 200 and 404) without falling back to API.
    for (const status of [200, 404]) {
      let untrustedCalls = 0;
      globalThis.fetch = async () => {
        untrustedCalls += 1;
        return withUrl(new Response(JSON.stringify(validManifest), { status }), 'https://evil.example/CapitalFlow-Android-release.json');
      };
      assert.equal((await onRequestGet()).status, 503);
      assert.equal(untrustedCalls, 1);
    }

    // Reject empty response URL (fail closed).
    globalThis.fetch = async () => new Response(JSON.stringify(validManifest), { status: 200 });
    assert.equal((await onRequestGet()).status, 503);

    // Fallback to GitHub REST API (https://api.github.com) when static manifest is 404.
    let calls = 0;
    globalThis.fetch = async (input) => {
      calls += 1;
      if (String(input).includes('android-update.json')) {
        return withUrl(new Response('', { status: 404 }), fullManifestUrl);
      }
      if (String(input).includes('CapitalFlow-Android-release.json')) {
        return withUrl(new Response('', { status: 404 }), manifestUrl);
      }
      return withUrl(new Response(JSON.stringify(valid), { status: 200 }), apiUrl);
    };
    const fallbackResult = await onRequestGet();
    assert.equal(fallbackResult.status, 200);
    assert.equal(calls, 3);
    // Manifesto completo defasado nao esconde release nova do manifesto
    // estatico publicado pelo workflow (causa da falha do smoke 19/12).
    globalThis.fetch = async (input, init) => {
      const target = String(input);
      if (target.includes('android-update.json')) {
        return withUrl(new Response(JSON.stringify(manifest), { status: 200 }), fullManifestUrl);
      }
      if (target.includes('CapitalFlow-Android-release.json')) {
        return withUrl(new Response(JSON.stringify({
          versionCode: 100801, commit: 'd'.repeat(40), sha256: 'e'.repeat(64),
          packageName: 'com.socrateslever.capitalflow', apkUrl: url,
        }), { status: 200 }), manifestUrl);
      }
      assert.equal(init?.method, 'HEAD');
      return withUrl(new Response(null, {
        status: 200, headers: { 'content-length': '10104362' },
      }), 'https://release-assets.githubusercontent.com/capitalflow/CapitalFlow-Android.apk');
    };
    const staleResult = await onRequestGet();
    assert.equal(staleResult.status, 200);
    const staleBody = await staleResult.json();
    assert.equal(staleBody.versionCode, 100801);
    assert.equal(staleBody.commit, 'd'.repeat(40));
    assert.equal(staleBody.sha256, 'e'.repeat(64));
    assert.equal(staleBody.size, 10104362);
    assert.equal(staleBody.certificateSha256, manifest.certificateSha256);
  } finally { globalThis.fetch = original; }
});

test('Android discovery checks both official sources, warns before download and prepares automatically without a search control', () => {
  const native = read('components/system/AndroidNativeUpdateNotice.tsx');
  const endpoint = read('functions/api/android/version.ts');
  assert.match(native, /Promise\.allSettled\(\[/);
  assert.match(native, /fetchRelease\(RELEASE_API\)/);
  assert.match(native, /release\.versionCode > best\.versionCode/);
  assert.match(native, /known\.versionCode > latest\.versionCode/);
  assert.doesNotMatch(native, /Verificar atualizações|checkNow|Consultar atualização Android/);
  assert.match(native, /apkInstaller\.prepareUpdate\(\{/);
  assert.match(native, /certificateSha256: state\.certificateSha256/);
  assert(native.indexOf('publishSharedUpdateState(detected)')
    < native.indexOf('await startDownload(detected)'),
    'sino acende na detecção, antes do download');
  assert.match(native, /parseAndroidUpdateManifest/);
  assert.match(native, /ANDROID_MANIFEST_URL/);
  assert.match(native, /prepared\.stage === 'READY'/);
  assert.match(native, /!state\) return null/);
  assert.match(native, /requestUrl\.searchParams\.set\('_cf_check'/);
  assert.doesNotMatch(endpoint, /\bcache\s*:/, 'Cloudflare Pages Workers reject RequestInit.cache at runtime');
  assert.match(endpoint, /CapitalFlow-Android-release\.json/);
  assert.match(endpoint, /'Cache-Control':\s*'no-cache'/);
  assert.match(endpoint, /'Cache-Control':\s*'no-store'/);
  assert.match(endpoint, /_cf_check/);
});

test('APK binary proxy limits timeout to initial headers and streams only valid GitHub HTTPS payloads', async () => {
  const proxySource = read('functions/api/android/apk.ts');
  assert.doesNotMatch(proxySource, /AbortSignal\.timeout\(/, 'streaming APK download must not abort mid-body');
  assert.match(proxySource, /clearTimeout\(timer\)/);
  const { onRequestGet } = await import('../../functions/api/android/apk');
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => {
      const response = new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
        status: 200,
        headers: { 'content-type': 'application/octet-stream', 'content-length': '4' },
      });
      Object.defineProperty(response, 'url', {
        value: 'https://objects.githubusercontent.com/capitalflow/CapitalFlow-Android.apk',
      });
      return response;
    };
    const ok = await onRequestGet();
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('content-type'), 'application/vnd.android.package-archive');
    assert.equal((await ok.arrayBuffer()).byteLength, 4);

    globalThis.fetch = async () => {
      const response = new Response('<html>blocked</html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8', 'content-length': '20' },
      });
      Object.defineProperty(response, 'url', {
        value: 'https://objects.githubusercontent.com/capitalflow/CapitalFlow-Android.apk',
      });
      return response;
    };
    assert.equal((await onRequestGet()).status, 502);

    globalThis.fetch = async () => {
      const response = new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'content-type': 'application/octet-stream', 'content-length': '3' },
      });
      Object.defineProperty(response, 'url', { value: 'https://evil.example/CapitalFlow-Android.apk' });
      return response;
    };
    const badHost = await onRequestGet();
    assert.equal(badHost.status, 502);
    assert.equal(badHost.headers.get('cache-control'), 'no-store');
    assert.match(badHost.headers.get('content-type') || '', /text\/plain/);

    let cancelledOnUpstreamError = false;
    globalThis.fetch = async () => {
      const stream = new ReadableStream<Uint8Array>({
        cancel() { cancelledOnUpstreamError = true; },
      });
      return new Response(stream, { status: 500 });
    };
    assert.equal((await onRequestGet()).status, 502);
    assert.equal(cancelledOnUpstreamError, true);

    globalThis.fetch = async () => {
      const response = new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'content-type': 'application/octet-stream', 'content-length': String(151 * 1024 * 1024) },
      });
      Object.defineProperty(response, 'url', {
        value: 'https://objects.githubusercontent.com/capitalflow/CapitalFlow-Android.apk',
      });
      return response;
    };
    const tooLarge = await onRequestGet();
    assert.equal(tooLarge.status, 502);
    assert.equal(tooLarge.headers.get('cache-control'), 'no-store');

    globalThis.fetch = async () => {
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';
      throw abortError;
    };
    assert.equal((await onRequestGet()).status, 503);
  } finally {
    globalThis.fetch = original;
  }
});
