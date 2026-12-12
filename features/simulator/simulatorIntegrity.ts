import type { Installment, LoanBillingModality } from '../../types';
import { civilDaysBetween } from './dateProjection';

export const MAX_SIMULATOR_PRINCIPAL = 1_000_000_000;
export const toCents = (value: number): number => Math.round((value + Number.EPSILON) * 100);

/** Find the greatest capital whose actual rounded quote fits the target.
 * The monotonic quote uses the existing engine, including daily rounding.
 */
export function resolveReversePrincipal(target: number, quote: (capital: number) => number): number {
  const budget = toCents(target);
  if (!Number.isFinite(target) || !Number.isSafeInteger(budget) || budget <= 0) throw new RangeError('Informe um pagamento desejado válido.');
  let lo = 0, hi = Math.min(budget, toCents(MAX_SIMULATOR_PRINCIPAL));
  while (lo < hi) {
    const middle = Math.ceil((lo + hi) / 2);
    const total = toCents(quote(middle / 100));
    if (!Number.isSafeInteger(total) || total < middle) throw new RangeError('Projeção reversa inválida.');
    if (total <= budget) lo = middle;
    else hi = middle - 1;
  }
  if (!lo) throw new RangeError('Pagamento insuficiente para liberar um centavo.');
  return lo / 100;
}

/** Validate the actual schedule, not only the theoretical formula. */
export function inspectSimulatorSchedule(installments: readonly Installment[], capital: number, startDate: string) {
  if (!installments.length) throw new RangeError('Cronograma vazio.');
  let principal = 0, interest = 0, total = 0, previous = startDate;
  for (const row of installments) {
    const date = String(row.dueDate).slice(0,10);
    if (civilDaysBetween(previous,date) <= 0) throw new RangeError('Vencimentos inválidos.');
    previous = date;
    const values = [row.amount,row.scheduledPrincipal,row.scheduledInterest,row.principalRemaining,row.interestRemaining].map(Number);
    if (values.some(n=>!Number.isFinite(n)||n<0)) throw new RangeError('Parcela com valor inválido.');
    const [amount,p,i,pr,ir] = values.map(toCents);
    if (amount <= 0 || p+i !== amount || p !== pr || i !== ir) throw new RangeError('Composição da parcela inválida.');
    principal += p; interest += i; total += amount;
  }
  if (!Number.isSafeInteger(total) || principal !== toCents(capital) || principal+interest !== total) throw new RangeError('O cronograma não conserva o capital.');
  return { total:total/100, principal:principal/100, interest:interest/100 };
}

export const isLegacySimulatorModality = (modality: LoanBillingModality) =>
  modality === 'DAILY_30_INTEREST' || modality === 'DAILY_30_CAPITAL';
