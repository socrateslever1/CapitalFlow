
import React from 'react';
import { ArrowUpRight, ArrowRightLeft, Wallet } from '../../components/icons/brandIcons';
import { formatMoney } from '../../utils/formatters';

export const ProfitCard = ({
    balance,
    onWithdraw,
    isStealthMode,
    variant = 'default',
    hasProfitSource,
    sourceName,
}: {
    balance: number;
    onWithdraw: () => void;
    isStealthMode?: boolean;
    variant?: 'default' | 'compact';
    hasProfitSource?: boolean;
    sourceName?: string | null;
}) => {
    const isCompact = variant === 'compact';
    const bgClass = isCompact ? 'bg-emerald-950/40' : 'bg-slate-900';
    const hasEligibleSource = hasProfitSource ?? balance > 0;
    const canWithdraw = hasEligibleSource && balance > 0;
    const originCaption = hasEligibleSource
        ? (sourceName ? `Fonte: ${sourceName}` : 'Fonte Caixa Livre ativa')
        : 'Sem fonte Caixa Livre ativa';
    const withdrawTitle = !hasEligibleSource
        ? 'Nenhuma fonte Caixa Livre ativa'
        : balance <= 0
            ? 'Saldo zerado para resgate'
            : 'Resgatar lucro disponível';

    return (
        <div className={`relative overflow-hidden ${bgClass} border border-slate-800 rounded-lg hover:border-emerald-500/30 transition-all duration-300 group flex ${isCompact ? 'items-center justify-between gap-2 p-3' : 'flex-col justify-between h-full p-5'}`}>
            <div className={`absolute -top-10 -right-10 w-32 h-32 bg-emerald-500 rounded-full blur-[60px] opacity-10 group-hover:opacity-25 transition-opacity`}></div>

            {/* Color Accent Bar for consistency with StatCard */}
            <div className={`absolute top-0 left-0 w-1 h-full bg-emerald-500 opacity-50`}></div>

            <div className={isCompact ? 'flex min-w-0 items-center gap-3' : ''}>
                <div className="flex min-w-0 items-center gap-3">
                    <div className={`${isCompact ? 'p-1.5' : 'p-2.5'} shrink-0 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 shadow-sm group-hover:scale-110 transition-transform duration-500`}>
                        <ArrowUpRight size={isCompact ? 14 : 20}/>
                    </div>
                    {isCompact ? (
                        <div className="flex min-w-0 flex-col">
                            <p className="text-[8px] font-black uppercase tracking-widest text-emerald-600/80 group-hover:text-emerald-500 transition-colors">Caixa Livre</p>
                            <h3 className="text-base font-black text-white mt-0.5 group-hover:translate-x-1 transition-transform duration-500">{formatMoney(balance, isStealthMode)}</h3>
                            <p className={`mt-0.5 truncate text-[10px] ${hasEligibleSource ? 'text-emerald-300/80' : 'text-slate-400'}`}>{originCaption}</p>
                        </div>
                    ) : (
                        <p className="card-title font-black uppercase tracking-[0.15em] text-emerald-600/80 group-hover:text-emerald-500 transition-colors">Caixa Livre</p>
                    )}
                </div>
                {!isCompact && (
                    <>
                        <h3 className="stat-value text-white my-3 group-hover:translate-x-1 transition-transform duration-500">{formatMoney(balance, isStealthMode)}</h3>
                        <p className={`mb-2 text-xs ${hasEligibleSource ? 'text-emerald-300/80' : 'text-slate-400'}`}>{originCaption}</p>
                    </>
                )}
            </div>

            <div className={isCompact ? 'shrink-0' : 'mt-auto'}>
                {isCompact ? (
                    <button
                        type="button"
                        onClick={onWithdraw}
                        disabled={!canWithdraw}
                        title={withdrawTitle}
                        className="relative z-20 px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[9px] font-black uppercase tracking-widest transition-all flex items-center gap-1.5 shadow-lg shadow-emerald-900/40 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-emerald-600"
                    >
                        Resgatar <ArrowRightLeft size={10} />
                    </button>
                ) : (
                    <div className="bg-slate-950/40 border border-slate-800/40 rounded-full p-2 flex items-center justify-between gap-3 backdrop-blur-md group-hover:bg-slate-950/60 transition-colors">
                        <div className="flex items-center gap-2 pl-3">
                            <Wallet size={12} className="text-emerald-500/50"/>
                            <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">{hasEligibleSource ? 'Disponível' : 'Sem fonte'}</span>
                        </div>
                        <button
                            type="button"
                            onClick={onWithdraw}
                            disabled={!canWithdraw}
                            title={withdrawTitle}
                            className="relative z-20 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-full text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2 shadow-lg shadow-emerald-900/40 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-emerald-600"
                        >
                            Resgatar <ArrowRightLeft size={12} />
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};
