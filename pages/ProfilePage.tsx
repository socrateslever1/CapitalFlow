import { AppIcon } from '../components/icons/AppIcons';
import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { CHAT_INTEGRATION_ENABLED } from '../src/constants/featureFlags';
import { ProfileChatConnections } from '../features/profile/components/ProfileChatConnections';
import {
  AlertTriangle,
  Camera,
  CreditCard,
  DollarSign,
  FileSpreadsheet,
  FileText,
  GripVertical,
  History,
  LayoutGrid,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  Palette,
  Phone,
  RefreshCw,
  Save,
  Shield,
  User,
  Download,
  ChevronLeft,
  CreditCard as PaymentIcon,
  Loader2,
  ChevronRight,
  Clock,
  Layers,
  Settings,
  ArrowUpRight,
  BarChart3,
  CalendarRange,
  TrendingUp,
  Wallet,
} from 'lucide-react';

import type { AppTab, Loan, UserProfile, Client, CapitalSource } from '../types';
import { formatMoney, maskDocument, maskPhone } from '../utils/formatters';
import { SYSTEM_VERSION } from '../src/constants/version';
import { PageHeader } from '../components/ui/PageHeader';
import { exportLoansToExcel, exportLoansToCSV } from '../utils/loanExport';

import { useProfilePageLogic } from '../features/profile/hooks/useProfilePageLogic';
import { ProfileAuditLog } from '../features/profile/components/ProfileAuditLog';
import { ProfileChangelog } from '../features/profile/components/ProfileChangelog';
import { ProfileDangerZone } from '../features/profile/components/ProfileDangerZone';
import { InfinitePayConfig } from '../features/profile/components/InfinitePayConfig';
import { ProfileExportReports } from '../features/profile/components/ProfileExportReports';
import { AndroidQuickAccessSettings } from '../components/settings/AndroidQuickAccessSettings';
import { ChatIntegrationEntry } from '../components/settings/ChatIntegrationEntry';
import { useI18n } from '../i18n/useI18n';
import { NativeTrendChart } from '../components/dashboard/NativeDashboardCharts';
import { filterOperationalSources, isTestSource } from '../utils/testSource';
import { readLoanFundingCost } from '../domain/finance/fundingCost';
import { parseDateOnlyUTC } from '../utils/dateHelpers';
import { getInstallmentOpenAmount } from '../utils/loanStatus';
import { serverErrorMessage } from '../i18n';

interface ProfilePageProps {
  activeUser: UserProfile;
  clients: Client[];
  loans: Loan[];
  sources: CapitalSource[];

  handleLogout: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  setDonateModal: (val: boolean) => void;
  setResetDataModal: (val: boolean) => void;
  handleDeleteAccount: () => void;
  profileEditForm: UserProfile | null;
  setProfileEditForm: (val: UserProfile) => void;
  handleSaveProfile: () => void;
  handlePhotoUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleRestoreBackup: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleExportBackup: () => void;
  handleImportExcel: (e: React.ChangeEvent<HTMLInputElement>) => void;
  profilePhotoInputRef: React.RefObject<HTMLInputElement>;
  fileInputExcelRef: React.RefObject<HTMLInputElement>;
  navOrder: AppTab[];
  hubOrder: AppTab[];
  saveNavConfig: (nav: AppTab[], hub: AppTab[]) => Promise<void>;
  goBack?: () => void;
  onNavigate?: (path: string) => void;
  isStealthMode?: boolean;
}

type ProfileSection =
  | 'GENERAL'
  | 'FINANCE'
  | 'PAYMENTS'
  | 'DATA'
  | 'INTERFACE'
  | 'SECURITY'
  | 'CHANGELOG';

const SECTION_TO_PARAM: Record<ProfileSection, string> = {
  GENERAL: 'geral',
  FINANCE: 'financeiro',
  PAYMENTS: 'integracoes',
  DATA: 'dados',
  INTERFACE: 'preferencias',
  SECURITY: 'seguranca',
  CHANGELOG: 'atualizacoes',
};

const PARAM_TO_SECTION: Record<string, ProfileSection> = {
  geral: 'GENERAL',
  financeiro: 'FINANCE',
  integracoes: 'PAYMENTS',
  dados: 'DATA',
  preferencias: 'INTERFACE',
  seguranca: 'SECURITY',
  atualizacoes: 'CHANGELOG',
};

export const ProfilePage: React.FC<ProfilePageProps> = ({
  activeUser,
  handleLogout,
  showToast,
  setResetDataModal,
  handleDeleteAccount,
  profileEditForm,
  setProfileEditForm,
  handleSaveProfile,
  handlePhotoUpload,
  handleExportBackup,
  profilePhotoInputRef,
  fileInputExcelRef,
  handleRestoreBackup,
  handleImportExcel,
  loans,
  sources = [],
  navOrder,
  hubOrder,
  saveNavConfig,
  goBack,
  onNavigate,
  isStealthMode = false,
}) => {
  const { backupRestoreRef, auditLogs } = useProfilePageLogic(loans);
  const i18n = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const routerNavigate = useNavigate();
  const location = useLocation();
  const connectionsOpen = CHAT_INTEGRATION_ENABLED && searchParams.get('secao') === 'integracoes' && searchParams.get('conexao') === 'ia';
  const openConnections = () => {
    const params = new URLSearchParams(searchParams);
    params.set('secao', 'integracoes');
    params.set('conexao', 'ia');
    setSearchParams(params, { state: { profileConnectionFromIntegrations: true } });
  };
  const closeConnections = () => {
    if (location.state?.profileConnectionFromIntegrations && Number(window.history.state?.idx ?? 0) > 0) {
      routerNavigate(-1);
    } else {
      const params = new URLSearchParams(searchParams);
      params.delete('conexao');
      params.set('secao', 'integracoes');
      setSearchParams(params, { replace: true });
    }
  };

  const sectionFromUrl = PARAM_TO_SECTION[String(searchParams.get('secao') || '').toLowerCase()] || 'GENERAL';
  const [activeSection, setActiveSectionState] = useState<ProfileSection>(sectionFromUrl);
  const [sectionHistory, setSectionHistory] = useState<ProfileSection[]>([]);

  useEffect(() => {
    setActiveSectionState(sectionFromUrl);
  }, [sectionFromUrl]);

  const setActiveSection = (next: ProfileSection) => {
    if (next === activeSection) return;
    setSectionHistory((prev) => [...prev, activeSection]);
    setActiveSectionState(next);
    const params = new URLSearchParams(searchParams);
    params.delete('conexao');
    if (next === 'GENERAL') params.delete('secao');
    else params.set('secao', SECTION_TO_PARAM[next]);
    setSearchParams(params);
  };

  useEffect(() => {
    const onBack = (event: Event) => {
      if (event.defaultPrevented) return;
      if (connectionsOpen) {
        event.preventDefault();
        closeConnections();
        return;
      }
      if (sectionHistory.length > 0) {
        event.preventDefault();
        setSectionHistory((prev) => prev.slice(0, -1));
        routerNavigate(-1);
      } else if (activeSection !== 'GENERAL') {
        event.preventDefault();
        const params = new URLSearchParams(searchParams);
        params.delete('secao');
        setSearchParams(params, { replace: true });
        setActiveSectionState('GENERAL');
      }
    };
    window.addEventListener('capitalflow:back', onBack);
    return () => window.removeEventListener('capitalflow:back', onBack);
  }, [sectionHistory.length, activeSection, routerNavigate, searchParams, setSearchParams, connectionsOpen, location.state]);

  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const financeSnapshot = React.useMemo(() => {
    const testSourceIds = new Set(sources.filter(isTestSource).map((source) => String(source.id)));
    const activeLoans = loans.filter((loan) => !loan.isArchived && !testSourceIds.has(String((loan as any).sourceId || (loan as any).source_id || '')));
    const operationalSources = filterOperationalSources(sources).filter((source) => !['CARD', 'MISTO'].includes(String(source.type).toUpperCase()));
    const sourceBalance = operationalSources.reduce((sum, source) => sum + (Number(source.balance) || 0), 0);
    const openReceivables = activeLoans.reduce((sum, loan) => sum + (loan.installments || []).reduce((total, installment) => {
      return total + getInstallmentOpenAmount(installment);
    }, 0), 0);
    const projectedProfit = activeLoans.reduce((sum, loan) => sum + ((Number(loan.totalToReceive) || 0) - (Number(loan.principal) || 0) - readLoanFundingCost(loan)), 0);
    const trendMap = new Map<string, { name: string; Entradas: number; Saidas: number; sortKey: string }>();
    activeLoans.flatMap((loan) => loan.ledger || []).forEach((entry) => {
      const date = parseDateOnlyUTC(entry.date);
      if (Number.isNaN(date.getTime())) return;
      const sortKey = date.toISOString().slice(0, 7);
      const name = date.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit', timeZone: 'UTC' }).replace('.', '');
      const item = trendMap.get(sortKey) || { name, Entradas: 0, Saidas: 0, sortKey };
      const amount = Math.abs(Number(entry.amount) || 0);
      const isOut = ['LOAN_INITIAL', 'LOAN_CREATED', 'LEND_MORE', 'NOVO_APORTE', 'APORTE', 'EXPENSE', 'WITHDRAWAL', 'PROFIT_WITHDRAWAL'].includes(String(entry.type).toUpperCase()) || Number(entry.amount) < 0;
      item[isOut ? 'Saidas' : 'Entradas'] += amount;
      trendMap.set(sortKey, item);
    });
    const trend = Array.from(trendMap.values()).sort((a, b) => a.sortKey.localeCompare(b.sortKey)).slice(-6).map(({ sortKey: _sortKey, ...item }) => item);
    return { sourceBalance, openReceivables, projectedProfit, trend };
  }, [loans, sources]);

  const handleExport = async (format: 'EXCEL' | 'CSV') => {
    if (loans.length === 0) {
      showToast('Não há contratos para exportar.', 'info');
      return;
    }
    setIsExporting(true);
    try {
      if (format === 'EXCEL') {
        await exportLoansToExcel(loans, sources, 'Todos os Contratos');
        showToast('Relatório Excel (.xlsx) exportado com sucesso!', 'success');
      } else {
        exportLoansToCSV(loans, sources, 'Todos os Contratos');
        showToast('Arquivo CSV (.csv) exportado com sucesso!', 'success');
      }
      setIsExportOpen(false);
    } catch (err: any) {
      showToast(`Erro ao exportar: ${serverErrorMessage(err, 'Falha na geração')}`, 'error');
    } finally {
      setIsExporting(false);
    }
  };

  if (!profileEditForm) return null;
  if (connectionsOpen) return <ProfileChatConnections key={activeUser.id} onBack={closeConnections} />;

  return (
    <div className="space-y-5 pb-20 w-full max-w-[1500px] mx-auto animate-in fade-in">
      <input
        ref={profilePhotoInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handlePhotoUpload}
        className="sr-only"
        aria-label="Selecionar foto do perfil"
      />
      <PageHeader iconClassName="border-slate-700/70 bg-slate-900 shadow-black/30"
        icon={<AppIcon name="profile" size={28} />}
        title={<>Meu <span className="text-blue-500">Perfil</span></>}
        subtitle="Configurações da conta, integrações, financeiro e segurança"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
      {/* SIDEBAR */}
      <div className="lg:col-span-3">
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
          <div className="flex items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-800/80">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="relative group cursor-pointer shrink-0"
                onClick={() => profilePhotoInputRef.current?.click()}
              >
                <div className="w-12 h-12 bg-slate-800 rounded-full flex items-center justify-center border border-slate-700 overflow-hidden">
                  {profileEditForm.photo ? (
                    <img
                      src={profileEditForm.photo}
                      className="w-full h-full object-cover"
                      alt="Foto do perfil"
                    />
                  ) : (
                    <User size={22} className="text-slate-500" />
                  )}
                </div>
                <div className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <Camera className="text-white" size={14} />
                </div>
              </div>

              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-bold text-white truncate">
                  {profileEditForm.name}
                </h2>
                <p className="text-xs text-slate-400 truncate">
                  {profileEditForm.businessName || 'Operador'}
                </p>
                <button
                  onClick={() => profilePhotoInputRef.current?.click()}
                  className="mt-0.5 text-[11px] font-medium text-blue-400 hover:text-blue-300 transition-colors inline-flex items-center gap-1"
                >
                  <Camera size={11} /> Alterar foto
                </button>
              </div>
            </div>

            <button
              onClick={handleLogout}
              className="lg:hidden shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs font-semibold text-rose-400 hover:bg-rose-950/30 hover:border-rose-900/40 transition-colors"
            >
              <LogOut size={14} /> Sair
            </button>
          </div>

          <nav className="grid grid-cols-2 gap-1.5 lg:flex lg:flex-col lg:gap-1">
            <button
              onClick={() => setActiveSection('GENERAL')}
              className={`w-full px-3 py-2.5 rounded-lg flex items-center gap-2.5 text-xs font-semibold transition-colors ${
                activeSection === 'GENERAL'
                  ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
              }`}
            >
              <AppIcon name="profileData" size={18} />
              <span>Dados do Perfil</span>
            </button>

            <button
              onClick={() => setActiveSection('FINANCE')}
              className={`w-full px-3 py-2.5 rounded-lg flex items-center gap-2.5 text-xs font-semibold transition-colors ${
                activeSection === 'FINANCE'
                  ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
              }`}
            >
              <AppIcon name="goals" size={18} />
              <span>Financeiro & Metas</span>
            </button>

            <button
              onClick={() => setActiveSection('PAYMENTS')}
              className={`w-full px-3 py-2.5 rounded-lg flex items-center gap-2.5 text-xs font-semibold transition-colors ${
                activeSection === 'PAYMENTS'
                  ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
              }`}
            >
              <AppIcon name="payments" size={18} />
              <span>Integrações</span>
            </button>

            <button
              onClick={() => setActiveSection('DATA')}
              className={`w-full px-3 py-2.5 rounded-lg flex items-center gap-2.5 text-xs font-semibold transition-colors ${
                activeSection === 'DATA'
                  ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
              }`}
            >
              <AppIcon name="export" size={18} />
              <span>Dados & Exportação</span>
            </button>

            <button
              onClick={() => setActiveSection('INTERFACE')}
              className={`w-full px-3 py-2.5 rounded-lg flex items-center gap-2.5 text-xs font-semibold transition-colors ${
                activeSection === 'INTERFACE'
                  ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
              }`}
            >
              <AppIcon name="preferences" size={18} />
              <span>Preferências & Menus</span>
            </button>

            <button
              onClick={() => setActiveSection('SECURITY')}
              className={`w-full px-3 py-2.5 rounded-lg flex items-center gap-2.5 text-xs font-semibold transition-colors ${
                activeSection === 'SECURITY'
                  ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
              }`}
            >
              <AppIcon name="security" size={18} />
              <span>Segurança & Conta</span>
            </button>

            <button
              onClick={() => setActiveSection('CHANGELOG')}
              className={`w-full px-3 py-2.5 rounded-lg flex items-center gap-2.5 text-xs font-semibold transition-colors ${
                activeSection === 'CHANGELOG'
                  ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
              }`}
            >
              <AppIcon name="updates" size={18} />
              <span>Atualizações</span>
            </button>
          </nav>

          <button
            onClick={handleLogout}
            className="hidden lg:flex w-full mt-5 py-2.5 border border-slate-800 bg-slate-950/60 text-rose-400 rounded-lg font-semibold text-xs hover:bg-rose-950/30 hover:border-rose-900/40 transition-colors items-center justify-center gap-2"
          >
            <LogOut size={16} /> Sair do Sistema
          </button>
        </div>
      </div>

      {/* CONTEÚDO */}
      <div className="lg:col-span-9 space-y-6 lg:pr-14">
        <div className="bg-slate-900 border border-slate-800 p-4 sm:p-6 rounded-xl">
          {/* GENERAL */}
          {activeSection === 'GENERAL' && (
            <div className="space-y-6">
              <div className="flex items-center gap-2.5 pb-4 border-b border-slate-800/80">
                <User size={18} className="text-blue-400 shrink-0" />
                <div>
                  <h3 className="text-base font-bold text-white">
                    Informações Gerais
                  </h3>
                  <p className="text-xs text-slate-400">Dados cadastrais, contato e identificação do negócio.</p>
                </div>
              </div>

              {/* Identificação & Acesso */}
              <div className="space-y-3">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Identificação &amp; Acesso
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Nome de acesso (usuário)
                  </label>
                  <input
                    type="text"
                    value={profileEditForm.name || ''}
                    onChange={(e) =>
                      setProfileEditForm({
                        ...profileEditForm,
                        name: e.target.value,
                      })
                    }
                    className="w-full h-10 bg-slate-950 border border-slate-800 rounded-lg px-3 text-sm text-white font-medium outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Nome Completo
                  </label>
                  <input
                    type="text"
                    value={profileEditForm.fullName || ''}
                    onChange={(e) =>
                      setProfileEditForm({
                        ...profileEditForm,
                        fullName: e.target.value,
                      })
                    }
                    className="w-full h-10 bg-slate-950 border border-slate-800 rounded-lg px-3 text-sm text-white font-medium outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 transition-colors"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <Mail size={13} className="text-slate-400" /> E-mail
                  </label>
                  <input
                    type="email"
                    value={profileEditForm.email || ''}
                    onChange={(e) =>
                      setProfileEditForm({
                        ...profileEditForm,
                        email: e.target.value,
                      })
                    }
                    className="w-full h-10 bg-slate-950 border border-slate-800 rounded-lg px-3 text-sm text-white font-medium outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 transition-colors"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <FileText size={13} className="text-slate-400" /> CPF / CNPJ
                  </label>
                  <input
                    type="text"
                    value={profileEditForm.document || ''}
                    onChange={(e) =>
                      setProfileEditForm({
                        ...profileEditForm,
                        document: maskDocument(e.target.value),
                      })
                    }
                    className="w-full h-10 bg-slate-950 border border-slate-800 rounded-lg px-3 text-sm text-white font-medium tabular-nums outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 transition-colors"
                    placeholder="000.000.000-00"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Nome do Negócio
                  </label>
                  <input
                    type="text"
                    value={profileEditForm.businessName || ''}
                    onChange={(e) =>
                      setProfileEditForm({
                        ...profileEditForm,
                        businessName: e.target.value,
                      })
                    }
                    className="w-full h-10 bg-slate-950 border border-slate-800 rounded-lg px-3 text-sm text-white font-medium outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 transition-colors"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <Palette size={13} className="text-slate-400" /> Logo URL (Opcional)
                  </label>
                  <input
                    type="text"
                    value={profileEditForm.logoUrl || ''}
                    onChange={(e) =>
                      setProfileEditForm({
                        ...profileEditForm,
                        logoUrl: e.target.value,
                      })
                    }
                    className="w-full h-10 bg-slate-950 border border-slate-800 rounded-lg px-3 text-sm text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 transition-colors"
                    placeholder="https://..."
                  />
                </div>
                </div>
              </div>

              {/* Contato & Pagamento Manual */}
              <div className="pt-5 border-t border-slate-800/80 space-y-3">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Contato &amp; Pagamento Manual
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <Phone size={13} className="text-slate-400" /> WhatsApp de Contato
                  </label>
                  <input
                    type="text"
                    value={profileEditForm.phone || ''}
                    onChange={(e) =>
                      setProfileEditForm({
                        ...profileEditForm,
                        phone: maskPhone(e.target.value),
                      })
                    }
                    className="w-full h-10 bg-slate-950 border border-slate-800 rounded-lg px-3 text-sm text-white font-medium tabular-nums outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 transition-colors"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-blue-400 mb-1.5 flex items-center gap-1.5">
                    <MessageCircle size={13} /> WhatsApp de Suporte (Mensagens)
                  </label>
                  <input
                    type="text"
                    value={profileEditForm.contato_whatsapp || ''}
                    onChange={(e) =>
                      setProfileEditForm({
                        ...profileEditForm,
                        contato_whatsapp: maskPhone(e.target.value),
                      })
                    }
                    className="w-full h-10 bg-slate-950 border border-blue-900/50 rounded-lg px-3 text-sm text-white font-medium tabular-nums outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 transition-colors"
                    placeholder="Número para envio de cobranças"
                  />
                  <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                    Número utilizado para enviar mensagens aos clientes via WhatsApp.
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <label className="text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <CreditCard size={13} className="text-emerald-400" /> Chave PIX Padrão (Manual)
                  </label>
                  <input
                    type="text"
                    value={profileEditForm.pixKey || ''}
                    onChange={(e) =>
                      setProfileEditForm({
                        ...profileEditForm,
                        pixKey: e.target.value,
                      })
                    }
                    className="w-full h-10 bg-slate-950 border border-slate-800 rounded-lg px-3 text-sm text-emerald-400 font-medium outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/30 transition-colors"
                    placeholder="CPF, Email ou Telefone"
                  />
                  <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                    Apenas informativo para o cliente. Para <span className="text-blue-400 font-medium">baixa automática</span>, configure a aba &quot;Integrações&quot;.
                  </p>
                </div>
                </div>
              </div>

              {/* Localização */}
              <div className="pt-5 border-t border-slate-800/80 space-y-3">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Localização
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-6">
                  <label className="text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <MapPin size={13} className="text-slate-400" /> Endereço Base
                  </label>
                  <input
                    type="text"
                    value={profileEditForm.address || ''}
                    onChange={(e) =>
                      setProfileEditForm({
                        ...profileEditForm,
                        address: e.target.value,
                      })
                    }
                    className="w-full h-10 bg-slate-950 border border-slate-800 rounded-lg px-3 text-sm text-white font-medium outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 transition-colors"
                    placeholder="Rua, Número, Bairro"
                  />
                </div>

                <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-3 sm:col-span-6 sm:grid-cols-6 sm:gap-4">
                  <div className="min-w-0 sm:col-span-4">
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Cidade
                    </label>
                    <input
                      type="text"
                      value={profileEditForm.city || ''}
                      onChange={(e) =>
                        setProfileEditForm({
                          ...profileEditForm,
                          city: e.target.value,
                        })
                      }
                      className="w-full h-10 bg-slate-950 border border-slate-800 rounded-lg px-3 text-sm text-white font-medium outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 transition-colors"
                    />
                  </div>

                  <div className="min-w-0 sm:col-span-2">
                    <label className="block truncate text-xs font-semibold text-slate-300 mb-1.5">
                      Estado (UF)
                    </label>
                    <input
                      type="text"
                      value={profileEditForm.state || ''}
                      onChange={(e) =>
                        setProfileEditForm({
                          ...profileEditForm,
                          state: e.target.value.toUpperCase(),
                        })
                      }
                      maxLength={2}
                      className="w-full h-10 bg-slate-950 border border-slate-800 rounded-lg px-3 text-sm text-white font-medium text-center uppercase outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 transition-colors"
                    />
                  </div>
                </div>
                </div>
              </div>
            </div>
          )}

          {/* FINANCE */}
          {activeSection === 'FINANCE' && (
            <div className="space-y-6">
              <div className="flex items-center gap-2.5 pb-4 border-b border-slate-800/80">
                <DollarSign size={18} className="text-emerald-400 shrink-0" />
                <div>
                  <h3 className="text-base font-bold text-white">
                    Central financeira
                  </h3>
                  <p className="text-xs text-slate-400">Configurações, posição atual e próximos caminhos da operação.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <FinanceMetric label="Saldo operacional" value={financeSnapshot.sourceBalance} isStealthMode={isStealthMode} tone="blue" hint="Fontes operacionais" />
                <FinanceMetric label="A receber" value={financeSnapshot.openReceivables} isStealthMode={isStealthMode} tone="emerald" hint="Parcelas ainda abertas" />
                <FinanceMetric label="Lucro projetado" value={financeSnapshot.projectedProfit} isStealthMode={isStealthMode} tone="violet" hint="Contratos ativos" />
              </div>

              <section className="rounded-xl border border-blue-500/20 bg-blue-950/10 p-4" aria-labelledby="finance-links-title">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h4 id="finance-links-title" className="flex items-center gap-2 text-sm font-bold text-white"><Wallet size={16} className="text-blue-300" /> Visão geral da operação</h4>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">Use os módulos abaixo para investigar valores, acompanhar tendência e abrir projeções detalhadas.</p>
                  </div>
                  <button type="button" onClick={() => onNavigate?.('DASHBOARD')} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-3.5 text-xs font-bold text-white transition hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300">
                    Abrir painel <ArrowUpRight size={15} />
                  </button>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <FinanceLink icon={<CalendarRange size={16} />} label="Extrato financeiro" description="Entradas, saídas e recebíveis" onClick={() => onNavigate?.('DOSSIER')} />
                  <FinanceLink icon={<BarChart3 size={16} />} label="Balanço mensal" description="Resumo do mês no Painel" onClick={() => onNavigate?.('DASHBOARD')} />
                  <FinanceLink icon={<Wallet size={16} />} label="Minha Carteira" description="Contas e cartões" onClick={() => onNavigate?.('MY_WALLET')} />
                </div>
              </section>

              <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1.35fr_1fr]" aria-label="Indicadores financeiros">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <div><h4 className="text-sm font-bold text-white">Movimentação recente</h4><p className="mt-1 text-xs text-slate-500">Entradas e saídas dos lançamentos carregados.</p></div>
                    <TrendingUp size={17} className="text-emerald-400" aria-hidden="true" />
                  </div>
                  {financeSnapshot.trend.length ? <><NativeTrendChart data={financeSnapshot.trend} height={170} /><FinanceTrendTable data={financeSnapshot.trend} isStealthMode={isStealthMode} /></> : <FinanceEmptyState text="Ainda não há lançamentos suficientes para exibir a tendência." />}
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                  <div className="mb-4 flex items-center justify-between gap-3"><div><h4 className="text-sm font-bold text-white">Projeção de metas</h4><p className="mt-1 text-xs text-slate-500">Comparação informativa com os valores definidos abaixo.</p></div><BarChart3 size={17} className="text-violet-300" aria-hidden="true" /></div>
                  <GoalProgress label="Capital" current={financeSnapshot.sourceBalance} target={Number(profileEditForm.targetCapital) || 0} isStealthMode={isStealthMode} />
                  <GoalProgress label="Lucro" current={financeSnapshot.projectedProfit} target={Number(profileEditForm.targetProfit) || 0} isStealthMode={isStealthMode} />
                  <p className="mt-4 text-[11px] leading-relaxed text-slate-500">A projeção não altera saldos nem substitui o extrato. Os valores vêm dos dados já carregados nesta sessão.</p>
                </div>
              </section>

              <div className="border-t border-slate-800/80 pt-5">
                <h4 className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">Configurações usadas em novos contratos</h4>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
                <div className="bg-slate-950 p-3 sm:p-4 rounded-xl border border-slate-800 focus-within:border-emerald-500/60 transition-colors">
                  <label className="text-[11px] sm:text-xs font-semibold text-slate-300 block mb-2">
                    Juros (%)
                  </label>
                  <div className="flex items-baseline gap-1.5">
                    <input
                      type="number"
                      value={profileEditForm.defaultInterestRate || ''}
                      onChange={(e) =>
                        setProfileEditForm({
                          ...profileEditForm,
                          defaultInterestRate: parseFloat(e.target.value),
                        })
                      }
                      className="w-full bg-transparent text-xl font-bold tabular-nums text-emerald-400 outline-none"
                    />
                    <span className="text-sm font-semibold text-slate-500 shrink-0">%</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1.5">Aplicado por padrão em novos contratos.</p>
                </div>

                <div className="bg-slate-950 p-3 sm:p-4 rounded-xl border border-slate-800 focus-within:border-emerald-500/60 transition-colors">
                  <label className="text-[11px] sm:text-xs font-semibold text-slate-300 block mb-2">
                    Multa (%)
                  </label>
                  <div className="flex items-baseline gap-1.5">
                    <input
                      type="number"
                      value={profileEditForm.defaultFinePercent || ''}
                      onChange={(e) =>
                        setProfileEditForm({
                          ...profileEditForm,
                          defaultFinePercent: parseFloat(e.target.value),
                        })
                      }
                      className="w-full bg-transparent text-xl font-bold tabular-nums text-emerald-400 outline-none"
                    />
                    <span className="text-sm font-semibold text-slate-500 shrink-0">%</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1.5">Cobrada após o vencimento.</p>
                </div>

                <div className="bg-slate-950 p-3 sm:p-4 rounded-xl border border-slate-800 focus-within:border-emerald-500/60 transition-colors">
                  <label className="text-[11px] sm:text-xs font-semibold text-slate-300 block mb-2">
                    Mora (%)
                  </label>
                  <div className="flex items-baseline gap-1.5">
                    <input
                      type="number"
                      value={profileEditForm.defaultDailyInterestPercent || ''}
                      onChange={(e) =>
                        setProfileEditForm({
                          ...profileEditForm,
                          defaultDailyInterestPercent: parseFloat(e.target.value),
                        })
                      }
                      className="w-full bg-transparent text-xl font-bold tabular-nums text-emerald-400 outline-none"
                    />
                    <span className="text-sm font-semibold text-slate-500 shrink-0">%</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1.5">Encargo por dia de atraso.</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:gap-4 pt-5 border-t border-slate-800/80">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                    Meta de Capital (R$)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                      R$
                    </span>
                    <input
                      type="number"
                      value={profileEditForm.targetCapital || ''}
                      onChange={(e) =>
                        setProfileEditForm({
                          ...profileEditForm,
                          targetCapital: parseFloat(e.target.value),
                        })
                      }
                      className="w-full h-10 bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 text-sm text-white font-semibold tabular-nums outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/30 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                    Meta de Lucro (R$)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                      R$
                    </span>
                    <input
                      type="number"
                      value={profileEditForm.targetProfit || ''}
                      onChange={(e) =>
                        setProfileEditForm({
                          ...profileEditForm,
                          targetProfit: parseFloat(e.target.value),
                        })
                      }
                      className="w-full h-10 bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 text-sm text-white font-semibold tabular-nums outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/30 transition-colors"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* DATA */}
          {activeSection === 'DATA' && (
            <div className="space-y-6">
              <div className="flex items-center gap-2.5 pb-4 border-b border-slate-800/80">
                <FileSpreadsheet size={18} className="text-amber-400 shrink-0" />
                <div>
                  <h3 className="text-base font-bold text-white">Dados e Backup</h3>
                  <p className="text-xs text-slate-400">Exportação rápida, cópia de segurança e importação em massa.</p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="bg-emerald-950/15 border border-emerald-500/30 p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-emerald-500/60 transition-colors">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                      <h4 className="text-white font-semibold text-sm">
                        Exportar Relatório Geral (Excel / CSV)
                      </h4>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Gera uma planilha detalhada com todos os {loans.length} contratos, status, parcelas e totais formatados.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleExport('EXCEL')}
                      disabled={isExporting || loans.length === 0}
                      className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      title="Baixar planilha Excel (.xlsx)"
                    >
                      {isExporting ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}
                      <span>Excel (.xlsx)</span>
                    </button>
                    <button
                      onClick={() => handleExport('CSV')}
                      disabled={isExporting || loans.length === 0}
                      className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      title="Baixar arquivo de dados (.csv)"
                    >
                      {isExporting ? <Loader2 size={15} className="animate-spin" /> : <FileText size={15} />}
                      <span>CSV</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="bg-slate-950 border border-slate-800 p-4 rounded-xl flex flex-col justify-between gap-3 hover:border-blue-500/50 transition-colors">
                    <div>
                      <h4 className="text-white font-semibold text-sm">
                        Exportar Backup Completo
                      </h4>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                        Baixe um arquivo JSON com todos seus clientes e contratos.
                      </p>
                    </div>
                    <button
                      onClick={handleExportBackup}
                      className="w-full py-2 px-3 bg-blue-600/15 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/30 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Download size={15} />
                      <span>Exportar JSON</span>
                    </button>
                  </div>

                  <div className="bg-slate-950 border border-slate-800 p-4 rounded-xl flex flex-col justify-between gap-3 hover:border-emerald-500/50 transition-colors">
                    <div>
                      <h4 className="text-white font-semibold text-sm">
                        Importar Planilha (Excel)
                      </h4>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                        Carregue clientes em massa via arquivo .xlsx ou .csv.
                      </p>
                    </div>
                    <button
                      onClick={() => fileInputExcelRef.current?.click()}
                      className="w-full py-2 px-3 bg-emerald-600/15 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet size={15} />
                      <span>Selecionar Planilha</span>
                    </button>
                  </div>

                </div>
              </div>
              <details className="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
                <summary className="cursor-pointer text-sm font-semibold text-slate-200">Avançado — restaurar backup</summary>
                <div className="mt-3">
                  <div className="bg-slate-950 border border-slate-800 p-4 rounded-xl flex flex-col justify-between gap-3 hover:border-amber-500/50 transition-colors">
                    <div>
                      <h4 className="text-white font-semibold text-sm">
                        Restaurar do Backup
                      </h4>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                        Recupere seus dados a partir de um arquivo JSON anterior.
                      </p>
                    </div>
                    <button
                      onClick={() => backupRestoreRef.current?.click()}
                      className="w-full py-2 px-3 bg-amber-600/15 hover:bg-amber-600 text-amber-300 hover:text-white border border-amber-500/30 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <RefreshCw size={15} />
                      <span>Restaurar JSON</span>
                    </button>
                  </div>
                </div>
              </details>

              <input
                type="file"
                ref={fileInputExcelRef}
                className="hidden"
                accept=".xlsx,.csv"
                onChange={handleImportExcel}
              />
              <input
                type="file"
                ref={backupRestoreRef}
                className="hidden"
                accept=".json"
                onChange={handleRestoreBackup}
              />

              <div className="pt-6 border-t border-slate-800/80">
                <ProfileExportReports
                  loans={loans}
                  sources={sources}
                  showToast={showToast}
                  onExportBackup={handleExportBackup}
                />
              </div>
            </div>
          )}

          {/* PAYMENTS / INTEGRAÇÕES */}
          {activeSection === 'PAYMENTS' && (
             <div className="space-y-5">
                <div className="pb-3 border-b border-slate-800/80">
                  <h3 className="text-base font-semibold text-white">Integrações da conta</h3>
                  <p className="mt-0.5 text-xs text-slate-400">Checkout de cobrança, assistentes de IA e canais externos</p>
                </div>
                <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-950/50">
                  <ChatIntegrationEntry onConnect={openConnections} />
                </div>
                <details className="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-slate-200">Avançado — gateways de pagamento</summary>
                  <div className="mt-3 divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-950/50">
                    <InfinitePayConfig key={profileEditForm.id} profileId={profileEditForm.id} showToast={showToast} />
                  </div>
                  <p className="mt-2 text-xs text-slate-500">Mercado Pago e WhatsApp API seguem em revisão e não são montados aqui; configurações e cobrança automática existentes não mudam.</p>
                </details>
                <section className="space-y-2" aria-label="Recursos em revisão">
                  <h4 className="text-xs font-medium text-slate-400">Em revisão</h4>
                  <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800/70 bg-slate-950/30">
                    {([{label:'WhatsApp',description:'Integração oficial em preparação',state:'Em revisão',icon:MessageCircle},{label:'CRM',description:'Indisponível no momento',state:'Indisponível',icon:Layers}]).map(({label,description,state,icon:Icon})=>(
                      <div key={label} className="flex min-w-0 items-center justify-between gap-3 px-3.5 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Icon size={16} strokeWidth={1.75} className="shrink-0 text-slate-500" aria-hidden="true" />
                          <div className="min-w-0">
                            <span className="block text-sm font-medium text-slate-200">{label}</span>
                            <span className="block text-xs text-slate-500">{description}</span>
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-500">{state}</span>
                      </div>
                    ))}
                  </div>
                </section>
             </div>
          )}

          {/* INTERFACE */}
          {activeSection === 'INTERFACE' && (
            <div className="space-y-6">
              <div className="flex items-center gap-2.5 pb-4 border-b border-slate-800/80">
                <Settings size={18} className="text-blue-400 shrink-0" />
                <div>
                  <h3 className="text-base font-bold text-white">Preferências e Menus</h3>
                  <p className="text-xs text-slate-400">Atalhos do aparelho e ordem das abas. Idioma: português (Brasil).</p>
                </div>
              </div>
              <AndroidQuickAccessSettings />
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-blue-400">
                  <GripVertical size={16} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white">Ordem das abas</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    Organize a posição dos botões diretamente na barra de navegação: toque no ícone de grade no canto da barra superior (Web) ou da barra inferior (Mobile), arraste os botões e clique em <span className="font-semibold text-slate-200">Concluir</span>.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* SECURITY & DANGER */}
          {activeSection === 'SECURITY' && (
            <div className="space-y-6">
              <div className="flex items-center gap-2.5 pb-4 border-b border-slate-800/80">
                <Shield size={18} className="text-blue-400 shrink-0" />
                <div>
                  <h3 className="text-base font-bold text-white">
                    Segurança e Conta
                  </h3>
                  <p className="text-xs text-slate-400">Histórico de auditoria e ações críticas da conta.</p>
                </div>
              </div>
              <ProfileAuditLog logs={auditLogs} />
              <div className="pt-5 border-t border-slate-800/80">
                <ProfileDangerZone
                  onResetData={() => setResetDataModal(true)}
                  onDeleteAccount={handleDeleteAccount}
                />
              </div>
            </div>
          )}

          {/* CHANGELOG / HISTÓRICO DE ATUALIZAÇÕES */}
          {activeSection === 'CHANGELOG' && <ProfileChangelog />}

          {/* SALVAR */}
          {(activeSection === 'GENERAL' || activeSection === 'FINANCE') && (
            <div className="mt-6 pt-5 border-t border-slate-800 flex justify-end">
              <button
                onClick={handleSaveProfile}
                className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-bold text-xs tracking-wide shadow-lg shadow-blue-900/20 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save size={15} /> Salvar Alterações
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  </div>
  );
};

function FinanceMetric({ label, value, hint, tone, isStealthMode }: { label: string; value: number; hint: string; tone: 'blue' | 'emerald' | 'violet'; isStealthMode: boolean }) {
  const toneClass = { blue: 'text-blue-300', emerald: 'text-emerald-300', violet: 'text-violet-300' }[tone];
  return <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
    <p className={`mt-2 text-xl font-bold tabular-nums ${toneClass}`}>{formatMoney(value, isStealthMode)}</p>
    <p className="mt-1 text-[11px] text-slate-500">{hint}</p>
  </div>;
}

function FinanceLink({ icon, label, description, onClick }: { icon: React.ReactNode; label: string; description: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="flex min-h-16 items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-left transition hover:border-blue-500/50 hover:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300">
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-800 text-blue-300">{icon}</span>
    <span className="min-w-0 flex-1"><span className="block text-xs font-bold text-slate-100">{label}</span><span className="mt-0.5 block text-[11px] text-slate-500">{description}</span></span>
    <ArrowUpRight size={15} className="shrink-0 text-slate-500" aria-hidden="true" />
  </button>;
}

function GoalProgress({ label, current, target, isStealthMode }: { label: string; current: number; target: number; isStealthMode: boolean }) {
  const progress = target > 0 ? Math.min(100, Math.max(0, (current / target) * 100)) : 0;
  return <div className="mb-4 last:mb-0">
    <div className="mb-1.5 flex items-center justify-between gap-3 text-xs"><span className="font-semibold text-slate-300">{label}</span><span className="tabular-nums text-slate-500">{target > 0 ? `${Math.round(progress)}%` : 'Sem meta'}</span></div>
    <div className="h-2 overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-label={`Progresso da meta de ${label}`} aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-gradient-to-r from-blue-500 to-emerald-400 transition-all" style={{ width: `${progress}%` }} /></div>
    <div className="mt-1 flex justify-between text-[10px] text-slate-500"><span>{formatMoney(current, isStealthMode)}</span><span>{target > 0 ? formatMoney(target, isStealthMode) : 'Defina uma meta'}</span></div>
  </div>;
}

function FinanceTrendTable({ data, isStealthMode }: { data: Array<{ name: string; Entradas: number; Saidas: number }>; isStealthMode: boolean }) {
  return <details className="mt-2 text-xs text-slate-400">
    <summary className="cursor-pointer text-[11px] font-semibold text-slate-500 underline decoration-slate-700 underline-offset-4">Ver valores do gráfico</summary>
    <table className="mt-2 w-full text-left"><caption className="sr-only">Valores mensais de entradas e saídas</caption><thead><tr className="text-[10px] uppercase tracking-wide text-slate-600"><th className="py-1 font-semibold">Mês</th><th className="py-1 text-right font-semibold">Entradas</th><th className="py-1 text-right font-semibold">Saídas</th></tr></thead><tbody>{data.map((item) => <tr key={item.name} className="border-t border-slate-800/70"><th scope="row" className="py-1 font-medium text-slate-400">{item.name}</th><td className="py-1 text-right tabular-nums">{formatMoney(item.Entradas, isStealthMode)}</td><td className="py-1 text-right tabular-nums">{formatMoney(item.Saidas, isStealthMode)}</td></tr>)}</tbody></table>
  </details>;
}

function FinanceEmptyState({ text }: { text: string }) {
  return <div className="grid min-h-[170px] place-items-center rounded-lg border border-dashed border-slate-800 px-6 text-center text-xs text-slate-500">{text}</div>;
}
