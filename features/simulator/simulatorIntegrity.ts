import type { Installment, Loan, LoanBillingModality, LoanPolicy } from '../../types';
import { civilDaysBetween } from './dateProjection';
import { modalityRegistry } from '../../domain/finance/modalities/registry';

export const MAX_SIMULATOR_PRINCIPAL = 1_000_000_000;
export const toCents = (value: number): number => Math.round((value + Number.EPSILON) * 100);

/** Find the greatest capital whose actual rounded quote fits the target.
 * The monotonic quote uses the existing engine, including daily rounding.
 */
export function resolveReversePrincipal(target: number, quote: (capital: number) => number, bounds: { min?: number; max?: number } = {}): number {
  const budget = toCents(target);
  if (!Number.isFinite(target) || !Number.isSafeInteger(budget) || budget <= 0) throw new RangeError('Informe um pagamento desejado válido.');
  const minimum = Math.max(1,toCents(bounds.min ?? 0.01));
  let lo = minimum-1, hi = Math.min(budget, toCents(MAX_SIMULATOR_PRINCIPAL), toCents(bounds.max ?? MAX_SIMULATOR_PRINCIPAL));
  if (!Number.isSafeInteger(hi) || hi < minimum) throw new RangeError('O pagamento desejado é insuficiente para as condições informadas.');
  const upperTotal = toCents(quote(hi/100));
  if (!Number.isSafeInteger(upperTotal) || upperTotal < hi) throw new RangeError('Projeção reversa inválida.');
  if (upperTotal <= budget) return hi/100;
  while (lo < hi) {
    const middle = Math.ceil((lo + hi) / 2);
    const total = toCents(quote(middle / 100));
    if (!Number.isSafeInteger(total) || total < middle) throw new RangeError('Projeção reversa inválida.');
    if (total <= budget) lo = middle;
    else hi = middle - 1;
  }
  if (lo < minimum || toCents(quote(lo/100)) > budget) throw new RangeError('Pagamento insuficiente para as condições informadas.');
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

/** Non-mutating late-payment forecast, assuming no intervening receipts.
 * Not part of the issuance schedule; future installments stay separate.
 */
export function projectSimulatorBalance(modality: LoanBillingModality, installments: readonly Installment[], principal: number, policy: LoanPolicy, startDate: string, referenceDate: string, interestFreeInstallment = false) {
  const days = civilDaysBetween(startDate,referenceDate);
  if (days < 0 || days > 36500) throw new RangeError('Data de projeção inválida.');
  const strategy = modalityRegistry.get(modality);
  const loan = {principal,interestRate:policy.interestRate,billingCycle:modality,interestFreeInstallment} as Loan;
  let due=0, future=0, interest=0, fine=0, mora=0;
  for (const row of installments) {
    if (civilDaysBetween(String(row.dueDate).slice(0,10),referenceDate) < 0) {
      future += toCents(row.amount);
      continue;
    }
    const value = strategy.calculate(loan,row,policy,referenceDate);
    const parts = [value.total,value.interest,value.finePart ?? 0,value.moraPart ?? 0].map(toCents);
    if (parts.some(n=>!Number.isSafeInteger(n)||n<0)) throw new RangeError('Projeção fora do limite.');
    due+=parts[0]; interest+=parts[1]; fine+=parts[2]; mora+=parts[3];
  }
  if (!Number.isSafeInteger(due+future)) throw new RangeError('Projeção fora do limite.');
  return {due:due/100,future:future/100,total:(due+future)/100,interest:interest/100,fine:fine/100,mora:mora/100};
}
