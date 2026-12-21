import type { AppTab } from '../types';

/**
 * Barra padrão enxugada (21/12/2026): Jurídico e Simulador saem da navegação
 * padrão — Jurídico continua acessível pelo menu e o Simulador pelo Novo
 * Contrato (e pelo menu). Preferências salvas com essas abas são filtradas na
 * leitura, sem apagar dados nem documentos.
 */
export const DEFAULT_MOBILE_NAV: readonly AppTab[] = Object.freeze([
  'DASHBOARD', 'DOSSIER', 'CLIENTS',
  'SOURCES', 'MY_WALLET', 'SUPPORT',
]);

/** Abas fora da navegação padrão (área avançada/menu), nunca apagadas. */
export const ADVANCED_TABS: readonly AppTab[] = Object.freeze(['LEGAL', 'SIMULATOR']);

const VALID_TABS = new Set<AppTab>([
  'DASHBOARD', 'DOSSIER', 'CLIENTS', 'LEGAL', 'SOURCES', 'PROFILE',
  'CONTRACT_DETAILS', 'SIMULATOR',
  'LEGAL_DOCUMENT_EDITOR', 'SUPPORT',
  'MY_WALLET', 'PLATFORM_ADMIN',
]);

/** Abas removidas em ordens salvas antigas migram para a tela real equivalente. */
export const LEGACY_TAB_ALIASES: Record<string, AppTab> = {
  SETTINGS: 'PROFILE',
  EXTRATO: 'DOSSIER',
  MODULE_STORE: 'DASHBOARD',
  REPORTS: 'DOSSIER',
  FLOW: 'DOSSIER',
};

export function resolveLegacyTab(tab: string): AppTab | null {
  if (VALID_TABS.has(tab as AppTab)) return tab as AppTab;
  return LEGACY_TAB_ALIASES[tab] ?? null;
}

export function normalizeMenuOrder(value: unknown, fallback: readonly AppTab[]): AppTab[] {
  const items = Array.isArray(value) && value.length ? value : fallback;
  const seen = new Set<AppTab>();
  const out: AppTab[] = [];
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const tab = resolveLegacyTab(item);
    if (!tab) continue;
    if (seen.has(tab)) continue;
    seen.add(tab);
    out.push(tab);
  }
  return out.length ? out : [...fallback];
}

export function normalizeDesktopNavOrder(value: unknown, fallback: readonly AppTab[]): AppTab[] {
  const order = normalizeMenuOrder(value, fallback)
    .filter(tab => !ADVANCED_TABS.includes(tab));
  const seen = new Set(order);
  for (const tab of fallback) if (!seen.has(tab) && !ADVANCED_TABS.includes(tab)) order.push(tab);
  return order;
}

export function normalizeMobileNavOrder(value: unknown): AppTab[] {
  const allowed = new Set(DEFAULT_MOBILE_NAV);
  const seen = new Set<AppTab>();
  const items: AppTab[] = [];
  if (Array.isArray(value)) for (const candidate of value) {
    if (!allowed.has(candidate as AppTab) || seen.has(candidate as AppTab)) continue;
    seen.add(candidate as AppTab);
    items.push(candidate as AppTab);
  }
  for (const tab of DEFAULT_MOBILE_NAV) if (!seen.has(tab)) items.push(tab);
  return items;
}

export function moveTabInOrder(order: readonly AppTab[], selected: AppTab, target: AppTab): AppTab[] {
  const current = [...order];
  if (selected === target || !current.includes(selected) || !current.includes(target)) return current;
  const next = current.filter(tab => tab !== selected);
  const targetIndex = next.indexOf(target);
  next.splice(targetIndex, 0, selected);
  return next;
}

export function moveMobileTab(order: readonly AppTab[], selected: AppTab, target: AppTab): AppTab[] {
  return moveTabInOrder(normalizeMobileNavOrder(order), selected, target);
}

export type StoredNavigation = {
  nav?: AppTab[];
  hub?: AppTab[];
  mobile?: AppTab[];
  pendingDesktop?: boolean;
  pendingMobile?: boolean;
};

const key = (profileId: string) => 'capitalflow:ui-navigation:v2:' + profileId;
export function readStoredNavigation(profileId: string): StoredNavigation | null {
  if (!profileId) return null;
  try {
    const raw = localStorage.getItem(key(profileId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const value = parsed as Record<string, unknown>;
    return {
      nav: Array.isArray(value.nav) ? normalizeMenuOrder(value.nav, []) : undefined,
      hub: Array.isArray(value.hub) ? normalizeMenuOrder(value.hub, []) : undefined,
      mobile: Array.isArray(value.mobile) ? normalizeMobileNavOrder(value.mobile) : undefined,
      pendingDesktop: value.pendingDesktop === true,
      pendingMobile: value.pendingMobile === true,
    };
  } catch {
    return null; // Storage may be disabled; do not break app navigation.
  }
}
export function writeStoredNavigation(profileId: string, data: StoredNavigation): void {
  if (!profileId) return;
  try {
    localStorage.setItem(key(profileId), JSON.stringify({
      nav: data.nav, hub: data.hub, mobile: data.mobile,
      pendingDesktop: data.pendingDesktop === true,
      pendingMobile: data.pendingMobile === true,
    }));
  } catch {
    // Database remains authoritative when local storage is blocked.
  }
}

export function resolveNavigationPreferences(
  profileId: string,
  remote: { ui_nav_order?: unknown; ui_hub_order?: unknown; ui_mobile_nav_order?: unknown },
  defaultNav: readonly AppTab[],
  defaultHub: readonly AppTab[],
): { nav: AppTab[]; hub: AppTab[]; mobile: AppTab[]; pending: StoredNavigation | null } {
  const stored = readStoredNavigation(profileId);
  return {
    nav: normalizeDesktopNavOrder(stored?.pendingDesktop ? stored.nav : remote.ui_nav_order, defaultNav),
    hub: (() => {
      const hub = normalizeMenuOrder(stored?.pendingDesktop ? stored.hub : remote.ui_hub_order, defaultHub)
        .filter(tab => !ADVANCED_TABS.includes(tab));
      return hub.length ? hub : defaultHub.filter(tab => !ADVANCED_TABS.includes(tab));
    })(),
    mobile: normalizeMobileNavOrder(stored?.pendingMobile ? stored.mobile : remote.ui_mobile_nav_order),
    pending: stored,
  };
}
