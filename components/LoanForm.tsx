
import React from 'react';
import { Modal } from './ui/Modal';
import { AppIcon } from './icons/AppIcons';
import { Loan, Client, CapitalSource, UserProfile } from '../types';
import { X, Camera, AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { formatBRDate } from '../utils/dateHelpers';
import { useLoanForm } from '../features/loans/hooks/useLoanForm';
import { LoanFormClientSection } from './forms/LoanFormClientSection';
import { LoanFormFinancialSection } from './forms/LoanFormFinancialSection';
import { LoanFormDocumentsSection } from './forms/LoanFormDocumentsSection';
import { LoanFormActions } from './forms/LoanFormActions';

interface LoanFormProps {
  onAdd: (loan: Loan) => void | Promise<void>;
  onCancel: () => void;
  initialData?: Loan | null;
  clients: Client[];
  sources: CapitalSource[];
  userProfile?: UserProfile | null;
  onOpenNewAporte?: () => void;
  /** Simulador fundido no Novo Contrato (fora da barra): abre a aba Simulador. */
  onOpenSimulator?: () => void;
}

export const LoanForm: React.FC<LoanFormProps> = (props) => {
  const formId = React.useId();
  const noticeRef = React.useRef<HTMLDivElement>(null);
  const {
    formData, setFormData,
    fixedDuration, setFixedDuration,
    isSubmitting, isUploading,
    attachments, customDocuments,
    showCamera, videoRef, fileInputRef,
    manualFirstDueDate, setManualFirstDueDate, formNotice, setFormNotice, isDailyModality,
    capitalAdvance, setCapitalAdvance,
    startCamera, takePhoto, stopCamera,
    handleClientSelect, handlePickContact,
    handleFileUpload, toggleDocVisibility, removeDoc,
    handleSubmit
  } = useLoanForm(props);

  React.useEffect(() => {
    if (formNotice?.type === 'error') {
      noticeRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [formNotice]);

  return (
    <>
      <Modal guardUnsavedChanges guardResetKey={props.initialData?.id || 'new'} onClose={() => { if (showCamera.active) stopCamera(); props.onCancel(); }}
        title={props.initialData ? 'Ajustar Contrato' : 'Novo Contrato'} subtitle="Configuração de Empréstimo"
        icon={<AppIcon name={props.initialData ? 'edit' : 'contracts'} size={26} className="cf-icon-header-in" />} size="xl" busy={isSubmitting || isUploading}
        footer={<LoanFormActions formId={formId} isSubmitting={isSubmitting || isUploading} isEditing={!!props.initialData} />}>
            {!props.initialData && props.onOpenSimulator && (
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                <p className="text-xs text-slate-400">Quer testar valores, prazos e taxas antes de preencher? O simulador emite o contrato a partir da simulação.</p>
                <button type="button" onClick={props.onOpenSimulator}
                  className="shrink-0 rounded-lg border border-blue-500/40 bg-blue-500/10 px-4 py-2 text-xs font-semibold text-blue-200 hover:bg-blue-500/20">
                  Simular antes
                </button>
              </div>
            )}
            {props.initialData && (
                <div className="mb-8 bg-blue-600/5 p-4 rounded-lg border border-blue-500/15 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0 flex-1">
                      <div className="p-2.5 bg-blue-600/10 rounded-lg text-blue-400 shrink-0"><AppIcon name="details" size={22}/></div>
                      <div className="min-w-0">
                          <p className="text-[10px] font-black uppercase text-blue-500/70 tracking-widest">Auditoria do Registro</p>
                          <p className="text-xs text-slate-300 font-bold">Iniciado em: {formatBRDate(props.initialData.createdAt || props.initialData.startDate)}</p>
                          <p className="text-[10px] text-slate-400 mt-1">
                            {String(props.initialData.billingCycle || '').toUpperCase() === 'DAILY_FREE'
                              ? 'Na Diária Livre, o capital pode ser ajustado aqui. Reduções são registradas e reconciliadas sem apagar o principal original.'
                              : 'Principal original e parcelas já liquidadas são preservados. Para adicionar novo capital com escolha de conta, cartão e taxas, use o atalho Novo Aporte.'}
                          </p>
                      </div>
                    </div>
                    {props.onOpenNewAporte && (
                      <button
                        type="button"
                        onClick={props.onOpenNewAporte}
                        disabled={isSubmitting || isUploading}
                        className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-blue-500/40 bg-blue-600/20 px-3.5 py-2 text-xs font-semibold text-blue-100 hover:bg-blue-600 hover:text-white transition-colors disabled:opacity-50"
                      >
                        <AppIcon name="capital" size={16} />
                        <span>Novo Aporte</span>
                      </button>
                    )}
                </div>
            )}

            <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-10">
              {/* Anexos não são campos: expõe a contagem para a guarda anti-fechar. */}
              <span hidden data-dirty-key="attachments" data-dirty-value={`${attachments.length}:${customDocuments.length}`} />
              {formNotice && (
                <div ref={noticeRef} role={formNotice.type === 'error' ? 'alert' : 'status'} className={`flex items-start gap-3 rounded-lg border px-4 py-3 ${formNotice.type === 'error' ? 'border-rose-500/30 bg-rose-500/10 text-rose-200' : formNotice.type === 'success' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border-blue-500/30 bg-blue-500/10 text-blue-200'}`}>
                  <div className="mt-0.5 shrink-0">
                    {formNotice.type === 'error' ? <AlertCircle size={17}/> : formNotice.type === 'success' ? <CheckCircle2 size={17}/> : <Info size={17}/>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-black uppercase tracking-wide">{formNotice.type === 'error' ? 'Não foi possível continuar' : formNotice.type === 'success' ? 'Concluído' : 'Atenção'}</p>
                    <p className="mt-1 text-[11px] font-semibold leading-relaxed opacity-90">{formNotice.message}</p>
                  </div>
                  <button type="button" onClick={() => setFormNotice(null)} className="shrink-0 rounded-md p-1 opacity-60 transition hover:bg-white/10 hover:opacity-100" aria-label="Fechar aviso"><X size={14}/></button>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                <div className="space-y-6">
                    <LoanFormClientSection
                        clients={props.clients}
                        formData={formData}
                        setFormData={setFormData}
                        handleClientSelect={handleClientSelect}
                        handlePickContact={handlePickContact}
                    />
                </div>

                <div className="space-y-6">
                    <LoanFormFinancialSection
                        sources={props.sources}
                        profileId={props.userProfile?.supervisor_id || props.userProfile?.id || ''}
                        formData={formData}
                        setFormData={setFormData}
                        isDailyModality={isDailyModality}
                        fixedDuration={fixedDuration}
                        setFixedDuration={setFixedDuration}
                        manualFirstDueDate={manualFirstDueDate}
                        setManualFirstDueDate={setManualFirstDueDate}
                        isEditing={!!props.initialData}
                        initialLoan={props.initialData}
                        capitalAdvance={props.initialData ? {
                          profileId: props.userProfile?.supervisor_id || props.userProfile?.id || '',
                          currentPrincipal: Number(props.initialData.principal || 0),
                          loanSourceId: props.initialData.sourceId,
                          fundingPaymentMethod: props.initialData.fundingPaymentMethod,
                          draft: capitalAdvance,
                          onDraft: setCapitalAdvance,
                        } : undefined}
                    />
                </div>

                <div className="space-y-6">
                    <LoanFormDocumentsSection
                        formData={formData}
                        setFormData={setFormData}
                        attachments={attachments}
                        customDocuments={customDocuments}
                        startCamera={startCamera}
                        fileInputRef={fileInputRef}
                        isUploading={isUploading}
                        handleFileUpload={handleFileUpload}
                        toggleDocVisibility={toggleDocVisibility}
                        removeDoc={removeDoc}
                    />
                </div>
              </div>

            </form>
      </Modal>
      {showCamera.active && (
        <Modal onClose={stopCamera} title="Modo captura" icon={<Camera size={22} />} size="lg" variant="fullscreen">
          <div className="mb-6 text-white text-[10px] font-black uppercase tracking-[0.3em] bg-blue-600 px-6 py-2 rounded-lg">MODO CAPTURA</div>
          <video ref={videoRef} autoPlay playsInline className="w-full max-w-2xl h-auto border-4 border-slate-900 rounded-lg shadow-2xl shadow-blue-900/20" />
          <div className="mt-8 sm:mt-12 flex gap-10">
            <button onClick={stopCamera} className="p-6 bg-slate-800 rounded-lg text-slate-400 hover:text-white hover:bg-rose-600 transition-all shadow-xl"><X size={28}/></button>
            <button onClick={takePhoto} className="p-10 bg-white rounded-lg text-black shadow-2xl shadow-white/10 active:scale-90 transition-transform"><Camera size={36}/></button>
          </div>
        </Modal>
      )}
    </>
  );
};
