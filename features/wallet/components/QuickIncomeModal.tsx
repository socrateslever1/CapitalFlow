import { FieldError, FormErrorSummary, invalidFieldClass, scrollFieldIntoView, useFieldErrorId } from '../../../components/forms/FieldError';
import { GuardedCloseButton } from '../../../components/ui/unsavedChangesGuard';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { localDiagnostics } from '../../../services/localDiagnostics';
import { ArrowDownToLine, Building2, ChevronDown, HandCoins, Landmark, ShieldCheck } from 'lucide-react';
import { Modal, modalPrimaryActionClass } from '../../../components/ui/Modal';
import { useWalletSnapshot } from '../hooks/useWalletSnapshot';
import { personalWalletService } from '../../../services/personalWallet.service';
import { openContractInstallments, prepareManualIncome, resolveClientReceipt, ManualIncomeValidationError } from '../domain/quickReceipt';
import { selectedReceiptAccount, receiptAccountOptions } from '../domain/receiptAccountOptions';
import { generateUUID } from '../../../utils/generators';
import { calculateTotalDue } from '../../../domain/finance/calculations';
import { formatMoney } from '../../../utils/formatters';
import { useFinancialPrivacy } from '../../../contexts/FinancialPrivacyContext';
import { useModal } from '../../../contexts/ModalContext';
import { FinancialCalculatorInput } from '../../../components/forms/FinancialCalculatorInput';
import { SelectOptionList } from '../../../components/ui/SelectOptionList';
import { ReceiptAccountDestinationList } from '../../../components/wallet/ReceiptDestinationSelector';
import { CategoryPickerField } from '../../../components/wallet/CategoryIconPicker';
import { WalletAccountLogo } from '../../../components/wallet/WalletAccountLogo';
import { notifyFinancialDataChanged } from '../../../utils/appSyncEvents';
import { businessDateInManaus } from '../../../utils/businessDate';
import { isLoanArchived } from '../../../utils/loanFilterResolver';
import {
  matchBankNoticeAccount, matchBankNoticeAccountCandidates, suggestClientByPayer,
} from '../domain/bankNoticeReview';
import { confirmAgreementReceipt } from '../../agreements/services/agreementReceiptFlow';
import {
  AgreementReceiptDestinationField, type AgreementReceiptDestination,
} from '../../agreements/components/AgreementReceiptDestinationDialog';
import {
  PaymentManagerModal, type PaymentManagerFooterState,
} from '../../../components/modals/PaymentManagerModal';
import { serverErrorMessage } from '../../../i18n';

type ReceiveMode = 'COMMON' | 'CLIENT';
export type QuickIncomeNotificationPrefill = {
  amountCents: number; description: string; date: string; requestId: string;
  institution?: string;
  cardLastFour?: string;
  /** Nome de quem mandou: já sugere o cliente na aba Cliente CapitalFlow. */
  payer?: string;
  /** Aviso de Pix: forma de recebimento abre em Pix. */
  isPix?: boolean;
};
type Props = {
  onClose: () => void;
  notificationPrefill?: QuickIncomeNotificationPrefill;
  onSaved?: () => Promise<void>;
  /**
   * Rodapé fixo único (25/12/2026): o botão Confirmar mora no rodapé
   * da janela que envolve o formulário (conferência do radar ou
   * "Receber valor"), nunca dentro do corpo rolável nem duplicado.
   * O formulário espelha modo/salvando/erro/rótulo para esse rodapé;
   * na aba Cliente, a ação é disparada por `clientActionRef`.
   */
  onFooterStateChange?: (state: QuickIncomeFooterState) => void;
  clientActionRef?: React.MutableRefObject<(() => void) | null>;
};

export type QuickIncomeFooterState = {
  mode: ReceiveMode;
  saving: boolean;
  /** Resumo de erro exibido acima do botão no rodapé fixo. */
  error: string;
  /** Rótulo da ação da aba Cliente CapitalFlow. */
  clientActionLabel: string;
};
const inputClass = 'mt-1 w-full min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-blue-500';
const labelClass = 'block min-w-0 text-xs font-semibold text-slate-300';
const today = () => businessDateInManaus();

const OrdinaryReceipt: React.FC<Props & { active: boolean }> = ({
  onClose, notificationPrefill, onSaved, active, onFooterStateChange,
}) => {
  const privacyHidden = useFinancialPrivacy();
  const { data, loading, error: loadError, refresh } = useWalletSnapshot();
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState(notificationPrefill ? (notificationPrefill.amountCents / 100).toFixed(2).replace('.', ',') : '');
  const [date, setDate] = useState(notificationPrefill?.date || today);
  const [description, setDescription] = useState(notificationPrefill?.description || '');
  const [category, setCategory] = useState('Outras receitas');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldError,setFieldError]=useState<ManualIncomeValidationError|null>(null);
  const fieldId=useFieldErrorId();
  const message=(field:ManualIncomeValidationError['field'])=>fieldError?.field===field?fieldError.message:undefined;
  const clear=(field:ManualIncomeValidationError['field'])=>setFieldError(prev=>prev?.field===field?null:prev);
  const requestId = useRef(notificationPrefill?.requestId || generateUUID());
  const [choosingAccount, setChoosingAccount] = useState(false);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const accounts = useMemo(() => receiptAccountOptions(data?.accounts ?? []), [data]);
  const selectedAccount = selectedReceiptAccount(accounts, accountId);
  // Origem identificada da notificação (banco/cartão): casamento único
  // pré-seleciona a conta (trocável); ambíguo mostra as candidatas
  // primeiro e pede a escolha — nunca ignora o banco que chegou.
  const noticeForMatch = useMemo(() => notificationPrefill?.institution ? {
    institution: notificationPrefill.institution,
    cardLastFour: notificationPrefill.cardLastFour || null,
    cents: notificationPrefill.amountCents, at: Date.now(),
    mode: 'ACCOUNT' as const, direction: 'IN' as const,
  } : null, [notificationPrefill]);
  const accountCandidates = useMemo(() => noticeForMatch
    ? matchBankNoticeAccountCandidates(noticeForMatch, accounts) : [],
  [noticeForMatch, accounts]);
  const identifiedAccount = useMemo(() => noticeForMatch
    ? matchBankNoticeAccount(noticeForMatch, accounts) : null,
  [noticeForMatch, accounts]);
  const orderedAccounts = useMemo(() => accountCandidates.length > 1
    ? [...accountCandidates,
      ...accounts.filter(account => !accountCandidates.some(candidate => candidate.id === account.id))]
    : accounts, [accountCandidates, accounts]);
  const preselectedRef = useRef(false);
  useEffect(() => {
    if (preselectedRef.current || !identifiedAccount) return;
    preselectedRef.current = true;
    setAccountId(current => current || identifiedAccount.id);
  }, [identifiedAccount]);
  const footerError = error || fieldError?.message || '';
  useEffect(() => {
    if (active) onFooterStateChange?.({
      mode: 'COMMON', saving, error: footerError, clientActionLabel: '',
    });
  }, [active, saving, footerError, onFooterStateChange]);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setError('');setFieldError(null);
    if (loading && !data) { setError('Aguarde o carregamento das contas terminar.'); return; }
    if (loadError && !data) { setError(loadError); return; }
    if (!accounts.length) {
      setError('Cadastre uma conta ou carteira física antes de registrar uma entrada.');
      return;
    }
    if (!selectedAccount) {
      // Erro visível e campo destacado (rodapé + borda + rolagem),
      // nunca silêncio nem seletor aberto por cima do aviso.
      setFieldError(new ManualIncomeValidationError('account',
        accountCandidates.length > 1
          ? `Há ${accountCandidates.length} contas do ${notificationPrefill?.institution} — escolha qual recebeu o valor.`
          : 'Escolha a conta que recebeu o valor.'));
      scrollFieldIntoView(accountButtonRef.current);
      accountButtonRef.current?.focus({ preventScroll: true });
      return;
    }
    try {
      const operation = prepareManualIncome({
        accountId: selectedAccount.id,
        permittedAccountIds: accounts.map(account => account.id),
        amount, date, description, category,
        requestId: requestId.current,
      }, today());
      setError('');
      setSaving(true);
      await personalWalletService.recordAccountOperation(operation);
      notifyFinancialDataChanged({ wallet: true, capital: Boolean(selectedAccount?.capital_source_id) });
      try { await refresh(); } catch { /* The operation already committed; avoid retrying it. */ }
      if (onSaved) await onSaved(); else onClose();
    } catch (cause) {
      if(cause instanceof ManualIncomeValidationError){setFieldError(cause);return;}
      localDiagnostics.record('interface', cause);
      setError(serverErrorMessage(cause, 'Não foi possível registrar o recebimento.'));
      // Preserve request ID on failure; retries must be idempotent.
    } finally { setSaving(false); }
  };
  // Mesmo sem formulário completo, o <form> existe: o Confirmar fixo
  // do rodapé sempre dispara e explica o que falta (nunca botão morto).
  if (loading && !data) return <form id="wallet-quick-income-form" noValidate onSubmit={submit}>
    <p role="status" className="rounded-xl bg-slate-950 p-4 text-sm text-slate-300">Carregando contas...</p>
  </form>;
  if (loadError && !data) return <form id="wallet-quick-income-form" noValidate onSubmit={submit}>
    <div role="alert" className="rounded-xl border border-rose-800/50 p-4 text-sm text-rose-200">{loadError}
      <button type="button" onClick={() => void refresh()} className="ml-2 underline">Tentar novamente</button>
    </div>
  </form>;
  if (!accounts.length) return <form id="wallet-quick-income-form" noValidate onSubmit={submit}>
    <p role="status" className="rounded-xl border border-amber-800/40 p-4 text-sm text-amber-200">
      Cadastre uma conta ou carteira física antes de registrar uma entrada.
    </p>
  </form>;
  return <form id="wallet-quick-income-form" noValidate onSubmit={submit} className="space-y-4">
    <label className={labelClass}>Descrição
      <input required maxLength={240} aria-invalid={Boolean(message('description'))} aria-describedby={message('description')?fieldId+'-description':undefined} className={invalidFieldClass(inputClass,Boolean(message('description')))} value={description}
        onChange={e => {setDescription(e.target.value);clear('description');}} placeholder="Ex.: Pagamento de serviço" disabled={saving}/>
      <FieldError id={fieldId+'-description'} message={message('description')}/>
    </label>
    <div className={labelClass}>
      <span className="block">Conta que recebeu o valor</span>
      <button ref={accountButtonRef} type="button" aria-haspopup="dialog" disabled={saving}
        aria-invalid={Boolean(message('account'))}
        aria-describedby={message('account') ? fieldId + '-account' : undefined}
        data-dirty-key="select:Conta que recebeu o valor" data-dirty-value={selectedAccount?.id || ''}
        onClick={() => setChoosingAccount(true)}
        className={invalidFieldClass(inputClass, Boolean(message('account'))) + ' flex min-h-12 items-center gap-2 text-left'}>
        {selectedAccount ? <WalletAccountLogo account={selectedAccount}/> : <Landmark size={18}/>}
        <span className="min-w-0 flex-1 truncate">{selectedAccount?.nickname || 'Selecione a conta'}</span>
        {selectedAccount && <span className="shrink-0 text-xs text-emerald-300">
          {formatMoney(Number(selectedAccount.balance || 0), privacyHidden)}
        </span>}
        <ChevronDown size={16} className="shrink-0 text-slate-400"/>
      </button>
      {choosingAccount && <Modal onClose={() => setChoosingAccount(false)}
        title="Escolha a conta de destino" icon={<Landmark size={18}/>} compact size="sm">
        <ReceiptAccountDestinationList requiredSelection
          label="Todas as contas ativas, maior saldo primeiro"
          accounts={orderedAccounts} value={selectedAccount?.id || ''} isStealthMode={privacyHidden}
          onChange={next => { setAccountId(next); clear('account'); setChoosingAccount(false); }}/>
      </Modal>}
      <FieldError id={fieldId+'-account'} message={message('account')}/>
    </div>
    <div className="grid grid-cols-2 gap-3">
      <label className={`${labelClass} min-w-0`}>Valor recebido (R$)
        <FinancialCalculatorInput required autoComplete="off" placeholder="Ex.: 250,50"
          className={inputClass} value={amount} fieldLabel="valor recebido" fieldError={message('amount')} onCommit={next=>{setAmount(next);clear('amount');}} disabled={saving}/>
      </label>
      <label className={`${labelClass} min-w-0`}>Data
        <input required type="date" max={today()} aria-label="Data do recebimento" aria-invalid={Boolean(message('date'))} aria-describedby={message('date')?fieldId+'-date':undefined} className={invalidFieldClass(inputClass,Boolean(message('date')))} value={date}
          onChange={e => {setDate(e.target.value);clear('date');}} disabled={saving}/>
        <FieldError id={fieldId+'-date'} message={message('date')}/>
      </label>
    </div>
    <div className={labelClass}>
      <CategoryPickerField income value={category}
        onChange={next=>{setCategory(next);clear('category');}} />
      <FieldError id={fieldId+'-category'} message={message('category')}/>
    </div>
    {selectedAccount?.capital_source_id && <p className="rounded-lg border border-blue-800/40 bg-blue-950/20 px-3 py-2 text-xs text-blue-200">
      Conta vinculada ao CapitalFlow — sem segunda entrada.
    </p>}
  </form>;
};

const ClientReceipt: React.FC<{
  onClose: () => void;
  notificationPrefill?: QuickIncomeNotificationPrefill;
  onSaved?: () => Promise<void>;
  active: boolean;
  onFooterStateChange?: Props['onFooterStateChange'];
  clientActionRef?: Props['clientActionRef'];
  /** Cliente já reconhecido: caminho discreto p/ entrada comum (28/12). */
  onUseCommonEntry?: () => void;
}> = ({ onClose, notificationPrefill, onSaved, active, onFooterStateChange, clientActionRef, onUseCommonEntry }) => {
  const privacyHidden = useFinancialPrivacy();
  const { clients, loans, paymentCtrl, isLoadingData, ui } = useModal();
  const availableClients = useMemo(() => clients
    .filter(client => loans.some(loan => loan.clientId === client.id && !isLoanArchived(loan)))
    .sort((a,b) => a.name.localeCompare(b.name,'pt-BR')), [clients,loans]);
  // Quem mandou já sugere o cliente (item 39): único pré-seleciona
  // (chute fraco sinalizado), ambíguo mostra os candidatos sem
  // vincular em silêncio. Nome do devedor no contrato também casa.
  const suggestion = useMemo(() => suggestClientByPayer(
    notificationPrefill?.payer,
    availableClients.map(client => ({
      id: client.id, name: client.name,
      aliases: loans.filter(loan => loan.clientId === client.id)
        .map(loan => loan.debtorName).filter(Boolean),
    }))), [notificationPrefill?.payer, availableClients, loans]);
  const suggestedClientId = suggestion.clientId;
  const [clientId, setClientId] = useState('');
  const [loanId, setLoanId] = useState('');
  const [installmentId, setInstallmentId] = useState('');
  const [agreementInstallmentId, setAgreementInstallmentId] = useState('');
  const [destination, setDestination] = useState<AgreementReceiptDestination | null>(null);
  const [agreementAmount, setAgreementAmount] = useState(
    notificationPrefill ? (notificationPrefill.amountCents / 100).toFixed(2).replace('.', ',') : '');
  const [forgiveAgreementLateFee, setForgiveAgreementLateFee] = useState(false);
  const [payingAgreement, setPayingAgreement] = useState(false);
  const [receiptDate, setReceiptDate] = useState(notificationPrefill?.date || today());
  const [error, setError] = useState('');
  const [destinationError, setDestinationError] = useState('');
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [clientQuery, setClientQuery] = useState('');
  const clientFieldId = useFieldErrorId();
  // Ferramentas do contrato embutidas: valor/modalidade locais, sem
  // sair para outra janela e sem sobrescrever o valor do aviso.
  const noticeAmount = notificationPrefill ? notificationPrefill.amountCents / 100 : null;
  const [avAmount, setAvAmount] = useState(
    noticeAmount !== null ? noticeAmount.toFixed(2) : '');
  const [paymentType, setPaymentType] = useState<'FULL' | 'CUSTOM'>('CUSTOM');
  const [toolsFooter, setToolsFooter] = useState<PaymentManagerFooterState>({
    label: 'Revisar recebimento', saving: false, error: '',
  });
  const toolsConfirmRef = useRef<(() => void) | null>(null);
  const awaitingRecordRef = useRef(false);
  const onToolsFooterChange = React.useCallback((next: PaymentManagerFooterState) => {
    setToolsFooter(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
  }, []);
  useEffect(() => {
    if (suggestedClientId && !clientId) setClientId(suggestedClientId);
  }, [suggestedClientId, clientId]);
  const selectedLoans = useMemo(() => loans
    .filter(loan => loan.clientId === clientId && !isLoanArchived(loan)), [loans,clientId]);
  useEffect(() => {
    if (!clientId || loanId || !selectedLoans.length) return;
    if (selectedLoans.length === 1) { setLoanId(selectedLoans[0].id); return; }
    // Vários contratos: o que casa com o valor do aviso (total ou só
    // juros da parcela atual), quando único, vem sugerido e sinalizado.
    if (noticeAmount === null) return;
    const matches = selectedLoans.filter(loan => {
      const inst = openContractInstallments(loan)[0];
      if (!inst || loan.activeAgreement) return false;
      try {
        const calc = calculateTotalDue(loan, inst, receiptDate);
        return Math.abs(calc.total - noticeAmount) <= 0.05
          || Math.abs((calc.interest || 0) - noticeAmount) <= 0.05;
      } catch { return false; }
    });
    if (matches.length === 1) setLoanId(matches[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, loanId, selectedLoans]);
  const selectedLoan = selectedLoans.find(loan => loan.id === loanId);
  const agreement = selectedLoan?.activeAgreement &&
    ['ACTIVE','ATIVO'].includes(String(selectedLoan.activeAgreement.status).toUpperCase())
    ? selectedLoan.activeAgreement : null;
  const installments = selectedLoan && !agreement ? openContractInstallments(selectedLoan) : [];
  useEffect(() => {
    if (loanId && !installmentId && installments.length) setInstallmentId(installments[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loanId, installments.length]);
  const agreementInstallments = useMemo(() => (agreement?.installments || [])
    .filter(inst => !['PAID','PAGO','CANCELED','CANCELLED'].includes(String(inst.status).toUpperCase()))
    .sort((a,b) => String(a.dueDate).localeCompare(String(b.dueDate))), [agreement]);
  useEffect(() => {
    if (agreement && !agreementInstallmentId && agreementInstallments.length) {
      setAgreementInstallmentId(agreementInstallments[0].id);
    }
  }, [agreement, agreementInstallmentId, agreementInstallments]);
  const selected = resolveClientReceipt(clients, loans, clientId, loanId, installmentId);
  const calculations = useMemo(() => {
    if (!selected) return null;
    try { return calculateTotalDue(selected.loan, selected.inst, receiptDate); }
    catch { return null; }
  }, [selected, receiptDate]);
  // Baixa gravada pelo motor oficial conclui a folha (conferência vira
  // confirmada e não reoferece); cancelar/errar mantém pendente.
  useEffect(() => {
    const onRecorded = (event: Event) => {
      if (!awaitingRecordRef.current) return;
      const detail = (event as CustomEvent).detail as
        { loanId?: string; installmentId?: string } | undefined;
      if (!detail || detail.loanId !== String(selected?.loan.id)
        || detail.installmentId !== String(selected?.inst.id)) return;
      awaitingRecordRef.current = false;
      if (onSaved) void onSaved(); else onClose();
    };
    window.addEventListener('capitalflow:payment-recorded', onRecorded);
    return () => window.removeEventListener('capitalflow:payment-recorded', onRecorded);
  }, [onSaved, onClose, selected?.loan?.id, selected?.inst?.id]);
  const payAgreement = async () => {
    if (payingAgreement) return;
    if (!agreement) { setError('Escolha um cliente com acordo em aberto.'); return; }
    if (isLoadingData) { setError('A atualização dos contratos ainda não terminou.'); return; }
    const installment = agreementInstallments.find(inst => inst.id === agreementInstallmentId);
    if (!installment) { setError('Escolha uma parcela do acordo em aberto.'); return; }
    if (!destination) {
      setDestinationError('Escolha a conta ou fonte de destino do recebimento.');
      setError('Escolha a conta ou fonte de destino do recebimento.');
      return;
    }
    if (!receiptDate || receiptDate > today()) { setError('Informe a data do recebimento (hoje ou uma data passada).'); return; }
    const amount = Number(agreementAmount.replace(/\./g, '').replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) { setError('Informe o valor recebido do acordo.'); return; }
    setError(''); setPayingAgreement(true);
    try {
      const done = await confirmAgreementReceipt(
        agreement, installment, amount, forgiveAgreementLateFee, destination, receiptDate);
      if (!done) { setError('Recebimento do acordo não confirmado. Confira e tente de novo.'); return; }
      if (onSaved) await onSaved(); else onClose();
    } catch (cause) {
      setError(serverErrorMessage(cause, 'Não foi possível baixar a parcela do acordo.'));
    } finally { setPayingAgreement(false); }
  };
  const contractReady = Boolean(selected && calculations
    && Number.isFinite(calculations.total) && calculations.total > 0);
  const clientActionLabel = agreement
    ? (payingAgreement ? 'Confirmando...' : 'Confirmar baixa')
    : contractReady ? toolsFooter.label : 'Revisar recebimento';
  useEffect(() => {
    if (!clientActionRef) return;
    clientActionRef.current = agreement
      ? () => void payAgreement()
      : contractReady
        ? () => {
            // Só o Registrar (após revisar) aguarda a baixa gravada.
            if (toolsFooter.label === 'Registrar recebimento') {
              awaitingRecordRef.current = true;
            }
            toolsConfirmRef.current?.();
          }
        : () => setError(!clientId
          ? 'Escolha o cliente que pagou.'
          : !loanId ? 'Escolha o contrato.'
          : 'Escolha uma parcela em aberto com saldo a receber.');
  });
  useEffect(() => {
    if (active) onFooterStateChange?.({
      mode: 'CLIENT',
      saving: agreement ? payingAgreement : toolsFooter.saving,
      error: error || (agreement ? '' : toolsFooter.error),
      clientActionLabel,
    });
  }, [active, agreement, payingAgreement, toolsFooter, error, clientActionLabel, onFooterStateChange]);
  const chooseClient = (next: string) => {
    setClientId(next); setLoanId(''); setInstallmentId('');
    setAgreementInstallmentId(''); setDestination(null); setError('');
  };
  const foldName = (value: string) => value.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const orderedClients = suggestion.ambiguous
    ? [...availableClients.filter(client => suggestion.candidateIds.includes(client.id)),
      ...availableClients.filter(client => !suggestion.candidateIds.includes(client.id))]
    : availableClients;
  const visibleClients = orderedClients.filter(client =>
    !clientQuery.trim() || foldName(client.name).includes(foldName(clientQuery.trim())));
  const selectedClient = availableClients.find(client => client.id === clientId);
  return <div className="space-y-4">
    <div className={labelClass}>
      <span className="block">Cliente</span>
      {/* Só o cliente sugerido/escolhido à mostra (27/12/2026); Trocar
          abre busca + lista recolhida, escolher fecha. */}
      <div className="mt-1 flex min-h-12 items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2">
        <span className="min-w-0 flex-1 break-words text-sm font-semibold text-white">
          {selectedClient ? selectedClient.name
            : <span className="font-medium text-slate-400">Nenhum cliente escolhido</span>}
        </span>
        {selectedClient && clientId === suggestedClientId && (
          <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-300">
            Sugerido
          </span>)}
        <button type="button" aria-expanded={clientPickerOpen}
          onClick={() => setClientPickerOpen(current => !current)}
          className="min-h-11 shrink-0 rounded-lg border border-slate-700 px-3 text-xs font-semibold text-blue-300">
          {selectedClient ? 'Trocar' : 'Escolher'}
        </button>
      </div>
      {clientPickerOpen && <div className="mt-2 space-y-2">
        <input type="search" aria-label="Buscar cliente" placeholder="Buscar cliente"
          autoComplete="off" value={clientQuery}
          onChange={event => setClientQuery(event.target.value)}
          className={inputClass + ' mt-0'}/>
        <div role="group" aria-label="Cliente"
          className="grid max-h-64 gap-1.5 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60 p-2">
          {visibleClients.map(client => (
            <button key={client.id} type="button" aria-pressed={client.id === clientId}
              onClick={() => { chooseClient(client.id); setClientPickerOpen(false); setClientQuery(''); }}
              className={'flex min-h-11 w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm font-semibold '
                + (client.id === clientId
                  ? 'border-blue-500/70 bg-blue-500/15 text-white'
                  : 'border-slate-800 bg-slate-950 text-slate-200')}>
              <span className="min-w-0 flex-1 break-words">{client.name}</span>
              {client.id === suggestedClientId && (
                <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-300">
                  Sugerido
                </span>)}
            </button>))}
          {!visibleClients.length && (
            <p className="px-2 py-1 text-xs text-slate-400">Nenhum cliente encontrado.</p>)}
        </div>
        {/* Reconhecido o cliente, o alternador some da tela (28/12);
            trocar para entrada comum continua possível daqui, discreto. */}
        {onUseCommonEntry && (
          <button type="button" onClick={onUseCommonEntry}
            className="min-h-11 w-full rounded-lg px-3 text-left text-xs font-semibold text-slate-400 underline decoration-slate-600 underline-offset-2">
            Não é pagamento de cliente? Registrar como entrada comum
          </button>)}
      </div>}
      <FieldError id={clientFieldId + '-client'}
        message={!clientId && error ? 'Escolha o cliente.' : undefined}/>
    </div>
    <div className={labelClass}>
      <span className="block">Contrato</span>
      <SelectOptionList
        ariaLabel="Contrato"
        error={clientId && !loanId && error ? 'Escolha o contrato.' : undefined}
        value={loanId}
        disabled={!clientId}
        placeholder="Selecione o contrato"
        options={selectedLoans.map((loan) => ({
          value: loan.id,
          label: loan.debtorName,
          subtitle: `Principal · ${loan.billingCycle}`,
          rightValue: formatMoney(loan.principal, privacyHidden),
        }))}
        onChange={(next) => { setLoanId(next); setInstallmentId(''); setAgreementInstallmentId(''); setDestination(null); setError(''); }}
      />
    </div>
    {agreement ? <>
      <div className={labelClass}>
        <span className="block">Parcela do acordo em aberto</span>
        <SelectOptionList
          ariaLabel="Parcela do acordo em aberto"
          value={agreementInstallmentId}
          disabled={!agreementInstallments.length}
          placeholder="Selecione uma parcela do acordo"
          options={agreementInstallments.map((inst) => ({
            value: inst.id,
            label: inst.number ? `Parcela ${inst.number} do acordo` : 'Parcela do acordo',
            subtitle: `Vencimento ${inst.dueDate}`,
            rightValue: formatMoney(Math.max(0, Number(inst.amount || 0) - Number(inst.paidAmount || 0)), privacyHidden),
          }))}
          onChange={(next) => { setAgreementInstallmentId(next); setError(''); }}
        />
      </div>
      {(() => {
        const inst = agreementInstallments.find(entry => entry.id === agreementInstallmentId);
        const remaining = inst
          ? Math.max(0, Number(inst.amount || 0) - Number(inst.paidAmount || 0)) : 0;
        const amount = Number(agreementAmount.replace(/\./g, '').replace(',', '.'));
        const isFull = remaining > 0 && Math.abs(amount - remaining) <= 0.05;
        return <div>
          <span className="mb-1.5 block text-xs font-semibold text-slate-300">Modalidade</span>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Modalidade do recebimento do acordo">
            <button type="button" role="radio" aria-checked={isFull} disabled={!remaining}
              onClick={() => setAgreementAmount(remaining.toFixed(2).replace('.', ','))}
              className={`min-h-11 rounded-full border px-3 py-2 text-xs font-semibold ${isFull ? 'border-blue-500 bg-blue-600 text-white' : 'border-slate-700 bg-slate-950 text-slate-200'}`}>
              Integral · {formatMoney(remaining, privacyHidden)}
            </button>
            <button type="button" role="radio" aria-checked={!isFull}
              onClick={() => {
                if (isFull) setAgreementAmount('');
                document.getElementById('agreement-receipt-amount')?.focus();
              }}
              className={`min-h-11 rounded-full border px-3 py-2 text-xs font-semibold ${!isFull ? 'border-blue-500 bg-blue-600 text-white' : 'border-slate-700 bg-slate-950 text-slate-200'}`}>
              Parcial
            </button>
          </div>
        </div>;
      })()}
      <div className="grid grid-cols-2 gap-3">
        <label className={`${labelClass} min-w-0`}>Valor recebido (R$)
          <FinancialCalculatorInput id="agreement-receipt-amount" required autoComplete="off" placeholder="Ex.: 250,50"
            className={inputClass} value={agreementAmount} fieldLabel="valor recebido do acordo"
            onCommit={next => { setAgreementAmount(next); setError(''); }} disabled={payingAgreement}/>
        </label>
        <label className={`${labelClass} min-w-0`}>Data
          <input required type="date" max={today()} aria-label="Data do recebimento" className={inputClass} value={receiptDate}
            onChange={e => { setReceiptDate(e.target.value); setError(''); }} disabled={payingAgreement}/>
        </label>
      </div>
      <AgreementReceiptDestinationField agreementId={agreement.id} value={destination}
        institution={notificationPrefill?.institution}
        error={destinationError}
        onChange={next => { setDestination(next); if (next) setDestinationError(''); }}
        disabled={payingAgreement}/>
      <label className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-200">
        <input type="checkbox" checked={forgiveAgreementLateFee} disabled={payingAgreement}
          onChange={e => setForgiveAgreementLateFee(e.target.checked)}
          className="h-4 w-4 shrink-0 accent-blue-600"/>
        Perdoar multa e mora do acordo
      </label>
    </> : <>
      <div className={labelClass}>
        <span className="block">Parcela em aberto</span>
        <SelectOptionList
          ariaLabel="Parcela em aberto"
          value={installmentId}
          disabled={!loanId || !installments.length}
          placeholder="Selecione uma parcela"
          options={installments.map((inst) => ({
            value: inst.id,
            label: inst.number ? `Parcela ${inst.number}` : 'Parcela em aberto',
            subtitle: `Vencimento ${inst.dueDate}`,
            rightValue: formatMoney(Number(inst.amount || 0), privacyHidden),
          }))}
          onChange={(next) => { setInstallmentId(next); setError(''); }}
        />
      </div>
      {!availableClients.length && !isLoadingData && <p role="status" className="text-sm text-slate-300">Nenhum cliente com contrato disponível.</p>}
      {selected && calculations && Number.isFinite(calculations.total) && calculations.total > 0
        ? <PaymentManagerModal
            key={selected.loan.id + ':' + selected.inst.id}
            embedded
            data={{
              loan: selected.loan, inst: selected.inst, calculations,
              paymentDate: receiptDate, initialAmount: noticeAmount,
            }}
            onClose={onClose}
            isProcessing={Boolean(ui?.isProcessingPayment)}
            paymentType={paymentType}
            setPaymentType={setPaymentType}
            avAmount={avAmount}
            setAvAmount={setAvAmount}
            institution={notificationPrefill?.institution}
            initialPaymentMethod={notificationPrefill?.isPix ? 'PIX' : undefined}
            onFooterStateChange={onToolsFooterChange}
            confirmRef={toolsConfirmRef}
            descriptionContext={{
              payer: notificationPrefill?.payer,
              clientName: availableClients.find(client => client.id === clientId)?.name,
              installmentNumber: selected.inst.number ?? null,
            }}
            onConfirm={(...args) => {
              const [forgive, manualDate, amountPaid, realDate, operation,
                , , , lateFeeForgiven, method, preview, destAccount, destSource,
                description] = args;
              void paymentCtrl.handlePayment(
                forgive, manualDate, amountPaid, realDate, operation,
                undefined, undefined,
                { loan: selected.loan, inst: selected.inst, calculations },
                lateFeeForgiven, method, preview, destAccount, destSource,
                description);
            }}
          />
        : selected && <p role="alert" className="rounded-lg border border-rose-800/50 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
            Não há saldo positivo a receber nesta parcela. Confira o contrato.
          </p>}
    </>}
  </div>;
};

/**
 * Formulário de recebimento sem janela própria: a conferência do radar
 * o embute na mesma folha suspensa; a janela normal o envolve no Modal.
 */
export const QuickIncomeForm: React.FC<Props> = ({
  onClose, notificationPrefill, onSaved, onFooterStateChange, clientActionRef,
}) => {
  const { clients, loans } = useModal();
  const payerRecognition = useMemo(() => {
    const available = clients
      .filter(client => loans.some(loan => loan.clientId === client.id && !isLoanArchived(loan)));
    const result = suggestClientByPayer(notificationPrefill?.payer,
      available.map(client => ({
        id: client.id, name: client.name,
        aliases: loans.filter(loan => loan.clientId === client.id)
          .map(loan => loan.debtorName).filter(Boolean),
      })));
    return {
      // Único ou ambíguo: abre em Cliente (ambíguo pede a escolha lá).
      suggestsClient: Boolean(result.clientId || result.ambiguous),
      // Reconhecido (sugestão única, 28/12): sem alternador na tela.
      recognizedUnique: Boolean(result.clientId) && !result.ambiguous,
    };
  }, [notificationPrefill?.payer, clients, loans]);
  const [mode, setModeState] = useState<ReceiveMode>(
    payerRecognition.suggestsClient ? 'CLIENT' : 'COMMON');
  const modeChosenRef = useRef(false);
  const setMode = (next: ReceiveMode) => {
    modeChosenRef.current = true;
    setModeState(next);
  };
  // Clientes podem chegar depois da abertura: reconhecido abre direto
  // em Cliente, sem desfazer uma escolha manual do usuário.
  useEffect(() => {
    if (!modeChosenRef.current && payerRecognition.suggestsClient) {
      setModeState('CLIENT');
    }
  }, [payerRecognition.suggestsClient]);
  const hideModeToggle = payerRecognition.recognizedUnique && mode === 'CLIENT';
  return <>
    {!hideModeToggle && <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-950 p-1" role="tablist" aria-label="Origem do recebimento">
      <button type="button" role="tab" aria-selected={mode==='COMMON'} onClick={() => setMode('COMMON')}
        className={'min-h-11 rounded-lg px-2 text-xs font-semibold ' + (mode==='COMMON'?'bg-blue-600 text-white':'text-slate-300 hover:bg-slate-800')}>
        <Landmark className="mx-auto mb-1" size={17}/>Entrada comum
      </button>
      <button type="button" role="tab" aria-selected={mode==='CLIENT'} onClick={() => setMode('CLIENT')}
        className={'min-h-11 rounded-lg px-2 text-xs font-semibold ' + (mode==='CLIENT'?'bg-blue-600 text-white':'text-slate-300 hover:bg-slate-800')}>
        <Building2 className="mx-auto mb-1" size={17}/>Cliente CapitalFlow
      </button>
    </div>}
    {/* As duas abas ficam montadas: trocar de aba não descarta o preenchido. */}
    <div className={mode==='COMMON' ? undefined : 'hidden'}><OrdinaryReceipt key={notificationPrefill?.requestId || 'manual'} active={mode==='COMMON'} onClose={onClose} notificationPrefill={notificationPrefill} onSaved={onSaved} onFooterStateChange={onFooterStateChange}/></div>
    <div className={mode==='CLIENT' ? undefined : 'hidden'}><ClientReceipt
      active={mode==='CLIENT'}
      onClose={onClose}
      notificationPrefill={notificationPrefill} onSaved={onSaved}
      onFooterStateChange={onFooterStateChange} clientActionRef={clientActionRef}
      onUseCommonEntry={hideModeToggle ? () => setMode('COMMON') : undefined}/></div>
  </>;
};

export const QuickIncomeModal: React.FC<Props> = (props) => {
  const [footer, setFooter] = useState<QuickIncomeFooterState>({
    mode: 'COMMON', saving: false, error: '', clientActionLabel: '',
  });
  const clientActionRef = useRef<(() => void) | null>(null);
  const onFooterStateChange = React.useCallback((next: QuickIncomeFooterState) => {
    setFooter(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
  }, []);
  return <Modal onClose={props.onClose} guardUnsavedChanges title="Receber valor"
    subtitle="Entrada na conta ou pagamento de cliente"
    icon={<HandCoins size={18}/>} size="md" busy={footer.saving} footerMode="custom"
    footer={<div className="min-w-0">
      <FormErrorSummary message={footer.error}/>
      <div className="grid min-w-0 grid-cols-2 gap-2">
        <GuardedCloseButton disabled={footer.saving}
          className="flex min-h-11 min-w-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-50">
          Cancelar
        </GuardedCloseButton>
        {footer.mode === 'COMMON'
          ? <button type="submit" form="wallet-quick-income-form" disabled={footer.saving}
              className={modalPrimaryActionClass + ' min-w-0 px-2'}>
              <ArrowDownToLine size={16}/>{footer.saving ? 'Confirmando...' : 'Confirmar'}
            </button>
          : <button type="button" disabled={footer.saving}
              onClick={() => clientActionRef.current?.()}
              className={modalPrimaryActionClass + ' min-w-0 px-2'}>
              <ShieldCheck size={16}/><span className="min-w-0 whitespace-normal text-center leading-tight">{footer.clientActionLabel}</span>
            </button>}
      </div>
    </div>}>
    <QuickIncomeForm {...props} onFooterStateChange={onFooterStateChange}
      clientActionRef={clientActionRef}/>
  </Modal>;
};
