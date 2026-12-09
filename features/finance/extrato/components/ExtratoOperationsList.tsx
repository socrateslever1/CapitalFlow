import { formatBRDate } from '../../../../utils/dateHelpers';
import { formatMoney } from '../../../../utils/formatters';
import React from 'react';
import { Filter, Printer, X } from 'lucide-react';
import { classifyLedgerEntry, OperationClassification } from '../../../../domain/finance/dre.calculations';

const getClassificationStyle = (c: OperationClassification) => {
  switch (c) {
    case 'APORTE':
      return { color: 'bg-rose-500', text: 'text-rose-400', label: 'Aporte' };
    case 'RECEITA_OPERACIONAL':
      return { color: 'bg-emerald-500', text: 'text-emerald-400', label: 'Receita' };
    case 'RECUPERACAO_PRINCIPAL':
      return { color: 'bg-blue-500', text: 'text-blue-400', label: 'Recuperação' };
    case 'MOVIMENTO_TECNICO':
      return { color: 'bg-slate-500', text: 'text-slate-400', label: 'Técnico' };
    default:
      return { color: 'bg-slate-500', text: 'text-slate-400', label: 'Outro' };
  }
};

export const ExtratoOperationsList = ({
  transactions,
  activeFilter,
  onClearFilter,
  onPrint,
  onNavigate,
}: {
  transactions: any[];
  activeFilter: string;
  onClearFilter: () => void;
  onPrint: () => void;
  onNavigate: (loanId: string) => void;
}) => (
  <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden flex flex-col flex-1 min-h-[320px]">
    <div className="p-3 border-b border-slate-800 bg-slate-900/50 flex justify-between items-center shrink-0">
      <div className="flex items-center gap-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Detalhamento das operações
        </p>
        {activeFilter !== 'ALL' && (
          <button
            type="button"
            onClick={onClearFilter}
            className="text-[11px] font-medium bg-slate-800 text-slate-300 px-2 py-1 rounded-md flex items-center gap-1 hover:bg-slate-700 transition-colors"
          >
            <X size={11} /> Limpar filtro
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={onPrint}
        className="text-xs font-semibold bg-slate-800 text-white px-3 py-1.5 rounded-lg flex items-center gap-1.5 hover:bg-blue-600 transition-colors"
      >
        <Printer size={13} /> Imprimir relatório
      </button>
    </div>
    <div className="flex-1 overflow-y-auto custom-scrollbar">
      {transactions.length === 0 ? (
        <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-slate-500">
          <Filter size={32} className="mb-2 opacity-60" />
          <p className="text-xs font-medium">Sem movimentos no período</p>
        </div>
      ) : (
        transactions.map((t) => {
          const classification = classifyLedgerEntry(t);
          const style = getClassificationStyle(classification);
          return (
            <div
              key={t.id}
              onClick={() => t.loanId && onNavigate(t.loanId)}
              className="cursor-pointer flex justify-between items-center p-3 border-b border-slate-800/80 last:border-0 hover:bg-slate-900 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-1 h-8 rounded-full shrink-0 ${style.color}`} />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">{t.clientName}</p>
                  <div className="flex items-center gap-2 text-[11px] text-slate-400">
                    <span>{formatBRDate(t.date)}</span>
                    <span className="w-1 h-1 rounded-full bg-slate-700" />
                    <span className={style.text}>{style.label}</span>
                  </div>
                </div>
              </div>
              <span
                className={`text-sm font-semibold tabular-nums shrink-0 ${
                  classification === 'APORTE' ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {classification === 'APORTE' ? '-' : '+'} {formatMoney(t.amount)}
              </span>
            </div>
          );
        })
      )}
    </div>
  </div>
);
