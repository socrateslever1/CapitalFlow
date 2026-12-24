import { supabase } from "../../../lib/supabase";
import { generateUUID } from "../../../utils/generators";
import { safeUUID } from "../../../utils/uuid";
import { agreementService as legacyAgreementService } from "./agreementService.legacy";
import { agreementPaymentDate } from "./agreementDates";
import type { AgreementReceiptDestination } from "../components/AgreementReceiptDestinationDialog";

const agreementPaymentInFlight = new Map<string, Promise<void>>();
const STORAGE_PREFIX = "capitalflow:agreement-payment:";

function normalizeMoney(value: unknown): number {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return 0;
  return Math.round((number + Number.EPSILON) * 100) / 100;
}

function getAgreementId(agreement: any): string {
  return String(agreement?.id || agreement?.acordo_id || "").trim();
}

function getInstallmentId(installment: any): string {
  return String(installment?.id || "").trim();
}

function getRequestSignature(
  agreementId: string,
  installmentId: string,
  amount: number,
  forgiveLateFee: boolean,
  paymentDate?: string,
): string {
  return `${agreementId}:${installmentId}:${amount.toFixed(2)}:${forgiveLateFee ? "1" : "0"}:${paymentDate || ""}`;
}

type PendingRequest = { idempotencyKey: string; paymentDate: string };
const pendingRequests = new Map<string, PendingRequest>();
function getStoredRequestKey(signature: string, preferredPaymentDate?: string): PendingRequest & { storageKey: string } {
  const storageKey = STORAGE_PREFIX + "v2:" + signature;
  let stored = pendingRequests.get(storageKey);
  if (!stored) {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(storageKey) || "null");
      if (parsed && safeUUID(parsed.idempotencyKey) && /^\d{4}-\d{2}-\d{2}$/.test(parsed.paymentDate)) stored = parsed as PendingRequest;
    } catch { /* Use the in-memory request journal when storage is inaccessible. */ }
  }
  if (!stored) stored = { idempotencyKey: generateUUID(), paymentDate: preferredPaymentDate || agreementPaymentDate() };
  pendingRequests.set(storageKey, stored);
  try { window.localStorage.setItem(storageKey, JSON.stringify(stored)); } catch { /* in-memory fallback */ }
  return { ...stored, storageKey };
}
function clearStoredRequestKey(storageKey: string) {
  pendingRequests.delete(storageKey);
  try { window.localStorage.removeItem(storageKey); } catch { /* Server remains idempotent. */ }
}

function rpcErrorMessage(operation: string, error: any): string {
  const detail = String(error?.message || error?.details || "").toLowerCase();
  if (/failed to fetch|network|connection|conex[aã]o/.test(detail)) {
    return "Não foi possível conectar ao sistema. Verifique sua internet e tente novamente.";
  }
  if (/permission|permiss[aã]o|access denied|acesso negado|jwt|auth/.test(detail)) {
    return "Sua sessão não tem permissão para concluir esta ação. Entre novamente ou procure o administrador.";
  }
  if (/chave.*destino|requisicao.*processada|requisição.*processada/.test(detail)) {
    return "Já existe uma tentativa vinculada a este recebimento. Confira o histórico e repita o destino original antes de tentar outro lançamento.";
  }
  if (/destino|fonte|conta/.test(detail)) return "Destino indisponível. Confira a conta ou fonte ativa e tente novamente.";
  if (/saldo|parcela|acordo|valor|mudou|inval/.test(detail)) {
    return "Os dados do acordo mudaram. Confira as informações e tente novamente.";
  }
  return operation === "Estorno de acordo"
    ? "Não foi possível concluir o estorno. Nenhum valor foi alterado."
    : operation === "Quebra de acordo"
      ? "Não foi possível encerrar o acordo. Nenhum valor foi alterado."
      : "Não foi possível registrar o pagamento do acordo. Nenhum valor foi alterado.";
}

async function processPaymentAtomic(
  agreement: any,
  installment: any,
  amount: number,
  destination: AgreementReceiptDestination,
  expectedUserId: string,
  forgiveLateFee = false,
  paymentDate?: string,
): Promise<void> {
  const agreementId = safeUUID(getAgreementId(agreement));
  const installmentId = safeUUID(getInstallmentId(installment));
  const paymentAmount = normalizeMoney(amount);
  const destinationId = safeUUID(destination?.id);
  if (!destinationId || !['account', 'source'].includes(destination?.kind)) throw new Error("Selecione uma conta ou fonte de destino.");
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user || auth.user.id !== expectedUserId) throw new Error("A sessão mudou. Abra novamente o recebimento.");

  if (!agreementId) throw new Error("Acordo inválido.");
  if (!installmentId) throw new Error("Parcela do acordo inválida.");
  if (paymentAmount <= 0) throw new Error("O valor do pagamento deve ser maior que zero.");

  // Hoje mantém a assinatura antiga (chave guardada de tentativa anterior
  // continua valendo); só data retroativa entra na assinatura.
  const validPaymentDate = paymentDate && /^\d{4}-\d{2}-\d{2}$/.test(paymentDate) && paymentDate < agreementPaymentDate()
    ? paymentDate : undefined;
  if (paymentDate && paymentDate !== agreementPaymentDate() && !validPaymentDate) throw new Error("Informe a data do recebimento (hoje ou uma data passada).");
  const signature = expectedUserId + ":" + getRequestSignature(agreementId, installmentId, paymentAmount, forgiveLateFee, validPaymentDate);
  const existing = agreementPaymentInFlight.get(signature);
  if (existing) return existing;

  const { idempotencyKey, storageKey, paymentDate: storedPaymentDate } = getStoredRequestKey(signature, validPaymentDate);

  const request = (async () => {
    const { error } = await supabase.rpc("process_agreement_payment_routed", {
      p_idempotency_key: idempotencyKey,
      p_agreement_id: agreementId,
      p_installment_id: installmentId,
      p_amount: paymentAmount,
      p_destination_account_id: destination.kind === "account" ? destinationId : null,
      p_destination_source_id: destination.kind === "source" ? destinationId : null,
      p_forgive_late_fee: !!forgiveLateFee,
      p_payment_date: storedPaymentDate,
    });

    if (error) {
      throw new Error(rpcErrorMessage("Pagamento de acordo", error));
    }

    clearStoredRequestKey(storageKey);
    if (typeof window !== "undefined") window.dispatchEvent(new Event("capitalflow:wallet-updated"));
  })();

  agreementPaymentInFlight.set(signature, request);
  try {
    await request;
  } finally {
    agreementPaymentInFlight.delete(signature);
  }
}

async function reversePaymentAtomic(
  agreement: any,
  installment: any,
  activeUser: any,
  reason = "Estorno solicitado pelo operador",
): Promise<void> {
  const agreementId = safeUUID(getAgreementId(agreement));
  const installmentId = safeUUID(getInstallmentId(installment));
  const operatorId = safeUUID(activeUser?.id) || safeUUID(activeUser?.profile_id) || null;

  if (!agreementId || !installmentId) throw new Error("Acordo ou parcela inválida.");

  const { error } = await supabase.rpc("reverse_agreement_payment_atomic", {
    p_agreement_id: agreementId,
    p_installment_id: installmentId,
    p_operator_id: operatorId,
    p_reason: String(reason || "Estorno solicitado pelo operador").slice(0, 500),
  });

  if (error) {
    throw new Error(rpcErrorMessage("Estorno de acordo", error));
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("capitalflow:wallet-updated"));
}

async function breakAgreementAtomic(agreementIdValue: string): Promise<void> {
  const agreementId = safeUUID(agreementIdValue);
  if (!agreementId) throw new Error("ID do acordo inválido.");

  const { error } = await supabase.rpc("break_agreement_atomic", {
    p_agreement_id: agreementId,
  });

  if (error) {
    throw new Error(rpcErrorMessage("Quebra de acordo", error));
  }
}

/**
 * Public agreement service.
 *
 * The legacy module remains only for non-payment agreement operations. All financial
 * mutations fail closed through transactional database RPCs; there is no client-side
 * fallback capable of partially mutating installments, balances or the ledger.
 */
export const agreementService = {
  ...legacyAgreementService,
  processPayment: processPaymentAtomic,
  reversePayment: reversePaymentAtomic,
  breakAgreement: breakAgreementAtomic,
};
