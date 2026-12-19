/**
 * Contrato do manifesto de atualização Android (android-update.json),
 * publicado junto do APK assinado na release oficial. O instalador
 * nativo revalida tudo de novo (hash, pacote, versão e certificado do
 * arquivo baixado); esta validação impede baixar pacote incompatível.
 */
export const ANDROID_APPLICATION_ID = 'com.socrateslever.capitalflow';
export const ANDROID_UPDATE_CHANNEL = 'android-signed-beta';
/** Certificado público permanente do APK oficial (vai dentro de todo APK). */
export const ANDROID_CERTIFICATE_SHA256 =
  'd878990798ba77e325ac3385b571fa24fa589eed358cada6705ab8ab5363ae5d';
export const ANDROID_APK_URL =
  'https://github.com/socrateslever1/CapitalFlow/releases/download/android-signed-beta/CapitalFlow-Android.apk';
export const ANDROID_MANIFEST_URL =
  'https://github.com/socrateslever1/CapitalFlow/releases/download/android-signed-beta/android-update.json';

export interface AndroidUpdateManifest {
  applicationId: string;
  channel: string;
  versionName: string;
  versionCode: number;
  url: string;
  size: number;
  sha256: string;
  certificateSha256: string;
  commit: string;
  publishedAt: string;
  changelog: string;
}

const HEX64 = /^[a-f\d]{64}$/i;

/** Retorna o manifesto somente se estiver completo e consistente. */
export function parseAndroidUpdateManifest(payload: unknown): AndroidUpdateManifest | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const m = payload as Record<string, unknown>;
  const manifest: AndroidUpdateManifest = {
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
  if (manifest.applicationId !== ANDROID_APPLICATION_ID) return null;
  if (manifest.channel !== ANDROID_UPDATE_CHANNEL) return null;
  if (manifest.certificateSha256 !== ANDROID_CERTIFICATE_SHA256) return null;
  if (!Number.isSafeInteger(manifest.versionCode) || manifest.versionCode < 100001) return null;
  if (manifest.versionName !== `1.0.${manifest.versionCode - 100000}`) return null;
  if (manifest.url !== ANDROID_APK_URL) return null;
  if (!Number.isSafeInteger(manifest.size) || manifest.size < 100000 || manifest.size > 150 * 1024 * 1024) return null;
  if (!HEX64.test(manifest.sha256)) return null;
  if (!/^[a-f\d]{40}$/.test(manifest.commit)) return null;
  if (!manifest.publishedAt || Number.isNaN(Date.parse(manifest.publishedAt))) return null;
  if (!manifest.changelog || manifest.changelog.length > 2000) return null;
  return manifest;
}
