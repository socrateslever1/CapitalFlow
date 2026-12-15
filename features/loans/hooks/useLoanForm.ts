import { useEffect, useRef, useState } from 'react';
import { Loan, Client, CapitalSource, UserProfile, LoanDocument } from '../../../types';
import { supabase } from '../../../lib/supabase';
import { generateUUID } from '../../../utils/generators';
import { maskDocument, maskPhone, normalizeBrazilianPhone, parseCurrency } from '../../../utils/formatters';
import { safeFileFirst } from '../utils/formHelpers';
import { pickPhoneContact } from '../../../utils/contactPicker';
import { useContactSelectionScope } from '../../../hooks/useContactSelectionScope';
import { toStorageReference } from '../../../utils/storageUrl';
import { isTestSource } from '../../../utils/testSource';
import { validateLoanForm } from '../domain/loanForm.validators';
import { mapFormToLoan } from '../domain/loanForm.mapper';
import { normalizeOptionalCardFunding } from '../domain/optionalCardFunding';
import { usesSingleCardSource } from '../domain/cardFundingSource';
import { formatContractSaveError } from '../domain/contractSaveError';
import { addDaysUTC, addMonthsUTC, toISODateOnlyUTC } from '../../../utils/dateHelpers';
import { calculateAdditionalCapital, isPrincipalReduction } from '../../../domain/finance/capitalAdvance';
import { EMPTY_CAPITAL_ADVANCE_DRAFT, validateAdvanceOrigin, type CapitalAdvanceDraft } from '../../../domain/finance/capitalAdvanceOrigins';
import { DEFAULT_FUNDING_ORIGIN, projectedAvailability } from '../../../domain/finance/contractFundingOrigin';
import { deriveFundingValues, FundingCalculationMode } from '../../../domain/finance/installmentFunding';

interface UseLoanFormProps {
  onAdd: (loan: Loan) => void | Promise<void>;
  onCancel: () => void;
  initialData?: Loan | null;
  clients: Client[];
  sources: CapitalSource[];
  userProfile?: UserProfile | null;
}

export const useLoanForm = ({ onAdd, initialData, clients, sources, userProfile }: UseLoanFormProps) => {
  const [formData, setFormData] = useState<any>({});
  const [fixedDuration, setFixedDuration] = useState('30');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [attachments, setAttachments] = useState<string[]>([]);
  const [documentPhotos, setDocumentPhotos] = useState<string[]>([]);
  const [customDocuments, setCustomDocuments] = useState<LoanDocument[]>([]);
  const [showCamera, setShowCamera] = useState<{ active: boolean; type: 'guarantee' | 'document' }>({ active: false, type: 'guarantee' });
  const [manualFirstDueDate, setManualFirstDueDate] = useState('');
  const [formNotice, setFormNotice] = useState<{ type: 'error' | 'info' | 'success'; message: string } | null>(null);
  // Origem e custo do aporte feito ao aumentar o capital na edição; fora de formData para não contar como outra alteração.
  const [capitalAdvance, setCapitalAdvance] = useState<CapitalAdvanceDraft>(EMPTY_CAPITAL_ADVANCE_DRAFT);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const submissionInFlightRef = useRef(false);
  // Outro contrato na mesma janela: a origem sugerida e o custo do aporte anterior não valem mais.
  useEffect(() => { setCapitalAdvance(EMPTY_CAPITAL_ADVANCE_DRAFT); }, [initialData?.id]);
  const pendingNewLoanIdRef = useRef<string | null>(null);
  const originalEditRef = useRef<{ form: Record<string, unknown>; dueDate: string; attachments: string; documents: string } | null>(null);

  useEffect(() => {
    if (initialData) {
      const fundingMode = ((initialData as any).fundingCalculationMode || 'TOTAL') as FundingCalculationMode;
      const fundingCount = Number((initialData as any).fundingInstallmentsCount || 1);
      const fundingSourceValue = fundingMode === 'RATE'
        ? Number((initialData as any).fundingMonthlyRate || 0)
        : fundingMode === 'INSTALLMENT'
          ? Number((initialData as any).fundingInstallmentValue || 0)
          : Number((initialData as any).fundingTotalPayable || 0);
      const derivedFunding = deriveFundingValues(Number(initialData.principal || 0), fundingCount, fundingMode, fundingSourceValue);
      const loadedForm = {
        clientId: initialData.clientId || '',
        debtorName: initialData.debtorName || '',
        debtorPhone: initialData.debtorPhone || '',
        debtorDocument: initialData.debtorDocument || '',
        debtorAddress: initialData.debtorAddress || '',
        sourceId: initialData.sourceId || '',
        fundingAllocations: initialData.fundingAllocations?.map((allocation) => ({ sourceId: allocation.sourceId, amount: String(allocation.amount) })) || [{ sourceId: initialData.sourceId || '', amount: String(initialData.principal ?? '') }],
        principal: String(initialData.principal ?? ''),
        interestRate: String(initialData.interestRate ?? ''),
        finePercent: String(initialData.finePercent ?? ''),
        dailyInterestPercent: String(initialData.dailyInterestPercent ?? ''),
        startDate: String(initialData.startDate || '').slice(0, 10),
        billingCycle: initialData.billingCycle || 'MONTHLY',
        fundingTotalPayable: initialData.billingCycle === 'INSTALLMENT_FIXED' && fundingSourceValue > 0 ? derivedFunding.total.toFixed(2) : String((initialData as any).fundingTotalPayable ?? ''),
        fundingInstallmentsCount: String((initialData as any).fundingInstallmentsCount ?? ''),
        fundingMonthlyRate: initialData.billingCycle === 'INSTALLMENT_FIXED' && fundingSourceValue > 0 ? String(derivedFunding.monthlyRate) : String((initialData as any).fundingMonthlyRate ?? ''),
        fundingInstallmentValue: initialData.billingCycle === 'INSTALLMENT_FIXED' && fundingSourceValue > 0 ? derivedFunding.installment.toFixed(2) : String((initialData as any).fundingInstallmentValue ?? ''),
        customerMarginPercent: String((initialData as any).customerMarginPercent ?? ''),
        fundingCalculationMode: fundingMode,
        fundingOperatorAbsorbsInterest: (initialData as any).fundingOperatorAbsorbsInterest === true,
        fundingPaymentMethod: (initialData as any).fundingPaymentMethod || 'CREDIT_CARD',
        cardOriginInstallmentMode: Number((initialData as any).cardPurchaseInstallmentsCount || (initialData as any).policiesSnapshot?.cardPurchaseInstallmentsCount || 1) > 1 ? 'INSTALLMENTS' : 'SINGLE',
        cardPurchaseInstallmentsCount: String((initialData as any).cardPurchaseInstallmentsCount || (initialData as any).policiesSnapshot?.cardPurchaseInstallmentsCount || '1'),
        fundingFeePercent: String((initialData as any).fundingFeePercent ?? ''),
        fundingProvider: String((initialData as any).fundingProvider ?? ''),
        cardPurchaseAlreadyCharged: initialData.policiesSnapshot?.cardPurchaseAlreadyCharged === true,
        cardPurchaseChargeDate: String(initialData.policiesSnapshot?.cardPurchaseChargeDate || ''),
        cardPurchaseChargedAmount: String(initialData.policiesSnapshot?.cardPurchaseChargedAmount || ''),
        cardPurchaseBankReference: String(initialData.policiesSnapshot?.cardPurchaseBankReference || ''),
        collectionDaysMode: initialData.collectionDaysMode || (initialData.skipWeekends ? 'SKIP_WEEKEND' : 'ALL_DAYS'),
        interestFreeInstallment: initialData.interestFreeInstallment === true || initialData.policiesSnapshot?.interestFreeInstallment === true,
      };
      setFormData(loadedForm);
      setAttachments(Array.isArray((initialData as any).attachments) ? (initialData as any).attachments : []);
      setCustomDocuments(Array.isArray((initialData as any).documents) ? (initialData as any).documents : []);
      const firstDue = [...(initialData.installments || [])].sort((a, b) => Number(a.number || 0) - Number(b.number || 0))[0]?.dueDate;
      const loanDate = String(initialData.startDate || '').slice(0, 10);
      const loadedDueDate = firstDue ? String(firstDue).slice(0, 10) : toISODateOnlyUTC(addDaysUTC(loanDate, 30));
      setManualFirstDueDate(loadedDueDate);
      originalEditRef.current = { form: loadedForm, dueDate: loadedDueDate, attachments: JSON.stringify(Array.isArray((initialData as any).attachments) ? (initialData as any).attachments : []), documents: JSON.stringify(Array.isArray((initialData as any).documents) ? (initialData as any).documents : []) };
    } else {
      originalEditRef.current = null;
      const today = toISODateOnlyUTC(new Date());
      setFormData({
        clientId: '', debtorName: '', debtorPhone: '', debtorDocument: '', debtorAddress: '',
        sourceId: '', principal: '', interestRate: '', finePercent: '2', dailyInterestPercent: '1',
        fundingOrigin: DEFAULT_FUNDING_ORIGIN,
        fundingAllocations: [{ sourceId: '', amount: '' }],
        startDate: today, billingCycle: 'MONTHLY', fundingTotalPayable: '', fundingInstallmentsCount: '1',
        fundingMonthlyRate: '', fundingInstallmentValue: '', customerMarginPercent: '30', fundingCalculationMode: 'TOTAL', fundingOperatorAbsorbsInterest: false,
        fundingFeePercent: '', fundingProvider: '', fundingPaymentMethod: 'BANK_ACCOUNT_DEBIT',
        cardPurchaseAlreadyCharged: false, cardPurchaseChargeDate: '', cardPurchaseChargedAmount: '', cardPurchaseBankReference: '',
        cardOriginInstallmentMode: 'SINGLE', cardPurchaseInstallmentsCount: '1', collectionDaysMode: 'ALL_DAYS', interestFreeInstallment: false
      });
      setManualFirstDueDate(toISODateOnlyUTC(addDaysUTC(today, 30)));
    }
  }, [initialData]);

  const isDailyModality = ['DAILY_FREE', 'DAILY_FIXED_TERM'].includes(formData.billingCycle);

  useEffect(() => {
      return () => {
          customDocuments.forEach(doc => {
              if (doc.url.startsWith('blob:')) URL.revokeObjectURL(doc.url);
          });
      };
  }, [customDocuments]);

  useEffect(() => {
      return () => {
          if (videoRef.current && videoRef.current.srcObject) {
              const stream = videoRef.current.srcObject as MediaStream;
              stream.getTracks().forEach(t => t.stop());
          }
      };
  }, []);

  const handleClientSelect = (id: string) => {
    if (!id) { setFormData({ ...formData, clientId: '' }); return; }
    const client = clients.find(c => c.id === id);
    if (client) {
      setFormData({
        ...formData,
        clientId: client.id,
        debtorName: client.name,
        debtorPhone: maskPhone(client.phone),
        debtorDocument: maskDocument(client.document),
        debtorAddress: client.address || '',
        ...(!initialData ? {
          collectionDaysMode: client.collectionDaysMode || client.collection_days_mode || formData.collectionDaysMode || 'ALL_DAYS'
        } : {})
      });
    }
  };

  const startCamera = async (type: 'guarantee' | 'document') => {
    setShowCamera({ active: true, type });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch (err: any) {
      console.error("Camera Error:", err);
      let errorMsg = "Erro ao acessar a câmera.";
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') errorMsg = "Permissão da câmera negada.";
      else if (err.name === 'NotFoundError') errorMsg = "Nenhuma câmera encontrada.";
      alert(errorMsg);
      setShowCamera({ active: false, type });
    }
  };

  const takePhoto = () => {
    if (videoRef.current) {
      const canvas = document.createElement('canvas');
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;
      canvas.getContext('2d')?.drawImage(videoRef.current, 0, 0);
      const photo = canvas.toDataURL('image/jpeg');
      if (showCamera.type === 'guarantee') setAttachments([...attachments, photo]);
      else setDocumentPhotos([...documentPhotos, photo]);
    }
  };

  const stopCamera = () => {
    const stream = videoRef.current?.srcObject as MediaStream;
    stream?.getTracks().forEach(t => t.stop());
    setShowCamera({ ...showCamera, active: false });
  };

  const contactFormScope = useContactSelectionScope(JSON.stringify([userProfile?.id ?? '', userProfile?.supervisor_id ?? '', initialData?.id ?? '']));
  const handlePickContact = async () => {
    const scope = contactFormScope.current;
    try {
      const contact = await pickPhoneContact();
      if (!contact || scope !== contactFormScope.current) return;
      setFormData((prev: any) => ({
        ...prev,
        debtorName: prev.clientId || initialData || prev.debtorName?.trim() ? prev.debtorName : contact.name,
        debtorPhone: contact.phone,
      }));
    } catch (error) {
      if (scope === contactFormScope.current) {
        setFormNotice({ type: 'error', message: error instanceof Error ? error.message : 'Não foi possível importar o contato.' });
      }
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = safeFileFirst(e.target.files);
      if (file) {
          const fileType = file.type?.includes('pdf') ? 'PDF' : 'IMAGE';
          setIsUploading(true);
          try {
              let publicUrl = '';
              if (userProfile?.id === 'DEMO') {
                  publicUrl = URL.createObjectURL(file);
              } else {
                  const ext = file.name.split('.').pop() || 'bin';
                  const path = `${userProfile?.id}/${Date.now()}-${Math.random().toString(36).substring(7)}.${ext}`;
                  const { error: uploadError } = await supabase.storage.from('documentos').upload(path, file);
                  if (uploadError) throw uploadError;
                  publicUrl = toStorageReference('documentos', path);
              }
              const newDoc: LoanDocument = { id: generateUUID(), url: publicUrl, name: file.name, type: fileType as any, visibleToClient: false, uploadedAt: new Date().toISOString() };
              setCustomDocuments([...customDocuments, newDoc]);
          } catch (err: any) { alert("Erro ao enviar arquivo: " + err.message); } finally { setIsUploading(false); if (fileInputRef.current) fileInputRef.current.value = ''; }
      }
  };

  const toggleDocVisibility = (docId: string) => setCustomDocuments(docs => docs.map(d => d.id === docId ? { ...d, visibleToClient: !d.visibleToClient } : d));

  const removeDoc = (docId: string) => {
      if(confirm('Remover este documento?')) {
          const target = customDocuments.find(d => d.id === docId);
          if (target && target.url.startsWith('blob:')) URL.revokeObjectURL(target.url);
          setCustomDocuments(docs => docs.filter(d => d.id !== docId));
      }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submissionInFlightRef.current) return;
    setFormNotice(null);
    const requestedPrincipal = Number(String(formData.principal || '').replace(',', '.')) || 0;
    const currentPrincipal = Number(initialData?.principal || 0);
    if (initialData && (!Number.isFinite(requestedPrincipal) || requestedPrincipal <= 0 || Math.abs(requestedPrincipal * 100 - Math.round(requestedPrincipal * 100)) > 0.000001)) {
      setFormNotice({ type: 'error', message: 'Informe um capital maior que zero, com até duas casas decimais.' });
      return;
    }
    const principalReduction = !!initialData && isPrincipalReduction(requestedPrincipal, currentPrincipal);

    const principalIncrease = !!initialData && calculateAdditionalCapital(requestedPrincipal, currentPrincipal) > 0;
    if (initialData && (principalIncrease || principalReduction)) {
      const original = originalEditRef.current;
      const keys = new Set([...Object.keys(formData), ...Object.keys(original?.form || {})]);
      const otherChanges = !original || [...keys].some(key => key !== 'principal' && JSON.stringify(formData[key]) !== JSON.stringify(original.form[key]))
        || original.dueDate !== manualFirstDueDate || original.attachments !== JSON.stringify(attachments)
        || original.documents !== JSON.stringify(customDocuments) || documentPhotos.length > 0 || fixedDuration !== '30';
      if (otherChanges) {
        setFormNotice({ type: 'error', message: 'Ajuste somente o capital nesta operação. Salve alterações de cliente, vencimento, taxa ou documentos separadamente.' });
        return;
      }
      if ((initialData.fundingAllocations?.length || 0) > 1) {
        setFormNotice({ type: 'error', message: 'Contratos com várias fontes precisam de conciliação antes do ajuste de capital.' });
        return;
      }
      const delta = Math.round((requestedPrincipal - currentPrincipal) * 100) / 100;
      const money = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      if (delta > 0) {
        // Aumento de capital = novo aporte: origem escolhida na janela e custo do cartão no mesmo lançamento.
        const origin = capitalAdvance.origin;
        const cardTotal = origin?.kind === 'CARD' && capitalAdvance.total.trim() ? parseCurrency(capitalAdvance.total) : delta;
        const problem = validateAdvanceOrigin(origin ?? undefined, delta, cardTotal);
        if (problem || !origin) {
          setFormNotice({ type: 'error', message: problem || 'Selecione a origem do aporte.' });
          return;
        }
        const confirmedAdvance = window.confirm('Novo aporte de ' + money(delta) + '.'
          + '\n\nNo contrato: ' + money(currentPrincipal) + ' → ' + money(requestedPrincipal)
          + (origin.kind === 'CARD' ? '\nNo cartão ' + origin.label + ': ' + money(cardTotal)
            + (cardTotal > delta ? ' (custo ' + money(Math.round((cardTotal - delta) * 100) / 100) + ')' : '')
            : '\nOrigem: ' + origin.label)
          + '\n\nConfirma o aporte?');
        if (!confirmedAdvance) return;
        submissionInFlightRef.current = true;
        setIsSubmitting(true);
        try {
          await onAdd({ ...initialData, principal: requestedPrincipal,
            capitalAdvance: { originKind: origin.kind, originId: origin.origin_id, cardTotal: origin.kind === 'CARD' ? cardTotal : undefined } } as Loan);
        } catch (err: unknown) {
          console.error('Erro ao registrar aporte:', err);
          setFormNotice({ type: 'error', message: formatContractSaveError(err, true) });
        } finally {
          submissionInFlightRef.current = false;
          setIsSubmitting(false);
        }
        return;
      }
      const source = sources.find(item => item.id === initialData.sourceId);
      if (!source) {
        setFormNotice({ type: 'error', message: 'A fonte original do contrato não está disponível, então não dá para reduzir o capital e devolver o valor a ela. Reative a fonte ou salve sem mexer no capital.' });
        return;
      }
      const projected = Math.round((Number(source.balance) - delta) * 100) / 100;
      const action = delta > 0
        ? 'Novo aporte de ' + money(delta) + '.'
        : 'Correção de capital de ' + money(-delta) + '. O valor volta à fonte, sem registrar recebimento do cliente.';
      const confirmed = window.confirm(action + '\n\nCapital: ' + money(currentPrincipal) + ' → ' + money(requestedPrincipal)
        + '\nSaldo da fonte após ajuste: ' + money(projected)
        + (projected < 0 ? '\nA fonte ficará com saldo negativo.' : '') + '\n\nConfirma o ajuste?');
      if (!confirmed) return;
      submissionInFlightRef.current = true;
      setIsSubmitting(true);
      try {
        const payload = { ...initialData, principal: requestedPrincipal,
          fundingAllocations: [{ sourceId: initialData.sourceId, amount: requestedPrincipal }],
          capitalEditAllowNegative: projected < 0 };
        await onAdd(payload);
      } catch (err: unknown) {
        console.error('Erro ao ajustar capital:', err);
        setFormNotice({ type: 'error', message: formatContractSaveError(err, true) });
      } finally {
        submissionInFlightRef.current = false;
        setIsSubmitting(false);
      }
      return;
    }

    const originalSourceIds = initialData
      ? [...new Set([
          ...(initialData.fundingAllocations || []).map((allocation) => allocation.sourceId),
          initialData.sourceId,
        ].filter(Boolean))]
      : undefined;
    const { isValid, error } = validateLoanForm(formData, sources, !!initialData, originalSourceIds);

    if (!isValid) {
        setFormNotice({ type: 'error', message: error || 'Confira os dados do contrato.' });
        return;
    }

    if (!initialData && (formData.fundingOrigin?.kind === 'ACCOUNT' || formData.fundingOrigin?.kind === 'CARD')) {
        // Aviso contábil, nunca bloqueio: o CapitalFlow registra a operação informada; saldos e limites podem ficar negativos.
        const available = Number(formData.fundingOrigin.available);
        const outflow = formData.fundingOrigin.kind === 'CARD'
            ? (parseCurrency(String(formData.fundingTotalPayable || '')) || requestedPrincipal) : requestedPrincipal;
        const projected = projectedAvailability(Number.isFinite(available) ? available : null, outflow);
        if (projected != null && projected < 0) {
            const money = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            if (!window.confirm(`AVISO CONTÁBIL:\n\nApós esta emissão, ${formData.fundingOrigin.kind === 'CARD' ? 'a disponibilidade do cartão' : 'o saldo da conta'} ficará em R$ ${money(projected)}.\n\nO CapitalFlow registra a operação informada; nada será compensado por outra origem.\n\nDeseja continuar?`)) return;
        }
    }

    if (formData.sourceId && !initialData) {
        const selectedSource = sources.find(source => source.id === formData.sourceId);
        const cardFunded = usesSingleCardSource(
            selectedSource?.type,
            formData.fundingPaymentMethod,
            formData.fundingAllocations?.length || 0,
        );
        if (selectedSource && !cardFunded && !isTestSource(selectedSource) && requestedPrincipal > selectedSource.balance) {
            const money = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            const deficit = requestedPrincipal - selectedSource.balance;
            if (!window.confirm(`AVISO CONTÁBIL:\n\nO valor do empréstimo (R$ ${money(requestedPrincipal)}) é maior que o saldo na fonte ${selectedSource.name} (R$ ${money(selectedSource.balance)}).\n\nIsso deixará a fonte com saldo negativo de R$ -${money(deficit)}.\n\nDeseja confirmar esta saída de caixa?`)) return;
        }
    }

    submissionInFlightRef.current = true;
    setIsSubmitting(true);
    try {
        const selectedFundingSource = sources.find(source => source.id === formData.sourceId);
        const normalizedForm = normalizeOptionalCardFunding(formData, formData.fundingOrigin?.kind === 'CARD' ? 'CARD' : selectedFundingSource?.type, !!initialData);
        const loanPayload = mapFormToLoan(
            normalizedForm,
            fixedDuration,
            initialData || null,
            attachments,
            documentPhotos,
            customDocuments,
            userProfile?.id || '',
            manualFirstDueDate
        );
        if (!initialData) {
            // Preserva o ID nas tentativas: evita criar outro contrato se a primeira
            // gravação tiver sido concluída parcialmente e a resposta se perder.
            if (pendingNewLoanIdRef.current) loanPayload.id = pendingNewLoanIdRef.current;
            else pendingNewLoanIdRef.current = loanPayload.id;
        }

        const hasActiveAgreement = !!initialData && ['EM_ACORDO', 'IN_AGREEMENT'].includes(String(initialData.status || '').toUpperCase());

        if (hasActiveAgreement && initialData && requestedPrincipal >= currentPrincipal - 0.005) {
            loanPayload.principal = initialData.principal;
            loanPayload.billingCycle = initialData.billingCycle;
            loanPayload.startDate = initialData.startDate;
            loanPayload.totalToReceive = initialData.totalToReceive;
            loanPayload.installments = [];
        } else if (loanPayload.installments?.length && manualFirstDueDate) {
            if (formData.billingCycle === 'INSTALLMENT_FIXED') {
                loanPayload.installments = loanPayload.installments.map((inst, index) => ({
                    ...inst,
                    dueDate: toISODateOnlyUTC(addMonthsUTC(manualFirstDueDate, index)),
                }));
            } else {
                loanPayload.installments[0].dueDate = manualFirstDueDate;
            }
        }

        await onAdd(loanPayload);
    } catch (err: any) {
        console.error("Erro interno no formulário:", err);
        setFormNotice({ type: 'error', message: formatContractSaveError(err, !!initialData) });
    } finally {
        submissionInFlightRef.current = false;
        setIsSubmitting(false);
    }
  };

  return {
    formData, setFormData,
    fixedDuration, setFixedDuration,
    isSubmitting, isUploading,
    attachments, documentPhotos, customDocuments,
    showCamera, videoRef, fileInputRef,
    manualFirstDueDate, setManualFirstDueDate,
    formNotice, setFormNotice,
    isDailyModality,
    capitalAdvance, setCapitalAdvance,
    startCamera, takePhoto, stopCamera,
    handleClientSelect, handlePickContact,
    handleFileUpload, toggleDocVisibility, removeDoc,
    handleSubmit
  };
};
