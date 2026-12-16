import { buildMonthlyBalances, type FinancialMovement } from './monthlyBalance';

export interface FinancialStatementTotals {
  in: number;
  out: number;
  principal: number;
  profit: number;
  reversals: number;
}

const sum = (values: number[]) => Math.round(values.reduce((total, value) => total + value, 0) * 100) / 100;

/**
 * Resumo somente leitura do Extrato. Usa o mesmo motor do Painel para que
 * recebimentos, estornos e componentes do recebimento tenham exatamente o
 * mesmo sinal e arredondamento em centavos.
 */
export const summarizeFinancialMovements = (
  movements: readonly FinancialMovement[],
  excludedSourceIds: ReadonlySet<string> = new Set(),
  profileId?: string,
): FinancialStatementTotals => {
  const balances = buildMonthlyBalances(movements, excludedSourceIds, profileId);
  return {
    in: sum(balances.map(balance => balance.totalReceived)),
    out: sum(balances.map(balance => balance.lent + balance.withdrawal + balance.loss + balance.expense)),
    principal: sum(balances.map(balance => balance.principal)),
    profit: sum(balances.map(balance => balance.profit)),
    reversals: sum(balances.map(balance => balance.reversed)),
  };
};
