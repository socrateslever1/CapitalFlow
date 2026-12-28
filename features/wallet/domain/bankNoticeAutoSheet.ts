/**
 * Regras da folha automática de sugestões do radar de notificações
 * (pedido do proprietário em 23/12/2026: aparecer sozinha ao abrir o app,
 * só na versão mobile, com possibilidade de ignorar).
 *
 * Domínio puro, sem React nem bridge: a tela só executa o que estas
 * funções decidem, e os testes travam mobile-only, não-repetir-no-dia,
 * ignorar-tudo e não-abrir-sobre-modal.
 */

/**
 * Uma interrupção só ao abrir (28/12/2026, paridade SimpleCapital):
 * sugestões novas têm prioridade; lembrete vencido espera a janela de
 * decisão ('pending') e, se as sugestões abrirem, fica no sino/FAB até
 * a próxima abertura. Quem chega primeiro reivindica; o outro não
 * empilha na mesma abertura.
 */
export type OpeningInterruption = '' | 'pending' | 'bank' | 'reminder';

export function claimOpeningInterruption(
  current: OpeningInterruption,
  who: 'bank' | 'reminder',
): OpeningInterruption {
  return current === '' || current === 'pending' || current === who ? who : current;
}

export function openingInterruptionAllows(
  current: OpeningInterruption,
  who: 'bank' | 'reminder',
): boolean {
  return who === 'bank'
    ? current !== 'reminder'
    : current === '' || current === 'reminder';
}

/** Abaixo do breakpoint `lg` do Tailwind (1024px): só mobile/tablet estreito. */
export const BANK_NOTICE_MOBILE_MAX_WIDTH = 1023;

export type BankNoticeShownRecord = {
  /** Dia civil America/Manaus (YYYY-MM-DD) em que os itens foram mostrados. */
  date: string;
  ids: string[];
};

export const bankNoticeShownStorageKey = (userId: string): string =>
  `capitalflow:bank-notice-sheet-shown:${userId}`;

/**
 * Registro de itens já mostrados hoje. Registro de outro dia (ou ilegível)
 * vale como vazio: no dia seguinte as sugestões pendentes podem reaparecer.
 */
export function parseBankNoticeShownRecord(
  raw: string | null | undefined,
  today: string,
): BankNoticeShownRecord {
  if (!raw) return { date: today, ids: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<BankNoticeShownRecord>;
    if (parsed.date !== today || !Array.isArray(parsed.ids)) {
      return { date: today, ids: [] };
    }
    return {
      date: today,
      ids: [...new Set(parsed.ids.filter(id => typeof id === 'string' && id.length > 0))],
    };
  } catch {
    return { date: today, ids: [] };
  }
}

/** Itens pendentes ainda não mostrados hoje — só eles disparam a folha. */
export function unseenBankNoticeIds(
  pendingIds: string[],
  record: BankNoticeShownRecord,
  today: string,
): string[] {
  if (record.date !== today) return [...pendingIds];
  const shown = new Set(record.ids);
  return pendingIds.filter(id => !shown.has(id));
}

/**
 * Marca itens como mostrados hoje (união com os anteriores do mesmo dia).
 * Dispensar a folha sem tratar não importuna de novo no mesmo dia para os
 * mesmos itens; item novo depois continua podendo aparecer.
 */
export function markBankNoticesShown(
  record: BankNoticeShownRecord,
  ids: string[],
  today: string,
): BankNoticeShownRecord {
  const base = record.date === today ? record.ids : [];
  // Teto folgado acima do limite da fila nativa (40) só para não crescer sem fim.
  return { date: today, ids: [...new Set([...base, ...ids])].slice(-200) };
}

export type BankNoticeSheetGateInput = {
  /** Bridge nativa de notificações suportada (APK Android). */
  supported: boolean;
  userId: string | null | undefined;
  viewportWidth: number;
  /** Outro modal/folha aberto (activeModal, suporte, termos, lembretes, menu). */
  blocked: boolean;
  pendingIds: string[];
  shownRecord: BankNoticeShownRecord;
  /** Dia civil America/Manaus de hoje (YYYY-MM-DD). */
  today: string;
};

/**
 * A folha só abre: logado, bridge suportada, largura mobile (< lg),
 * nenhum modal aberto e pelo menos uma sugestão ainda não mostrada hoje.
 * Desktop/web sem bridge nunca abre.
 */
export function shouldOpenBankNoticeSheet(input: BankNoticeSheetGateInput): boolean {
  if (!input.supported || !input.userId) return false;
  if (input.viewportWidth > BANK_NOTICE_MOBILE_MAX_WIDTH) return false;
  if (input.blocked) return false;
  return unseenBankNoticeIds(input.pendingIds, input.shownRecord, input.today).length > 0;
}

/**
 * "Ignorar tudo": dispensa cada sugestão exibida pelo mesmo dismiss
 * individual (sai da fila e não reaparece), em sequência. Item que chegar
 * depois da abertura não é apagado junto. Falha num item não impede os
 * demais; retorna os ids efetivamente dispensados.
 */
export async function ignoreAllBankNotices(
  ids: string[],
  dismissOne: (id: string) => Promise<void>,
): Promise<string[]> {
  const dismissed: string[] = [];
  for (const id of ids) {
    try {
      await dismissOne(id);
      dismissed.push(id);
    } catch {
      // Segue para os próximos; o que falhar continua no radar.
    }
  }
  return dismissed;
}
