import React, { useEffect, useRef, useState } from 'react';
import { Copy, ExternalLink, Link2, Unlink, Save, RefreshCw } from 'lucide-react';
import { paymentConfigService } from '../../../services/paymentConfig.service';
import { Modal, modalPrimaryActionClass } from '../../../components/ui/Modal';
import { SmartReveal } from '../../../components/ui/SmartReveal';

interface InfinitePayConfigProps {
  profileId: string;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}
type Status = 'loading' | 'error' | 'unconfigured' | 'disconnected' | 'configured';

export const InfinitePayConfig: React.FC<InfinitePayConfigProps> = ({ profileId, showToast }) => {
  const [status, setStatus] = useState<Status>('loading');
  const [savedHandle, setSavedHandle] = useState('');
  const [handle, setHandle] = useState('');
  const [dialog, setDialog] = useState<'manage' | 'disconnect' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const lock = useRef(false);
  const projectWebhookUrl = 'https://hzchchbxkhryextaymkn.supabase.co/functions/v1/infinitepay-webhook';
  useEffect(() => {
    let current = true;
    setStatus('loading'); setSavedHandle(''); setHandle(''); setError('');
    paymentConfigService.getInfinitePayConfig(profileId).then(config => {
      if (!current) return;
      const tag = String(config?.infinitepay_handle || '').trim();
      setSavedHandle(tag); setHandle(tag);
      setStatus(tag ? 'configured' : config ? 'disconnected' : 'unconfigured');
    }).catch(() => { if (current) setStatus('error'); });
    return () => { current = false; };
  }, [profileId, reload]);
  const close = () => { if (!lock.current) { setDialog(null); setError(''); } };
  const persist = async (disconnect: boolean) => {
    if (lock.current) return;
    const tag = handle.trim().replace(/^[@$]+/, '');
    if (!disconnect && !tag) { setError('Informe sua InfiniteTag.'); return; }
    lock.current = true; setBusy(true); setError('');
    try {
      if (disconnect) await paymentConfigService.disconnectInfinitePayConfig(profileId);
      else await paymentConfigService.saveInfinitePayConfig(profileId, tag);
      setSavedHandle(disconnect ? '' : tag); setHandle(disconnect ? '' : tag);
      setStatus(disconnect ? 'disconnected' : 'configured'); setDialog(null);
      showToast(disconnect ? 'Integração desativada para novas cobranças.' : 'Configuração da InfinitePay salva.', 'success');
    } catch {
      setError('Não foi possível confirmar a alteração. Confira sua conexão e tente novamente.');
    } finally { lock.current = false; setBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(projectWebhookUrl); showToast('Endereço de retorno copiado.', 'info'); }
    catch { showToast('Não foi possível copiar o endereço.', 'error'); }
  };
  const statusLabel = { loading:'Carregando', error:'Não verificado', unconfigured:'Não configurado', disconnected:'Desconectado', configured:'Configurado' }[status];
  const dotClass = status === 'configured' ? 'bg-emerald-400' : status === 'error' ? 'bg-rose-400' : 'bg-slate-500';
  return <div className="px-3.5 py-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <Link2 size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <SmartReveal title="InfinitePay (Checkout)" className="text-sm font-medium text-slate-100">Receba pagamentos por links de Pix ou cartão. A confirmação de pagamento continua sendo processada pelo sistema.</SmartReveal>
            <span role="status" className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
              <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
              {statusLabel}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-400">
            {savedHandle ? <span className="font-mono text-slate-300">${savedHandle}</span> : 'Links de cobrança por Pix ou cartão'}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {status === 'error' ? (
          <button type="button" onClick={()=>setReload(n=>n+1)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
            <RefreshCw size={13} /> Tentar novamente
          </button>
        ) : (
          <button type="button" disabled={status==='loading' || busy} onClick={()=>{setHandle(savedHandle);setError('');setDialog('manage');}}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50">
            {status==='configured'?'Gerenciar':'Configurar'}
          </button>
        )}
        {(status==='configured'||status==='unconfigured') && (
          <button type="button" disabled={busy} onClick={()=>{setError('');setDialog('disconnect');}}
            className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-rose-400 transition-colors hover:bg-rose-950/40 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 disabled:opacity-50">
            <Unlink size={13} aria-hidden="true" /> Desconectar
          </button>
        )}
      </div>
    </div>
    {dialog==='manage' && <Modal compact title="Gerenciar InfinitePay" busy={busy} onClose={close} footer={<button type="submit" form="infinitepay-config-form" disabled={busy} className={modalPrimaryActionClass}><Save size={16}/>{busy?'Salvando...':'Salvar configuração'}</button>}>
      <form id="infinitepay-config-form" className="space-y-3" onSubmit={event=>{event.preventDefault();void persist(false);}}>
        <label className="block text-xs font-semibold text-slate-300">Sua InfiniteTag<input value={handle} onChange={event=>setHandle(event.target.value)} disabled={busy} required maxLength={120} placeholder="sua_infinite_tag" className="mt-1 min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white"/></label>
        <a className="inline-flex items-center gap-1 text-xs text-blue-300" href="https://ajuda.infinitepay.io/pt-BR/articles/10766888-como-usar-o-checkout-integrado-da-infinitepay" target="_blank" rel="noopener noreferrer">Instruções da InfinitePay <ExternalLink size={12}/></a>
        <div className="rounded-xl border border-slate-800 p-3"><p className="text-xs text-slate-400">Endereço para confirmação automática</p><div className="mt-2 flex items-center gap-2"><span className="min-w-0 flex-1 break-all text-xs text-slate-300">{projectWebhookUrl}</span><button type="button" onClick={()=>void copy()} aria-label="Copiar endereço" className="min-h-11 rounded-lg border border-slate-700 px-3 text-slate-300"><Copy size={16}/></button></div></div>
        <p className="text-xs text-slate-400">A configuração salva não comprova a conexão com a instituição. Verifique o checkout antes de enviar cobranças.</p>
        {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
      </form>
    </Modal>}
    {dialog==='disconnect' && <Modal compact title="Desconectar InfinitePay?" busy={busy} onClose={close} footer={<button type="button" disabled={busy} onClick={()=>void persist(true)} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-rose-700 text-sm font-bold text-white disabled:opacity-50"><Unlink size={16}/>{busy?'Desconectando...':'Confirmar desconexão'}</button>}>
      <p className="text-sm text-slate-300">Novos links da InfinitePay ficarão desativados para este perfil. Cobranças já emitidas podem continuar válidas e seus pagamentos permanecem registrados. Você poderá configurar novamente a integração.</p>
      {error && <p role="alert" className="mt-3 text-xs text-rose-300">{error}</p>}
    </Modal>}
  </div>;
};
