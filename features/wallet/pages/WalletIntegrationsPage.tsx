import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Copy, Eye, EyeOff, History, Link2, LockKeyhole, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Modal, modalPrimaryActionClass, ModalDisabledReason } from '../../../components/ui/Modal';
import { buildAssistantPrompt, buildGeminiInstructions } from '../domain/assistantConnectionPrompt';
import { WalletPageFrame } from '../components/WalletPageFrame';
import { GeminiConnectionSection } from '../components/GeminiConnectionSection';
import { GEMINI_CONNECTOR_ENABLED } from '../../../src/constants/featureFlags';
import {
  chatIntegrationService, cleanConnectorUrl, oauthConnectorUrl, openApiUrl, toolLabel, SCOPE_LABEL,
  type IntegrationAuditEntry, type IntegrationPending, type IntegrationScope, type IntegrationToken,
} from '../../../services/chatIntegration.service';
import { resolveIntegrationAuditConnectionName, resolveIntegrationLastUsedAt, resolveLatestIntegrationCall } from '../domain/integrationActivity';
import { serverErrorMessage } from '../../../i18n';

const shortDate = (value: string | null) => value
  ? new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'nunca';
const field = 'mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-white';
const SCOPE_SHORT: Record<IntegrationScope, string> = {
  read: 'Consulta',
  write: 'Lançamentos',
  money: 'Com aprovação',
  money_direct: 'Dinheiro direto',
  report_admin: 'Reportar erros',
};
const SCOPE_HELP: Record<IntegrationScope, string> = {
  read: 'Carteira, clientes, contratos e fontes.',
  write: 'Criar e editar registros e faturas.',
  money: 'Pagar, transferir e receber com aprovação no app.',
  money_direct: 'Pagar, transferir e receber sem aprovação no app.',
  report_admin: 'Enviar ocorrências ao administrador.',
};
const actionClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50';
const disclosureClass = 'flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 [&::-webkit-details-marker]:hidden';

export const WalletIntegrationsPage: React.FC<{ onNavigate: (path: string) => void; onBack?: () => void }> = ({ onNavigate, onBack }) => {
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
  const [scopes, setScopes] = useState<IntegrationScope[]>(['read', 'write', 'money', 'report_admin']);
  const [created, setCreated] = useState<{ secret: string; scopes: IntegrationScope[]; warning?: string } | null>(null);
  const [copied, setCopied] = useState('');
  const [showManualPrompt, setShowManualPrompt] = useState(false);
  const [manualGemini, setManualGemini] = useState('');
  const copyTimer = useRef<number | undefined>(undefined);
  const copyAttempt = useRef(0);
  useEffect(() => () => { copyAttempt.current++; window.clearTimeout(copyTimer.current); }, []);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);
  const [confirmRotate, setConfirmRotate] = useState<string | null>(null);
  const [showSecret, setShowSecret] = useState(false);

  const load = useCallback(async () => {
    try {
      const [t, p, a] = await Promise.all([chatIntegrationService.listTokens(), chatIntegrationService.listPending(), chatIntegrationService.listAudit(100)]);
      setTokens(t); setPending(p); setAudit(a); setError('');
    } catch (cause) { setError(serverErrorMessage(cause, 'Não foi possível carregar.')); }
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
    catch (cause) { setError(serverErrorMessage(cause, 'Não foi possível concluir.')); }
    finally { setBusy(false); }
  };

  const copy = async (key: string, text: string) => {
    const attempt = ++copyAttempt.current;
    window.clearTimeout(copyTimer.current);
    try {
      await navigator.clipboard.writeText(text);
      if (attempt !== copyAttempt.current) return;
      setCopied(key);
      if (key === 'instructions') setShowManualPrompt(false);
      if (key === 'gemini-instructions') setManualGemini('');
      copyTimer.current = window.setTimeout(() => setCopied(''), 2500);
    } catch {
      if (attempt !== copyAttempt.current) return;
      if (key === 'instructions') setShowManualPrompt(true);
      else if (key === 'secret') { setShowSecret(true); setError('Não foi possível copiar a chave. Ela foi revelada abaixo: selecione e copie.'); }
      else if (key === 'gemini-instructions') setManualGemini(key);
      else setError('Não foi possível copiar. Selecione o endereço e copie.');
    }
  };
  const closeCreated = () => {
    copyAttempt.current++;
    window.clearTimeout(copyTimer.current);
    setCreated(null);
    setCopied('');
    setShowManualPrompt(false);
    setShowSecret(false);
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
  const visibleTokens = tokens.filter(token => !token.revoked_at);
  const auditForToken = (tokenId: string) => audit.filter(entry => entry.token_id === tokenId);

  const handleGoBack = () => {
    if (onBack) { onBack(); return; }
    const idx = Number(window.history.state?.idx ?? 0);
    if (idx > 0) routerNavigate(-1);
    else onNavigate('visao-geral');
  };

  return <div className="min-w-0 space-y-3">
    <WalletPageFrame title="Conexões com IA" loading={loading} error={error} notice={notice} noticeTone="info" onBack={handleGoBack}>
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

    <section aria-label="Links pessoais" className="min-w-0 rounded-xl border border-slate-800 bg-slate-900 px-3 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><Link2 size={18} className="shrink-0 text-blue-400" aria-hidden="true" />Conexões ativas</h3>
          <p className="mt-1 text-xs tabular-nums text-slate-400">{activeTokens.length} de 10 em uso</p>
        </div>
        <button type="button" disabled={busy || activeTokens.length >= 10} onClick={() => { setName('Assistente financeiro'); setScopes(['read', 'write', 'money', 'report_admin']); setCreating(true); }}
          className={`${actionClass} shrink-0 bg-blue-600 text-white hover:bg-blue-500`}><Plus size={17} aria-hidden="true" />Nova conexão</button>
      </div>
      {visibleTokens.length === 0 ? <div className="border-t border-slate-800 py-6 text-center">
        <p className="text-sm font-medium text-slate-200">Nenhuma conexão</p>
        <p className="mt-1 text-xs text-slate-400">Crie uma conexão e copie as instruções (sem chave) e a chave, separados.</p>
      </div>
        : <ul className="divide-y divide-slate-800 border-t border-slate-800">{visibleTokens.map(token => {
          const expired = new Date(token.expires_at).getTime() <= Date.now();
          const inactive = Boolean(token.revoked_at) || expired;
          return <li key={token.id} className="min-w-0 py-3.5">
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-blue-500/10 text-blue-400"><Link2 size={19} aria-hidden="true" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <strong className="break-words text-sm font-semibold text-white">{token.name}</strong>
                  <span className={`inline-flex items-center gap-1 text-xs font-medium ${inactive ? 'text-slate-400' : 'text-emerald-400'}`}><span className="size-1.5 rounded-full bg-current" aria-hidden="true" />{expired ? 'Expirada' : 'Ativa'}</span>
                </div>
                <p className="mt-1 text-xs leading-snug text-slate-400">Último uso: {shortDate(resolveIntegrationLastUsedAt(token, auditForToken(token.id)))}</p>
                {(() => { const lastCall = resolveLatestIntegrationCall(auditForToken(token.id)); return <p className="text-xs leading-snug text-slate-400">Última chamada: {lastCall ? <span className={lastCall.ok ? 'text-slate-300' : 'text-rose-300'}>{toolLabel(lastCall.tool)} · {lastCall.ok ? 'ok' : 'recusada'} · {shortDate(lastCall.created_at)}</span> : 'nenhuma registrada'}</p>; })()}
                <p className="text-xs text-slate-400">{expired ? 'Expirou em' : 'Válida até'} {new Date(token.expires_at).toLocaleDateString('pt-BR')}</p>
              </div>
              {!inactive && <button type="button" disabled={busy} aria-label={`Trocar chave de ${token.name}`} title="Trocar chave" onClick={() => { setConfirmRevoke(null); setConfirmRotate(token.id); }}
                className="grid size-11 shrink-0 place-items-center rounded-lg border border-slate-700 text-slate-400 transition-colors hover:border-blue-500/60 hover:text-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50"><RefreshCw size={17} aria-hidden="true" /></button>}
              {!inactive && <button type="button" disabled={busy} aria-label={`Revogar ${token.name}`} title="Revogar conexão" onClick={() => { setConfirmRotate(null); setConfirmRevoke(token.id); }}
                className="grid size-11 shrink-0 place-items-center rounded-lg border border-slate-700 text-slate-400 transition-colors hover:border-rose-500/60 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50"><Trash2 size={17} aria-hidden="true" /></button>}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-2 gap-y-1.5" aria-label="Permissões">{token.scopes.map(scope => <span key={scope} title={SCOPE_LABEL[scope]} className={`rounded-md px-2 py-1 text-xs font-medium ${scope === 'money_direct' ? 'bg-amber-500/10 text-amber-200' : 'bg-slate-800 text-slate-300'}`}>{SCOPE_SHORT[scope]}</span>)}</div>
            {confirmRotate === token.id && !inactive && <div className="mt-3 space-y-2 rounded-lg border border-blue-500/20 bg-blue-950/20 p-3">
              <p className="text-xs leading-relaxed text-blue-100">Trocar a chave desta conexão? Uma chave nova nasce com o mesmo nome e permissões e a atual para de funcionar na hora. Você vai precisar colar a chave nova no campo de autenticação da IA.</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setConfirmRotate(null)} className={`${actionClass} border border-slate-700 text-slate-200`}>Cancelar</button>
                <button type="button" disabled={busy} onClick={() => { setConfirmRotate(null); void run(async () => { const result = await chatIntegrationService.rotateToken(token); setCreated({ secret: result.secret, scopes: token.scopes, warning: result.warning }); }, 'Chave nova gerada. Guarde a chave exibida.'); }} className={`${actionClass} bg-blue-600 text-white`}>Trocar chave</button>
              </div>
            </div>}
            {confirmRevoke === token.id && !inactive && <div className="mt-3 space-y-2 rounded-lg border border-rose-500/20 bg-rose-950/20 p-3">
              <p className="text-xs text-rose-200">Revogar o acesso desta IA?</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setConfirmRevoke(null)} className={`${actionClass} border border-slate-700 text-slate-200`}>Cancelar</button>
                <button type="button" disabled={busy} onClick={() => { setConfirmRevoke(null); void run(() => chatIntegrationService.revokeToken(token.id), 'Conexão revogada.'); }} className={`${actionClass} bg-rose-700 text-white`}>Revogar</button>
              </div>
            </div>}
          </li>;
        })}</ul>}
    </section>

    <GeminiConnectionSection enabled={GEMINI_CONNECTOR_ENABLED} address={oauthConnectorUrl()}
      instructions={buildGeminiInstructions()}
      copied={copied} manualCopy={manualGemini} onCopy={(key, text) => void copy(key, text)} />

    <p className="flex items-center gap-2 px-1 text-xs text-slate-400"><LockKeyhole size={14} className="shrink-0 text-emerald-400" aria-hidden="true" />Acesso limitado à sua conta, com auditoria.</p>

    <section className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900 px-4">
      <details className="group">
        <summary className={disclosureClass}><span className="flex items-center gap-2"><Link2 size={17} className="text-slate-400" aria-hidden="true" />Ajuda para conectar</span><ChevronDown size={16} className="text-slate-400 group-open:rotate-180" aria-hidden="true" /></summary>
        <div className="space-y-2 pb-4 text-xs leading-relaxed text-slate-300">
          <p>Crie uma conexão, copie as instruções (sem chave) e cole na sua IA. A chave vai separada, só no campo de autenticação da tela de conexão.</p>
          <p>Claude e ChatGPT: use o endereço limpo das instruções em Conectores e cole a chave só no campo de autenticação/Bearer. GPT personalizado: importe o esquema e informe a chave no campo de autenticação. Nunca cole a chave no chat: ela fica exposta no histórico da conversa.</p>
          <p>Gemini (Apps personalizados): adicione o endereço abaixo, sem chave. Ele abre a autorização do CapitalFlow; cole a chave na página de consentimento e confirme as permissões.</p>
          <div className="flex min-w-0 flex-wrap items-center gap-2"><code className="min-w-0 flex-1 select-all break-all text-xs text-slate-300">{oauthConnectorUrl()}</code>
            <button type="button" onClick={() => void copy('oauth', oauthConnectorUrl())} className={`${actionClass} border border-slate-700 text-slate-200`}><Copy size={14} aria-hidden="true" />{copied === 'oauth' ? 'Copiado' : 'Copiar para o Gemini'}</button>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2"><code className="min-w-0 flex-1 select-all break-all text-xs text-slate-300">{openApiUrl()}</code>
            <button type="button" onClick={() => void copy('openapi', openApiUrl())} className={`${actionClass} border border-slate-700 text-slate-200`}><Copy size={14} aria-hidden="true" />{copied === 'openapi' ? 'Copiado' : 'Copiar esquema'}</button>
          </div>
        </div>
      </details>
      {audit.length > 0 && <details className="group">
        <summary className={disclosureClass}><span className="flex items-center gap-2"><History size={17} className="text-slate-400" aria-hidden="true" />Atividade recente</span><ChevronDown size={16} className="text-slate-400 group-open:rotate-180" aria-hidden="true" /></summary>
        <ul className="divide-y divide-slate-800 pb-3">{audit.map(entry => <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
          <span className={entry.ok ? 'text-slate-200' : 'text-rose-300'}>{resolveIntegrationAuditConnectionName(entry, tokens)} · {toolLabel(entry.tool)}{entry.ok ? '' : ' (recusada)'}</span>
          <span className="text-slate-400">{shortDate(entry.created_at)}</span></li>)}</ul>
      </details>}
    </section>

    {creating && !created && <Modal compact onClose={() => setCreating(false)} title="Nova conexão" busy={busy}
      footerMode="custom" footer={<div className="grid w-full gap-2"><ModalDisabledReason reason={!name.trim() ? 'Informe um nome para a conexão para gerar a chave.' : null} /><button type="submit" form="integration-token-form" disabled={busy || !name.trim()} className={modalPrimaryActionClass}><Check size={16} />{busy ? 'Criando...' : 'Gerar chave'}</button></div>}>
      <form id="integration-token-form" className="space-y-3" onSubmit={event => {
        event.preventDefault();
        void run(async () => { const result = await chatIntegrationService.createToken(name.trim(), scopes); setCreated({ secret: result.secret, scopes }); setCreating(false); }, 'Conexão criada.');
      }}>
        <label className="block text-xs font-semibold text-slate-300">Nome
          <input required maxLength={80} className={field} value={name} onChange={event => setName(event.target.value)} placeholder="Ex.: Claude no celular" /></label>
        <fieldset className="space-y-1.5"><legend className="text-xs font-semibold text-slate-300">Permissões desta conexão</legend>
          {(['read', 'write', 'money_direct', 'money', 'report_admin'] as IntegrationScope[]).map(scope => <label key={scope} className={`flex min-h-12 items-start gap-3 rounded-xl border px-3 py-2 text-sm ${scopes.includes(scope) ? 'border-blue-500/60 bg-blue-500/10 text-white' : 'border-slate-700 text-slate-300'}`}>
            <input type="checkbox" className="mt-1 accent-blue-500" checked={scopes.includes(scope)} disabled={scope === 'read'} onChange={() => toggleScope(scope)} /><span><strong className="block text-sm">{SCOPE_SHORT[scope]}</strong><span className="text-[11px] text-slate-400">{SCOPE_HELP[scope]}</span></span></label>)}
        </fieldset>
        {scopes.includes('money_direct') && <p role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-100"><strong>Dinheiro direto, sem aprovação:</strong> com esta permissão a IA paga, transfere e recebe sem você aprovar no app. Se a chave vazar, quem tiver a chave movimenta o seu dinheiro. Só marque se confiar totalmente nessa IA.</p>}
        <p className="flex items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-emerald-950/15 p-2.5 text-[11px] leading-relaxed text-emerald-200"><LockKeyhole size={14} className="shrink-0" /> Acesso apenas à sua conta. Revogável a qualquer momento.</p>
      </form>
    </Modal>}

    {created && <Modal compact onClose={closeCreated} title="Conexão criada" footerMode="custom"
      footer={<button type="button" onClick={closeCreated} className={modalPrimaryActionClass}>Fechar</button>}>
      <div data-connection-prompt className="space-y-3 text-sm text-slate-300">
        <p>Instruções e chave vão separados: as instruções podem ir no chat; a chave, nunca.</p>
        {created.warning && <p role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs leading-relaxed text-amber-100">{created.warning}</p>}
        <button type="button" onClick={() => void copy('instructions', buildAssistantPrompt({ connectorUrl: cleanConnectorUrl(), permissions: created.scopes.map(scope => SCOPE_LABEL[scope]) }))}
          className={`${actionClass} min-h-12 w-full bg-blue-600 text-white hover:bg-blue-500`}>
          {copied === 'instructions' ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}{copied === 'instructions' ? 'Instruções copiadas' : 'Copiar instruções (sem chave)'}</button>
        {showManualPrompt && <label className="block text-xs text-slate-300">Cópia automática indisponível. Selecione e copie:
          <textarea readOnly autoComplete="off" spellCheck={false} className="mt-2 min-h-40 w-full select-all rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-slate-200" value={buildAssistantPrompt({ connectorUrl: cleanConnectorUrl(), permissions: created.scopes.map(scope => SCOPE_LABEL[scope]) })} onFocus={event => event.currentTarget.select()} />
        </label>}
        <div className="space-y-2 rounded-xl border border-slate-700 bg-slate-950/60 p-3">
          <label className="block text-xs font-semibold text-slate-300" htmlFor="integration-secret">Chave da conexão (exibida uma única vez)
            <input id="integration-secret" readOnly autoComplete="off" spellCheck={false} type={showSecret ? 'text' : 'password'} value={created.secret}
              onFocus={event => event.currentTarget.select()} className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 font-mono text-xs text-slate-200" /></label>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setShowSecret(current => !current)} aria-pressed={showSecret} className={`${actionClass} border border-slate-700 text-slate-200`}>
              {showSecret ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}{showSecret ? 'Ocultar chave' : 'Revelar chave'}</button>
            <button type="button" onClick={() => void copy('secret', created.secret)} className={`${actionClass} border border-amber-500/50 text-amber-100`}>
              {copied === 'secret' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}{copied === 'secret' ? 'Chave copiada' : 'Copiar chave'}</button>
          </div>
          <p className="flex items-start gap-2 text-xs leading-relaxed text-amber-200"><LockKeyhole size={15} className="mt-0.5 shrink-0" aria-hidden="true" /><span className="min-w-0">Cole a chave só no campo de autenticação/Bearer da tela de conexão da IA. Nunca cole a chave em chat: ela fica exposta no histórico da conversa. Se perder ou vazar, use Trocar chave na lista.</span></p>
        </div>
        <details className="text-xs text-slate-400"><summary className="cursor-pointer text-slate-300">Compatibilidade</summary><p className="mt-2">Conversas comuns do ChatGPT não conseguem chamar o endereço sozinhas: use um conector ou GPT personalizado, com a chave no campo de autenticação. No Gemini, use Apps personalizados com o endereço da ajuda e cole a chave na página de consentimento.</p></details>
      </div>
    </Modal>}
    </WalletPageFrame>
  </div>;
};
