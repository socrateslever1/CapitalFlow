import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = readFileSync('components/system/AndroidNativeUpdateNotice.tsx', 'utf8');
const shell = readFileSync('layout/AppShell.tsx', 'utf8');

test('native Android checks the official signed release against its installed versionCode', () => {
  assert(source.includes("import { App } from '@capacitor/app'"));
  assert(source.includes('App.getInfo()'));
  assert(source.includes('Number(info.build)'));
  assert(source.includes('versionCode <= installedCode'));
  assert(source.includes('Capacitor.isNativePlatform()'));
  assert(source.includes("Capacitor.getPlatform() === 'android'"));
  assert(source.includes('RELEASE_API'));
  assert(source.includes('asset.name') || source.includes("item.name === 'CapitalFlow-Android.apk'"));
});
test('APK update can only use the canonical GitHub signed release asset', () => {
  assert(source.includes("link.protocol !== 'https:'"));
  assert(source.includes("link.hostname !== 'github.com'"));
  assert(source.includes('link.pathname !== RELEASE_ASSET_PATH'));
  assert(source.includes("registerPlugin<InAppInstaller>('CapitalFlowApkInstaller')"));
  assert(source.includes('await apkInstaller.downloadAndInstall({'));
  assert(source.includes('certificateSha256: state.certificateSha256'));
  assert(source.includes('parseAndroidUpdateManifest'));
  assert(source.includes('Sem manifesto completo não baixa nada'));
  assert(!source.includes('target="_blank"'),'native update must never launch external browser');
  assert(!source.includes('href={update.downloadUrl}'),'native update must not navigate to GitHub');
  const native = readFileSync('native/android/CapitalFlowApkInstallerPlugin.java','utf8');
  const nativeShellScript = readFileSync('scripts/android/apply-native-shell.py','utf8');
  assert(native.includes('verifyPackageAndCertificate'));
  assert(!native.includes('downloadChecksum'), 'checksum solto foi substituído pelo manifesto completo');
  assert(native.includes('parseManifest'));
  assert(native.includes('CERTIFICATE_SHA256'));
  assert(native.includes('installedCertificateSha256'));
  assert(native.includes('android-update.json'));
  assert(native.includes('MessageDigest.isEqual'));
  assert(native.includes('PackageInstaller.SessionParams'));
  assert(native.includes('installer.createSession(params)'));
  assert(native.includes('session.openWrite('));
  assert(native.includes('session.commit(pending.getIntentSender())'));
  assert(native.includes('PendingIntent.FLAG_MUTABLE'));
  assert(!native.includes('Intent.ACTION_VIEW'));
  assert(native.includes('consumeInstallStatus'));
  assert(readFileSync('native/android/CapitalFlowInstallStatusReceiver.java','utf8').includes('STATUS_PENDING_USER_ACTION'));
  assert(!native.includes('FLAG_GRANT_READ_URI_PERMISSION'));
  assert(native.includes('params.setRequireUserAction('));
  assert(native.includes('USER_ACTION_NOT_REQUIRED'));
  assert(nativeShellScript.includes('android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION'));
  assert(native.includes('ACTION_MANAGE_UNKNOWN_APP_SOURCES'));
  assert(nativeShellScript.includes('CapitalFlowApkInstallerPlugin.java'));
  assert(nativeShellScript.includes('android.permission.REQUEST_INSTALL_PACKAGES'));
  assert(nativeShellScript.includes('capitalflow_apk_file_paths.xml'));
  assert(nativeShellScript.includes('CapitalFlowInstallStatusReceiver.java'));
  assert(nativeShellScript.includes('android:exported="false"'));
  assert(source.includes('apkInstaller.getUpdateState()'));
  assert(!source.includes('consumeInstallStatus'), 'estado de erro não pode ser consumido/apagado');
  assert(source.includes("state.stage === 'error'"));
  assert(readFileSync('native/android/MainActivity.java','utf8').includes('registerPlugin(CapitalFlowApkInstallerPlugin.class)'));

  assert(source.includes('App.addListener(\'resume\''));
  assert(!shell.includes('<AndroidNativeUpdateNotice />'), 'native update must not cover screens');
  const header = readFileSync('layout/HeaderBar.tsx', 'utf8');
  assert(header.includes('<AndroidNativeUpdateNotice placement="notifications" />'));
});

test('Android update never leaks technical exceptions or network internals to the user', () => {
  const native = readFileSync('native/android/CapitalFlowApkInstallerPlugin.java', 'utf8');
  const receiver = readFileSync('native/android/CapitalFlowInstallStatusReceiver.java','utf8');
  const messages = readFileSync('utils/androidUpdateMessages.ts','utf8');
  assert(source.includes('friendlyAndroidUpdateError(state.errorCode)'));
  assert(source.includes('errorCodeOf(error)'));
  assert(source.includes('/^[A-Z_]{3,40}$/'), 'só código allowlisted vira mensagem');
  assert(!source.includes('error instanceof Error ? error.message'));
  assert(!source.includes('status.message ||'));
  assert(!native.includes('private static String safeError('));
  assert(!native.includes('"Falha na atualização: " +'));
  assert(!receiver.includes('reason = reason + " Detalhe técnico: "'));
  assert(!receiver.includes('error.getClass().getSimpleName()'));
  assert(messages.includes('Não foi possível baixar a atualização'));
  assert(!messages.includes('return error.message'));
});

test('native installer retries interrupted transfers and rechecks the downloaded file', () => {
  const native = readFileSync('native/android/CapitalFlowApkInstallerPlugin.java', 'utf8');
  assert(native.includes('MAX_DOWNLOAD_ATTEMPTS = 3'));
  assert(native.includes('downloadWithRetries('));
  assert(native.includes('getContentLengthLong()'));
  assert(native.includes('count != expectedLength'));
  assert(native.includes('actual.equals(checksum)'));
  assert(native.includes('verifyPackageAndCertificate(context, temp)'));
  assert(native.includes('MessageDigest.isEqual'));
  assert(native.includes('temp.delete()'));
});

test('mobile notification panel stays within screen and lets long messages scroll', () => {
  const header = readFileSync('layout/HeaderBar.tsx','utf8');
  // Portalling escapes the sticky header backdrop, which is a CSS containing block.
  assert(header.includes("import { createPortal } from 'react-dom'"));
  // Framer Motion deve receber os elementos animados dentro do portal,
  // nunca o portal diretamente (React.isValidElement(portal) é false).
  assert.match(header, /createPortal\(\s*<AnimatePresence[^>]*>\s*\{showNotifications\s*&&\s*renderNotificationList\(true\)\}\s*<\/AnimatePresence>\s*,\s*document\.body\s*\)/);
  assert(header.includes('mobileNotificationPanelRef'));
  assert(header.includes('mobileNotificationPanelRef.current?.contains(event.target as Node)'));
  assert(header.includes('bottom-[calc('));
  assert(header.includes('touch-pan-y'));
  assert(header.includes('overflow-y-auto'));
  const nativeNotice = readFileSync('components/system/AndroidNativeUpdateNotice.tsx','utf8');
  assert(nativeNotice.includes('break-words'));
  assert(nativeNotice.includes('aria-live="polite"'));
});

 test('release discovery is bounded, shared and has a first-party endpoint', () => {
  assert.match(source,/let releaseRequest: Promise<void> \| null/);
  assert.match(source,/if \(releaseRequest\) return releaseRequest/);
  assert.match(source,/AbortController/);
  assert.match(source,/\/api\/android\/version/);
  const endpoint = readFileSync('functions/api/android/version.ts','utf8');
  assert.match(endpoint,/CapitalFlow-Android.apk.sha256/);
  assert.match(endpoint,/Cache-Control.*no-store/);
  const smoke = readFileSync('.github/workflows/android-device-smoke.yml','utf8');
  assert.match(smoke,/CapitalFlow-Android-signed/);
  assert.match(smoke,/workflow_run.head_sha/);
  const script = readFileSync('scripts/android/device-smoke.sh','utf8');
  assert.match(script,/adb install -r/);
  assert.match(script,/adb shell am start/);
});

test('bell warns on detection before download, with progress and persistent error', () => {
  const native = readFileSync('native/android/CapitalFlowApkInstallerPlugin.java', 'utf8');
  const job = readFileSync('native/android/CapitalFlowUpdateJob.java', 'utf8');
  const shellScript = readFileSync('scripts/android/apply-native-shell.py', 'utf8');
  assert.match(source, /apkInstaller\.prepareUpdate\(/);
  assert.match(source, /prepared\.stage === 'READY' && prepared\.versionCode === state\.versionCode/);
  // Sino/entrada publicados na detecção, antes de chamar o download.
  const publishAt = source.indexOf('publishSharedUpdateState(detected)');
  const downloadAt = source.indexOf('await startDownload(detected)');
  assert(publishAt > 0 && downloadAt > publishAt, 'detecção publica antes do download');
  assert.match(source, /Atualização disponível — versão/);
  assert.match(source, /role="progressbar"/);
  assert.match(source, /Tentar de novo/);
  assert.match(source, /Pronta para instalar/);
  assert.match(source, /ANDROID_UPDATE_STATE_KEY/);
  assert.match(source, /updateStateChanged/);
  assert.match(source, /min-h-12/);
  const stateUtil = readFileSync('utils/androidUpdateState.ts', 'utf8');
  assert.match(stateUtil, /shouldAutoDownloadAndroidUpdate/);
  assert.match(stateUtil, /mergeDetectedAndroidUpdate/);
  assert.doesNotMatch(source, /Verificar atualizações|checkNow/);
  assert.match(native, /private static final AtomicBoolean downloading/);
  assert.match(native, /expectedHash\.equals\(fileDigest\(verified\)\)/);
  assert.match(native, /code != expectedVersion/);
  assert.match(native, /notifyReady\(context, manifest\)/);
  assert.match(native, /notifyDetected\(context, manifest\)/);
  assert.match(native, /recordDetected\(context, manifest\)/);
  assert.match(native, /getUpdateState/);
  assert.match(native, /updateStateChanged/);
  assert.match(native, /onProgress\(count, expectedSize, false\)/);
  assert.match(native, /recordError\(context, manifest/);
  const checkBody = native.slice(native.indexOf('static boolean checkPublishedUpdate'),
    native.indexOf('public void prepareUpdate'));
  assert(checkBody.indexOf('recordDetected') < checkBody.indexOf('prepareVerified'),
    'job grava detecção antes de baixar');
  assert.match(checkBody, /if \(!"detected"\.equals\(stage\)\) return true/,
    'erro anterior não reinicia em silêncio');
  assert.match(job, /setPeriodic\(15 \* 60 \* 1000L\)/);
  assert.match(shellScript, /android.permission.BIND_JOB_SERVICE/);
  const prepare = native.slice(native.indexOf('public void prepareUpdate'), native.indexOf('public void downloadAndInstall'));
  assert.doesNotMatch(prepare, /stageAndCommit/);
  const install = native.slice(native.indexOf('public void downloadAndInstall'), native.indexOf('private void stageAndCommit'));
  assert.match(install, /call\.reject\("BUSY"\)/);
  assert.doesNotMatch(install, /Já existe uma atualização sendo baixada/);
  assert.match(native, /PUBLIC_VERSION_ENDPOINT/);
  assert.match(shellScript, /resolve_public_app_origin/);
  assert.match(shellScript, /VITE_PUBLIC_APP_ORIGIN/);
  const smokeScript = readFileSync('scripts/android/device-smoke.sh', 'utf8');
  assert.doesNotMatch(smokeScript, /dumpsys activity activities\s*\|/, 'avoid SIGPIPE under set -o pipefail');
  assert.match(smokeScript, /dumpsys activity activities > \/tmp\/cf-activities\.log/);
  assert.match(smokeScript, /chromium:E/);
  assert.match(smokeScript, /\/tmp\/cf-webview\.log/);
  assert.match(native, /versionedReleaseUrl\(/);
  assert.match(native, /AssetNotFoundException/);
  assert.match(native, /CapitalFlow-Android-" \+ versionCode \+ "\.apk/);
  const smokeWorkflow = readFileSync('.github/workflows/android-device-smoke.yml', 'utf8');
  assert.match(smokeWorkflow, /\/api\/android\/version/);
  assert.match(smokeWorkflow, /\/api\/android\/apk/);
});

test('apply-native-shell rejects Java-injection, loopback and malformed VITE_PUBLIC_APP_ORIGIN payloads', () => {
  const pyCode = [
    'import importlib.util',
    'spec = importlib.util.spec_from_file_location("apply_native_shell", "scripts/android/apply-native-shell.py")',
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'default = "https://capflow.pages.dev"',
    'assert mod.resolve_public_app_origin("") == default',
    'assert mod.resolve_public_app_origin("https://APP.CAPITALFLOW.COM/") == "https://app.capitalflow.com"',
    'assert mod.resolve_public_app_origin("https://capflow.pages.dev:443") == default',
    'assert mod.resolve_public_app_origin("https://app.capitalflow.com:8443") == "https://app.capitalflow.com:8443"',
    'for bad in [',
    '    \'https://a.com";System.exit(1);"\',',
    '    "https://a.com\\\\n\\\\u0022",',
    '    "https://a.com;params=1",',
    '    "https://a.com:notaport",',
    '    "https://a.com:99999",',
    '    "https://sub.localhost",',
    '    "https://127.0.0.2",',
    '    "https://10.0.0.1",',
    '    "http://app.capitalflow.com",',
    '    "https://user:pass@app.capitalflow.com",',
    '    "https://app.capitalflow.com/path",',
    '    "https://app.capitalflow.com?a=1",',
    '    "https://app.capitalflow.com#frag",',
    ']:',
    '    assert mod.resolve_public_app_origin(bad) == default, f"accepted unsafe origin: {bad!r}"',
  ].join('\n');
  const pythonBin = ['python3', 'python'].find(bin => {
    const probe = spawnSync(bin, ['--version'], { encoding: 'utf8' });
    return !probe.error && probe.status === 0;
  });
  assert.ok(pythonBin, 'Python interpreter is required to validate apply-native-shell.py');
  const result = spawnSync(pythonBin, ['-B', '-c', pyCode], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout || String(result.error));
});
