type NotificationIdentity = { item_type?: string | null; item_id?: string | null; metadata?: Record<string, unknown> | null };

export function isWalletInvoiceNotification(item: NotificationIdentity): boolean {
  return item.item_type === 'fatura' && item.metadata?.notification_rule === 'wallet_invoice_reminder';
}

export function notificationEventKey(item: NotificationIdentity): string | null {
  const m = item.metadata;
  if (isWalletInvoiceNotification(item) && m?.card_id && m.kind && m.date) return 'wallet:' + [m.card_id, m.kind, m.date].join(':');
  if (item.item_type === 'parcela' && m?.notification_rule === 'billing_milestone' && m.installment_id && m.milestone_date && m.milestone) return 'billing:' + [m.installment_id, m.milestone, m.milestone_date].join(':');
  return item.item_type && item.item_id ? item.item_type + '_' + item.item_id : null;
}

// A data e os dias calculados no servidor são a validade do texto; não exibir
// contagem antiga enquanto a reconciliação não puder confirmar o estado.
export function isCurrentInvoiceNotification(item: NotificationIdentity, today: string): boolean {
  if (!isWalletInvoiceNotification(item)) return false;
  const date = item.metadata?.date;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return false;
  const days = Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) / 86400000);
  if (!Number.isFinite(days) || days < 0 || days > 3 || item.metadata?.days !== days) return false;
  if (item.metadata?.kind === 'CLOSED') return days === 0;
  if (item.metadata?.kind === 'CLOSE') return days > 0;
  return item.metadata?.kind === 'DUE';
}
