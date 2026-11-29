import { useEffect } from 'react';
import { pushSubscriptionService } from '../services/pushSubscription.service';
import type { UserProfile } from '../types';

/**
 * Registers web push notifications for authenticated non-public views
 * when permission was already granted by a user gesture, and flushes
 * the offline write queue when connectivity is restored.
 */
export function useNetworkSync(activeUser: UserProfile | null, isPublicView: boolean) {
  const userId = activeUser?.id;

  useEffect(() => {
    if (!userId || userId === 'DEMO' || isPublicView) return;
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      void pushSubscriptionService.register(userId);
    }
  }, [userId, isPublicView]);

  useEffect(() => {
    const handleOnline = async () => {
      console.log('[NETWORK] Conexão restabelecida. Processando fila de sincronização...');
      try {
        const { syncService } = await import('../services/sync.service');
        window.dispatchEvent(new CustomEvent('capitalflow:sync-requested'));
        void syncService.processQueue().catch((error) => {
          console.error('[NETWORK] Falha ao processar fila em segundo plano:', error);
        });
      } catch (e) {
        console.error('[NETWORK] Falha ao processar fila após volta da rede:', e);
      }
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);
}
