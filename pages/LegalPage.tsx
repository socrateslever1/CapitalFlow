import type { AgreementReceiptDestination } from '../features/agreements/components/AgreementReceiptDestinationDialog';
import { AppIcon } from '../components/icons/AppIcons';
import { sanitizePrintableDocument } from '../utils/safeDocument';
import React, { useEffect, useMemo, useState } from 'react';
import { Edit3, Bell, Trash2, Archive, ArchiveRestore, Loader2, Search } from 'lucide-react';
import { Scroll, Printer, User } from '../components/icons/brandIcons';
import { Loan, CapitalSource, UserProfile, Agreement, AgreementInstallment, LedgerEntry } from '../types';
import { supabase } from '../lib/supabase';
import { legalDocumentService } from '../services/legalDocument.service';
import { PageHeader } from '../components/ui/PageHeader';
import { legalService } from '../features/legal/services/legalService';
import { safeUUID } from '../utils/uuid';
import { hasActiveAgreement, rebuildLoanStateFromLedger } from '../domain/finance/calculations';
import { resolveLoanVisualClassification } from '../utils/loanFilterResolver';

// Importação das vistas
import { ConfissaoDividaView } from '../features/legal/components/ConfissaoDividaView';
import { NotaPromissoriaView } from '../features/legal/components/NotaPromissoriaView';
import { NotificacaoCobrancaView } from '../features/legal/components/NotificacaoCobrancaView';
import { TermoQuitacaoView } from '../features/legal/components/TermoQuitacaoView';
import { LegalProfileView } from '../features/legal/components/LegalProfileView';
import { LegalDocumentEditorPage } from './LegalDocumentEditorPage';
import { serverErrorMessage } from '../i18n';

interface LegalPageProps {
  loans: Loan[];
  sources: CapitalSource[];
  activeUser: UserProfile | null;
  ui: any;
  loanCtrl: any;
  fileCtrl: any;
  onRefresh: () => void;
  onAgreementPayment: (loan: Loan, agreement: Agreement, inst: AgreementInstallment, amount?: number, forgiveLateFee?: boolean, destination?: AgreementReceiptDestination) => boolean | void | Promise<boolean | void>;
  onReviewSignal: (signalId: string, status: 'APROVADO' | 'NEGADO') => void;
  onReverseTransaction: (transaction: LedgerEntry, loan: Loan) => void;
  isStealthMode: boolean;
  showToast: (msg: string, type?: 'error'|'success'|'info'|'warning') => void;
  setActiveTab?: (tab: string) => void;
  goBack?: () => void;
  onNavigate?: (id: string) => void;
}

type LegalSubView = 'OVERVIEW' | 'CONFISSAO' | 'PROMISSORIA' | 'NOTIFICACAO' | 'QUITACAO' | 'PROFILE' | 'EDITOR';

export const LegalPage: React.FC<LegalPageProps> = (props) => {
  const [subView, setSubView] = useState<LegalSubView>('OVERVIEW');
  const [editingLoanId, setEditingLoanId] = useState<string | null>(null);
  const [legalDocs, setLegalDocs] = useState<any[]>([]);
  const [legalDocsLoading, setLegalDocsLoading] = useState(true);
  const [archivedDocIds, setArchivedDocIds] = useState<Set<string>>(new Set());
  const [signedDocIds, setSignedDocIds] = useState<Set<string>>(new Set());
  const [documentView, setDocumentView] = useState<'REGISTERED' | 'DRAFTS' | 'ARCHIVED'>('REGISTERED');
  const [docSearchTerm, setDocSearchTerm] = useState('');
  const [busyDocumentId, setBusyDocumentId] = useState('');
  const [legalLoadError, setLegalLoadError] = useState('');

  useEffect(() => {
    let active = true;
    const fetchDocsAndClients = async () => {
      try {
        const { data: docs, error: documentError } = await supabase
          .from('documentos_juridicos')
          .select('id,profile_id,loan_id,client_id,acordo_id,tipo,tipo_documento,status,status_assinatura,created_at,document_origin,locked_at,signed_at,uploaded_signed_file_path,snapshot,snapshot_json,snapshot_rendered_html')
          .order('created_at', { ascending: false });
        if (documentError) throw documentError;
        const ids=(docs || []).map(doc => String(doc.id));
        const [archived, signatures] = await Promise.all([
          legalDocumentService.listArchivedDocIds(),
          ids.length ? supabase.from('assinaturas_documento')
            .select('document_id').in('document_id', ids) : Promise.resolve({ data: [], error: null }),
        ]);
        if (signatures.error) throw signatures.error;
        if (!active) return;
        setLegalDocs(docs || []);
        setArchivedDocIds(new Set(archived));
        setSignedDocIds(new Set((signatures.data || []).map(item => String(item.document_id))));
        setLegalLoadError('');
        setLegalDocsLoading(false);
      } catch (error) {
        if (!active) return;
        setLegalLoadError(serverErrorMessage(error, 'Não foi possível consultar os documentos.'));
        setLegalDocsLoading(false);
      }
    };
    let lastFetchedAt = 0;
    const REFRESH_COOLDOWN_MS = 60_000;
    const loadWithCooldown = (force = false) => {
      const now = Date.now();
      if (!force && now - lastFetchedAt < REFRESH_COOLDOWN_MS) return;
      lastFetchedAt = now;
      void fetchDocsAndClients();
    };
    loadWithCooldown(true);
    const onFocus = () => {
      if (document.visibilityState === 'visible') loadWithCooldown(false);
    };
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);

  const pendingFeedbacks = useMemo(() => legalDocs.filter(doc =>
    ['AJUSTE_SOLICITADO', 'RECUSADO', 'AJUSTE', 'RECUSA'].includes(
      String(doc.status_assinatura || doc.status || '').toUpperCase(),
    ),
  ), [legalDocs]);

  const isDocumentArchived = (doc: any) => archivedDocIds.has(String(doc.id))
    || ['CANCELADO', 'SUPERSEDED', 'SUBSTITUIDO'].includes(
      String(doc.status_assinatura || doc.status || '').toUpperCase(),
    );
  const isRegisteredDocument = (doc: any) => {
    const status = String(doc.status_assinatura || doc.status || '').toUpperCase();
    return status === 'ASSINADO'
      || Boolean(doc.signed_at)
      || doc.document_origin === 'UPLOADED_SIGNED'
      || Boolean(doc.uploaded_signed_file_path);
  };
  const activeLegalDocs = legalDocs.filter(doc => !isDocumentArchived(doc));
  const archivedLegalDocs = legalDocs.filter(isDocumentArchived);
  const registeredLegalDocs = activeLegalDocs.filter(isRegisteredDocument);
  const draftLegalDocs = activeLegalDocs.filter(doc => !isRegisteredDocument(doc));
  const currentLegalDocs = documentView === 'ARCHIVED'
    ? archivedLegalDocs
    : documentView === 'DRAFTS'
      ? draftLegalDocs
      : registeredLegalDocs;

  const filteredLegalDocs = useMemo(() => {
    const query = docSearchTerm.trim().toLowerCase();
    if (!query) return currentLegalDocs;
    return currentLegalDocs.filter(doc => {
      const related = props.loans.find(loan => loan.id === doc.loan_id);
      const clientName = String(
        doc.snapshot?.client_name || doc.snapshot?.debtorName
        || doc.snapshot_json?.client_name || doc.snapshot_json?.debtorName
        || related?.debtorName || ''
      ).toLowerCase();
      const type = String(doc.tipo || doc.tipo_documento || '').replace(/_/g, ' ').toLowerCase();
      return clientName.includes(query) || type.includes(query);
    });
  }, [currentLegalDocs, docSearchTerm, props.loans]);

  const legalHubCounts = useMemo(() => {
    let activeOverdue = 0;
    let settled = 0;
    for (const loanRaw of props.loans) {
      const loan = rebuildLoanStateFromLedger(loanRaw);
      const classification = resolveLoanVisualClassification(loan);
      if ((classification === 'ATRASADO' || classification === 'CRITICO') && !hasActiveAgreement(loan)) {
        activeOverdue += 1;
      } else if (classification === 'QUITADO') {
        settled += 1;
      }
    }
    const promissory = activeLegalDocs.filter(doc =>
      ['PROMISSORIA', 'NOTA_PROMISSORIA'].includes(String(doc.tipo || doc.tipo_documento || '').toUpperCase())
    ).length;
    return { activeOverdue, settled, promissory };
  }, [props.loans, activeLegalDocs]);

  const handleArchiveDocument = async (docId: string) => {
    if (!window.confirm('Arquivar este documento apenas da lista ativa? Assinaturas e histórico serão preservados.')) return;
    setBusyDocumentId(docId);
    try {
      await legalDocumentService.archiveDoc(docId);
      setArchivedDocIds(prev => new Set([...prev, docId]));
      props.showToast('Documento arquivado. Os dados e assinaturas foram preservados.', 'success');
    } catch (error: any) {
      props.showToast(serverErrorMessage(error, 'Não foi possível arquivar o documento.'), 'error');
    } finally {
      setBusyDocumentId('');
    }
  };

  const handleRestoreDocument = async (docId: string) => {
    setBusyDocumentId(docId);
    try {
      await legalDocumentService.restoreDoc(docId);
      setArchivedDocIds(prev => {
        const next = new Set(prev);
        next.delete(docId);
        return next;
      });
      props.showToast('Documento restaurado na lista ativa.', 'success');
    } catch (error: any) {
      props.showToast(serverErrorMessage(error, 'Não foi possível restaurar.'), 'error');
    } finally {
      setBusyDocumentId('');
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    const doc=legalDocs.find(item => item.id===docId);
    if (!doc) return;
    if (doc.status_assinatura!=='PENDENTE' || signedDocIds.has(docId)
      || doc.signed_at || doc.locked_at || doc.uploaded_signed_file_path || doc.acordo_id) {
      props.showToast('Este documento possui proteção jurídica. Use Arquivar para ocultá-lo sem destruir a prova.', 'error');
      return;
    }
    if (!window.confirm('Excluir definitivamente esta minuta pendente, sem assinatura? Esta ação remove o registro e não pode ser desfeita.')) return;
    setBusyDocumentId(docId);
    try {
      await legalDocumentService.deleteDoc(docId);
      setLegalDocs(prev => prev.filter(item => item.id !== docId));
      props.showToast('Minuta pendente excluída e confirmada pelo banco.', 'success');
    } catch (error: any) {
      props.showToast(serverErrorMessage(error, 'O banco não confirmou a exclusão.'), 'error');
    } finally {
      setBusyDocumentId('');
    }
  };

  const handlePrintDocument = (doc: any) => {
    const html = doc?.rendered_html || doc?.snapshot_rendered_html || doc?.snapshot?.html;
    if (!html) {
      props.showToast('Este documento não possui prévia formatada para impressão.', 'warning');
      return;
    }
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    printWindow.document.write(sanitizePrintableDocument(html));
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 500);
  };

  const handleGeneratePromissory = async (loan: Loan) => {
    const activeUser = props.activeUser;
    if (!activeUser) throw new Error('Faça login para gerar uma nota promissória.');
    const ownerId = safeUUID((activeUser as any).supervisor_id) || safeUUID(activeUser.id);
    if (!ownerId) throw new Error('Não foi possível identificar o perfil responsável pelo contrato.');

    const params = legalService.prepareDocumentParams(loan, activeUser, loan.activeAgreement);
    const document = await legalService.generateAndRegisterDocument(
      loan.id,
      { ...params, contractDate: loan.startDate },
      ownerId,
      'PROMISSORIA',
    );
    const savedDocument = {
      ...document,
      loan_id: document.loanId,
      tipo: 'PROMISSORIA',
      tipo_documento: 'PROMISSORIA',
      status_assinatura: document.status_assinatura || 'PENDENTE',
      hash_sha256: document.hashSHA256,
    };
    setLegalDocs(previous => [savedDocument, ...previous.filter(item => item.id !== savedDocument.id)]);
    return document;
  };

  const routedLegalLoanId = useMemo(() => {
    const match = window.location.pathname.match(/^\/legal\/editor\/([a-f0-9-]+)$/i);
    return match ? match[1] : null;
  }, [props.ui.selectedLoanId]);

  useEffect(() => {
    if (routedLegalLoanId) {
      setEditingLoanId(routedLegalLoanId);
      setSubView('EDITOR');
    }
  }, [routedLegalLoanId]);

  const handleOpenEditor = (loanId: string) => {
    setEditingLoanId(loanId);
    setSubView('EDITOR');
  };

  // Renderização Condicional Baseada na SubView
  if (subView === 'EDITOR' && editingLoanId) {
    return (
      <LegalDocumentEditorPage
        loanId={editingLoanId}
        loans={props.loans}
        sources={props.sources}
        activeUser={props.activeUser}
        onBack={() => { setSubView('OVERVIEW'); setEditingLoanId(null); }}
      />
    );
  }

  if (subView === 'CONFISSAO') return <ConfissaoDividaView loans={props.loans} initialLoanId={editingLoanId || routedLegalLoanId || undefined} activeUser={props.activeUser} onBack={() => { setSubView('OVERVIEW'); setEditingLoanId(null); }} showToast={props.showToast} isStealthMode={props.isStealthMode} />;
  if (subView === 'PROMISSORIA') return <NotaPromissoriaView loans={props.loans}
    documents={activeLegalDocs.filter(doc => ['PROMISSORIA', 'NOTA_PROMISSORIA'].includes(String(doc.tipo || doc.tipo_documento || '').toUpperCase()))}
    activeUser={props.activeUser} documentsLoading={legalDocsLoading} documentsError={legalLoadError} onGenerate={handleGeneratePromissory}
    onBack={() => setSubView('OVERVIEW')} isStealthMode={props.isStealthMode} />;
  if (subView === 'NOTIFICACAO') return <NotificacaoCobrancaView loans={props.loans} activeUser={props.activeUser} onBack={() => setSubView('OVERVIEW')} showToast={props.showToast} isStealthMode={props.isStealthMode} />;
  if (subView === 'QUITACAO') return <TermoQuitacaoView loans={props.loans} activeUser={props.activeUser} onBack={() => setSubView('OVERVIEW')} showToast={props.showToast} isStealthMode={props.isStealthMode} />;
  if (subView === 'PROFILE') return <LegalProfileView activeUser={props.activeUser} onBack={() => setSubView('OVERVIEW')} onOpenProfileSettings={props.setActiveTab ? () => props.setActiveTab?.('PROFILE') : undefined} />;

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
        <PageHeader iconClassName="border-slate-700/70 bg-slate-900 shadow-black/30"
          icon={<AppIcon name="legal" size={28} />}
          title="Jurídico"
          subtitle="Gestão de acordos e recuperação"
          actions={<div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                    onClick={() => setSubView('PROFILE')}
                    className="flex-1 md:flex-none px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg transition-all flex items-center justify-center gap-2 text-sm font-semibold border border-slate-700"
                >
                    <User size={15}/> Perfil Jurídico
                </button>
            </div>}
        />

        {/* PAINEL DE NOTIFICAÇÕES DE SOLICITAÇÕES E RECUSAS DOS CLIENTES */}
        {pendingFeedbacks.length > 0 && (
            <div className="bg-slate-900 border border-indigo-500/40 p-4 rounded-xl space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 relative">
                            <Bell size={18} />
                            <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 bg-rose-500 text-white font-semibold text-[10px] rounded-full flex items-center justify-center tabular-nums">
                                {pendingFeedbacks.length}
                            </span>
                        </div>
                        <div>
                            <h4 className="text-white font-semibold text-sm">
                                {pendingFeedbacks.length} {pendingFeedbacks.length === 1 ? 'solicitação pendente de cliente' : 'solicitações pendentes de clientes'}
                            </h4>
                            <p className="text-xs text-slate-400 mt-0.5">
                                Clientes enviaram observações, recusas ou pedidos de alteração no contrato.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => handleOpenEditor(pendingFeedbacks[0].empréstimo_id || pendingFeedbacks[0].loan_id || props.loans[0]?.id || '')}
                        className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
                    >
                        <Edit3 size={13} /> Editar minuta
                    </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800/80">
                    {pendingFeedbacks.map((fb) => {
                        const st = String(fb.status_assinatura || '').toUpperCase();
                        const isAdj = st === 'AJUSTE_SOLICITADO' || st === 'AJUSTE';
                        const targetLoanId = fb.empréstimo_id || fb.loan_id || props.loans[0]?.id || '';
                        const clientName = fb.snapshot?.client_name || fb.snapshot?.debtorName || fb.observacoes || 'Cliente';

                        return (
                            <div
                                key={fb.id}
                                className="p-3 bg-slate-950/90 border border-slate-800 rounded-lg flex items-center justify-between gap-3 hover:border-indigo-500/40 transition-colors"
                            >
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2 mb-1">
                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                            isAdj ? 'bg-blue-500/10 text-blue-300 border-blue-500/30' : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                                        }`}>
                                            {isAdj ? 'Ajuste solicitado' : 'Recusado'}
                                        </span>
                                        <span className="text-[11px] text-slate-500 tabular-nums">
                                            {new Date(fb.updated_at || fb.created_at).toLocaleDateString('pt-BR')}
                                        </span>
                                    </div>
                                    <p className="text-white font-semibold text-xs truncate">{clientName}</p>
                                    <p className="text-xs text-amber-300/90 truncate mt-0.5">
                                        "{fb.observacoes || fb.snapshot?.client_adjustment_request || fb.snapshot?.client_refusal_reason || 'Solicitou revisão no contrato.'}"
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => handleOpenEditor(targetLoanId)}
                                    className="px-2.5 py-1.5 bg-indigo-600/15 hover:bg-indigo-600 text-indigo-300 hover:text-white rounded-lg text-xs font-medium transition-colors shrink-0 flex items-center gap-1 border border-indigo-500/30"
                                >
                                    <Edit3 size={12} /> Editar
                                </button>
                            </div>
                        );
                    })}
                </div>
            </div>
        )}

        {/* CENTRAL DE DOCUMENTOS & MODELOS */}
        <div className="space-y-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <AppIcon name="contracts" size={18} /> Protocolos e ferramentas
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
                {/* DOC 1: Confissão */}
                <button type="button" onClick={() => setSubView('CONFISSAO')} className="bg-slate-950 border border-slate-800 p-4 rounded-xl flex h-full flex-col justify-between gap-3 hover:border-indigo-500/60 transition-colors group text-left">
                    <div className="flex w-full justify-between items-start">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-800 bg-slate-900"><AppIcon name="scroll" size={22}/></div>
                        <span className="text-[10px] font-semibold uppercase bg-indigo-950 text-indigo-300 px-2 py-0.5 rounded-md">Jurídico</span>
                    </div>
                    <div>
                        <h4 className="font-semibold text-white text-sm">Confissão de Dívida</h4>
                        <p className="text-xs text-slate-400 mt-1">Instrumento particular com validade de título executivo.</p>
                    </div>
                </button>

                {/* DOC 2: Promissória */}
                <button type="button" onClick={() => setSubView('PROMISSORIA')} className="bg-slate-950 border border-slate-800 p-4 rounded-xl flex h-full flex-col justify-between gap-3 hover:border-purple-500/60 transition-colors group text-left">
                    <div className="flex w-full justify-between items-start">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-800 bg-slate-900"><AppIcon name="promissory" size={22}/></div>
                        <span className="text-[10px] font-semibold bg-blue-950 text-blue-300 px-2 py-0.5 rounded-md tabular-nums">
                            {legalHubCounts.promissory > 0 ? `${legalHubCounts.promissory} emitidas` : 'Imprimir'}
                        </span>
                    </div>
                    <div>
                        <h4 className="font-semibold text-white text-sm">Nota Promissória</h4>
                        <p className="text-xs text-slate-400 mt-1">Modelos padronizados para impressão e assinatura física.</p>
                    </div>
                </button>

                {/* DOC 3: Notificação */}
                <button type="button" onClick={() => setSubView('NOTIFICACAO')} className="bg-slate-950 border border-slate-800 p-4 rounded-xl flex h-full flex-col justify-between gap-3 hover:border-amber-500/60 transition-colors group text-left">
                    <div className="flex w-full justify-between items-start">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-800 bg-slate-900"><AppIcon name="bell" size={22}/></div>
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md tabular-nums ${
                            legalHubCounts.activeOverdue > 0
                                ? 'bg-rose-950 text-rose-300'
                                : 'bg-amber-950 text-amber-300'
                        }`}>
                            {legalHubCounts.activeOverdue > 0 ? `${legalHubCounts.activeOverdue} em atraso` : 'Em dia'}
                        </span>
                    </div>
                    <div>
                        <h4 className="font-semibold text-white text-sm">Notificação de Cobrança</h4>
                        <p className="text-xs text-slate-400 mt-1">Avisos amigáveis, PDF formal e extrajudiciais.</p>
                    </div>
                </button>

                {/* DOC 4: Quitação */}
                <button type="button" onClick={() => setSubView('QUITACAO')} className="bg-slate-950 border border-slate-800 p-4 rounded-xl flex h-full flex-col justify-between gap-3 hover:border-emerald-500/60 transition-colors group text-left">
                    <div className="flex w-full justify-between items-start">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-800 bg-slate-900"><AppIcon name="shieldCheck" size={22}/></div>
                        <span className="text-[10px] font-semibold bg-emerald-950 text-emerald-300 px-2 py-0.5 rounded-md tabular-nums">
                            {legalHubCounts.settled > 0 ? `${legalHubCounts.settled} quitados` : 'Recibo'}
                        </span>
                    </div>
                    <div>
                        <h4 className="font-semibold text-white text-sm">Termo de Quitação</h4>
                        <p className="text-xs text-slate-400 mt-1">Formalização da liquidação total para contratos pagos.</p>
                    </div>
                </button>
            </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Scroll size={17} className="text-indigo-300"/> Documentos jurídicos
            </h3>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar documentos jurídicos">
              <button type="button" aria-pressed={documentView === 'REGISTERED'} onClick={() => setDocumentView('REGISTERED')}
                className={'min-h-10 rounded-lg border px-3 py-2 text-xs font-semibold ' + (documentView === 'REGISTERED' ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-700 bg-slate-900 text-slate-300')}>
                Válidos ({registeredLegalDocs.length})
              </button>
              <button type="button" aria-pressed={documentView === 'DRAFTS'} onClick={() => setDocumentView('DRAFTS')}
                className={'min-h-10 rounded-lg border px-3 py-2 text-xs font-semibold ' + (documentView === 'DRAFTS' ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-700 bg-slate-900 text-slate-300')}>
                Minutas e pendências ({draftLegalDocs.length})
              </button>
              <button type="button" aria-pressed={documentView === 'ARCHIVED'} onClick={() => setDocumentView('ARCHIVED')}
                className={'min-h-10 rounded-lg border px-3 py-2 text-xs font-semibold ' + (documentView === 'ARCHIVED' ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-700 bg-slate-900 text-slate-300')}>
                Arquivados e cancelados ({archivedLegalDocs.length})
              </button>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <p className="text-xs text-slate-400">A aba Válidos mostra somente documentos assinados ou arquivos assinados enviados. Minutas e registros pendentes ficam separados e não são apresentados como documentos existentes.</p>
            {currentLegalDocs.length > 0 && (
              <div className="relative w-full sm:w-64 shrink-0">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={docSearchTerm}
                  onChange={e => setDocSearchTerm(e.target.value)}
                  placeholder="Buscar por cliente ou tipo..."
                  className="w-full rounded-xl border border-slate-800 bg-slate-900/90 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 outline-none focus:border-blue-500/70 transition-colors"
                />
              </div>
            )}
          </div>
          {legalLoadError && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-3 text-sm text-rose-200">Falha ao atualizar documentos: {legalLoadError}</p>}
          <section aria-label={documentView === 'REGISTERED' ? 'Documentos jurídicos válidos' : documentView === 'DRAFTS' ? 'Minutas e pendências jurídicas' : 'Documentos jurídicos arquivados'}>
            {filteredLegalDocs.length === 0
              ? <p className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-300">{currentLegalDocs.length === 0 ? 'Nenhum documento nesta categoria.' : 'Nenhum documento encontrado para essa busca.'}</p>
              : <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2 items-stretch">
                {filteredLegalDocs.map(doc => {
                  const st = String(doc.status_assinatura || doc.status || '').toUpperCase();
                  const signed = st === 'ASSINADO';
                  const partial = signedDocIds.has(String(doc.id));
                  const type = String(doc.tipo || doc.tipo_documento || 'TIPO NÃO IDENTIFICADO').replace(/_/g, ' ');
                  const sourceName = doc.document_origin === 'UPLOADED_SIGNED'
                    ? 'Arquivo assinado enviado' : 'Documento gerado no sistema';
                  const related = props.loans.find(loan => loan.id === doc.loan_id);
                  const clientName = doc.snapshot?.client_name || doc.snapshot?.debtorName
                    || doc.snapshot_json?.client_name || doc.snapshot_json?.debtorName
                    || related?.debtorName || 'Cliente não identificado';
                  const archivedByUser = archivedDocIds.has(String(doc.id));
                  const automaticallyCanceled = ['CANCELADO','SUPERSEDED','SUBSTITUIDO'].includes(st);
                  const canDelete = doc.status_assinatura === 'PENDENTE' && !partial
                    && !doc.signed_at && !doc.locked_at && !doc.uploaded_signed_file_path && !doc.acordo_id;
                  const canEdit = canDelete && Boolean(related) && String(doc.tipo || doc.tipo_documento || '').toUpperCase()==='CONFISSAO';
                  const isOwn = doc.profile_id === props.activeUser?.profile_id || doc.profile_id === props.activeUser?.id;
                  return <li key={doc.id} className="min-w-0 rounded-xl border border-slate-800 bg-slate-900 p-3.5 sm:p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-bold text-white">{clientName}</p>
                        <p className="mt-1 text-xs text-indigo-300">{type}</p>
                        <p className="mt-1 text-xs text-slate-300">{sourceName} · {new Date(doc.created_at).toLocaleDateString('pt-BR', {timeZone:'America/Manaus'})}</p>
                      </div>
                      <span className={'rounded-md border px-2 py-1 text-[10px] font-semibold ' + (signed ? 'border-emerald-600/40 text-emerald-300' : st==='PENDENTE' ? 'border-amber-600/40 text-amber-300' : 'border-slate-600 text-slate-300')}>
                        {signed ? 'Assinado' : partial ? 'Assinatura parcial' : st==='EM_ASSINATURA' ? 'Em assinatura' : automaticallyCanceled ? 'Cancelado' : 'Pendente'}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {canEdit && <button type="button" onClick={() => { setEditingLoanId(related!.id);setSubView('EDITOR'); }}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white"><Edit3 size={14}/> Editar minuta</button>}
                      <button type="button" onClick={() => handlePrintDocument(doc)}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200"><Printer size={14}/> Imprimir / salvar PDF</button>
                      {isOwn && !archivedByUser && !automaticallyCanceled && <button type="button" disabled={busyDocumentId===doc.id} onClick={() => void handleArchiveDocument(doc.id)}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 disabled:opacity-50">
                        {busyDocumentId===doc.id ? <Loader2 className="animate-spin" size={14}/> : <Archive size={14}/>} Arquivar
                      </button>}
                      {isOwn && archivedByUser && !automaticallyCanceled && <button type="button" disabled={busyDocumentId===doc.id} onClick={() => void handleRestoreDocument(doc.id)}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 disabled:opacity-50">
                        <ArchiveRestore size={14}/> Restaurar
                      </button>}
                      {isOwn && canDelete && <button type="button" disabled={busyDocumentId===doc.id} onClick={() => void handleDeleteDocument(doc.id)}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-2 text-xs font-semibold text-rose-300 disabled:opacity-50">
                        <Trash2 size={14}/> Excluir minuta pendente
                      </button>}
                    </div>
                    {partial && !signed && <p className="mt-2 text-xs text-amber-300">Há assinatura registrada: o documento pode ser arquivado, não apagado.</p>}
                  </li>;
                })}
              </ul>}
          </section>

        </div>
    </div>
  );
};
