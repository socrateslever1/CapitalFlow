/**
 * O modo demonstração vale só para a aba em que foi aberto. Antes a marca ficava para sempre no navegador (localStorage):
 * quem clicou em "Modo demonstração" uma vez voltava a cair na demonstração em toda visita, sem passar pela tela de login.
 */
export const DEMO_PROFILE_ID = 'DEMO';
const DEMO_TAB_FLAG = 'cm_demo_active';

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const safe = <T,>(action: () => T, fallback: T): T => { try { return action(); } catch { return fallback; } };

export function startDemoSession(local: StorageLike = localStorage, tab: StorageLike = sessionStorage): void {
  safe(() => tab.setItem(DEMO_TAB_FLAG, '1'), undefined);
  local.setItem('cm_session', JSON.stringify({ profileId: DEMO_PROFILE_ID, ts: Date.now() }));
}

export const isDemoTabActive = (tab: StorageLike = sessionStorage): boolean => safe(() => tab.getItem(DEMO_TAB_FLAG) === '1', false);

/** Uma demonstração sobrando de outra visita é descartada; as sessões reais seguem intactas. */
export function dropStaleDemoSession(local: StorageLike = localStorage, tab: StorageLike = sessionStorage): boolean {
  const profileId = safe(() => JSON.parse(local.getItem('cm_session') || 'null')?.profileId, null);
  if (profileId !== DEMO_PROFILE_ID || isDemoTabActive(tab)) return false;
  safe(() => local.removeItem('cm_session'), undefined);
  return true;
}

export const endDemoTab = (tab: StorageLike = sessionStorage): void => safe(() => tab.removeItem(DEMO_TAB_FLAG), undefined);
