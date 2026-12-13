import React from 'react';
import { Check, Clock3 } from 'lucide-react';
import type { Loan, Installment } from '../../../types';
import { calculateTotalDue, ZERO_BALANCE_THRESHOLD } from '../../../domain/finance/calculations';
import { addDaysUTC, getDaysDiff, toISODateOnlyUTC } from '../../../utils/dateHelpers';
import { formatMoney } from '../../../utils/formatters';

interface LateFeeWaiverOptionsProps {
  loan: Loan;
  installment: Installment;
  lateFee: number;
  referenceDate: string;
  value: number;
  onChange: (amount: number) => void;
  isStealthMode?: boolean;
}

/** Mesmo critério e mesmas escolhas nos recebimentos rápido, principal e do contrato. */
export const LateFeeWaiverOptions: React.FC<LateFeeWaiverOptionsProps> = ({
  loan, installment, lateFee, referenceDate, value, onChange, isStealthMode = false
}) => {
  const dueDate = String(installment.dueDate || '').slice(0, 10);
  const daysLate = dueDate ? Math.max(0, getDaysDiff(dueDate, referenceDate)) : 0;
  const overduePeriods = daysLate > 0 ? Math.ceil(daysLate / 30) : 0;
  const totalLateFee = Math.max(0, Number(lateFee) || 0);
  if (totalLateFee <= ZERO_BALANCE_THRESHOLD || daysLate <= 0) return null;

  const partialChoices = Array.from({ length: Math.max(0, overduePeriods - 1) }, (_, index) => {
    const periods = index + 1;
    const cutoff = toISODateOnlyUTC(addDaysUTC(dueDate, periods * 30));
    const accumulated = Math.max(0, Number(calculateTotalDue(loan, installment, cutoff).lateFee) || 0);
    const amount = Math.min(totalLateFee, Math.round((accumulated + Number.EPSILON) * 100) / 100);
    return { periods, amount };
  }).filter(option => option.amount > ZERO_BALANCE_THRESHOLD && option.amount < totalLateFee - ZERO_BALANCE_THRESHOLD);

  const options = [
    { amount: 0, label: 'Cobrar atraso completo' },
    ...partialChoices.map(({ periods, amount }) => ({
      amount, label: `Dispensar ${periods} período${periods === 1 ? '' : 's'}`,
    })),
    { amount: totalLateFee, label: 'Dispensar todo atraso' },
  ];
  return (
    <section aria-label="Dispensa de atraso" className="min-w-0 space-y-2 border-t border-slate-800 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100"><Clock3 size={16} className="text-rose-400" aria-hidden="true" />Dispensa de atraso</h3>
        <span className="text-xs text-rose-300">{daysLate} dias · {overduePeriods} período{overduePeriods === 1 ? '' : 's'}</span>
      </div>
      <div className="overflow-hidden rounded-lg border border-slate-700 bg-slate-950 divide-y divide-slate-800">
        {options.map(({ amount, label }, index) => (
          <button type="button" key={index} onClick={() => onChange(amount)}
            aria-pressed={Math.abs(value - amount) <= ZERO_BALANCE_THRESHOLD}
            className={`flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400 ${Math.abs(value - amount) <= ZERO_BALANCE_THRESHOLD ? 'bg-blue-500/10 text-blue-200' : 'text-slate-200 hover:bg-slate-800'}`}>
            <span className={`grid size-4 shrink-0 place-items-center rounded-full border ${Math.abs(value - amount) <= ZERO_BALANCE_THRESHOLD ? 'border-blue-400 text-blue-300' : 'border-slate-500'}`} aria-hidden="true">{Math.abs(value - amount) <= ZERO_BALANCE_THRESHOLD && <Check size={11} />}</span>
            <span className="min-w-0 flex-1">{label}</span>
            {amount > 0 && <span className="shrink-0 text-right tabular-nums">{formatMoney(amount, isStealthMode)}</span>}
          </button>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-slate-400">Apenas multa e mora; capital e juros contratuais preservados.</p>
    </section>
  );
};
