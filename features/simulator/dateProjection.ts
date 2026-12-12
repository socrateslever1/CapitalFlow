import { calculateMonthlyCycleLatePolicy } from '../../domain/finance/lateFeePolicy';

const DAY = 86_400_000;
const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function civilDay(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new RangeError('Data inválida.');
  const timestamp = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) throw new RangeError('Data inválida.');
  return timestamp / DAY;
}
export function addCivilDays(date: string, days: number): string {
  if (!Number.isSafeInteger(days)) throw new RangeError('Prazo inválido.');
  return new Date((civilDay(date) + days) * DAY).toISOString().slice(0,10);
}
export function civilDaysBetween(start: string, end: string): number {
  return civilDay(end) - civilDay(start);
}

export interface DateProjectionInput {
  principal: number;
  monthlyRate: number;
  finePercent: number;
  dailyInterestPercent: number;
  startDate: string;
  paymentDate: string;
  additionalDailyRate?: number;
}

export function comparePaymentDates(input: DateProjectionInput) {
  const { principal, monthlyRate, finePercent, dailyInterestPercent, startDate, paymentDate, additionalDailyRate = 0 } = input;
  if (!Number.isFinite(principal) || principal <= 0 || principal > 1e9 ||
      [monthlyRate, finePercent, dailyInterestPercent, additionalDailyRate].some(value => !Number.isFinite(value) || value < 0 || value > 1000)) {
    throw new RangeError('Capital ou taxas inválidos.');
  }
  const days = civilDaysBetween(startDate,paymentDate);
  if (days < 1 || days > 36500) throw new RangeError('Informe uma data de pagamento posterior à liberação.');
  const dueDate = addCivilDays(startDate,30);
  const extraDays = Math.max(0,days-30);
  const base = money(principal);
  const fixedInterest = money(base * monthlyRate / 100);
  const proportionalInterest = money(base * monthlyRate / 100 * days / 30);
  const agreedInterest = money(base * monthlyRate / 100 * Math.min(days,30)/30) + money(base * additionalDailyRate / 100 * extraDays);
  const overdue = calculateMonthlyCycleLatePolicy({ principal:base, currentInterest:fixedInterest,
    monthlyInterestPercent:monthlyRate, finePercent, dailyInterestPercent, daysLate:extraDays });
  return { days, dueDate, extraDays, principal:base,
    fixed: { interest:fixedInterest, total:money(base+fixedInterest) },
    proportional: { interest:proportionalInterest, total:money(base+proportionalInterest) },
    agreed: { interest:money(agreedInterest), total:money(base+agreedInterest) },
    overdue };
}

/** A negotiated extension is remuneratory interest, not delinquency.
 * Keep ordinary 30-day loans and existing short negotiated terms unchanged.
 * Extended monthly simulations are issued as a single fixed-term contract
 * so the period's total rate never becomes a recurring monthly rate.
 */
export function resolveMonthlyNegotiatedTerm(startDate: string, paymentDate: string, monthlyRate: number) {
  if (!Number.isFinite(monthlyRate) || monthlyRate < 0 || monthlyRate > 1000) throw new RangeError('Taxa inválida.');
  const days = paymentDate ? civilDaysBetween(startDate, paymentDate) : 30;
  if (days < 1 || days > 36500) throw new RangeError('Prazo inválido.');
  const extended = days > 30;
  return { days, extended, totalRate: extended ? monthlyRate * days / 30 : monthlyRate };
}

/** Input is already in percentage points, not a fraction. */
export function formatSimulatorPercent(value: number): string {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + '%';
}
