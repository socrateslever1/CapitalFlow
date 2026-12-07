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
  const statusLabel = { loading:'Carregando', error:'Não verificado', unconfigured:'Sem configuração própria', disconnected:'Desconectado', configured:'Configurado' }[status];
  return <section className="space-y-3 rounded-2xl border border-emerald-700/60 bg-emerald-950/15 p-4">
    <div className="flex items-center gap-3">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300"><Link2 size={24} aria-hidden="true"/></div>
      <div className="min-w-0 flex-1"><SmartReveal title="InfinitePay (Checkout)" className="text-base font-bold text-white">Receba pagamentos por links de Pix ou cartão. A confirmação de pagamento continua sendo processada pelo sistema.</SmartReveal></div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
      <span className="min-w-0 break-all text-sm font-semibold text-slate-200">{savedHandle ? '$'+savedHandle : 'InfiniteTag'}</span>
      <span role="status" className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${status==='configured'?'border-emerald-700 bg-emerald-950 text-emerald-300':'border-slate-700 text-slate-300'}`}>{statusLabel}</span>
    </div>
    {status === 'error' ? <button type="button" onClick={()=>setReload(n=>n+1)} className={modalPrimaryActionClass}><RefreshCw size={16}/> Tentar novamente</button> :
      <button type="button" disabled={status==='loading' || busy} onClick={()=>{setHandle(savedHandle);setError('');setDialog('manage');}}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-blue-500/50 bg-blue-950/30 text-sm font-semibold text-blue-100 hover:bg-blue-950 focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50"><ExternalLink size={17}/>{status==='configured'?'Gerenciar integração':'Configurar integração'}</button>}
    {(status==='configured'||status==='unconfigured') && <button type="button" disabled={busy} onClick={()=>{setError('');setDialog('disconnect');}} className="flex min-h-11 w-full items-center justify-center gap-2 border-t border-slate-800 pt-2 text-sm font-semibold text-rose-300 hover:text-rose-200 focus-visible:ring-2 focus-visible:ring-rose-400"><Unlink size={16}/> Desconectar integração</button>}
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
  </section>;
};
