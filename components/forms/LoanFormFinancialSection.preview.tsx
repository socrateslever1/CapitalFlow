import React, { useMemo, useState } from 'react';
import { AppIcon } from '../icons/AppIcons';
import { formatMoney, parseCurrency } from '../../utils/formatters';
import { FinancialCalculatorInput } from './FinancialCalculatorInput';
import type { Loan } from '../../types';
import { getDisplayedLoanBalance } from '../../domain/finance/displayedBalance';
import { rebuildLoanStateFromLedger } from '../../domain/finance/calculations';

export const LoanTotalPreview: React.FC<{ formData: any; setFormData: (value: any) => void; initialLoan?: Loan | null }> = ({ formData, setFormData, initialLoan }) => {
  const [mode, setMode] = useState<'RATE' | 'VALUE'>('RATE');
  const [valueInput, setValueInput] = useState('');
  const recorded = useMemo(() => initialLoan ? getDisplayedLoanBalance(rebuildLoanStateFromLedger(initialLoan)) : null, [initialLoan]);

  const preview = useMemo(() => {
    const principal = Number(formData.principal || 0);
    const rate = Number(formData.interestRate || 0);
    const isPeriodic = ['MONTHLY', 'BIWEEKLY', 'WEEKLY'].includes(formData.billingCycle);
    if (!Number.isFinite(principal) || principal <= 0 || !Number.isFinite(rate) || rate < 0 || !isPeriodic) return null;
    const principalCents = Math.round(principal * 100);
    const interestCents = Math.round(principalCents * rate / 100);
    return { interest: interestCents / 100, total: (principalCents + interestCents) / 100, rate };
  }, [formData.principal, formData.interestRate, formData.billingCycle]);

  if (!preview) return null;

  const principal = Number(formData.principal || 0);
  const interestValue = preview.interest;
  const fundingTotal = parseCurrency(formData.fundingTotalPayable);
  const fundingCost = fundingTotal > principal ? Math.round((fundingTotal - principal) * 100) / 100 : 0;
  const netProfit = Math.round((interestValue - fundingCost) * 100) / 100;

  const setInterestByValue = (raw: string) => {
    setValueInput(raw);
    const value = parseCurrency(raw);
    const nextRate = principal > 0 ? (value / principal) * 100 : 0;
    const interestRate = Number.isFinite(nextRate) ? String(Number(nextRate.toFixed(6))) : '0';
    if (interestRate !== formData.interestRate) setFormData({ ...formData, interestRate });
  };

  const switchMode = (nextMode: 'RATE' | 'VALUE') => {
    if (nextMode === 'VALUE') setValueInput(interestValue > 0 ? interestValue.toFixed(2) : '');
    setMode(nextMode);
  };

  return (
    <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 space-y-3">
      {recorded && (
        <section className="rounded-md border border-slate-700/80 bg-slate-950/50 p-3 space-y-2" aria-label="Saldo vigente do contrato">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-200">Saldo em aberto registrado</span>
            <strong className="text-lg font-black tabular-nums text-white">{formatMoney(recorded.totalRemaining)}</strong>
          </div>
          <div className="grid grid-cols-1 gap-1 text-xs text-slate-300 sm:grid-cols-2">
            <span>Capital em aberto: <strong>{formatMoney(recorded.principalRemaining)}</strong></span>
            <span>Juros em aberto: <strong>{formatMoney(recorded.interestRemaining)}</strong></span>
            {recorded.lateFeeRemaining > 0 && <span>Multa e mora: <strong>{formatMoney(recorded.lateFeeRemaining)}</strong></span>}
          </div>
        </section>
      )}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-emerald-300">{recorded ? 'Projeção de um ciclo completo' : 'Valor previsto com juros'}</p>
          <p className="mt-1 text-xs text-slate-400">Juros previstos: {formatMoney(interestValue)}</p>
        </div>
        <strong className="text-lg font-black tabular-nums text-white">{formatMoney(preview.total)}</strong>
      </div>

      {recorded && Math.abs(recorded.totalRemaining - preview.total) > 0.005 && (
        <p className="text-xs leading-relaxed text-slate-300">A projeção usa o capital e a taxa informados. Não é o saldo da parcela vigente e não altera juros já registrados, recebimentos ou condições negociadas por si só.</p>
      )}
      {fundingCost > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-700 bg-slate-950/50 px-3 py-2 text-xs">
          <span className="text-slate-300">Custo do capital: <strong className="text-rose-300">{formatMoney(fundingCost)}</strong></span>
          <span className="text-slate-300">Lucro líquido previsto: <strong className={netProfit < 0 ? 'text-rose-300' : 'text-emerald-300'}>{formatMoney(netProfit)}</strong></span>
        </div>
      )}
      <div className="cf-seg">
        <button type="button" onClick={() => switchMode('RATE')} data-active={mode === 'RATE'} className="cf-seg-tab"><AppIcon name="percent" size={18} muted={mode !== 'RATE'} /> Juros em %</button>
        <button type="button" onClick={() => switchMode('VALUE')} data-active={mode === 'VALUE'} className="cf-seg-tab"><AppIcon name="banknote" size={18} muted={mode !== 'VALUE'} /> Juros em R$</button>
      </div>

      {mode === 'VALUE' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end animate-in fade-in duration-200">
          <div>
            <label className="ml-1 text-xs font-medium text-slate-300">Valor dos juros</label>
            <div className="mt-1 flex items-center gap-2 h-12 rounded-lg bg-slate-950/70 border border-slate-800/80 px-4">
              <span className="text-slate-500 font-black">R$</span>
              <FinancialCalculatorInput
                type="text"
                inputMode="decimal"
                value={valueInput}
                placeholder="0,00"
                onDraftChange={(draft) => setInterestByValue(draft)}
                onChange={(e) => setInterestByValue(e.target.value)}
                centsEntry={false} className="w-full bg-transparent outline-none text-white font-black"
              />
            </div>
          </div>
          <div className="rounded-lg border border-blue-500/20 bg-blue-500/5 px-4 py-3">
            <p className="text-xs font-semibold text-blue-300">Taxa equivalente</p>
            <p className="mt-1 text-lg font-black text-white tabular-nums">{preview.rate.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}%</p>
          </div>
        </div>
      )}
    </div>
  );
};
