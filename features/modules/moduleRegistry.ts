import type { AppTab } from '../../types';

export type ModuleKey = 'legal' | 'simulator' | 'wallet' | 'chat';
export type ModulePreferenceKey = ModuleKey | 'reports' | 'intelligence';
export type WalletAvailability = 'available' | 'denied' | 'unknown';

export interface ModuleDefinition {
  key: ModuleKey;
  label: string;
  description: string;
  tab: AppTab;
  icon: 'legal' | 'simulator' | 'wallet' | 'assistant';
}

export const MODULE_REGISTRY: readonly ModuleDefinition[] = [
  { key: 'legal', label: 'Jurídico', description: 'Documentos, acordos e recursos jurídicos dos contratos.', tab: 'LEGAL', icon: 'legal' },
  { key: 'simulator', label: 'Simulador', description: 'Simule condições de empréstimo antes de criar um contrato.', tab: 'SIMULATOR', icon: 'simulator' },
  { key: 'wallet', label: 'Minha Carteira', description: 'Organize contas, cartões, despesas e compromissos pessoais.', tab: 'MY_WALLET', icon: 'wallet' },
  { key: 'chat', label: 'Chat', description: 'Converse com a equipe de atendimento do CapitalFlow.', tab: 'SUPPORT', icon: 'assistant' },
] as const;

export const MODULE_KEYS = MODULE_REGISTRY.map(({ key }) => key);
export const OPTIONAL_TAB_MODULE: Partial<Record<AppTab, ModuleKey>> = {
  LEGAL: 'legal',
  LEGAL_DOCUMENT_EDITOR: 'legal',
  SIMULATOR: 'simulator',
  MY_WALLET: 'wallet',
  SUPPORT: 'chat',
};

export const LEGACY_TAB_MODULE: Partial<Record<AppTab, 'reports' | 'intelligence'>> = {
  REPORTS: 'reports',
  FLOW: 'intelligence',
};
