import { supabase } from '../../lib/supabase';
import { walletRepository } from '../wallet/services/walletRepository';
import { MODULE_KEYS, type ModuleKey, type ModulePreferenceKey, type WalletAvailability } from './moduleRegistry';

const withTimeout = async <T>(request: Promise<T>, message: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), 15_000);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

type InstallationRow = { module_key: ModulePreferenceKey; installed: boolean };

export interface ModuleInstallationAdapter {
  getUser(): Promise<{ id: string } | null>;
  list(userId: string): Promise<InstallationRow[]>;
  upsert(row: { user_id: string; module_key: ModuleKey; installed: boolean; updated_at: string }): Promise<void>;
  walletAccess(userId: string): Promise<{ active: boolean }>;
}

export function createModuleInstallationsService(adapter: ModuleInstallationAdapter) {
  const requireUser = async () => {
    const user = await withTimeout(adapter.getUser(), 'A verificação da sessão demorou demais. Confira sua conexão e tente novamente.');
    if (!user?.id) throw new Error('Sessão não encontrada. Entre novamente para gerenciar módulos.');
    return user;
  };

  return {
    async listOwnModuleInstallations(): Promise<{ userId: string; installed: Set<ModulePreferenceKey>; walletAvailability: WalletAvailability }> {
      const user = await requireUser();
      const rows = await adapter.list(user.id);
      let walletAvailability: WalletAvailability = 'unknown';
      try {
        walletAvailability = (await withTimeout(adapter.walletAccess(user.id), 'A verificação da Carteira demorou demais.')).active ? 'available' : 'denied';
      } catch {
        // Installation preference can still load; wallet install remains fail-closed until access is verified.
      }
      const currentUser = await requireUser();
      if (currentUser.id !== user.id) throw new Error('A sessão mudou durante o carregamento dos módulos.');
      return {
        userId: user.id,
        installed: new Set(rows.filter(row => row.installed && (MODULE_KEYS.includes(row.module_key as ModuleKey) || row.module_key === 'reports' || row.module_key === 'intelligence')).map(row => row.module_key)),
        walletAvailability,
      };
    },
    async setOwnModuleInstalled(key: ModuleKey, installed: boolean): Promise<{ userId: string }> {
      if (!MODULE_KEYS.includes(key)) throw new Error('Módulo inválido.');
      const user = await requireUser();
      if (key === 'wallet' && installed) {
        const access = await withTimeout(adapter.walletAccess(user.id), 'A verificação da Carteira demorou demais. Confira sua conexão e tente novamente.');
        if (!access.active) throw new Error('Acesso não liberado para instalar Minha Carteira.');
      }
      await adapter.upsert({ user_id: user.id, module_key: key, installed, updated_at: new Date().toISOString() });
      const currentUser = await requireUser();
      if (currentUser.id !== user.id) throw new Error('A sessão mudou durante a atualização do módulo.');
      return { userId: user.id };
    },
  };
}

const defaultAdapter: ModuleInstallationAdapter = {
  async getUser() {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    return data.user ? { id: data.user.id } : null;
  },
  async list(userId) {
    const timeout = AbortSignal.timeout(15_000);
    const { data, error } = await (supabase as any)
      .from('user_module_installations')
      .select('module_key,installed')
      .eq('user_id', userId)
      .abortSignal(timeout);
    if (error) {
      if (timeout.aborted) {
        throw new Error('Não foi possível carregar seus módulos a tempo. Confira sua conexão e tente novamente.');
      }
      throw error;
    }
    return (data ?? []) as InstallationRow[];
  },
  async upsert(row) {
    const timeout = AbortSignal.timeout(15_000);
    const { error } = await (supabase as any)
      .from('user_module_installations')
      .upsert(row, { onConflict: 'user_id,module_key' })
      .abortSignal(timeout);
    if (error) {
      if (timeout.aborted) {
        throw new Error('A atualização dos módulos demorou demais. Confira sua conexão e tente novamente.');
      }
      throw error;
    }
  },
  walletAccess: userId => walletRepository.getAccess(userId),
};

export const moduleInstallationsService = createModuleInstallationsService(defaultAdapter);
