import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Copy, Landmark, Link2, Loader2, QrCode, Share2, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { PersonalWalletAccount, personalWalletService } from '../../services/personalWallet.service';
import { formatMoney } from '../../utils/formatters';
import { parseWalletMoney } from '../../features/wallet/utils/parseWalletMoney';
import { resolveLiveBrazilianCentsChange } from '../../features/wallet/utils/liveBrazilianMoneyInput';
import { pixKeyTypeLabel } from './walletPresentation';
import { generateUUID } from '../../utils/generators';
import { getPublicAppOrigin } from '../../utils/publicAppUrl';
import { BankLogo } from './BankLogo';
import { FieldError, invalidFieldClass, useFieldErrorId } from '../forms/FieldError';
import { buildPersistedPixCharge, PersistedWalletChargePreview } from './walletChargeDomain';
import { UnsavedChangesConfirm, useBackdropCloseHandlers, useGuardedSheetClose, useUnsavedCloseGuard } from '../ui/unsavedChangesGuard';
import { businessDateInManaus } from '../../utils/businessDate';
import { serverErrorMessage } from '../../i18n';

type Props = {
  accounts: PersonalWalletAccount[];
  initialAccountId?: string | null;
  recipient: string;
  city?: string;
  onClose: () => void;
  onSaved?: () => Promise<void>;
  embedded?: boolean;
};

const inputClass = 'mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-white outline-none focus:border-emerald-500';

export const WalletPixCharge: React.FC<Props> = ({
  accounts, initialAccountId, recipient, city, onClose, onSaved, embedded = false,
}) => {
  const eligibleAccounts = accounts.filter(account => account.pix_key?.trim());
  const initial = eligibleAccounts.some(account => account.id === initialAccountId)
    ? initialAccountId as string : eligibleAccounts[0]?.id || '';
  const [accountId, setAccountId] = useState(initial);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [preview, setPreview] = useState<PersistedWalletChargePreview | null>(null);
  const [generating, setGenerating] = useState(false);
  const [settling, setSettling] = useState(false);
  const [confirmingSettlement, setConfirmingSettlement] = useState(false);
  const [settled, setSettled] = useState(false);
  const [receiptDate, setReceiptDate] = useState(() => businessDateInManaus());
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{amount?:string;description?:string;account?:string}>({});
  const fieldId = useFieldErrorId();
  const amountRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<'pix'|'link'|''>('');
  const createRequest = useRef({ signature: '', id: generateUUID() });
  const settleRequest = useRef({ signature: '', id: generateUUID(), occurredAt: '' });
  const account = eligibleAccounts.find(item => item.id === accountId) || null;
  // Cobrança já gerada não é alteração pendente; editar depois limpa a prévia.
  const guard = useUnsavedCloseGuard({
    enabled: !embedded, busy: generating || settling,
    unsavedChanges: preview ? false : undefined,
  });
  const requestClose = useGuardedSheetClose(guard, onClose, !embedded);
  const backdropHandlers = useBackdropCloseHandlers(requestClose, !embedded);

  const clearPreview = () => {
    setPreview(null); setSettled(false); setConfirmingSettlement(false); setCopied(''); setError('');
  };
  const changeAccount = (value: string) => { setAccountId(value); setFieldErrors(e=>({...e,account:undefined})); clearPreview(); };
  const changeAmount = (value: string) => { setAmount(value); setFieldErrors(e=>({...e,amount:undefined})); clearPreview(); };
  const changeDescription = (value: string) => { setDescription(value); setFieldErrors(e=>({...e,description:undefined})); clearPreview(); };

  const generate = async () => {
    if (generating || settling) return;
    const normalized = amount.trim();
    let value = Number.NaN;
    try { value = parseWalletMoney(normalized); } catch { /* Valor inválido permanece bloqueado. */ }
    setError('');
    const errors: typeof fieldErrors = {};
    if (!account) errors.account='Selecione uma conta com chave PIX cadastrada.';
    if (!Number.isFinite(value) || value <= 0) errors.amount='Informe um valor maior que R$ 0,00.';
    if (!description.trim()) errors.description='Informe a descrição da cobrança.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      if (errors.amount) amountRef.current?.focus();
      else if (errors.description) descriptionRef.current?.focus();
      return;
    }
    if (!account) return;
    if (!recipient.trim()) { setError('Preencha o nome do recebedor no perfil autenticado.'); return; }
    const signature = [account.id, value.toFixed(2), description.trim()].join(':');
    if (createRequest.current.signature !== signature) createRequest.current = { signature, id: generateUUID() };
    setGenerating(true); setError(''); setCopied('');
    try {
      const chargeId = await personalWalletService.createWalletCharge({
        accountId: account.id,
        amount: value,
        description: description.trim(),
        requestId: createRequest.current.id,
      });
      setPreview(buildPersistedPixCharge({
        chargeId, account, recipient, city, amount: value,
        description: description.trim(), origin: getPublicAppOrigin(),
      }));
      setConfirmingSettlement(false); setSettled(false);
    } catch (cause) {
      setError(serverErrorMessage(cause, 'Não foi possível criar a cobrança PIX.'));
    } finally {
      setGenerating(false);
    }
  };

  const copy = async (text: string, kind: 'pix'|'link') => {
    setError('');
    try { await navigator.clipboard.writeText(text); setCopied(kind); }
    catch { setError('Não foi possível copiar. Selecione o texto para copiar manualmente.'); }
  };
  const share = async () => {
    if (!preview) return;
    try {
      if (navigator.share) await navigator.share({ title: 'Cobrança PIX', text: `${description} · ${formatMoney(preview.amount)}`, url: preview.url });
      else await copy(preview.url, 'link');
    } catch { setError('Não foi possível compartilhar. Copie o link.'); }
  };

  const settle = async () => {
    if (!preview || settling || settled) return;
    if (!confirmingSettlement) { setConfirmingSettlement(true); setError(''); return; }
    if (!receiptDate || receiptDate > businessDateInManaus()) {
      setError('Informe a data do recebimento (hoje ou uma data passada).'); return;
    }
    const signature = [preview.chargeId, preview.accountId, preview.amount.toFixed(2), receiptDate].join(':');
    if (settleRequest.current.signature !== signature) {
      // Hoje: instante real; retroativo: meio-dia de Manaus do dia escolhido.
      const occurredAt = receiptDate === businessDateInManaus()
        ? new Date().toISOString() : new Date(`${receiptDate}T12:00:00-04:00`).toISOString();
      settleRequest.current = { signature, id: generateUUID(), occurredAt };
    }
    setSettling(true); setError('');
    try {
      await personalWalletService.settleWalletCharge({
        chargeId: preview.chargeId,
        accountId: preview.accountId,
        amount: preview.amount,
        occurredAt: settleRequest.current.occurredAt,
        requestId: settleRequest.current.id,
      });
      setSettled(true); setConfirmingSettlement(false);
      createRequest.current = { signature: '', id: generateUUID() };
      try {
        if (onSaved) await onSaved();
        else window.dispatchEvent(new Event('capitalflow:wallet-updated'));
      } catch {
        setError('Recebimento confirmado, mas não foi possível atualizar os saldos na tela. Recarregue a Carteira.');
      }
    } catch (cause) {
      setError(serverErrorMessage(cause, 'Não foi possível baixar a cobrança.'));
    } finally {
      setSettling(false);
    }
  };

  const content = <div role={embedded ? 'region' : 'dialog'} aria-modal={embedded ? undefined : 'true'} aria-labelledby="wallet-pix-title"
    className={embedded ? 'mx-auto w-full max-w-7xl' : 'fixed inset-0 z-[2500] flex items-end justify-center bg-slate-950/85 sm:items-center sm:p-4'}
    {...backdropHandlers}>
    <section ref={guard.containerRef} className={`${embedded ? 'rounded-3xl' : 'max-h-[96dvh] max-w-6xl rounded-t-3xl sm:max-h-[min(90dvh,960px)] sm:rounded-3xl'} w-full space-y-5 overflow-y-auto border border-slate-700 bg-slate-900 p-5 text-white shadow-2xl sm:p-6 lg:p-8`}>
      <header className="flex items-center justify-between gap-3">
        <div><h2 id="wallet-pix-title" className="flex items-center gap-2 text-lg font-bold"><QrCode size={19} className="text-emerald-300"/>Cobrança PIX</h2>
          <p className="mt-1 text-xs text-slate-400">Crie um PIX estático vinculado a uma conta da Carteira.</p></div>
        {!embedded && <button type="button" onClick={requestClose} aria-label="Fechar"><X size={19}/></button>}
      </header>

      <div className="lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(320px,.95fr)] lg:items-start lg:gap-6">
      <div className="space-y-4">
      <div>
        <p className="mb-2 text-xs font-semibold text-slate-300">Conta bancária de destino</p>
        {eligibleAccounts.length ? <div role="group" aria-label="Conta bancária de destino" aria-invalid={Boolean(fieldErrors.account)} aria-describedby={fieldErrors.account?fieldId+'-account':undefined} className={invalidFieldClass('grid gap-2 rounded-xl sm:grid-cols-2',Boolean(fieldErrors.account))}>
          {eligibleAccounts.map(item => <button key={item.id} type="button" disabled={generating || settling} onClick={() => changeAccount(item.id)}
            aria-pressed={accountId === item.id} className={`flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left ${accountId === item.id ? 'border-emerald-400 bg-emerald-950/30' : 'border-slate-700 bg-slate-950 hover:border-slate-500'}`}>
            <BankLogo name={item.bank_name} alternateName={item.nickname} customImage={item.image_url} size="sm"/>
            <span className="min-w-0 flex-1"><strong className="block break-words text-xs text-white">{item.nickname}</strong><span className="block tabular-nums text-[11px] font-semibold text-emerald-300">{formatMoney(Number(item.balance))}</span><span className="block truncate text-[10px] text-slate-400">{item.bank_name || 'Instituição não informada'} · PIX {pixKeyTypeLabel(item.pix_key_type)}: {item.pix_key}</span></span>
          </button>)}
        </div> : <p role="alert" className="rounded-xl border border-amber-700/40 bg-amber-950/20 p-3 text-xs text-amber-200">Cadastre uma chave PIX em uma conta para gerar cobranças.</p>}
        <FieldError id={fieldId+'-account'} message={fieldErrors.account}/>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-slate-300">Valor (R$)
          <input ref={amountRef} inputMode="decimal" value={amount} aria-invalid={Boolean(fieldErrors.amount)} aria-describedby={fieldErrors.amount?fieldId+'-amount':undefined} onChange={event => {const next=resolveLiveBrazilianCentsChange(event.currentTarget.value,amount,(event.nativeEvent as InputEvent).inputType);if(next)changeAmount(next.value);}} className={invalidFieldClass(inputClass+' text-lg font-bold',Boolean(fieldErrors.amount))} placeholder="0,00"/>
          <FieldError id={fieldId+'-amount'} message={fieldErrors.amount}/>
        </label>
        <label className="text-xs text-slate-300">Descrição / identificador
          <input ref={descriptionRef} value={description} maxLength={240} aria-invalid={Boolean(fieldErrors.description)} aria-describedby={fieldErrors.description?fieldId+'-description':undefined} onChange={event => changeDescription(event.target.value)} className={invalidFieldClass(inputClass,Boolean(fieldErrors.description))} placeholder="Referência da cobrança"/>
          <FieldError id={fieldId+'-description'} message={fieldErrors.description}/>
        </label>
      </div>
      <p className="text-xs text-slate-400">Recebedor: {recipient || 'Perfil sem nome'} · destino: {account?.nickname || 'nenhuma conta selecionada'}.</p>
      {!account && eligibleAccounts.length > 0 && <p role="status" data-modal-disabled-reason className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200">Selecione a conta de destino para gerar a cobrança.</p>}
      <button type="button" onClick={() => { void generate(); }} disabled={generating || settling || !account}
        className="sticky bottom-3 z-10 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-2xl hover:bg-emerald-500 disabled:opacity-50">
        {generating ? <Loader2 size={17} className="animate-spin"/> : <QrCode size={17}/>} {generating ? 'Gerando cobrança...' : preview ? 'Gerar novamente' : 'Gerar cobrança e QR Code'}
      </button>
      </div>

      {preview ? <div className="mt-5 space-y-3 rounded-2xl border border-slate-700 bg-slate-950 p-4 lg:mt-0 lg:p-5">
        <div className="mx-auto w-fit rounded-xl bg-white p-3"><QRCodeSVG value={preview.payload} size={220} marginSize={1} level="Q"/></div>
        <strong className="block text-center text-xl text-emerald-300">{formatMoney(preview.amount)}</strong>
        <p className="text-center text-[10px] text-slate-500">Cobrança {preview.chargeId.slice(0, 8).toUpperCase()} · vinculada a {account?.nickname}</p>
        <textarea readOnly aria-label="Código PIX Copia e Cola" rows={3} value={preview.payload} className="w-full resize-none break-all rounded-lg border border-slate-700 bg-slate-900 p-2 text-[11px] text-slate-200"/>
        <button type="button" onClick={() => { void copy(preview.payload, 'pix'); }} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 p-3 text-sm font-bold">
          {copied === 'pix' ? <CheckCircle2 size={16}/> : <Copy size={16}/>} {copied === 'pix' ? 'Código copiado' : 'Copiar Código PIX'}
        </button>
        <input aria-label="Link de pagamento" readOnly value={preview.url} className="w-full rounded-lg border border-slate-700 bg-slate-900 p-2 text-xs text-slate-300"/>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => { void copy(preview.url, 'link'); }} className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 p-3 text-xs font-bold"><Link2 size={15}/>{copied === 'link' ? 'Link copiado' : 'Copiar link'}</button>
          <button type="button" onClick={() => { void share(); }} className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 p-3 text-xs font-bold"><Share2 size={15}/>Compartilhar</button>
        </div>

        <div className={`rounded-xl border p-3 ${settled ? 'border-emerald-700/50 bg-emerald-950/20' : 'border-amber-700/50 bg-amber-950/20'}`}>
          {settled ? <p role="status" className="flex items-center gap-2 text-xs font-semibold text-emerald-200"><CheckCircle2 size={17}/>Cobrança baixada e saldo da conta atualizado.</p> : <>
            <p className="text-xs text-amber-200"><strong>Baixa manual:</strong> o CapitalFlow não consulta o banco. Confirme somente depois de conferir o crédito na instituição financeira.</p>
            <label className="mt-3 block text-xs font-semibold text-slate-300">Data do recebimento
              <input required type="date" max={businessDateInManaus()} aria-label="Data do recebimento" value={receiptDate}
                onChange={event => { setReceiptDate(event.target.value); setConfirmingSettlement(false); setError(''); }}
                className={inputClass + ' [color-scheme:dark]'} />
            </label>
            {confirmingSettlement && <p role="alert" className="mt-2 text-xs font-bold text-amber-100">Confirma que {formatMoney(preview.amount)} já entrou em {account?.nickname}?</p>}
            <button type="button" onClick={() => { void settle(); }} disabled={settling}
              className={`mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold text-white disabled:opacity-50 ${confirmingSettlement ? 'bg-rose-600 hover:bg-rose-500' : 'bg-amber-600 hover:bg-amber-500'}`}>
              {settling ? <Loader2 size={16} className="animate-spin"/> : <Landmark size={16}/>} {settling ? 'Liquidando...' : confirmingSettlement ? 'Confirmar baixa definitiva' : 'Confirmar Recebimento Manual / Baixar Cobrança'}
            </button>
            {confirmingSettlement && <button type="button" onClick={() => setConfirmingSettlement(false)} className="mt-2 w-full py-2 text-xs text-slate-400">Cancelar confirmação</button>}
          </>}
        </div>
        <p className="text-[10px] text-slate-500">O link contém BR Code estático com CRC16. Não existe liquidação automática via Bacen ou Open Finance.</p>
      </div> : <p className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/40 p-8 text-center text-xs text-slate-400">Preencha os dados da cobrança para gerar o QR Code.</p>}
      </div>
      {error && <p role="alert" className="rounded-lg border border-rose-700/50 bg-rose-950/20 p-3 text-xs text-rose-300">{error}</p>}
    </section>
    {!embedded && <UnsavedChangesConfirm open={guard.confirmOpen} onContinue={guard.continueEditing} onDiscard={guard.discard} />}
  </div>;
  return embedded ? content : createPortal(content, document.body);
};
