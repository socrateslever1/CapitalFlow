import { Loan } from '../../types';
import { loanEngine } from '../loanEngine';
import { resolveLoanVisualClassification } from '../../utils/loanFilterResolver';
import { calculateRiskProfile } from '../finance/riskAnalysis';
import { rebuildLoanStateFromLedger, ZERO_BALANCE_THRESHOLD } from '../finance/calculations';
import { resolveProfitBalance } from '../../utils/profitBalance';
import { isTestSource } from '../../utils/testSource';
import { businessMonthInManaus, shiftBusinessMonth } from '../../utils/businessDate';
import { getExtraTerm } from '../finance/extraTerm';

const LEND_TYPES = new Set(['LOAN_INITIAL', 'LOAN_CREATED', 'NEW_LOAN', 'LEND_MORE', 'NOVO_APORTE', 'APORTE']);

const isUnifiedChildLoan = (loan: Loan): boolean => {
  const notes = String(loan.notes || '');
  return (
    notes.includes('[UNIFICADO EM') ||
    notes.includes('[LEGADO_PARCELAMENTO:') ||
    notes.includes('[LEGADO_UNIFICACAO_NORMAL:') ||
    notes.includes('Contrato migrado para a unificação') ||
    notes.includes('Contrato unificado no parcelamento')
  );
};

export const buildDashboardStats = (loansRaw: Loan[], sources: any[] = [], activeUser: any = null) => {
  // Reconstroi todos os contratos do ledger para garantir precisão total nos contadores
  const testSourceIds = new Set(
    sources
      .filter((source) => isTestSource(source))
      .map((source) => String(source.id))
      .filter(Boolean)
  );
  const isTestLedgerEntry = (entry: any) =>
    testSourceIds.has(String(entry?.sourceId || entry?.source_id || ''));

  // Remove entradas de teste antes de reconstruir o contrato. Filtrar somente
  // depois da reconstrução esconderia o lucro, mas ainda reduziria saldo,
  // parcelas e lucro projetado por meio do ledger sintético.
  const loans = loansRaw.map((loan) => ({
    ...loan,
    ledger: (loan.ledger || []).filter((entry: any) => !isTestLedgerEntry(entry)),
  })).map(l => rebuildLoanStateFromLedger(l));

  const filteredLoans = loans.filter((loan) => !testSourceIds.has(String((loan as any).sourceId || (loan as any).source_id || '')));

  // Classifica todos os empréstimos uma única vez
  const classifiedLoans = filteredLoans.map(l => ({
    loan: l,
    classification: resolveLoanVisualClassification(l),
    riskProfile: calculateRiskProfile(l)
  }));

  // Filtra empréstimos operacionais (Ativos) - desconsiderando contratos unificados legados
  const activeLoans = classifiedLoans.filter(c =>
    ['EM_DIA', 'ATRASADO', 'CRITICO', 'RENEGOCIADO', 'PRAZO_EXTRA'].includes(c.classification) && !isUnifiedChildLoan(c.loan)
  );

  // 1. CAPITAL NA RUA & CONTAGEM
  const totalLent = activeLoans.reduce((acc, c) => {
      const loanPrincipalRemaining = loanEngine.computeRemainingBalance(c.loan).principalRemaining;
      if (loanPrincipalRemaining <= ZERO_BALANCE_THRESHOLD) return acc;
      return acc + loanPrincipalRemaining;
  }, 0);

  const activeCount = activeLoans.length;

  // 1.1 RISCO & EXPOSIÇÃO
  const highRiskLoans = activeLoans.filter(c => c.riskProfile.isHighRisk || c.riskProfile.isPotentialDefaulter);
  const totalAtRisk = highRiskLoans.reduce((acc, c) => {
      const remaining = loanEngine.computeRemainingBalance(c.loan).totalRemaining;
      return acc + (remaining > ZERO_BALANCE_THRESHOLD ? remaining : 0);
  }, 0);
  const potentialDefaulterCount = activeLoans.filter(c => c.riskProfile.isPotentialDefaulter).length;


  // 2. TOTAIS GERAIS (Lucro Realizado)
  const totalProfitRealized = filteredLoans.reduce((acc, l) => {
      const profitFromLedger = (l.ledger || []).reduce((sum, t) => {
          if (isTestLedgerEntry(t)) return sum;
          if (!String(t.type || '').includes('PAYMENT') && t.type !== 'ESTORNO' && t.type !== 'AGREEMENT_PAYMENT_REVERSED') return sum;
          // Soma juros e multas pagos (Estorno já vem negativo, então ele subtrai naturalmente)
          return sum + (Number(t.interestDelta || 0) + Number(t.lateFeeDelta || 0));
      }, 0);
      return acc + profitFromLedger;
  }, 0);

  // 3. LUCRO A RECEBER (apenas de ativos)
  const remainingProfit = activeLoans.reduce((acc, c) => {
      const balance = loanEngine.computeRemainingBalance(c.loan);
      const loanInterest = balance.interestRemaining;
      const loanLateFee = balance.lateFeeRemaining;
      let totalRemaining = loanInterest + loanLateFee;
      // Prazo extra congelado: o lucro a receber nao passa do valor travado
      // na concessao menos o capital restante (encargos dinamicos alem do
      // congelamento nao sao receita esperada enquanto o prazo vigora).
      const extraTerm = getExtraTerm(c.loan);
      if (extraTerm.active && extraTerm.freeze && extraTerm.frozenAmount != null) {
          totalRemaining = Math.min(
              totalRemaining,
              Math.max(0, extraTerm.frozenAmount - balance.principalRemaining),
          );
      }
      if (totalRemaining <= ZERO_BALANCE_THRESHOLD) return acc;
      return acc + totalRemaining;
  }, 0);

  // Lucro Projetado Total = O que já ganhou + O que vai ganhar
  const totalProjectedProfit = totalProfitRealized + remainingProfit;

  const roi = totalLent > 0 ? (totalProjectedProfit / totalLent) * 100 : 0;

  const interestBalance = resolveProfitBalance(sources, activeUser).balance;

  // Contagens para o gráfico de pizza - desconsiderando contratos unificados legados
  const paidCount = classifiedLoans.filter(c => c.classification === 'QUITADO' && !isUnifiedChildLoan(c.loan)).length;
  const renegotiatedCount = classifiedLoans.filter(c => c.classification === 'RENEGOCIADO' && !isUnifiedChildLoan(c.loan)).length;
  const lateCount = classifiedLoans.filter(c => (c.classification === 'ATRASADO' || c.classification === 'CRITICO') && !isUnifiedChildLoan(c.loan)).length;
  const onTimeCount = classifiedLoans.filter(c => c.classification === 'EM_DIA' && !isUnifiedChildLoan(c.loan)).length;

  const rawPieData = [
      { name: 'Em Dia', value: onTimeCount, color: '#059669' },
      { name: 'Atrasados', value: lateCount, color: '#d97706' },
      { name: 'Quitados', value: paidCount, color: '#4338ca' }
  ];
  if (renegotiatedCount > 0) {
      rawPieData.push({ name: 'Renegociados', value: renegotiatedCount, color: '#7e22ce' });
  }
  // Prazo extra vigente não é atraso: fatia própria, fora de "Atrasados".
  const extraTermCount = classifiedLoans.filter(c => c.classification === 'PRAZO_EXTRA' && !isUnifiedChildLoan(c.loan)).length;
  if (extraTermCount > 0) {
      rawPieData.push({ name: 'Prazo extra', value: extraTermCount, color: '#0ea5e9' });
  }

  const totalPieValue = rawPieData.reduce((acc, item) => acc + item.value, 0);
  const pieData = totalPieValue > 0
    ? rawPieData.filter(item => item.value > 0)
    : [{ name: 'Sem dados', value: 1, color: '#334155' }];

  const monthlyDataMap: {[key: string]: {name: string, Entradas: number, Saidas: number}} = {};
  const currentMonthKey = businessMonthInManaus();
  let receivedThisMonth = 0;

  const monthsBack = 5;
  for (let i = monthsBack; i >= 0; i--) {
      const { key, month, year } = shiftBusinessMonth(currentMonthKey, -i);
      const shortYear = year.toString().slice(-2);
      monthlyDataMap[key] = { name: `${month.toString().padStart(2, '0')}/${shortYear}`, Entradas: 0, Saidas: 0 };
  }

  filteredLoans.forEach(l => {
    (l.ledger || []).forEach(t => {
      if (isTestLedgerEntry(t)) return;
      if (!t.date || t.date.length < 7) return;
      const key = t.date.slice(0, 7);

      if (!monthlyDataMap[key]) return;

      if (key === currentMonthKey) {
        if (t.type?.includes('PAYMENT') || t.type === 'ESTORNO' || t.type === 'AGREEMENT_PAYMENT_REVERSED') {
          receivedThisMonth += (Number(t.interestDelta || 0) + Number(t.lateFeeDelta || 0));
        }
      }

      let isPaymentReversal = false;
      let isLendReversal = false;
      
      if (t.type === 'ESTORNO' || t.type === 'AGREEMENT_PAYMENT_REVERSED') {
          const originalTxIdMatch = t.notes?.match(/Ref=([a-zA-Z0-9-]+)/);
          const originalTx = originalTxIdMatch ? (l.ledger || []).find((x: any) => x.id === originalTxIdMatch[1]) : null;
          
          if (originalTx) {
             if (originalTx.type?.includes('PAYMENT')) isPaymentReversal = true;
             if (LEND_TYPES.has(String(originalTx.type))) isLendReversal = true;
          } else {
             // Fallback
             isPaymentReversal = (Number(t.interestDelta || 0) < 0 || Number(t.lateFeeDelta || 0) < 0 || t.type === 'AGREEMENT_PAYMENT_REVERSED');
             isLendReversal = !isPaymentReversal;
          }
      }

      // Empréstimo inicial também é saída de caixa (antes ficava de fora e a série 'Saídas' zerava).
      if (LEND_TYPES.has(String(t.type)) || isLendReversal) {
        monthlyDataMap[key].Saidas += t.amount;
      } else if (t.type?.includes('PAYMENT') || isPaymentReversal) {
        monthlyDataMap[key].Entradas += t.amount;
      }
    });
  });

  const roundMoney = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
  const lineChartData = Object.values(monthlyDataMap).map(item => ({
    ...item,
    Entradas: roundMoney(item.Entradas),
    Saidas: roundMoney(item.Saidas),
  })).sort((a,b) => {
    const [m1, y1] = a.name.split('/');
    const [m2, y2] = b.name.split('/');
    if (y1 !== y2) return y1.localeCompare(y2);
    return m1.localeCompare(m2);
  });

  // Concentração: participação dos 3 maiores devedores no capital em aberto e exposição ao risco.
  const principalByDebtor = new Map<string, number>();
  activeLoans.forEach(c => {
    const principal = loanEngine.computeRemainingBalance(c.loan).principalRemaining;
    if (principal <= ZERO_BALANCE_THRESHOLD) return;
    const key = String((c.loan as any).clientId || c.loan.debtorName || c.loan.id);
    principalByDebtor.set(key, (principalByDebtor.get(key) || 0) + principal);
  });
  const top3Principal = [...principalByDebtor.values()].sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0);
  const topDebtorsShare = totalLent > 0 ? top3Principal / totalLent : 0;
  const exposureShare = totalLent > 0 ? totalAtRisk / totalLent : 0;
  const topLateLoans = activeLoans
    .filter(c => c.classification === 'ATRASADO' || c.classification === 'CRITICO')
    .map(c => ({ name: c.loan.debtorName, amount: roundMoney(loanEngine.computeRemainingBalance(c.loan).totalRemaining), days: c.riskProfile.daysLate }))
    .sort((a, b) => b.days - a.days || b.amount - a.amount)
    .slice(0, 5);

  return {
      totalLent: roundMoney(totalLent),
      activeCount,
      lateCount,
      topDebtorsShare,
      exposureShare,
      topLateLoans,
      totalReceived: roundMoney(totalProfitRealized),
      receivedThisMonth: roundMoney(receivedThisMonth),
      expectedProfit: roundMoney(totalProjectedProfit),
      roi,
      interestBalance: roundMoney(interestBalance),
      pieData,
      lineChartData,
      totalAtRisk: roundMoney(totalAtRisk),
      potentialDefaulterCount
  };
};
