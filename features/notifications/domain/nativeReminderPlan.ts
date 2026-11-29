import type { Loan } from '../../../types';
import type { PersonalWalletCard } from '../../../services/personalWallet.service';
import { getInvoiceCycleDates } from '../../../components/wallet/invoiceStatementDomain';
import { isInstallmentPaid } from '../../../domain/finance/calculations';

/**
 * Avisos agendados no próprio celular (APK). Somente leitura: monta a agenda a partir
 * dos dados já carregados; não grava nada. Sem valores e sem nomes de clientes na tela
 * de bloqueio — só cartão (escolhido pelo usuário) e quantidade de contratos.
 */
export type NativeReminder = { id: number; at: string; title: string; body: string };

export type NativeInvoiceDue = { cardId: string; dueDate: string };

const HORA_DO_AVISO = '08:00';
const JANELA_DIAS = 30;

const addDays = (isoDate: string, days: number) => {
  const date = new Date(isoDate + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const shortDate = (isoDate: string) => isoDate.slice(8, 10) + '/' + isoDate.slice(5, 7);

/** Identificador estável e positivo (o Android exige inteiro de 32 bits). */
export const reminderId = (key: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 1) || 1;
};

const monthStart = (isoDate: string, delta: number) => {
  const [year, month] = isoDate.split('-').map(Number);
  const total = year * 12 + (month - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
};

export function buildNativeReminderPlan(input: {
  today: string;
  cards: PersonalWalletCard[];
  /** Faturas com saldo a pagar e o vencimento real (dia útil e data informada). */
  invoiceDues: NativeInvoiceDue[];
  loans: Loan[];
}): NativeReminder[] {
  const until = addDays(input.today, JANELA_DIAS);
  const inWindow = (date: string) => date >= input.today && date <= until;
  const reminders: NativeReminder[] = [];
  const push = (key: string, date: string, title: string, body: string) => {
    if (!inWindow(date)) return;
    reminders.push({ id: reminderId(key), at: `${date}T${HORA_DO_AVISO}`, title, body });
  };

  const cards = input.cards.filter(card => card.status !== 'CANCELED' && card.push_reminders !== false);
  const cardById = new Map(cards.map(card => [card.id, card]));

  // Fechamento: véspera e dia, para os próximos ciclos de cada cartão com aviso ligado.
  for (const card of cards) {
    if (!card.closing_day && !card.due_day) continue;
    const seen = new Set<string>();
    for (let delta = 0; delta <= 2; delta += 1) {
      const { closingDate } = getInvoiceCycleDates(monthStart(input.today, delta), card.closing_day, card.due_day, null, card);
      if (!closingDate || seen.has(closingDate)) continue;
      seen.add(closingDate);
      push(`close:${card.id}:${closingDate}:-1`, addDays(closingDate, -1), 'Fatura vai fechar', `${card.nickname}: fatura fecha amanhã (${shortDate(closingDate)}).`);
      push(`close:${card.id}:${closingDate}:0`, closingDate, 'Fatura fecha hoje', `${card.nickname}: fatura fecha hoje (${shortDate(closingDate)}).`);
    }
  }

  // Vencimento: só faturas com saldo a pagar.
  for (const due of input.invoiceDues) {
    const card = cardById.get(due.cardId);
    if (!card) continue;
    push(`due:${card.id}:${due.dueDate}:-1`, addDays(due.dueDate, -1), 'Fatura vai vencer', `${card.nickname}: fatura vence amanhã (${shortDate(due.dueDate)}).`);
    push(`due:${card.id}:${due.dueDate}:0`, due.dueDate, 'Fatura vence hoje', `${card.nickname}: fatura vence hoje (${shortDate(due.dueDate)}).`);
  }

  // Contratos: quantos vencem em cada dia (sem nome do cliente na tela de bloqueio).
  const loansDue = new Map<string, number>();
  let overdue = 0;
  for (const loan of input.loans) {
    if (['PAID', 'QUITADO', 'ARCHIVED', 'ARQUIVADO'].includes(String(loan.status || '').toUpperCase())) continue;
    if ((loan as { isArchived?: boolean }).isArchived) continue;
    const next = (loan.installments || [])
      .filter(installment => !isInstallmentPaid(installment, loan.status))
      .map(installment => String(installment.dueDate || '').slice(0, 10))
      .filter(Boolean)
      .sort()[0];
    if (next && next >= input.today) loansDue.set(next, (loansDue.get(next) || 0) + 1);
    else if (next) overdue += 1;
  }
  // Atrasados: um lembrete na manhã seguinte (a agenda é refeita sempre que o app abre).
  if (overdue > 0) {
    push(`overdue:${addDays(input.today, 1)}`, addDays(input.today, 1), overdue === 1 ? 'Contrato em atraso' : 'Contratos em atraso',
      overdue === 1 ? '1 contrato está em atraso. Abra o CapitalFlow para cobrar.' : `${overdue} contratos estão em atraso. Abra o CapitalFlow para cobrar.`);
  }
  for (const [date, count] of loansDue) {
    push(`loans:${date}`, date, count === 1 ? 'Contrato vence hoje' : 'Contratos vencem hoje',
      count === 1 ? '1 contrato vence hoje. Abra o CapitalFlow para cobrar.' : `${count} contratos vencem hoje. Abra o CapitalFlow para cobrar.`);
  }

  return reminders.sort((first, second) => first.at.localeCompare(second.at) || first.id - second.id);
}
