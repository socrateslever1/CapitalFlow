import React from 'react';
import { SystemBackButton } from '../../../components/ui/SystemBackButton';
import { useWalletAccess } from '../../wallet/hooks/useWalletAccess';

const Connections = React.lazy(() => import('../../wallet/pages/WalletIntegrationsPage').then(module => ({ default: module.WalletIntegrationsPage })));

export function ProfileChatConnections({ userId, onBack }: { userId: string; onBack: () => void }) {
  const access = useWalletAccess();
  if (access.status === 'active' && access.userId === userId) {
    return <React.Suspense fallback={<div role="status" className="p-4 text-sm text-slate-300">Carregando conexões…</div>}>
      <Connections onNavigate={onBack} onBack={onBack} />
    </React.Suspense>;
  }
  return <section className="space-y-3">
    <div className="flex justify-start empty:hidden"><SystemBackButton onClick={onBack} /></div>
    <h2 className="text-lg font-semibold text-white">Conexões com IA</h2>
    <p role={access.status === 'error' ? 'alert' : 'status'} className="text-sm text-slate-300">
      {access.status === 'loading' ? 'Verificando acesso…' : access.status === 'error' ? access.message : 'Acesso às integrações indisponível para esta conta.'}
    </p>
    {access.status === 'error' && <button type="button" onClick={access.retry} className="min-h-11 rounded-lg bg-blue-600 px-4 text-sm text-white">Tentar novamente</button>}
  </section>;
}
