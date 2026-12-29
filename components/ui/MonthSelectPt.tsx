import React, { useEffect, useState } from 'react';

/**
 * Seletor de mês em português (reteste full 28/12/2026).
 * O campo de mês nativo renderiza no idioma do navegador
 * ("December 2026" com o app em pt-BR). Aqui mês e ano são selects
 * próprios: nomes em português sempre, valor continua "YYYY-MM".
 */
export const MONTH_NAMES_PT = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
] as const;

export const monthLabelPt = (value: string): string => {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value || '');
  if (!match) return '';
  return `${MONTH_NAMES_PT[Number(match[2]) - 1]} de ${match[1]}`;
};

interface MonthSelectPtProps {
  /** "YYYY-MM" ou '' */
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  min?: string;
  max?: string;
  name?: string;
}

export const MonthSelectPt: React.FC<MonthSelectPtProps> = ({
  value, onChange, ariaLabel, className = '', disabled, required, min, max, name,
}) => {
  const parsed = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value || '');
  const [partialMonth, setPartialMonth] = useState(parsed ? parsed[2] : '');
  const [partialYear, setPartialYear] = useState(parsed ? parsed[1] : '');
  useEffect(() => {
    const next = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value || '');
    setPartialMonth(next ? next[2] : '');
    setPartialYear(next ? next[1] : '');
  }, [value]);

  const currentYear = new Date().getFullYear();
  const minYear = min && /^\d{4}/.test(min) ? Number(min.slice(0, 4)) : currentYear - 6;
  const maxYear = max && /^\d{4}/.test(max) ? Number(max.slice(0, 4)) : currentYear + 2;
  const years = new Set<number>();
  for (let year = minYear; year <= maxYear; year += 1) years.add(year);
  if (partialYear) years.add(Number(partialYear));
  const yearOptions = [...years].sort((a, b) => a - b);

  const emit = (month: string, year: string) => {
    setPartialMonth(month);
    setPartialYear(year);
    if (month && year) {
      const next = `${year}-${month}`;
      if ((!min || next >= min) && (!max || next <= max)) onChange(next);
    } else if (!required) {
      onChange('');
    }
  };

  const selectClass = 'min-w-0 flex-1 bg-transparent text-inherit outline-none disabled:opacity-50 [&>option]:bg-slate-900 [&>option]:text-white';
  return (
    <span className={`flex min-w-0 items-center gap-1 ${className}`} role="group" aria-label={ariaLabel}>
      <select
        aria-label={`${ariaLabel} — mês`}
        required={required}
        disabled={disabled}
        value={partialMonth}
        onChange={(event) => emit(event.target.value, partialYear)}
        className={`${selectClass} min-w-[104px] flex-[2] capitalize`}
      >
        <option value="">mês</option>
        {MONTH_NAMES_PT.map((label, index) => (
          <option key={label} value={String(index + 1).padStart(2, '0')}>{label}</option>
        ))}
      </select>
      <span aria-hidden="true" className="shrink-0 opacity-60">de</span>
      <select
        aria-label={`${ariaLabel} — ano`}
        name={name}
        required={required}
        disabled={disabled}
        value={partialYear}
        onChange={(event) => emit(partialMonth, event.target.value)}
        className={`${selectClass} min-w-[64px] max-w-[5.5rem]`}
      >
        <option value="">ano</option>
        {yearOptions.map((year) => (
          <option key={year} value={String(year)}>{year}</option>
        ))}
      </select>
    </span>
  );
};
