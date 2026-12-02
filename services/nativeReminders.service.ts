import { Capacitor } from '@capacitor/core';
import type { NativeReminder } from '../features/notifications/domain/nativeReminderPlan';

/**
 * Avisos de vencimento no APK. O push de navegador não chega dentro do app Android,
 * então os avisos com data conhecida são agendados no próprio celular, num canal próprio
 * ("Avisos de vencimento"), separado do canal de atalhos de lançamento.
 */
const CHANNEL_ID = 'capitalflow-vencimentos';
const SOURCE = 'capitalflow-vencimentos';

export const nativeRemindersService = {
  isAvailable(): boolean {
    return Capacitor.isNativePlatform()
      && Capacitor.getPlatform() === 'android'
      && Capacitor.isPluginAvailable('LocalNotifications');
  },

  /** Substitui a agenda anterior pela nova. Devolve quantos avisos ficaram agendados. */
  async sync(plan: NativeReminder[]): Promise<number> {
    if (!this.isAvailable()) return 0;
    const { LocalNotifications } = await import('@capacitor/local-notifications');

    let permission = await LocalNotifications.checkPermissions();
    if (permission.display === 'prompt' || permission.display === 'prompt-with-rationale') {
      permission = await LocalNotifications.requestPermissions();
    }
    if (permission.display !== 'granted') return 0;

    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: 'Avisos de vencimento',
      description: 'Faturas que fecham ou vencem e contratos que vencem no dia.',
      importance: 4,
      visibility: 0,
    });

    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter(item => (item.extra as { source?: string } | undefined)?.source === SOURCE);
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map(item => ({ id: item.id })) });

    const now = Date.now();
    const notifications = plan
      .map(item => ({ item, at: new Date(item.at) }))
      .filter(({ at }) => Number.isFinite(at.getTime()) && at.getTime() > now + 60_000)
      .map(({ item, at }) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        channelId: CHANNEL_ID,
        // Acorda o aparelho em repouso (Doze) para o aviso sair na hora.
        schedule: { at, allowWhileIdle: true },
        extra: { source: SOURCE, url: item.url },
      }));
    if (notifications.length) await LocalNotifications.schedule({ notifications });
    return notifications.length;
  },
};
