import type { WalletRecurringObligation } from '../../../services/personalWallet.service';

export const recurringObligationFixture: WalletRecurringObligation = {
  id: 'modelo-ficticio', owner_user_id: 'perfil-ficticio', kind: 'EXPENSE',
  description: 'Modelo de exemplo', creditor_name: 'Credor de exemplo', creditor_type: 'COMPANY',
  category: 'Moradia', amount: 23.45, due_day: 15, origin_type: 'ACCOUNT',
  origin_account_id: 'conta-ficticia', origin_card_id: null, start_month: '2026-01-01',
  active: true, created_at: '2026-01-01',
};
