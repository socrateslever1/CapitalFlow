import { institutionMatchesTexts, type BankNoticeForMatch } from './bankNoticeDuplicates';

/**
 * Regras puras da conferência do radar de notificações (ajustes de
 * 23/12/2026, paridade com o SimpleCapital): classificação de pagamento de
 * fatura, inversão de direção, pré-sugestão de cliente pelo pagador,
 * estados do histórico e folha automática ligável/só recentes.
 *
 * Nada aqui escreve: a tela só executa o que estas funções decidem, e a
 * baixa continua sendo a RPC oficial de cada fluxo (fatura, parcela,
 * acordo, lançamento comum), sempre após confirmação do usuário.
 */

export type BankNoticeStatus = 'PENDING' | 'CONFIRMED' | 'IGNORED' | 'LINKED';

export const BANK_NOTICE_STATUS_LABEL: Record<BankNoticeStatus, string> = {
  PENDING: 'Pendente',
  CONFIRMED: 'Confirmada',
  IGNORED: 'Ignorada',
  LINKED: 'Vinculada',
};

export function normalizeBankNoticeStatus(value: unknown): BankNoticeStatus {
  return value === 'CONFIRMED' || value === 'IGNORED' || value === 'LINKED'
    ? value : 'PENDING';
}

/**
 * Confirmada/vinculada nunca volta a ser oferecida para lançar (a baixa já
 * aconteceu ou foi vinculada); pendente e ignorada podem ser conferidas e
 * lançadas/vinculadas depois pelo histórico.
 */
export const bankNoticeCanReview = (status: BankNoticeStatus): boolean =>
  status === 'PENDING' || status === 'IGNORED';

/** Inversão recebimento ↔ pagamento: mesma sugestão, direção trocada. */
export function flipBankNoticeDirection<T extends BankNoticeForMatch>(notice: T): T {
  const direction = (notice.direction || 'OUT') === 'IN' ? 'OUT' : 'IN';
  return {
    ...notice,
    direction,
    // Pagamento invertido de um recebimento é débito/Pix em conta, nunca
    // compra no cartão; recebimento ignora o modo.
    mode: direction === 'OUT' ? 'ACCOUNT' : notice.mode,
  };
}

export type InvoiceCycleOption = {
  cardId: string;
  dueMonth: string;
  amountCents: number;
};

export type InvoiceCardLike = {
  id: string;
  nickname: string;
  issuer: string | null;
  institution_key?: string | null;
  last_four: string | null;
  status: string;
};

export type InvoicePaymentSuggestion = {
  /** Classificação automática "Pagamento de fatura" na conferência. */
  classified: boolean;
  reason: 'exact-amount' | 'invoice-text' | 'invoice-notice' | null;
  cardId: string | null;
  dueMonth: string | null;
  invoiceAmountCents: number | null;
  /** Valor da notificação acima do saldo da fatura pré-selecionada. */
  aboveInvoice: boolean;
  /** Mais de uma fatura do mesmo banco com o mesmo valor exato. */
  ambiguous: boolean;
};

const normalizeBankText = (value: string | null | undefined): string => String(value || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Mesmo banco fora da tabela de apelidos: igualdade exata do nome
 * normalizado, NUNCA prefixo nem remoção de palavras — "Banco
 * Exemplo" não é "Banco Exemplo Mais" nem "Exemplo Financeira", e
 * pré-selecionar errado lança na conta errada. Sem igualdade, a
 * folha pede a escolha em vez de chutar.
 */
const sameBankCoreName = (institution: string, texts: readonly (string | null | undefined)[]): boolean => {
  const name = normalizeBankText(institution);
  return Boolean(name) && texts.some(text => normalizeBankText(text) === name);
};

const cardIsSameBank = (notice: BankNoticeForMatch, card: InvoiceCardLike): boolean => {
  if (notice.cardLastFour && card.last_four === notice.cardLastFour) return true;
  if (institutionMatchesTexts(notice.institution, [card.issuer, card.institution_key])) {
    return true;
  }
  if (!String(card.issuer || '').trim() && !String(card.institution_key || '').trim()
    && institutionMatchesTexts(notice.institution, [card.nickname])) {
    return true;
  }
  // Emissor fora da tabela de apelidos: igualdade do nome central.
  return sameBankCoreName(notice.institution, [card.issuer, card.institution_key]);
};

/**
 * Sugestão de saída que casa com fatura de cartão do mesmo banco (valor
 * exato em centavos) ou cujo texto indica pagamento de fatura classifica
 * como "Pagamento de fatura", com cartão/fatura pré-selecionados e
 * trocáveis na tela. Valor divergente com texto de fatura continua
 * classificável (baixa parcial); acima da fatura gera aviso e a baixa
 * nunca acontece sozinha.
 */
export function suggestInvoicePayment(
  notice: BankNoticeForMatch & { invoiceHint?: boolean; invoiceNotice?: boolean },
  cards: readonly InvoiceCardLike[],
  cycles: readonly InvoiceCycleOption[],
): InvoicePaymentSuggestion {
  const empty: InvoicePaymentSuggestion = {
    classified: false, reason: null, cardId: null, dueMonth: null,
    invoiceAmountCents: null, aboveInvoice: false, ambiguous: false,
  };
  if ((notice.direction || 'OUT') !== 'OUT') return empty;
  const activeCards = cards.filter(card => String(card.status || '').toUpperCase() !== 'ARCHIVED');
  const openCycles = cycles.filter(cycle => cycle.amountCents > 0
    && activeCards.some(card => card.id === cycle.cardId));
  const sameBankIds = new Set(activeCards.filter(card => cardIsSameBank(notice, card)).map(card => card.id));
  const sameBankCycles = openCycles.filter(cycle => sameBankIds.has(cycle.cardId))
    .sort((a, b) => a.dueMonth.localeCompare(b.dueMonth));

  const exact = sameBankCycles.filter(cycle => cycle.amountCents === notice.cents);
  if (exact.length) {
    const chosen = exact[0];
    return {
      classified: true, reason: 'exact-amount', cardId: chosen.cardId,
      dueMonth: chosen.dueMonth, invoiceAmountCents: chosen.amountCents,
      aboveInvoice: false, ambiguous: exact.length > 1,
    };
  }
  // Aviso de fatura (fechou/vence) também abre na classificação Fatura
  // com cartão/fatura pré-selecionados — mas é aviso, não pagamento:
  // a folha diz isso e só baixa se ele confirmar (item 37).
  if (!notice.invoiceHint && !notice.invoiceNotice) return empty;
  // Texto indica fatura: pré-seleciona a fatura aberta do mesmo banco mais
  // próxima do valor (parcial ou acima); sem cartão do banco, a tela deixa
  // escolher qualquer cartão/fatura.
  const pool = sameBankCycles.length ? sameBankCycles : [...openCycles]
    .sort((a, b) => a.dueMonth.localeCompare(b.dueMonth));
  // Baixa parcial cabe na fatura mais antiga que comporta o valor; se
  // nenhuma comporta, pré-seleciona a mais antiga e avisa o excedente.
  const chosen = pool.find(cycle => cycle.amountCents >= notice.cents) || pool[0] || null;
  return {
    classified: true, reason: notice.invoiceNotice ? 'invoice-notice' : 'invoice-text',
    cardId: chosen?.cardId ?? null, dueMonth: chosen?.dueMonth ?? null,
    invoiceAmountCents: chosen?.amountCents ?? null,
    aboveInvoice: Boolean(chosen && notice.cents > chosen.amountCents),
    ambiguous: false,
  };
}

const normalizeName = (value: string | null | undefined): string => String(value || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const NAME_STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
const nameTokens = (value: string | null | undefined): string[] =>
  normalizeName(value).split(' ').filter(token => token.length >= 2 && !NAME_STOP.has(token));

export type ClientSuggestion = {
  clientId: string | null;
  /** Clientes que casaram; mais de um = ambíguo, nenhum é pré-selecionado. */
  candidateIds: string[];
};

/**
 * Nome do pagador na notificação pré-sugere o cliente quando casa sem
 * ambiguidade: nome completo igual/contido ou primeiro+último nome.
 * Casamento parcial de um nome só nunca pré-seleciona.
 */
export function suggestClientByPayer(
  payer: string | null | undefined,
  clients: readonly { id: string; name: string }[],
): ClientSuggestion {
  const payerTokens = nameTokens(payer);
  if (payerTokens.length < 2) return { clientId: null, candidateIds: [] };
  const payerSet = new Set(payerTokens);
  // Força do casamento: nome completo > primeiro+último > primeiro+segundo.
  // Só o grupo mais forte conta; empate no topo é ambíguo.
  const scored = clients.map(client => {
    const tokens = nameTokens(client.name);
    let score = 0;
    if (tokens.length < 2) score = normalizeName(client.name) === normalizeName(payer) ? 3 : 0;
    else if (tokens.every(token => payerSet.has(token))) score = 3;
    else if (payerSet.has(tokens[0]) && payerSet.has(tokens[tokens.length - 1])) score = 2;
    else if (payerSet.has(tokens[0]) && payerSet.has(tokens[1])) score = 1;
    return { id: client.id, score };
  }).filter(entry => entry.score > 0);
  const best = scored.reduce((max, entry) => Math.max(max, entry.score), 0);
  const candidates = scored.filter(entry => entry.score === best).map(entry => entry.id);
  return {
    clientId: candidates.length === 1 ? candidates[0] : null,
    candidateIds: candidates,
  };
}

/** Folha automática: só itens recentes (7 dias) sobem sozinhos. */
export const BANK_NOTICE_AUTO_SHEET_RECENT_DAYS = 7;
export function recentBankNotices<T extends { at: number }>(
  items: readonly T[], now: number = Date.now(),
): T[] {
  const floor = now - BANK_NOTICE_AUTO_SHEET_RECENT_DAYS * 86_400_000;
  return items.filter(item => item.at >= floor && item.at <= now + 60_000);
}

/** Folha automática ligável nas configurações; padrão ligada. */
export const bankNoticeAutoSheetEnabledKey = (userId: string): string =>
  `capitalflow:bank-notice-auto-sheet-enabled:${userId}`;

export function parseBankNoticeAutoSheetEnabled(raw: string | null | undefined): boolean {
  return raw !== '0' && raw !== 'false';
}

/**
 * Valor da notificação já formatado para o campo da folha única:
 * a conferência abre com o valor preenchido (nunca 0,00), editável.
 */
export const bankNoticePrefillAmountText = (cents: number): string =>
  (Math.max(0, Math.round(cents)) / 100)
    .toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type NoticeAccountLike = {
  id: string;
  nickname: string;
  bank_name?: string | null;
  institution_key?: string | null;
  archived_at?: string | null;
};

/**
 * Instituição fora da tabela de apelidos ainda casa pelo nome do banco
 * da conta (igualdade/contenção por palavra, sem palavras genéricas) —
 * o mesmo fallback que o cartão já tinha (`cardIsSameBank`). Apelido
 * da conta não entra no fallback: "Conta do Nubank" nomeada pelo
 * usuário não prova o banco quando a instituição é desconhecida.
 */
// Carteira/serviço não é banco emissor: nunca pré-seleciona conta,
// mesmo que exista conta apelidada com esse nome.
const NON_BANK_INSTITUTIONS = new Set(['samsung pay', 'uber', '99 corridas']);
const accountIsSameBank = (notice: BankNoticeForMatch, account: NoticeAccountLike): boolean => {
  if (NON_BANK_INSTITUTIONS.has(normalizeBankText(notice.institution))) return false;
  const bankTexts = [account.bank_name, account.institution_key];
  if (institutionMatchesTexts(notice.institution, bankTexts)) return true;
  if (sameBankCoreName(notice.institution, bankTexts)) return true;
  // Banco da conta conhecido e diferente: apelido ("Conta Nubank" numa
  // conta de outro banco) nunca prova a origem — pré-selecionar seria
  // lançar na conta errada. Apelido só vale sem banco cadastrado.
  if (bankTexts.some(text => String(text || '').trim())) return false;
  return institutionMatchesTexts(notice.institution, [account.nickname]);
};

/**
 * Contas do mesmo banco da notificação (candidatas à pré-seleção).
 * Mais de uma = ambíguo: a folha mostra as candidatas primeiro e pede
 * a escolha, em vez de cair em branco sem explicação.
 */
export function matchBankNoticeAccountCandidates<T extends NoticeAccountLike>(
  notice: BankNoticeForMatch, accounts: readonly T[],
): T[] {
  return accounts.filter(account => !account.archived_at && accountIsSameBank(notice, account));
}

/**
 * Conta do mesmo banco da notificação, só quando o casamento é único —
 * ambíguo ou carteira intermediária (Samsung Pay) não pré-seleciona:
 * a escolha fica visível na mesma folha, sem passo escondido.
 */
export function matchBankNoticeAccount<T extends NoticeAccountLike>(
  notice: BankNoticeForMatch, accounts: readonly T[],
): T | null {
  const matches = matchBankNoticeAccountCandidates(notice, accounts);
  return matches.length === 1 ? matches[0] : null;
}

/** Cartão pelo final da notificação ou, sem final, pelo banco único. */
export function matchBankNoticeCard<T extends InvoiceCardLike>(
  notice: BankNoticeForMatch, cards: readonly T[],
): T | null {
  const active = cards.filter(card => String(card.status || '').toUpperCase() !== 'ARCHIVED');
  if (notice.cardLastFour) {
    const byLastFour = active.filter(card => card.last_four === notice.cardLastFour);
    if (byLastFour.length === 1) return byLastFour[0];
    if (byLastFour.length > 1) return null;
  }
  const matches = active.filter(card => cardIsSameBank(notice, card));
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Agrupamento por dia civil de Manaus para a lista densa do radar
 * (redesenho 25/12/2026): cabeçalho enxuto "Hoje/Ontem/data" com
 * contagem e total líquido do dia, itens do mais novo para o mais
 * antigo. Só apresentação — nenhuma regra de lançamento muda.
 */
export type BankNoticeDayGroup<T> = {
  /** Dia civil America/Manaus (AAAA-MM-DD). */
  day: string;
  label: string;
  items: T[];
  inCents: number;
  outCents: number;
  netCents: number;
};

const manausDay = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Manaus', year: 'numeric', month: '2-digit', day: '2-digit',
});
const manausWeekday = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Manaus', weekday: 'short',
});

export function bankNoticeDayKey(at: number): string {
  const parts = manausDay.formatToParts(new Date(at));
  const get = (type: string) => parts.find(part => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function groupBankNoticesByDay<
  T extends { at: number; cents: number; direction?: 'IN' | 'OUT' },
>(items: readonly T[], now: number = Date.now()): BankNoticeDayGroup<T>[] {
  const today = bankNoticeDayKey(now);
  const yesterday = bankNoticeDayKey(now - 86_400_000);
  const groups = new Map<string, BankNoticeDayGroup<T>>();
  for (const item of [...items].sort((a, b) => b.at - a.at)) {
    const day = bankNoticeDayKey(item.at);
    let group = groups.get(day);
    if (!group) {
      const [year, month, date] = day.split('-');
      const label = day === today ? 'Hoje'
        : day === yesterday ? 'Ontem'
          : `${manausWeekday.format(new Date(item.at)).replace('.', '')} ${date}/${month}`
            + (year === today.slice(0, 4) ? '' : `/${year}`);
      group = { day, label, items: [], inCents: 0, outCents: 0, netCents: 0 };
      groups.set(day, group);
    }
    group.items.push(item);
    if (item.direction === 'IN') group.inCents += item.cents;
    else group.outCents += item.cents;
    group.netCents = group.inCents - group.outCents;
  }
  return [...groups.values()].sort((a, b) => b.day.localeCompare(a.day));
}
