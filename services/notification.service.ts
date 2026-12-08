import { Capacitor } from '@capacitor/core';
import { playNotificationSound } from '../utils/notificationSound';

const NATIVE_CHANNEL_ID = 'capitalflow-vencimentos';

const hasNativeLocalNotifications = (): boolean =>
  typeof window !== 'undefined'
  && Capacitor.isNativePlatform()
  && Capacitor.getPlatform() === 'android'
  && Capacitor.isPluginAvailable('LocalNotifications');

export const notificationService = {
  /**
   * Solicita permissao de notificacao de forma explicita (Web ou APK Android).
   */
  async requestPermission(): Promise<boolean> {
    if (hasNativeLocalNotifications()) {
      try {
        const { LocalNotifications } = await import('@capacitor/local-notifications');
        let permission = await LocalNotifications.checkPermissions();
        if (permission.display === 'prompt' || permission.display === 'prompt-with-rationale') {
          permission = await LocalNotifications.requestPermissions();
        }
        return permission.display === 'granted';
      } catch {
        return false;
      }
    }

    if (typeof window === 'undefined' || !("Notification" in window)) return false;

    if (Notification.permission === "granted") return true;

    if (Notification.permission !== "denied") {
      const permission = await Notification.requestPermission();
      return permission === "granted";
    }
    return false;
  },

  /**
   * Dispara um alerta visual nativo (APK Android via LocalNotifications ou Web/PWA via SW).
   */
  async notify(title: string, body: string, onClick?: () => void, actionUrl?: string, identity?: { profileId: string; eventKey?: string }) {
    const url = actionUrl && /^\/(?!\/)[^\\\r\n]*$/.test(actionUrl) ? actionUrl : '/';
    playNotificationSound();
    let profileId = identity?.profileId;
    if (!profileId) { try { profileId = JSON.parse(localStorage.getItem('cm_session') || 'null')?.profileId; } catch { /* no local session */ } }

    if (hasNativeLocalNotifications()) {
      try {
        const { LocalNotifications } = await import('@capacitor/local-notifications');
        const permission = await LocalNotifications.checkPermissions();
        if (permission.display !== 'granted') return;
        await LocalNotifications.createChannel({
          id: NATIVE_CHANNEL_ID,
          name: 'Avisos de vencimento',
          description: 'Faturas que fecham ou vencem e contratos que vencem no dia.',
          importance: 4,
          visibility: 0,
        });
        if (!profileId || profileId === 'DEMO') return;
        if (identity?.eventKey) {
          const matches = (extra: unknown) => { const x = extra as { profileId?: string; eventKey?: string } | null; return x?.profileId === profileId && x?.eventKey === identity.eventKey; };
          const [pending, delivered] = await Promise.all([LocalNotifications.getPending(), LocalNotifications.getDeliveredNotifications()]);
          if (pending.notifications.some(n => matches(n.extra)) || delivered.notifications.some(n => matches(n.data?.extra ?? n.data ?? n.extra))) return;
        }
        await LocalNotifications.schedule({
          notifications: [{
            id: Math.floor(Date.now() % 2_000_000_000),
            title,
            body,
            channelId: NATIVE_CHANNEL_ID,
            extra: { source: 'capitalflow-acao', url, profileId, eventKey: identity?.eventKey },
            schedule: { at: new Date(Date.now() + 250) },
          }],
        });
      } catch (e) {
        console.warn("Falha ao disparar notificacao nativa Android:", e);
      }
      return;
    }

    if (typeof window !== 'undefined' && "Notification" in window && Notification.permission === "granted") {
      try {
        if (document.hidden) {
          window.focus();
        }

        const options: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: `capitalflow-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          renotify: false,
          requireInteraction: false,
          silent: true,
          vibrate: [],
          data: {
            url,
          },
        };

        try {
          const n = new Notification(title, options);

          n.onclick = (e) => {
            e.preventDefault();
            window.focus();
            if (actionUrl && url !== '/') window.location.assign(url);
            else onClick?.();
            n.close();
          };
        } catch (err: any) {
          if (err.name === 'TypeError' || err.message?.includes('Illegal constructor')) {
            const registration = await navigator.serviceWorker?.ready.catch(() => null)
              || await navigator.serviceWorker?.getRegistration().catch(() => null);
            await registration?.showNotification(title, options);
          } else {
            throw err;
          }
        }
      } catch (e) {
        console.warn("Falha ao disparar notificacao nativa:", e);
      }
    }
  }
};
