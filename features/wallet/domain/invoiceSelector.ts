export type InvoiceSelectorOption = {
  key: 'payable' | 'open';
  dueMonth: string;
  label: 'Fechada' | 'Vencida' | 'Atual (aberta)';
};

/**
 * Opções do seletor visível de faturas do cartão.
 * "Fechada"/"Vencida" só existe depois do fechamento e antes do pagamento
 * (estado CLOSED/OVERDUE conferido, nunca presumido): a fatura a pagar fica
 * em destaque até o vencimento ou o pagamento e a atual aberta (a que recebe
 * as compras de hoje, `openMonth`) fica a um toque, sem seletor escondido.
 * Sem fechada pendente — fatura do mês ainda aberta, vazia ou já paga — o
 * seletor mostra só a "Atual (aberta)"; ciclos futuros (parcelas dos meses
 * seguintes) não são promovidos a atual e seguem em Próximas faturas/Todas.
 */
export const getInvoiceSelectorOptions = (input: {
  payableMonth: string;
  payableState: string;
  openMonth: string;
}): InvoiceSelectorOption[] => {
  const payable = input.payableMonth.slice(0, 7) + '-01';
  const open = input.openMonth.slice(0, 7) + '-01';
  if (input.payableState !== 'CLOSED' && input.payableState !== 'OVERDUE') {
    return [{ key: 'open', dueMonth: open, label: 'Atual (aberta)' }];
  }
  const payableOption: InvoiceSelectorOption = {
    key: 'payable',
    dueMonth: payable,
    label: input.payableState === 'OVERDUE' ? 'Vencida' : 'Fechada',
  };
  // A aberta é sempre posterior à fechada/vencida; se os meses não confirmam
  // isso, não inventa uma "atual" sobre a mesma competência.
  if (open <= payable) return [payableOption];
  return [payableOption, { key: 'open', dueMonth: open, label: 'Atual (aberta)' }];
};
