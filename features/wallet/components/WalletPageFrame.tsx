import React from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { PageHeader } from '../../../components/ui/PageHeader';
import { AppIcon, type AppIconName } from '../../../components/icons/AppIcons';

const walletHeaderIcons: Readonly<Partial<Record<string, AppIconName>>> = { Receitas: 'income', Cobranças: 'pix', 'Relatório da Carteira': 'reports', 'Notificações bancárias': 'bell', 'Conexões com IA': 'ai' };

/**
 * Sub-seção (com onBack: Notificações, Relatório, Conexões): cabeçalho
 * enxuto único — voltar integrado na mesma linha do título, alvo de
 * 48px, sem ícone decorativo nem botão solto em linha própria. O
 * WalletModule esconde a pilha Minha Carteira + abas + saldos no
 * mobile nessas rotas, então o conteúdo começa logo abaixo daqui.
 */
export const WalletPageFrame: React.FC<{
  title?: string; description?: string; error?: string; notice?: string; noticeTone?: 'info' | 'error'; loading?: boolean;
  onRefresh?: () => void; onBack?: () => void; actions?: React.ReactNode; children: React.ReactNode;
}> = ({ title, description, error, notice, noticeTone = 'error', loading, onBack, actions, children }) => (
  <section className={`w-full min-w-0 space-y-3 sm:space-y-5 ${onBack ? 'pb-10 lg:pb-10' : 'pb-24 lg:pb-10'}`}>
    {title && onBack ? <header className="flex min-w-0 items-center gap-3">
      <button type="button" onClick={onBack} aria-label="Voltar" title="Voltar"
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-slate-700/80 bg-slate-900 text-slate-100 shadow-sm transition-colors hover:border-blue-500/60 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 active:scale-95">
        <ArrowLeft size={20} aria-hidden="true"/>
      </button>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-xl font-bold leading-tight tracking-tight text-white">{title}</h1>
        {description && <p className="mt-0.5 text-[13px] leading-snug text-slate-400">{description}</p>}
      </div>
      {actions && <div className="shrink-0">{actions}</div>}
    </header> : title ? <PageHeader icon={<AppIcon name={walletHeaderIcons[title] || 'wallet'} size={28} />} iconClassName="border-slate-700/70 bg-slate-900 shadow-black/30" title={title} subtitle={description} actions={actions} /> : (description || actions) && <div className="flex flex-wrap items-center justify-between gap-2">{description && <p className="page-header-subtitle text-slate-400">{description}</p>}{actions}</div>}
    {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-700/40 bg-rose-950/20 p-4 text-xs text-rose-200">
      <AlertTriangle size={16} className="shrink-0"/>{error}
    </div>}
    {notice && (noticeTone === 'info' ? (
      <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 text-xs text-emerald-200">
        <CheckCircle2 size={16} className="shrink-0 text-emerald-400"/>{notice}
      </div>
    ) : (
      <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-700/40 bg-rose-950/20 p-4 text-xs text-rose-200">
        <AlertTriangle size={16} className="shrink-0"/>{notice}
      </div>
    ))}
    {loading ? <div role="status" aria-label="Carregando carteira" className="grid animate-pulse gap-4 motion-reduce:animate-none lg:grid-cols-2">
      <div className="h-56 rounded-2xl bg-slate-900"/><div className="h-56 rounded-2xl bg-slate-900"/>
    </div> : children}
  </section>
);
