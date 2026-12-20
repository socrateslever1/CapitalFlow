import { supabase } from '../../../lib/supabase';
import { generateUUID } from '../../../utils/generators';
import { assertWalletOnlineForWrite } from './walletOfflineGuard';

export type SavingsGoal = {
  id: string;
  name: string;
  target_amount: number;
  saved_amount: number;
  archived_at: string | null;
  created_at: string;
};

/** Migration do cofrinho ainda não aplicada: a seção some sem quebrar a carteira. */
export const isSavingsUnavailable = (error: { code?: string; message?: string } | null | undefined) =>
  Boolean(error) && (error?.code === 'PGRST202' || error?.code === '42P01'
    || /personal_wallet_savings|personal_wallet_create_savings|personal_wallet_move_savings/i.test(error?.message || ''));

export const savingsProgress = (goal: Pick<SavingsGoal, 'saved_amount' | 'target_amount'>) => {
  const target = Number(goal.target_amount) || 0;
  const saved = Math.max(0, Number(goal.saved_amount) || 0);
  return {
    saved,
    target,
    remaining: Math.max(0, Math.round((target - saved) * 100) / 100),
    percent: target > 0 ? Math.min(100, Math.round(saved / target * 100)) : 0,
    reached: target > 0 && saved >= target,
  };
};

export const savingsGoalsService = {
  /** null = cofrinho indisponível neste banco (migration pendente). */
  async list(): Promise<SavingsGoal[] | null> {
    const { data, error } = await supabase.from('personal_wallet_savings_goals')
      .select('id,name,target_amount,saved_amount,archived_at,created_at')
      .is('archived_at', null).order('created_at', { ascending: true });
    if (error) {
      if (isSavingsUnavailable(error)) return null;
      throw new Error(error.message);
    }
    return (data || []).map(goal => ({
      ...goal,
      target_amount: Number(goal.target_amount),
      saved_amount: Number(goal.saved_amount),
    })) as SavingsGoal[];
  },
  async create(name: string, targetAmount: number, requestId = generateUUID()) {
    assertWalletOnlineForWrite();
    const { data, error } = await supabase.rpc('personal_wallet_create_savings_goal', {
      p_name: name.trim(), p_target_amount: targetAmount, p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    return data as { goal_id: string; replayed: boolean };
  },
  /** Guardar não é gasto; retirar não é receita (RPC move conta ↔ meta). */
  async move(goalId: string, accountId: string, kind: 'DEPOSIT' | 'WITHDRAW', amount: number, requestId = generateUUID()) {
    assertWalletOnlineForWrite();
    const { data, error } = await supabase.rpc('personal_wallet_move_savings_goal', {
      p_goal_id: goalId, p_account_id: accountId, p_kind: kind, p_amount: amount, p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    return data as { goal_id: string; saved_amount: number; operation_id: string; replayed: boolean };
  },
  async archive(goalId: string) {
    assertWalletOnlineForWrite();
    const { error } = await supabase.rpc('personal_wallet_archive_savings_goal', { p_goal_id: goalId });
    if (error) throw new Error(error.message);
  },
};
