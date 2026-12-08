import { Capacitor } from '@capacitor/core';
import type { NativeReminder } from '../features/notifications/domain/nativeReminderPlan';
import { localDiagnostics } from './localDiagnostics';

const CHANNEL_ID = 'capitalflow-vencimentos';
const SOURCE = 'capitalflow-vencimentos';
let activeProfile: string | null = null;
let generation = 0;
let tail: Promise<unknown> = Promise.resolve();

const available = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
  && Capacitor.isPluginAvailable('LocalNotifications');
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = tail.then(task, task);
  tail = result.catch(() => undefined);
  return result;
}
function managed(extra: unknown): boolean {
  const source = (extra as { source?: string } | null)?.source;
  return source === SOURCE || source === 'capitalflow-acao';
}
async function clearOld(profile: string | null) {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const belongsToOther = (extra: unknown) => managed(extra) &&
    (!profile || (extra as { profileId?: string }).profileId !== profile);
  const pending = (await LocalNotifications.getPending()).notifications.filter(n => belongsToOther(n.extra));
  if (pending.length) await LocalNotifications.cancel({ notifications: pending.map(n => ({ id: n.id })) });
  const delivered = (await LocalNotifications.getDeliveredNotifications()).notifications.filter(n => belongsToOther(n.data?.extra ?? n.data ?? n.extra));
  if (delivered.length) await LocalNotifications.removeDeliveredNotifications({ notifications: delivered });
}
export const nativeRemindersService = {
  isAvailable: available,
  setProfile(profile: string | null): Promise<void> {
    if (!available()) return Promise.resolve();
    if (activeProfile === profile && profile !== null) return Promise.resolve();
    activeProfile = profile;
    ++generation;
    return enqueue(() => clearOld(profile)).catch(error => {
      localDiagnostics.record('interface', error);
    });
  },
  sync(plan: NativeReminder[], profileId: string): Promise<number> {
    if (!available() || !profileId || profileId !== activeProfile) return Promise.resolve(0);
    const expected = generation;
    return enqueue(async () => {
      if (expected !== generation || activeProfile !== profileId) return 0;
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      let permission = await LocalNotifications.checkPermissions();
      if (permission.display === 'prompt' || permission.display === 'prompt-with-rationale') permission = await LocalNotifications.requestPermissions();
      if (permission.display !== 'granted' || expected !== generation) return 0;
      await LocalNotifications.createChannel({
        id: CHANNEL_ID, name: 'Avisos de vencimento', description: 'Faturas e compromissos financeiros.',
        importance: 4, visibility: -1,
      });
      await clearOld(profileId);
      const now = Date.now();
      const notifications = plan.map(item => ({ item, at: new Date(item.at + '-04:00') }))
        .filter(({ at }) => Number.isFinite(at.getTime()) && at.getTime() > now + 60_000)
        .map(({ item, at }) => ({
          id: item.id, title: item.title, body: item.body, channelId: CHANNEL_ID,
          schedule: { at, allowWhileIdle: true },
          extra: { source: SOURCE, url: item.url, profileId, eventKey: item.eventKey },
        }));
      const existing = (await LocalNotifications.getPending()).notifications;
      const old = existing.filter(n => (n.extra as { source?: string } | undefined)?.source === SOURCE);
      const desired = new Map(notifications.map(n => [n.id, n]));
      const obsolete = old.filter(n => !desired.has(n.id));
      if (expected !== generation) return 0;
      if (obsolete.length) await LocalNotifications.cancel({ notifications: obsolete.map(n => ({ id: n.id })) });
      // A paid/removed cycle can also leave an already displayed alert in the tray.
      const validEvents = new Set(plan.map(item => item.eventKey).filter(Boolean));
      const delivered = (await LocalNotifications.getDeliveredNotifications()).notifications.filter(n => {
        const extra = (n.data?.extra ?? n.data ?? n.extra) as { source?: string; profileId?: string; eventKey?: string } | undefined;
        return managed(extra) && extra?.profileId === profileId && !!extra.eventKey &&
          (extra.eventKey.startsWith('wallet:') || extra.eventKey.startsWith('billing:')) && !validEvents.has(extra.eventKey);
      });
      if (expected === generation && delivered.length) await LocalNotifications.removeDeliveredNotifications({ notifications: delivered });
      if (expected !== generation) return 0;
      // Stable IDs replace the same event; never clear all valid reminders before scheduling.
      if (notifications.length) await LocalNotifications.schedule({ notifications });
      if (expected !== generation) await clearOld(activeProfile);
      return notifications.length;
    });
  },
  dismissEvent(profileId: string, eventKey: string): Promise<void> {
    if (!available() || !profileId || !eventKey) return Promise.resolve();
    return enqueue(async () => {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const matches = (extra: unknown) => {
        const item = extra as { profileId?: string; eventKey?: string } | null;
        return managed(extra) && item?.profileId === profileId && item.eventKey === eventKey;
      };
      const pending = (await LocalNotifications.getPending()).notifications.filter(n => matches(n.extra));
      if (pending.length) await LocalNotifications.cancel({ notifications: pending.map(n => ({ id: n.id })) });
      const delivered = (await LocalNotifications.getDeliveredNotifications()).notifications.filter(n => matches(n.data?.extra ?? n.data ?? n.extra));
      if (delivered.length) await LocalNotifications.removeDeliveredNotifications({ notifications: delivered });
    }).catch(error => localDiagnostics.record('interface', error));
  },
};
