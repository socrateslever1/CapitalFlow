import React from 'react';
import { Blocks, Check, LoaderCircle, LockKeyhole, Plus, Trash2 } from 'lucide-react';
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

export const ModuleStorePage: React.FC<ModuleStorePageProps> = ({ installed, loading, pendingKeys, walletAvailability, error, onInstall, onUninstall, onError, onSuccess, onRefresh }) => {
  const toggle = async (key: ModuleKey, isInstalled: boolean) => {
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

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-6" aria-labelledby="module-store-title">
      <header className="mb-6 flex items-start gap-3 border-b border-slate-800 pb-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-300"><Blocks size={21} aria-hidden="true" /></span>
        <div>
          <h1 id="module-store-title" className="text-xl font-semibold text-white">Loja de módulos</h1>
          <p className="mt-1 text-sm text-slate-400">Ative recursos do CapitalFlow. Seus dados continuam guardados se você desinstalar um módulo.</p>
        </div>
      </header>
      {error && <p role="alert" className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{error}</p>}
      {loading ? <p role="status" className="py-8 text-sm text-slate-400">Carregando módulos…</p> : (
        <section aria-label="Módulos disponíveis" className="divide-y divide-slate-800 border-y border-slate-800">
          {MODULE_REGISTRY.map(module => {
            const isInstalled = installed.has(module.key);
            const pending = pendingKeys.has(module.key);
            const walletBlocked = module.key === 'wallet' && !isInstalled && walletAvailability !== 'available';
            return <article key={module.key} className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-blue-300"><AppIcon name={module.icon} size={19} /></span>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold text-slate-100">{module.label}</h2>
                <p className="mt-1 text-sm text-slate-400">{module.description}</p>
                {module.key === 'wallet' && walletAvailability === 'denied' && <p className="mt-1 text-xs text-rose-300">Acesso não liberado pelo administrador.</p>}
              </div>
              <button type="button" disabled={pending || (walletBlocked && walletAvailability === 'denied')} onClick={() => walletBlocked ? onRefresh() : void toggle(module.key, isInstalled)} aria-label={walletBlocked ? `${walletAvailability === 'denied' ? 'Acesso não liberado' : 'Verificar acesso'}: ${module.label}` : `${isInstalled ? 'Desinstalar' : 'Instalar'} ${module.label}`} className={walletBlocked ? 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 text-sm font-medium text-slate-400 disabled:opacity-60' : isInstalled ? 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 text-sm font-medium text-slate-200 hover:border-rose-400/50 hover:text-rose-200 disabled:opacity-60' : 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60'}>
                {pending ? <LoaderCircle size={16} className="animate-spin" /> : walletBlocked ? <LockKeyhole size={15} /> : isInstalled ? <Trash2 size={15} /> : <Plus size={16} />}
                {loading ? 'Carregando…' : pending ? 'Salvando…' : walletBlocked ? walletAvailability === 'denied' ? 'Acesso não liberado' : 'Verificar acesso' : isInstalled ? 'Desinstalar' : 'Instalar'}
              </button>
            </article>;
          })}
        </section>
      )}
      <section className="mt-7 border-t border-slate-800 pt-5" aria-labelledby="module-store-next-title">
        <h2 id="module-store-next-title" className="text-sm font-semibold text-slate-200">Próximos módulos</h2>
        <article className="mt-3 flex items-center gap-3 py-3 text-slate-400">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900"><LockKeyhole size={17} /></span>
          <div className="flex-1"><h3 className="text-sm font-medium text-slate-300">SimpleCapital</h3><p className="mt-0.5 text-xs">Em preparação</p></div>
          <span className="inline-flex items-center gap-1.5 text-xs"><Check size={14} />Ainda não disponível</span>
        </article>
      </section>
    </main>
  );
};
