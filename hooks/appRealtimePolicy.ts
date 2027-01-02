/**
 * Tabelas observadas pelo canal único do app (02/01/2027).
 * Antes o canal só montava dentro da Carteira: fora dela, mudança feita em
 * outro aparelho ou pelo conector de IA só aparecia com atualização manual,
 * e o negócio (clientes/contratos/acordos) nunca era observado.
 * A Carteira filtra pelo usuário autenticado; o negócio, pelo perfil dono
 * (owner_id/profile_id). RLS continua isolando cada dono na entrega.
 */
export const WALLET_REALTIME_TABLES = [
  'personal_wallet_accounts', 'personal_wallet_cards', 'personal_wallet_card_invoice_facts', 'personal_wallet_expenses',
  'personal_wallet_expense_installments', 'personal_wallet_invoice_payments',
  'personal_wallet_account_operations', 'personal_wallet_statement_rows',
  'personal_wallet_payables', 'personal_wallet_payable_payments',
  'personal_wallet_recurring_incomes', 'personal_wallet_recurring_receipts',
  'personal_wallet_recurring_obligations', 'personal_wallet_recurring_obligation_issues',
] as const;

export const walletRealtimeFilterColumn = (table: string): string =>
  table === 'personal_wallet_recurring_incomes' || table === 'personal_wallet_recurring_receipts'
    ? 'user_id'
    : 'owner_user_id';

export const BUSINESS_REALTIME_TABLES = [
  { table: 'clientes', filterColumn: 'owner_id' },
  { table: 'contratos', filterColumn: 'owner_id' },
  { table: 'parcelas', filterColumn: 'profile_id' },
  { table: 'acordos_inadimplencia', filterColumn: 'profile_id' },
  { table: 'acordo_parcelas', filterColumn: 'profile_id' },
] as const;

/** Espera crescente entre tentativas de reabrir o canal: 2s, 4s, 8s... até 30s. */
export const realtimeReconnectDelayMs = (attempt: number): number =>
  Math.min(30_000, 2_000 * 2 ** Math.max(0, attempt));
