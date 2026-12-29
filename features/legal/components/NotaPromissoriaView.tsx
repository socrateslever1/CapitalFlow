import React, { useMemo, useState } from 'react';
import { AlertCircle, CalendarDays, CheckCircle2, FileText, LoaderCircle, Printer, Search } from 'lucide-react';
import { SystemBackButton } from '../../../components/ui/SystemBackButton';
import { PageHeader } from '../../../components/ui/PageHeader';
import { AppIcon } from '../../../components/icons/AppIcons';
import { Loan, LegalDocumentRecord, UserProfile } from '../../../types';
import { formatMoney, numberToWordsBRL } from '../../../utils/formatters';
import { sanitizePrintableDocument } from '../../../utils/safeDocument';
import { DocumentTemplates } from '../templates/DocumentTemplates';
import { buildCapitalOnlyLegalTerms } from '../domain/capitalOnlyLegalTerms';
import { formatBRDate } from '../../../utils/dateHelpers';
import { getLoanNextDueDate } from '../../../utils/loanFilterResolver';
import { serverErrorMessage } from '../../../i18n';

interface NotaPromissoriaViewProps {
  loans: Loan[];
  documents: any[];
  documentsLoading: boolean;
  documentsError: string;
  activeUser: UserProfile | null;
  onBack: () => void;
  onGenerate: (loan: Loan) => Promise<LegalDocumentRecord>;
  isStealthMode?: boolean;
}

const printDocument = (html: string) => {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return false;
  printWindow.document.write(sanitizePrintableDocument(html));
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => printWindow.print(), 400);
  return true;
};

const formatDisplayName = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/(^|\s)\S/g, letter => letter.toUpperCase());

export const NotaPromissoriaView: React.FC<NotaPromissoriaViewProps> = ({
  loans, documents, documentsLoading, documentsError, activeUser, onBack, onGenerate, isStealthMode,
}) => {
  const eligibleLoans = useMemo(() => loans.filter(loan => {
    if (loan.isArchived) return false;
    try { return buildCapitalOnlyLegalTerms(loan, loan.activeAgreement).principalAmount > 0; }
    catch { return false; }
  }), [loans]);

  const promissoryDocuments = useMemo(() => documents.filter(document =>
    ['PROMISSORIA', 'NOTA_PROMISSORIA'].includes(String(document.tipo || document.tipo_documento || document.type || '').toUpperCase())
    && !['CANCELADO', 'CANCELLED', 'SUPERSEDED', 'SUBSTITUIDO'].includes(String(document.status_assinatura || document.status || '').toUpperCase())
  ), [documents]);

  const [selectedLoanId, setSelectedLoanId] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const selectedLoan = useMemo(
    () => eligibleLoans.find(item => item.id === selectedLoanId) || null,
    [eligibleLoans, selectedLoanId]
  );

  const selectedPreview = useMemo(() => {
    if (!selectedLoan) return null;
    try {
      const terms = buildCapitalOnlyLegalTerms(selectedLoan, selectedLoan.activeAgreement);
      const nextDue = getLoanNextDueDate(selectedLoan);
      const hasExistingNote = promissoryDocuments.some(
        doc => String(doc.loan_id || doc.loanId) === String(selectedLoan.id)
      );
      const missingFields: string[] = [];
      if (!String(selectedLoan.debtorDocument || '').trim()) missingFields.push('CPF/CNPJ do devedor');
      if (!String(selectedLoan.debtorAddress || '').trim()) missingFields.push('Endereço do devedor');
      if (!String(activeUser?.document || '').trim()) missingFields.push('CPF/CNPJ do credor');
      if (!String(activeUser?.city || '').trim()) missingFields.push('Cidade do credor');
      if (!String(activeUser?.state || '').trim()) missingFields.push('UF do credor');
      return {
        amount: terms.principalAmount,
        words: numberToWordsBRL(terms.principalAmount).trim(),
        dueDate: nextDue !== '9999-12-31' ? nextDue : null,
        hasExistingNote,
        missingFields,
      };
    } catch {
      return null;
    }
  }, [selectedLoan, promissoryDocuments, activeUser]);

  const filteredDocuments = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return promissoryDocuments;
    return promissoryDocuments.filter(document => {
      const loan = loans.find(item => item.id === (document.loan_id || document.loanId));
      const snapshot = document.snapshot || document.snapshot_json || {};
      const debtorName = String(snapshot.debtorName || snapshot.clientName || loan?.debtorName || '').toLowerCase();
      return debtorName.includes(query);
    });
  }, [promissoryDocuments, loans, searchTerm]);

  const handleGenerate = async () => {
    if (!selectedLoan) return;
    if (selectedPreview?.missingFields.length) {
      setError(`Complete os dados pendentes: ${selectedPreview.missingFields.join(', ')}.`);
      return;
    }
    setGenerating(true);
    setError('');
    try {
      await onGenerate(selectedLoan);
      setSelectedLoanId('');
    }
    catch (cause) { setError(serverErrorMessage(cause, 'Não foi possível gerar a nota promissória.')); }
    finally { setGenerating(false); }
  };

  const handlePrint = (document: any) => {
    const snapshot = document.snapshot || document.snapshot_json || {};
    const html = document.snapshot_rendered_html || document.rendered_html || snapshot.html
      || DocumentTemplates.notaPromissoria(snapshot);
    if (!printDocument(html)) setError('O navegador bloqueou a impressão. Permita a abertura de uma nova aba e tente novamente.');
  };

  return <div className="space-y-5 animate-in slide-in-from-right duration-300">
    <div className="space-y-3">
      <SystemBackButton onClick={onBack} />
      <PageHeader
        icon={<AppIcon name="promissory" size={26} />}
        iconClassName="border-slate-700/70 bg-slate-900 shadow-black/30"
        title={<>Notas <span className="text-blue-400">Promissórias</span></>}
        subtitle="Gere e consulte os títulos vinculados aos contratos."
      />
    </div>

    <section aria-labelledby="promissory-generator-title" className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-4">
      <div>
        <h2 id="promissory-generator-title" className="text-sm font-semibold text-white">Gerar nota promissória</h2>
        <p className="mt-1 text-xs text-slate-400">A nota será registrada no Jurídico e vinculada ao contrato selecionado.</p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="promissory-loan">Contrato</label>
        <select id="promissory-loan" value={selectedLoanId} onChange={event => { setSelectedLoanId(event.target.value); setError(''); }}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100 focus-visible:outline-2 focus-visible:outline-blue-400">
          <option value="">Selecione um contrato com capital em aberto</option>
          {eligibleLoans.map(loan => {
            const amount = buildCapitalOnlyLegalTerms(loan, loan.activeAgreement).principalAmount;
            return <option key={loan.id} value={loan.id}>{formatDisplayName(loan.debtorName)} · {formatMoney(amount, isStealthMode)}</option>;
          })}
        </select>
        <button type="button" disabled={!selectedLoanId || generating || Boolean(selectedPreview?.missingFields.length)} onClick={() => void handleGenerate()}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-blue-300 disabled:cursor-not-allowed disabled:opacity-50">
          {generating ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true"/> : <FileText size={16} aria-hidden="true"/>}
          {generating ? 'Gerando…' : 'Gerar nota'}
        </button>
      </div>

      {selectedLoan && selectedPreview && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-slate-400">Prévia do título</p>
              <p className="text-sm font-semibold text-white truncate">{formatDisplayName(selectedLoan.debtorName)}</p>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                CPF/CNPJ: {selectedLoan.debtorDocument || 'Não informado'}
                {selectedPreview.dueDate ? ` · Próx. venc. ${formatBRDate(selectedPreview.dueDate)}` : ''}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-base font-bold text-blue-400 tabular-nums">{formatMoney(selectedPreview.amount, isStealthMode)}</p>
              <p className="text-[11px] text-slate-500 max-w-xs truncate" title={selectedPreview.words}>{selectedPreview.words}</p>
            </div>
          </div>

          {selectedPreview.hasExistingNote && (
            <p className="flex items-center gap-1.5 text-xs text-amber-300">
              <AlertCircle size={13} className="shrink-0" />
              Este contrato já possui uma nota promissória emitida abaixo.
            </p>
          )}
          {selectedPreview.missingFields.length > 0 && (
            <p className="flex items-center gap-1.5 text-xs text-amber-300/90">
              <AlertCircle size={13} className="shrink-0" />
              Dados pendentes para validade plena: {selectedPreview.missingFields.join(', ')}.
            </p>
          )}
        </div>
      )}

      {eligibleLoans.length === 0 && <p className="text-xs text-slate-400">Não há contratos ativos com capital em aberto para gerar uma nota.</p>}
      {error && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-950/20 px-3 py-2 text-xs text-rose-300">{error}</p>}
    </section>

    <section aria-labelledby="generated-promissory-notes-title" className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <h2 id="generated-promissory-notes-title" className="text-sm font-semibold text-white">
          Notas geradas <span className="font-normal text-slate-400 tabular-nums">({filteredDocuments.length})</span>
        </h2>
        {promissoryDocuments.length > 0 && (
          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Buscar nota por cliente..."
              className="w-full rounded-xl border border-slate-800 bg-slate-900/90 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 outline-none focus:border-blue-500/70 transition-colors"
            />
          </div>
        )}
      </div>

      {documentsLoading ? <p role="status" className="py-3 text-sm text-slate-400">Consultando notas registradas…</p>
        : documentsError ? <p role="alert" className="py-3 text-sm text-rose-300">Não foi possível carregar as notas registradas: {documentsError}</p>
        : filteredDocuments.length === 0 ? (
          <p className="rounded-xl border border-slate-800 bg-slate-900/40 px-4 py-8 text-center text-sm text-slate-400">
            {promissoryDocuments.length === 0 ? 'Nenhuma nota promissória foi gerada ainda.' : 'Nenhuma nota encontrada para essa busca.'}
          </p>
        ) : (
        <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
          {filteredDocuments.map(document => {
            const loan = loans.find(item => item.id === (document.loan_id || document.loanId));
            const snapshot = document.snapshot || document.snapshot_json || {};
            const debtorName = snapshot.debtorName || snapshot.clientName || loan?.debtorName || 'Contrato';
            const created = document.created_at ? new Date(document.created_at).toLocaleDateString('pt-BR') : '';
            const amount = snapshot.legalTotalAmount ?? snapshot.totalDebt ?? snapshot.amount;
            const isSigned = String(document.status_assinatura || '').toUpperCase() === 'ASSINADO';

            return <li key={document.id} className="flex h-full items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 hover:border-slate-700 transition-colors">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${isSigned ? 'bg-emerald-500' : 'bg-blue-400'}`} />
                  <p className="truncate text-sm font-semibold text-white" title={debtorName}>{formatDisplayName(debtorName)}</p>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 tabular-nums">
                  {created && <span className="inline-flex items-center gap-1"><CalendarDays size={12} aria-hidden="true"/>{created}</span>}
                  {amount != null && <><span>•</span><span className="font-semibold text-slate-200">{formatMoney(Number(amount), isStealthMode)}</span></>}
                  {isSigned ? (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                      <CheckCircle2 size={10} /> Assinada
                    </span>
                  ) : (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">Pendente</span>
                  )}
                </div>
              </div>
              <button type="button" onClick={() => handlePrint(document)} aria-label={`Imprimir nota promissória de ${debtorName}`}
                className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-3 text-xs font-medium text-slate-200 hover:border-blue-500/40 hover:bg-blue-500/15 hover:text-blue-300 focus-visible:outline-2 focus-visible:outline-blue-400 transition-colors">
                <Printer size={14} className="text-blue-400" aria-hidden="true"/><span>Imprimir</span>
              </button>
            </li>;
          })}
        </ul>
      )}
    </section>
  </div>;
};
