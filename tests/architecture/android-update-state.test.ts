import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANDROID_CERTIFICATE_SHA256 } from '../../utils/androidUpdateManifest';
import {
  androidUpdateProgressPercent, androidUpdateRetryAction,
  detectedAndroidUpdateState, downloadingAndroidUpdateState,
  errorAndroidUpdateState, formatAndroidUpdateBytes,
  mergeDetectedAndroidUpdate, parsePersistedAndroidUpdateState,
  progressAndroidUpdateState, readyAndroidUpdateState,
  shouldAutoDownloadAndroidUpdate,
} from '../../utils/androidUpdateState';

const complete = {
  versionCode: 101124, versionName: '1.0.1124', size: 11_121_136,
  sha256: 'a'.repeat(64), certificateSha256: ANDROID_CERTIFICATE_SHA256,
  changelog: 'Correção fictícia.',
};
const legacy = {
  ...complete, size: 0, sha256: '', certificateSha256: '', changelog: '',
};

test('detecção acende o estado antes de qualquer download', () => {
  const state = detectedAndroidUpdateState(complete, 1000);
  assert.equal(state.stage, 'detected');
  assert.equal(state.downloadedBytes, 0);
  assert.equal(state.totalBytes, complete.size);
  assert.equal(shouldAutoDownloadAndroidUpdate(state), true);
  const semManifesto = detectedAndroidUpdateState(legacy, 1000);
  assert.equal(semManifesto.stage, 'detected', 'versão descoberta já é visível');
  assert.equal(shouldAutoDownloadAndroidUpdate(semManifesto), false, 'sem manifesto não baixa');
  assert.equal(androidUpdateRetryAction(semManifesto), 'check');
});

test('progresso é real em % e bytes, indeterminado sem total', () => {
  const downloading = downloadingAndroidUpdateState(
    detectedAndroidUpdateState(complete, 1000), 2000);
  assert.equal(androidUpdateProgressPercent(downloading), 0);
  const half = progressAndroidUpdateState(
    downloading, Math.floor(complete.size / 2), complete.size, false, 3000);
  assert.equal(half.stage, 'downloading');
  assert.equal(androidUpdateProgressPercent(half), 50);
  assert.equal(formatAndroidUpdateBytes(half.downloadedBytes), '5,3 MB');
  assert.equal(formatAndroidUpdateBytes(complete.size), '10,6 MB');
  const full = progressAndroidUpdateState(half, complete.size, complete.size, false, 4000);
  assert.equal(androidUpdateProgressPercent(full), 99, '100% só depois de verificar');
  const verifying = progressAndroidUpdateState(full, complete.size, complete.size, true, 5000);
  assert.equal(verifying.stage, 'verifying');
  assert.equal(androidUpdateProgressPercent(verifying), 100);
  const unknown = progressAndroidUpdateState(
    detectedAndroidUpdateState(legacy, 1000), 1234, 0, false, 2000);
  assert.equal(androidUpdateProgressPercent(unknown), null);
});

test('erro persiste, nova checagem não apaga e retry volta ao download', () => {
  const downloading = downloadingAndroidUpdateState(
    detectedAndroidUpdateState(complete, 1000), 2000);
  const failed = errorAndroidUpdateState(downloading, 'CONNECTION', 'download', 3000);
  assert.equal(failed.stage, 'error');
  assert.equal(failed.errorCode, 'CONNECTION');
  assert.equal(shouldAutoDownloadAndroidUpdate(failed), false, 'erro não reinicia sozinho');
  assert.equal(androidUpdateRetryAction(failed), 'download');
  // Nova checagem da mesma versão preserva o erro visível.
  const rechecked = mergeDetectedAndroidUpdate(failed, complete, 4000);
  assert.equal(rechecked.stage, 'error');
  assert.equal(rechecked.errorCode, 'CONNECTION');
  // Descoberta legada da mesma versão também não apaga.
  assert.equal(mergeDetectedAndroidUpdate(failed, legacy, 5000).stage, 'error');
  // Versão ainda mais nova substitui o erro antigo.
  const newer = mergeDetectedAndroidUpdate(failed, {
    ...complete, versionCode: 101125, versionName: '1.0.1125',
  }, 6000);
  assert.equal(newer.stage, 'detected');
  assert.equal(newer.versionCode, 101125);
  // Persistência: sair e reabrir restaura o mesmo erro.
  const restored = parsePersistedAndroidUpdateState(JSON.stringify(failed));
  assert.deepEqual(restored, failed);
});

test('pronta para instalar sobrevive a checagem e erro de instalação tenta instalar', () => {
  const ready = readyAndroidUpdateState(
    detectedAndroidUpdateState(complete, 1000), 2000);
  assert.equal(ready.stage, 'ready');
  assert.equal(ready.verified, true);
  assert.equal(androidUpdateProgressPercent(ready), 100);
  assert.equal(mergeDetectedAndroidUpdate(ready, complete, 3000).stage, 'ready');
  assert.equal(mergeDetectedAndroidUpdate(ready, legacy, 3000).stage, 'ready');
  const installFailed = errorAndroidUpdateState(ready, 'INSTALLATION_STORAGE', 'install', 4000);
  assert.equal(installFailed.verified, true, 'APK verificado não se perde no erro');
  assert.equal(androidUpdateRetryAction(installFailed), 'install');
  const restored = parsePersistedAndroidUpdateState(JSON.stringify(ready));
  assert.equal(restored?.stage, 'ready');
});

test('estado persistido inválido ou adulterado é recusado', () => {
  for (const raw of [
    null, '', 'não-json', {}, [],
    { versionCode: 101124, stage: 'sumiu' },
    { versionCode: 12, stage: 'detected' },
    { versionCode: 101124, versionName: '9.9.9', stage: 'detected' },
  ]) {
    assert.equal(parsePersistedAndroidUpdateState(raw), null);
  }
  const tampered = parsePersistedAndroidUpdateState({
    ...detectedAndroidUpdateState(complete, 1000),
    sha256: 'z'.repeat(64), certificateSha256: 'b'.repeat(64),
    downloadedBytes: 999_999_999, errorCode: 'erro técnico vazado',
  });
  assert.equal(tampered?.sha256, '');
  assert.equal(tampered?.certificateSha256, '');
  assert.equal(tampered?.downloadedBytes, complete.size, 'progresso nunca passa do total');
  assert.equal(tampered?.errorCode, '');
});
