import { supabase } from '../lib/supabase';
import { repairMojibake } from '../utils/textEncoding';
import { notificationEventKey, isWalletInvoiceNotification } from '../utils/notificationLifecycle';

export type NotificationTone = 'info' | 'warning' | 'error' | 'success';

export type PersistedNotificationInput = {
  profileId: string;
  title: string;
  message: string;
  actionUrl?: string | null;
  itemType?: string | null;
  itemId?: string | null;
  metadata?: any;
};

type NotificationRow = Record<string, any>;
type CacheEntry = { rows: NotificationRow[]; fetchedAt: number };

// Evita rajadas de consultas durante rerenders e funciona como fallback de polling.
const NOTIFICATION_REFRESH_INTERVAL_MS = 5_000;
const unreadCache = new Map<string, CacheEntry>();
const recentReadCache = new Map<string, CacheEntry>();
const unreadRequests = new Map<string, Promise<NotificationRow[]>>();
const recentReadRequests = new Map<string, Promise<NotificationRow[]>>();

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));

const remainingRefreshDelay = (entry?: CacheEntry) => {
  if (!entry) return 0;
  return Math.max(0, NOTIFICATION_REFRESH_INTERVAL_MS - (Date.now() - entry.fetchedAt));
};

const invalidateProfileCache = (profileId?: string | null) => {
  if (!profileId) return;
  unreadCache.delete(profileId);
  recentReadCache.delete(profileId);
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const notificationCenterService = {
  async syncWalletLifecycle(profileId: string): Promise<NotificationRow[]> {
    if (!profileId || profileId === 'DEMO') return [];
    const { data, error } = await supabase.rpc('sync_wallet_notification_lifecycle', { p_profile_id: profileId });
    if (error) throw error;
    invalidateProfileCache(profileId);
    return (data || []) as NotificationRow[];
  },

  async listUnread(profileId: string) {
    if (!profileId || profileId === 'DEMO') return [];

    const pending = unreadRequests.get(profileId);
    if (pending) return pending;

    const cached = unreadCache.get(profileId);
    const request = (async () => {
      const delay = remainingRefreshDelay(cached);
      if (delay > 0) await wait(delay);

      const { data, error } = await supabase
        .from('notificacoes')
        .select('id,titulo,mensagem,action_url,item_type,item_id,metadata,created_at,read_at')
        .eq('profile_id', profileId)
        .is('read_at', null)
        .order('created_at', { ascending: false })
        .limit(40);

      if (error) {
        console.warn('[NotificationCenter] Falha ao listar notificacoes:', error.message);
        return cached?.rows || [];
      }

      const rows = (data || []) as NotificationRow[];
      unreadCache.set(profileId, { rows, fetchedAt: Date.now() });
      return rows;
    })().finally(() => {
      unreadRequests.delete(profileId);
    });

    unreadRequests.set(profileId, request);
    return request;
  },

  async listRecentlyRead(profileId: string, sinceIso: string) {
    if (!profileId || profileId === 'DEMO') return [];

    const pending = recentReadRequests.get(profileId);
    if (pending) return pending;

    const cached = recentReadCache.get(profileId);
    const request = (async () => {
      const delay = remainingRefreshDelay(cached);
      if (delay > 0) await wait(delay);

      const { data, error } = await supabase
        .from('notificacoes')
        .select('id,item_type,item_id,read_at,metadata')
        .eq('profile_id', profileId)
        .not('read_at', 'is', null)
        .gte('read_at', sinceIso)
        .order('read_at', { ascending: false })
        .limit(500);

      if (error) {
        console.warn('[NotificationCenter] Falha ao listar notificacoes lidas recentes:', error.message);
        return cached?.rows || [];
      }

      const rows = (data || []) as NotificationRow[];
      recentReadCache.set(profileId, { rows, fetchedAt: Date.now() });
      return rows;
    })().finally(() => {
      recentReadRequests.delete(profileId);
    });

    recentReadRequests.set(profileId, request);
    return request;
  },

  /** Já existe aviso deste item desde a data informada (lido ou não)? Evita repetir entre aparelhos. */
  async existsForItem(profileId: string, itemType: string, itemId: string, sinceIso: string) {
    if (!profileId || profileId === 'DEMO' || !UUID_REGEX.test(itemId)) return false;
    const { data, error } = await supabase
      .from('notificacoes')
      .select('id')
      .eq('profile_id', profileId)
      .eq('item_type', itemType)
      .eq('item_id', itemId)
      .gte('created_at', sinceIso)
      .limit(1);
    if (error) return false;
    return (data || []).length > 0;
  },

  async create(input: PersistedNotificationInput) {
    if (!input.profileId || input.profileId === 'DEMO') return null;

    const safeItemId = input.itemId && UUID_REGEX.test(input.itemId) ? input.itemId : null;

    const { data, error } = await supabase
      .from('notificacoes')
      .insert({
        profile_id: input.profileId,
        titulo: repairMojibake(input.title),
        mensagem: repairMojibake(input.message),
        action_url: input.actionUrl || null,
        item_type: input.itemType || null,
        item_id: safeItemId,
        metadata: input.metadata || null,
      })
      .select('id')
      .maybeSingle();

    if (error) {
      console.warn('[NotificationCenter] Falha ao persistir notificacao:', error.message);
      return null;
    }

    invalidateProfileCache(input.profileId);
    return data?.id || null;
  },

  async markAsRead(notificationId: string) {
    if (!notificationId) return;
    if (!UUID_REGEX.test(notificationId)) {
      return;
    }

    const { data, error } = await supabase
      .from('notificacoes')
      .update({ read_at: new Date().toISOString() })
      .eq('id', notificationId)
      .is('read_at', null)
      .select('profile_id')
      .maybeSingle();

    if (error) {
      console.warn('[NotificationCenter] Falha ao marcar notificacao como lida:', error.message);
      return;
    }

    invalidateProfileCache(data?.profile_id);
  },

  /** Acknowledge duplicates of this exact event, never a later billing milestone. */
  async markEventAsRead(profileId: string, item: { item_type?: string; item_id?: string; metadata?: Record<string, unknown> | null }) {
    if (!profileId || profileId === 'DEMO' || !notificationEventKey(item) || !item.item_type) return;
    let query = supabase.from('notificacoes').update({ read_at: new Date().toISOString() })
      .eq('profile_id', profileId).eq('item_type', item.item_type).is('read_at', null);
    const m = item.metadata;
    if (isWalletInvoiceNotification(item) && m?.card_id && m.kind && m.date) {
      query = query.contains('metadata', { notification_rule: 'wallet_invoice_reminder', card_id: m.card_id, kind: m.kind, date: m.date });
    } else if (item.item_type === 'parcela' && m?.notification_rule === 'billing_milestone' && m.installment_id && m.milestone && m.milestone_date) {
      query = query.contains('metadata', { notification_rule: 'billing_milestone', installment_id: m.installment_id, milestone: m.milestone, milestone_date: m.milestone_date });
    } else {
      if (!item.item_id || !UUID_REGEX.test(item.item_id)) return;
      query = query.eq('item_id', item.item_id);
    }
    const { error } = await query;
    if (error) {
      console.warn('[NotificationCenter] Falha ao confirmar leitura do evento:', error.message);
      return;
    }
    invalidateProfileCache(profileId);
  },

  async markItemAsRead(profileId: string, itemType: string, itemId: string) {
    if (!profileId || !itemType || !itemId) return;
    const { error } = await supabase
      .from('notificacoes')
      .update({ read_at: new Date().toISOString() })
      .eq('profile_id', profileId)
      .eq('item_type', itemType)
      .eq('item_id', itemId)
      .is('read_at', null);

    if (error) {
      console.warn('[NotificationCenter] Falha ao marcar item como lido:', error.message);
      return;
    }

    invalidateProfileCache(profileId);
  },

  async markAllAsRead(profileId: string) {
    if (!profileId || profileId === 'DEMO') return;
    const { error } = await supabase
      .from('notificacoes')
      .update({ read_at: new Date().toISOString() })
      .eq('profile_id', profileId)
      .is('read_at', null);

    if (error) {
      console.warn('[NotificationCenter] Falha ao marcar todas as notificacoes como lidas:', error.message);
      return;
    }

    invalidateProfileCache(profileId);
  },
};
