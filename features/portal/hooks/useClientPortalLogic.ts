import { useState, useEffect, useCallback } from 'react';
import { portalService } from '../../../services/portal.service';
import { mapLoanFromDB } from '../../../services/adapters/loanAdapter';
import { Loan } from '../../../types';
import { resolveDebtSummary } from '../mappers/portalDebtRules';
import { fetchWithRetry } from '../../../utils/fetchWithRetry';
import { assemblePortalContracts } from '../mappers/portalContractHydration';
import { serverErrorMessage } from '../../../i18n';

export const useClientPortalLogic = (initialToken: string, initialCode: string) => {
  const [isLoading, setIsLoading] = useState(true);
  const [portalError, setPortalError] = useState<string | null>(null);

  const [loggedClient, setLoggedClient] = useState<any>(null);
  const [clientContracts, setClientContracts] = useState<Loan[]>([]);
  const [portalDocuments, setPortalDocuments] = useState<any[]>([]);

  const [isSigning, setIsSigning] = useState(false);

  const hydratePortalLoan = useCallback((rawLoan: any, fallbackSignals: any[] = [], fallbackFiles: any[] = []) => {
    if (!rawLoan) return null;

    const rawInstallments =
      rawLoan.installments ??
      rawLoan.parcelas ??
      [];

    const rawAgreement =
      rawLoan.acordo_ativo ??
      rawLoan.activeAgreement ??
      null;

    const rawAgreementInstallments =
      rawLoan.parcelas_acordo ??
      rawLoan.acordo_parcelas ??
      rawAgreement?.acordo_parcelas ??
      rawAgreement?.installments ??
      [];

    const paymentSignals =
      rawLoan.paymentSignals ??
      rawLoan.payment_intents ??
      fallbackSignals;

    const loanId = rawLoan.id || rawLoan.loan_id || rawLoan.loanId;
    const portalFiles =
      rawLoan.portalFiles ??
      rawLoan.portal_files ??
      fallbackFiles.filter((file: any) => !loanId || file.loan_id === loanId || file.loanId === loanId);

    return mapLoanFromDB(
      { ...rawLoan, paymentSignals, portalFiles },
      rawInstallments,
      rawAgreement,
      rawAgreementInstallments
    );
  }, []);

  const loadFullPortalData = useCallback(async () => {
    if (!initialToken || !initialCode) return;

    setIsLoading(true);
    setPortalError(null);

    try {
      const clientData = await portalService.fetchClientByPortal(initialToken, initialCode);
      if (!clientData) throw new Error('Dados do cliente nao encontrados.');

      const rawContractsList = await portalService.fetchClientContractsByPortal(initialToken, initialCode);
      const normalizedContractsList = Array.isArray(rawContractsList) ? rawContractsList : [];

      const fullLoanData = await portalService.fetchFullLoanByPortal(initialToken, initialCode);

      const fallbackProfileId =
        normalizedContractsList[0]?.profile_id ||
        normalizedContractsList[0]?.profileId ||
        normalizedContractsList[0]?.owner_id ||
        normalizedContractsList[0]?.ownerId ||
        fullLoanData?.profile_id ||
        fullLoanData?.profileId ||
        fullLoanData?.owner_id ||
        fullLoanData?.ownerId;

      setLoggedClient({
        id: clientData.id,
        name: clientData.name,
        document: clientData.document || '',
        phone: clientData.phone,
        email: clientData.email,
        profileId: clientData.profile_id || clientData.profileId || clientData.owner_id || clientData.ownerId || fallbackProfileId,
      });

      const { installments, signals } = await portalService.fetchLoanDetailsByPortal(initialToken, initialCode);
      let files: any[] = [];
      try {
        files = await portalService.fetchPortalFiles(initialToken, initialCode);
      } catch (fileErr) {
        console.error('Erro ao buscar arquivos do portal:', fileErr);
      }

      const assembled = assemblePortalContracts(normalizedContractsList, fullLoanData, installments, signals, files);
      const hydratedContracts = assembled.map(row => hydratePortalLoan(row)).filter((contract): contract is Loan => !!contract);

      const validContracts: Loan[] = hydratedContracts.filter((contract) => {
        if (!contract) return false;

        if (contract.activeAgreement && (contract.activeAgreement.status === 'ACTIVE' || contract.activeAgreement.status === 'ATIVO')) {
          return true;
        }

        // Todos os contratos visíveis aparecem, inclusive quitados
        // (status próprio no cartão); arquivados/cancelados já são
        // filtrados pela RPC portal_status_allows_access.
        resolveDebtSummary(contract, contract.installments);
        return true;
      });

      const sortedContracts = validContracts.sort((a, b) => {
        const summaryA = resolveDebtSummary(a, a.installments);
        const summaryB = resolveDebtSummary(b, b.installments);

        const paidA = summaryA.pendingCount === 0;
        const paidB = summaryB.pendingCount === 0;
        if (paidA && !paidB) return 1;
        if (!paidA && paidB) return -1;

        if (summaryA.hasLateInstallments && !summaryB.hasLateInstallments) return -1;
        if (!summaryA.hasLateInstallments && summaryB.hasLateInstallments) return 1;

        const dateA = summaryA.nextDueDate?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const dateB = summaryB.nextDueDate?.getTime() ?? Number.MAX_SAFE_INTEGER;

        return dateA - dateB;
      });

      setClientContracts(sortedContracts);

      let docs: any[] = [];
      try {
        docs = await portalService.listDocuments(initialToken, initialCode);
        setPortalDocuments(docs);
      } catch (docErr) {
        console.error('Erro ao buscar documentos:', docErr);
      }

      await portalService.saveOfflineSnapshot(initialToken, initialCode, {
        clientData,
        contracts: assembled.filter(row => sortedContracts.some(contract => contract.id === row.id)),
        fullLoanData,
        installments,
        signals,
        files,
        documents: docs,
      });
    } catch (err: any) {
      console.error('Portal Load Error:', err);
      // Never mask a server-side integrity error with a cached financial snapshot.
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        setClientContracts([]);
        setPortalError(serverErrorMessage(err, 'Não foi possível conferir os contratos.'));
        return;
      }
      try {
        const snapshot = await portalService.loadOfflineSnapshot(initialToken, initialCode);
        if (snapshot?.payload) {
          const offlineClient = snapshot.payload.clientData || null;
          const offlineContractsRaw = Array.isArray(snapshot.payload.contracts) ? snapshot.payload.contracts : [];
          const offlineContracts = offlineContractsRaw
            .map((contract: any) => hydratePortalLoan(contract))
            .filter((contract): contract is Loan => !!contract);

          setLoggedClient(offlineClient);
          setClientContracts(offlineContracts);
          setPortalDocuments(Array.isArray(snapshot.payload.documents) ? snapshot.payload.documents : []);
          setPortalError(null);
        } else {
          setPortalError(serverErrorMessage(err, 'Nao foi possivel carregar os dados do portal.'));
        }
      } catch {
        setPortalError(serverErrorMessage(err, 'Nao foi possivel carregar os dados do portal.'));
      }
    } finally {
      setIsLoading(false);
    }
  }, [hydratePortalLoan, initialCode, initialToken]);

  useEffect(() => {
    loadFullPortalData();
  }, [loadFullPortalData, initialToken, initialCode]);

  useEffect(() => {
    const runSync = () => {
      portalService.syncPortalOfflineQueue()
        .then((result) => {
          if ((result?.synced || 0) > 0) {
            loadFullPortalData().catch((reloadErr) => {
              console.error('Erro ao recarregar portal apos sync:', reloadErr);
            });
          }
        })
        .catch((syncErr) => {
          console.error('Erro ao sincronizar fila offline do portal:', syncErr);
        });
    };

    runSync();
    if (typeof window !== 'undefined') {
      const onVisibility = () => {
        if (document.visibilityState === 'visible') runSync();
      };
      const intervalId = window.setInterval(runSync, 30000);
      window.addEventListener('online', runSync);
      document.addEventListener('visibilitychange', onVisibility);
      return () => {
        window.removeEventListener('online', runSync);
        document.removeEventListener('visibilitychange', onVisibility);
        window.clearInterval(intervalId);
      };
    }
    return () => {};
  }, [loadFullPortalData]);

  const handleSignDocument = async (docId: string, role: string = 'DEVEDOR') => {
    if (!loggedClient) return;
    setIsSigning(true);
    try {
      const missingInfo = await portalService.docMissingFields(initialToken, initialCode, docId) as any;

      if (!missingInfo || (missingInfo.can_sign !== true && (!Array.isArray(missingInfo.missing) || missingInfo.missing.length === 0))) {
        throw new Error('Documento indisponível para assinatura. Consulte o responsável.');
      }
      if (missingInfo && missingInfo.missing && missingInfo.missing.length > 0) {
        const patch: any = {};
        if (missingInfo.missing.includes('documento') && loggedClient.document) patch.documento = loggedClient.document;
        if (missingInfo.missing.includes('nome') && loggedClient.name) patch.nome = loggedClient.name;

        if (Object.keys(patch).length > 0) {
          await portalService.updateDocumentSnapshotFields(initialToken, initialCode, docId, patch);
        } else {
          alert('Existem informacoes faltantes no seu cadastro para assinar este documento. Por favor, entre em contato com o suporte.');
          setIsSigning(false);
          return;
        }
      }

      const verified = await portalService.docMissingFields(initialToken, initialCode, docId) as any;
      if (verified?.can_sign !== true) {
        throw new Error('O documento ainda possui pendências ou não está disponível para assinatura.');
      }

      let ip = '0.0.0.0';
      try {
        const res = await fetchWithRetry('https://api.ipify.org?format=json', { maxRetries: 1 });
        const d = await res.json();
        ip = d.ip;
      } catch {}

      await portalService.signDocument(
        initialToken,
        initialCode,
        docId,
        role,
        loggedClient.name,
        loggedClient.document,
        ip,
        navigator.userAgent
      );

      await loadFullPortalData();
      alert('Documento assinado com sucesso!');
    } catch (err: any) {
      console.error('Erro ao assinar:', err);
      alert(serverErrorMessage(err));
    } finally {
      setIsSigning(false);
    }
  };

  const handleViewDocument = async (docId: string) => {
    try {
      const doc = await portalService.fetchDocument(initialToken, initialCode, docId) as any;
      if (doc && doc.view_token) {
        window.open(`/portal/document/${doc.view_token}`, '_blank');
      }
    } catch (err) {
      console.error('Erro ao visualizar documento:', err);
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    if (!window.confirm('Tem certeza que deseja excluir este documento?')) return;
    try {
      await portalService.deleteDocument(docId);
      await loadFullPortalData();
    } catch (err: any) {
      console.error('Erro ao excluir documento:', err);
      alert(serverErrorMessage(err));
    }
  };

  return {
    isLoading,
    portalError,
    loggedClient,
    clientContracts,
    portalDocuments,
    loadFullPortalData,
    handleSignDocument,
    handleViewDocument,
    handleDeleteDocument,
    isSigning,
    activeToken: initialToken,
    setActiveToken: () => {},
  };
};
