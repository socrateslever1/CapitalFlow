// services/maintenance.service.ts
import { supabase } from '../lib/supabase';
import { rebuildLoanStateFromLedger } from '../domain/finance/calculations';
import { Loan } from '../types';

export const maintenanceService = {
  /**
   * Recalcula o estado de todos os empréstimos baseando-se no histórico (ledger).
   * Garante que os saldos de principal, juros e multas nas parcelas estejam corretos.
   */
  async recalculateAllLoans(loans: Loan[]) {
    if (!Array.isArray(loans)) return;

    for (const loan of loans) {
      if (!loan.id) continue;

      // 1. Reconstrói o estado lógico a partir do histórico
      const rebuilt = rebuildLoanStateFromLedger(loan);

      // 2. Atualiza as parcelas no banco de dados para refletir o estado reconstruído
      const updates = rebuilt.installments.map(inst => {
        return supabase
          .from('parcelas')
          .update({
            principal_remaining: inst.principalRemaining,
            interest_remaining: inst.interestRemaining,
            late_fee_accrued: inst.lateFeeAccrued,
            status: inst.status
          })
          .eq('id', inst.id);
      });

      await Promise.all(updates);
    }
  },

};
