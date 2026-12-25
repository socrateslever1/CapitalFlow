/**
 * Teto de consumo (item 31, 25/12/2026): limite diário e semanal que o
 * próprio usuário configura para ESTANCAR a avalanche de gastos. Conta só
 * consumo de fato — retornável (empréstimo que volta) e transferência/
 * pagamento de fatura nunca estouram o teto. Não bloqueia lançamento: só
 * avisa perto (≥80%) e estourado (≥100%). Persistido por usuário no
 * aparelho (localStorage), desligável; padrão sensato ligado.
 */
export type ConsumptionCapSettings = {
  enabled: boolean;
  /** Reais por dia; 0 = sem teto diário. */
  dailyLimit: number;
  /** Reais por 7 dias corridos; 0 = sem teto semanal. */
  weeklyLimit: number;
};

export const DEFAULT_CONSUMPTION_CAP: ConsumptionCapSettings = {
  enabled: true,
  dailyLimit: 150,
  weeklyLimit: 700,
};

export const consumptionCapStorageKey = (userId: string | null | undefined): string =>
  'capitalflow:consumption-cap:' + (userId || 'local');

const saneLimit = (value: unknown, fallback: number): number => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return fallback;
  return Math.min(1_000_000, Math.round(amount * 100) / 100);
};

/** Lê configurações salvas sem confiar no formato (dado adulterado = padrão). */
export function parseConsumptionCap(raw: string | null | undefined): ConsumptionCapSettings {
  if (!raw) return { ...DEFAULT_CONSUMPTION_CAP };
  try {
    return sanitizeConsumptionCap(JSON.parse(raw) as Partial<ConsumptionCapSettings>);
  } catch {
    return { ...DEFAULT_CONSUMPTION_CAP };
  }
}

/** Saneia antes de salvar: limites finitos ≥0 (teto de sanidade), enabled booleano. */
export function sanitizeConsumptionCap(input: Partial<ConsumptionCapSettings>): ConsumptionCapSettings {
  return {
    enabled: input.enabled !== false,
    dailyLimit: saneLimit(input.dailyLimit, DEFAULT_CONSUMPTION_CAP.dailyLimit),
    weeklyLimit: saneLimit(input.weeklyLimit, DEFAULT_CONSUMPTION_CAP.weeklyLimit),
  };
}

export type CapStatus = 'off' | 'ok' | 'near' | 'over';
export type CapEvaluation = {
  status: CapStatus;
  /** 0–100+ (null sem teto). */
  pct: number | null;
  spent: number;
  limit: number;
  /** Quanto ainda cabe (negativo = passou). */
  remaining: number;
};

export function evaluateCap(spent: number, limit: number, enabled: boolean): CapEvaluation {
  const safeSpent = Number.isFinite(spent) && spent > 0 ? spent : 0;
  if (!enabled || !(limit > 0)) {
    return { status: 'off', pct: null, spent: safeSpent, limit: 0, remaining: 0 };
  }
  const pct = safeSpent / limit * 100;
  return {
    status: pct >= 100 ? 'over' : pct >= 80 ? 'near' : 'ok',
    pct,
    spent: safeSpent,
    limit,
    remaining: Math.round((limit - safeSpent) * 100) / 100,
  };
}
