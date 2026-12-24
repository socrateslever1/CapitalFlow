import type { Agreement, AgreementInstallment } from '../../../types';
import { supabase } from '../../../lib/supabase';
import { safeUUID } from '../../../utils/uuid';
import { chooseAgreementReceiptDestination, type AgreementReceiptDestination } from '../components/AgreementReceiptDestinationDialog';
import { agreementService } from './agreementService';

const activeReceipts = new Set<string>();

/** All agreement entry points use this confirmation, never the historical source. */
export async function confirmAgreementReceipt(
  agreement: Agreement,
  installment: AgreementInstallment,
  amount: number,
  forgiveLateFee = false,
  selectedDestination?: AgreementReceiptDestination,
  paymentDate?: string,
): Promise<boolean> {
  const agreementId = safeUUID(agreement.id);
  const installmentId = safeUUID(installment.id);
  if (!agreementId || !installmentId || !Number.isFinite(amount) || amount <= 0) throw new Error('Recebimento inválido.');
  const key = agreementId + ':' + installmentId;
  if (activeReceipts.has(key)) return false;
  activeReceipts.add(key);
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user?.id) throw new Error('Sessão expirada. Entre novamente.');
    const destination = selectedDestination ?? await chooseAgreementReceiptDestination(agreementId);
    if (!destination) return false;
    await agreementService.processPayment(agreement, installment, amount, destination, data.user.id, forgiveLateFee, paymentDate);
    return true;
  } finally { activeReceipts.delete(key); }
}
