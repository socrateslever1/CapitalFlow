/**
 * "Radar" das contas a pagar: o que já está vencido ou vence em até 10 dias aparece na lista e gera aviso.
 * Vencimentos mais distantes (ex.: os próximos meses de uma recorrência) ficam recolhidos até a pessoa abrir.
 */
export const PAYABLE_RADAR_DAYS = 10;

type RadarPayable = { due_date?: string | null };

const MS_PER_DAY = 86400000;

/** Dias entre hoje e o vencimento (negativo = vencido). Null sem data de vencimento. */
export function daysUntilDue(dueDate: string | null | undefined, today: string): number | null {
  const due = String(dueDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return null;
  return Math.round((Date.parse(due + 'T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) / MS_PER_DAY);
}

/** Vencida, vencendo hoje ou nos próximos `windowDays`; contas sem data ficam no radar para não sumirem. */
export function isOnPayableRadar(payable: RadarPayable, today: string, windowDays = PAYABLE_RADAR_DAYS): boolean {
  const days = daysUntilDue(payable.due_date, today);
  return days === null || days <= windowDays;
}

export function splitPayablesByRadar<T extends RadarPayable>(payables: readonly T[], today: string, windowDays = PAYABLE_RADAR_DAYS) {
  const radar: T[] = [];
  const upcoming: T[] = [];
  for (const payable of payables) (isOnPayableRadar(payable, today, windowDays) ? radar : upcoming).push(payable);
  return { radar, upcoming };
}

/** Data em que a conta entra no radar (10 dias antes do vencimento). */
export function radarEntryDate(dueDate: string, windowDays = PAYABLE_RADAR_DAYS): string {
  const date = new Date(dueDate.slice(0, 10) + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() - windowDays);
  return date.toISOString().slice(0, 10);
}
