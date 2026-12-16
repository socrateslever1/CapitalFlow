import { MODULE_KEYS, type ModuleKey, type ModulePreferenceKey, type WalletAvailability } from './moduleRegistry';
import { translateServerMessage } from '../../i18n';

const CACHE_STORAGE_KEY = 'cm_module_installations_cache_v1';
const VALID_PREFERENCE_KEYS = new Set<string>([...MODULE_KEYS, 'reports', 'intelligence']);
const VALID_WALLET_AVAILABILITY = new Set<WalletAvailability>(['available', 'denied', 'unknown']);

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface CachedModuleInstallations {
  userId: string;
  installed: Set<ModulePreferenceKey>;
  walletAvailability: WalletAvailability;
}

const getDefaultStorage = (): StorageLike | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

export const formatModuleInstallationError = (cause: unknown): string => {
  const raw = String((cause as any)?.message || cause || '');
  const normalized = raw.toLowerCase();
  if (
    normalized.includes('/auth/v1/token')
    || normalized.includes('/rest/v1/')
    || normalized.includes('failed to fetch')
    || normalized.includes('fetch failed')
    || normalized.includes('network')
    || normalized.includes('load failed')
    || normalized.includes('timeout')
    || normalized.includes('timed out')
    || normalized.includes('connection')
  ) {
    return 'Sem conexão com o servidor. Verifique sua internet; seus módulos verificados foram preservados.';
  }
  if (
    normalized.includes('refresh token not found')
    || normalized.includes('invalid refresh token')
    || normalized.includes('jwt expired')
    || normalized.includes('invalid jwt')
  ) {
    return 'Sua sessão expirou. Entre novamente para gerenciar seus módulos.';
  }
  return raw.trim() ? translateServerMessage(raw) : 'Não foi possível carregar os módulos.';
};

export const readStoredAuthUserId = (storage: StorageLike | null = getDefaultStorage()): string | null => {
  if (!storage) return null;
  try {
    const raw = storage.getItem('cm_supabase_auth');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const id = parsed?.user?.id ?? parsed?.currentSession?.user?.id;
    return typeof id === 'string' && id.trim() ? id.trim() : null;
  } catch {
    return null;
  }
};

export const readCachedModuleInstallations = (
  userId: string | null | undefined,
  storage: StorageLike | null = getDefaultStorage(),
): CachedModuleInstallations | null => {
  if (!userId || !storage) return null;
  try {
    const raw = storage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.userId !== userId || !Array.isArray(parsed.installed)) return null;
    const installed = new Set<ModulePreferenceKey>(
      parsed.installed.filter((key: unknown): key is ModulePreferenceKey => typeof key === 'string' && VALID_PREFERENCE_KEYS.has(key)),
    );
    const walletAvailability: WalletAvailability = VALID_WALLET_AVAILABILITY.has(parsed.walletAvailability)
      ? parsed.walletAvailability
      : 'unknown';
    return { userId, installed, walletAvailability };
  } catch {
    return null;
  }
};

export const writeCachedModuleInstallations = (
  userId: string,
  state: { installed: Iterable<ModulePreferenceKey | ModuleKey>; walletAvailability: WalletAvailability },
  storage: StorageLike | null = getDefaultStorage(),
): void => {
  if (!userId || !storage) return;
  try {
    const installed = Array.from(state.installed).filter((key) => VALID_PREFERENCE_KEYS.has(key));
    const walletAvailability: WalletAvailability = VALID_WALLET_AVAILABILITY.has(state.walletAvailability)
      ? state.walletAvailability
      : 'unknown';
    storage.setItem(CACHE_STORAGE_KEY, JSON.stringify({
      userId,
      installed,
      walletAvailability,
      ts: Date.now(),
    }));
  } catch {
    // Cache local é opcional.
  }
};

export const clearCachedModuleInstallations = (storage: StorageLike | null = getDefaultStorage()): void => {
  if (!storage) return;
  try {
    storage.removeItem(CACHE_STORAGE_KEY);
  } catch {
    // Cache local é opcional.
  }
};
