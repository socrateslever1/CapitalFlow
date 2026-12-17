import type { AgreementReceiptDestination } from '../features/agreements/components/AgreementReceiptDestinationDialog';

import { AppIcon } from '../components/icons/AppIcons';
import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { BarChart3, Banknote, CheckCircle2, Briefcase, PieChart as PieIcon, TrendingUp, Users, Calendar, Percent, ShieldAlert, Skull } from '../components/icons/brandIcons';
import { Loan, CapitalSource, LedgerEntry, Agreement, AgreementInstallment, SortOption, UserProfile, Installment } from '../types';
import { LoanCard } from '../components/cards/LoanCard';
import { ClientGroupCard } from '../components/cards/ClientGroupCard';
import { StatCard } from '../components/StatCard';
import { ProfitCard } from '../components/cards/ProfitCard';
import { resolveProfitBalance } from '../utils/profitBalance';
import { DashboardAlerts } from '../features/dashboard/DashboardAlerts';
import { DashboardControls } from '../components/dashboard/DashboardControls';
import { AIBalanceInsight } from '../features/dashboard/AIBalanceInsight';
import { formatMoney } from '../utils/formatters';
import { groupLoansByClient } from '../domain/dashboard/loanGrouping';
import { NativeDonutChart, NativeTrendChart } from '../components/dashboard/NativeDashboardCharts';
import { MonthlyBalanceReport } from '../features/reports/components/MonthlyBalanceReport';
import type { InstallmentPaymentHandler } from '../components/cards/components/InstallmentReceiptModel';

const getDashboardColumnCount = () => {
  if (typeof window === 'undefined') return 1;
  if (window.matchMedia('(min-width: 1536px)').matches) return 3;
  if (window.matchMedia('(min-width: 1280px)').matches) return 2;
  return 1;
};

const useDashboardColumnCount = () => {
  const [columnCount, setColumnCount] = useState(getDashboardColumnCount);

  useEffect(() => {
    let frameId = 0;
    const updateColumnCount = () => {
      window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(() => {
        setColumnCount((current) => {
          const next = getDashboardColumnCount();
          return current === next ? current : next;
        });
      });
    };

    window.addEventListener('resize', updateColumnCount, { passive: true });
    return () => {
      window.removeEventListener('resize', updateColumnCount);
      window.cancelAnimationFrame(frameId);
    };
  }, []);

  return columnCount;
};

const ContractCardSkeleton: React.FC<{ index: number }> = ({ index }) => (
  <div
    className="cf-contract-card-enter mb-4 break-inside-avoid rounded-lg border border-slate-800 bg-slate-900 p-3"
    style={{ animationDelay: `${index * 45}ms` }}
  >
    <div className="flex min-h-[7.25rem] flex-col justify-between gap-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="h-11 w-11 shrink-0 animate-pulse rounded-lg bg-slate-800" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-3 w-32 max-w-full animate-pulse rounded bg-slate-800" />
            <div className="flex gap-1.5">
              <div className="h-4 w-16 animate-pulse rounded bg-slate-800/80" />
              <div className="h-4 w-12 animate-pulse rounded bg-slate-800/80" />
            </div>
          </div>
        </div>
        <div className="h-5 w-14 animate-pulse rounded-md bg-slate-800" />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 border-t border-slate-800/30 pt-2">
        <div className="space-y-1.5">
          <div className="h-2 w-16 animate-pulse rounded bg-slate-800" />
          <div className="h-2 w-24 animate-pulse rounded bg-slate-800/80" />
        </div>
        <div className="h-5 w-24 animate-pulse rounded bg-slate-800" />
      </div>
    </div>
  </div>
);

const ContractCardsSkeleton: React.FC = () => (
  <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2 2xl:grid-cols-3" aria-label="Carregando contratos">
    {Array.from({ length: 9 }).map((_, index) => (
      <ContractCardSkeleton key={index} index={index} />
    ))}
  </div>
);

interface DashboardPageProps {
  loans: Loan[];
  sources: CapitalSource[];
  filteredLoans: Loan[];
  stats: any;
  profileId: string;
  onOpenReports?: () => void;
  activeUser: UserProfile | null;
  staffMembers: UserProfile[];
  selectedStaffId: string;
  onStaffChange: (id: string) => void;
  mobileDashboardTab: 'CONTRACTS' | 'BALANCE';
  setMobileDashboardTab: (val: 'CONTRACTS' | 'BALANCE') => void;
  statusFilter: 'TODOS' | 'ATRASADOS' | 'EM_DIA' | 'PAGOS' | 'ARQUIVADOS' | 'ATRASO_CRITICO' | 'RENEGOCIADO' | 'PRAZO_EXTRA';
  setStatusFilter: (val: any) => void;
  sortOption: SortOption;
  setSortOption: (val: SortOption) => void;
  searchTerm: string;
  setSearchTerm: (val: string) => void;
  selectedLoanId: string | null;
  setSelectedLoanId: (val: string | null) => void;
  onEdit: (loan: Loan) => void;
  onMessage: (loan: Loan) => void;
  onArchive: (loan: Loan) => void;
  onRestore: (loan: Loan) => void;
  onDelete: (loan: Loan) => void;
  onActivate: (loan: Loan) => void;
  onNote: (loan: Loan) => void;
  onPortalLink: (loan: Loan) => void;
  onUploadPromissoria: (loan: Loan) => void;
  onUploadDoc: (loan: Loan) => void;
  onViewPromissoria: (url: string) => void;
  onViewDoc: (url: string) => void;
  onReviewSignal: (id: string, status: 'APROVADO' | 'NEGADO') => void;
  onOpenComprovante: (url: string) => void;
  onReverseTransaction: (transaction: LedgerEntry, loan: Loan) => void;
  onOpenReceipt?: (transaction: LedgerEntry, loan: Loan) => void;
  setWithdrawModal: (open: boolean) => void;
  showToast: (msg: string, type?: 'error'|'success') => void;
  isStealthMode: boolean;
  onRenegotiate: (loan: Loan | Loan[]) => void;
  onNewAporte: (loan: Loan) => void;
  onMarkAsBilled: (loan: Loan) => void | Promise<void>;
  onAgreementPayment: (loan: Loan, agreement: Agreement, inst: AgreementInstallment, amount?: number, forgiveLateFee?: boolean, destination?: AgreementReceiptDestination) => boolean | void | Promise<boolean | void>;
  onReverseAgreementPayment: (loan: Loan, agreement: Agreement, inst: AgreementInstallment) => void;
  onInstallmentPayment?: InstallmentPaymentHandler;
  onReverseInstallmentPayment?: (loan: Loan, inst: Installment) => void;
  onNavigate: (path: string) => void;
  onOpenClient?: (clientId: string | null | undefined, clientName: string) => void;
  onRefresh: () => void;
  ui: any;
  loanCtrl: any;
  isLoadingData?: boolean;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  loans, sources, filteredLoans, stats, activeUser, profileId, onOpenReports, staffMembers, selectedStaffId, onStaffChange,
  mobileDashboardTab, setMobileDashboardTab, statusFilter, setStatusFilter, sortOption, setSortOption,
  searchTerm, setSearchTerm, selectedLoanId, setSelectedLoanId, onEdit, onMessage, onArchive, onRestore,
  onDelete, onActivate, onNote, onPortalLink, onUploadPromissoria, onUploadDoc, onViewPromissoria,
  onViewDoc, onReviewSignal, onOpenComprovante, onReverseTransaction, onOpenReceipt, setWithdrawModal, showToast,
  isStealthMode, onRenegotiate, onNewAporte, onMarkAsBilled, onAgreementPayment, onReverseAgreementPayment, onInstallmentPayment, onReverseInstallmentPayment, onNavigate, onOpenClient, onRefresh, ui, loanCtrl, isLoadingData = false
}) => {

  // Agrupa os empréstimos filtrados por cliente, respeitando a ordenação selecionada
  const groupedLoans = useMemo(() => groupLoansByClient(filteredLoans, sortOption), [filteredLoans, sortOption]);
  const dashboardColumnCount = useDashboardColumnCount();
  const groupedLoanColumns = useMemo(() => {
    const columns = Array.from({ length: dashboardColumnCount }, () => [] as typeof groupedLoans);
    groupedLoans.forEach((group, index) => columns[index % dashboardColumnCount].push(group));
    return columns;
  }, [dashboardColumnCount, groupedLoans]);
  const isInitialContractsLoading = isLoadingData && loans.length === 0 && groupedLoans.length === 0;

  // Objeto com todas as props necessárias para o LoanCard (para passar via drill-down)
  const loanCardProps = {
      sources, activeUser, selectedLoanId, setSelectedLoanId, onEdit, onMessage, onArchive,
      onRestore, onDelete, onActivate, onNote, onPortalLink, onUploadPromissoria, onUploadDoc,
      onViewPromissoria, onViewDoc, onReviewSignal, onOpenComprovante, onReverseTransaction, onOpenReceipt,
      onRenegotiate, onNewAporte, onMarkAsBilled, onAgreementPayment, onReverseAgreementPayment, onInstallmentPayment, onReverseInstallmentPayment,
      onToggleCapitalOnly: loanCtrl.handleToggleCapitalOnlyRecovery,
      onNavigate: (id: string) => onNavigate(`/contrato/${id}`),
      onLegalDocument: onNavigate,
      onRefresh, isStealthMode
  };

  return (
    <div className="flex flex-col gap-6 lg:min-h-0 lg:flex-1">
      <div className="md:hidden cf-seg cf-dashboard-mobile-switch">
          <button onClick={() => setMobileDashboardTab('CONTRACTS')} type="button" data-active={mobileDashboardTab === 'CONTRACTS'} className="cf-seg-tab">
            <AppIcon name="contracts" size={20} muted={mobileDashboardTab !== 'CONTRACTS'} /> Contratos
          </button>
          <button onClick={() => setMobileDashboardTab('BALANCE')} type="button" data-active={mobileDashboardTab === 'BALANCE'} className="cf-seg-tab">
            <AppIcon name="reports" size={20} muted={mobileDashboardTab !== 'BALANCE'} /> Balanço
          </button>
      </div>

      <div className="flex flex-col gap-6 sm:gap-8 lg:min-h-0 lg:flex-1 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_minmax(0,1fr)] lg:items-stretch lg:gap-x-8 lg:gap-y-8">
          <div className={`flex-1 min-w-0 space-y-6 sm:space-y-8 lg:contents lg:space-y-0 ${mobileDashboardTab === 'BALANCE' ? 'hidden md:block' : ''}`}>
              <div data-dashboard-filters className="min-w-0 space-y-6 sm:space-y-8 lg:col-start-1 lg:row-start-1">
              <DashboardControls
                statusFilter={statusFilter} setStatusFilter={setStatusFilter}
                sortOption={sortOption} setSortOption={setSortOption}
                searchTerm={searchTerm} setSearchTerm={setSearchTerm}
                showToast={showToast}
                isMaster={activeUser?.accessLevel === 'ADMIN'}
                staffMembers={staffMembers}
                selectedStaffId={selectedStaffId}
                onStaffChange={onStaffChange}
                filteredLoans={filteredLoans}
                allLoans={loans}
                sources={sources}
              />
              </div>

              <div data-dashboard-contracts className="min-w-0 lg:col-start-1 lg:row-start-2 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pb-12">
              {/* Lista de Contratos: Renderização Agrupada */}
              {groupedLoans.length > 0 ? (
                  <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2 2xl:grid-cols-3 cf-cards-flash">
                      {groupedLoanColumns.map((column, columnIndex) => (
                          <div key={columnIndex} className="flex min-w-0 flex-col gap-3">
                              {column.map((group) => {
                                  const isOverdueGroup = group.status === 'LATE' || group.status === 'CRITICAL';
                                  return (
                                      <div
                                        key={group.id}
                                        className={`w-full min-w-0 rounded-lg ${isOverdueGroup ? 'cf-overdue-container-pulse' : ''}`}
                                      >
                                          <ClientGroupCard
                                              group={group}
                                              passThroughProps={loanCardProps}
                                              isStealthMode={isStealthMode}
                                              onOpenClient={onOpenClient}
                                          />
                                      </div>
                                  );
                              })}
                          </div>
                      ))}
                  </div>
              ) : (
                  // Empty State Otimizado
                  <div className="flex flex-col items-center justify-center py-20 px-6 bg-slate-900/50 border border-dashed border-slate-800 rounded-lg text-center mt-4">
                      <div className="w-20 h-20 bg-slate-900 rounded-lg flex items-center justify-center mb-6 shadow-2xl shadow-black/50 border border-slate-800 rotate-3 transition-transform hover:rotate-6">
                          <BarChart3 className="w-8 h-8 text-slate-500" />
                      </div>
                      <h3 className="text-white font-black uppercase text-lg mb-2">Nenhum contrato encontrado</h3>
                      <p className="text-slate-500 text-xs font-medium max-w-sm leading-relaxed">
                          Não encontramos registros com os filtros atuais. <br/>
                          Limpe a busca ou inicie uma nova operação.
                      </p>
                  </div>
              )}
              </div>
          </div>

          <aside className={`w-full lg:w-80 shrink-0 min-w-0 space-y-5 sm:space-y-6 lg:contents lg:space-y-0 ${mobileDashboardTab === 'CONTRACTS' ? 'hidden md:block' : ''}`}>
              <div data-dashboard-indicator-heading className="flex items-center justify-between px-3 py-2 bg-slate-900/60 border border-slate-800/80 rounded-lg lg:col-start-2 lg:row-start-1 lg:self-stretch">
                  <div className="flex items-center gap-2">
                      <div className="p-1.5 rounded-md bg-slate-900 border border-slate-700/70">
                          <AppIcon name="trend" size={18} />
                      </div>
                      <div className="flex flex-col">
                          <h2 className="text-xs font-black uppercase tracking-wider text-slate-200 leading-none">Balanço Financeiro</h2>
                          <span className="text-[9px] font-semibold text-slate-400">Indicadores operacionais</span>
                      </div>
                  </div>
                  <button
                    onClick={loanCtrl.handleRecalculateAll}
                    disabled={ui.isProcessingPayment}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800/80 border border-slate-700/60 text-[10px] font-bold uppercase tracking-wider text-slate-300 hover:text-white hover:bg-slate-700 transition-colors disabled:opacity-50"
                    title="Recalcular indicadores e juros em tempo real"
                  >
                    <RefreshCw size={11} className={ui.isProcessingPayment ? 'animate-spin' : ''} />
                    Recalcular
                  </button>
              </div>

              <div data-dashboard-indicators className="min-w-0 space-y-5 sm:space-y-6 lg:col-start-2 lg:row-start-2 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pb-12">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">

                  {/* CARD CAPITAL NA RUA */}
                  <StatCard
                    variant="compact"
                    title="Capital na Rua"
                    value={`R$ ${stats.totalLent.toLocaleString()}`}
                    rawValue={stats.totalLent}
                    icon={<Banknote size={16} />}
                    target={activeUser?.targetCapital}
                    current={stats.totalLent}
                    isStealthMode={isStealthMode}
                    indicatorColor="bg-blue-500"
                    footer={
                        <>
                            <div className="flex items-center gap-1.5 text-blue-400">
                                <Users size={10}/>
                                <span className="text-[9px] font-black uppercase">{stats.activeCount} Contratos Ativos</span>
                            </div>
                        </>
                    }
                  />

                  {/* CARD RECEBIDO TOTAL */}
                  <StatCard
                    variant="compact"
                    title="Lucro Realizado"
                    value={`R$ ${stats.totalReceived.toLocaleString()}`}
                    rawValue={stats.totalReceived}
                    icon={<CheckCircle2 size={16} />}
                    isStealthMode={isStealthMode}
                    indicatorColor="bg-purple-500"
                    footer={
                        <>
                            <div className="flex items-center gap-1.5 text-purple-400">
                                <Calendar size={10}/>
                                <span className="text-[9px] font-black uppercase">+ {formatMoney(stats.receivedThisMonth, isStealthMode)} Lucro Mês</span>
                            </div>
                        </>
                    }
                  />

                  {/* CARD LUCRO TOTAL ESTIMADO */}
                  <StatCard
                    variant="compact"
                    title="Lucro Total (Est.)"
                    value={`R$ ${stats.expectedProfit.toLocaleString()}`}
                    rawValue={stats.expectedProfit}
                    icon={<Briefcase size={16} />}
                    target={activeUser?.targetProfit}
                    current={stats.expectedProfit}
                    isStealthMode={isStealthMode}
                    indicatorColor="bg-amber-500"
                    footer={
                        <>
                            <div className="flex items-center gap-1.5 text-amber-400">
                                <Percent size={10}/>
                                <span className="text-[9px] font-black uppercase">Retorno Est. {stats.roi.toFixed(1)}%</span>
                            </div>
                        </>
                    }
                  />

                  {/* CARD EXPOSIÇÃO AO RISCO */}
                  {(stats.totalAtRisk > 0 || stats.potentialDefaulterCount > 0) && (
                    <StatCard
                      variant="compact"
                      title="Exposição ao Risco"
                      value={`R$ ${stats.totalAtRisk.toLocaleString()}`}
                      rawValue={stats.totalAtRisk}
                      icon={<ShieldAlert size={16} />}
                      isStealthMode={isStealthMode}
                      indicatorColor="bg-rose-500"
                      footer={
                          <>
                              <div className="flex items-center gap-1.5 text-rose-400">
                                  <Skull size={10}/>
                                  <span className="text-[9px] font-black uppercase">{stats.potentialDefaulterCount} Potenciais Calotes</span>
                              </div>
                          </>
                      }
                    />
                  )}

                  {/* CARD LUCRO DISPONÍVEL */}
                  {(() => {
                    const profitPosition = resolveProfitBalance(sources, activeUser);
                    return (
                      <ProfitCard
                        variant="compact"
                        balance={stats.interestBalance}
                        hasProfitSource={profitPosition.mode === 'SOURCE'}
                        sourceName={profitPosition.primarySource?.name ?? null}
                        onWithdraw={() => ui.openModal('WITHDRAW')}
                        isStealthMode={isStealthMode}
                      />
                    );
                  })()}
              </div>

              {activeUser?.id === profileId && profileId && (
                <div className="space-y-2" data-dashboard-balance>
                  <MonthlyBalanceReport profileId={profileId} loans={loans} sources={sources}
                    compact isStealthMode={isStealthMode} onOpenLoan={id=>onNavigate(`/contrato/${id}`)} />
                  {onOpenReports && <button type="button" onClick={onOpenReports}
                    className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-blue-500/30 bg-blue-600/10 px-3 py-2 text-xs font-bold text-blue-300">
                    Histórico mensal completo <AppIcon name="dashboard" size={16} />
                  </button>}
                </div>
              )}

              <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 flex flex-col items-center shadow-xl group hover:border-slate-700 transition-all">
                  <div className="flex items-center justify-between w-full mb-6">
                      <h3 className="card-title font-black uppercase text-slate-500 group-hover:text-slate-400 transition-colors flex items-center gap-3">
                          <div className="p-1.5 rounded-lg bg-slate-950 border border-slate-700/70">
                              <AppIcon name="reports" size={18} />
                          </div>
                          Saúde da Carteira
                      </h3>
                      <span className="text-[9px] font-black text-slate-600 uppercase">{stats.activeCount} contratos · tempo real</span>
                  </div>

                  <p className="mb-4 w-full text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Contagem por contrato · Atrasados inclui críticos
                  </p>

                  <NativeDonutChart data={stats.pieData} />

                  <div className="flex items-center justify-between w-full mb-4 mt-8 pt-6 border-t border-slate-800/50">
                      <h3 className="card-title font-black uppercase text-slate-500 group-hover:text-slate-400 transition-colors flex items-center gap-3">
                          <div className="p-1.5 rounded-lg bg-slate-950 border border-slate-700/70">
                              <AppIcon name="growth" size={18} />
                          </div>
                          Evolução (6 Meses)
                      </h3>
                  </div>

                  <div className="mb-4 w-full">
                      <NativeTrendChart data={stats.lineChartData} />
                  </div>
              </div>

              <AIBalanceInsight loans={loans} sources={sources} activeUser={activeUser} stats={stats} profileId={profileId} isStealthMode={isStealthMode} />
              </div>
          </aside>
      </div>
    </div>
  );
};
