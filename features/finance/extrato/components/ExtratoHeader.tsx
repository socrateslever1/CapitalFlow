import React from 'react';
import { ArrowRightLeft, TrendingUp } from 'lucide-react';

export const ExtratoHeader = ({ onOpenAi }: { onOpenAi: () => void }) => (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
            <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
                    <ArrowRightLeft size={18} />
                </div>
                <div>
                    <h1 className="text-lg font-semibold text-white tracking-tight leading-none">DRE <span className="text-blue-400">Financeiro</span></h1>
                    <p className="text-xs text-slate-400 font-normal mt-1">Resultado real das operações no período</p>
                </div>
            </div>
        </div>
        <button onClick={onOpenAi} className="text-sm font-bold uppercase bg-blue-600 text-white px-4 py-2 rounded-lg flex items-center gap-2 hover:bg-blue-700 transition-colors">
            <TrendingUp size={16}/> Analisar período com IA
        </button>
    </div>
);
