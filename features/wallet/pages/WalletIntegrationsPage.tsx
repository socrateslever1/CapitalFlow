import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, ArrowLeft, Check, Copy, Eye, LockKeyhole, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { AppIcon } from '../../../components/icons/AppIcons';
import { Modal, modalPrimaryActionClass } from '../../../components/ui/Modal';
import { buildAssistantPrompt } from '../domain/assistantConnectionPrompt';
import { WalletPageFrame } from '../components/WalletPageFrame';
import {
  chatIntegrationService, connectorUrl, openApiUrl, toolLabel, SCOPE_LABEL,
  type IntegrationAuditEntry, type IntegrationPending, type IntegrationScope, type IntegrationToken,
} from '../../../services/chatIntegration.service';

const shortDate = (value: string | null) => value
  ? new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'nunca';
const field = 'mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-white';
const PENDING_STATUS: Record<IntegrationPending['status'], string> = {
  PENDING: 'Aguardando você', APPROVED: 'Aprovada', REJECTED: 'Recusada', EXPIRED: 'Vencida', FAILED: 'Não concluída',
};
const SCOPE_HELP: Record<IntegrationScope, string> = {
  read: 'Consultar Carteira, clientes, contratos, fontes de capital e extrato da sua conta.',
  write: 'Criar e editar despesas, receitas, dívidas, clientes, contratos e importar faturas.',
  money: 'Solicitar pagamentos, transferências e recebimentos com aprovação manual aqui no app.',
  money_direct: 'Executar pagamentos, transferências e recebimentos direto pelo chat, sem aprovação manual.',
  report_admin: 'Registrar erros e inconsistências detectadas para análise do administrador.',
};

export const WalletIntegrationsPage: React.FC<{ onNavigate: (path: string) => void }> = () => {
  const routerNavigate = useNavigate();
  const [tokens, setTokens] = useState<IntegrationToken[]>([]);
  const [pending, setPending] = useState<IntegrationPending[]>([]);
  const [audit, setAudit] = useState<IntegrationAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<IntegrationScope[]>(['read', 'write', 'money_direct', 'report_admin']);
  const [created, setCreated] = useState<{ secret: string; scopes: IntegrationScope[] } | null>(null);
  const [copied, setCopied] = useState('');
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [t, p, a] = await Promise.all([chatIntegrationService.listTokens(), chatIntegrationService.listPending(), chatIntegrationService.listAudit()]);
      setTokens(t); setPending(p); setAudit(a); setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível carregar.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  // Aprovações chegam de fora do app: atualiza sozinho enquanto a tela está visível.
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 15_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const run = async (action: () => Promise<void>, success: string) => {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await action(); setNotice(success); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível concluir.'); }
    finally { setBusy(false); }
  };

  const copy = async (key: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); window.setTimeout(() => setCopied(''), 2500); }
    catch { setError('Não consegui copiar automaticamente. Selecione o texto e copie.'); }
  };

  const toggleScope = (scope: IntegrationScope) => setScopes(current => {
    if (scope === 'read') return current;                       // consultar é sempre necessário
    const next = current.includes(scope) ? current.filter(item => item !== scope) : [...current, scope];
    if ((scope === 'money' || scope === 'money_direct') && next.includes(scope) && !next.includes('write')) {
      return [...next, 'write'];
    }
    return next;
  });

  const waiting = pending.filter(item => item.status === 'PENDING' && new Date(item.expires_at).getTime() > Date.now());
  const activeTokens = tokens.filter(token => !token.revoked_at && new Date(token.expires_at).getTime() > Date.now());

  const handleGoBack = () => {
    const idx = Number(window.history.state?.idx ?? 0);
    if (idx > 0) routerNavigate(-1);
    else routerNavigate('/');
  };

  return <WalletPageFrame title="Conectar assistentes de IA" loading={loading} error={error} notice={notice} noticeTone="info"
    description="Use Claude, ChatGPT, Gemini ou Muse na sua conta pessoal. A IA opera Carteira, clientes, contratos e faturas conforme as permissões abaixo, sem nunca alterar o programa."
    actions={
      <button type="button" onClick={handleGoBack}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
        <ArrowLeft size={14} aria-hidden="true" />
        <span>Voltar</span>
      </button>
    }>
    {waiting.length > 0 && <section aria-label="Aprovações pendentes" className="space-y-2 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4">
      <h3 className="text-sm font-bold text-amber-200">Aguardando a sua aprovação</h3>
      {waiting.map(item => <div key={item.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <p className="text-xs font-semibold text-slate-400">{toolLabel(item.tool)} · vale até {shortDate(item.expires_at)}</p>
        <p className="mt-1 text-sm text-white">{item.summary}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" disabled={busy} onClick={() => run(async () => { const r = await chatIntegrationService.decide(item.id, true); if (!r.ok) throw new Error(r.erro || 'Não foi possível concluir.'); }, 'Aprovada e registrada.')}
            className="min-h-11 rounded-xl bg-emerald-700 px-3 text-sm font-bold text-white disabled:opacity-50">Aprovar</button>
          <button type="button" disabled={busy} onClick={() => run(async () => { await chatIntegrationService.decide(item.id, false); }, 'Pedido recusado.')}
            className="min-h-11 rounded-xl border border-slate-600 px-3 text-sm font-semibold text-slate-200 disabled:opacity-50">Recusar</button>
        </div>
      </div>)}
    </section>}

    <section aria-label="Como funciona a conexão" className="rounded-2xl border border-blue-500/20 bg-blue-950/10 p-4">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-500/15 text-blue-300"><Sparkles size={19} /></div>
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-white">Controle total da sua conta pessoal, com trilha de auditoria</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">Cada conexão acessa apenas a sua conta pessoal e nunca altera o programa. Você escolhe se pagamentos exigem aprovação aqui ou rodam direto pelo chat, e a IA também pode reportar erros ao administrador.</p>
        </div>
      </div>
      <div className="mt-4 grid gap-3 border-t border-blue-500/15 pt-3 sm:grid-cols-3">
        <div className="flex gap-2"><Eye size={16} className="mt-0.5 shrink-0 text-cyan-300" /><p className="text-[11px] leading-relaxed text-slate-300"><strong className="text-white">Consulta</strong><br />Leitura da sua Carteira.</p></div>
        <div className="flex gap-2"><Activity size={16} className="mt-0.5 shrink-0 text-amber-300" /><p className="text-[11px] leading-relaxed text-slate-300"><strong className="text-white">Lançamentos</strong><br />Só quando você liberar.</p></div>
        <div className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-300" /><p className="text-[11px] leading-relaxed text-slate-300"><strong className="text-white">Dinheiro</strong><br />Aprovação no app.</p></div>
      </div>
    </section>

    <section aria-label="Links pessoais" className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <div className="flex items-center justify-between gap-2">
        <div><h3 className="flex items-center gap-2 text-sm font-bold text-white"><AppIcon name="ai" size={20} />Conexões ativas</h3><p className="mt-1 text-[11px] text-slate-500">{activeTokens.length} de 10 conexões em uso</p></div>
        <button type="button" disabled={activeTokens.length >= 10} onClick={() => { setName('Assistente financeiro'); setScopes(['read', 'write', 'money_direct', 'report_admin']); setCreating(true); }}
          className="min-h-11 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white disabled:opacity-50">Novo link</button>
      </div>
      {tokens.length === 0 ? <p className="rounded-xl border border-dashed border-slate-700 p-4 text-center text-xs text-slate-300">Você ainda não criou nenhum link.</p>
        : <ul className="space-y-2">{tokens.map(token => {
          const expired = new Date(token.expires_at).getTime() <= Date.now();
          const inactive = Boolean(token.revoked_at) || expired;
          return <li key={token.id} className={`rounded-xl border p-3 ${inactive ? 'border-slate-800 opacity-60' : 'border-slate-700'} bg-slate-950/60`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <strong className="block truncate text-sm text-white">{token.name}</strong>
                <span className="text-[11px] text-slate-400">{token.token_prefix}… · usado {shortDate(token.last_used_at)} · {token.revoked_at ? 'revogado' : expired ? 'expirado' : `vale até ${new Date(token.expires_at).toLocaleDateString('pt-BR')}`}</span>
              </div>
              {!inactive && (confirmRevoke === token.id
                ? <div className="flex gap-1.5"><button type="button" disabled={busy} onClick={() => { setConfirmRevoke(null); void run(() => chatIntegrationService.revokeToken(token.id), 'Link revogado.'); }}
                    className="min-h-11 rounded-lg bg-rose-600 px-3 text-xs font-bold text-white">Revogar</button>
                  <button type="button" onClick={() => setConfirmRevoke(null)} className="min-h-11 rounded-lg border border-slate-600 px-3 text-xs text-slate-200">Voltar</button></div>
                : <button type="button" aria-label={`Revogar ${token.name}`} onClick={() => setConfirmRevoke(token.id)}
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-700 text-slate-300"><Trash2 size={16} /></button>)}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">{token.scopes.map(scope => <span key={scope} className="rounded-md border border-slate-700 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">{SCOPE_LABEL[scope]}</span>)}</div>
          </li>;
        })}</ul>}
    </section>

    <section aria-label="Como conectar" className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900 p-4 text-xs leading-relaxed text-slate-300">
      <h3 className="text-sm font-bold text-white">Como conectar</h3>
      <p>Crie um link e copie as instruções prontas para a IA: elas já levam a chave e dizem o que fazer. Para conector do Claude ou do ChatGPT, use o endereço.</p>
      <p className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">A conexão opera somente dentro da sua conta pessoal (Carteira, clientes, contratos, faturas e comprovantes), registra cada ação na auditoria e nunca altera o programa.</p>
      <details className="rounded-lg border border-slate-800 bg-slate-950/40 p-2.5">
        <summary className="cursor-pointer font-semibold text-slate-100">Passo a passo e GPT personalizado</summary>
        <div className="mt-2 space-y-2">
          <p><strong className="text-slate-100">Claude:</strong> Configurações, Conectores, conector personalizado, colar o endereço.</p>
          <p><strong className="text-slate-100">ChatGPT:</strong> Configurações, recursos de desenvolvedor, novo conector, colar o endereço e escolher sem autenticação.</p>
          <p><strong className="text-slate-100">GPT personalizado:</strong> em Ações, importe o esquema abaixo e use chave do tipo Bearer com o código que começa com cfk_.</p>
          <div className="flex items-center gap-2"><code className="min-w-0 flex-1 truncate rounded-lg bg-slate-950 px-2 py-2 text-[11px] text-slate-200">{openApiUrl()}</code>
            <button type="button" onClick={() => void copy('openapi', openApiUrl())} className="flex min-h-11 items-center gap-1 rounded-lg border border-slate-600 px-3 text-xs font-semibold text-slate-100">
              {copied === 'openapi' ? <Check size={14} /> : <Copy size={14} />}{copied === 'openapi' ? 'Copiado' : 'Copiar'}</button></div>
        </div>
      </details>
    </section>

    {audit.length > 0 && <section aria-label="Atividade recente" className="space-y-1.5 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <h3 className="text-sm font-bold text-white">Atividade recente</h3>
      <ul className="space-y-1">{audit.map(entry => <li key={entry.id} className="flex items-center justify-between gap-2 text-xs">
        <span className={entry.ok ? 'text-slate-200' : 'text-rose-300'}>{toolLabel(entry.tool)}{entry.ok ? '' : ' (recusada)'}</span>
        <span className="shrink-0 text-slate-400">{shortDate(entry.created_at)}</span></li>)}</ul>
    </section>}

    {creating && !created && <Modal compact onClose={() => setCreating(false)} title="Novo link" subtitle="Um por assistente ou aparelho" busy={busy}
      footer={<button type="submit" form="integration-token-form" disabled={busy || !name.trim()} className={modalPrimaryActionClass}><Check size={16} />{busy ? 'Criando...' : 'Criar link'}</button>}>
      <form id="integration-token-form" className="space-y-3" onSubmit={event => {
        event.preventDefault();
        void run(async () => { const result = await chatIntegrationService.createToken(name.trim(), scopes); setCreated({ secret: result.secret, scopes }); setCreating(false); }, 'Link criado.');
      }}>
        <label className="block text-xs font-semibold text-slate-300">Nome
          <input required maxLength={80} className={field} value={name} onChange={event => setName(event.target.value)} placeholder="Ex.: Claude no celular" /></label>
        <fieldset className="space-y-1.5"><legend className="text-xs font-semibold text-slate-300">Permissões desta conexão</legend>
          {(['read', 'write', 'money_direct', 'money', 'report_admin'] as IntegrationScope[]).map(scope => <label key={scope} className={`flex min-h-12 items-start gap-3 rounded-xl border px-3 py-2 text-sm ${scopes.includes(scope) ? 'border-blue-500/60 bg-blue-500/10 text-white' : 'border-slate-700 text-slate-300'}`}>
            <input type="checkbox" className="mt-1 accent-blue-500" checked={scopes.includes(scope)} disabled={scope === 'read'} onChange={() => toggleScope(scope)} /><span><strong className="block text-xs">{SCOPE_LABEL[scope]}</strong><span className="text-[11px] text-slate-400">{SCOPE_HELP[scope]}</span></span></label>)}
        </fieldset>
        <p className="flex items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-emerald-950/15 p-2.5 text-[11px] leading-relaxed text-emerald-200"><LockKeyhole size={14} className="shrink-0" /> A IA atua apenas dentro da sua conta pessoal, com auditoria completa, e nunca altera o programa.</p>
      </form>
    </Modal>}

    {created && <Modal compact onClose={() => setCreated(null)} title="Link criado" subtitle="Ele aparece só desta vez" footerMode="custom"
      footer={<button type="button" onClick={() => setCreated(null)} className={modalPrimaryActionClass}>Já copiei, fechar</button>}>
      <div className="space-y-3 text-xs text-slate-300">
        <p>Copie as instruções e cole na conversa com a IA. Elas já levam o endereço com a sua chave e explicam o que a IA deve fazer. Depois que fechar esta janela, não será possível ver a chave de novo; se perder, revogue e crie outro link.</p>
        <button type="button" onClick={() => void copy('prompt', buildAssistantPrompt({ connectorUrl: connectorUrl(created.secret), permissions: created.scopes.map(scope => SCOPE_LABEL[scope]) }))}
          className="flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 text-sm font-bold text-white">
          {copied === 'prompt' ? <Check size={16} /> : <Copy size={16} />}{copied === 'prompt' ? 'Instruções copiadas' : 'Copiar instruções para a IA'}</button>
        <p className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-2.5 text-[11px] leading-relaxed text-amber-100">As instruções contêm a sua chave. Cole só em assistentes de confiança e nunca em lugar público. Conversas comuns do ChatGPT e do Gemini não conseguem chamar o endereço sozinhas; use o conector (Claude, ChatGPT com conectores) ou um GPT personalizado.</p>
        <details className="rounded-lg border border-slate-800 bg-slate-950/40 p-2.5">
          <summary className="cursor-pointer font-semibold text-slate-100">Copiar só o endereço ou só a chave</summary>
          <div className="mt-2 space-y-3">
            <div><span className="font-semibold text-slate-100">Endereço do conector</span>
              <code className="mt-1 block break-all rounded-lg bg-slate-950 p-2 text-[11px] text-emerald-200">{connectorUrl(created.secret)}</code>
              <button type="button" onClick={() => void copy('url', connectorUrl(created.secret))} className="mt-2 flex min-h-11 w-full items-center justify-center gap-1 rounded-xl border border-slate-600 text-sm font-semibold text-slate-100">
                {copied === 'url' ? <Check size={15} /> : <Copy size={15} />}{copied === 'url' ? 'Copiado' : 'Copiar endereço'}</button></div>
            <div><span className="font-semibold text-slate-100">Só a chave (para GPT personalizado)</span>
              <code className="mt-1 block break-all rounded-lg bg-slate-950 p-2 text-[11px] text-slate-200">{created.secret}</code>
              <button type="button" onClick={() => void copy('secret', created.secret)} className="mt-2 flex min-h-11 w-full items-center justify-center gap-1 rounded-xl border border-slate-600 text-sm font-semibold text-slate-100">
                {copied === 'secret' ? <Check size={15} /> : <Copy size={15} />}{copied === 'secret' ? 'Copiado' : 'Copiar chave'}</button></div>
          </div>
        </details>
      </div>
    </Modal>}
  </WalletPageFrame>;
};
