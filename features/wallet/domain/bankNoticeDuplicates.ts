import { businessDateInManaus } from '../../../utils/businessDate';
import type {
  PersonalWalletAccount, PersonalWalletCard, PersonalWalletExpense, WalletAccountOperation,
} from '../../../services/personalWallet.service';

/**
 * Previsão de duplicidade cruzada do leitor de notificações bancárias.
 *
 * CapitalFlow e SimpleCapital leem a mesma notificação no aparelho e gravam
 * na mesma fonte (Supabase). Antes de oferecer "lançar", a sugestão é
 * conferida contra os lançamentos que já existem: mesmo valor em centavos,
 * mesmo dia (Manaus; ±1 dia só com corroboração forte), final do cartão e
 * estabelecimento quando a notificação os traz, e banco/conta quando dá para
 * mapear a instituição. Casamento vira selo "Já lançado" com saída clara
 * ("Lançar mesmo assim") para compra igual legítima no mesmo dia.
 *
 * Sem migration: a marca de origem vai nas observações da despesa de cartão
 * (`BANK_NOTICE_ORIGIN_TAG`) e, na conta (a RPC de operação não tem campo de
 * observação), como sufixo visível/editável na descrição. Mesmo sem a marca,
 * o lançamento confirmado é detectável pela regra valor+data+final+
 * estabelecimento — é o que permite enxergar o lançamento feito no outro app.
 */

export const BANK_NOTICE_ORIGIN_TAG = '[origem:notificacao-bancaria]';
export const BANK_NOTICE_ACCOUNT_SUFFIX = '(notificação bancária)';

export function bankNoticeOriginNote(institution: string): string {
  return `Registrado a partir de notificação bancária (${institution}). ${BANK_NOTICE_ORIGIN_TAG}`;
}

export function hasBankNoticeOrigin(text: string | null | undefined): boolean {
  const value = String(text || '');
  return value.includes(BANK_NOTICE_ORIGIN_TAG) || value.includes(BANK_NOTICE_ACCOUNT_SUFFIX);
}

export type BankNoticeForMatch = {
  id?: string;
  packageName?: string;
  direction?: 'IN' | 'OUT';
  cents: number;
  /** Epoch ms da notificação. */
  at: number;
  mode: 'CARD' | 'ACCOUNT';
  institution: string;
  cardLastFour?: string | null;
  merchant?: string | null;
  /** Parcela reconhecida (item 32): valor do aviso pode ser o da parcela. */
  installmentNumber?: number;
  installmentTotal?: number;
  installmentAmountKind?: 'PER_INSTALLMENT' | 'TOTAL' | 'AMBIGUOUS';
};

export type ExistingWalletEntry = {
  id: string;
  kind: 'CARD' | 'ACCOUNT';
  description: string;
  amountCents: number;
  /** YYYY-MM-DD (dia civil do lançamento). */
  dateIso: string;
  createdAtMs: number | null;
  cardLastFour: string | null;
  /** Textos de instituição do cartão/conta (emissor, banco, apelido, chave). */
  institutionTexts: (string | null | undefined)[];
  notes: string | null;
  /** Valor de cada parcela quando a despesa é parcelada (item 32). */
  perInstallmentCents?: number | null;
  installmentCount?: number;
  /** Parcela inicial/total da compra (marca [PARC_INICIAL:N/M]). */
  installmentStart?: number;
  installmentTotal?: number;
};

export type BankNoticeDuplicateMatch = {
  entry: ExistingWalletEntry;
  score: number;
  /** Motivos legíveis do casamento, para mostrar na sugestão. */
  reasons: string[];
};

const normalize = (value: string | null | undefined): string => String(value || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Apelidos por instituição capturada; casamento por palavra inteira normalizada. */
const INSTITUTION_ALIASES: Record<string, string[]> = {
  bradesco: ['bradesco'],
  nubank: ['nubank', 'nu pagamentos', 'nu financeira'],
  'c6 bank': ['c6', 'c6 bank', 'banco c6'],
  inter: ['inter', 'banco inter'],
  picpay: ['picpay', 'pic pay'],
  'mercado pago': ['mercado pago', 'mercadopago'],
  '99pay': ['99pay', '99 pay', '99'],
  infinitepay: ['infinitepay', 'infinite pay', 'cloudwalk'],
  recargapay: ['recargapay', 'recarga pay'],
  'bradesco cartões': ['bradesco'],
  uber: ['uber'],
  // '99 (corridas)' NÃO é banco: sem apelido, nunca pré-seleciona a
  // conta/cartão 99Pay por engano numa corrida paga noutro banco
  // (auditoria 25/12/2026); o veredito de duplicidade fica 'unknown'.
  // Samsung Pay é carteira, não emissor: sem apelido, instituição fica
  // 'unknown' e nunca exclui o casamento com o cartão do banco.
};

const textMatchesAlias = (text: string, alias: string): boolean =>
  text === alias || text.startsWith(`${alias} `) || text.endsWith(` ${alias}`) || text.includes(` ${alias} `);

/**
 * A instituição da notificação corresponde a algum texto da conta/cartão
 * (banco, chave da instituição, apelido)? Usado para pré-selecionar a conta
 * certa no recebimento — notificação do Nubank nunca cai na 99Pay.
 */
export function institutionMatchesTexts(
  institution: string | null | undefined,
  texts: readonly (string | null | undefined)[],
): boolean {
  const aliases = INSTITUTION_ALIASES[normalize(institution)];
  if (!aliases) return false;
  return texts.map(normalize).filter(Boolean)
    .some(text => aliases.some(alias => textMatchesAlias(text, alias)));
}

function institutionVerdict(notice: BankNoticeForMatch, entry: ExistingWalletEntry): 'match' | 'mismatch' | 'unknown' {
  const aliases = INSTITUTION_ALIASES[normalize(notice.institution)];
  if (!aliases) return 'unknown';
  const texts = entry.institutionTexts.map(normalize).filter(Boolean);
  if (!texts.length) return 'unknown';
  if (institutionMatchesTexts(notice.institution, entry.institutionTexts)) return 'match';
  // Só é divergência se algum texto reconhece outra instituição conhecida.
  const known = Object.values(INSTITUTION_ALIASES).flat();
  const otherKnown = texts.some(text => known.some(alias => textMatchesAlias(text, alias)));
  return otherKnown ? 'mismatch' : 'unknown';
}

const STOP_TOKENS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'no', 'na', 'pix', 'compra', 'pagamento', 'cartao', 'conta', 'despesa', 'notificacao', 'bancaria', 'identificada', 'por']);

function merchantTokens(value: string | null | undefined): string[] {
  return normalize(value).split(' ').filter(token => token.length >= 3 && !STOP_TOKENS.has(token));
}

/** 1 = estabelecimento igual/contido; 0 = sem relação; null = sem dado. */
function merchantSimilarity(merchant: string | null | undefined, description: string): number | null {
  const wanted = merchantTokens(merchant);
  if (!wanted.length) return null;
  const found = new Set(merchantTokens(description));
  if (!found.size) return 0;
  const hits = wanted.filter(token => found.has(token)).length;
  return hits / wanted.length;
}

const dayDiff = (aIso: string, bIso: string): number => {
  const a = Date.parse(`${aIso}T12:00:00Z`);
  const b = Date.parse(`${bIso}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return Number.POSITIVE_INFINITY;
  return Math.round(Math.abs(a - b) / 86_400_000);
};

function scoreEntry(notice: BankNoticeForMatch, entry: ExistingWalletEntry): BankNoticeDuplicateMatch | null {
  // Compra parcelada: o aviso pode trazer o valor da parcela enquanto a
  // despesa guarda o total restante — casar também pela parcela evita
  // lançar a mesma compra de novo a cada mês (item 32).
  const perInstallmentMatch = Boolean(
    notice.installmentTotal && notice.installmentTotal >= 2
    && notice.installmentAmountKind !== 'TOTAL'
    && entry.perInstallmentCents && Math.abs(entry.perInstallmentCents - notice.cents) <= 1
    && (entry.amountCents !== notice.cents
      || Boolean(entry.installmentTotal && entry.installmentTotal > 1
        && notice.installmentNumber && notice.installmentNumber > 1)));
  if (entry.amountCents !== notice.cents && !perInstallmentMatch) return null;
  const noticeDate = businessDateInManaus(new Date(notice.at));
  const diff = dayDiff(entry.dateIso, noticeDate);
  // Parcela seguinte da mesma compra: o aviso chega meses depois da
  // data da compra, mas número/total e valor da parcela casam com a
  // despesa já lançada — sem isso, cada mês lançaria a compra de novo.
  const elapsedInstallments = (notice.installmentNumber || 1) - (entry.installmentStart || 1);
  const futureInstallmentMatch = Boolean(perInstallmentMatch
    && notice.installmentNumber && notice.installmentNumber > 1
    && entry.installmentTotal === notice.installmentTotal
    && elapsedInstallments >= 0
    && noticeDate >= entry.dateIso
    && diff >= Math.max(0, (elapsedInstallments - 1) * 28)
    && diff <= (elapsedInstallments === 0 ? 7 : (elapsedInstallments + 1) * 31));
  if (diff > 1 && !futureInstallmentMatch) return null;

  const reasons = [perInstallmentMatch ? 'mesmo valor da parcela' : 'mesmo valor'];
  let score = 40;
  if (futureInstallmentMatch) {
    score += 25;
    reasons.push(`parcela ${notice.installmentNumber}/${notice.installmentTotal} da mesma compra`);
  } else if (diff === 0) { score += 25; reasons.push('mesmo dia'); }
  else { score += 5; reasons.push('dia vizinho'); }

  // Modo: compra no cartão casa com despesa de cartão; débito/Pix com conta.
  if (entry.kind === notice.mode) { score += 10; reasons.push(notice.mode === 'CARD' ? 'cartão' : 'conta'); }
  else score -= 15;

  const noticeLastFour = /^\d{4}$/.test(String(notice.cardLastFour || '')) ? String(notice.cardLastFour) : null;
  if (noticeLastFour && entry.cardLastFour) {
    if (noticeLastFour !== entry.cardLastFour) return null;
    score += 25; reasons.push(`cartão final ${noticeLastFour}`);
  }

  const institution = institutionVerdict(notice, entry);
  if (institution === 'match') { score += 15; reasons.push(notice.institution); }
  else if (institution === 'mismatch') return null;

  const similarity = merchantSimilarity(notice.merchant, entry.description);
  if (similarity !== null) {
    if (similarity >= 0.5) { score += 20; reasons.push('estabelecimento semelhante'); }
    else if (similarity > 0) score += 8;
    else score -= 10;
  }

  if (hasBankNoticeOrigin(entry.notes) || hasBankNoticeOrigin(entry.description)) {
    score += 20; reasons.push('origem: notificação bancária');
  }

  // Hora: lançamento criado perto da notificação corrobora; criado muito
  // antes dela (ex.: compra da manhã de mesmo valor) enfraquece.
  if (entry.createdAtMs !== null && Number.isFinite(entry.createdAtMs)) {
    const deltaHours = (entry.createdAtMs - notice.at) / 3_600_000;
    if (deltaHours >= -2 && deltaHours <= 12) { score += 10; reasons.push('horário próximo'); }
    else if (deltaHours < -12) score -= 20;
  }

  // Mesmo dia exige corroboração além de valor+data; dia vizinho, forte.
  const threshold = diff === 0 || futureInstallmentMatch ? 75 : 95;
  return score >= threshold ? { entry, score, reasons } : null;
}

/**
 * Melhor casamento da sugestão com um lançamento existente, ou null.
 * Nunca bloqueia: quem chama mantém "Lançar mesmo assim" sempre disponível.
 */
export function findBankNoticeDuplicate(
  notice: BankNoticeForMatch,
  entries: readonly ExistingWalletEntry[],
): BankNoticeDuplicateMatch | null {
  if (!Number.isSafeInteger(notice.cents) || notice.cents <= 0 || !Number.isFinite(notice.at)) return null;
  let best: BankNoticeDuplicateMatch | null = null;
  for (const entry of entries) {
    const match = scoreEntry(notice, entry);
    if (match && (!best || match.score > best.score)) best = match;
  }
  return best;
}

const toCents = (amount: number): number => Math.round(Number(amount || 0) * 100);
const toMs = (value: string | null | undefined): number | null => {
  const ms = value ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
};

/** Lançamentos da fonte comum que podem ser a mesma compra da notificação. */
export function collectExistingWalletEntries(snapshot: {
  accounts: readonly PersonalWalletAccount[];
  cards: readonly PersonalWalletCard[];
  expenses: readonly PersonalWalletExpense[];
  accountOperations: readonly WalletAccountOperation[];
}): ExistingWalletEntry[] {
  const cardsById = new Map(snapshot.cards.map(card => [card.id, card]));
  const accountsById = new Map(snapshot.accounts.map(account => [account.id, account]));
  const entries: ExistingWalletEntry[] = [];

  for (const expense of snapshot.expenses) {
    if (expense.is_opening_summary || expense.is_invoice_credit) continue;
    if (expense.entry_type === 'INVOICE_OVERRIDE') continue;
    if (String(expense.status || '').toUpperCase() === 'CANCELED') continue;
    const card = expense.card_id ? cardsById.get(expense.card_id) : undefined;
    const account = expense.account_id ? accountsById.get(expense.account_id) : undefined;
    if (!card && !account) continue;
    entries.push({
      id: expense.id,
      kind: card ? 'CARD' : 'ACCOUNT',
      description: expense.description,
      amountCents: toCents(expense.amount),
      dateIso: String(expense.expense_date || '').slice(0, 10),
      createdAtMs: toMs(expense.created_at),
      cardLastFour: card?.last_four && /^\d{4}$/.test(card.last_four) ? card.last_four : null,
      institutionTexts: card
        ? [card.issuer, card.institution_key, card.nickname]
        : [account?.bank_name, account?.institution_key, account?.nickname],
      notes: expense.notes ?? null,
      // Última parcela restante (count=1 com tag N/M) também tem valor
      // de parcela: é o próprio total restante.
      perInstallmentCents: Number(expense.installment_count || 1) > 1
        || /\[PARC_INICIAL:\d{1,3}\/(\d{1,3})\]/.test(String(expense.notes || ''))
        ? Math.round(toCents(expense.amount)
          / Math.max(1, Number(expense.installment_count || 1))) : null,
      installmentCount: Math.max(1, Number(expense.installment_count || 1)),
      ...(() => {
        const tag = String(expense.notes || '').match(/\[PARC_INICIAL:(\d{1,3})\/(\d{1,3})\]/);
        return tag
          ? { installmentStart: Number(tag[1]), installmentTotal: Number(tag[2]) }
          : Number(expense.installment_count || 1) > 1
            ? { installmentStart: 1, installmentTotal: Number(expense.installment_count) }
            : {};
      })(),
    });
  }

  for (const operation of snapshot.accountOperations) {
    if (operation.voided_at) continue;
    if (operation.operation_type !== 'EXPENSE' && operation.operation_type !== 'PAYMENT'
      && operation.operation_type !== 'EXTERNAL_TRANSFER') continue;
    const account = operation.from_account_id ? accountsById.get(operation.from_account_id) : undefined;
    if (!account) continue;
    entries.push({
      id: operation.id,
      kind: 'ACCOUNT',
      description: operation.description,
      amountCents: toCents(operation.amount),
      dateIso: String(operation.operation_date || '').slice(0, 10),
      createdAtMs: toMs(operation.created_at) ?? toMs(operation.occurred_at),
      cardLastFour: null,
      institutionTexts: [account.bank_name, account.institution_key, account.nickname],
      notes: null,
    });
  }

  return entries;
}

/**
 * Mesma compra notificada por duas fontes (ex.: Bradesco E Samsung Pay,
 * Uber E cartão): outra sugestão no radar com mesmo valor, mesma direção,
 * fonte diferente e horário próximo (até 2h; ou mesmo dia com final do
 * cartão/estabelecimento corroborando). Só sinaliza — a tela oferece
 * vincular à outra sugestão em vez de lançar de novo.
 */
export function findCrossSourceDuplicate<T extends BankNoticeForMatch>(
  notice: T,
  others: readonly T[],
): T | null {
  if (!Number.isSafeInteger(notice.cents) || notice.cents <= 0) return null;
  for (const other of others) {
    if (other === notice || (notice.id && other.id === notice.id)) continue;
    if (other.cents !== notice.cents) continue;
    if ((other.direction || 'OUT') !== (notice.direction || 'OUT')) continue;
    const sameSource = notice.packageName && other.packageName
      ? notice.packageName === other.packageName
      : normalize(other.institution) === normalize(notice.institution);
    if (sameSource) continue;
    const deltaMs = Math.abs(other.at - notice.at);
    if (deltaMs <= 2 * 3_600_000) return other;
    const sameDay = businessDateInManaus(new Date(other.at)) === businessDateInManaus(new Date(notice.at));
    const sameLastFour = notice.cardLastFour && other.cardLastFour
      && notice.cardLastFour === other.cardLastFour;
    const similarity = merchantSimilarity(notice.merchant, other.merchant || '');
    if (sameDay && (sameLastFour || (similarity !== null && similarity >= 0.5))) return other;
  }
  return null;
}
