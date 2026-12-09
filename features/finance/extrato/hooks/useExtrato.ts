import { useState, useMemo } from 'react';
import type { LedgerEntry, Loan } from '../../../../types';
import { calculateFlowDre, classifyLedgerEntry, type DreResult } from '../../../../domain/finance/dre.calculations';
import { businessDateInManaus } from '../../../../utils/businessDate';

export type FilterType = 'ALL' | 'RECEITA' | 'RECUPERACAO' | 'APORTE' | 'CAIXA';

export interface ExtratoTransaction extends LedgerEntry {
  loanId: string;
  clientName: string;
}

export interface ExtratoVariation {
  diff: number;
  percent: number;
  isImprovement: boolean;
}

export interface ExtratoVariations {
  grossRevenue: ExtratoVariation;
  principalRecovered: ExtratoVariation;
  investment: ExtratoVariation;
  cashFlow: ExtratoVariation;
}

function parseEntryMonthYear(dateValue?: string | null): { month: number; year: number } | null {
  if (!dateValue) return null;
  const isoPrefix = String(dateValue).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoPrefix) {
    return { year: Number(isoPrefix[1]), month: Number(isoPrefix[2]) - 1 };
  }
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return { year: parsed.getFullYear(), month: parsed.getMonth() };
}

function calcVariation(current: number, previous: number, higherIsBetter = true): ExtratoVariation {
  const diff = Math.round((current - previous) * 100) / 100;
  let percent = 0;
  if (Math.abs(previous) > 0.0001) {
    percent = Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
  } else if (Math.abs(current) > 0.0001) {
    percent = current > 0 ? 100 : -100;
  }
  const isImprovement = higherIsBetter ? diff >= 0 : diff <= 0;
  return { diff, percent, isImprovement };
}

export function buildRealExtratoData(
  loans: Loan[],
  selectedMonth: number,
  selectedYear: number,
  filter: FilterType,
): {
  dre: DreResult;
  variations: ExtratoVariations;
  filteredTransactions: ExtratoTransaction[];
} {
  const prevDate = new Date(selectedYear, selectedMonth - 1, 1);
  const prevMonth = prevDate.getMonth();
  const prevYear = prevDate.getFullYear();

  const currentPeriodTxns: ExtratoTransaction[] = [];
  const previousPeriodTxns: ExtratoTransaction[] = [];

  for (const loan of loans || []) {
    const ledger = Array.isArray(loan.ledger) ? loan.ledger : [];
    const clientName = loan.debtorName || 'Cliente';
    for (const entry of ledger) {
      const ym = parseEntryMonthYear(entry.date);
      if (!ym) continue;
      const enriched: ExtratoTransaction = {
        ...entry,
        loanId: loan.id,
        clientName,
      };
      if (ym.year === selectedYear && ym.month === selectedMonth) {
        currentPeriodTxns.push(enriched);
      } else if (ym.year === prevYear && ym.month === prevMonth) {
        previousPeriodTxns.push(enriched);
      }
    }
  }

  currentPeriodTxns.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  const dre = calculateFlowDre(currentPeriodTxns);
  const prevDre = calculateFlowDre(previousPeriodTxns);

  const variations: ExtratoVariations = {
    grossRevenue: calcVariation(dre.grossRevenue, prevDre.grossRevenue, true),
    principalRecovered: calcVariation(dre.principalRecovered, prevDre.principalRecovered, true),
    investment: calcVariation(dre.investment, prevDre.investment, false),
    cashFlow: calcVariation(dre.cashFlow, prevDre.cashFlow, true),
  };

  const filteredTransactions = currentPeriodTxns.filter((t) => {
    const amount = Math.abs(Number(t.amount) || 0);
    const hasDelta =
      Math.abs(Number(t.principalDelta) || 0) > 0 ||
      Math.abs(Number(t.interestDelta) || 0) > 0 ||
      Math.abs(Number(t.lateFeeDelta) || 0) > 0;
    if (amount === 0 && !hasDelta) return false;
    if (filter === 'ALL' || filter === 'CAIXA') return true;
    const cls = classifyLedgerEntry(t);
    if (filter === 'RECEITA') return cls === 'RECEITA_OPERACIONAL';
    if (filter === 'RECUPERACAO') return cls === 'RECUPERACAO_PRINCIPAL';
    if (filter === 'APORTE') return cls === 'APORTE';
    return true;
  });

  return { dre, variations, filteredTransactions };
}

export const useExtrato = (loans: Loan[] = []) => {
  const [period, setPeriod] = useState(() => {
    const today = businessDateInManaus();
    const [y, m] = today.split('-').map(Number);
    return { month: (m || 1) - 1, year: y || new Date().getFullYear() };
  });
  const [filter, setFilter] = useState<FilterType>('ALL');

  const computed = useMemo(
    () => buildRealExtratoData(loans, period.month, period.year, filter),
    [loans, period.month, period.year, filter],
  );

  const handleMonthChange = (month: number, year: number) => setPeriod({ month, year });
  const clearFilter = () => setFilter('ALL');

  const aiContext = useMemo(
    () => ({
      period,
      filter,
      dreData: computed.dre,
    }),
    [period, filter, computed.dre],
  );

  return {
    selectedMonth: period.month,
    selectedYear: period.year,
    handleMonthChange,
    activeFilter: filter,
    setActiveFilter: setFilter,
    filteredTransactions: computed.filteredTransactions,
    dre: computed.dre,
    variations: computed.variations,
    clearFilter,
    aiContext,
  };
};
