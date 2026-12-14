import { supabase } from '../lib/supabase';
import type { Loan } from '../types';
import { businessDateInManaus } from '../utils/businessDate';
import { generateUUID } from '../utils/generators';
import { calculateTotalDue, isInstallmentPaid, ZERO_BALANCE_THRESHOLD } from '../domain/finance/calculations';
import { calculatePaymentOfferPreview, isPaymentOfferActive } from './paymentOffers.service';

/**
 * Prazo extra: escrita somente pelas RPCs atômicas/idempotentes no Supabase
 * (fonte única, compartilhada com o SimpleCapital). Nunca gravar direto em
 * `contratos` nem em marcador local.
 */

export interface ExtraTermInput {
  until: string;
  freeze: boolean;
  note?: string;
}

export interface ExtraTermResult {
  success: boolean;
  loan_id: string;
  prazo_extra_ate: string | null;
  prazo_extra_congelar: boolean;
  prazo_extra_valor_congelado: number | null;
  prazo_extra_nota: string | null;
  already_processed?: boolean;
}

const friendlyError = (error: any, fallback: string): Error => {
  const raw = String(error?.message || '');
  const lower = raw.toLowerCase();
  // Pré-migration: RPC ainda não existe em produção. Erro claro, sem quebrar o app.
  if (
    error?.code === 'PGRST202'
    || lower.includes('set_contract_extra_term_v1')
    || lower.includes('cancel_contract_extra_term_v1')
    || (lower.includes('function') && lower.includes('does not exist'))
    || lower.includes('could not find the function')
  ) {
    return new Error('O prazo extra ainda não foi ativado no banco. Tente novamente depois da atualização do sistema.');
  }
  if (lower.includes('acesso negado')) return new Error('Você não tem permissão para alterar o prazo deste contrato.');
  // Mensagens de validação da RPC já são legíveis para o operador.
  if (raw && !lower.includes('duplicate key') && raw.length <= 240) return new Error(raw);
  return new Error(fallback);
};

export type ExtraTermRpc = (
  fn: string,
  params: Record<string, unknown>,
) => Promise<{ data: unknown; error: unknown }>;

/**
 * Idempotencia de verdade: retry com os mesmos parametros reusa o mesmo
 * p_request_id (a RPC devolve already_processed); mudar qualquer parametro
 * gera um identificador novo. A chave so vive ate o sucesso confirmado:
 * depois dele, repetir a mesma operacao (cancelar -> dar prazo novo ->
 * cancelar de novo, ou dar -> cancelar -> dar com os mesmos parametros) e
 * uma operacao nova e precisa de um id novo, senao a RPC devolveria o
 * replay gravado e a UI fecharia como sucesso sem efeito. Em erro ou
 * resposta vazia (ambiguidade: a escrita pode ter acontecido) a chave fica,
 * que e exatamente o retry legitimo.
 */
export const createExtraTermService = (rpc: ExtraTermRpc) => {
  const requestIds = new Map<string, string>();
  const requestIdFor = (key: string): string => {
    const existing = requestIds.get(key);
    if (existing) return existing;
    const created = generateUUID();
    requestIds.set(key, created);
    return created;
  };
  const confirmSuccess = (key: string, requestId: string): void => {
    // So apaga se ninguem trocou a chave no meio do caminho.
    if (requestIds.get(key) === requestId) requestIds.delete(key);
  };

  return {
    async set(loan: Loan, input: ExtraTermInput): Promise<ExtraTermResult> {
      const note = input.note?.trim() || null;
      const key = `set:${loan.id}:${input.until}:${input.freeze}:${note || ''}`;
      const requestId = requestIdFor(key);
      const { data, error } = await rpc('set_contract_extra_term_v1', {
        p_loan_id: loan.id,
        p_until: input.until,
        p_freeze: input.freeze,
        p_note: note,
        p_request_id: requestId,
      });
      if (error) throw friendlyError(error, 'Não foi possível salvar o prazo extra. Confira a data e tente novamente.');
      if (!data) throw new Error('Não foi possível confirmar o prazo extra. Tente novamente.');
      confirmSuccess(key, requestId);
      return data as ExtraTermResult;
    },

    async cancel(loan: Loan, reason?: string): Promise<ExtraTermResult> {
      const trimmed = reason?.trim() || null;
      const key = `cancel:${loan.id}:${trimmed || ''}`;
      const requestId = requestIdFor(key);
      const { data, error } = await rpc('cancel_contract_extra_term_v1', {
        p_loan_id: loan.id,
        p_reason: trimmed,
        p_request_id: requestId,
      });
      if (error) throw friendlyError(error, 'Não foi possível cancelar o prazo extra. Tente novamente.');
      if (!data) throw new Error('Não foi possível confirmar o cancelamento do prazo extra. Tente novamente.');
      confirmSuccess(key, requestId);
      return data as ExtraTermResult;
    },
  };
};

export const extraTermService = createExtraTermService(async (fn, params) => {
  const { data, error } = await supabase.rpc(fn, params);
  return { data, error };
});

/**
 * Prévia (estimativa) do valor congelado: soma do total devido de hoje
 * (capital + juros + multa/mora já corridos) de TODAS as parcelas abertas,
 * incluindo futuras com juros integrais — não é quitação antecipada com
 * desconto. Espelha as exclusões do snapshot da RPC; o valor exato, ao
 * centavo, é o fotografado no banco ao salvar.
 *
 * Diário livre/fixo: o juro diário acumulado até hoje não está em nenhuma
 * coluna (o motor soma na leitura), então a prévia da condição — que só
 * olha buckets gravados e multa/mora — congelaria a menor. Nessa
 * modalidade a prévia é o total do motor (calculateTotalDue), o mesmo
 * valor que a RPC fotografa.
 */
export const calculateExtraTermFreezePreview = (loan: Loan): number => {
  const total = (loan.installments || [])
    .filter((installment) => {
      // Mesmas exclusoes do snapshot da RPC: quitadas, renegociadas,
      // canceladas e saldo aberto de ate cinco centavos ficam fora.
      const status = String(installment.status || '').toUpperCase();
      if (['RENEGOCIADO', 'CANCELADO'].includes(status)) return false;
      if (isInstallmentPaid(installment, loan.status)) return false;
      const open = Math.max(0, Number(installment.principalRemaining || 0))
        + Math.max(0, Number(installment.interestRemaining || 0))
        + Math.max(0, Number(installment.lateFeeAccrued || 0));
      return open > ZERO_BALANCE_THRESHOLD;
    })
    .reduce((sum, installment) => sum + (
      ['DAILY_FREE', 'DAILY_FIXED'].includes(String(loan.billingCycle || '').toUpperCase())
        ? calculateTotalDue(loan, installment).total
        : calculatePaymentOfferPreview(loan, installment, {
          offerType: 'SETTLEMENT',
          discountMode: 'NONE',
          discount: 0,
          waiveFine: false,
          waiveDailyInterest: false,
        }).finalAmount
    ), 0);
  return Math.round((total + Number.EPSILON) * 100) / 100;
};

/** Motivo pelo qual "Congelar tudo" não pode ser ligado agora (ou null). */
export const extraTermFreezeBlocker = (loan: Loan): string | null => {
  if (loan.activeAgreement && ['ACTIVE', 'ATIVO'].includes(String(loan.activeAgreement.status).toUpperCase())) {
    return 'Contrato em acordo: o congelamento não alcança as parcelas do acordo. O prazo extra sem congelar pausa os alertas normalmente.';
  }
  if (loan.capitalOnlyRecovery) {
    return 'Contrato em recuperação só de capital: o valor já está limitado ao capital, sem encargos para congelar.';
  }
  const manualOffer = (loan.installments || []).some((installment) =>
    isPaymentOfferActive(installment, businessDateInManaus())
    && String(installment.paymentOfferValidUntil || '').slice(0, 10) !== String(loan.prazoExtraAte || '').slice(0, 10));
  if (manualOffer && !loan.prazoExtraCongelar) {
    return 'Já existe uma condição de recebimento ativa neste contrato. Cancele a condição antes de congelar pelo prazo extra, para não misturar dois valores combinados.';
  }
  if (calculateExtraTermFreezePreview(loan) <= ZERO_BALANCE_THRESHOLD) {
    return 'Não há saldo aberto para congelar neste contrato.';
  }
  return null;
};
