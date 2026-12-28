// src/hooks/controllers/useLoanController.ts
import { useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { contractsService } from '../../services/contracts.service';
import { demoService } from '../../services/demo.service';
import { ledgerService } from '../../services/ledger.service';
import { tinyService } from '../../services/tinyService';
import { getOrCreatePortalLink } from '../../utils/portalLink';
import { maintenanceService } from '../../services/maintenance.service';
import type { Loan, UserProfile, CapitalSource, Client, LedgerEntry } from '../../types';
import { isCapitalOnlyRecoveryLoan, withCapitalOnlyRecoveryState } from '../../utils/capitalOnlyRecovery';
import { markDeletedContract, markDeletedContracts } from '../../services/deletedContracts.service';
import { validateArchiveClassification } from '../../domain/credit/archivePolicy';
import { notifyWalletUpdated } from '../../utils/appSyncEvents';

const isUUID = (v: any) =>
  typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);

const safeOwnerId = (activeUser: UserProfile | null) => {
  if (!activeUser?.id) return null;
  const ownerId = (activeUser as any).supervisor_id || activeUser.id;
  return isUUID(ownerId) ? ownerId : null;
};

const pruneCache = (
  profileId: string | null | undefined,
  updater: (cache: any) => any
) => {
  if (!profileId || typeof localStorage === 'undefined') return;

  try {
    const key = `cm_cache_${profileId}`;
    const raw = localStorage.getItem(key);
    if (!raw) return;

    const parsed = JSON.parse(raw);
    localStorage.setItem(key, JSON.stringify(updater(parsed)));
  } catch (error) {
    console.warn('[LoanController] Falha ao atualizar cache local apos acao:', error);
  }
};

export const useLoanController = (
  activeUser: UserProfile | null,
  ui: any,
  sources: CapitalSource[],
  setSources: any,
  loans: Loan[],
  setLoans: any,
  clients: Client[],
  setClients: any,
  fetchFullData: (id: string) => Promise<void>,
  showToast: (msg: string, type?: 'success' | 'error') => void
) => {
  const capitalOnlyUpdatesInFlight = useRef(new Set<string>());
  const confirmationInFlight = useRef(false);
  const getOwnerId = () => safeOwnerId(activeUser);

  const applyLocalActionResult = async (type: string, targetId: string) => {
    const cacheIds = Array.from(new Set([getOwnerId(), activeUser?.id].filter(Boolean))) as string[];

    if (type === 'DELETE') {
      cacheIds.forEach((cacheId) => markDeletedContract(cacheId, targetId));
      setLoans((prev: Loan[]) => prev.filter((loan) => loan.id !== targetId));
      cacheIds.forEach((cacheId) => pruneCache(cacheId, (cache) => ({
        ...cache,
        loans: (cache.loans || []).filter((loan: Loan) => loan.id !== targetId),
      })));

      try {
        const { db } = await import('../../services/offline/adminOfflineStore');
        await Promise.all([
          db.contratos.delete(targetId),
          db.parcelas.where('loan_id').equals(targetId).delete(),
          db.transacoes.where('loan_id').equals(targetId).delete(),
          db.portal_files.where('loan_id').equals(targetId).delete(),
        ]);
      } catch (error) {
        console.warn('[LoanController] Falha ao limpar Dexie apos exclusao:', error);
      }
    }

    if (type === 'DELETE_CLIENT') {
      const removedLoanIds = loans
        .filter((loan) => loan.clientId === targetId)
        .map((loan) => loan.id);

      cacheIds.forEach((cacheId) => markDeletedContracts(cacheId, removedLoanIds));

      setClients((prev: Client[]) => prev.filter((client) => client.id !== targetId));
      setLoans((prev: Loan[]) => prev.filter((loan) => loan.clientId !== targetId));
      cacheIds.forEach((cacheId) => pruneCache(cacheId, (cache) => ({
        ...cache,
        clients: (cache.clients || []).filter((client: Client) => client.id !== targetId),
        loans: (cache.loans || []).filter((loan: Loan) => loan.clientId !== targetId),
      })));

      try {
        const { db } = await import('../../services/offline/adminOfflineStore');
        await Promise.all([
          db.clientes.delete(targetId),
          ...removedLoanIds.map((loanId) => db.contratos.delete(loanId)),
          ...removedLoanIds.map((loanId) => db.parcelas.where('loan_id').equals(loanId).delete()),
          ...removedLoanIds.map((loanId) => db.transacoes.where('loan_id').equals(loanId).delete()),
          ...removedLoanIds.map((loanId) => db.portal_files.where('loan_id').equals(loanId).delete()),
        ]);
      } catch (error) {
        console.warn('[LoanController] Falha ao limpar Dexie apos excluir cliente:', error);
      }
    }

    if (type === 'DELETE_SOURCE') {
      setSources((prev: CapitalSource[]) => prev.filter((source) => source.id !== targetId));
      cacheIds.forEach((cacheId) => pruneCache(cacheId, (cache) => ({
        ...cache,
        sources: (cache.sources || []).filter((source: CapitalSource) => source.id !== targetId),
      })));
    }
  };

  const handleSaveLoan = async (loan: Loan): Promise<void> => {
    if (!activeUser) throw new Error('Entre novamente para salvar o contrato.');

    if (activeUser.id === 'DEMO') {
      demoService.handleSaveLoan(loan, ui.editingLoan, sources, setSources, loans, setLoans, showToast);
      ui.closeModal();
      ui.setEditingLoan(null);
      return;
    }

    const ownerId = getOwnerId();
    if (!ownerId) throw new Error('Perfil inválido. Refaça o login.');

    try {
      if (!ui.editingLoan) await contractsService.assertClientCanBorrow(loan, loans);
      await contractsService.saveLoan(loan, activeUser, sources, ui.editingLoan);
    } catch (error) {
      console.error('[LoanController] Falha na persistência do contrato:', error);
      // Propaga a falha ao formulário: não se pode sinalizar sucesso sem confirmação do banco.
      throw error;
    }

    // A persistência terminou; erro na sincronização da lista não desfaz a gravação.
    notifyWalletUpdated();
    showToast(ui.editingLoan ? 'Contrato atualizado!' : 'Contrato salvo!', 'success');
    ui.closeModal();
    ui.setEditingLoan(null);
    try {
      await fetchFullData(ownerId);
    } catch (error) {
      console.error('[LoanController] Contrato salvo, mas falhou a atualização da lista:', error);
      showToast('Contrato salvo. Não foi possível atualizar a lista; recarregue a página para visualizar.', 'error');
    }
  };

  const handleSaveNote = async () => {
    if (!activeUser || !ui.noteModalLoan) return;

    if (activeUser.id === 'DEMO') {
      setLoans(loans.map((l) => (l.id === ui.noteModalLoan?.id ? { ...l, notes: ui.noteText } : l)));
      showToast('Anotação salva (Demo)', 'success');
      ui.closeModal();
      ui.setNoteText('');
      return;
    }

    const ownerId = getOwnerId();
    if (!ownerId) {
      showToast('Perfil inválido. Refaça o login.', 'error');
      return;
    }

    try {
      // ✅ Tenta salvar no Tiny Cloud (opcional, não bloqueia se falhar)
      try {
        await tinyService.saveNote(ui.noteText);
      } catch (tinyErr) {
        console.warn('Tiny Cloud save skipped or failed:', tinyErr);
      }
      
      // ✅ Persistência principal no Supabase
      await contractsService.saveNote(ui.noteModalLoan.id, ui.noteText);
      
      showToast('Anotação salva com sucesso!', 'success');
      ui.closeModal();
      ui.setNoteText('');
      await fetchFullData(ownerId);
    } catch (e: any) {
      console.error('Save note error:', e);
      showToast('Erro ao salvar no banco de dados', 'error');
    }
  };

  const handleReviewSignal = async (signalId: string, nextStatus: 'APROVADO' | 'NEGADO') => {
    if (!activeUser) return;

    const ownerId = getOwnerId();
    if (!ownerId) {
      showToast('Perfil inválido. Refaça o login.', 'error');
      return;
    }

    try {
      const note =
        window.prompt(nextStatus === 'APROVADO' ? 'Observação (opcional):' : 'Motivo/observação (opcional):') || null;

      // ✅ payment_intents: filtra por profile_id = DONO (ownerId)
      const { error } = await supabase
        .from('payment_intents')
        .update({
          status: nextStatus,
          reviewed_at: new Date().toISOString(),
          review_note: note,
        })
        .eq('id', signalId)
        .eq('profile_id', ownerId);

      if (error) throw error;

      await fetchFullData(ownerId);
      showToast(nextStatus === 'APROVADO' ? 'Pagamento aprovado.' : 'Pagamento negado.', 'success');
    } catch (e: any) {
      showToast(e?.message || 'Falha ao atualizar status.', 'error');
    }
  };

  const handleGenerateLink = async (loan: Loan) => {
    try {
      const client = clients.find((c) => c.id === loan.clientId);
      const accessCode = (client as any)?.access_code || (client as any)?.accessCode;

      let url = await getOrCreatePortalLink(loan.id);
      // O getOrCreatePortalLink já inclui o &code=SHORTCODE gerado/recuperado do contrato.
      // Não devemos adicionar outro code do cliente para evitar duplicidade ou conflito.
      
      await navigator.clipboard.writeText(url);
      showToast('Link do Portal copiado!', 'success');
    } catch (e: any) {
      console.error(e);
      showToast('Erro ao gerar link do portal.', 'error');
    }
  };

  const openConfirmation = (config: any) => {
    // No implicit movement of cash when archiving or deleting a contract.
    ui.setRefundChecked(false);
    // Confirmação sempre nomeia o item: ninguém exclui "isto" no escuro.
    const target = config.target;
    const targetId = typeof target === 'string' ? target : target?.id;
    const itemName = target?.debtorName || target?.clientName || target?.name
      || clients.find((c) => c.id === targetId)?.name
      || sources.find((s) => s.id === targetId)?.name
      || loans.find((l) => l.id === targetId)?.debtorName;
    if (itemName && !String(config.message || '').includes(itemName)) {
      const verb = String(config.type || '').includes('DELETE') ? 'Excluir' : 'Confirmar em';
      config = { ...config, message: `${verb} ${itemName}? ${config.message || 'Esta ação não pode ser desfeita.'}` };
    }

    // Exibe estorno por padrão em DELETE/ARCHIVE
    const shouldShowRefund = config.type === 'DELETE';

    ui.setConfirmation({
      ...config,
      showRefundOption: config.showRefundOption ?? shouldShowRefund,
    });

    ui.openModal('CONFIRMATION');
  };

  const executeConfirmation = async () => {
    if (!ui.confirmation || !activeUser || confirmationInFlight.current) return;
    if (['ARCHIVE', 'RECLASSIFY_ARCHIVE'].includes(ui.confirmation.type)) {
      const validation = validateArchiveClassification(ui.confirmation.archiveReason, ui.confirmation.archiveNote);
      if (validation) {
        showToast(validation, 'error');
        return;
      }
    }
    confirmationInFlight.current = true;
    ui.setIsSaving(true);

    if (activeUser.id === 'DEMO') {
      demoService.executeAction(
        ui.confirmation.type,
        ui.confirmation.target,
        loans,
        setLoans,
        clients,
        setClients,
        sources,
        setSources,
        showToast
      );
      ui.closeModal();
      confirmationInFlight.current = false;
      ui.setIsSaving(false);
      return;
    }

    const ownerId = getOwnerId();
    if (!ownerId) {
      showToast('Perfil inválido. Refaça o login.', 'error');
      confirmationInFlight.current = false;
      ui.setIsSaving(false);
      return;
    }

    let succeeded = false;
    try {
      // Se tiver callback de confirmação personalizada, executa e encerra
      if (ui.confirmation.onConfirm) {
          await ui.confirmation.onConfirm();
          if (ui.confirmation.successMessage) {
              showToast(ui.confirmation.successMessage, 'success');
          }
          succeeded = true;
          return;
      }

      if (ui.confirmation.type === 'REVERSE_TRANSACTION') {
        await ledgerService.reverseTransaction(
          ui.confirmation.target as LedgerEntry,
          activeUser,
          ui.confirmation.extraData
        );
        showToast('Transação estornada com sucesso!', 'success');
      } else {
        const target = ui.confirmation.target;
        if (!target) throw new Error('Alvo da ação não definido.');

        const targetId = typeof target === 'string' ? target : target.id;

        if (!targetId || targetId === 'undefined' || typeof targetId !== 'string') {
          throw new Error('ID inválido para execução. Tente recarregar a página.');
        }

        const msg = await ledgerService.executeLedgerAction({
          type: ui.confirmation.type,
          targetId,
          loan: typeof target === 'string' ? undefined : target,
          activeUser,
          sources,
          refundChecked: ui.confirmation.showRefundOption ? ui.refundChecked : false,
          archiveReason: ui.confirmation.archiveReason,
          archiveNote: ui.confirmation.archiveNote,
        });

        await applyLocalActionResult(ui.confirmation.type, targetId);
        showToast(msg, 'success');
      }
      succeeded = true;
    } catch (err: any) {
      if (!String(ui.confirmation.type || '').includes('DELETE_CLIENT')) {
        showToast('Erro ao executar ação: ' + (err?.message || 'desconhecido'), 'error');
      }
    } finally {
      confirmationInFlight.current = false;
      ui.setIsSaving(false);
      if (succeeded) ui.closeModal();
      
      // ✅ Se o alvo da ação era o contrato selecionado, limpa-o e volta pro início
      if (succeeded && ui.selectedLoanId && (typeof ui.confirmation.target === 'string' ? ui.confirmation.target === ui.selectedLoanId : ui.confirmation.target?.id === ui.selectedLoanId)) {
        ui.setSelectedLoanId(null);
        // Não podemos usar routerNavigate direto aqui sem o hook, mas o App.tsx cuidará da limpeza de URL ao ver selectedLoanId=null se ajustarmos
      }
      
      if (succeeded) {
        try {
          await fetchFullData(ownerId);
        } catch (syncErr) {
          console.warn('[LoanController] Acao concluida, mas a sincronizacao posterior falhou:', syncErr);
        }
      }
    }
  };

  const openReverseTransaction = (t: LedgerEntry, loan: Loan) => {
    openConfirmation({
      type: 'REVERSE_TRANSACTION',
      target: t,
      title: 'Confirmar Estorno?',
      message: `Deseja desfazer o lançamento de R$ ${t.amount.toFixed(
        2
      )}? Isso reajustará o saldo devedor do contrato e o caixa.`,
      extraData: loan,
    });
  };

  const handleExportExtrato = (loan: Loan) => {
    try {
      const ledger = loan.ledger || [];
      const csvContent = [
        ['Data', 'Tipo', 'Categoria', 'Valor', 'Principal', 'Juros', 'Multa', 'Notas'].join(','),
        ...ledger.map(t => [
          new Date(t.date).toLocaleDateString(),
          t.type,
          t.category || 'GERAL',
          t.amount.toFixed(2),
          (t.principalDelta || 0).toFixed(2),
          (t.interestDelta || 0).toFixed(2),
          (t.lateFeeDelta || 0).toFixed(2),
          `"${(t.notes || '').replace(/"/g, '""')}"`
        ].join(','))
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `extrato_${loan.debtorName}_${loan.id}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast('Extrato exportado!', 'success');
    } catch (e) {
      showToast('Erro ao exportar extrato', 'error');
    }
  };

  const handleActivateLoan = (loan: Loan) => {
    openConfirmation({
      type: 'ACTIVATE',
      target: loan,
      title: 'Reativar Contrato?',
      message: 'O contrato e seu acordo (se houver) voltarão ao estado ATIVO.',
      showRefundOption: false
    });
  };

  const handleToggleCapitalOnlyRecovery = async (loan: Loan) => {
    if (!activeUser) return;
    if (capitalOnlyUpdatesInFlight.current.has(loan.id)) return;
    const ownerId = getOwnerId();
    if (!ownerId) {
      showToast('Perfil invalido. Refaca o login.', 'error');
      return;
    }

    const enabled = !isCapitalOnlyRecoveryLoan(loan);
    capitalOnlyUpdatesInFlight.current.add(loan.id);
    try {
      await contractsService.setCapitalOnlyRecovery(loan, enabled, activeUser);
      setLoans((previous: Loan[]) => previous.map((item) =>
        item.id === loan.id ? withCapitalOnlyRecoveryState(item, enabled) : item
      ));
      const cacheIds = Array.from(new Set([ownerId, activeUser.id]));
      cacheIds.forEach((cacheId) => pruneCache(cacheId, (cache) => ({
        ...cache,
        loans: (cache.loans || []).map((item: Loan) =>
          item.id === loan.id ? withCapitalOnlyRecoveryState(item, enabled) : item
        ),
      })));
      try {
        const { db } = await import('../../services/offline/adminOfflineStore');
        const storedLoan = await db.contratos.get(loan.id);
        if (storedLoan) {
          const updatedLoan = withCapitalOnlyRecoveryState({ ...loan, notes: storedLoan.notes }, enabled);
          await db.contratos.update(loan.id, {
            capital_only_recovery: enabled,
            notes: updatedLoan.notes,
          });
        }
      } catch (cacheError) {
        console.warn('[LoanController] Falha ao atualizar cache de Somente Capital:', cacheError);
      }
      showToast(
        enabled
          ? 'Recebimento somente do capital ativado. Juros e encargos foram preservados para restauração.'
          : 'Cobrança normal restaurada com os juros e encargos preservados.',
        'success'
      );
      await fetchFullData(ownerId);
    } catch (e: any) {
      showToast(e?.message || 'Falha ao atualizar Somente Capital.', 'error');
    } finally {
      capitalOnlyUpdatesInFlight.current.delete(loan.id);
    }
  };

  const handleRecalculateAll = async () => {
    if (!activeUser) return;
    const ownerId = getOwnerId();
    if (!ownerId) return;

    ui.setIsProcessingPayment(true); // Reutiliza o estado de processamento para mostrar loader
    try {
      showToast('Iniciando recalculo completo...', 'success');
      
      // 🕵️ DEBUG: Detalha o lucro por contrato no console para conferência
      console.group('--- DETALHAMENTO DE LUCRO (RECALCULO) ---');
      let debugTotal = 0;
      loans.filter(l => !(l.debtorName || '').toLowerCase().includes('teste')).forEach(loan => {
        let loanProfit = 0;
        (loan.ledger || []).forEach(t => {
          if (t.type?.includes('PAYMENT') || t.type === 'ESTORNO' || t.type === 'AGREEMENT_PAYMENT_REVERSED') {
            loanProfit += (Number(t.interestDelta || 0) + Number(t.lateFeeDelta || 0));
          }
        });
        if (loanProfit !== 0) {
          console.log(`Contrato: ${loan.debtorName} | Lucro: R$ ${loanProfit.toFixed(2)}`);
          debugTotal += loanProfit;
        }
      });
      console.log(`LUCRO BRUTO TOTAL ENCONTRADO NO LEDGER: R$ ${debugTotal.toFixed(2)}`);
      console.groupEnd();

      // 1. Recalcula estados dos empréstimos
      await maintenanceService.recalculateAllLoans(loans);
      
      // Saldo da Caixa Livre é mantido pelas operações financeiras transacionais.
      // O recálculo de contratos não deve reconstruí-lo a partir de um ledger parcial.
      await fetchFullData(ownerId);
      showToast('Contratos recalculados. O saldo da Caixa Livre não foi alterado.', 'success');
    } catch (e: any) {
      console.error(e);
      showToast('Erro no recalculo: ' + e.message, 'error');
    } finally {
      ui.setIsProcessingPayment(false);
    }
  };

  return {
    handleSaveLoan,
    handleSaveNote,
    handleReviewSignal,
    handleGenerateLink,
    handleExportExtrato,
    handleActivateLoan,
    handleToggleCapitalOnlyRecovery,
    handleRecalculateAll,
    openConfirmation,
    executeConfirmation,
    openReverseTransaction,
  };
};
