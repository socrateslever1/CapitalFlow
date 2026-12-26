import { findBankBrand } from '../../../utils/bankLogoRegistry';

/**
 * Reconhecimento de compra parcelada + instituição (item 32 da fila,
 * pedido do proprietário em 25/12/2026): "reconhecer compra parcelada
 * alem de reconhecer a instituição".
 *
 * Sem migration: a compra continua sendo UMA despesa de cartão
 * (`personal_wallet_expenses.amount` = total restante, `installment_count`
 * = parcelas restantes) com as parcelas futuras vinculadas em
 * `personal_wallet_expense_installments` pela RPC oficial, e a parcela
 * inicial no meio do caminho vai na marca `[PARC_INICIAL:N/M]` das
 * observações (mesmo padrão do lançamento manual). O consumo conta a
 * despesa uma vez, na data da compra — parcela futura é compromisso de
 * fatura, nunca gasto novo, e o total não se repete a cada mês.
 *
 * Regra de ouro: padrão explícito reconhece; padrão ambíguo SINALIZA e
 * deixa corrigível na conferência — nunca chuta em silêncio.
 */

export type InstallmentAmountKind = 'PER_INSTALLMENT' | 'TOTAL' | 'AMBIGUOUS';

export type InstallmentHint = {
  /** Parcela atual (1 quando a compra está começando). */
  number: number;
  /** Total de parcelas da compra. */
  total: number;
  /** O valor que acompanha o texto é a parcela, o total, ou não dá para saber. */
  amountKind: InstallmentAmountKind;
  /** true quando o reconhecimento precisa de conferência humana. */
  ambiguous: boolean;
  /** Motivo legível da ambiguidade (vazio quando explícito). */
  reason: string;
};

const validPair = (number: number, total: number): boolean =>
  Number.isInteger(number) && Number.isInteger(total)
  && number >= 1 && total >= 2 && total <= 48 && number <= total;

/**
 * Extrai a parcela de um texto (notificação, descrição manual ou linha
 * de extrato/fatura). `context` muda só o padrão nu "N/M": em extrato de
 * fatura ele é a parcela da linha (valor = parcela); em notificação/
 * descrição solta pode ser data ou fração, então sinaliza ambíguo.
 */
export function parseInstallmentText(
  text: string | null | undefined,
  context: 'notice' | 'manual' | 'statement' = 'notice',
): InstallmentHint | null {
  const raw = String(text || '');
  if (!raw.trim()) return null;
  const found: InstallmentHint[] = [];
  const ranges: [number, number][] = [];
  const push = (hint: InstallmentHint | null, match?: RegExpMatchArray) => {
    if (!hint) return;
    found.push(hint);
    if (match && match.index !== undefined) ranges.push([match.index, match.index + match[0].length]);
  };
  const overlaps = (match: RegExpMatchArray): boolean => match.index !== undefined
    && ranges.some(([start, end]) => match.index! < end && match.index! + match[0].length > start);

  // "parcela 2 de 10" / "parc. 2/10" / "2ª parcela de 10": valor = parcela.
  for (const match of raw.matchAll(/\bparc(?:ela)?\.?\s*(\d{1,2})\s*(?:de|\/)\s*(\d{1,2})\b/gi)) {
    const number = Number(match[1]); const total = Number(match[2]);
    if (validPair(number, total)) {
      push({ number, total, amountKind: 'PER_INSTALLMENT', ambiguous: false, reason: '' }, match);
    }
  }
  for (const match of raw.matchAll(/\b(\d{1,2})\s*[ªa]\s*(?:parcela\s*)?(?:de|\/)\s*(\d{1,2})\b/gi)) {
    const number = Number(match[1]); const total = Number(match[2]);
    if (validPair(number, total) && (/parcela/i.test(match[0]) || context === 'statement')) {
      push({ number, total, amountKind: 'PER_INSTALLMENT', ambiguous: false, reason: '' }, match);
    }
  }
  // "10x de R$ 100" / "10 parcelas de R$ 100": valor = parcela, compra
  // nova. Em extrato não informa a parcela atual: ambíguo, não presume.
  for (const match of raw.matchAll(/\b(\d{1,2})\s*(?:x|parcelas?)\s+de\s+R\$/gi)) {
    const total = Number(match[1]);
    if (validPair(1, total)) {
      push(context === 'statement'
        ? {
          number: 1, total, amountKind: 'AMBIGUOUS', ambiguous: true,
          reason: `"${total}x" não informa a parcela atual — confira antes de importar.`,
        }
        : { number: 1, total, amountKind: 'PER_INSTALLMENT', ambiguous: false, reason: '' },
      match);
    }
  }
  // "em 10x" / "parcelado em 10 vezes" / "em 10 parcelas": valor = total.
  for (const match of raw.matchAll(/\b(?:parcelad[oa]\s+)?em\s+(\d{1,2})\s*(?:x|vezes|parcelas?)\b(?!\s+de\s+R\$)/gi)) {
    const total = Number(match[1]);
    if (validPair(1, total)) {
      // Em fatura/extrato, "em 10x" não diz a parcela atual: ambíguo,
      // a importação não presume 1/10. Fora dele, é compra nova pelo total.
      push(context === 'statement'
        ? {
          number: 1, total, amountKind: 'AMBIGUOUS', ambiguous: true,
          reason: `"em ${total}x" não informa a parcela atual — confira antes de importar.`,
        }
        : {
          number: 1, total, amountKind: 'TOTAL', ambiguous: false, reason: '',
        }, match);
    }
  }
  // Em extrato, "2 de 12" solto também é a parcela da linha.
  if (context === 'statement') {
    for (const match of raw.matchAll(/\b(\d{1,2})\s+de\s+(\d{1,2})\b/gi)) {
      if (overlaps(match)) continue;
      const number = Number(match[1]); const total = Number(match[2]);
      if (validPair(number, total)) {
        push({ number, total, amountKind: 'PER_INSTALLMENT', ambiguous: false, reason: '' }, match);
      }
    }
  }
  // Padrão nu "2/10" (sem data completa colada: "02/10/2026" é data).
  {
    for (const match of raw.matchAll(/(?<![\d/])(\d{1,2})\s*\/\s*(\d{1,2})(?![\d/])/g)) {
      if (overlaps(match)) continue;
      const number = Number(match[1]); const total = Number(match[2]);
      if (!validPair(number, total)) continue;
      if (context === 'statement') {
        push({ number, total, amountKind: 'PER_INSTALLMENT', ambiguous: false, reason: '' }, match);
      } else {
        push({
          number, total, amountKind: 'AMBIGUOUS', ambiguous: true,
          reason: `"${number}/${total}" pode ser parcela ${number} de ${total} — confira se o valor é o da parcela ou o total da compra.`,
        }, match);
      }
    }
  }
  // "10x" solto, sem "em" nem "de R$": parcelada, mas o valor pode ser
  // o total ou o da parcela — sinaliza em vez de chutar.
  {
    for (const loose of raw.matchAll(/\b(\d{1,2})\s*x\b/gi)) {
      if (overlaps(loose)) continue;
      if (validPair(1, Number(loose[1]))) {
        push({
          number: 1, total: Number(loose[1]), amountKind: 'AMBIGUOUS', ambiguous: true,
          reason: `"${loose[1]}x" indica compra parcelada — confira se o valor é o total ou o de cada parcela.`,
        }, loose);
      }
    }
  }
  if (!found.length) return null;
  const explicit = found.filter(hint => !hint.ambiguous);
  const pool = explicit.length && explicit.every(hint =>
    found.every(other => other.number === hint.number && other.total === hint.total))
    ? explicit : found;
  const distinct = new Map(pool.map(hint => [`${hint.number}/${hint.total}/${hint.amountKind}`, hint]));
  if (distinct.size > 1) {
    const first = pool[0];
    return {
      ...first, amountKind: 'AMBIGUOUS', ambiguous: true,
      reason: 'O texto traz mais de um padrão de parcela — confira número, total e valor.',
    };
  }
  return pool[0];
}

export type InstallmentAmounts = {
  perInstallmentCents: number;
  totalCents: number;
  /** Parcelas restantes incluindo a atual. */
  remaining: number;
  remainingCents: number;
};

/** Deriva parcela/total/restante em centavos a partir do valor informado. */
export function resolveInstallmentAmounts(
  cents: number,
  hint: Pick<InstallmentHint, 'number' | 'total'>,
  amountKind: Exclude<InstallmentAmountKind, 'AMBIGUOUS'>,
): InstallmentAmounts {
  const safeCents = Math.max(0, Math.round(cents));
  const total = Math.min(48, Math.max(1, Math.trunc(hint.total) || 1));
  const number = Math.min(total, Math.max(1, Math.trunc(hint.number) || 1));
  const remaining = total - number + 1;
  if (amountKind === 'PER_INSTALLMENT') {
    return {
      perInstallmentCents: safeCents,
      totalCents: safeCents * total,
      remaining,
      remainingCents: safeCents * remaining,
    };
  }
  // Mesma distribuição da RPC: parcela base truncada e resto de
  // centavos na última — restante exato, sem perder centavo. Ao gravar
  // só o restante, a RPC redistribui os centavos entre as restantes
  // (total igual; parcela individual pode variar 1 centavo).
  const baseCents = total > 0 ? Math.trunc(safeCents / total) : safeCents;
  return {
    perInstallmentCents: baseCents,
    totalCents: safeCents,
    remaining,
    remainingCents: safeCents - baseCents * (number - 1),
  };
}

/** Rótulo curto e honesto da parcela reconhecida (radar/histórico/listas). */
export function installmentHintLabel(
  hint: Pick<InstallmentHint, 'number' | 'total' | 'ambiguous'> | null | undefined,
): string | null {
  if (!hint || hint.total < 2) return null;
  return hint.ambiguous
    ? `Parcela ${hint.number}/${hint.total}? confira`
    : `Parcela ${hint.number}/${hint.total}`;
}

const cleanLabel = (value: string | null | undefined): string =>
  String(value || '').replace(/\s+/g, ' ').trim();

/** Nome bonito da instituição: catálogo de bancos quando reconhece. */
export function institutionDisplayName(
  ...texts: (string | null | undefined)[]
): string | null {
  for (const text of texts) {
    const clean = cleanLabel(text);
    if (!clean) continue;
    const brand = findBankBrand(clean);
    if (brand) return brand.name;
  }
  for (const text of texts) {
    const clean = cleanLabel(text);
    // Chave interna (ex.: "bradesco_cartoes") não é nome de exibição.
    if (clean && !/^[a-z0-9]+(?:[_-][a-z0-9]+)+$/.test(clean)) return clean;
  }
  return null;
}

export type AccountInstitutionLike = {
  nickname?: string | null;
  bank_name?: string | null;
  institution_key?: string | null;
  account_type?: string | null;
};

/** Instituição da conta para exibição em lançamento/extrato/histórico. */
export function accountInstitutionLabel(account: AccountInstitutionLike | null | undefined): string | null {
  if (!account) return null;
  if (String(account.account_type || '').toUpperCase() === 'CASH') return 'Carteira física';
  const institution = institutionDisplayName(account.bank_name, account.institution_key);
  const nickname = cleanLabel(account.nickname);
  if (institution && nickname) {
    if (institution.toLowerCase() === nickname.toLowerCase()) return institution;
    // Apelido já nomeia o banco ("Bradesco PM"): ele distingue a conta.
    if (nickname.toLowerCase().includes(institution.toLowerCase())) return nickname;
    return `${institution} · ${nickname}`;
  }
  return institution || nickname || null;
}

export type CardInstitutionLike = {
  nickname?: string | null;
  issuer?: string | null;
  institution_key?: string | null;
  last_four?: string | null;
};

/** Instituição do cartão (emissor + final) para exibição em lançamento. */
export function cardInstitutionLabel(card: CardInstitutionLike | null | undefined): string | null {
  if (!card) return null;
  const institution = institutionDisplayName(card.issuer, card.institution_key);
  const nickname = cleanLabel(card.nickname);
  const base = institution && nickname
    ? institution.toLowerCase() === nickname.toLowerCase() ? institution
      : nickname.toLowerCase().includes(institution.toLowerCase()) ? nickname
        : `${institution} · ${nickname}`
    : institution || nickname || null;
  if (!base) return null;
  return /^\d{4}$/.test(String(card.last_four || ''))
    ? `${base} •••• ${card.last_four}` : base;
}
