import { AppIcon } from '../components/icons/AppIcons';
import { PersonGlyph } from '../components/ui/PersonGlyph';
import React from 'react';
import { Search, Edit, Trash2, CheckSquare, Square, XCircle, MapPin, Phone, Users, ShieldAlert, ShieldCheck, Link2, Copy, Check, X, FileSearch, FileSignature, Send, ExternalLink, Loader2, Clock, AlertCircle, MessageCircle } from 'lucide-react';
import { Client, Loan, UserProfile } from '../types';
import { formatMoney, formatShortName, maskPhone, maskDocument, maskPhonePartial, maskDocumentPartial, parseCurrency } from '../utils/formatters';
import { parseDateOnlyUTC, todayDateOnlyUTC } from '../utils/dateHelpers';
import { clientHasCapitalOnlyRecovery } from '../utils/capitalOnlyRecovery';
import { loanEngine } from '../domain/loanEngine';
import { calculateRiskProfile } from '../domain/finance/riskAnalysis';
import { clientRegistrationService } from '../services/clientRegistration.service';
import { clientPreContractService } from '../services/clientPreContract.service';
import { witnessService } from '../features/legal/services/witness.service';
import { supabase } from '../lib/supabase';
import { getOrCreatePortalLink } from '../utils/portalLink';
import { buildPublicAppUrl } from '../utils/publicAppUrl';
import { copyToClipboard } from '../utils/clipboard';
import { Tooltip } from '../components/ui/Tooltip';
import { ClientLegalDocumentsPanel } from '../features/legal/components/ClientLegalDocumentsPanel';
import { PageHeader } from '../components/ui/PageHeader';

interface ClientsPageProps {
  profileId: string;
  filteredClients: Client[];
  loans: Loan[];
  clientSearchTerm: string;
  setClientSearchTerm: (term: string) => void;
  openClientModal: (client?: Client) => void;
  openConfirmation: (config: any) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  // Bulk actions props
  isBulkDeleteMode: boolean;
  toggleBulkDeleteMode: () => void;
  selectedClientsToDelete: string[];
  toggleClientSelection: (id: string) => void;
  executeBulkDelete: () => void;
  onDeleteClient: (id: string) => void;
  goBack?: () => void;
  onRefresh: () => Promise<void>;
  activeUser: UserProfile | null;
}

export const ClientsPage: React.FC<ClientsPageProps & { isStealthMode?: boolean }> = ({
  profileId, filteredClients, loans, clientSearchTerm, setClientSearchTerm,
  openClientModal, openConfirmation, showToast,
  isBulkDeleteMode, toggleBulkDeleteMode, selectedClientsToDelete, toggleClientSelection, executeBulkDelete,
  onDeleteClient,
  goBack,
  isStealthMode,
  onRefresh,
  activeUser
}) => {
  const today = todayDateOnlyUTC();
  const [reviewingClientId, setReviewingClientId] = React.useState<string | null>(null);
  const [creatingLink, setCreatingLink] = React.useState(false);
  const [registrationLink, setRegistrationLink] = React.useState<string | null>(null);

  const [preContractClient, setPreContractClient] = React.useState<Client | null>(null);
  const [preContractForm, setPreContractForm] = React.useState({ amount: '', dueDate: '', notes: '', witness1Name: '', witness1Doc: '', witness2Name: '', witness2Doc: '' });
  const [preContractBusy, setPreContractBusy] = React.useState(false);
  const [preContractResult, setPreContractResult] = React.useState<{ portalUrl: string; signUrl: string } | null>(null);

  const [documentClient, setDocumentClient] = React.useState<Client | null>(null);
  const [selectedClient, setSelectedClient] = React.useState<Client | null>(null);
  const [registrationDocuments, setRegistrationDocuments] = React.useState<Awaited<ReturnType<typeof clientRegistrationService.getDocumentUrls>>>([]);
  const [loadingDocuments, setLoadingDocuments] = React.useState(false);
  const [clientLegalDocs, setClientLegalDocs] = React.useState<any[]>([]);

  React.useEffect(() => {
    let active = true;
    let lastFetchedAt = 0;
    const DOC_REFRESH_COOLDOWN_MS = 60_000;
    const fetchDocs = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastFetchedAt < DOC_REFRESH_COOLDOWN_MS) return;
      lastFetchedAt = now;
      try {
        const { data } = await supabase
          .from('documentos_juridicos')
          .select('id,status,status_assinatura,observacoes,cpf_devedor,nome_devedor,snapshot,updated_at')
          .order('updated_at', { ascending: false });
        if (active && data) setClientLegalDocs(data);
      } catch {}
    };
    void fetchDocs(true);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void fetchDocs(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const getClientDocAlert = React.useCallback((client: Client) => {
    const cDoc = String((client as any).document || (client as any).cpf || (client as any).cpf_cnpj || '').replace(/\D/g, '');
    const cName = String(client.name || '').toLowerCase().trim();

    const clientDocs = clientLegalDocs.filter(d => {
      const dDoc = String(d.snapshot?.debtorDoc || d.cpf_devedor || '').replace(/\D/g, '');
      if (cDoc && dDoc && cDoc === dDoc) return true;
      const dName = String(d.snapshot?.debtorName || d.snapshot?.client_name || d.nome_devedor || '').toLowerCase().trim();
      if (cName && dName && (cName.includes(dName) || dName.includes(cName))) return true;
      return false;
    });

    const refused = clientDocs.find(d => ['RECUSADO', 'RECUSA'].includes(String(d.status_assinatura || d.status || '').toUpperCase()));
    if (refused) {
      return {
        type: 'RECUSADO',
        label: 'CONTRATO RECUSADO',
        reason: refused.observacoes || refused.snapshot?.client_refusal_reason || 'Cliente recusou o contrato enviado.'
      };
    }

    const adjustment = clientDocs.find(d => ['AJUSTE_SOLICITADO', 'AJUSTE'].includes(String(d.status_assinatura || d.status || '').toUpperCase()));
    if (adjustment) {
      return {
        type: 'AJUSTE_SOLICITADO',
        label: 'AJUSTE SOLICITADO',
        reason: adjustment.observacoes || adjustment.snapshot?.client_adjustment_request || 'Cliente solicitou ajustes no contrato.'
      };
    }

    const pending = clientDocs.find(d => ['PENDENTE', 'EM_ASSINATURA'].includes(String(d.status_assinatura || d.status || '').toUpperCase()));
    if (pending) {
      return {
        type: 'PENDENTE',
        label: 'MINUTA ENVIADA',
        reason: 'Aguardando aprovação / assinatura do cliente.'
      };
    }

    return null;
  }, [clientLegalDocs]);

  const reviewRegistration = async (client: Client, status: 'APPROVED' | 'REJECTED') => {
    if (status === 'REJECTED' && !window.confirm(`Negar o cadastro de ${client.name}? Ele sairá da carteira de clientes.`)) return;
    setReviewingClientId(client.id);
    try {
      await clientRegistrationService.review(client.id, status);
      showToast(status === 'APPROVED' ? 'Cliente aprovado.' : 'Cadastro negado e removido da carteira.', 'success');
      await onRefresh();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Falha ao concluir análise.', 'error');
    } finally {
      setReviewingClientId(null);
    }
  };

  const copyRegistrationLink = async (link: string) => {
    try {
      const ok = await copyToClipboard(link);
      if (ok) {
        showToast('Link de inscrição copiado.', 'success');
      } else {
        showToast('Link criado. Copie-o no campo exibido.', 'info');
      }
    } catch {
      showToast('Link criado. Copie-o no campo exibido.', 'info');
    }
  };

  const createRegistrationLink = async () => {
    setCreatingLink(true);
    try {
      const result = await clientRegistrationService.createLink(profileId);
      setRegistrationLink(result.url);
      await copyRegistrationLink(result.url);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Falha ao criar link.', 'error');
    } finally { setCreatingLink(false); }
  };

  const copyClientPortalLink = async (client: Client) => {
    try {
      // 1. Para clientes já cadastrados que já possuem contratos de empréstimo: usa prioritariamente o link do portal do contrato existente
      const clientLoans = loans.filter((l) => l.clientId === client.id && !l.isArchived);
      const existingLoan = clientLoans.find((l: any) => l.portalToken || l.portal_token || l.id);

      if (existingLoan) {
        const token = (existingLoan as any).portalToken || (existingLoan as any).portal_token;
        const code = (existingLoan as any).portalCode || (existingLoan as any).portal_shortcode || (existingLoan as any).portalShortcode;
        
        if (token && code) {
          const portalUrl = buildPublicAppUrl('/', { portal: String(token), portal_code: String(code) });
          await copyToClipboard(portalUrl);
          showToast(`Link do portal de ${formatShortName(client.name)} copiado com sucesso!`, 'success');
          return;
        }

        if (existingLoan.id) {
          const portalUrl = await getOrCreatePortalLink(existingLoan.id);
          await copyToClipboard(portalUrl);
          showToast(`Link do portal de ${formatShortName(client.name)} copiado com sucesso!`, 'success');
          return;
        }
      }

      // 2. Para novos clientes/prospects sem contratos ativos: busca/gera o link de acesso único
      const result = await clientRegistrationService.createClientAccessLink(client.id, {
        profileId,
        document: client.document,
        phone: client.phone,
      });

      if (result?.url) {
        await copyToClipboard(result.url);
        showToast(`Link do portal de ${formatShortName(client.name)} copiado com sucesso!`, 'success');
      } else {
        throw new Error('Link não disponível para este cliente.');
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Falha ao obter link do cliente.', 'error');
    }
  };

  const openRegistrationDocuments = async (client: Client) => {
    setDocumentClient(client);
    setLoadingDocuments(true);
    try {
      const documents = await clientRegistrationService.getDocumentUrls(client.id);
      setRegistrationDocuments(documents);
      if (!documents.length) showToast('Esta inscrição não possui documentos.', 'info');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Falha ao abrir documentos.', 'error');
    } finally {
      setLoadingDocuments(false);
    }
  };

  const openPreContractModal = async (client: Client) => {
    setPreContractClient(client);
    setPreContractResult(null);

    let w1Name = '';
    let w1Doc = '';
    let w2Name = '';
    let w2Doc = '';

    try {
      const dbWitnesses = await witnessService.list(profileId);
      if (dbWitnesses && dbWitnesses.length > 0) {
        if (dbWitnesses[0]) {
          w1Name = dbWitnesses[0].name || '';
          w1Doc = dbWitnesses[0].document || '';
        }
        if (dbWitnesses[1]) {
          w2Name = dbWitnesses[1].name || '';
          w2Doc = dbWitnesses[1].document || '';
        }
      }
    } catch {
      // Ignore
    }

    if (!w1Name && !w2Name) {
      try {
        const { data: lastDoc } = await supabase
          .from('documentos_juridicos')
          .select('snapshot')
          .not('snapshot', 'is', null)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        const snap = lastDoc?.snapshot as any;
        const snapWitnesses = Array.isArray(snap?.witnesses) ? snap.witnesses : [];
        if (snapWitnesses[0] || snap?.witness1Name) {
          w1Name = snapWitnesses[0]?.name || snap?.witness1Name || '';
          w1Doc = snapWitnesses[0]?.document || snapWitnesses[0]?.documento || snap?.witness1Doc || '';
        }
        if (snapWitnesses[1] || snap?.witness2Name) {
          w2Name = snapWitnesses[1]?.name || snap?.witness2Name || '';
          w2Doc = snapWitnesses[1]?.document || snapWitnesses[1]?.documento || snap?.witness2Doc || '';
        }
      } catch {
        // Ignore
      }
    }

    setPreContractForm({
      amount: '',
      dueDate: '',
      notes: '',
      witness1Name: w1Name,
      witness1Doc: w1Doc,
      witness2Name: w2Name,
      witness2Doc: w2Doc,
    });
  };

  const createPreContract = async () => {
    if (!preContractClient || !activeUser) return;
    setPreContractBusy(true);
    try {
      const amount = parseCurrency(preContractForm.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Valor inválido.');

      if (preContractForm.witness1Name.trim()) {
        witnessService.save({ id: '', name: preContractForm.witness1Name, document: preContractForm.witness1Doc }, profileId).catch(() => {});
      }
      if (preContractForm.witness2Name.trim()) {
        witnessService.save({ id: '', name: preContractForm.witness2Name, document: preContractForm.witness2Doc }, profileId).catch(() => {});
      }

      const result = await clientPreContractService.create({
        clientId: preContractClient.id,
        amount,
        dueDate: preContractForm.dueDate || undefined,
        notes: preContractForm.notes || undefined,
        operatorProfileId: activeUser.id,
        witness1Name: preContractForm.witness1Name || undefined,
        witness1Doc: preContractForm.witness1Doc || undefined,
        witness2Name: preContractForm.witness2Name || undefined,
        witness2Doc: preContractForm.witness2Doc || undefined,
      });

      setPreContractResult({ portalUrl: result.portalUrl, signUrl: result.signUrl });
      showToast('Pré-contrato criado com sucesso.', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Falha ao criar pré-contrato.', 'error');
    } finally {
      setPreContractBusy(false);
    }
  };

  const getLoanOpenAmount = (loan: Loan) => {
    const loanStatus = String((loan as any).status || '').toUpperCase();
    if (['PAID', 'PAGO', 'QUITADO', 'QUITADA', 'FINALIZADO'].includes(loanStatus)) return 0;

    const engineTotal = loanEngine.computeRemainingBalance(loan).totalRemaining;
    if (engineTotal > 0.5) return engineTotal;

    const hasInstallments = (loan.installments || []).length > 0;
    const installmentTotal = (loan.installments || []).reduce((total, inst: any) => {
      const status = String(inst?.status || '').toUpperCase();
      if (['PAID', 'PAGO', 'QUITADO', 'CANCELADO', 'RENEGOCIADO'].includes(status)) return total;

      return total +
        Number(inst?.principalRemaining || 0) +
        Number(inst?.interestRemaining || 0) +
        Number(inst?.lateFeeAccrued || 0);
    }, 0);

    return installmentTotal > 0.5
      ? installmentTotal
      : hasInstallments
        ? 0
      : Number((loan as any).totalDebt || (loan as any).currentDebt || loan.totalToReceive || loan.principal || 0);
  };

  const getNextOpenDueDate = (loan: Loan) => {
    const next = (loan.installments || []).find((inst: any) => {
      const status = String(inst?.status || '').toUpperCase();
      if (['PAID', 'PAGO', 'QUITADO', 'CANCELADO', 'RENEGOCIADO'].includes(status)) return false;

      const open =
        Number(inst?.principalRemaining || 0) +
        Number(inst?.interestRemaining || 0) +
        Number(inst?.lateFeeAccrued || 0);

      return open > 0.5;
    });

    return (next as any)?.dueDate ? parseDateOnlyUTC((next as any).dueDate) : null;
  };

  const getClientContractIndicators = (client: Client) => {
    return loans
      .filter((loan) => {
        if (loan.isArchived) return false;
        // Valores financeiros nunca podem ser atribuídos por nome ou documento
        // semelhante. O vínculo contratual válido é exclusivamente client_id.
        return Boolean(loan.clientId) && loan.clientId === client.id;
      })
      .map((loan) => ({ loan, amount: getLoanOpenAmount(loan) }))
      .filter(({ amount }) => amount > 0.5)
      .map(({ loan, amount }, index) => {
      const due = getNextOpenDueDate(loan);
      const diffDays = due ? Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) : null;
      const status = due && due.getTime() < today.getTime()
        ? 'OVERDUE'
        : diffDays !== null && diffDays >= 0 && diffDays <= 3
          ? 'DUE_SOON'
          : 'OK';

      const colorClass = status === 'OVERDUE'
        ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
        : status === 'DUE_SOON'
          ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
          : 'border-blue-500/40 bg-blue-500/10 text-blue-300';

      return {
        id: loan.id,
        label: `${index + 1}. ${formatMoney(amount, isStealthMode)}`,
        colorClass,
      };
    });
  };

  const RISK_LEVEL_LABEL: Record<string, string> = { CRITICO: 'CRÍTICO', ALTO: 'ALTO', MODERADO: 'MODERADO', BAIXO: 'BAIXO' };
  const getClientRiskProfile = (client: Client) => {
    // Mesmo critério da etiqueta de contratos: só contratos não arquivados com saldo em aberto.
    // Sem contrato em aberto, o card mostra "Sem histórico" em vez de um risco herdado.
    const clientLoans = loans.filter((loan) =>
      Boolean(loan.clientId) && loan.clientId === client.id && !loan.isArchived && getLoanOpenAmount(loan) > 0.5,
    );
    if (clientLoans.length === 0) return null;
    return clientLoans
      .map((loan) => calculateRiskProfile(loan))
      .reduce((worst, current) => current.score > worst.score ? current : worst);
  };

  return (
    <div className="space-y-4 animate-in fade-in">
        <PageHeader iconClassName="border-slate-700/70 bg-slate-900 shadow-black/30"
          className="pb-3"
          stackActionsUntilLg
          icon={<AppIcon name="clients" size={28} />}
          title={<>Carteira de <span className="text-blue-500">Clientes</span></>}
          subtitle="Gestão de base ativa"
          actions={<div className="grid grid-cols-3 items-stretch gap-1.5 w-full lg:w-auto">
                <button type="button" onClick={createRegistrationLink} disabled={creatingLink} className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1.5 whitespace-normal text-center rounded-lg border border-slate-700 bg-slate-800 px-1.5 text-[10px] font-black uppercase tracking-wide text-blue-300 transition-all hover:border-blue-500 disabled:opacity-50" title="Criar link público de inscrição">
                    <AppIcon name="portal" size={16} />
                    <span>Link de inscrição</span>
                </button>
                {isBulkDeleteMode ? (
                    <div className="col-span-2 grid grid-cols-2 items-center gap-1.5 animate-in fade-in slide-in-from-right">
                        <button onClick={executeBulkDelete} disabled={selectedClientsToDelete.length === 0} className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1.5 whitespace-normal text-center rounded-lg bg-rose-600 px-1.5 text-[10px] font-black uppercase tracking-wide text-white shadow-lg transition-all hover:bg-rose-500 disabled:opacity-50">
                            <AppIcon name="trash" size={15} onColor /> Confirmar ({selectedClientsToDelete.length})
                        </button>
                        <button onClick={toggleBulkDeleteMode} className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1.5 whitespace-normal text-center rounded-lg bg-slate-800 px-1.5 text-[10px] font-black uppercase tracking-wide text-white transition-all hover:bg-slate-700">
                            <XCircle size={15}/> Cancelar
                        </button>
                    </div>
                ) : (
                    <>
                        <button onClick={toggleBulkDeleteMode} className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1.5 whitespace-normal text-center rounded-lg border border-slate-700 bg-slate-800 px-1.5 text-[10px] font-black uppercase tracking-wide text-rose-400 transition-all hover:border-rose-500 hover:bg-rose-900/20">
                            <AppIcon name="trash" size={15} /> Excluir Vários
                        </button>
                        <button onClick={() => openClientModal()} className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1.5 whitespace-normal text-center rounded-lg bg-blue-600 px-1.5 text-[10px] font-black uppercase tracking-wide text-white shadow-lg shadow-blue-600/20 transition-all hover:bg-blue-500">
                            <AppIcon name="userPlus" size={16} onColor /> Novo Cliente
                        </button>
                    </>
                )}
            </div>}
        />

        {registrationLink && <div className="flex items-center gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 p-2"><input readOnly value={registrationLink} onFocus={(event) => event.currentTarget.select()} className="min-w-0 flex-1 bg-transparent px-2 text-xs text-blue-100 outline-none"/><button type="button" className="p-2 text-blue-300" title="Copiar link" onClick={() => void copyRegistrationLink(registrationLink)}><Copy size={16}/></button></div>}

        <label className="flex h-10 w-full items-center gap-3 rounded-lg border border-slate-800 bg-slate-900 px-4 transition-colors focus-within:border-blue-500/60 focus-within:bg-slate-900/90 md:max-w-xl">
            <Search className="shrink-0 text-slate-500" size={18}/>
            <input
              type="search"
              aria-label="Buscar cliente"
              placeholder="Buscar cliente..."
              className="h-full min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
              value={clientSearchTerm}
              onChange={(event) => setClientSearchTerm(event.target.value)}
            />
        </label>

        {filteredClients.filter((client) => client.registration_status !== 'REJECTED').length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/50 px-5 py-10 text-center">
            <p className="text-sm font-bold text-white">{clientSearchTerm.trim() ? 'Nenhum cliente corresponde à busca' : 'Nenhum cliente cadastrado ainda'}</p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-400">
              {clientSearchTerm.trim()
                ? `Nada encontrado para "${clientSearchTerm.trim()}". Confira a grafia ou limpe a busca para ver todos os clientes.`
                : 'Cadastre o primeiro cliente pelo botão Novo Cliente. Depois você poderá lançar contratos, acompanhar pagamentos e gerar documentos para ele.'}
            </p>
            {clientSearchTerm.trim() && (
              <button type="button" onClick={() => setClientSearchTerm('')} className="mt-4 min-h-10 rounded-lg border border-blue-500/40 bg-blue-500/10 px-4 text-xs font-bold text-blue-200 hover:bg-blue-500/20">Limpar busca</button>
            )}
          </div>
        )}

        {/* GRID COMPACTA E MODERNA DE CARDS DE CLIENTES */}
        <div className="grid grid-cols-1 items-start sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredClients.filter((client) => client.registration_status !== 'REJECTED').sort((a, b) => a.name.localeCompare(b.name)).map(client => {
                const contractIndicators = getClientContractIndicators(client);
                const clientRiskProfile = getClientRiskProfile(client);
                const riskTone = !clientRiskProfile
                    ? 'border-slate-700 bg-slate-950/70 text-slate-500'
                    : clientRiskProfile.score >= 80
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                        : clientRiskProfile.score >= 50
                            ? 'border-orange-500/40 bg-orange-500/10 text-orange-300'
                            : clientRiskProfile.score >= 20
                                ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300';

                return (
                <div
                    key={client.id}
                    className={`min-h-[145px] self-start bg-slate-900 border p-3 rounded-lg transition-all group relative flex flex-col justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${clientHasCapitalOnlyRecovery(loans, client) ? 'border-rose-600/70 bg-rose-950/10' : isBulkDeleteMode ? 'cursor-pointer border-slate-700 hover:border-blue-500' : 'border-slate-800 hover:border-blue-500/50 hover:shadow-lg'} ${isBulkDeleteMode && selectedClientsToDelete.includes(client.id) ? 'bg-blue-900/10 border-blue-500' : ''}`}
                    role="button"
                    tabIndex={0}
                    aria-label={isBulkDeleteMode ? `Selecionar ${formatShortName(client.name)}` : `Abrir ficha de ${formatShortName(client.name)}`}
                    onClick={isBulkDeleteMode ? () => toggleClientSelection(client.id) : () => setSelectedClient(client)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      if (isBulkDeleteMode) toggleClientSelection(client.id);
                      else setSelectedClient(client);
                    }}
                >
                    {isBulkDeleteMode && (
                        <div className="absolute top-3 right-3 text-blue-500 z-10">
                            {selectedClientsToDelete.includes(client.id) ? <CheckSquare size={20} className="fill-blue-500/20"/> : <Square size={20} className="text-slate-500"/>}
                        </div>
                    )}

                    {/* CABEÇALHO DO CARD */}
                    <div className="space-y-1.5">
                        <div className="flex items-center gap-2.5">
                            {client.fotoUrl ? (
                                <img src={client.fotoUrl} className="w-9 h-9 rounded-full object-cover border border-slate-700 shrink-0" alt={client.name}/>
                            ) : (
                                <div className="w-9 h-9 bg-slate-800 rounded-full flex items-center justify-center text-slate-400 font-black text-xs group-hover:text-blue-400 transition-colors border border-slate-700 shrink-0">
                                    <PersonGlyph size={18} />
                                </div>
                            )}
                            <div className="min-w-0 flex-1 pr-1">
                                <h3 className="font-bold text-white text-xs uppercase leading-snug break-words">{client.name}</h3>
                                <div className={`mt-2 flex w-fit max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-black uppercase tracking-wide ${riskTone}`} title="Score de risco consolidado do cliente, considerando os contratos vinculados">
                                    {clientRiskProfile ? <ShieldCheck size={12} /> : <ShieldAlert size={12} />}
                                    <span className="text-slate-300">Risco</span>
                                    <strong className="tabular-nums text-white">{clientRiskProfile ? `${clientRiskProfile.score}/100` : '—'}</strong>
                                    <span className="text-current">{clientRiskProfile ? (RISK_LEVEL_LABEL[clientRiskProfile.level] || clientRiskProfile.level) : 'Sem histórico'}</span>
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                                <p className="text-[10px] text-slate-500 truncate font-mono">{maskDocumentPartial((client as any).document, isStealthMode) || 'S/ CPF'}</p>
                                {clientHasCapitalOnlyRecovery(loans, client) && (
                                    <span className="inline-flex items-center gap-0.5 text-[8px] text-rose-400 font-black uppercase shrink-0">
                                        <ShieldAlert size={9}/> Capital
                                    </span>
                                )}
                            </div>

                            {!isBulkDeleteMode && (
                                <div className="flex gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                                    <Tooltip content="Documentos de Cadastro" position="top">
                                        <button type="button" onClick={() => void openRegistrationDocuments(client)} className="p-1.5 text-slate-400 hover:text-white bg-slate-950 rounded-md hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-blue-400" title="Documentos enviados do cliente" aria-label="Documentos de cadastro">
                                            <FileSearch size={13}/>
                                        </button>
                                    </Tooltip>
                                    <Tooltip content="Copiar Link do Portal" position="top">
                                        <button type="button" onClick={() => void copyClientPortalLink(client)} className="p-1.5 text-blue-400 hover:text-blue-300 bg-slate-950 rounded-md hover:bg-blue-950/40 transition-colors focus-visible:outline-2 focus-visible:outline-blue-400" title="Copiar link do portal do cliente" aria-label="Copiar link do portal">
                                            <Link2 size={13}/>
                                        </button>
                                    </Tooltip>
                                    <Tooltip content="Gerar Contrato / Minuta" position="top">
                                        <button onClick={() => openPreContractModal(client)} className="p-1.5 text-indigo-400 hover:text-indigo-300 bg-slate-950 rounded-md hover:bg-indigo-950/40 transition-colors focus-visible:outline-2 focus-visible:outline-blue-400" title="Criar pré-contrato / Gerar documento" aria-label="Gerar contrato ou minuta">
                                            <FileSignature size={13}/>
                                        </button>
                                    </Tooltip>
                                    <Tooltip content="Editar Cadastro" position="top">
                                        <button onClick={() => openClientModal(client)} className="p-1.5 text-slate-500 hover:text-white bg-slate-950 rounded-md hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-blue-400" title="Editar cadastro do cliente" aria-label="Editar cadastro">
                                            <Edit size={13}/>
                                        </button>
                                    </Tooltip>
                                    <Tooltip content="Excluir Cliente" position="top">
                                        <button onClick={() => onDeleteClient(client.id)} className="p-1.5 text-rose-500/70 hover:text-rose-500 bg-slate-950 rounded-md hover:bg-rose-950/30 transition-colors focus-visible:outline-2 focus-visible:outline-rose-400" title="Excluir cliente" aria-label="Excluir cliente">
                                            <Trash2 size={13}/>
                                        </button>
                                    </Tooltip>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* INDICADORES DE CONTRATO (MÁXIMO 1 + INDICATIVO +N) */}
                    <div className="flex items-center gap-1.5 min-h-[22px]">
                        {contractIndicators.length > 0 ? (
                            <>
                                <span
                                    className={`truncate rounded-md border px-1.5 py-0.5 text-[8px] font-black uppercase ${contractIndicators[0].colorClass}`}
                                    title={contractIndicators[0].label}
                                >
                                    {contractIndicators[0].label}
                                </span>
                                {contractIndicators.length > 1 && (
                                    <span className="rounded-md border border-slate-700 bg-slate-950/80 px-1.5 py-0.5 text-[8px] font-black text-slate-300" title={`${contractIndicators.length - 1} contrato(s) adicional(is)`}>
                                        +{contractIndicators.length - 1}
                                    </span>
                                )}
                            </>
                        ) : client.registration_status !== 'APPROVED' && client.registration_status !== 'REJECTED' ? (
                            <div className="flex items-center gap-1 w-full" onClick={(e) => e.stopPropagation()}>
                                <button type="button" onClick={() => void openRegistrationDocuments(client)} className="flex-1 py-1 bg-slate-950 border border-slate-700 rounded text-[9px] font-bold uppercase text-slate-300 flex items-center justify-center gap-1 focus-visible:outline-2 focus-visible:outline-blue-400" title="Docs"><FileSearch size={10}/> Docs ({client.registration_document_count || 0})</button>
                                <button type="button" disabled={reviewingClientId === client.id} onClick={() => void reviewRegistration(client, 'APPROVED')} className="flex-1 py-1 bg-emerald-500/10 border border-emerald-500/40 rounded text-[9px] font-bold uppercase text-emerald-300 flex items-center justify-center gap-1 focus-visible:outline-2 focus-visible:outline-emerald-400"><Check size={10}/> Aprovar</button>
                            </div>
                        ) : (() => {
                            const docAlert = getClientDocAlert(client);
                            return (
                                <div className="flex items-center justify-between w-full" onClick={(e) => e.stopPropagation()}>
                                    {docAlert ? (
                                        <span
                                            className={`px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-wider flex items-center gap-1 border ${
                                                docAlert.type === 'RECUSADO'
                                                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                                                    : docAlert.type === 'AJUSTE_SOLICITADO'
                                                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 animate-pulse'
                                                        : 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                                            }`}
                                            title={docAlert.reason}
                                        >
                                            {docAlert.type === 'RECUSADO' && <AlertCircle size={9} />}
                                            {docAlert.type === 'AJUSTE_SOLICITADO' && <MessageCircle size={9} />}
                                            {docAlert.type === 'PENDENTE' && <Clock size={9} />}
                                            {docAlert.label}
                                        </span>
                                    ) : (
                                        <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 text-[8px] font-black uppercase tracking-wider">
                                            Sem Contrato Registrado
                                        </span>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => openPreContractModal(client)}
                                        className={`px-2 py-0.5 rounded text-[8px] font-black uppercase flex items-center gap-1 shadow transition-all focus-visible:outline-2 focus-visible:outline-indigo-400 ${
                                            docAlert?.type === 'RECUSADO' || docAlert?.type === 'AJUSTE_SOLICITADO'
                                                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-900/30'
                                                : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                                        }`}
                                    >
                                        <FileSignature size={10} />
                                        {docAlert?.type === 'RECUSADO' || docAlert?.type === 'AJUSTE_SOLICITADO' ? 'Reenviar / Editar Minuta' : 'Gerar Contrato'}
                                    </button>
                                </div>
                            );
                        })()}
                    </div>

                    {/* RODAPÉ DO CARD (CONTATO / ENDEREÇO EM 1 LINHA) */}
                    <div className="flex items-center justify-between text-[10px] bg-slate-950/60 px-2 py-1.5 rounded-md" onClick={(e) => e.stopPropagation()}>
                        <a
                            href={client.phone ? `https://wa.me/55${client.phone.replace(/\D/g, '')}` : '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1.5 text-slate-300 hover:text-emerald-400 transition-colors min-w-0"
                        >
                            <Phone size={11} className="text-emerald-500 shrink-0"/>
                            <span className="truncate font-mono text-[9px]">{maskPhonePartial(client.phone, isStealthMode) || 'S/ telefone'}</span>
                        </a>

                        {(client as any).address && (
                            <span className="flex items-center gap-1 text-[8px] text-slate-500 truncate max-w-[110px]" title={(client as any).address}>
                                <MapPin size={9} className="text-slate-600 shrink-0"/>
                                <span className="truncate">{(client as any).address}</span>
                            </span>
                        )}
                    </div>
                </div>
                );
            })}
        </div>

        {preContractClient && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
            <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-lg border border-indigo-500/30 bg-slate-900 p-4 shadow-2xl sm:p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-indigo-300">Minuta jurídica pré-desembolso</p>
                  <h2 className="mt-1 text-base font-black uppercase text-white">{formatShortName(preContractClient.name)}</h2>
                  <p className="mt-1 text-xs text-slate-500">O documento será enviado para o link público do cliente antes de lançar o contrato.</p>
                </div>
                <button type="button" onClick={() => setPreContractClient(null)} className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg bg-slate-800 text-slate-400 hover:text-white focus-visible:outline-2 focus-visible:outline-indigo-400" aria-label="Fechar minuta">
                  <X size={16}/>
                </button>
              </div>

              {!preContractResult ? (
                <div className="space-y-3">
                  <label className="block">
                    <span className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Valor do capital</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={preContractForm.amount}
                      onChange={(event) => setPreContractForm((current) => ({ ...current, amount: event.target.value.replace(/[^0-9.,]/g, '') }))}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white outline-none focus:border-indigo-500"
                      placeholder="Ex: 1.200,00"
                      aria-describedby="pre-contract-amount-help"
                    />
                    <span id="pre-contract-amount-help" className="mt-1 block text-[11px] text-slate-400">Use vírgula para os centavos.</span>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Vencimento</span>
                    <input
                      type="date"
                      value={preContractForm.dueDate}
                      onChange={(event) => setPreContractForm((current) => ({ ...current, dueDate: event.target.value }))}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white outline-none focus:border-indigo-500"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Observação interna</span>
                    <textarea
                      value={preContractForm.notes}
                      onChange={(event) => setPreContractForm((current) => ({ ...current, notes: event.target.value }))}
                      className="min-h-16 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                      placeholder="Opcional"
                    />
                  </label>

                  {/* TESTEMUNHAS INSTRUMENTÁRIAS */}
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-3">
                    <span className="block text-[10px] font-black uppercase tracking-wider text-indigo-400">Testemunhas Instrumentárias (Opcional)</span>
                    
                    {/* TESTEMUNHA 1 */}
                    <div className="space-y-1.5">
                      <span className="block text-[9px] font-bold uppercase text-slate-400">Testemunha 1</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={preContractForm.witness1Name}
                          onChange={(e) => setPreContractForm(curr => ({ ...curr, witness1Name: e.target.value }))}
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                          placeholder="Nome completo da testemunha 1"
                        />
                        <input
                          type="text"
                          value={preContractForm.witness1Doc}
                          onChange={(e) => setPreContractForm(curr => ({ ...curr, witness1Doc: e.target.value }))}
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500 font-mono"
                          placeholder="CPF da testemunha 1"
                        />
                      </div>
                    </div>

                    {/* TESTEMUNHA 2 */}
                    <div className="space-y-1.5">
                      <span className="block text-[9px] font-bold uppercase text-slate-400">Testemunha 2</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={preContractForm.witness2Name}
                          onChange={(e) => setPreContractForm(curr => ({ ...curr, witness2Name: e.target.value }))}
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                          placeholder="Nome completo da testemunha 2"
                        />
                        <input
                          type="text"
                          value={preContractForm.witness2Doc}
                          onChange={(e) => setPreContractForm(curr => ({ ...curr, witness2Doc: e.target.value }))}
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500 font-mono"
                          placeholder="CPF da testemunha 2"
                        />
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={preContractBusy || !preContractForm.amount}
                    onClick={() => void createPreContract()}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 py-3 text-[10px] font-black uppercase tracking-widest text-white hover:bg-indigo-500 disabled:opacity-40"
                  >
                    {preContractBusy ? <Loader2 className="animate-spin" size={15}/> : <Send size={15}/>}
                    Enviar para assinatura
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200 leading-relaxed">
                    <p className="font-bold text-emerald-300 uppercase">Documento Jurídico Criado com Sucesso!</p>
                    <p className="mt-1 text-[11px] text-emerald-100/90">O instrumento jurídico foi gerado pela mesma Central Jurídica e está disponível no Portal do Cliente.</p>
                  </div>
                  {!preContractResult.portalUrl && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-100">
                      O link original deste cadastro foi criado antes do armazenamento do token público. Use o link único que já foi enviado ao cliente; o documento já está vinculado a ele.
                    </div>
                  )}
                  {preContractResult.portalUrl && (
                  <label className="block">
                    <span className="mb-1 block text-[9px] font-black uppercase tracking-widest text-indigo-400">Link único do portal do cliente</span>
                    <input readOnly value={preContractResult.portalUrl} onFocus={(event) => event.currentTarget.select()} className="w-full rounded-lg border border-indigo-500/40 bg-slate-950 px-3 py-3 text-xs text-indigo-200 font-mono outline-none"/>
                  </label>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    {preContractResult.portalUrl ? <button type="button" onClick={() => { copyToClipboard(preContractResult.portalUrl); showToast('Link único do portal copiado!', 'success'); }} className="rounded-lg border border-indigo-500/40 bg-indigo-950/40 px-3 py-2.5 text-[9px] font-black uppercase text-indigo-300 hover:bg-indigo-900/50 transition-colors">Copiar Link do Portal</button> : <span />}
                    <button type="button" onClick={() => window.open(preContractResult.signUrl, '_blank', 'noopener,noreferrer')} className="rounded-lg bg-indigo-600 px-3 py-2.5 text-[9px] font-black uppercase text-white hover:bg-indigo-500 transition-colors">Abrir Documento Jurídico</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {selectedClient && (
          <div className="fixed inset-0 z-[170] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="client-record-title" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedClient(null); }}>
            <div className="flex max-h-[calc(100dvh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-900 shadow-2xl">
              <header className="flex items-center gap-3 border-b border-slate-800 p-4">
                {selectedClient.fotoUrl ? <img src={selectedClient.fotoUrl} className="h-14 w-14 shrink-0 rounded-full border border-slate-700 object-cover" alt={selectedClient.name}/> : <div className="grid h-14 w-14 shrink-0 place-items-center rounded-full border border-slate-700 bg-slate-800 text-lg font-black text-blue-400"><PersonGlyph size={30} /></div>}
                <div className="min-w-0 flex-1">
                  <p className="text-[9px] font-black uppercase tracking-widest text-blue-400">Ficha do cliente</p>
                  <h2 id="client-record-title" className="truncate text-lg font-black uppercase text-white">{selectedClient.name}</h2>
                  <p className="text-[10px] text-slate-500">Cadastro desde {selectedClient.createdAt ? new Date(selectedClient.createdAt).toLocaleDateString('pt-BR') : 'data não informada'}</p>
                </div>
                <button type="button" onClick={() => setSelectedClient(null)} className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Fechar ficha"><X size={18}/></button>
              </header>
              <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
                <ClientLegalDocumentsPanel clientId={selectedClient.id} onNotify={showToast} />
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-md border border-slate-800 bg-slate-950/60 p-3"><p className="text-[9px] font-black uppercase text-slate-500">CPF</p><p className="mt-1 text-sm font-semibold text-slate-100">{maskDocument(selectedClient.document, isStealthMode) || 'Não informado'}</p></div>
                  <div className="rounded-md border border-slate-800 bg-slate-950/60 p-3"><p className="text-[9px] font-black uppercase text-slate-500">WhatsApp</p><p className="mt-1 text-sm font-semibold text-slate-100">{maskPhone(selectedClient.phone, isStealthMode) || 'Não informado'}</p></div>
                  <div className="rounded-md border border-slate-800 bg-slate-950/60 p-3 sm:col-span-2"><p className="text-[9px] font-black uppercase text-slate-500">E-mail</p><p className="mt-1 break-words text-sm font-semibold text-slate-100">{selectedClient.email || 'Não informado'}</p></div>
                  <div className="rounded-md border border-slate-800 bg-slate-950/60 p-3 sm:col-span-2"><p className="text-[9px] font-black uppercase text-slate-500">Endereço</p><p className="mt-1 text-sm font-semibold text-slate-100">{[selectedClient.address, selectedClient.city, selectedClient.state].filter(Boolean).join(' - ') || 'Não informado'}</p></div>
                  {selectedClient.notes && <div className="rounded-md border border-slate-800 bg-slate-950/60 p-3 sm:col-span-2"><p className="text-[9px] font-black uppercase text-slate-500">Observações</p><p className="mt-1 whitespace-pre-wrap text-sm text-slate-300">{selectedClient.notes}</p></div>}
                </div>
              </div>
              <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-800 p-4">
                <button type="button" onClick={() => void copyClientPortalLink(selectedClient)} className="flex h-10 items-center gap-2 rounded-md border border-blue-500/40 bg-blue-500/10 px-4 text-xs font-black uppercase text-blue-300 hover:bg-blue-500/20"><Link2 size={15}/> Copiar Link do Portal</button>
                {(selectedClient.registration_document_count || 0) > 0 && <button type="button" onClick={() => void openRegistrationDocuments(selectedClient)} className="flex h-10 items-center gap-2 rounded-md border border-blue-500/40 bg-blue-500/10 px-4 text-xs font-black uppercase text-blue-300"><FileSearch size={15}/> Documentos ({selectedClient.registration_document_count})</button>}
                <button type="button" onClick={() => { const client = selectedClient; setSelectedClient(null); openClientModal(client); }} className="flex h-10 items-center gap-2 rounded-md bg-blue-600 px-4 text-xs font-black uppercase text-white hover:bg-blue-500"><Edit size={15}/> Editar cadastro</button>
              </footer>
            </div>
          </div>
        )}

        {documentClient && (
          <div className="fixed inset-0 z-[180] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="registration-documents-title" onMouseDown={(event) => { if (event.target === event.currentTarget) setDocumentClient(null); }}>
            <div className="flex max-h-[min(36rem,calc(100dvh-2rem))] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-900 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
                <div className="min-w-0">
                  <h2 id="registration-documents-title" className="truncate text-sm font-black uppercase text-white">Documentos de {documentClient.name}</h2>
                  <p className="mt-0.5 text-[10px] text-slate-500">Arquivos enviados no cadastro</p>
                </div>
                <button type="button" onClick={() => setDocumentClient(null)} className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Fechar documentos"><X size={18}/></button>
              </div>
              <div className="min-h-32 flex-1 overflow-y-auto p-4 custom-scrollbar">
                {loadingDocuments ? (
                  <div className="grid min-h-28 place-items-center text-slate-400"><Loader2 className="animate-spin" size={24}/></div>
                ) : registrationDocuments.length === 0 ? (
                  <div className="grid min-h-28 place-items-center text-center text-xs text-slate-500">Nenhum documento foi encontrado para este cadastro.</div>
                ) : (
                  <div className="space-y-2">
                    {registrationDocuments.map((document) => (
                      <a key={document.id} href={document.url} target="_blank" rel="noreferrer" className="flex min-h-14 items-center gap-3 rounded-md border border-slate-800 bg-slate-950/70 px-3 py-2 hover:border-blue-500/50">
                        <FileSearch size={18} className="shrink-0 text-blue-400"/>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-slate-100">{document.name}</p>
                          <p className="mt-0.5 text-[9px] font-black uppercase text-slate-500">{String(document.type).replaceAll('_', ' ')}</p>
                        </div>
                        <ExternalLink size={15} className="shrink-0 text-slate-500"/>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
    </div>
  );
};
