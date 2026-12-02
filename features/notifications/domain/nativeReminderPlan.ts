import type { Loan } from '../../../types';
import type { PersonalWalletCard } from '../../../services/personalWallet.service';
import { getInvoiceCycleDates } from '../../../components/wallet/invoiceStatementDomain';
import { isInstallmentPaid } from '../../../domain/finance/calculations';
import { PAYABLE_RADAR_DAYS, radarEntryDate } from '../../wallet/domain/payableRadar';

/**
 * Avisos agendados no próprio celular (APK). Somente leitura: monta a agenda a partir
 * dos dados já carregados; não grava nada. Sem valores e sem nomes de clientes na tela
 * de bloqueio — só cartão (escolhido pelo usuário) e quantidade de contratos.
 */
export type NativeReminder = { id: number; at: string; title: string; body: string; url: string };

export type NativePayableDue = { id: string; title: string; dueDate: string };

export type NativeInvoiceDue = { cardId: string; dueDate: string; closingDate?: string };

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

export function buildNativeReminderPlan(input: {
  today: string;
  cards: PersonalWalletCard[];
  /** Faturas com saldo a pagar e o vencimento real (dia útil e data informada). */
  invoiceDues: NativeInvoiceDue[];
  /** Contas a pagar em aberto (descrição/credor e vencimento); avisa ao entrar no radar e no dia. */
  payables?: NativePayableDue[];
  loans: Loan[];
}): NativeReminder[] {
  const until = addDays(input.today, JANELA_DIAS);
  const inWindow = (date: string) => date >= input.today && date <= until;
  const reminders: NativeReminder[] = [];
  const push = (key: string, date: string, title: string, body: string, url: string) => {
    if (!inWindow(date)) return;
    reminders.push({ id: reminderId(key), at: `${date}T${HORA_DO_AVISO}`, title, body, url });
  };

  const cards = input.cards.filter(card => card.status !== 'CANCELED' && card.push_reminders !== false);
  const cardById = new Map(cards.map(card => [card.id, card]));

  // Fechamento e vencimento: apenas para ciclos de fatura com saldo em aberto (faturas pagas ou zeradas não disparam aviso).
  const seenClosings = new Set<string>();
  for (const due of input.invoiceDues) {
    const card = cardById.get(due.cardId);
    if (!card) continue;
    const closingDate = due.closingDate || (
      (card.closing_day || card.due_day)
        ? getInvoiceCycleDates(`${due.dueDate.slice(0, 7)}-01`, card.closing_day, card.due_day, due.dueDate, card).closingDate
        : ''
    );
    const target = `/carteira/cartoes?card=${encodeURIComponent(card.id)}&mes=${due.dueDate.slice(0, 7)}`;
    if (closingDate) {
      const closingKey = `${card.id}:${closingDate}`;
      if (!seenClosings.has(closingKey)) {
        seenClosings.add(closingKey);
        push(`close:${card.id}:${closingDate}:-1`, addDays(closingDate, -1), 'Fatura vai fechar', `${card.nickname}: fatura fecha amanhã (${shortDate(closingDate)}).`, target);
        push(`close:${card.id}:${closingDate}:0`, closingDate, 'Fatura fecha hoje', `${card.nickname}: fatura fecha hoje (${shortDate(closingDate)}).`, target);
      }
    }
    push(`due:${card.id}:${due.dueDate}:-1`, addDays(due.dueDate, -1), 'Fatura vai vencer', `${card.nickname}: fatura vence amanhã (${shortDate(due.dueDate)}).`, target);
    push(`due:${card.id}:${due.dueDate}:0`, due.dueDate, 'Fatura vence hoje', `${card.nickname}: fatura vence hoje (${shortDate(due.dueDate)}).`, target);
  }

  // Contas a pagar: aviso quando a conta entra no radar (10 dias antes) e no dia do vencimento.
  for (const payable of input.payables || []) {
    const due = payable.dueDate.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || !payable.title.trim()) continue;
    const target = `/carteira/dividas?divida=${encodeURIComponent(payable.id)}&mes=${due.slice(0, 7)}`;
    push(`payable-radar:${payable.id}`, radarEntryDate(due), 'Conta entrou no radar',
      `${payable.title}: vence em ${PAYABLE_RADAR_DAYS} dias (${shortDate(due)}).`, target);
    push(`payable-due:${payable.id}`, due, 'Conta vence hoje', `${payable.title}: vence hoje (${shortDate(due)}).`, target);
  }

  // Contratos: quantos vencem em cada dia (sem nome do cliente na tela de bloqueio).
  const loansDue = new Map<string, string[]>();
  const overdueIds: string[] = [];
  for (const loan of input.loans) {
    if (['PAID', 'QUITADO', 'ARCHIVED', 'ARQUIVADO'].includes(String(loan.status || '').toUpperCase())) continue;
    if ((loan as { isArchived?: boolean }).isArchived) continue;
    const next = (loan.installments || [])
      .filter(installment => !isInstallmentPaid(installment, loan.status))
      .map(installment => String(installment.dueDate || '').slice(0, 10))
      .filter(Boolean)
      .sort()[0];
    if (next && next >= input.today) loansDue.set(next, [...(loansDue.get(next) || []), loan.id]);
    else if (next) overdueIds.push(loan.id);
  }
  // Atrasados: um lembrete na manhã seguinte (a agenda é refeita sempre que o app abre).
  const overdue = overdueIds.length;
  if (overdue > 0) {
    push(`overdue:${addDays(input.today, 1)}`, addDays(input.today, 1), overdue === 1 ? 'Contrato em atraso' : 'Contratos em atraso',
      overdue === 1 ? '1 contrato está em atraso. Abra o CapitalFlow para cobrar.' : `${overdue} contratos estão em atraso. Abra o CapitalFlow para cobrar.`, overdue === 1 ? `/contrato/${encodeURIComponent(overdueIds[0])}` : '/');
  }
  for (const [date, ids] of loansDue) {
    const count = ids.length;
    push(`loans:${date}`, date, count === 1 ? 'Contrato vence hoje' : 'Contratos vencem hoje',
      count === 1 ? '1 contrato vence hoje. Abra o CapitalFlow para cobrar.' : `${count} contratos vencem hoje. Abra o CapitalFlow para cobrar.`, count === 1 ? `/contrato/${encodeURIComponent(ids[0])}` : '/');
  }

  return reminders.sort((first, second) => first.at.localeCompare(second.at) || first.id - second.id);
}
