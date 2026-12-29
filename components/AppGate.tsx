// components/AppGate.tsx
import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { AuthScreen } from '../features/auth/AuthScreen';
import { isTransientConnectionMessage } from '../features/auth/authResilience';
import { serverErrorMessage, translateServerMessage } from '../i18n';
import { Lock, Loader2 } from 'lucide-react';
import { AlertTriangle } from 'lucide-react';
import { LoadingScreen } from './ui/LoadingScreen';
import { PublicPixChargePage } from '../pages/Public/PublicPixChargePage';
import { ReleaseAnnouncement } from './ReleaseAnnouncement';

const ClientPortalView = lazy(() => import('../containers/ClientPortal/ClientPortalView').then(({ ClientPortalView }) => ({ default: ClientPortalView })));
const PublicSignaturePage = lazy(() => import('../pages/Public/PublicSignaturePage').then(({ PublicSignaturePage }) => ({ default: PublicSignaturePage })));

interface AppGateProps {
  portalToken?: string | null;
  portalCode?: string | null;
  legalSignToken?: string | null;

  activeProfileId: string | null;
  activeUser: any | null;

  isLoadingData: boolean;
  loadError: string | null;

  loginUser: string;
  setLoginUser: (v: string) => void;
  loginPassword: string;
  setLoginPassword: (v: string) => void;

  submitLogin: (setLoading: any, setToast: any) => void;
  submitTeamLogin: (params: any, showToast: any) => Promise<void>;

  savedProfiles: any[];
  handleSelectSavedProfile: (p: any, toast: any) => void;
  handleRemoveSavedProfile: (id: string) => void;

  showToast: (msg: string, type?: any) => void;
  setIsLoadingData: (v: boolean) => void;
  toast: any;

  children: React.ReactNode;

  reauthenticate: (pass: string) => Promise<void>;
  onReauthSuccess: () => void;
  handleLogout: () => void;
}

const isTransientConnectionError = (error: string | null): boolean => isTransientConnectionMessage(error);

export const AppGate: React.FC<AppGateProps> = ({
  portalToken,
  portalCode,
  legalSignToken,
  activeUser,
  activeProfileId,
  children,

  loginUser,
  setLoginUser,
  loginPassword,
  setLoginPassword,
  submitLogin,
  submitTeamLogin,
  savedProfiles,
  handleSelectSavedProfile,
  handleRemoveSavedProfile,

  isLoadingData,
  setIsLoadingData,
  showToast,
  toast,
  loadError,

  reauthenticate,
  onReauthSuccess,
  handleLogout,
}) => {
  // ✅ Hooks SEMPRE antes de qualquer return
  const [reauthPass, setReauthPass] = useState('');
  const [isReauthing, setIsReauthing] = useState(false);
  const [isOffline, setIsOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);

  const transientConnectionError = isTransientConnectionError(loadError);

  useEffect(() => {
    const refreshNetworkState = () => setIsOffline(typeof navigator !== 'undefined' && !navigator.onLine);
    const refreshLastSync = () => {
      if (!activeProfileId || typeof localStorage === 'undefined') return;
      setLastSyncAt(localStorage.getItem(`cm_sync_last_success:${activeProfileId}`));
    };
    refreshNetworkState();
    refreshLastSync();
    window.addEventListener('online', refreshNetworkState);
    window.addEventListener('offline', refreshNetworkState);
    window.addEventListener('capitalflow:sync-completed', refreshLastSync);
    return () => {
      window.removeEventListener('online', refreshNetworkState);
      window.removeEventListener('offline', refreshNetworkState);
      window.removeEventListener('capitalflow:sync-completed', refreshLastSync);
    };
  }, [activeProfileId]);

  const localDataNotice = useMemo(() => {
    if (!activeProfileId || (!isOffline && !transientConnectionError)) return null;
    const time = lastSyncAt ? new Date(lastSyncAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'horário não disponível';
    return `Conexão com o servidor pausada. Sem conexão — sincronização pausada, dados de ${time}.`;
  }, [activeProfileId, isOffline, lastSyncAt, transientConnectionError]);

  useEffect(() => {
    if (!loadError || loadError === 'SESSAO_EXPIRADA') return;
    // Com o app já aberto, o aviso discreto de conexão pausada evita duplicar toast vermelho.
    if (transientConnectionError && (activeUser || activeProfileId)) return;
    showToast(translateServerMessage(loadError), transientConnectionError ? 'warning' : 'error');
  }, [loadError, showToast, transientConnectionError, activeUser, activeProfileId]);

  const handleReauthSubmit = async () => {
    if (!reauthPass) return;
    setIsReauthing(true);
    try {
      await reauthenticate(reauthPass);
      setReauthPass('');
      onReauthSuccess();
    } catch (e: any) {
      showToast(serverErrorMessage(e, 'Senha incorreta.'), 'error');
    } finally {
      setIsReauthing(false);
    }
  };

  // =========================
  // Rotas públicas
  // =========================
  if (window.location.pathname.replace(/\/$/,'') === '/pix/cobrar') return <PublicPixChargePage />;

  if (portalToken) {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <ClientPortalView initialPortalToken={portalToken} initialPortalCode={portalCode || ''} />
      </Suspense>
    );
  }

  if (legalSignToken) {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <PublicSignaturePage />
      </Suspense>
    );
  }

  // 0. Erro crítico de carregamento
  if (loadError && loadError !== 'SESSAO_EXPIRADA' && !transientConnectionError) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6 text-center">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-lg p-10 shadow-2xl relative overflow-hidden">
          <div className="absolute inset-0 bg-rose-600/5 blur-3xl rounded-full pointer-events-none" />

          <div className="w-20 h-20 bg-rose-950/30 rounded-full flex items-center justify-center mx-auto mb-8 border border-rose-500/20">
            <AlertTriangle className="text-rose-500" size={40} />
          </div>

          <h2 className="text-white font-black text-2xl uppercase tracking-tight mb-4 leading-tight">
            Ops! Algo deu errado na sincronização
          </h2>

          <p className="text-slate-400 text-sm font-medium mb-8 leading-relaxed">
            {loadError === 'Tempo limite de sincronização excedido. Verifique sua conexão ou tente reconectar.'
              ? 'Não conseguimos carregar seus dados a tempo. Isso pode ser instabilidade na rede ou um problema temporário no servidor.'
              : translateServerMessage(loadError)}
          </p>

          <div className="space-y-3">
            <button
              onClick={() => window.location.reload()}
              className="w-full bg-white hover:bg-slate-100 text-slate-950 font-black uppercase text-xs py-4 rounded-full shadow-lg transition-all flex items-center justify-center gap-2"
            >
              Tentar Novamente
            </button>
            <button
              onClick={handleLogout}
              className="w-full bg-slate-800 hover:bg-slate-700 text-slate-400 font-bold uppercase text-[10px] py-3 rounded-full transition-all"
            >
              Voltar ao Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================
  // Rota privada: login
  // =========================
  // 1. Sem usuário do Auth
  if (!activeUser && !activeProfileId) {
    return (
      <AuthScreen
        loginUser={loginUser}
        setLoginUser={setLoginUser}
        loginPassword={loginPassword}
        setLoginPassword={setLoginPassword}
        submitLogin={() => submitLogin(setIsLoadingData, showToast)}
        submitTeamLogin={submitTeamLogin}
        savedProfiles={savedProfiles}
        handleSelectSavedProfile={(p) => handleSelectSavedProfile(p, showToast)}
        handleRemoveSavedProfile={handleRemoveSavedProfile}
        isLoading={isLoadingData}
        showToast={showToast}
        toast={toast}
        supportNumber={savedProfiles[0]?.contato_whatsapp}
      />
    );
  }

  // 2. Com usuário mas sem Perfil (Aguardando sincronização ou falha na Trigger)
  // ✅ REMOVIDO BLOQUEIO: O AppGate agora permite carregar o app mesmo sem profileId,
  // deixando que o useAppState lide com a identidade temporária.

  // =========================
  // Usuário autenticado
  // =========================
  return (
    <>
      <ReleaseAnnouncement profileId={activeProfileId} />
      {children}

      {localDataNotice && (
        <div className="fixed bottom-4 left-1/2 z-[200] w-[min(92vw,34rem)] -translate-x-1/2 rounded-xl border border-amber-500/40 bg-slate-900/95 px-4 py-3 text-xs text-amber-100 shadow-2xl backdrop-blur">
          <div className="flex items-center justify-between gap-3">
            <span>{localDataNotice}</span>
            <button type="button" onClick={() => window.location.reload()} className="shrink-0 font-bold text-amber-300 hover:text-amber-200">
              Tentar novamente
            </button>
          </div>
        </div>
      )}

      {loadError === 'SESSAO_EXPIRADA' && (
        <div className="fixed top-4 right-4 z-[200] w-80 bg-slate-900 border border-amber-500/50 rounded-lg p-5 shadow-2xl shadow-black/50 animate-in slide-in-from-top-4 duration-300">
          <div className="flex items-start gap-3 mb-4">
            <div className="bg-amber-500/10 p-2 rounded-full">
              <Lock className="text-amber-500" size={18} />
            </div>
            <div>
              <h3 className="text-white font-bold text-sm">Sincronização Pausada</h3>
              <p className="text-slate-400 text-[10px] leading-tight mt-1">Sua sessão expirou. Você está operando offline. Digite a senha para reconectar.</p>
            </div>
          </div>

          <div className="space-y-2">
            <input
              type="password"
              value={reauthPass}
              onChange={(e) => setReauthPass(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleReauthSubmit()}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-xs font-bold outline-none focus:border-amber-500 transition-colors"
              placeholder="Senha"
            />
            <button
              onClick={handleReauthSubmit}
              disabled={isReauthing || !reauthPass}
              className="w-full bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs py-2 rounded-lg transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isReauthing ? <Loader2 className="animate-spin" size={14} /> : 'Reconectar Nuvem'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
