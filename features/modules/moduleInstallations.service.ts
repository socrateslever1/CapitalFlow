import { supabase } from '../../lib/supabase';
import { walletRepository } from '../wallet/services/walletRepository';
import { MODULE_KEYS, type ModuleKey, type ModulePreferenceKey } from './moduleRegistry';

type InstallationRow = { module_key: ModulePreferenceKey; installed: boolean };

export interface ModuleInstallationAdapter {
  getUser(): Promise<{ id: string } | null>;
  list(userId: string): Promise<InstallationRow[]>;
  upsert(row: { user_id: string; module_key: ModuleKey; installed: boolean; updated_at: string }): Promise<void>;
  walletAccess(userId: string): Promise<{ active: boolean }>;
}

export function createModuleInstallationsService(adapter: ModuleInstallationAdapter) {
  const requireUser = async () => {
    const user = await adapter.getUser();
    if (!user?.id) throw new Error('Sessão não encontrada. Entre novamente para gerenciar módulos.');
    return user;
  };

  return {
    async listOwnModuleInstallations(): Promise<Set<ModulePreferenceKey>> {
      const user = await requireUser();
      const rows = await adapter.list(user.id);
      return new Set(rows.filter(row => row.installed && (MODULE_KEYS.includes(row.module_key as ModuleKey) || row.module_key === 'reports' || row.module_key === 'intelligence')).map(row => row.module_key));
    },
    async setOwnModuleInstalled(key: ModuleKey, installed: boolean): Promise<void> {
      if (!MODULE_KEYS.includes(key)) throw new Error('Módulo inválido.');
      const user = await requireUser();
      if (key === 'wallet' && installed) {
        const access = await adapter.walletAccess(user.id);
        if (!access.active) throw new Error('Not authorized to install Minha Carteira.');
      }
      await adapter.upsert({ user_id: user.id, module_key: key, installed, updated_at: new Date().toISOString() });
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
    const { data, error } = await (supabase as any)
      .from('user_module_installations')
      .select('module_key,installed')
      .eq('user_id', userId);
    if (error) throw error;
    return (data ?? []) as InstallationRow[];
  },
  async upsert(row) {
    const { error } = await (supabase as any)
      .from('user_module_installations')
      .upsert(row, { onConflict: 'user_id,module_key' });
    if (error) throw error;
  },
  walletAccess: userId => walletRepository.getAccess(userId),
};

export const moduleInstallationsService = createModuleInstallationsService(defaultAdapter);
