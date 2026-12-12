import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Landmark, Wallet, X, Loader2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { safeUUID } from '../../../utils/uuid';

export type AgreementReceiptDestination = { kind: 'account' | 'source'; id: string };
type Choice = AgreementReceiptDestination & { name: string };
type Props = { agreementId: string; finish: (destination: AgreementReceiptDestination | null) => void };

function normalizeChoices(value: unknown): Choice[] {
  if (!value || typeof value !== 'object') return [];
  const data = value as { accounts?: unknown; sources?: unknown };
  const result: Choice[] = [];
  for (const [kind, rows] of [['account', data.accounts], ['source', data.sources]] as const) {
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!row || typeof row !== 'object' || typeof row.name !== 'string') continue;
      const id = safeUUID(row.id);
      if (!id || !row.name.trim() || result.some(item => item.id === id && item.kind === kind)) continue;
      result.push({ kind, id, name: row.name.trim().slice(0, 160) });
    }
  }
  return result;
}

const DestinationDialog: React.FC<Props> = ({ agreementId, finish }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [selection, setSelection] = useState<Choice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) { finish(null); return; }
    try { dialog.showModal(); } catch { finish(null); }
    return () => { if (dialog.open) dialog.close(); };
  }, [finish]);
  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    setLoading(true);
    setError('');
    setSelection(null);
    setChoices([]);
    void (async () => {
      try {
        const { data, error: rpcError } = await supabase.rpc('list_agreement_receipt_destinations', {
          p_agreement_id: agreementId,
        }).abortSignal(controller.signal);
        if (rpcError) throw rpcError;
        if (alive) setChoices(normalizeChoices(data));
      } catch {
        if (alive) setError('Não foi possível consultar os destinos. Confira a conexão e tente novamente.');
      } finally {
        window.clearTimeout(timeout);
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; controller.abort(); window.clearTimeout(timeout); };
  }, [agreementId, attempt]);
  const available = selection && choices.some(choice => choice.id === selection.id && choice.kind === selection.kind);
  return (
    <dialog ref={dialogRef} aria-labelledby="agreement-receipt-destination-title" role="dialog"
      onCancel={event => { event.preventDefault(); finish(null); }}
      className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-2xl border border-slate-700 bg-slate-950 p-4 text-slate-100 shadow-2xl backdrop:bg-black/70">
      <form onSubmit={event => { event.preventDefault(); if (available && selection && !loading) finish(selection); }}>
        <div className="flex items-center justify-between gap-3">
          <h2 id="agreement-receipt-destination-title" className="text-base font-bold">Destino do recebimento</h2>
          <button type="button" onClick={() => finish(null)} aria-label="Fechar" className="rounded-lg p-2 text-slate-300"><X size={20}/></button>
        </div>
        <p className="mt-1 text-xs text-slate-400">Escolha a conta ou fonte que receberá o valor integral deste acordo.</p>
        {loading && <p role="status" className="my-5 flex items-center gap-2 text-sm"><Loader2 size={16} className="animate-spin"/> Consultando destinos...</p>}
        {error && <div role="alert" className="my-4 text-sm text-amber-300">
          {error}
          <button type="button" className="mt-2 block rounded-lg border border-slate-700 px-3 py-2" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button>
        </div>}
        {!loading && !error && choices.length === 0 && <p className="my-5 text-sm text-amber-300">Nenhuma conta ou fonte ativa disponível. Cadastre um destino antes de receber.</p>}
        <div className="my-3 grid max-h-[48vh] gap-2 overflow-y-auto" role="radiogroup" aria-label="Destino financeiro">
          {(['account', 'source'] as const).map(kind => {
            const items = choices.filter(choice => choice.kind === kind);
            if (!items.length) return null;
            return <div key={kind} className="grid gap-1.5">
              <p className="text-xs font-semibold text-slate-400">{kind === 'account' ? 'Contas da Carteira' : 'Fontes de capital'}</p>
              {items.map(choice => {
                const checked = selection?.id === choice.id && selection.kind === choice.kind;
                const Icon = choice.kind === 'account' ? Wallet : Landmark;
                return <label key={choice.id} className={'flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm ' + (checked ? 'border-blue-500 bg-blue-500/15' : 'border-slate-800 bg-slate-900')}>
                  <input type="radio" name="agreement-receipt-destination" checked={checked} onChange={() => setSelection(choice)} className="accent-blue-500"/>
                  <Icon size={18} className="shrink-0 text-blue-300"/><span className="min-w-0 break-words">{choice.name}</span>
                </label>;
              })}
            </div>;
          })}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => finish(null)} className="rounded-lg px-3 py-2 text-sm text-slate-300">Cancelar</button>
          <button type="submit" disabled={!available || loading} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Confirmar recebimento</button>
        </div>
      </form>
    </dialog>
  );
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
      // Never unmount a React root while its effect or event is executing.
      queueMicrotask(() => { dispose(); resolve(value); });
    };
    try {
      root = createRoot(host);
      root.render(<DestinationDialog agreementId={agreementId} finish={finish}/>);
    } catch (cause) { dispose(); reject(cause); }
  });
}

/** Mandatory inline destination. Never preselect the historical funding source. */
export const AgreementReceiptDestinationField: React.FC<{
  agreementId: string;
  value: AgreementReceiptDestination | null;
  onChange: (value: AgreementReceiptDestination | null) => void;
  disabled?: boolean;
}> = ({ agreementId, value, onChange, disabled }) => {
  const [choices, setChoices] = useState<Choice[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15_000);
    onChange(null);
    setChoices([]); setLoading(true); setFailed(false);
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
  const selected = value ? value.kind + ':' + value.id : '';
  return <fieldset disabled={disabled} className="min-w-0 space-y-2">
    <legend className="mb-1 text-sm font-semibold text-slate-100">Destino do recebimento</legend>
    <p className="text-xs text-slate-400">O valor integral será creditado no destino escolhido.</p>
    <select aria-label="Conta ou fonte de destino" value={selected} disabled={loading || failed || disabled}
      onChange={event => onChange(choices.find(choice => choice.kind + ':' + choice.id === event.target.value) ?? null)}
      className="min-h-12 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100 focus-visible:outline focus-visible:outline-blue-400 disabled:opacity-60">
      <option value="">{loading ? 'Consultando destinos…' : 'Selecione a conta ou fonte'}</option>
      {(['account', 'source'] as const).map(kind => {
        const items = choices.filter(choice => choice.kind === kind);
        return items.length ? <optgroup key={kind} label={kind === 'account' ? 'Contas da Carteira' : 'Fontes de capital'}>
          {items.map(choice => <option key={choice.id} value={choice.kind + ':' + choice.id}>{choice.name}</option>)}
        </optgroup> : null;
      })}
    </select>
    {failed && <div role="alert" className="text-xs text-amber-300">Não foi possível carregar os destinos. Nenhum recebimento será registrado.
      <button type="button" onClick={() => setAttempt(v => v + 1)} className="block min-h-11 text-sm font-semibold text-blue-300">Tentar novamente</button>
    </div>}
    {!loading && !failed && !choices.length && <p role="status" className="text-xs text-amber-300">Nenhuma conta ou fonte ativa disponível.</p>}
  </fieldset>;
};
