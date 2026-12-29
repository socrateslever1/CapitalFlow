
import { AppIcon } from '../../components/icons/AppIcons';
import React, { useEffect, useState, useRef } from 'react';
import { ShieldAlert, ArrowDownWideNarrow, Search, X, Users, ChevronDown, AlertTriangle, RefreshCw, CheckCircle2, DollarSign, Archive, Download, FileSpreadsheet, FileText, Loader2, SlidersHorizontal, Plus } from 'lucide-react';
import { SortOption, UserProfile, Loan, CapitalSource } from '../../types';
import { translateFilter } from '../../utils/translationHelpers';
import { exportLoansToExcel, exportLoansToCSV } from '../../utils/loanExport';
import { filterLoans } from '../../domain/filters/loanFilters';
import { SelectOptionList } from '../ui/SelectOptionList';
import { serverErrorMessage } from '../../i18n';

interface DashboardControlsProps {
    statusFilter: string;
    setStatusFilter: (val: any) => void;
    sortOption: SortOption;
    setSortOption: (val: SortOption) => void;
    searchTerm: string;
    setSearchTerm: (val: string) => void;
    showToast: (msg: string, type?: any) => void;
    staffMembers?: UserProfile[];
    selectedStaffId: string;
    onStaffChange: (id: string) => void;
    isMaster: boolean;
    filteredLoans?: Loan[];
    /** Todos os contratos visíveis, para a contagem do filtro de prazo extra. */
    allLoans?: Loan[];
    sources?: CapitalSource[];
}

export const DashboardControls: React.FC<DashboardControlsProps> = ({
    statusFilter, setStatusFilter, sortOption, setSortOption, searchTerm, setSearchTerm, showToast,
    staffMembers = [], selectedStaffId, onStaffChange, isMaster, filteredLoans = [], allLoans = [], sources = []
}) => {
    const extraTermCount = React.useMemo(
        () => filterLoans(allLoans, '', 'PRAZO_EXTRA', undefined, sources).length,
        [allLoans, sources],
    );
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const [isSortOpen, setIsSortOpen] = useState(false);
    const [isExportOpen, setIsExportOpen] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [isToolsExpanded, setIsToolsExpanded] = useState(false);
    const searchInputRef = useRef<HTMLInputElement>(null);

    // O IME reduz o visualViewport depois do foco. Mantém a pesquisa visível
    // dentro do <main> rolável e libera a navegação se o teclado for fechado
    // pelo botão Voltar do Android sem disparar blur automaticamente.
    useEffect(() => {
        if (!isSearchOpen) return;
        const viewport = window.visualViewport;
        const initialHeight = viewport?.height ?? window.innerHeight;
        let keyboardWasVisible = false;
        let frame: number | null = null;

        const onViewportResize = () => {
            if (frame !== null) window.cancelAnimationFrame(frame);
            frame = window.requestAnimationFrame(() => {
                frame = null;
                const input = searchInputRef.current;
                if (!input || document.activeElement !== input) return;
                const visibleHeight = viewport?.height ?? window.innerHeight;
                if (visibleHeight < initialHeight - 128) keyboardWasVisible = true;
                if (keyboardWasVisible && visibleHeight >= initialHeight - 72) {
                    input.blur();
                    return;
                }
                input.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
            });
        };

        viewport?.addEventListener('resize', onViewportResize);
        window.addEventListener('resize', onViewportResize);
        onViewportResize();
        return () => {
            viewport?.removeEventListener('resize', onViewportResize);
            window.removeEventListener('resize', onViewportResize);
            if (frame !== null) window.cancelAnimationFrame(frame);
        };
    }, [isSearchOpen]);

    const handleExport = async (format: 'EXCEL' | 'CSV') => {
        if (!filteredLoans || filteredLoans.length === 0) {
            showToast('Nenhum contrato encontrado no filtro atual para exportar.', 'warning');
            return;
        }

        try {
            setIsExporting(true);
            const activeFilterLabel = translateFilter(statusFilter);
            if (format === 'EXCEL') {
                await exportLoansToExcel(filteredLoans, sources, activeFilterLabel);
                showToast(`Relatório Excel exportado com sucesso (${filteredLoans.length} contratos)!`, 'success');
            } else {
                exportLoansToCSV(filteredLoans, sources, activeFilterLabel);
                showToast(`Relatório CSV exportado com sucesso (${filteredLoans.length} contratos)!`, 'success');
            }
            setIsExportOpen(false);
        } catch (error: any) {
            console.error('[DashboardControls] Erro ao exportar:', error);
            showToast('Erro ao exportar: ' + (serverErrorMessage(error, 'Falha inesperada')), 'error');
        } finally {
            setIsExporting(false);
        }
    };

    // Lógica de arrastar para rolar (Drag to Scroll)
    const scrollRef = useRef<HTMLDivElement>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [startX, setStartX] = useState(0);
    const [scrollLeft, setScrollLeft] = useState(0);
    const [dragDistance, setDragDistance] = useState(0);

    const handleMouseDown = (e: React.MouseEvent) => {
        if (!scrollRef.current) return;
        setIsDragging(true);
        setStartX(e.pageX - scrollRef.current.offsetLeft);
        setScrollLeft(scrollRef.current.scrollLeft);
        setDragDistance(0);
    };

    const handleMouseLeave = () => {
        setIsDragging(false);
    };

    const handleMouseUp = () => {
        setIsDragging(false);
    };

    const handleMouseMove = (e: React.MouseEvent) => {
        if (!isDragging || !scrollRef.current) return;
        e.preventDefault();
        const x = e.pageX - scrollRef.current.offsetLeft;
        const walk = (x - startX) * 2; // Velocidade da rolagem
        scrollRef.current.scrollLeft = scrollLeft - walk;
        setDragDistance(Math.abs(x - startX));
    };

    return (
        <div className="flex flex-col gap-3 relative z-30">
            {/* Seletor de Equipe (Apenas Master) */}
            {isMaster && staffMembers.length > 1 && (
                <div className="flex items-start gap-2 mb-2">
                    <div className="mt-1 p-2 bg-indigo-600 rounded-lg text-white shadow-lg shadow-indigo-600/20 shrink-0">
                        <Users size={16}/>
                    </div>
                    <div className="flex-1 min-w-0">
                        <SelectOptionList
                            ariaLabel="Visualizar equipe"
                            value={selectedStaffId}
                            options={[
                                { value: 'ALL', label: 'Toda a Equipe', subtitle: 'Todos os operadores', group: 'Visão geral' },
                                ...staffMembers.map(s => ({
                                    value: s.id,
                                    label: s.name,
                                    subtitle: 'Operador',
                                    group: 'Colaboradores',
                                })),
                            ]}
                            onChange={onStaffChange}
                        />
                    </div>
                </div>
            )}

            <div className="flex items-center gap-2 sm:gap-3 w-full">
                {/* Controles de Busca, Ordenação e Exportação com botão de expansão no mobile */}
                <div className="flex items-center gap-1.5 flex-shrink-0">
                    {/* Botão híbrido (+) no mobile que expande/recolhe os utilitários na mesma linha */}
                    <button
                        type="button"
                        onClick={() => {
                            const next = !isToolsExpanded;
                            setIsToolsExpanded(next);
                            if (!next) {
                                setIsSearchOpen(false);
                                setIsSortOpen(false);
                                setIsExportOpen(false);
                            }
                        }}
                        className={`sm:hidden p-2.5 rounded-lg border transition-all flex items-center justify-center ${
                            isToolsExpanded || isSearchOpen || isSortOpen || isExportOpen
                                ? 'bg-gradient-to-br from-blue-600 to-blue-700 border-blue-500 text-white shadow-lg shadow-blue-600/20'
                                : 'bg-slate-900 border-slate-800 text-slate-400 hover:bg-slate-800'
                        }`}
                        title={isToolsExpanded ? 'Ocultar opções de busca e ordenação' : 'Abrir busca, ordenação e exportação'}
                        aria-label="Opções e ferramentas"
                        aria-expanded={isToolsExpanded}
                    >
                        {isToolsExpanded ? (
                            <X size={18} className="transition-transform duration-200" />
                        ) : (
                            <SlidersHorizontal size={18} className="transition-transform duration-200" />
                        )}
                    </button>

                    {/* As 3 opções: abertas diretamente em desktop, e animadas/expandidas para a direita no mobile */}
                    <div className={`${isToolsExpanded ? 'flex' : 'hidden'} sm:flex items-center gap-1.5 animate-in slide-in-from-left-2 duration-150`}>
                        <button
                            onClick={() => { setIsSearchOpen(!isSearchOpen); setIsSortOpen(false); setIsExportOpen(false); }}
                            className={`p-2.5 rounded-lg border transition-all ${isSearchOpen ? 'bg-gradient-to-br from-blue-600 to-blue-700 border-blue-500 text-white shadow-lg shadow-blue-600/20' : 'bg-slate-900 border-slate-800 text-slate-400 hover:bg-slate-800'}`}
                            title="Buscar por nome ou CPF/CNPJ"
                            aria-label="Buscar"
                        >
                            <Search size={18} />
                        </button>
                        <button
                            onClick={() => { setIsSortOpen(!isSortOpen); setIsSearchOpen(false); setIsExportOpen(false); }}
                            className={`p-2.5 rounded-lg border transition-all ${isSortOpen ? 'bg-gradient-to-br from-blue-600 to-blue-700 border-blue-500 text-white shadow-lg shadow-blue-600/20' : 'bg-slate-900 border-slate-800 text-slate-400 hover:bg-slate-800'}`}
                            title="Ordenar contratos"
                            aria-label="Ordenar"
                        >
                            <ArrowDownWideNarrow size={18} />
                        </button>
                        <button
                            onClick={() => { setIsExportOpen(!isExportOpen); setIsSearchOpen(false); setIsSortOpen(false); }}
                            disabled={isExporting}
                            className={`p-2.5 rounded-lg border transition-all ${isExportOpen ? 'bg-gradient-to-br from-emerald-600 to-emerald-700 border-emerald-500 text-white shadow-lg shadow-emerald-600/20' : 'bg-slate-900 border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-emerald-400'}`}
                            title="Exportar contratos filtrados (Excel/CSV)"
                            aria-label="Exportar contratos"
                        >
                            {isExporting ? <Loader2 size={18} className="animate-spin text-emerald-400" /> : <Download size={18} />}
                        </button>
                    </div>
                </div>

                {/* Carrossel de filtros: fica na mesma linha com rolagem horizontal suave */}
                <div
                    ref={scrollRef}
                    onMouseDown={handleMouseDown}
                    onMouseLeave={handleMouseLeave}
                    onMouseUp={handleMouseUp}
                    onMouseMove={handleMouseMove}
                    className={`flex-1 overflow-x-auto no-scrollbar select-none touch-pan-x ${isDragging ? 'cursor-grabbing' : 'cursor-grab active:cursor-grabbing'}`}
                >
                    <div className="flex items-center gap-1.5 sm:gap-2 p-1 sm:p-1.5 bg-slate-900/60 border border-slate-800/80 rounded-lg w-max">
                        {[
                          { id: 'TODOS', iconName: 'all' as const },
                          { id: 'ATRASADOS', iconName: 'late' as const },
                          { id: 'ATRASO_CRITICO', iconName: 'critical' as const },
                          { id: 'RENEGOCIADO', iconName: 'renegotiated' as const },
                          { id: 'PRAZO_EXTRA', iconName: 'calendar' as const },
                          { id: 'EM_DIA', iconName: 'onTime' as const },
                          { id: 'PAGOS', iconName: 'paid' as const },
                          { id: 'ARQUIVADOS', iconName: 'archived' as const }
                        ].map(filter => {
                            const isActive = statusFilter === filter.id;
                            return (
                            <button
                                key={filter.id}
                                onClick={(e) => {
                                    // Só altera o filtro se não foi um arraste significativo
                                    if (dragDistance < 5) {
                                        setStatusFilter(filter.id as any);
                                    }
                                }}
                                className={`px-3 py-2 sm:p-2.5 rounded-lg text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-all border flex items-center justify-center gap-1.5 sm:gap-2 pointer-events-auto min-w-[38px] sm:min-w-[42px] ${isActive ? 'bg-gradient-to-br from-blue-600 to-blue-700 text-white border-blue-500 shadow-lg shadow-blue-600/20' : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300 hover:border-slate-700'}`}
                                title={translateFilter(filter.id)}
                            >
                                <AppIcon name={filter.iconName} size={16} onColor={isActive} />
                                <span className="inline">{translateFilter(filter.id)}</span>
                                {filter.id === 'PRAZO_EXTRA' && extraTermCount > 0 && (
                                    <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-black tabular-nums ${isActive ? 'bg-white/20 text-white' : 'bg-sky-500/15 text-sky-400'}`}>
                                        {extraTermCount}
                                    </span>
                                )}
                            </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            {isSearchOpen && (
                <div className="mt-2 bg-slate-900 border border-slate-800 p-1.5 rounded-lg flex items-center gap-1 animate-in slide-in-from-top-2 duration-200 shadow-2xl shadow-black/50">
                    <div className="pl-3 pr-1 text-emerald-500"><Search size={14}/></div>
                    <input
                        ref={searchInputRef}
                        type="text"
                        data-dashboard-contract-search
                        aria-label="Pesquisar contratos por nome ou CPF/CNPJ"
                        placeholder="Buscar nome, CPF/CNPJ ou contrato"
                        inputMode="search"
                        enterKeyHint="search"
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        className="min-w-0 flex-1 bg-transparent py-2 px-2 text-sm font-medium text-white outline-none placeholder:text-slate-500"
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        onFocus={event => {
                            const input = event.currentTarget;
                            window.requestAnimationFrame(() => {
                                if (document.activeElement === input) {
                                    input.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
                                }
                            });
                        }}
                        onKeyDown={event => {
                            if (event.key === 'Enter' || event.key === 'Escape') {
                                event.preventDefault();
                                event.currentTarget.blur();
                            }
                        }}
                        autoFocus
                    />
                    <button
                        onClick={() => { setIsSearchOpen(false); setSearchTerm(''); }}
                        className="p-2.5 text-slate-500 hover:text-white hover:bg-slate-800 rounded-lg transition-all"
                        title="Fechar Busca"
                    >
                        <X size={14} />
                    </button>
                </div>
            )}

            {isSortOpen && (
                <div className="absolute top-full left-0 mt-2 bg-slate-900 border border-slate-800 p-1.5 rounded-lg flex flex-col gap-1 animate-in slide-in-from-top-2 duration-200 z-50 w-full md:max-w-[300px] shadow-2xl shadow-black/50">
                    <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-800/50 mb-1">
                        <ArrowDownWideNarrow size={14} className="text-blue-400" />
                        <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">Ordenar por</span>
                    </div>
                    {[
                        { id: 'DUE_DATE_ASC', label: 'Vencimento Próximo' },
                        { id: 'NAME_ASC', label: 'Nome (A-Z)' },
                        { id: 'CREATED_DESC', label: 'Entrada (Novo)' },
                        { id: 'UPDATED_DESC', label: 'Alteração (Recente)' }
                    ].map((option) => (
                        <button
                            key={option.id}
                            onClick={() => { setSortOption(option.id as SortOption); setIsSortOpen(false); }}
                            className={`w-full text-left px-4 py-2.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-between group ${
                                sortOption === option.id
                                ? 'bg-blue-600/10 text-blue-400 border border-blue-500/20'
                                : 'text-slate-400 hover:bg-slate-800 hover:text-white border border-transparent'
                            }`}
                        >
                            {option.label}
                            {sortOption === option.id && <div className="w-1.5 h-1.5 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.5)]" />}
                        </button>
                    ))}
                </div>
            )}

            {isExportOpen && (
                <div className="absolute top-full left-0 sm:left-auto sm:right-auto mt-2 bg-slate-900 border border-slate-800 p-2 rounded-xl flex flex-col gap-1.5 animate-in slide-in-from-top-2 duration-200 z-50 w-full md:max-w-[340px] shadow-2xl shadow-black/80">
                    <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800/80 mb-1">
                        <div className="flex items-center gap-2">
                            <Download size={15} className="text-emerald-400" />
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-200">Exportar Relatório</span>
                        </div>
                        <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                            {filteredLoans.length} {filteredLoans.length === 1 ? 'contrato' : 'contratos'}
                        </span>
                    </div>

                    <p className="px-3 text-[10px] text-slate-400 mb-1 leading-relaxed">
                        Exporta os dados financeiros da visualização atual (<span className="text-white font-bold">{translateFilter(statusFilter)}</span>).
                    </p>

                    <button
                        type="button"
                        onClick={() => handleExport('EXCEL')}
                        disabled={isExporting || filteredLoans.length === 0}
                        className="w-full text-left p-3 rounded-lg border border-emerald-500/20 bg-emerald-950/20 hover:bg-emerald-900/40 text-white transition-all flex items-center justify-between group disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="p-2 rounded-lg bg-emerald-600 text-white shadow-md shadow-emerald-600/30 group-hover:scale-105 transition-transform shrink-0">
                                <FileSpreadsheet size={16} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[11px] font-black uppercase tracking-wider text-emerald-300">Planilha Excel (.xlsx)</p>
                                <p className="text-[9px] text-slate-400">Com formatação, moeda R$, cores e totais</p>
                            </div>
                        </div>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleExport('CSV')}
                        disabled={isExporting || filteredLoans.length === 0}
                        className="w-full text-left p-3 rounded-lg border border-blue-500/20 bg-blue-950/20 hover:bg-blue-900/40 text-white transition-all flex items-center justify-between group disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="p-2 rounded-lg bg-blue-600 text-white shadow-md shadow-blue-600/30 group-hover:scale-105 transition-transform shrink-0">
                                <FileText size={16} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[11px] font-black uppercase tracking-wider text-blue-300">Arquivo CSV (.csv)</p>
                                <p className="text-[9px] text-slate-400">Texto com UTF-8 BOM e ponto-e-vírgula</p>
                            </div>
                        </div>
                    </button>
                </div>
            )}
        </div>
    );
};
