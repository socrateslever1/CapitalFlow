import {
  ANDROID_CERTIFICATE_SHA256, type AndroidUpdateManifest,
} from './androidUpdateManifest';

/**
 * Estado visível da atualização Android, persistido no aparelho.
 *
 * A regra que este módulo trava: detectar uma versão maior já acende o
 * sino e a entrada de atualização ANTES de qualquer download. Download,
 * verificação e instalação só mudam o estágio do mesmo estado — nunca
 * fazem a atualização sumir. Erro fica gravado até o usuário tocar em
 * "Tentar de novo" (ou uma versão ainda mais nova aparecer); uma nova
 * checagem, sozinha, não apaga erro nem reinicia download em silêncio.
 */
export type AndroidUpdateStage =
  | 'detected'
  | 'downloading'
  | 'verifying'
  | 'ready'
  | 'installing'
  | 'awaiting-confirmation'
  | 'error';

export type AndroidUpdateErrorPhase =
  | 'manifest'
  | 'download'
  | 'verification'
  | 'install'
  | 'permission';

export interface AndroidUpdateState {
  versionCode: number;
  versionName: string;
  /** Tamanho do APK no manifesto; 0 quando só a versão foi descoberta. */
  size: number;
  sha256: string;
  certificateSha256: string;
  changelog: string;
  stage: AndroidUpdateStage;
  downloadedBytes: number;
  totalBytes: number;
  /** Código interno allowlisted (ver androidUpdateMessages); '' sem erro. */
  errorCode: string;
  errorPhase: AndroidUpdateErrorPhase | '';
  /** APK baixado e verificado (SHA + assinatura) pronto para instalar. */
  verified: boolean;
  updatedAt: number;
}

export const ANDROID_UPDATE_STATE_KEY = 'capitalflow:android-update-state:v1';

const STAGES: ReadonlySet<string> = new Set([
  'detected', 'downloading', 'verifying', 'ready',
  'installing', 'awaiting-confirmation', 'error',
]);
const PHASES: ReadonlySet<string> = new Set([
  'manifest', 'download', 'verification', 'install', 'permission',
]);
const HEX64 = /^[a-f\d]{64}$/i;
const MAX_BYTES = 150 * 1024 * 1024;

const clampBytes = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), MAX_BYTES) : 0;
};

/** Manifesto completo o bastante para baixar com verificação. */
export function hasCompleteManifest(
  state: Pick<AndroidUpdateState, 'size' | 'sha256' | 'certificateSha256'>,
): boolean {
  return state.size >= 100_000 && HEX64.test(state.sha256)
    && state.certificateSha256 === ANDROID_CERTIFICATE_SHA256;
}

/** Estado inicial ao detectar versão maior — antes de baixar qualquer byte. */
export function detectedAndroidUpdateState(
  update: Pick<AndroidUpdateManifest, 'versionCode' | 'versionName' | 'size' | 'sha256' | 'certificateSha256' | 'changelog'>,
  now: number,
): AndroidUpdateState {
  return {
    versionCode: update.versionCode,
    versionName: update.versionName,
    size: clampBytes(update.size),
    sha256: HEX64.test(update.sha256 || '') ? update.sha256.toLowerCase() : '',
    certificateSha256: update.certificateSha256 === ANDROID_CERTIFICATE_SHA256
      ? ANDROID_CERTIFICATE_SHA256 : '',
    changelog: typeof update.changelog === 'string' ? update.changelog.slice(0, 2000) : '',
    stage: 'detected',
    downloadedBytes: 0,
    totalBytes: clampBytes(update.size),
    errorCode: '',
    errorPhase: '',
    verified: false,
    updatedAt: now,
  };
}

/**
 * Funde uma nova detecção no estado conhecido sem esconder nada:
 * - versão mais nova substitui (erro antigo não bloqueia versão nova);
 * - mesma versão preserva erro/pronta/instalando e o progresso;
 * - descoberta legada (sem manifesto) nunca apaga manifesto completo.
 */
export function mergeDetectedAndroidUpdate(
  previous: AndroidUpdateState | null,
  update: Pick<AndroidUpdateManifest, 'versionCode' | 'versionName' | 'size' | 'sha256' | 'certificateSha256' | 'changelog'>,
  now: number,
): AndroidUpdateState {
  const detected = detectedAndroidUpdateState(update, now);
  if (!previous || detected.versionCode > previous.versionCode) return detected;
  if (detected.versionCode < previous.versionCode) return previous;
  if (!hasCompleteManifest(detected) && hasCompleteManifest(previous)) return previous;
  if (previous.stage === 'detected') return detected;
  return {
    ...previous,
    size: detected.size || previous.size,
    sha256: detected.sha256 || previous.sha256,
    certificateSha256: detected.certificateSha256 || previous.certificateSha256,
    changelog: detected.changelog || previous.changelog,
    totalBytes: detected.totalBytes || previous.totalBytes,
    updatedAt: now,
  };
}

export function downloadingAndroidUpdateState(
  state: AndroidUpdateState, now: number,
): AndroidUpdateState {
  return {
    ...state, stage: 'downloading', downloadedBytes: 0,
    totalBytes: state.size || state.totalBytes,
    errorCode: '', errorPhase: '', verified: false, updatedAt: now,
  };
}

export function progressAndroidUpdateState(
  state: AndroidUpdateState,
  downloadedBytes: number,
  totalBytes: number,
  verifying: boolean,
  now: number,
): AndroidUpdateState {
  const total = clampBytes(totalBytes) || state.totalBytes;
  const downloaded = total > 0
    ? Math.min(clampBytes(downloadedBytes), total)
    : clampBytes(downloadedBytes);
  return {
    ...state,
    stage: verifying ? 'verifying' : 'downloading',
    downloadedBytes: verifying && total > 0 ? total : downloaded,
    totalBytes: total,
    errorCode: '', errorPhase: '', updatedAt: now,
  };
}

export function readyAndroidUpdateState(
  state: AndroidUpdateState, now: number,
): AndroidUpdateState {
  const total = state.size || state.totalBytes;
  return {
    ...state, stage: 'ready', downloadedBytes: total, totalBytes: total,
    errorCode: '', errorPhase: '', verified: true, updatedAt: now,
  };
}

export function installingAndroidUpdateState(
  state: AndroidUpdateState, now: number,
): AndroidUpdateState {
  return {
    ...state, stage: 'installing', errorCode: '', errorPhase: '', updatedAt: now,
  };
}

/** Erro visível e persistente; verified preserva "pronta" quando já baixou. */
export function errorAndroidUpdateState(
  state: AndroidUpdateState,
  errorCode: string,
  errorPhase: AndroidUpdateErrorPhase,
  now: number,
): AndroidUpdateState {
  return {
    ...state,
    stage: 'error',
    errorCode: /^[A-Z_]{3,40}$/.test(errorCode) ? errorCode : 'INSTALLATION',
    errorPhase,
    verified: state.verified,
    updatedAt: now,
  };
}

/** Download automático só na primeira detecção; erro espera o usuário. */
export function shouldAutoDownloadAndroidUpdate(state: AndroidUpdateState): boolean {
  return state.stage === 'detected' && hasCompleteManifest(state);
}

export type AndroidUpdateRetryAction = 'check' | 'download' | 'install';

export function androidUpdateRetryAction(state: AndroidUpdateState): AndroidUpdateRetryAction {
  if (!hasCompleteManifest(state)) return 'check';
  if (state.verified || state.errorPhase === 'install' || state.errorPhase === 'permission') {
    return 'install';
  }
  return 'download';
}

/** Percentual real; null quando o total é desconhecido (indeterminado). */
export function androidUpdateProgressPercent(state: AndroidUpdateState): number | null {
  if (state.stage === 'ready') return 100;
  if (state.totalBytes <= 0) return null;
  const percent = Math.floor((state.downloadedBytes / state.totalBytes) * 100);
  return Math.max(0, Math.min(state.stage === 'verifying' ? 100 : 99, percent));
}

export function formatAndroidUpdateBytes(bytes: number): string {
  const value = clampBytes(bytes);
  if (value >= 1024 * 1024) {
    return `${(value / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
  }
  if (value >= 1024) return `${Math.round(value / 1024)} KB`;
  return `${value} B`;
}

/** Valida estado persistido (localStorage ou ponte nativa); null se inválido. */
export function parsePersistedAndroidUpdateState(raw: unknown): AndroidUpdateState | null {
  let payload: unknown = raw;
  if (typeof raw === 'string') {
    if (!raw) return null;
    try { payload = JSON.parse(raw); } catch { return null; }
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const m = payload as Record<string, unknown>;
  const versionCode = Number(m.versionCode);
  if (!Number.isSafeInteger(versionCode) || versionCode < 100001) return null;
  const versionName = `1.0.${versionCode - 100000}`;
  if (m.versionName !== undefined && m.versionName !== versionName) return null;
  if (typeof m.stage !== 'string' || !STAGES.has(m.stage)) return null;
  const sha256 = typeof m.sha256 === 'string' && HEX64.test(m.sha256)
    ? m.sha256.toLowerCase() : '';
  const certificateSha256 = m.certificateSha256 === ANDROID_CERTIFICATE_SHA256
    ? ANDROID_CERTIFICATE_SHA256 : '';
  const size = clampBytes(m.size);
  const totalBytes = clampBytes(m.totalBytes) || size;
  const downloadedBytes = totalBytes > 0
    ? Math.min(clampBytes(m.downloadedBytes), totalBytes)
    : clampBytes(m.downloadedBytes);
  const stage = m.stage as AndroidUpdateStage;
  return {
    versionCode,
    versionName,
    size,
    sha256,
    certificateSha256,
    changelog: typeof m.changelog === 'string' ? m.changelog.slice(0, 2000) : '',
    stage,
    downloadedBytes,
    totalBytes,
    errorCode: typeof m.errorCode === 'string' && /^[A-Z_]{3,40}$/.test(m.errorCode)
      ? m.errorCode : '',
    errorPhase: typeof m.errorPhase === 'string' && PHASES.has(m.errorPhase)
      ? m.errorPhase as AndroidUpdateErrorPhase : '',
    verified: m.verified === true || stage === 'ready',
    updatedAt: Number.isFinite(Number(m.updatedAt)) ? Number(m.updatedAt) : 0,
  };
}
