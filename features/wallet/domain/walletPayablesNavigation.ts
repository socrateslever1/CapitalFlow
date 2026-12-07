export const walletPayablesTabs = [
  { id: 'vencimentos', label: 'Vencimentos' },
  { id: 'dividas', label: 'Dívidas' },
  { id: 'recorrentes', label: 'Recorrentes' },
  { id: 'timeline', label: 'Linha do tempo' },
] as const;

export type WalletPayablesTab = typeof walletPayablesTabs[number]['id'];

export function resolveWalletPayablesTab(params: URLSearchParams): WalletPayablesTab {
  if (params.get('divida')) return 'dividas';
  return walletPayablesTabs.find(tab => tab.id === params.get('aba'))?.id ?? 'vencimentos';
}

export function walletPayablesTabParams(params: URLSearchParams, tab: WalletPayablesTab): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set('aba', tab);
  if (tab !== 'dividas') next.delete('divida');
  return next;
}
