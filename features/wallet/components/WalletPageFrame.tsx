import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { PageHeader } from '../../../components/ui/PageHeader';
import { AppIcon, type AppIconName } from '../../../components/icons/AppIcons';

const walletHeaderIcons: Readonly<Partial<Record<string, AppIconName>>> = { Receitas: 'income', Cobranças: 'pix', 'Relatório da Carteira': 'reports', 'Notificações bancárias': 'bell', 'Conexões com IA': 'ai' };

export const WalletPageFrame: React.FC<{
  title?: string; description?: string; error?: string; notice?: string; noticeTone?: 'info' | 'error'; loading?: boolean;
  onRefresh?: () => void; actions?: React.ReactNode; children: React.ReactNode;
}> = ({ title, description, error, notice, noticeTone = 'error', loading, actions, children }) => (
  <section className="w-full min-w-0 space-y-4 pb-24 sm:space-y-5 lg:pb-10">
    {title ? <PageHeader icon={<AppIcon name={walletHeaderIcons[title] || 'wallet'} size={28} />} iconClassName="border-slate-700/70 bg-slate-900 shadow-black/30" title={title} subtitle={description} actions={actions} /> : (description || actions) && <div className="flex flex-wrap items-center justify-between gap-2">{description && <p className="page-header-subtitle text-slate-400">{description}</p>}{actions}</div>}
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
