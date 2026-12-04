const money = (value: number) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export const calculateAdditionalCapital = (requestedPrincipal: number, currentPrincipal: number): number => {
  const requested = money(requestedPrincipal);
  const current = money(currentPrincipal);
  return requested > current + 0.005 ? money(requested - current) : 0;
};

export const isPrincipalReduction = (requestedPrincipal: number, currentPrincipal: number): boolean =>
  money(requestedPrincipal) < money(currentPrincipal) - 0.005;

export const canReceiveCapitalAdvance = (status: string, openBalance: number): boolean =>
  !['PAID', 'PAGO', 'QUITADO', 'QUITADA', 'FINALIZADO', 'CANCELADO', 'CANCELED', 'RENEGOCIADO', 'ARCHIVED', 'ARQUIVADO', 'ENCERRADO'].includes(String(status || '').toUpperCase().trim())
  && Number.isFinite(Number(openBalance)) && Number(openBalance) > 0.005;

/** Preview only. The atomic RPC calculates the definitive accrual from the locked loan. */
export const calculateAdvanceCycleInterest = (amount: number, rate: number, cycle: string, capitalOnly = false, interestFree = false): number => {
  if (capitalOnly || interestFree || !['MONTHLY', 'WEEKLY', 'BIWEEKLY'].includes(cycle.toUpperCase())) return 0;
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(rate) || rate < 0) return 0;
  return money(amount * rate / 100);
};
