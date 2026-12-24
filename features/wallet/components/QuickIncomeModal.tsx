import { FieldError, invalidFieldClass, useFieldErrorId } from '../../../components/forms/FieldError';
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
import { suggestClientByPayer } from '../domain/bankNoticeReview';
import { confirmAgreementReceipt } from '../../agreements/services/agreementReceiptFlow';
import {
  AgreementReceiptDestinationField, type AgreementReceiptDestination,
} from '../../agreements/components/AgreementReceiptDestinationDialog';

type ReceiveMode = 'COMMON' | 'CLIENT';
export type QuickIncomeNotificationPrefill = {
  amountCents: number; description: string; date: string; requestId: string;
  institution?: string;
  cardLastFour?: string;
  /** Nome do pagador: pré-sugere o cliente na aba Cliente CapitalFlow. */
  payer?: string;
};
type Props = {
  onClose: () => void;
  notificationPrefill?: QuickIncomeNotificationPrefill;
  onSaved?: () => Promise<void>;
  /** Pagamento de contrato aberto: quem chamou aguarda a baixa p/ concluir. */
  onClientPaymentOpened?: () => void;
};
const inputClass = 'mt-1 w-full min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-blue-500';
const labelClass = 'block min-w-0 text-xs font-semibold text-slate-300';
const today = () => businessDateInManaus();

const OrdinaryReceipt: React.FC<Props> = ({ onClose, notificationPrefill, onSaved }) => {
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
  const accounts = useMemo(() => receiptAccountOptions(data?.accounts ?? []), [data]);
  const selectedAccount = selectedReceiptAccount(accounts, accountId);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setError('');setFieldError(null);
    if (!selectedAccount) {
      setChoosingAccount(true);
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
      setError(cause instanceof Error ? cause.message : 'Não foi possível registrar o recebimento.');
      // Preserve request ID on failure; retries must be idempotent.
    } finally { setSaving(false); }
  };
  if (loading && !data) return <p role="status" className="rounded-xl bg-slate-950 p-4 text-sm text-slate-300">Carregando contas...</p>;
  if (loadError && !data) return <div role="alert" className="rounded-xl border border-rose-800/50 p-4 text-sm text-rose-200">{loadError}
    <button type="button" onClick={() => void refresh()} className="ml-2 underline">Tentar novamente</button>
  </div>;
  if (!accounts.length) return <p role="status" className="rounded-xl border border-amber-800/40 p-4 text-sm text-amber-200">
    Cadastre uma conta ou carteira física antes de registrar uma entrada.
  </p>;
  return <form id="wallet-quick-income-form" noValidate={!selectedAccount} onSubmit={submit} className="space-y-4">
    <p className="text-xs leading-relaxed text-slate-300">Registre dinheiro que já entrou em uma conta. Esta operação não cobra clientes nem movimenta o banco de verdade.</p>
    <div className={labelClass}>
      <span className="block">Conta que recebeu o valor</span>
      <button type="button" aria-haspopup="dialog" disabled={saving}
        data-dirty-key="select:Conta que recebeu o valor" data-dirty-value={selectedAccount?.id || ''}
        onClick={() => setChoosingAccount(true)}
        className={inputClass + ' flex min-h-12 items-center gap-2 text-left'}>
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
          accounts={accounts} value={selectedAccount?.id || ''} isStealthMode={privacyHidden}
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
    <label className={labelClass}>Descrição
      <input required maxLength={240} aria-invalid={Boolean(message('description'))} aria-describedby={message('description')?fieldId+'-description':undefined} className={invalidFieldClass(inputClass,Boolean(message('description')))} value={description}
        onChange={e => {setDescription(e.target.value);clear('description');}} placeholder="Ex.: Pagamento de serviço" disabled={saving}/>
      <FieldError id={fieldId+'-description'} message={message('description')}/>
    </label>
    {selectedAccount?.capital_source_id && <p className="rounded-lg border border-blue-800/40 bg-blue-950/20 px-3 py-2 text-xs text-blue-200">
      Conta vinculada ao CapitalFlow. O espelhamento seguirá a integração financeira existente, sem lançar uma segunda entrada.
    </p>}
    {error && <p role="alert" className="rounded-lg border border-rose-800/40 bg-rose-950/30 p-3 text-xs text-rose-200">{error}</p>}
    <div className="ml-auto w-fit">
      <button type="submit" disabled={saving} className={modalPrimaryActionClass}>
        <ArrowDownToLine size={17}/>{saving ? 'Confirmando...' : 'Confirmar'}
      </button>
    </div>
  </form>;
};

const ClientReceipt: React.FC<{
  onOpenPayment: () => void;
  notificationPrefill?: QuickIncomeNotificationPrefill;
  onSaved?: () => Promise<void>;
}> = ({ onOpenPayment, notificationPrefill, onSaved }) => {
  const privacyHidden = useFinancialPrivacy();
  const { clients, loans, ui, openModal, isLoadingData } = useModal();
  const availableClients = useMemo(() => clients
    .filter(client => loans.some(loan => loan.clientId === client.id && !isLoanArchived(loan)))
    .sort((a,b) => a.name.localeCompare(b.name,'pt-BR')), [clients,loans]);
  // Pagador da notificação pré-sugere o cliente (único e sem ambiguidade);
  // a escolha continua trocável e nada baixa sem confirmação.
  const suggestedClientId = useMemo(
    () => suggestClientByPayer(notificationPrefill?.payer, availableClients).clientId,
    [notificationPrefill?.payer, availableClients]);
  const [clientId, setClientId] = useState('');
  const [loanId, setLoanId] = useState('');
  const [installmentId, setInstallmentId] = useState('');
  const [agreementInstallmentId, setAgreementInstallmentId] = useState('');
  const [destination, setDestination] = useState<AgreementReceiptDestination | null>(null);
  const [agreementAmount, setAgreementAmount] = useState(
    notificationPrefill ? (notificationPrefill.amountCents / 100).toFixed(2).replace('.', ',') : '');
  const [payingAgreement, setPayingAgreement] = useState(false);
  // Data do recebimento: da notificação quando veio do radar, senão hoje
  // (America/Manaus); vale para parcela do contrato e do acordo.
  const [receiptDate, setReceiptDate] = useState(notificationPrefill?.date || today());
  const [error, setError] = useState('');
  useEffect(() => {
    if (suggestedClientId && !clientId) setClientId(suggestedClientId);
  }, [suggestedClientId, clientId]);
  const selectedLoans = useMemo(() => loans
    .filter(loan => loan.clientId === clientId && !isLoanArchived(loan)), [loans,clientId]);
  useEffect(() => {
    if (clientId && !loanId && selectedLoans.length === 1) setLoanId(selectedLoans[0].id);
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
  const open = () => {
    if (!selected) { setError('Escolha um cliente, um contrato e uma parcela pendente.'); return; }
    if (isLoadingData) { setError('A atualização dos contratos ainda não terminou.'); return; }
    let calculations: ReturnType<typeof calculateTotalDue>;
    try { calculations = calculateTotalDue(selected.loan, selected.inst); }
    catch { setError('Não foi possível calcular esta parcela. Confira no painel de contratos.'); return; }
    if (!Number.isFinite(calculations.total) || calculations.total <= 0) {
      setError('Não há saldo positivo a receber nesta parcela. Confira o contrato.'); return;
    }
    // Only the established PaymentManagerModal/PaymentEngine handles loan settlement.
    // Valor da notificação pré-preenche (parcial se menor que o total).
    const noticeAmount = notificationPrefill ? notificationPrefill.amountCents / 100 : null;
    ui.setPaymentType(noticeAmount !== null && noticeAmount < calculations.total ? 'CUSTOM' : 'FULL');
    ui.setAvAmount((noticeAmount ?? calculations.total).toFixed(2));
    ui.setPaymentModal({ loan: selected.loan, inst: selected.inst, calculations, paymentDate: receiptDate });
    onOpenPayment();
    openModal('PAYMENT');
  };
  const payAgreement = async () => {
    if (!agreement || payingAgreement) return;
    const installment = agreementInstallments.find(inst => inst.id === agreementInstallmentId);
    if (!installment) { setError('Escolha uma parcela do acordo em aberto.'); return; }
    if (!destination) { setError('Escolha a conta ou fonte de destino do recebimento.'); return; }
    if (!receiptDate || receiptDate > today()) { setError('Informe a data do recebimento (hoje ou uma data passada).'); return; }
    const amount = Number(agreementAmount.replace(/\./g, '').replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) { setError('Informe o valor recebido do acordo.'); return; }
    setError(''); setPayingAgreement(true);
    try {
      // Baixa oficial do acordo (RPC roteada e idempotente), destino escolhido.
      const done = await confirmAgreementReceipt(agreement, installment, amount, false, destination, receiptDate);
      if (!done) { setError('Recebimento do acordo não confirmado. Confira e tente de novo.'); return; }
      if (onSaved) await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível baixar a parcela do acordo.');
    } finally { setPayingAgreement(false); }
  };
  return <div className="space-y-4">
    <p className="text-xs leading-relaxed text-slate-300">O pagamento do contrato ou do acordo será processado pelo motor financeiro do CapitalFlow, com as opções originais de pagamento integral, parcial e encargos.</p>
    <label className={labelClass}>Data do recebimento
      <input required type="date" max={today()} aria-label="Data do recebimento" className={inputClass} value={receiptDate}
        onChange={e => { setReceiptDate(e.target.value); setError(''); }} disabled={payingAgreement}/>
    </label>
    {suggestedClientId && clientId === suggestedClientId && <p role="status" className="rounded-lg border border-blue-800/50 bg-blue-950/20 px-3 py-2 text-xs text-blue-200">
      Cliente pré-sugerido pelo nome do pagador da notificação — confira antes de confirmar.
    </p>}
    <div className={labelClass}>
      <span className="block">Cliente</span>
      <SelectOptionList
        ariaLabel="Cliente"
        value={clientId}
        placeholder="Selecione um cliente"
        options={availableClients.map((client) => ({ value: client.id, label: client.name }))}
        onChange={(next) => { setClientId(next); setLoanId(''); setInstallmentId(''); setAgreementInstallmentId(''); setDestination(null); setError(''); }}
      />
    </div>
    <div className={labelClass}>
      <span className="block">Contrato</span>
      <SelectOptionList
        ariaLabel="Contrato"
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
      <label className={labelClass}>Valor recebido (R$)
        <FinancialCalculatorInput required autoComplete="off" placeholder="Ex.: 250,50"
          className={inputClass} value={agreementAmount} fieldLabel="valor recebido do acordo"
          onCommit={next => { setAgreementAmount(next); setError(''); }} disabled={payingAgreement}/>
      </label>
      <AgreementReceiptDestinationField agreementId={agreement.id} value={destination}
        onChange={setDestination} disabled={payingAgreement}/>
      {error && <p role="alert" className="rounded-lg border border-rose-800/60 bg-rose-950/30 p-3 text-xs text-rose-200">{error}</p>}
      <button type="button" onClick={() => void payAgreement()}
        disabled={!agreementInstallmentId || !destination || payingAgreement || isLoadingData}
        className={modalPrimaryActionClass}>
        <ShieldCheck size={17}/>{payingAgreement ? 'Confirmando...' : 'Confirmar baixa do acordo'}
      </button>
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
      {error && <p role="alert" className="rounded-lg border border-rose-800/60 bg-rose-950/30 p-3 text-xs text-rose-200">{error}</p>}
      <button type="button" onClick={open} disabled={!selected || isLoadingData}
        className={modalPrimaryActionClass}>
        <ShieldCheck size={17}/>Abrir opções de recebimento do contrato
      </button>
    </>}
    <p className="text-xs leading-relaxed text-slate-400">
      Não registra uma segunda entrada na Carteira. O vínculo entre Capital e conta segue a fonte de recursos autorizada no backend.
    </p>
  </div>;
};

/**
 * Formulário de recebimento sem janela própria: a conferência do radar
 * o embute na mesma folha suspensa; a janela normal o envolve no Modal.
 */
export const QuickIncomeForm: React.FC<Props> = ({ onClose, notificationPrefill, onSaved, onClientPaymentOpened }) => {
  const { clients, loans } = useModal();
  const payerSuggestsClient = useMemo(() => Boolean(suggestClientByPayer(
    notificationPrefill?.payer,
    clients.filter(client => loans.some(loan => loan.clientId === client.id && !isLoanArchived(loan))),
  ).clientId), [notificationPrefill?.payer, clients, loans]);
  const [mode, setMode] = useState<ReceiveMode>(payerSuggestsClient ? 'CLIENT' : 'COMMON');
  return <>
    <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-950 p-1" role="tablist" aria-label="Origem do recebimento">
      <button type="button" role="tab" aria-selected={mode==='COMMON'} onClick={() => setMode('COMMON')}
        className={'min-h-11 rounded-lg px-2 text-xs font-semibold ' + (mode==='COMMON'?'bg-blue-600 text-white':'text-slate-300 hover:bg-slate-800')}>
        <Landmark className="mx-auto mb-1" size={17}/>Entrada comum
      </button>
      <button type="button" role="tab" aria-selected={mode==='CLIENT'} onClick={() => setMode('CLIENT')}
        className={'min-h-11 rounded-lg px-2 text-xs font-semibold ' + (mode==='CLIENT'?'bg-blue-600 text-white':'text-slate-300 hover:bg-slate-800')}>
        <Building2 className="mx-auto mb-1" size={17}/>Cliente CapitalFlow
      </button>
    </div>
    {/* As duas abas ficam montadas: trocar de aba não descarta o preenchido. */}
    <div className={mode==='COMMON' ? undefined : 'hidden'}><OrdinaryReceipt key={notificationPrefill?.requestId || 'manual'} onClose={onClose} notificationPrefill={notificationPrefill} onSaved={onSaved}/></div>
    <div className={mode==='CLIENT' ? undefined : 'hidden'}><ClientReceipt
      onOpenPayment={() => { onClose(); onClientPaymentOpened?.(); }}
      notificationPrefill={notificationPrefill} onSaved={onSaved}/></div>
  </>;
};

export const QuickIncomeModal: React.FC<Props> = (props) => (
  <Modal onClose={props.onClose} guardUnsavedChanges title="Receber valor"
    subtitle="Entrada na conta ou pagamento de cliente"
    icon={<HandCoins size={18}/>} size="md">
    <QuickIncomeForm {...props}/>
  </Modal>
);
