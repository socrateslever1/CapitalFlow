import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SystemBackButton } from '../../../components/ui/SystemBackButton';
import { supabase } from '../../../lib/supabase';
import {
  checkProfileChatConnectionsSession,
  type ProfileChatConnectionsGateState,
} from './profileChatConnectionsGate';

const Connections = React.lazy(() => import('../../wallet/pages/WalletIntegrationsPage').then(module => ({ default: module.WalletIntegrationsPage })));

export function ProfileChatConnections({ onBack }: { onBack: () => void }) {
  const [gate, setGate] = useState<ProfileChatConnectionsGateState>({ status: 'loading' });
  const checkSequence = useRef(0);

  const check = useCallback(async (silent = false) => {
    const sequence = ++checkSequence.current;
    if (!silent) setGate({ status: 'loading' });
    const next = await checkProfileChatConnectionsSession(supabase.auth);
    if (checkSequence.current !== sequence) return;
    // Rechecagem silenciosa (refresh de token) não desmonta a tela aberta;
    // só troca de conta ou perda de sessão muda o estado exibido.
    setGate(previous => silent && previous.status === 'authenticated' &&
      (next.status === 'error' || (next.status === 'authenticated' && previous.userId === next.userId))
      ? previous
      : next);
  }, []);

  useEffect(() => {
    void check();
    // Troca de conta/sessão recarrega o gate; o callback não pode reentrar
    // no lock de autenticação do Supabase, por isso o adiamento.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const { data: authListener } = supabase.auth.onAuthStateChange(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void check(true); }, 0);
    });
    return () => {
      checkSequence.current++;
      if (timer) clearTimeout(timer);
      authListener.subscription.unsubscribe();
    };
  }, [check]);

  if (gate.status === 'authenticated') {
    return <React.Suspense fallback={<div role="status" className="p-4 text-sm text-slate-300">Carregando conexões…</div>}>
      {/* key pela sessão: trocar de conta remonta a lista, sem dados da conta anterior. */}
      <Connections key={gate.userId} onNavigate={onBack} onBack={onBack} />
    </React.Suspense>;
  }

  return <section className="space-y-3">
    <div className="flex justify-start empty:hidden"><SystemBackButton onClick={onBack} /></div>
    <h2 className="text-lg font-semibold text-white">Conexões com IA</h2>
    <p role={gate.status === 'loading' ? 'status' : 'alert'} className="text-sm text-slate-300">
      {gate.status === 'loading' ? 'Verificando sessão…' : gate.message}
    </p>
    {gate.status !== 'loading' && (
      <button type="button" onClick={() => void check()} className="min-h-11 rounded-lg bg-blue-600 px-4 text-sm text-white">
        Tentar novamente
      </button>
    )}
  </section>;
}
