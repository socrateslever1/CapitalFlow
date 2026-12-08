import { getInvoiceCycleDates, getPurchaseInvoiceMonth, type CardCycleSource } from '../../../components/wallet/invoiceStatementDomain';

export type InvoiceReminderCard = CardCycleSource & {
  id: string;
  nickname: string;
  closing_day: number | null;
  due_day: number | null;
  status?: string | null;
};

export type InvoiceReminder = {
  key: string;
  cardId: string;
  kind: 'CLOSE' | 'CLOSED' | 'DUE';
  dueDate: string;
  date: string;
  days: number;
  text: string;
};

/** UUID estável a partir de um texto (o banco de notificações só aceita UUID em item_id). */
export function stableReminderUuid(key: string): string {
  const parts: string[] = [];
  for (let round = 0; round < 4; round++) {
    let hash = 0x811c9dc5 ^ round;
    for (let i = 0; i < key.length; i++) {
      hash ^= key.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    parts.push(hash.toString(16).padStart(8, '0'));
  }
  const hex = parts.join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const when = (days: number) => days === 0 ? 'hoje' : days === 1 ? 'amanhã' : `em ${days} dias`;

/**
 * Faturas que fecham ou vencem em até `windowDays` dias, pela regra de ciclo de cada cartão
 * (fechamento dinâmico, dia útil e fechamento informado do mês). Sem valores no texto.
 */
export function buildInvoiceReminders(cards: InvoiceReminderCard[], today: string, windowDays = 3): InvoiceReminder[] {
  const daysUntil = (day: string) => Math.round((Date.parse(day + 'T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) / 86400000);
  return cards.flatMap(card => {
    if (!card.due_day || card.status === 'CANCELED') return [];
    try {
      const open = getPurchaseInvoiceMonth(today, card.closing_day, card.due_day, card);
      const dates = getInvoiceCycleDates(open, card.closing_day, card.due_day, null, card);
      const previousMonth = new Date(Date.UTC(Number(open.slice(0, 4)), Number(open.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10);
      const previous = getInvoiceCycleDates(previousMonth, card.closing_day, card.due_day, null, card);
      const items: InvoiceReminder[] = [];
      const seen = new Set<string>();
      const short = (day: string) => day.slice(8, 10) + '/' + day.slice(5, 7);
      for (const cycle of [previous, dates]) {
        const toClose = daysUntil(cycle.closingDate);
        if (toClose >= 0 && toClose <= windowDays) {
          const kind = toClose === 0 ? 'CLOSED' : 'CLOSE';
          const key = card.id + ':' + kind.toLowerCase() + ':' + cycle.closingDate;
          if (!seen.has(key)) {
            seen.add(key);
            items.push({
              key, cardId: card.id, kind, date: cycle.closingDate, dueDate: cycle.dueDate, days: toClose,
              text: kind === 'CLOSED'
                ? card.nickname + ': sua fatura está fechada pelo ciclo cadastrado. Vencimento em ' + short(cycle.dueDate) + '.'
                : card.nickname + ': fatura fecha ' + when(toClose) + ' (' + short(cycle.closingDate) + ').',
            });
          }
        }
        const toDue = daysUntil(cycle.dueDate);
        const key = card.id + ':due:' + cycle.dueDate;
        if (toDue >= 0 && toDue <= windowDays && !seen.has(key)) {
          seen.add(key);
          items.push({
            key, cardId: card.id, kind: 'DUE', date: cycle.dueDate, dueDate: cycle.dueDate, days: toDue,
            text: card.nickname + ': fatura vence ' + when(toDue) + ' (' + short(cycle.dueDate) + ').',
          });
        }
      }
      return items;
    } catch {
      return [];
    }
  });
}
