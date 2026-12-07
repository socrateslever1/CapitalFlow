export const walletPayablesTabs = [
  { id: 'vencimentos', label: 'Vencimentos', description: 'Parcelas e contas do mês' },
  { id: 'dividas', label: 'Dívidas avulsas', description: 'Lançamentos esporádicos' },
  { id: 'recorrentes', label: 'Dívidas fixas', description: 'Compromissos mensais' },
  { id: 'timeline', label: 'Linha do tempo', description: 'Histórico e pagamentos' },
] as const;

export type WalletPayablesTab = 'inicio' | typeof walletPayablesTabs[number]['id'];

export function resolveWalletPayablesTab(params: URLSearchParams): WalletPayablesTab {
  if (params.get('divida')) return 'dividas';
  if (params.get('aba') === 'inicio') return 'inicio';
  const tab=walletPayablesTabs.find(item=>item.id===params.get('aba'));
  if(tab) return tab.id;
  // Links de notificações antigos que informam apenas mês continuam abrindo vencimentos.
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('mes')||'') ? 'vencimentos' : 'inicio';
}

export function walletPayablesTabParams(params: URLSearchParams, tab: WalletPayablesTab): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set('aba', tab);
  if (tab !== 'dividas') { next.delete('divida'); next.delete('tipo'); }
  return next;
}

export function walletPayablesEntryParams(params: URLSearchParams, tab: WalletPayablesTab): URLSearchParams {
  const next=walletPayablesTabParams(params,tab);
  next.delete('divida');
  next.delete('acao');
  if(tab==='dividas') next.set('tipo','avulsa');
  return next;
}
