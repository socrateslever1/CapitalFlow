import { useRef, useState } from 'react';
import type { CapitalSource, Client, Loan, UserProfile } from '../../types';
import type { CapitalAdvanceOrigin } from '../../domain/finance/capitalAdvanceOrigins';
import { projectedAvailability } from '../../domain/finance/contractFundingOrigin';
import { contractsService } from '../../services/contracts.service';
import { safeUUID } from '../../utils/uuid';
import { isLegacySimulatorModality } from './simulatorIntegrity';
import { prepareSimulatorContract, type SimulatorContractInput } from './prepareSimulatorContract';
import { serverErrorMessage } from '../../i18n';

interface SimulatorIssuanceInput extends Omit<SimulatorContractInput, 'client' | 'pixKey' | 'selectedWallet' | 'selectedSource'> {
  selectedWallet: CapitalAdvanceOrigin | undefined;
  selectedSource: CapitalSource | undefined;
  activeUser: UserProfile | null | undefined;
  clients: Client[];
  sources: CapitalSource[];
  selectedClient: Client | undefined;
  originValid: boolean;
  cardTermsValid: boolean;
  showToast: (msg: string, type?: 'success' | 'error') => void;
  fetchFullData: (id: string) => Promise<void>;
  onClose: () => void;
}

/** Per-mount operation lock and retry state; persistence remains in contractsService. */
export function useSimulatorContractIssuance(input: SimulatorIssuanceInput) {
  const { calculation, selectedClientId, selectedSourceId, selectedWallet, selectedSource, originChoice, profileId, selectedModality, interestFreeInstallment, customerMarginPercent, finePercent, dailyInterestPercent, interestRate, startDateStr, cardOrigin, cashOrigin, actualCardCount, fundingInstallmentValue, operatorAbsorbsInterest, fundingCalculationMode, actualFundingTotal, fundingInstallmentsCount, fundingMonthlyRate, supportsManualDate, manualDueDate, activeUser, clients, sources, selectedClient, originValid, cardTermsValid, showToast, fetchFullData, onClose } = input;
  const savingRef = useRef(false);
  const pendingIssue = useRef<{ fingerprint: string; loan: Loan } | null>(null);
  const [issueUncertain, setIssueUncertain] = useState(false);
  const [issueCommitted, setIssueCommitted] = useState(false);
  const [isSavingContract, setIsSavingContract] = useState(false);

  const handleCreateContract = async () => {
    if (!calculation.valid) return showToast('Revise os parâmetros da simulação.', 'error');
    if (!activeUser) return showToast('Você precisa estar logado para criar um contrato.', 'error');
    if (!selectedClient || !safeUUID(selectedClient.id) || !String(selectedClient.name || '').trim()) return showToast('Selecione um cliente para criar o contrato.', 'error');
    if (!originValid) return showToast('Selecione uma conta, cartão ou fonte disponível.', 'error');
    if (!cardTermsValid) return showToast('Revise o custo e o parcelamento do cartão.', 'error');

    if (isLegacySimulatorModality(selectedModality)) return showToast('Modalidade disponível apenas para simulação de contratos legados.', 'error');
    if (savingRef.current || issueCommitted) return;
    savingRef.current = true;
    setIsSavingContract(true);
    let committed = false;
    try {
      // Source-based issuance retains the existing legacy-safe path. Direct wallet resources use V2.
      const available = selectedWallet?.available ?? (selectedSource && Number.isFinite(Number(selectedSource.balance)) ? Number(selectedSource.balance) : null);
      const projected = projectedAvailability(available,cardOrigin ? actualFundingTotal : calculation.principal);
      if (projected != null && projected < 0) return showToast('Saldo ou limite insuficiente na origem para emitir este contrato. Aporte saldo, escolha outra origem ou reduza o valor.', 'error');
      const client = clients.find((item) => item.id === selectedClientId);
      const { candidate, fingerprint } = prepareSimulatorContract({
        calculation, selectedClientId, selectedSourceId, selectedWallet, selectedSource, originChoice, profileId, selectedModality, interestFreeInstallment, customerMarginPercent, finePercent, dailyInterestPercent, interestRate, startDateStr, cardOrigin, cashOrigin, actualCardCount, fundingInstallmentValue, operatorAbsorbsInterest, fundingCalculationMode, actualFundingTotal, fundingInstallmentsCount, fundingMonthlyRate, supportsManualDate, manualDueDate, client, pixKey: activeUser?.pixKey,
      });
      if (pendingIssue.current && pendingIssue.current.fingerprint !== fingerprint) throw new Error('Há uma emissão sem confirmação. Confira os contratos antes de iniciar outra.');
      const loanPayload = pendingIssue.current?.loan ?? candidate;
      pendingIssue.current = {fingerprint,loan:loanPayload};
      await contractsService.saveLoan(loanPayload, activeUser, sources, null);
      committed = true;
      setIssueCommitted(true);
      setIssueUncertain(false);
      showToast('Contrato criado com sucesso!', 'success');
      try { await fetchFullData(activeUser.id); } catch { showToast('Contrato registrado. Atualize o painel para consultar.', 'success'); }
      onClose();
    } catch (error: any) {
      console.error('Falha ao criar contrato', error);
      if (committed) return;
      if (pendingIssue.current) setIssueUncertain(true);
      showToast(pendingIssue.current ? 'Não foi possível confirmar a emissão. Confira seus contratos; repetir os mesmos dados reutiliza o identificador.' : serverErrorMessage(error, 'Não foi possível concluir a operação.'), 'error');
    } finally {
      savingRef.current = false;
      setIsSavingContract(false);
    }
  };

  return { handleCreateContract, issueUncertain, issueCommitted, isSavingContract };
}
