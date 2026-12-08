import type { Loan } from '../../types';

const money = (value: unknown) => Math.round(Math.max(0, Number(value) || 0) * 100) / 100;

/**
 * Total do contrato exibido no cartão: tudo o que já foi recebido mais o que ainda falta receber.
 * Contrato parcelado fixo usa a soma do cronograma. Nos demais (mensal, semanal, diário) o campo "total a receber"
 * do contrato é uma projeção que muda com renovações, edições e multa, e não bate com o que foi pago e com o saldo;
 * por isso a soma recebido + saldo é o número que fecha com o extrato.
 */
export function getContractTotal(
  loan: Pick<Loan, 'billingCycle' | 'installments' | 'totalToReceive' | 'principal'>,
  remaining: number,
  scheduleTotal: number,
): number {
  if (loan.billingCycle === 'INSTALLMENT_FIXED' && scheduleTotal > 0.05) return money(scheduleTotal);
  const received = (loan.installments || []).reduce((sum, installment) => sum + money((installment as { paidTotal?: number }).paidTotal), 0);
  const lifetime = money(received + money(remaining));
  return lifetime > 0.05 ? lifetime : money(loan.totalToReceive ?? loan.principal);
}
