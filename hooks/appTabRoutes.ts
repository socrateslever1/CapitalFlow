import type { AppTab } from '../types';

/** Rotas públicas da navegação principal, sem incluir detalhes ou rotas de módulos. */
export const APP_TAB_ROUTES: Partial<Record<AppTab, string>> = {
  DASHBOARD: '/painel',
  DOSSIER: '/extrato',
  LEGAL: '/juridico',
  SUPPORT: '/chat',
};

const APP_TABS_BY_PATH = new Map(
  Object.entries(APP_TAB_ROUTES)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([tab, path]) => [path, tab as AppTab]),
);

export const getAppTabRoute = (tab: AppTab): string | null => APP_TAB_ROUTES[tab] ?? null;

export const getAppTabFromPath = (pathname: string): AppTab | null => APP_TABS_BY_PATH.get(pathname) ?? null;

export const isAppTabRoute = (pathname: string): boolean => APP_TABS_BY_PATH.has(pathname);
