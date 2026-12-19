
import React from 'react';
import { NavHub } from './NavHub';
import { UserProfile, AppTab } from '../types';
import { type ModuleKey, type ModulePreferenceKey, type WalletAvailability } from '../features/modules/moduleRegistry';

interface NavHubControllerProps {
  ui: any;
  setActiveTab: (tab: any) => void;
  activeUser: UserProfile | null;
  hubOrder: AppTab[];
  installed: Set<ModulePreferenceKey>;
  loadingModules: boolean;
  pendingKeys: Set<ModuleKey>;
  walletAvailability: WalletAvailability;
  moduleError?: string | null;
  onRefreshModules?: () => void;
  installModule: (key: ModuleKey) => Promise<void>;
  uninstallModule: (key: ModuleKey) => Promise<void>;
  onOpenStore: () => void;
  showToast: (message: string, type: 'success' | 'error') => void;
  activeTab: AppTab;
}

export const NavHubController: React.FC<NavHubControllerProps> = ({ ui, setActiveTab, activeUser, hubOrder, installed, loadingModules, pendingKeys, walletAvailability, moduleError, onRefreshModules, installModule, uninstallModule, onOpenStore, showToast, activeTab }) => {
  const handleNavNavigate = (tab: string, modal?: string) => {
      ui.setShowNavHub(false);
      if (modal) {
          setActiveTab(modal as any);
      } else {
          setActiveTab(tab as any);
      }
  };

  const runModuleAction = async (key: ModuleKey, install: boolean) => {
    try {
      await (install ? installModule(key) : uninstallModule(key));
      showToast(install ? 'Módulo instalado.' : 'Módulo desinstalado. Seus dados foram preservados.', 'success');
      const moduleTab: Partial<Record<ModuleKey, AppTab[]>> = { legal: ['LEGAL', 'LEGAL_DOCUMENT_EDITOR'], simulator: ['SIMULATOR'], wallet: ['MY_WALLET'], chat: ['SUPPORT'] };
      if (!install && moduleTab[key]?.includes(activeTab)) setActiveTab('MODULE_STORE');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Não foi possível atualizar o módulo.', 'error');
    }
  };

  if (!ui.showNavHub || ui.activeModal?.type === 'SUPPORT_CHAT') return null;

  return (
    <NavHub
        onClose={() => ui.setShowNavHub(false)}
        onNavigate={handleNavNavigate}
        userLevel={activeUser?.accessLevel || 'VIEWER'}
        hubOrder={hubOrder}
        installed={installed}
        loadingModules={loadingModules}
        pendingKeys={pendingKeys}
        walletAvailability={walletAvailability}
        moduleError={moduleError}
        onRefreshModules={onRefreshModules}
        onInstall={key => runModuleAction(key, true)}
        onUninstall={key => runModuleAction(key, false)}
        onOpenStore={() => { onOpenStore(); ui.setShowNavHub(false); }}
    />
  );
};
