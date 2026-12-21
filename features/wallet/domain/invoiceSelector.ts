export type InvoiceSelectorOption = {
  key: 'payable' | 'open';
  dueMonth: string;
  label: 'Fechada' | 'Vencida' | 'Atual (aberta)';
};

/**
 * Opções do seletor visível de faturas do cartão.
 * A fatura a pagar (fechada/vencida, ainda não vencida ou vencida sem pagar)
 * fica em destaque até o vencimento ou o pagamento; a fatura atual aberta
 * (a que recebe as compras de hoje) fica a um toque, sem seletor escondido.
 */
export const getInvoiceSelectorOptions = (input: {
  payableMonth: string;
  payableState: string;
  openMonth: string;
}): InvoiceSelectorOption[] => {
  const payable = input.payableMonth.slice(0, 7) + '-01';
  const open = input.openMonth.slice(0, 7) + '-01';
  if (payable === open) {
    return [{ key: 'open', dueMonth: open, label: 'Atual (aberta)' }];
  }
  return [
    {
      key: 'payable',
      dueMonth: payable,
      label: input.payableState === 'OVERDUE' ? 'Vencida' : 'Fechada',
    },
    { key: 'open', dueMonth: open, label: 'Atual (aberta)' },
  ];
};
