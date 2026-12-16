import React from 'react';
import { Blocks, LoaderCircle, LockKeyhole, RefreshCw } from 'lucide-react';
import { AppIcon } from '../../components/icons/AppIcons';
import { MODULE_REGISTRY, type ModuleKey, type ModulePreferenceKey, type WalletAvailability } from './moduleRegistry';

interface ModuleStorePageProps {
  installed: Set<ModulePreferenceKey>;
  loading: boolean;
  pendingKeys: Set<ModuleKey>;
  walletAvailability: WalletAvailability;
  error: string | null;
  onInstall: (key: ModuleKey) => Promise<void>;
  onUninstall: (key: ModuleKey) => Promise<void>;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
  onRefresh: () => void;
}

const actionBase = 'inline-flex min-h-11 min-w-0 touch-manipulation items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold leading-tight focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 disabled:opacity-60';

export const ModuleStorePage: React.FC<ModuleStorePageProps> = ({ installed, loading, pendingKeys, walletAvailability, error, onInstall, onUninstall, onError, onSuccess, onRefresh }) => {
  const toggle = async (key: ModuleKey, isInstalled: boolean) => {
    if (loading || pendingKeys.has(key)) return;
    try {
      if (isInstalled) {
        await onUninstall(key);
        onSuccess('Módulo desinstalado. Seus dados foram preservados.');
      } else {
        await onInstall(key);
        onSuccess('Módulo instalado e disponível no menu.');
      }
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Não foi possível atualizar o módulo. Tente novamente.');
    }
  };
  const installedCount = MODULE_REGISTRY.filter(module => installed.has(module.key)).length;
  const installedSummary = loading
    ? 'Atualizando…'
    : error && installed.size === 0
      ? 'Estado não verificado'
      : installedCount+' de '+MODULE_REGISTRY.length+' instalados';

  return (
    <section className="mx-auto w-full min-w-0 max-w-3xl px-1 py-2 sm:px-3 sm:py-4" aria-labelledby="module-store-title">
      <header className="mb-5">
        <div className="flex items-center gap-2.5">
          <Blocks size={22} className="shrink-0 text-blue-400" aria-hidden="true" />
          <h1 id="module-store-title" className="text-xl font-semibold tracking-tight text-white">Loja de módulos</h1>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">Personalize seus recursos. Desinstalar um módulo não apaga seus dados.</p>
      </header>

      {error && <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/30 px-3 py-2 text-sm text-rose-200">
        <span className="min-w-0 flex-1 break-words">{error}</span>
        <button type="button" disabled={loading} onClick={onRefresh} className={actionBase+' text-blue-300'}>Tentar novamente</button>
      </div>}

      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id="module-store-available" className="text-sm font-semibold text-slate-200">Seus módulos</h2>
        <span role="status" className="text-xs tabular-nums text-slate-400">{installedSummary}</span>
      </div>
      <section aria-labelledby="module-store-available" aria-busy={loading} className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/40 divide-y divide-slate-800">
        {MODULE_REGISTRY.map(module => {
          const isInstalled = installed.has(module.key);
          const pending = pendingKeys.has(module.key);
          const unverifiedOffline = Boolean(error) && !isInstalled && installed.size === 0;
          const walletBlocked = module.key === 'wallet' && !isInstalled && walletAvailability !== 'available';
          const denied = walletBlocked && walletAvailability === 'denied';
          const unknown = walletBlocked && !denied;
          const action = isInstalled ? 'Desinstalar' : 'Instalar';
          const label = unverifiedOffline ? 'Tentar novamente' : denied ? 'Indisponível' : unknown ? 'Verificar acesso' : action;
          return <article key={module.key} className="grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-1 px-3 py-3 sm:gap-x-4 sm:px-4 sm:py-4">
            <span aria-hidden="true" className="row-span-2 grid size-10 shrink-0 place-items-center rounded-lg bg-slate-800"><AppIcon name={module.icon} size={23}/></span>
            <div className="min-w-0 self-center">
              <h3 className="break-words text-sm font-semibold leading-snug text-slate-100">{module.label}</h3>
              <p className={'mt-0.5 text-xs '+(isInstalled ? 'text-emerald-300' : unverifiedOffline ? 'text-amber-300' : 'text-slate-400')}>{loading ? 'Consultando…' : isInstalled ? 'Instalado' : unverifiedOffline ? 'Sem conexão' : denied ? 'Restrito' : 'Disponível'}</p>
            </div>
            <button type="button" disabled={loading || pending || denied}
              onClick={() => (unverifiedOffline || walletBlocked) ? onRefresh() : void toggle(module.key, isInstalled)}
              aria-label={unverifiedOffline ? `Tentar novamente: ${module.label}` : walletBlocked ? `${denied ? 'Acesso não liberado' : 'Verificar acesso'}: ${module.label}` : `${action} ${module.label}`}
              className={actionBase+' self-center '+((unverifiedOffline || walletBlocked) ? 'text-slate-300' : isInstalled ? 'bg-slate-800 text-slate-200 active:bg-slate-700' : 'bg-blue-600 text-white active:bg-blue-700')}>
              {pending ? <LoaderCircle size={15} className="motion-safe:animate-spin" aria-hidden="true"/> : (unverifiedOffline || unknown) ? <RefreshCw size={14} aria-hidden="true"/> : denied ? <LockKeyhole size={14} aria-hidden="true"/> : null}
              {pending ? 'Salvando…' : label}
            </button>
            <p className="col-start-2 col-span-2 min-w-0 text-xs leading-relaxed text-slate-400">{module.description}
              {module.key === 'wallet' && walletAvailability === 'denied' && <span className="mt-1 block text-rose-300">Acesso não liberado pelo administrador.</span>}
            </p>
          </article>;
        })}
      </section>

      <section className="mt-6" aria-labelledby="module-store-next-title">
        <h2 id="module-store-next-title" className="mb-2 text-sm font-semibold text-slate-200">Em breve</h2>
        <article className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-800 px-3 py-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-slate-800 text-slate-400"><LockKeyhole size={18} aria-hidden="true"/></span>
          <div className="min-w-0 flex-1"><h3 className="text-sm font-medium text-slate-200">SimpleCapital</h3><p className="mt-0.5 text-xs text-slate-400">Em preparação</p></div>
        </article>
      </section>
    </section>
  );
};
