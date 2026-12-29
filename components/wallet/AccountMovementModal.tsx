import React, { useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { AppIcon, type AppIconName } from '../icons/AppIcons';
import {
  PersonalWalletAccount,
  PersonalWalletCard,
  PersonalWalletExpense,
  PersonalWalletExpenseInstallment,
  personalWalletService,
} from '../../services/personalWallet.service';
import { formatMoney } from '../../utils/formatters';
import { generateUUID } from '../../utils/generators';
import { Modal, modalPrimaryActionClass, modalSecondaryActionClass } from '../ui/Modal';
import { FormErrorSummary } from '../forms/FieldError';
import { GuardedCloseButton } from '../ui/unsavedChangesGuard';
import { SelectOptionList } from '../ui/SelectOptionList';
import { WalletAccountLogo, WalletCardLogo } from './WalletAccountLogo';
import { notifyFinancialDataChanged } from '../../utils/appSyncEvents';
import { buildOpenInvoiceOptions } from './accountStatementDomain';
import { parseWalletMoney } from '../../features/wallet/utils/parseWalletMoney';
import { getQuickDateTag, resolveQuickDateShortcuts } from '../../features/wallet/utils/minhasFinancasWalletTools';
import { businessDateInManaus } from '../../utils/businessDate';
import { FinancialCalculatorInput } from '../forms/FinancialCalculatorInput';
import { serverErrorMessage } from '../../i18n';

type Tab = 'INTERNAL' | 'EXTERNAL' | 'INVOICE';
type Props = {
  accounts: PersonalWalletAccount[];
  cards: PersonalWalletCard[];
  expenses: PersonalWalletExpense[];
  installments: PersonalWalletExpenseInstallment[];
  initialAccountId?: string | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
};

const inputClass = 'w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-white outline-none focus:border-emerald-500';
const labelClass = 'block space-y-1 text-xs font-semibold text-slate-300';
const localDateTime = () => {
  const value = new Date();
  value.setMinutes(value.getMinutes() - value.getTimezoneOffset());
  return value.toISOString().slice(0, 16);
};
const today = () => businessDateInManaus();
const parseAmount = (value: string) => { try { return parseWalletMoney(value); } catch { return Number.NaN; } };
const validAmount = (value: number) => Number.isFinite(value) && value > 0
  && Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;

export const AccountMovementModal: React.FC<Props> = ({
  accounts, cards, expenses, installments, initialAccountId, onClose, onSaved,
}) => {
  const firstAccount = initialAccountId && accounts.some(account => account.id === initialAccountId)
    ? initialAccountId : accounts[0]?.id || '';
  const [tab, setTab] = useState<Tab>('INTERNAL');
  const [sourceId, setSourceId] = useState(firstAccount);
  const [destinationId, setDestinationId] = useState(accounts.find(account => account.id !== firstAccount)?.id || '');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [occurredAt, setOccurredAt] = useState(localDateTime());
  const [description, setDescription] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [pixKey, setPixKey] = useState('');
  const [externalIdentifier, setExternalIdentifier] = useState('');
  const invoiceOptions = useMemo(
    () => buildOpenInvoiceOptions(cards, expenses, installments),
    [cards, expenses, installments],
  );
  const [invoiceKey, setInvoiceKey] = useState(() => {
    const option = invoiceOptions[0];
    return option ? `${option.cardId}|${option.dueMonth}` : '';
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [missingField, setMissingField] = useState('');
  const [amountError,setAmountError]=useState('');
  const changeAmount=(next:string)=>{setAmount(next);setAmountError('');};
  const [success, setSuccess] = useState('');
  const requestRef = useRef({ signature: '', id: generateUUID() });
  // Anti-fechar acidental: abas trocam os campos do DOM, então o sujo é
  // explícito, comparado com o estado inicial (pré-seleções e data de hoje
  // não contam). Após salvar, a referência acompanha o formulário limpo.
  const formSnapshot = (amountValue = amount, descriptionValue = description) => JSON.stringify({
    sourceId, destinationId, amount: amountValue, date, occurredAt,
    description: descriptionValue, recipientName, pixKey, externalIdentifier, invoiceKey,
  });
  const initialFormRef = useRef<string | null>(null);
  if (initialFormRef.current === null) initialFormRef.current = formSnapshot();
  const unsavedChanges = formSnapshot() !== initialFormRef.current;

  const selectedInvoice = invoiceOptions.find(option => `${option.cardId}|${option.dueMonth}` === invoiceKey);
  const numericAmount = parseAmount(amount);
  const dateShortcuts = useMemo(() => resolveQuickDateShortcuts(), []);
  const activeDateTag = getQuickDateTag(date);
  const requestIdFor = (signature: string) => {
    if (requestRef.current.signature !== signature) requestRef.current = { signature, id: generateUUID() };
    return requestRef.current.id;
  };
  const resetRequest = () => { requestRef.current = { signature: '', id: generateUUID() }; };
  const changeTab = (next: Tab) => {
    if (saving) return;
    // Valor e descrição preenchidos sobrevivem à troca de aba (anti-perda).
    setTab(next); setError(''); setMissingField(''); setAmountError(''); setSuccess(''); resetRequest();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setAmountError(''); setError(''); setMissingField('');
    const fail = (field: string, message: string) => { setMissingField(field); setError(message); };
    if (!accounts.length) { fail('source', 'Cadastre uma conta antes de movimentar.'); return; }
    if (!sourceId) { fail('source', 'Selecione a conta de origem.'); return; }
    if (tab === 'INTERNAL' && !destinationId) { fail('destination', 'Selecione a conta de destino.'); return; }
    if (tab === 'INTERNAL' && sourceId === destinationId) { fail('destination', 'Selecione duas contas diferentes.'); return; }
    if (tab === 'INVOICE' && !selectedInvoice) { fail('invoice', 'Selecione uma fatura em aberto.'); return; }
    if (!validAmount(numericAmount)) { setAmountError('Informe um valor positivo com até duas casas decimais.'); setError('Informe um valor positivo com até duas casas decimais.'); return; }
    if (tab === 'INVOICE' && selectedInvoice && numericAmount > selectedInvoice.openAmount) { setAmountError('O valor excede o saldo em aberto da fatura.'); setError('O valor excede o saldo em aberto da fatura.'); return; }
    setSaving(true); setError(''); setSuccess('');
    try {
      if (tab === 'INTERNAL') {
        if (!sourceId || !destinationId || sourceId === destinationId) throw new Error('Selecione duas contas diferentes.');
        const signature = [tab, sourceId, destinationId, numericAmount.toFixed(2), date, description.trim()].join(':');
        await personalWalletService.recordAccountOperation({
          type: 'TRANSFER', fromAccountId: sourceId, toAccountId: destinationId,
          amount: numericAmount, description: description.trim(), category: 'Transferência interna',
          date, requestId: requestIdFor(signature),
        });
        setSuccess('Transferência interna registrada nas duas contas.');
      } else if (tab === 'EXTERNAL') {
        if (!sourceId || !recipientName.trim() || (!pixKey.trim() && !externalIdentifier.trim())) {
          throw new Error('Informe a conta, o favorecido e a chave PIX ou o identificador externo.');
        }
        const timestamp = new Date(occurredAt).toISOString();
        const signature = [tab, sourceId, numericAmount.toFixed(2), timestamp, recipientName.trim(), pixKey.trim(), externalIdentifier.trim(), description.trim()].join(':');
        await personalWalletService.recordExternalTransfer({
          accountId: sourceId, amount: numericAmount, occurredAt: timestamp,
          recipientName, pixKey, externalIdentifier, description,
          requestId: requestIdFor(signature),
        });
        setSuccess('Saída externa registrada contabilmente.');
      } else {
        if (!sourceId || !selectedInvoice) throw new Error('Selecione a conta e a fatura em aberto.');
        const signature = [tab, sourceId, selectedInvoice.cardId, selectedInvoice.dueMonth, numericAmount.toFixed(2), date].join(':');
        await personalWalletService.payInvoicePartial(
          selectedInvoice.cardId, selectedInvoice.dueMonth, sourceId, numericAmount, requestIdFor(signature), date,
        );
        setSuccess('Pagamento da fatura registrado e limite atualizado.');
      }
      notifyFinancialDataChanged({ wallet: true, capital: true });
      await onSaved();
      resetRequest();
      setAmount(''); setDescription('');
      initialFormRef.current = formSnapshot('', '');
    } catch (cause) {
      setError(serverErrorMessage(cause, 'Não foi possível concluir a movimentação.'));
    } finally {
      setSaving(false);
    }
  };

  const accountSelect = (label: string, value: string, onChange: (value: string) => void, exclude?: string, field?: string) => (
    <div className={labelClass}>
      <span className="block">{label}</span>
      <SelectOptionList
        ariaLabel={label}
        error={field && missingField === field && !value ? error : undefined}
        value={value}
        placeholder="Selecione uma conta"
        triggerIcon={<AppIcon name="bank" size={20} className="shrink-0" />}
        options={accounts
          .filter(account => account.id !== exclude)
          .map(account => ({
            value: account.id,
            label: account.nickname,
            subtitle: 'Saldo disponível',
            rightValue: formatMoney(Number(account.balance)),
            icon: <WalletAccountLogo account={account} />,
          }))}
        onChange={onChange}
      />
    </div>
  );

  return <Modal onClose={onClose} guardUnsavedChanges unsavedChanges={unsavedChanges} title="Transferir / Movimentar" subtitle="Entre suas contas, para fora ou pagando fatura" icon={<AppIcon name="transfer" size={18}/>} size="lg" busy={saving} footerMode="custom"
    footer={<div className="min-w-0">
      <FormErrorSummary message={error || amountError}/>
      <div className="grid min-w-0 grid-cols-2 gap-2">
        <GuardedCloseButton disabled={saving} className={modalSecondaryActionClass + ' min-w-0 px-2'}>Cancelar</GuardedCloseButton>
        <button type="submit" form="account-movement-form" disabled={saving}
          className={modalPrimaryActionClass + ' min-w-0 px-2'}>
          <Check size={16}/>{saving ? 'Confirmando...' : 'Confirmar'}
        </button>
      </div>
    </div>}>
    <div role="tablist" aria-label="Tipo de movimentação" className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-slate-950 p-1">
      {([
        ['INTERNAL', 'Minhas contas', 'transfer'],
        ['EXTERNAL', 'Para fora', 'pix'],
        ['INVOICE', 'Pagar fatura', 'walletGreen'],
      ] as ReadonlyArray<readonly [Tab, string, AppIconName]>).map(([value, label, iconName]) => <button key={value} type="button" role="tab" aria-selected={tab === value}
        onClick={() => changeTab(value)} className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg px-1 text-[10px] font-bold sm:flex-row sm:text-xs ${tab === value ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:bg-slate-800'}`}>
        <AppIcon name={iconName} size={18}/>{label}
      </button>)}
    </div>

    <form id="account-movement-form" noValidate onSubmit={submit} className="space-y-4">
      {tab === 'INTERNAL' && <>
        <p className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-300">O valor sai de uma conta e entra na outra na mesma operação.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {accountSelect('De qual conta sai?', sourceId, value => { setSourceId(value); if (value === destinationId) setDestinationId(''); }, destinationId, 'source')}
          {accountSelect('Para qual conta vai?', destinationId, setDestinationId, sourceId, 'destination')}
          <div className="grid grid-cols-2 gap-3 sm:col-span-2">
            <label className={`${labelClass} min-w-0`}>Valor
              <FinancialCalculatorInput required className={inputClass} value={amount} onCommit={changeAmount} fieldError={amountError} fieldLabel="valor da transferência" placeholder="0,00"/>
            </label>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-300">Data</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDate(dateShortcuts.today)}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition ${
                      activeDateTag === 'TODAY'
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    Hoje
                  </button>
                  <button
                    type="button"
                    onClick={() => setDate(dateShortcuts.yesterday)}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition ${
                      activeDateTag === 'YESTERDAY'
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    Ontem
                  </button>
                </div>
              </div>
              <input required type="date" max={today()} className={inputClass} value={date} onChange={event => setDate(event.target.value)}/>
            </div>
          </div>
          <label className={`${labelClass} sm:col-span-2`}>Descrição
            <input required maxLength={240} className={inputClass} value={description} onChange={event => setDescription(event.target.value)} placeholder="Ex.: Reserva para outra conta"/>
          </label>
        </div>
      </>}

      {tab === 'EXTERNAL' && <>
        <p className="rounded-lg border border-amber-700/50 bg-amber-950/20 p-3 text-xs text-amber-200"><strong>Registro contábil de saída:</strong> esta ação não envia PIX/TED nem realiza liquidação bancária automática via Bacen ou Open Finance.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">{accountSelect('Conta de origem', sourceId, setSourceId, undefined, 'source')}</div>
          <label className={labelClass}>Valor
            <FinancialCalculatorInput required className={inputClass} value={amount} onCommit={changeAmount} fieldError={amountError} fieldLabel="valor da saída" placeholder="0,00"/>
          </label>
          <label className={labelClass}>Data e hora
            <input required type="datetime-local" max={localDateTime()} className={inputClass} value={occurredAt} onChange={event => setOccurredAt(event.target.value)}/>
          </label>
          <label className={labelClass}>Favorecido
            <input required maxLength={160} className={inputClass} value={recipientName} onChange={event => setRecipientName(event.target.value)} />
          </label>
          <label className={labelClass}>Chave PIX (se aplicável)
            <input maxLength={255} className={inputClass} value={pixKey} onChange={event => setPixKey(event.target.value)} />
          </label>
          <label className={labelClass}>Identificador externo / TED
            <input maxLength={160} className={inputClass} value={externalIdentifier} onChange={event => setExternalIdentifier(event.target.value)} />
          </label>
          <label className={labelClass}>Descrição
            <input required maxLength={240} className={inputClass} value={description} onChange={event => setDescription(event.target.value)} />
          </label>
        </div>
      </>}

      {tab === 'INVOICE' && <>
        <p className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-300">Saldo da conta, fatura, limite e extrato são atualizados juntos.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {accountSelect('Debitar da conta', sourceId, setSourceId, undefined, 'source')}
          <div className={labelClass}>
            <span className="block">Cartão e fatura em aberto</span>
            <SelectOptionList
              ariaLabel="Cartão e fatura em aberto"
              error={missingField === 'invoice' && !invoiceKey ? error : undefined}
              value={invoiceKey}
              placeholder="Selecione uma fatura"
              triggerIcon={<AppIcon name="walletGreen" size={20} className="shrink-0" />}
              options={invoiceOptions.map(option => ({
                value: `${option.cardId}|${option.dueMonth}`,
                label: option.cardName,
                subtitle: `Fatura ${new Date(`${option.dueMonth}T12:00:00`).toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' })}`,
                rightValue: formatMoney(option.openAmount),
                icon: (() => { const card = cards.find(item => item.id === option.cardId); return card ? <WalletCardLogo card={card} accounts={accounts} /> : <AppIcon name="walletGreen" size={22} />; })(),
              }))}
              onChange={setInvoiceKey}
            />
          </div>
          <label className={labelClass}>Valor a abater
            <FinancialCalculatorInput required className={inputClass} value={amount} onCommit={changeAmount} fieldError={amountError} fieldLabel="valor da fatura" placeholder="0,00"/>
          </label>
          <label className={labelClass}>Data do pagamento
            <input required type="date" max={today()} aria-label="Data do pagamento" className={inputClass} value={date} onChange={event => setDate(event.target.value)}/>
          </label>
        </div>
        {!invoiceOptions.length && <p role="status" className="text-xs text-slate-400">Nenhuma fatura pendente foi encontrada.</p>}
      </>}

      {success && <p role="status" className="rounded-lg border border-emerald-700/50 bg-emerald-950/20 p-3 text-xs text-emerald-200">{success}</p>}
    </form>
  </Modal>;
};
