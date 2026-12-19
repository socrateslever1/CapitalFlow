import { CHAT_INTEGRATION_ENABLED } from './src/constants/featureFlags';
import type { AgreementReceiptDestination } from './features/agreements/components/AgreementReceiptDestinationDialog';
import { confirmAgreementReceipt } from './features/agreements/services/agreementReceiptFlow';
// src/App.tsx
import React, { useEffect, lazy, Suspense, useCallback, useRef, useState } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { AppShell } from './layout/AppShell';
import { NavHubController } from './layout/NavHubController';
import { AppGate } from './components/AppGate';
import { useAuth } from './features/auth/useAuth';
import { useToast } from './hooks/useToast';
import { useModuleInstallations } from './features/modules/useModuleInstallations';
import { ModuleStorePage } from './features/modules/ModuleStorePage';
import { LEGACY_TAB_MODULE, OPTIONAL_TAB_MODULE, type ModulePreferenceKey } from './features/modules/moduleRegistry';
import { motion } from 'framer-motion';
import { useAppState } from './hooks/useAppState';
import { useUiState } from './hooks/useUiState';
import { usePortalRouting } from './hooks/usePortalRouting';
import { usePersistedTab } from './hooks/usePersistedTab';
import { useControllers } from './hooks/useControllers';
import { useAppNotifications } from './hooks/useAppNotifications';
import { useExitGuard } from './hooks/useExitGuard';
import { ExitConfirmDialog } from './components/system/ExitConfirmDialog';
import { Capacitor } from '@capacitor/core';
import { useNavigationStack } from './hooks/useNavigationStack';
import { isAppleMobile } from './utils/appleMobile';
import { Toaster } from 'sonner';
import { Loader2 } from 'lucide-react';

import { LoadingScreen } from './components/ui/LoadingScreen';
import { isDev } from './utils/isDev';
import { Agreement, AgreementInstallment, AppTab, LedgerEntry, Loan } from './types';
import { agreementService } from './features/agreements/services/agreementService';
import { ModalProvider } from './contexts/ModalContext';
import { ModalHost } from './components/modals/ModalHost';
import { filesService } from './services/files.service';
import { contractsService } from './services/contracts.service';
import { useWalletPreload } from './hooks/useWalletPreload';
import { usePlatformAccess } from './hooks/usePlatformAccess';
import { useMasterTools } from './hooks/useMasterTools';
import { useNetworkSync } from './hooks/useNetworkSync';
import { useNativeReminders } from './hooks/useNativeReminders';
import { getAppTabFromPath, getAppTabRoute } from './hooks/appTabRoutes';

const DashboardContainer = lazy(() => import('./containers/DashboardContainer').then(({ DashboardContainer }) => ({ default: DashboardContainer })));
const ClientsContainer = lazy(() => import('./containers/ClientsContainer').then(({ ClientsContainer }) => ({ default: ClientsContainer })));
const SourcesContainer = lazy(() => import('./containers/SourcesContainer').then(({ SourcesContainer }) => ({ default: SourcesContainer })));
const ProfileContainer = lazy(() => import('./containers/ProfileContainer'));
const LegalContainer = lazy(() => import('./containers/LegalContainer').then(({ LegalContainer }) => ({ default: LegalContainer })));
const OperatorSupportChat = lazy(() => import('./features/support/OperatorSupportChat'));
const SimulatorPanel = lazy(() => import('./features/simulator/SimulatorPanel').then(({ SimulatorPanel }) => ({ default: SimulatorPanel })));
const FlowModal = lazy(() => import('./components/modals/FlowModal').then(({ FlowModal }) => ({ default: FlowModal })));
const InvitePage = lazy(() => import('./pages/InvitePage').then(({ InvitePage }) => ({ default: InvitePage })));
const SetupPasswordPage = lazy(() => import('./pages/SetupPasswordPage').then(({ SetupPasswordPage }) => ({ default: SetupPasswordPage })));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage').then(({ ResetPasswordPage }) => ({ default: ResetPasswordPage })));
const ReportsPage = lazy(() => import('./features/reports/pages/ReportsPage').then(({ ReportsPage }) => ({ default: ReportsPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then(({ SettingsPage }) => ({ default: SettingsPage })));
const ContractDetailsPage = lazy(() => import('./pages/ContractDetailsPage').then(({ ContractDetailsPage }) => ({ default: ContractDetailsPage })));
const FinancialStatementPage = lazy(() => import('./pages/FinancialStatementPage').then(({ FinancialStatementPage }) => ({ default: FinancialStatementPage })));
const WalletModule = lazy(() => import('./features/wallet/WalletModule'));
const PlatformAdminPage = lazy(() => import('./pages/PlatformAdminPage'));
const PublicSignaturePage = lazy(() => import('./pages/Public/PublicSignaturePage').then(({ PublicSignaturePage }) => ({ default: PublicSignaturePage })));
const ClientRegistrationPage = lazy(() => import('./pages/Public/ClientRegistrationPage').then(({ ClientRegistrationPage }) => ({ default: ClientRegistrationPage })));
const PortalReceiptViewer = lazy(() => import('./features/portal/components/PortalReceiptViewer').then(({ PortalReceiptViewer }) => ({ default: PortalReceiptViewer })));

export const App: React.FC = () => {
  const [operatorUploadStatus, setOperatorUploadStatus] = useState<{
    state: 'IDLE' | 'UPLOADING' | 'SUCCESS' | 'ERROR';
    message: string;
  }>({ state: 'IDLE', message: '' });
  if (isDev) console.log('[App] Component body execution started');
  // ✅ SEMPRE calcular params, mas NÃO dar return antes dos hooks
  const urlParams = new URLSearchParams(window.location.search);
  const clientRegistrationToken = urlParams.get('cadastro');
  const legalSignTokenParam = urlParams.get('legal_sign');
  const rawPortalTokenParam = urlParams.get('portal');
  const rawPortalCodeParam = urlParams.get('portal_code') || urlParams.get('code');
  const isPortalReceipt = urlParams.get('receipt') === '1' && !!urlParams.get('installment_id');
  const hasPortalAccessParams = !!rawPortalTokenParam && !!rawPortalCodeParam;

  // ✅ Hooks SEMPRE no topo (regra do React)
  const { portalToken, portalCode, legalSignToken: legalSignTokenFromHook } = usePortalRouting();
  const { toast, showToast, clearToast } = useToast();
  const moduleInstallations = useModuleInstallations();

  const {
    activeProfileId,
    loginUser,
    setLoginUser,
    loginPassword,
    setLoginPassword,
    savedProfiles,
    submitLogin,
    submitTeamLogin,
    handleLogout,
    handleSelectSavedProfile,
    handleRemoveSavedProfile,
    bootFinished,
    isLoading: authLoading,
    loadError: authLoadError,
    clearLoadError: clearAuthLoadError,
    reauthenticate,
  } = useAuth();

  const {
    loans,
    setLoans,
    clients,
    setClients,
    sources,
    setSources,
    activeUser,
    setActiveUser,
    staffMembers,
    systemUsers,
    selectedStaffId,
    setSelectedStaffId,
    isLoadingData,
    setIsLoadingData,
    isDataReady,
    fetchFullData,
    activeTab,
    setActiveTab,
    statusFilter,
    setStatusFilter,
    sortOption,
    setSortOption,
    searchTerm,
    setSearchTerm,
    clientSearchTerm,
    setClientSearchTerm,
    profileEditForm,
    setProfileEditForm,
    loadError,
    setLoadError,
    navOrder,
    hubOrder,
    mobileNavOrder,
    saveMobileNavOrder,
    saveNavConfig,
  } = useAppState(activeProfileId, handleLogout);

  const ui = useUiState() as any;
  ui.sortOption = sortOption;
  ui.setSortOption = setSortOption;
  ui.staffMembers = staffMembers;

  const routerNavigate = useNavigate();
  const location = useLocation();

  const handleSetActiveTab = useCallback((tab: any) => {
    const resolvedTab = tab === 'SETTINGS' ? 'PROFILE' : tab;
    const requiredModule = OPTIONAL_TAB_MODULE[resolvedTab as AppTab] ?? LEGACY_TAB_MODULE[resolvedTab as AppTab];
    const moduleUnavailable = requiredModule && (!moduleInstallations.installed.has(requiredModule) || (requiredModule === 'wallet' && moduleInstallations.walletAvailability !== 'available'));
    if (requiredModule && moduleUnavailable) {
      if (!moduleInstallations.loading) setActiveTab('MODULE_STORE');
      return;
    }
    const appTabRoute = getAppTabRoute(resolvedTab as AppTab);
    if (appTabRoute) {
      if (window.location.pathname !== appTabRoute || window.location.search) {
        routerNavigate(appTabRoute);
      }
      setActiveTab(resolvedTab);
      return;
    }
    if (resolvedTab === 'MY_WALLET') {
      if (window.location.pathname !== '/carteira/visao-geral' || window.location.search) {
        routerNavigate('/carteira/visao-geral');
      }
      setActiveTab('MY_WALLET');
      return;
    }
    if (window.location.pathname !== '/' && resolvedTab !== 'CONTRACT_DETAILS' && resolvedTab !== 'LEGAL') {
      routerNavigate('/');
    } else if (window.location.pathname === '/' && window.location.search && resolvedTab !== 'PROFILE') {
      routerNavigate('/', { replace: true });
    }
    setActiveTab(resolvedTab);
  }, [moduleInstallations.loading, moduleInstallations.installed, moduleInstallations.walletAvailability, setActiveTab, routerNavigate]);

  const openNavHub = useCallback(() => {
    if (ui.activeModal?.type === 'SUPPORT_CHAT') ui.closeModal();
    ui.setShowNavHub(true);
  }, [ui.activeModal?.type, ui.closeModal, ui.setShowNavHub]);
  const { goBack: goBackStack, goBackPage, canGoBackPage, isInHub } = useNavigationStack(activeTab, handleSetActiveTab, openNavHub);
  const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  const goBack = isAppleMobile() || isNativeAndroid ? goBackPage : goBackStack;

  // ✅ Prevenção de loop: evita que a página de contrato seja reaberta após fechar manual
  const processedPathRef = useRef('');

  const isInvitePath =
    window.location.pathname === '/invite' || window.location.pathname === '/setup-password' || window.location.pathname === '/reset-password';

  const contractMatch = location.pathname.match(/^\/contrato\/([a-f0-9-]+)$/i);
  const contractIdFromUrl = contractMatch ? contractMatch[1] : null;

  const legalMatch = location.pathname.match(/^\/legal\/editor\/([a-f0-9-]+)$/i);
  const legalIdFromUrl = legalMatch ? legalMatch[1] : null;
  const isWalletPath = location.pathname === '/carteira' || location.pathname.startsWith('/carteira/');
  const appTabFromUrl = getAppTabFromPath(location.pathname);

  // ✅ token público de assinatura vem ou do hook (portal) ou do querystring
  const legalSignToken = legalSignTokenParam || legalSignTokenFromHook;

  // ✅ view pública: portalToken OU rota pública de campanha OU assinatura pública
  const isPublicView = hasPortalAccessParams || !!portalToken || !!legalSignToken || !!clientRegistrationToken;
  const profileQuery = new URLSearchParams(location.search);
  const isProfileConnectionPath = CHAT_INTEGRATION_ENABLED && !isPublicView && location.pathname === '/'
    && profileQuery.get('secao') === 'integracoes' && profileQuery.get('conexao') === 'ia';

  const { isPlatformSuperAdmin, isPlatformAccessChecked } = usePlatformAccess(activeUser);
  useMasterTools(!isPublicView && isPlatformSuperAdmin ? activeUser?.id || null : null,
    isPlatformAccessChecked && !isPublicView, activeTab);

  useEffect(() => {
    // Se o path já foi processado ou é o mesmo, ignora (evita loop ao fechar)
    if (CHAT_INTEGRATION_ENABLED && !isPublicView && activeUser && location.pathname === '/carteira/integracoes' && !moduleInstallations.loading && moduleInstallations.installed.has('wallet') && moduleInstallations.walletAvailability === 'available') {
      processedPathRef.current = location.pathname;
      setActiveTab('PROFILE');
      routerNavigate('/?secao=integracoes&conexao=ia', { replace: true });
      return;
    }
    if (isProfileConnectionPath) {
      if (!activeUser) return;
      processedPathRef.current = location.pathname;
      if (activeTab !== 'PROFILE') setActiveTab('PROFILE');
      return;
    }
    const restrictedWalletPath = isWalletPath && !moduleInstallations.loading && (!moduleInstallations.installed.has('wallet') || moduleInstallations.walletAvailability !== 'available');
    const restrictedLegalPath = !!legalIdFromUrl && !moduleInstallations.loading && !moduleInstallations.installed.has('legal');
    const restrictedAppTabPath = !!appTabFromUrl && !moduleInstallations.loading && (
      (appTabFromUrl === 'LEGAL' && !moduleInstallations.installed.has('legal')) ||
      (appTabFromUrl === 'SUPPORT' && !moduleInstallations.installed.has('chat'))
    );
    if (location.pathname === processedPathRef.current && !restrictedWalletPath && !restrictedLegalPath) return;

    if (isWalletPath && !moduleInstallations.loading && (!moduleInstallations.installed.has('wallet') || moduleInstallations.walletAvailability !== 'available')) {
      processedPathRef.current = location.pathname;
      routerNavigate('/', { replace: true });
      handleSetActiveTab('MODULE_STORE');
    } else if (restrictedAppTabPath) {
      processedPathRef.current = location.pathname;
      routerNavigate('/', { replace: true });
      handleSetActiveTab('MODULE_STORE');
    } else if (appTabFromUrl) {
      processedPathRef.current = location.pathname;
      if (activeTab !== appTabFromUrl) setActiveTab(appTabFromUrl);
    } else if (isWalletPath && activeTab !== 'MY_WALLET' && moduleInstallations.installed.has('wallet') && moduleInstallations.walletAvailability === 'available') {
      processedPathRef.current = location.pathname;
      setActiveTab('MY_WALLET');
    } else if (contractIdFromUrl) {
      processedPathRef.current = location.pathname;
      ui.setSelectedLoanId(contractIdFromUrl);
      if (activeTab !== 'CONTRACT_DETAILS') handleSetActiveTab('CONTRACT_DETAILS');
    } else if (legalIdFromUrl && !moduleInstallations.loading && !moduleInstallations.installed.has('legal')) {
      processedPathRef.current = location.pathname;
      routerNavigate('/', { replace: true });
      handleSetActiveTab('MODULE_STORE');
    } else if (legalIdFromUrl && moduleInstallations.installed.has('legal')) {
      processedPathRef.current = location.pathname;
      ui.setSelectedLoanId(legalIdFromUrl);
      if (activeTab !== 'LEGAL') {
        handleSetActiveTab('LEGAL');
      }
    } else if (!contractIdFromUrl && !legalIdFromUrl) {
      // Se limpou o path manualmente ou via back, e ainda estava na aba de detalhes, volta pro dashboard
      if (activeTab === 'CONTRACT_DETAILS' || activeTab === 'LEGAL') {
        handleSetActiveTab('DASHBOARD');
      }
      processedPathRef.current = location.pathname;
    }
}, [appTabFromUrl, contractIdFromUrl, legalIdFromUrl, isWalletPath, isPublicView, activeUser, isProfileConnectionPath, isPlatformSuperAdmin, isPlatformAccessChecked, activeTab, handleSetActiveTab, location.pathname, location.search, routerNavigate, setActiveTab, moduleInstallations.loading, moduleInstallations.installed, moduleInstallations.walletAvailability]);

const navigate = (path: string) => {
  routerNavigate(path);
};

usePersistedTab(activeTab, handleSetActiveTab, isProfileConnectionPath);

useEffect(() => {
  if (moduleInstallations.loading) return;
  const requiredModule = OPTIONAL_TAB_MODULE[activeTab as AppTab] ?? LEGACY_TAB_MODULE[activeTab as AppTab];
  if (requiredModule && (!moduleInstallations.installed.has(requiredModule) || (requiredModule === 'wallet' && moduleInstallations.walletAvailability !== 'available'))) handleSetActiveTab('MODULE_STORE');
}, [activeTab, handleSetActiveTab, moduleInstallations.loading, moduleInstallations.installed, moduleInstallations.walletAvailability]);

const controllers = useControllers(
  activeUser,
  ui,
  loans,
  setLoans,
  clients,
  setClients,
  sources,
  setSources,
  setActiveUser,
  setIsLoadingData,
  fetchFullData,
  () => Promise.resolve(),
  handleLogout,
  showToast,
  profileEditForm,
  setProfileEditForm
);

const { loanCtrl, clientCtrl, sourceCtrl, profileCtrl, paymentCtrl, fileCtrl, aiCtrl, adminCtrl } =
  controllers;

useEffect(() => {
  if (isPlatformAccessChecked && !isPlatformSuperAdmin && activeTab === 'PLATFORM_ADMIN') {
    handleSetActiveTab('DASHBOARD');
  }
}, [activeTab, handleSetActiveTab, isPlatformAccessChecked, isPlatformSuperAdmin]);

// O APK já contém todos os arquivos locais; preparar somente os módulos
// necessários para a primeira abertura. Nenhum saldo, contrato, token ou
// extrato é persistido nem pré-carregado pelo service worker.
useWalletPreload({
  userId: activeUser?.id,
  accessChecked: isPlatformAccessChecked,
  isPlatformSuperAdmin,
  isPublicView,
});

const filterRestrictedTabs = useCallback(
  (tabs: AppTab[]) =>
    tabs.filter((tab) => isPlatformSuperAdmin || tab !== 'PLATFORM_ADMIN'),
  [isPlatformSuperAdmin]
);

const visibleNavOrder = filterRestrictedTabs(navOrder);
const visibleHubOrder = isPlatformSuperAdmin
  ? Array.from(new Set([...hubOrder, 'MY_WALLET' as any, 'PLATFORM_ADMIN' as any]))
  : Array.from(new Set([...filterRestrictedTabs(hubOrder), 'MY_WALLET' as any]));

const getTabModule = (tab: AppTab): ModulePreferenceKey | null =>
  OPTIONAL_TAB_MODULE[tab] ?? LEGACY_TAB_MODULE[tab] ?? null;
const filterTabByInstallation = (tab: AppTab) => {
  const moduleKey = getTabModule(tab);
  // Keep confirmed modules visible during background revalidation; the hook clears them on identity changes.
  return !moduleKey || (moduleInstallations.installed.has(moduleKey) && (moduleKey !== 'wallet' || moduleInstallations.walletAvailability === 'available'));
};
const visibleMobileNavOrder = mobileNavOrder.filter(filterTabByInstallation);
const visibleDesktopNavOrder = visibleNavOrder.filter(filterTabByInstallation);

const handleOpenClientFromDashboard = useCallback((clientId: string | null | undefined, clientName: string) => {
  const client = (clients as any[]).find((item: any) => item.id === clientId)
    || (clients as any[]).find((item: any) => String(item.name || item.nome || '').trim().toLowerCase() === String(clientName || '').trim().toLowerCase());
  const clientAny = client as any;

  setClientSearchTerm(clientAny?.name || clientAny?.nome || clientName || '');
  handleSetActiveTab('CLIENTS');

  if (client) {
    setTimeout(() => clientCtrl.openClientModal(client), 0);
  } else {
    showToast('Cliente nao encontrado no cadastro.', 'warning');
  }
}, [clients, clientCtrl, handleSetActiveTab, setClientSearchTerm, showToast]);

const handleNotificationDataChanged = useCallback(() => {
  if (activeProfileId) void fetchFullData(activeProfileId);
}, [activeProfileId, fetchFullData]);

const handleOpenSupport = useCallback(() => {
  ui.openModal('SUPPORT_CHAT');
}, [ui.openModal]);

const { notifications, removeNotification, clearAllNotifications, addNotification } = useAppNotifications({
  loans,
  sources,
  activeUser,
  showToast,
  setActiveTab,
  setSelectedLoanId: ui.setSelectedLoanId,
  onDataChanged: handleNotificationDataChanged,
  disabled: isPublicView,
});

const handlePullRefresh = useCallback(async () => {
  if (!activeProfileId) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    showToast('Sem conexão com a internet para atualizar.', 'warning');
    return;
  }

  try {
    await fetchFullData(activeProfileId);
    if (activeTab === 'MY_WALLET' || isWalletPath) {
      const { walletRepository } = await import('./features/wallet/services/walletRepository');
      await walletRepository.prefetchFull({ force: true });
      window.dispatchEvent(new Event('capitalflow:wallet-updated'));
    }
    showToast('Informações atualizadas.', 'success');
  } catch {
    showToast('Não foi possível atualizar agora.', 'error');
  }
}, [activeProfileId, activeTab, fetchFullData, isWalletPath, showToast]);

const handleOperatorFileUpload = useCallback(async (
  file: File | undefined,
  kind: 'PROMISSORIA' | 'CONFISSAO',
  input?: HTMLInputElement | null
) => {
  if (!file) return;

  setOperatorUploadStatus({
    state: 'UPLOADING',
    message: `Enviando ${kind === 'PROMISSORIA' ? 'promissoria' : 'documento'}...`,
  });

  const result = kind === 'PROMISSORIA'
    ? await filesService.handlePromissoriaUpload(file, activeUser, String(ui?.promissoriaUploadLoanId), showToast, fetchFullData)
    : await filesService.handleExtraDocUpload(file, activeUser, String(ui?.extraDocUploadLoanId), 'CONFISSAO', showToast, fetchFullData);

  if (input) input.value = '';

  setOperatorUploadStatus({
    state: result?.success ? 'SUCCESS' : 'ERROR',
    message: result?.success ? 'Arquivo carregado com sucesso.' : (result?.message || 'Falha ao carregar arquivo.'),
  });

  window.setTimeout(() => {
    setOperatorUploadStatus((current) => (
      current.state === 'UPLOADING' ? current : { state: 'IDLE', message: '' }
    ));
  }, 3500);
}, [activeUser, fetchFullData, showToast, ui?.extraDocUploadLoanId, ui?.promissoriaUploadLoanId]);

const { showExitConfirm, cancelExit, confirmExit } = useExitGuard(
  activeUser, activeTab, handleSetActiveTab, isPublicView, showToast, ui,
  { pathname: location.pathname, navigate: routerNavigate, goBackTab: goBackPage, canGoBackTab: canGoBackPage },
);

// When React Router pops from a Wallet URL to the root, restore the tab
// beneath the Wallet instead of showing a blank wallet on '/'.
const previousPathnameRef = useRef(location.pathname);
useEffect(() => {
  const previousPathname = previousPathnameRef.current;
  previousPathnameRef.current = location.pathname;
  if (previousPathname.startsWith('/carteira') &&
    location.pathname === '/' &&
    activeTab === 'MY_WALLET') {
    goBackPage();
  }
}, [location.pathname, activeTab, goBackPage]);

useNetworkSync(activeUser, isPublicView);
useNativeReminders(activeUser, loans, isPublicView);

const effectiveSelectedStaffId =
  activeUser && (activeUser.accessLevel === 'OPERATOR' || (activeUser as any).accessLevel === 2) ? activeUser.id : selectedStaffId;

const isInitializing = !bootFinished || (!!activeProfileId && !activeUser && !loadError) || (!!activeUser && !isDataReady);
// Startup must either finish or offer recovery. A timeout is not authentication:
// never render the private dashboard with an unverified or incomplete profile.
const [startupTimedOut, setStartupTimedOut] = useState(false);
useEffect(() => {
  setStartupTimedOut(false);
  if (!isInitializing || isPublicView || isInvitePath) return;
  const timer = window.setTimeout(() => setStartupTimedOut(true), 30_000);
  return () => window.clearTimeout(timer);
}, [isInitializing, activeProfileId, isPublicView, isInvitePath]);
const reportedStartupError = loadError || authLoadError;
const startupError = startupTimedOut && isInitializing && (!reportedStartupError || reportedStartupError === 'SESSAO_EXPIRADA')
  ? 'Tempo limite de sincronização excedido. Verifique sua conexão ou tente reconectar.'
  : reportedStartupError;

if (isDev) {
  console.log('[APP_STATE]', {
    bootFinished,
    activeProfileId: !!activeProfileId,
    activeUser: !!activeUser,
    loadError,
    authLoadError,
    isInitializing,
    path: window.location.pathname,
    isPublicView,
    legalSignToken: !!legalSignToken
  });
}

// ✅ Agora SIM pode retornar rotas públicas (depois dos hooks)
if (clientRegistrationToken) return (
  <Suspense fallback={<LoadingScreen />}>
    <ClientRegistrationPage token={clientRegistrationToken} />
  </Suspense>
);
if (legalSignToken) return (
  <Suspense fallback={<LoadingScreen />}>
    <PublicSignaturePage />
  </Suspense>
);

if (hasPortalAccessParams && portalToken === null) {
  return <LoadingScreen />;
}

if (hasPortalAccessParams && isPortalReceipt) {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <PortalReceiptViewer />
    </Suspense>
  );
}

if (isInitializing && (!startupError || startupError === 'SESSAO_EXPIRADA') && !isPublicView && !isInvitePath) {
  return <LoadingScreen />;
}

return (
  <Suspense fallback={<LoadingScreen />}>
    <Toaster
      theme="dark"
      position="top-right"
      expand={false}
      visibleToasts={3}
      richColors
      closeButton
      toastOptions={{
        style: {
          background: 'rgba(15, 23, 42, 0.9)',
          backdropFilter: 'blur(8px)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          color: '#fff',
          fontSize: '13px',
          borderRadius: '12px',
        },
      }}
      mobileOffset={{ bottom: '80px' }}
    />
    <ExitConfirmDialog open={showExitConfirm} onCancel={cancelExit} onConfirm={confirmExit} />
    {isInvitePath ? (
      <>
        {window.location.pathname === '/invite' && <InvitePage />}
        {window.location.pathname === '/setup-password' && <SetupPasswordPage />}
        {window.location.pathname === '/reset-password' && <ResetPasswordPage />}
      </>
    ) : (
      <ModalProvider
        activeModal={ui?.activeModal}
        openModal={ui?.openModal}
        closeModal={ui?.closeModal}
        ui={ui}
        activeUser={activeUser}
        clients={clients}
        sources={sources}
        loans={loans}
        isLoadingData={isLoadingData || authLoading}
        loanCtrl={loanCtrl}
        clientCtrl={clientCtrl}
        sourceCtrl={sourceCtrl}
        paymentCtrl={paymentCtrl}
        profileCtrl={profileCtrl}
        adminCtrl={adminCtrl}
        fileCtrl={fileCtrl}
        aiCtrl={aiCtrl}
        showToast={showToast}
        fetchFullData={fetchFullData}
        handleLogout={handleLogout}
      >
        <AppGate
          portalToken={portalToken}
          portalCode={portalCode}
          legalSignToken={legalSignToken}
          activeProfileId={activeProfileId}
          activeUser={activeUser}
          isLoadingData={isLoadingData || authLoading}
          loadError={startupError}
          loginUser={loginUser}
          setLoginUser={setLoginUser}
          loginPassword={loginPassword}
          setLoginPassword={setLoginPassword}
          submitLogin={() => submitLogin(showToast)}
          submitTeamLogin={(params, toastArg) => submitTeamLogin(params, toastArg)}
          savedProfiles={savedProfiles}
          handleSelectSavedProfile={handleSelectSavedProfile}
          handleRemoveSavedProfile={handleRemoveSavedProfile}
          showToast={showToast}
          setIsLoadingData={setIsLoadingData}
          toast={toast}
          reauthenticate={reauthenticate}
          onReauthSuccess={() => {
            setLoadError(null);
            clearAuthLoadError();
            if (activeProfileId) fetchFullData(activeProfileId);
          }}
          handleLogout={handleLogout}
        >
          <AppShell
            toast={toast}
            clearToast={clearToast}
            activeTab={activeTab}
            setActiveTab={handleSetActiveTab}
            activeUser={activeUser}
            isLoadingData={isLoadingData}
            onOpenNav={openNavHub}
            onNewLoan={() => {
              ui.setEditingLoan(null);
              ui.openModal('LOAN_FORM');
            }}
            isStealthMode={ui.isStealthMode}
            toggleStealthMode={() => ui.setIsStealthMode(!ui.isStealthMode)}
            onOpenSupport={handleOpenSupport}
            navOrder={visibleHubOrder}
            desktopNavOrder={visibleDesktopNavOrder}
            saveDesktopNavOrder={(nextOrder: AppTab[]) => saveNavConfig(nextOrder, hubOrder)}
            mobileNavOrder={mobileNavOrder}
            availableMobileTabs={visibleMobileNavOrder}
            saveMobileNavOrder={saveMobileNavOrder}
            onGoBack={goBack}
            isInHub={isInHub}
            title={activeTab === 'CONTRACT_DETAILS' ? loans.find(l => l.id === ui.selectedLoanId)?.debtorName : undefined}
            subtitle={activeTab === 'CONTRACT_DETAILS' ? loans.find(l => l.id === ui.selectedLoanId)?.debtorPhone : undefined}
            notifications={notifications}
            removeNotification={removeNotification}
            clearAllNotifications={clearAllNotifications}
            addNotification={addNotification}
            onNavigate={navigate}
            activeModal={ui.activeModal}
            onCloseSupport={ui.closeModal}
            clients={clients}
            onRefresh={handlePullRefresh}
          >
            <Suspense fallback={<div role="status" className="p-6 text-sm text-slate-400">Carregando página…</div>}>
              {/* Dashboard - Persistente para manter scroll ao voltar de detalhes */}
              <div
                key="dashboard-view"
                className={activeTab === 'DASHBOARD' ? 'block cf-page-enter' : 'hidden'}
              >
                <DashboardContainer
                  profileId={activeProfileId || ''}
                  onOpenReports={() => handleSetActiveTab('REPORTS')}
                  loans={loans}
                  sources={sources}
                  activeUser={activeUser}
                  staffMembers={staffMembers}
                  selectedStaffId={effectiveSelectedStaffId}
                  setSelectedStaffId={setSelectedStaffId}
                  mobileDashboardTab={ui.mobileDashboardTab}
                  setMobileDashboardTab={ui.setMobileDashboardTab}
                  statusFilter={statusFilter}
                  setStatusFilter={setStatusFilter}
                  searchTerm={searchTerm}
                  setSearchTerm={setSearchTerm}
                  ui={ui}
                  loanCtrl={loanCtrl}
                  fileCtrl={fileCtrl}
                  showToast={showToast}
                  isLoadingData={isLoadingData}
                  onRefresh={() => fetchFullData(activeUser?.id || '')}
                  onNavigate={navigate}
                  onOpenClient={handleOpenClientFromDashboard}
                />
              </div>

              <>
                {activeTab === 'CLIENTS' && (
                  <motion.div
                    key="clients-view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <ClientsContainer
                      profileId={activeUser?.id || ''}
                      clients={clients}
                      loans={loans}
                      clientSearchTerm={clientSearchTerm}
                      setClientSearchTerm={setClientSearchTerm}
                      clientCtrl={clientCtrl}
                      loanCtrl={loanCtrl}
                      showToast={showToast}
                      ui={ui}
                      isStealthMode={ui.isStealthMode}
                      onRefresh={() => fetchFullData(activeUser?.id || '')}
                      activeUser={activeUser}
                    />
                  </motion.div>
                )}

                {activeTab === 'DOSSIER' && (
                  <motion.div
                    key="statement-view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <FinancialStatementPage
                      profileId={activeProfileId || activeUser?.id || ''}
                      loans={loans}
                      sources={sources}
                      isStealthMode={ui.isStealthMode}
                      isLoading={isLoadingData}
                      onRefresh={() => activeProfileId ? fetchFullData(activeProfileId) : Promise.resolve()}
                      onOpenLoan={(loanId) => {
                        ui.setSelectedLoanId(loanId);
                        navigate(`/contrato/${loanId}`);
                      }}
                    />
                  </motion.div>
                )}

                {activeTab === 'SOURCES' && (
                  <motion.div
                    key="sources-view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <SourcesContainer
                      loans={loans}
                      sources={sources}
                      ui={ui}
                      sourceCtrl={sourceCtrl}
                      loanCtrl={loanCtrl}
                      goBack={goBack}
                      isStealthMode={ui.isStealthMode}
                      activeUser={activeUser}
                      onRefresh={() => fetchFullData(activeUser?.id || '')}
                    />
                  </motion.div>
                )}

                {activeTab === 'PROFILE' && activeUser && (
                  <motion.div
                    key="profile-view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <ProfileContainer
                      activeUser={activeUser}
                      clients={clients}
                      loans={loans}
                      sources={sources}
                      ui={ui}
                      profileCtrl={profileCtrl}
                      handleLogout={handleLogout}
                      showToast={showToast}
                      profileEditForm={profileEditForm}
                      setProfileEditForm={setProfileEditForm}
                      fileCtrl={fileCtrl}
                      navOrder={visibleNavOrder}
                      hubOrder={visibleHubOrder}
                      saveNavConfig={saveNavConfig}
                      goBack={goBack}
                      onNavigate={(path) => handleSetActiveTab(path as AppTab)}
                      isStealthMode={ui.isStealthMode}
                    />
                  </motion.div>
                )}

                {activeTab === 'LEGAL' && moduleInstallations.installed.has('legal') && (
                  <motion.div
                    key="legal-view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <LegalContainer
                      loans={loans}
                      sources={sources}
                      activeUser={activeUser}
                      ui={ui}
                      loanCtrl={loanCtrl}
                      fileCtrl={fileCtrl}
                      showToast={showToast}
                      onRefresh={() => fetchFullData(activeUser?.id || '')}
                      goBack={goBack}
                      onNavigate={navigate}
                    />
                  </motion.div>
                )}

                {activeTab === 'REPORTS' && moduleInstallations.installed.has('reports') && (
                  <motion.div
                    key="reports-view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <ReportsPage
                      profileId={activeProfileId || ''}
                      onOpenLoan={(loanId) => {
                        ui.setSelectedLoanId(loanId);
                        navigate(`/contrato/${loanId}`);
                      }}
                      loans={loans}
                      sources={sources}
                      activeUser={activeUser}
                      isStealthMode={ui.isStealthMode}
                    />
                  </motion.div>
                )}

                  { activeTab === 'MY_WALLET' && moduleInstallations.installed.has('wallet') && (
                    <motion.div
                      key="wallet-view"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                    >
                      <WalletModule activeUser={activeUser} />
                    </motion.div>
                  )}

                {activeTab === 'PLATFORM_ADMIN' && isPlatformSuperAdmin && (
                  <motion.div
                    key="platform-admin-view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <PlatformAdminPage />
                  </motion.div>
                )}

                {/* Removido tab SUPPORT não autorizada */}

                {activeTab === 'SUPPORT' && moduleInstallations.installed.has('chat') && activeUser && (
                  <motion.div
                    key="support-view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <OperatorSupportChat activeUser={activeUser} onClose={() => setActiveTab('DASHBOARD')} />
                  </motion.div>
                )}

                {activeTab === 'SETTINGS' && (
                  <motion.div
                    key="settings-view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <SettingsPage />
                  </motion.div>
                )}

                {activeTab === 'CONTRACT_DETAILS' && ui.selectedLoanId && (
                  <motion.div
                    key="contract-details-view"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <ContractDetailsPage
                      loanId={ui.selectedLoanId}
                      loans={loans}
                      sources={sources}
                      activeUser={activeUser}
                      showToast={showToast}
                      onBack={() => {
                        if (window.location.pathname.startsWith('/contrato/')) {
                          routerNavigate('/', { replace: true });
                        }
                        goBack();
                      }}
                      onPayment={async (forgive, date, amount, realDate, interest, contextOverride, lateFeeForgiven) => {
                        await paymentCtrl.handlePayment(forgive, date, amount, realDate, interest, undefined, undefined, contextOverride, lateFeeForgiven);
                      }}
                      isProcessing={ui.isProcessingPayment}
                      onOpenMessage={(l) => {
                        ui.setMessageModalLoan(l);
                        ui.openModal('MESSAGE_HUB');

                        // Marca como cobrado se houver atraso detectado
                        const hasLate = l.installments?.some(i =>
                          i.status !== 'PAID' &&
                          i.status !== 'PAGO' &&
                          new Date(i.dueDate) < new Date()
                        );

                        if (hasLate) {
                          contractsService.markAsBilled(l.id, l.billing_count || 0).then(() => {
                            fetchFullData(activeUser?.id || '');
                          }).catch(err => {
                            if (isDev) console.error('[AUTO_BILL] Erro:', err);
                          });
                        }
                      }}
                      onRenegotiate={(l) => {
                        const loans = Array.isArray(l) ? l : [l];
                        ui.setRenegotiationModalLoans(loans);
                        ui.openModal('RENEGOTIATION', loans[0]);
                      }}
                      onOpenLegalDocument={(l) => navigate(`/legal/editor/${l.id}`)}
                      onExportExtrato={(l) => loanCtrl.handleExportExtrato(l)}
                      onEdit={(l) => { ui.setEditingLoan(l); ui.openModal('LOAN_FORM', l); }}
                      onArchive={(l) => loanCtrl.openConfirmation({
                        type: l.isArchived ? 'RECLASSIFY_ARCHIVE' : 'ARCHIVE',
                        target: l,
                        showRefundOption: false,
                        archiveReason: l.archiveReason || '',
                        archiveNote: l.archiveNote || '',
                        title: l.isArchived ? 'Motivo do arquivamento' : 'Arquivar contrato',
                        message: l.isArchived
                          ? 'Ajuste o registro sem modificar o histórico financeiro.'
                          : 'O contrato sairá da lista ativa e poderá ser restaurado depois.'
                      })}
                      onRestore={(l) => loanCtrl.openConfirmation({
                        type: 'RESTORE',
                        target: l,
                        title: 'Restaurar Contrato?',
                        message: 'O contrato voltará para a lista de contratos ativos.'
                      })}
                      onDelete={(l) => loanCtrl.openConfirmation({
                        type: 'DELETE',
                        target: l,
                        showRefundOption: true,
                        title: 'Excluir Permanentemente?',
                        message: 'Todos os dados, parcelas e histórico serão apagados para sempre.'
                      })}
                      onReverseTransaction={loanCtrl.openReverseTransaction}
                      onOpenReceipt={(transaction: LedgerEntry, loan: Loan) => {
                        ui.setShowReceipt({
                          loan,
                          inst: {
                            id: transaction.installmentId || transaction.id,
                            dueDate: transaction.date,
                            amount: Number(transaction.amount || 0),
                            status: 'PAID'
                          },
                          amountPaid: Math.abs(Number(transaction.amount || 0)),
                          type: transaction.type || 'PAYMENT'
                        });
                        ui.openModal('RECEIPT');
                      }}
                      onActivate={loanCtrl.handleActivateLoan}
                      onAgreementPayment={async (loan: Loan, agreement: Agreement, inst: AgreementInstallment, amount?: number, forgiveLateFee?: boolean, destination?: AgreementReceiptDestination) => {
                        if (!activeUser) return false;
                        const paidAmount = Number(amount ?? inst.amount) || 0;
                        try {
                          if (!await confirmAgreementReceipt(agreement, inst, paidAmount, forgiveLateFee, destination)) return false;
                          showToast("Parcela do acordo recebida!", "success");
                          ui.setShowReceipt({ loan, inst: { ...inst, agreementId: agreement.id }, amountPaid: paidAmount, type: 'AGREEMENT_PAYMENT' });
                          ui.openModal('RECEIPT');
                          fetchFullData(activeUser?.id || '');
                        return true;
                      } catch (e: any) {
                          showToast("Erro ao processar pagamento: " + e.message, "error");
                      return false;
                        }
                      }}
                      onReverseAgreementPayment={async (loan: Loan, agreement: Agreement, inst: AgreementInstallment) => {
                        if (!activeUser) return;
                        try {
                          await agreementService.reversePayment(agreement, inst, activeUser);
                          showToast("Pagamento estornado com sucesso!", "success");
                          fetchFullData(activeUser?.id || '');
                        } catch (e: any) {
                          showToast("Erro ao estornar pagamento: " + e.message, "error");
                        }
                      }}
                      onRefresh={() => fetchFullData(activeUser?.id || '')}
                      onNavigate={navigate}
                      isStealthMode={ui.isStealthMode}
                    />
                  </motion.div>
                )}

                {activeTab === 'SIMULATOR' && moduleInstallations.installed.has('simulator') && (
                  <motion.div
                    key="sim-view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <SimulatorPanel
                      onClose={goBack}
                      activeUser={activeUser}
                      clients={clients}
                      sources={sources}
                      showToast={showToast}
                      fetchFullData={fetchFullData}
                      isStealthMode={ui.isStealthMode}
                    />
                  </motion.div>
                )}

                {activeTab === 'MODULE_STORE' && (
                  <ModuleStorePage
                    installed={moduleInstallations.installed}
                    loading={moduleInstallations.loading}
                    pendingKeys={moduleInstallations.pendingKeys}
                    walletAvailability={moduleInstallations.walletAvailability}
                    error={moduleInstallations.error}
                    onInstall={moduleInstallations.install}
                    onUninstall={moduleInstallations.uninstall}
                    onError={message => showToast(message, 'error')}
                    onSuccess={message => showToast(message, 'success')}
                    onRefresh={() => void moduleInstallations.refresh()}
                  />
                )}

                {activeTab === 'FLOW' && moduleInstallations.installed.has('intelligence') && activeUser && (
                  <motion.div key="flow-view" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.1, ease: 'linear' }}>
                    <FlowModal
                      loans={loans}
                      businessName={activeUser.businessName || activeUser.name || 'CapitalFlow'}
                    />
                  </motion.div>
                )}
              </>

            </Suspense>
            <NavHubController
              ui={ui}
              setActiveTab={handleSetActiveTab}
              activeUser={activeUser}
              hubOrder={visibleHubOrder}
              activeTab={activeTab}
              installed={moduleInstallations.installed}
              loadingModules={moduleInstallations.loading}
              pendingKeys={moduleInstallations.pendingKeys}
              walletAvailability={moduleInstallations.walletAvailability}
              moduleError={moduleInstallations.error}
              onRefreshModules={() => void moduleInstallations.refresh()}
              installModule={moduleInstallations.install}
              uninstallModule={moduleInstallations.uninstall}
              onOpenStore={() => handleSetActiveTab('MODULE_STORE')}
              showToast={showToast}
            />
          </AppShell>
        </AppGate>

        <div className="relative z-[9999]">
          <Suspense fallback={<div role="status" className="fixed bottom-4 right-4 rounded-lg bg-slate-900 p-3 text-sm text-white">Carregando…</div>}>
            <ModalHost />
          </Suspense>

          {operatorUploadStatus.state !== 'IDLE' && (
            <div className={`fixed bottom-5 left-1/2 z-[10000] flex -translate-x-1/2 items-center gap-2 rounded-lg border px-4 py-3 text-xs font-black uppercase shadow-2xl ${operatorUploadStatus.state === 'UPLOADING'
                ? 'border-amber-500/30 bg-slate-900 text-amber-300'
                : operatorUploadStatus.state === 'SUCCESS'
                  ? 'border-emerald-500/30 bg-slate-900 text-emerald-300'
                  : 'border-rose-500/30 bg-slate-900 text-rose-300'
              }`}>
              {operatorUploadStatus.state === 'UPLOADING' && <Loader2 size={16} className="animate-spin" />}
              <span>{operatorUploadStatus.message}</span>
            </div>
          )}

          <input
            type="file"
            ref={ui?.promissoriaFileInputRef}
            className="hidden"
            accept="image/*,application/pdf"
            onChange={(e) => handleOperatorFileUpload(e.target.files?.[0] as File, 'PROMISSORIA', e.currentTarget)}
          />
          <input
            type="file"
            ref={ui?.extraDocFileInputRef}
            className="hidden"
            accept="image/*,application/pdf"
            onChange={(e) => handleOperatorFileUpload(e.target.files?.[0] as File, 'CONFISSAO', e.currentTarget)}
          />
        </div>
      </ModalProvider>
    )}
  </Suspense>
);
};
