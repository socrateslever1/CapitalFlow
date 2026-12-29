import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Landmark, Link2, Loader2, Wallet } from 'lucide-react';
import type { CapitalSource, UserProfile } from '../../types';
import { useWalletOwnerDefaults } from '../../features/wallet/hooks/useWalletOwnerDefaults';
import { PersonalWalletAccount, PersonalWalletCard, personalWalletService } from '../../services/personalWallet.service';
import { BANK_CATALOG } from '../../utils/bankLogoRegistry';
import { formatMoney } from '../../utils/formatters';
import { generateUUID } from '../../utils/generators';
import { BankLogo } from './BankLogo';
import { getBankVisual, walletAccountTypeLabel } from './walletPresentation';
import { Modal, modalPrimaryActionClass } from '../ui/Modal';
import { BankAccountDetailsFields } from './BankAccountDetailsFields';
import { bankDetailsDraft, normalizeBankDetails } from '../../features/wallet/domain/bankAccountDetails';
import { formatWalletMoneyInput, parseWalletMoney } from '../../features/wallet/utils/parseWalletMoney';
import { FinancialCalculatorInput } from '../forms/FinancialCalculatorInput';
import { SelectOptionList } from '../ui/SelectOptionList';
import { AppIcon } from '../icons/AppIcons';
import { SourceOptionLogo, WalletOptionGlyph } from './WalletAccountLogo';
import { serverErrorMessage } from '../../i18n';

export interface CreateAccountModalProps {
  capitalSources?: CapitalSource[];
  existingAccounts?: PersonalWalletAccount[];
  existingCards?: PersonalWalletCard[];
  activeUser?: UserProfile | null;
  initialAccountType?: 'CHECKING' | 'PAYMENT' | 'SAVINGS' | 'CASH' | 'INVESTMENT';
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const PRESET_INSTITUTIONS = [
  'Nubank',
  'RecargaPay',
  'Bradesco',
  'Itaú',
  'Santander',
  'Banco Inter',
  'C6 Bank',
  'Caixa Econômica',
  'Banco do Brasil',
  'Mercado Pago',
  'PicPay',
  'Dinheiro Físico / Carteira Manual',
];
const PIX_KEY_OPTIONS = [
  { value: 'CPF', label: 'CPF' },
  { value: 'CNPJ', label: 'CNPJ' },
  { value: 'PHONE', label: 'Celular' },
  { value: 'EMAIL', label: 'E-mail' },
  { value: 'RANDOM', label: 'Chave Aleatória' },
];

const INSTITUTION_OPTIONS = [...new Set([
  ...PRESET_INSTITUTIONS.filter(name => !/dinheiro físico/i.test(name)),
  ...BANK_CATALOG.map(bank => bank.name),
])];

export const CreateAccountModal: React.FC<CreateAccountModalProps> = ({
  capitalSources: providedCapitalSources,
  existingAccounts: providedAccounts,
  existingCards: providedCards,
  activeUser,
  initialAccountType = 'CHECKING',
  onClose,
  onSaved,
}) => {
  const [loadedSources, setLoadedSources] = useState<CapitalSource[]>(providedCapitalSources || []);
  const [loadedAccounts, setLoadedAccounts] = useState<PersonalWalletAccount[]>(providedAccounts || []);
  const [loadedCards, setLoadedCards] = useState<PersonalWalletCard[]>(providedCards || []);
  useEffect(() => {
    if (providedCapitalSources !== undefined && providedAccounts !== undefined && providedCards !== undefined) {
      setLoadedSources(providedCapitalSources);
      setLoadedAccounts(providedAccounts);
      setLoadedCards(providedCards);
      return;
    }
    let mounted = true;
    personalWalletService
      .load()
      .then((res) => {
        if (mounted) {
          setLoadedSources(res.capitalSources || []);
          setLoadedAccounts(res.accounts || []);
          setLoadedCards(res.cards || []);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [providedCapitalSources, providedAccounts, providedCards]);
  const capitalSources = providedCapitalSources && providedCapitalSources.length > 0 ? providedCapitalSources : loadedSources;
  const existingAccounts = providedAccounts && providedAccounts.length > 0 ? providedAccounts : loadedAccounts;
  const existingCards = providedCards && providedCards.length > 0 ? providedCards : loadedCards;

  const eligibleCapitalSources = useMemo(
    () => [...capitalSources].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [capitalSources],
  );

  const [accountType, setAccountType] = useState<string>(initialAccountType);
  const [nickname, setNickname] = useState<string>(
    initialAccountType === 'CASH' ? 'Carteira física' : '',
  );
  const [bankName, setBankName] = useState<string>('');
  const [customBank, setCustomBank] = useState(false);
  const [initialBalance, setInitialBalance] = useState<string>('');
  const [pixKeyType, setPixKeyType] = useState<string>('');
  const [pixKey, setPixKey] = useState<string>('');
  const [capitalSourceId, setCapitalSourceId] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [bankDetails,setBankDetails]=useState(()=>bankDetailsDraft());
  const [thirdPartyAccount, setThirdPartyAccount] = useState(false);
  const [linkedCardId, setLinkedCardId] = useState('');
  const [newCardNickname, setNewCardNickname] = useState('');
  const [newCardLimit, setNewCardLimit] = useState('');
  const [newCardLastFour, setNewCardLastFour] = useState('');
  const [newCardClosingDay, setNewCardClosingDay] = useState('');
  const [newCardDueDay, setNewCardDueDay] = useState('');
  const [newCardBrand, setNewCardBrand] = useState('');
  const ownerDefaults = useWalletOwnerDefaults(activeUser, accountType !== 'CASH');
  useEffect(() => {
    if (thirdPartyAccount || accountType === 'CASH') return;
    setBankDetails(previous => ({ ...previous,
      holder_name: previous.holder_name || ownerDefaults.name,
      holder_document: previous.holder_document || ownerDefaults.document,
    }));
  }, [ownerDefaults.name, ownerDefaults.document, accountType, thirdPartyAccount]);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const openingRequestIdRef = useRef<string>(generateUUID());
  const createdAccountRef=useRef<{id:string;signature:string}|null>(null);
  const isPhysicalWallet = accountType === 'CASH';

  const visual = useMemo(
    () => getBankVisual(isPhysicalWallet ? 'Carteira Física' : bankName || nickname || 'Conta'),
    [isPhysicalWallet, bankName, nickname],
  );

  const previewBalance = useMemo(() => {
    try {
      return parseWalletMoney(initialBalance.trim() || '0');
    } catch {
      return 0;
    }
  }, [initialBalance]);

  const selectedCapitalSource = useMemo(
    () => eligibleCapitalSources.find(source => source.id === capitalSourceId) || null,
    [eligibleCapitalSources, capitalSourceId],
  );

  const balanceMatchesSelectedSource = useMemo(() => {
    if (!selectedCapitalSource) return true;
    const sourceCents = Math.round(Number(selectedCapitalSource.balance || 0) * 100);
    const inputCents = Math.round(previewBalance * 100);
    return sourceCents === inputCents;
  }, [selectedCapitalSource, previewBalance]);

  const syncBalanceWithSelectedSource = (source: CapitalSource) => {
    openingRequestIdRef.current = generateUUID();
    const formatted = formatWalletMoneyInput(String(Number(source.balance || 0).toFixed(2)));
    setInitialBalance(formatted);
  };

  const handleBankChange = (value: string) => {
    setBankName(value);
    if (/dinheiro|carteira manual|esp[eé]cie/i.test(value)) {
      setAccountType('CASH');
      if (!nickname) setNickname('Carteira física');
    } else {
      // Replace only the nickname that was automatically derived from the prior bank.
      setNickname(current => !current.trim() || current === bankName ? value : current);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;

    const cleanNickname = nickname.trim() || (isPhysicalWallet ? 'Carteira física' : bankName.trim());
    if (!cleanNickname) {
      setError('Informe um apelido ou nome para a conta/carteira.');
      return;
    }
    if (!isPhysicalWallet && !bankName.trim()) {
      setError('Informe a instituição ou banco da conta.');
      return;
    }

    let parsedBalance: number;
    try {
      parsedBalance = parseWalletMoney(initialBalance.trim() || '0', 'saldo inicial');
    } catch (cause) {
      setError(serverErrorMessage(cause, 'Informe um saldo inicial válido.'));
      return;
    }

    if (selectedCapitalSource) {
      const sourceCents = Math.round(Number(selectedCapitalSource.balance || 0) * 100);
      const balanceCents = Math.round(parsedBalance * 100);
      if (sourceCents !== balanceCents) {
        setError(`Para vincular à fonte "${selectedCapitalSource.name}", o saldo inicial da conta deve ser igual ao saldo da fonte (${formatMoney(Number(selectedCapitalSource.balance || 0))}).`);
        return;
      }
    }

    const cleanPixKey = isPhysicalWallet ? '' : pixKey.trim();
    const cleanPixType = isPhysicalWallet ? '' : pixKeyType.trim();
    if (cleanPixKey && !cleanPixType) {
      setError('Selecione o tipo da chave PIX informada.');
      return;
    }

    if (!isPhysicalWallet && thirdPartyAccount && !bankDetails.holder_name.trim()) {
      setError('Informe o titular da conta de terceiros.');
      return;
    }
    const createNewCard = linkedCardId === '__create__';
    const linkedCard = existingCards.find(card => card.id === linkedCardId && !card.account_id) || null;
    if (createNewCard) {
      if (!newCardNickname.trim()) { setError('Informe o nome do novo cartão vinculado.'); return; }
      if (!bankName.trim()) { setError('Informe o emissor do novo cartão.'); return; }
      if (newCardLastFour && !/^\d{4}$/.test(newCardLastFour)) { setError('Informe apenas os quatro últimos dígitos do cartão.'); return; }
      for (const [day, label] of [[newCardClosingDay, 'fechamento'], [newCardDueDay, 'vencimento']] as const) {
        if (day && !(Number(day) >= 1 && Number(day) <= 31)) { setError(`Dia do ${label} deve estar entre 1 e 31.`); return; }
      }
    }
    if (linkedCardId && linkedCardId !== '__create__' && !linkedCard) {
      setError('O cartão selecionado não está mais disponível. Atualize a lista.'); return;
    }
    setSaving(true);
    setError('');
    try {
      // 1. Cria a conta zerada para aplicar o saldo inicial auditado via RPC
      const accountInput = {
        nickname: cleanNickname,
        bank_name: isPhysicalWallet ? null : bankName.trim(),
        institution_key: visual.key,
        account_type: accountType,
        balance: 0,
        pix_key: isPhysicalWallet ? null : cleanPixKey || null,
        pix_key_type: isPhysicalWallet ? null : cleanPixKey ? cleanPixType || null : null,
        notes: notes.trim() || null,
        capital_source_id: null,
        bank_details:isPhysicalWallet?{}:normalizeBankDetails({
          ...bankDetails,
          // O limite pertence ao cartão vinculado; não duplicar em bank_details.
          has_credit_card: false,
          credit_card_limit: '',
        }),
      };
      const signature=JSON.stringify([accountInput,parsedBalance,capitalSourceId]);
      if(createdAccountRef.current&&createdAccountRef.current.signature!==signature)throw new Error('A conta já foi criada nesta tentativa. Feche o cadastro e use Editar para alterar os dados.');
      let created: PersonalWalletAccount;
      if (createNewCard) {
        const linked = await personalWalletService.createCompleteCardWithNewAccount({
          account: { ...accountInput, bank_name: bankName.trim() },
          existingAccountId: null,
          card: {
            nickname: newCardNickname.trim(), issuer: bankName.trim(), brand: newCardBrand || null,
            last_four: newCardLastFour || null, credit_limit: parseWalletMoney(newCardLimit.trim() || '0', 'limite do cartão'),
            closing_day: newCardClosingDay ? Number(newCardClosingDay) : null, due_day: newCardDueDay ? Number(newCardDueDay) : null,
          },
          opening: { used_limit: 0, invoice_amount: 0, future_amount: 0, future_months: 0, invoice_month: new Date().toISOString().slice(0, 7) + '-01', invoice_state: 'OPEN' },
          requestId: openingRequestIdRef.current,
          identity: { cardholder_name: null, expiry_month: null, expiry_year: null }, envelope: null,
        });
        created = { ...accountInput, id: linked.account_id, balance: 0 } as PersonalWalletAccount;
      } else if (linkedCard) {
        const linked = await personalWalletService.createAccountWithExistingCard({ account: { ...accountInput, bank_name: bankName.trim() }, cardId: linkedCard.id });
        created = { ...accountInput, id: linked.account_id, balance: 0 } as PersonalWalletAccount;
      } else {
        created = createdAccountRef.current
          ? ({ ...accountInput, id: createdAccountRef.current.id, balance: 0 } as PersonalWalletAccount)
          : await personalWalletService.createAccount(accountInput);
      }
      createdAccountRef.current={id:created.id,signature};

      // 2. Se houver saldo inicial > 0, invoca a RPC canônica personal_wallet_initialize_account_opening
      if (parsedBalance > 0) {
        await personalWalletService.initializeAccountOpening({
          accountId: created.id,
          amount: parsedBalance,
          occurredAt: new Date().toISOString(),
          requestId: openingRequestIdRef.current,
        });
      }

      // 3. Se houver vínculo com Fonte de Capital, invoca personal_wallet_link_capital_source
      if (capitalSourceId) {
        const previousLinkedAccount = existingAccounts.find(
          account => account.capital_source_id === capitalSourceId && account.id !== created.id,
        );
        if (previousLinkedAccount) {
          await personalWalletService.linkCapitalSource(previousLinkedAccount.id, null);
        }
        await personalWalletService.linkCapitalSource(created.id, capitalSourceId);
      }

      window.dispatchEvent(new Event('capitalflow:wallet-updated'));
      await onSaved();
      onClose();
    } catch (cause) {
      setError(serverErrorMessage(cause, 'Falha ao criar conta ou carteira.'));
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none transition-colors focus:border-blue-500 disabled:cursor-not-allowed disabled:opacity-50';
  const labelClass = 'block text-xs font-bold text-slate-300';

  return (
    <Modal title="Nova conta / carteira" subtitle="Dados bancários e produtos opcionais" icon={isPhysicalWallet?<Wallet size={18}/>:<Landmark size={18}/>}
      onClose={onClose} busy={saving} guardUnsavedChanges footer={<button type="submit" form="create-wallet-account-form" disabled={saving} className={modalPrimaryActionClass}>
        {saving?<Loader2 size={16} className="animate-spin"/>:<CheckCircle2 size={16}/>} {saving?'Criando...':'Salvar conta / carteira'}
      </button>}>


      <form
        id="create-wallet-account-form"
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        <div className="space-y-4">
          {/* Preview Visual Automático */}
          <div
            className="flex items-center justify-between gap-3 rounded-2xl border border-white/15 p-3.5 text-white shadow-lg"
            style={{ background: `linear-gradient(135deg, ${visual.accent}, ${visual.secondary})` }}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="rounded-xl bg-white p-1 shadow">
                <BankLogo
                  name={isPhysicalWallet ? 'Carteira' : bankName}
                  alternateName={nickname || 'Conta'}
                  size="sm"
                />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">
                  {nickname || bankName || (isPhysicalWallet ? 'Carteira física' : 'Nova Conta')}
                </p>
                <p className="truncate text-[11px] text-white/80">
                  {walletAccountTypeLabel(accountType)} · {isPhysicalWallet ? 'Dinheiro em espécie' : visual.name}
                </p>
              </div>
            </div>
            <div className="text-right">
              <span className="block text-[10px] uppercase text-white/75">Saldo Inicial</span>
              <strong className="text-sm font-bold tabular-nums">
                {formatMoney(previewBalance)}
              </strong>
            </div>
          </div>

          {/* Seletor rápido Conta Bancária vs Carteira Física */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setAccountType('CHECKING');
                if (nickname === 'Carteira física') setNickname('');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-all ${
                !isPhysicalWallet
                  ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                  : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
              }`}
            >
              <Landmark size={14} />
              Conta Bancária / Digital
            </button>
            <button
              type="button"
              onClick={() => {
                setAccountType('CASH');
                if (!nickname) setNickname('Carteira física');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-all ${
                isPhysicalWallet
                  ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                  : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
              }`}
            >
              <Wallet size={14} />
              Carteira Física (Espécie)
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className={labelClass}>
              Instituição / Banco {isPhysicalWallet && <span className="text-slate-500">(opcional)</span>}
              <SelectOptionList
                disabled={isPhysicalWallet}
                ariaLabel="Selecionar instituição bancária"
                placeholder="Selecione seu banco"
                value={customBank || (bankName && !INSTITUTION_OPTIONS.includes(bankName)) ? '__other__' : bankName}
                options={[
                  ...INSTITUTION_OPTIONS.map(item => ({ value: item, label: item, icon: <BankLogo name={item} size="sm" /> })),
                  { value: '__other__', label: 'Outro banco ou instituição', icon: <WalletOptionGlyph name="bank" /> },
                ]}
                onChange={(value) => {
                  setCustomBank(value === '__other__');
                  handleBankChange(value === '__other__' ? '' : value);
                }}
              />
              {customBank && !isPhysicalWallet && <input
                type="text" autoComplete="off" maxLength={120}
                required value={bankName} onChange={event => handleBankChange(event.target.value)}
                placeholder="Nome da instituição"
                aria-label="Nome de outro banco" className={inputClass}/>}

            </div>

            <label className={labelClass}>
              Apelido da Conta / Carteira
              <input
                required
                maxLength={120}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder={isPhysicalWallet ? 'Ex: Caixa Físico Escritório' : 'Ex: Nubank Principal'}
                className={inputClass}
              />
            </label>

            <div className="grid grid-cols-2 gap-3 sm:col-span-2">
              <div className={`${labelClass} min-w-0`}>
                Tipo de Conta
                <SelectOptionList
                  disabled={isPhysicalWallet}
                  ariaLabel="Tipo de conta"
                  value={accountType}
                  options={isPhysicalWallet
                    ? [{ value: 'CASH', label: 'Carteira Física (Dinheiro)', icon: <WalletOptionGlyph name="walletGreen" /> }]
                    : [
                      { value: 'CHECKING', label: 'Conta Corrente', icon: <WalletOptionGlyph name="bank" /> },
                      { value: 'PAYMENT', label: 'Conta de Pagamento', icon: <WalletOptionGlyph name="pix" /> },
                      { value: 'SAVINGS', label: 'Poupança', icon: <WalletOptionGlyph name="goals" /> },
                      { value: 'INVESTMENT', label: 'Investimento', icon: <WalletOptionGlyph name="growth" /> },
                    ]}
                  onChange={(next) => {
                    setAccountType(next);
                    if (next === 'CASH' && !nickname) setNickname('Carteira física');
                  }}
                />
              </div>

              <label className={`${labelClass} min-w-0`}>
                Saldo Inicial (R$)
                <FinancialCalculatorInput
                  value={initialBalance}
                  onCommit={(next) => {
                    openingRequestIdRef.current = generateUUID();
                    setInitialBalance(next);
                  }}
                  placeholder="0,00"
                  fieldLabel="saldo inicial"
                  className={inputClass}
                />
              </label>
            </div>

            {!isPhysicalWallet ? (
              <>
                <div className={labelClass}>
                  <span className="mb-1 flex items-center gap-1"><AppIcon name="pix" size={14} />Tipo da Chave PIX</span>
                  <SelectOptionList
                    ariaLabel="Tipo da chave PIX"
                    value={pixKeyType}
                    placeholder="Sem chave PIX"
                    clearable
                    options={PIX_KEY_OPTIONS}
                    onChange={setPixKeyType}
                  />
                </div>

                <label className={labelClass}>
                  Chave PIX Padrão (opcional)
                  <input
                    maxLength={255}
                    value={pixKey}
                    onChange={(e) => setPixKey(e.target.value)}
                    placeholder="Informe a chave para recebimentos"
                    className={inputClass}
                  />
                </label>
              </>
            ) : (
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-100 sm:col-span-2">
                Carteira física representa dinheiro em espécie e não precisa de instituição ou chave PIX.
              </div>
            )}

            <div className={`${labelClass} sm:col-span-2`}>
              Vínculo com Fonte de Capital (opcional)
              <SelectOptionList
                ariaLabel="Vínculo com fonte de capital"
                value={capitalSourceId}
                placeholder="Não vincular a uma fonte de empréstimos"
                clearable
                options={eligibleCapitalSources.map((source) => {
                  const linkedAccount = existingAccounts.find(account => account.capital_source_id === source.id);
                  const isCardOrMixed = ['CARD', 'MISTO'].includes(source.type);
                  return {
                    value: source.id,
                    label: source.name,
                    subtitle: [isCardOrMixed ? (source.type === 'CARD' ? 'Cartão' : 'Misto') : 'Fonte de capital', linkedAccount ? `vinculada a ${linkedAccount.nickname}` : ''].filter(Boolean).join(' · '),
                    rightValue: formatMoney(Number(source.balance || 0)),
                    icon: <SourceOptionLogo name={source.name} type={source.type} />,
                  };
                })}
                onChange={(nextId) => {
                  setCapitalSourceId(nextId);
                  const chosen = eligibleCapitalSources.find(source => source.id === nextId);
                  if (chosen) {
                    syncBalanceWithSelectedSource(chosen);
                    if (!nickname.trim()) setNickname(chosen.name);
                  }
                }}
              />
              <span className="mt-1 block text-[11px] font-normal text-slate-400">
                Sincroniza automaticamente desembolsos de empréstimos e recebimentos de parcelas com esta conta. Fontes de cartão de crédito ficam separadas por representarem limite, não saldo em conta.
              </span>
              {selectedCapitalSource && !balanceMatchesSelectedSource && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
                  <span>
                    O saldo inicial precisa ser igual ao saldo da fonte <strong>{selectedCapitalSource.name}</strong> ({formatMoney(Number(selectedCapitalSource.balance || 0))}).
                  </span>
                  <button
                    type="button"
                    onClick={() => syncBalanceWithSelectedSource(selectedCapitalSource)}
                    className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2.5 py-1 font-bold text-amber-100 hover:bg-amber-500/30"
                  >
                    <Link2 size={12} /> Igualar saldo
                  </button>
                </div>
              )}
            </div>
          </div>

          {!isPhysicalWallet && <details className="rounded-xl border border-slate-800 bg-slate-950/50" open={thirdPartyAccount}>
            <summary className="cursor-pointer px-3 py-3 text-xs font-semibold text-blue-200">
              Mais opções bancárias (opcional): titular e dados da conta
            </summary>
            <div className="space-y-3 border-t border-slate-800 p-3">
              <div className="rounded-lg border border-slate-700/70 bg-slate-950/50 p-3">
                <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-slate-200">
                  <input type="checkbox" checked={thirdPartyAccount} className="h-4 w-4 accent-blue-600"
                    onChange={event => {
                      const thirdParty = event.target.checked;
                      setThirdPartyAccount(thirdParty);
                      setBankDetails(previous => ({
                        ...previous,
                        holder_name: thirdParty ? '' : ownerDefaults.name || previous.holder_name,
                        holder_document: thirdParty ? '' : ownerDefaults.document || previous.holder_document,
                      }));
                    }}/>
                  Conta de outra pessoa
                </label>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  {thirdPartyAccount
                    ? 'Informe o titular desta conta. Os dados não serão copiados do seu perfil.'
                    : 'Nome e documento são sugeridos a partir do perfil CapitalFlow. Confira antes de salvar.'}
                </p>
              </div>
              <BankAccountDetailsFields value={bankDetails} onChange={setBankDetails} showCreditCard={false}/>
            </div>
          </details>}
          {!isPhysicalWallet && (() => {
            const freeCards = existingCards.filter(card => card.status !== 'CANCELED' && !card.account_id);
            const mode = linkedCardId === '__create__' ? 'create' : linkedCardId ? 'existing' : 'none';
            return <fieldset className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-3">
              <legend className="px-1 text-sm font-semibold text-slate-200">Cartão de crédito desta conta</legend>
              <div role="radiogroup" aria-label="Cartão de crédito desta conta" className="grid grid-cols-3 gap-2">
                {([['none', 'Sem cartão'], ['existing', 'Cartão que já tenho'], ['create', 'Criar cartão junto']] as const).map(([value, label]) =>
                  <button key={value} type="button" role="radio" aria-checked={mode === value}
                    disabled={value === 'existing' && freeCards.length === 0}
                    onClick={() => {
                      if (value === 'create' && !newCardNickname.trim()) setNewCardNickname(bankName.trim() || nickname.trim());
                      setLinkedCardId(value === 'create' ? '__create__' : value === 'existing' ? (freeCards[0]?.id || '') : '');
                    }}
                    className={`min-h-11 rounded-lg border px-2 text-xs font-semibold transition disabled:opacity-40 ${mode === value ? 'border-blue-400 bg-blue-500/15 text-blue-100' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}>
                    {label}
                  </button>)}
              </div>
              {freeCards.length === 0 && <p role="status" data-modal-disabled-reason className="text-xs text-slate-400">Nenhum cartão livre para vincular: crie um cartão junto ou salve sem cartão.</p>}
              {mode === 'existing' && <SelectOptionList ariaLabel="Cartão vinculado à conta" value={linkedCardId} onChange={setLinkedCardId}
                options={freeCards.map(card => ({
                  value: card.id,
                  label: card.nickname,
                  subtitle: card.last_four ? `•••• ${card.last_four}` : undefined,
                  icon: <BankLogo name={card.institution_key || card.issuer || card.nickname} alternateName={card.nickname} variant="card" size="sm" />,
                }))} />}
              {mode === 'create' && <div className="grid gap-3 sm:grid-cols-2">
                <label className={labelClass}>Nome do cartão
                  <input required maxLength={120} value={newCardNickname} onChange={event => setNewCardNickname(event.target.value)} placeholder="Ex.: Cartão principal" className={inputClass}/>
                </label>
                <label className={labelClass}>Limite de crédito (R$)
                  <FinancialCalculatorInput value={newCardLimit} onCommit={setNewCardLimit} fieldLabel="limite do cartão" placeholder="Ex.: 1.500,00" className={inputClass}/>
                </label>
                <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                  <label className={`${labelClass} min-w-0`}>Fechamento (dia)
                    <input type="number" min={1} max={31} inputMode="numeric" aria-label="Dia do fechamento (opcional)" value={newCardClosingDay} onChange={event => setNewCardClosingDay(event.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="Ex.: 25" className={inputClass}/>
                  </label>
                  <label className={`${labelClass} min-w-0`}>Vencimento (dia)
                    <input type="number" min={1} max={31} inputMode="numeric" aria-label="Dia do vencimento (opcional)" value={newCardDueDay} onChange={event => setNewCardDueDay(event.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="Ex.: 5" className={inputClass}/>
                  </label>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3 sm:col-span-2 sm:grid-cols-2">
                  <div className={`${labelClass} min-w-0`}>Bandeira (opcional)
                    <SelectOptionList ariaLabel="Bandeira do cartão" value={newCardBrand} placeholder="Não informada" clearable onChange={setNewCardBrand}
                      options={['Mastercard', 'Visa', 'Elo', 'American Express', 'Hipercard'].map(brand => ({ value: brand, label: brand }))} />
                  </div>
                  <label className={`${labelClass} min-w-0`}>Final (4 díg.)
                    <input inputMode="numeric" maxLength={4} aria-label="Final do cartão (opcional)" value={newCardLastFour} onChange={event => setNewCardLastFour(event.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="1234" className={inputClass}/>
                  </label>
                </div>
              </div>}
              <p className="text-[11px] leading-relaxed text-slate-400">
                {mode === 'create'
                  ? 'Conta e cartão são criados e vinculados na mesma operação. Fatura atual e compras parceladas você informa depois na tela Cartões; a regra de fechamento fica em Editar cartão.'
                  : mode === 'existing' ? 'O cartão escolhido passa a ficar vinculado a esta conta.'
                  : 'Somente a conta será criada. Você pode vincular um cartão depois.'}
              </p>
            </fieldset>;
          })()}
          {error && (
            <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
              {error}
            </p>
          )}
        </div>

      </form>
    </Modal>
  );
};

export default CreateAccountModal;
