import React, { useEffect, useId, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ChevronDown, Landmark, Wallet, Loader2, Check } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { safeUUID } from '../../../utils/uuid';
import { BankLogo } from '../../../components/wallet/BankLogo';
import { ReceiptAccountDestinationList, ReceiptSourceDestinationList } from '../../../components/wallet/ReceiptDestinationSelector';
import { Modal, modalPrimaryActionClass } from '../../../components/ui/Modal';

export type AgreementReceiptDestination = { kind: 'account' | 'source'; id: string };
type Choice = AgreementReceiptDestination & { name: string; bank?: string };
type Props = { agreementId: string; finish: (destination: AgreementReceiptDestination | null) => void };

export function normalizeChoices(value: unknown): Choice[] {
  if (!value || typeof value !== 'object') return [];
  const data = value as { accounts?: unknown; sources?: unknown };
  const result: Choice[] = [];
  for (const [kind, rows] of [['account', data.accounts], ['source', data.sources]] as const) {
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!row || typeof row !== 'object' || typeof row.name !== 'string') continue;
      const id = safeUUID(row.id);
      if (!id || !row.name.trim() || result.some(item => item.id === id && item.kind === kind)) continue;
      result.push({ kind, id, name: row.name.trim().slice(0, 160),
        bank: kind === 'account' && typeof row.bank === 'string' ? row.bank.trim().slice(0, 160) : undefined });
    }
  }
  return result;
}

/** The agreement picker uses the same wallet lists as ordinary receipts. */
export const AgreementReceiptDestinationField: React.FC<{
  agreementId: string;
  value: AgreementReceiptDestination | null;
  onChange: (value: AgreementReceiptDestination | null) => void;
  disabled?: boolean;
}> = ({ agreementId, value, onChange, disabled = false }) => {
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15_000);
    onChange(null);
    setChoices([]); setLoading(true); setFailed(false); setExpanded(false);
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('list_agreement_receipt_destinations', { p_agreement_id: agreementId }).abortSignal(controller.signal);
        if (error) throw error;
        if (alive) setChoices(normalizeChoices(data));
      } catch { if (alive) setFailed(true); }
      finally { window.clearTimeout(timer); if (alive) setLoading(false); }
    })();
    return () => { alive = false; controller.abort(); window.clearTimeout(timer); };
  }, [agreementId, attempt, onChange]);

  const selected = value && choices.find(choice => choice.kind === value.kind && choice.id === value.id);
  const accounts = choices.filter(choice => choice.kind === 'account').map(choice => ({
    id: choice.id, nickname: choice.name, bank_name: choice.bank,
  }));
  const sources = choices.filter(choice => choice.kind === 'source').map(choice => ({ id: choice.id, name: choice.name }));
  const choose = (kind: Choice['kind'], id: string) => {
    if (disabled || loading || failed) return;
    const next = choices.find(choice => choice.kind === kind && choice.id === id) ?? null;
    onChange(next ? { kind: next.kind, id: next.id } : null);
    if (next) {
      setExpanded(false);
      triggerRef.current?.focus();
    }
  };

  return <fieldset disabled={disabled} className="min-w-0 space-y-2">
    <legend className="mb-1 text-sm font-semibold text-slate-100">Destino do recebimento</legend>
    <button ref={triggerRef} type="button" aria-expanded={expanded} aria-controls={panelId}
      disabled={disabled || loading || failed || !choices.length}
      onClick={() => setExpanded(open => !open)}
      className="flex min-h-12 w-full min-w-0 items-center gap-3 rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-left text-sm text-slate-100 transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-60">
      {loading ? <Loader2 size={18} className="shrink-0 motion-safe:animate-spin text-blue-300"/> :
        selected?.kind === 'account' ? <BankLogo name={selected.bank} alternateName={selected.name} size="xs"/> :
        selected?.kind === 'source' ? <Landmark size={20} className="shrink-0 text-blue-300"/> : <Wallet size={20} className="shrink-0 text-slate-400"/>}
      <span className="min-w-0 flex-1 break-words font-medium">
        {loading ? 'Carregando destinos…' : failed ? 'Destinos indisponíveis' : selected ? selected.name : 'Selecione a conta ou fonte'}
        {selected && <span className="block text-xs font-normal text-slate-400">{selected.kind === 'account' ? 'Conta da Carteira' : 'Fonte de capital'}</span>}
      </span>
      {selected && <Check size={16} className="shrink-0 text-blue-300" aria-hidden="true"/>}
      <ChevronDown size={18} aria-hidden="true" className={expanded ? 'shrink-0 rotate-180 text-slate-400' : 'shrink-0 text-slate-400'}/>
    </button>
    <div id={panelId} hidden={!expanded}>
      {expanded && <div className="space-y-2">
        {!!accounts.length && <ReceiptAccountDestinationList label="Contas da Carteira" accounts={accounts}
          value={selected?.kind === 'account' ? selected.id : ''} onChange={id => choose('account', id)} requiredSelection disabled={disabled}/>}
        {!!sources.length && <ReceiptSourceDestinationList label="Fontes de capital" sources={sources}
          value={selected?.kind === 'source' ? selected.id : ''} onChange={id => choose('source', id)} requiredSelection disabled={disabled}/>}
      </div>}
    </div>
    {selected && <p className="text-xs text-slate-400">O valor integral será creditado neste destino.</p>}
    {failed && <div role="alert" className="text-xs text-amber-300">Não foi possível carregar os destinos.
      <button type="button" onClick={() => setAttempt(v => v + 1)} className="block min-h-11 text-sm font-semibold text-blue-300">Tentar novamente</button>
    </div>}
    {!loading && !failed && !choices.length && <p role="status" className="text-xs text-amber-300">Nenhuma conta ou fonte ativa disponível.</p>}
  </fieldset>;
};

const DestinationDialog: React.FC<Props> = ({ agreementId, finish }) => {
  const [selection, setSelection] = useState<AgreementReceiptDestination | null>(null);
  return <Modal title="Destino do recebimento" size="sm" variant="wallet" onClose={() => finish(null)}>
    <AgreementReceiptDestinationField agreementId={agreementId} value={selection} onChange={setSelection}/>
    <button type="button" disabled={!selection} className={modalPrimaryActionClass}
      onClick={() => { if (selection) finish(selection); }}>Confirmar recebimento</button>
  </Modal>;
};

let chooserOpen = false;
export function chooseAgreementReceiptDestination(agreementId: string): Promise<AgreementReceiptDestination | null> {
  if (chooserOpen) return Promise.resolve(null);
  if (typeof document === 'undefined' || !document.body) return Promise.reject(new Error('Seletor de destino indisponível.'));
  chooserOpen = true;
  return new Promise((resolve, reject) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    let root: ReturnType<typeof createRoot> | undefined;
    let done = false;
    const dispose = () => { chooserOpen = false; root?.unmount(); host.remove(); };
    const finish = (value: AgreementReceiptDestination | null) => {
      if (done) return;
      done = true;
      queueMicrotask(() => { dispose(); resolve(value); });
    };
    try {
      root = createRoot(host);
      root.render(<DestinationDialog agreementId={agreementId} finish={finish}/>);
    } catch (cause) { dispose(); reject(cause); }
  });
}
