export type SeasonalThemeId =
  | 'natal'
  | 'ano-novo'
  | 'carnaval'
  | 'pascoa'
  | 'dia-das-maes'
  | 'dia-dos-namorados'
  | 'sao-joao'
  | 'dia-dos-pais'
  | 'independencia'
  | 'halloween';

export type SeasonalMotif = 'bulbs' | 'confetti' | 'eggs' | 'hearts' | 'flags' | 'stars';

export interface SeasonalThemeConfig {
  motif: SeasonalMotif;
  colors: string[];
}

export const SEASONAL_THEMES: Record<SeasonalThemeId, SeasonalThemeConfig> = {
  natal: { motif: 'bulbs', colors: ['#ef4444', '#f59e0b', '#22c55e', '#38bdf8', '#f472b6', '#facc15'] },
  'ano-novo': { motif: 'bulbs', colors: ['#f59e0b', '#fde68a', '#fbbf24', '#ffffff'] },
  carnaval: { motif: 'confetti', colors: ['#a855f7', '#06b6d4', '#facc15', '#ec4899', '#22c55e', '#f97316'] },
  pascoa: { motif: 'eggs', colors: ['#c4b5fd', '#6ee7b7', '#fde68a', '#fda4af', '#93c5fd'] },
  'dia-das-maes': { motif: 'hearts', colors: ['#f43f5e', '#fb7185', '#fda4af', '#fbbf24'] },
  'dia-dos-namorados': { motif: 'hearts', colors: ['#e11d48', '#f43f5e', '#fb7185', '#f472b6'] },
  'sao-joao': { motif: 'flags', colors: ['#ef4444', '#facc15', '#3b82f6', '#22c55e', '#f97316', '#ec4899'] },
  'dia-dos-pais': { motif: 'stars', colors: ['#3b82f6', '#f59e0b', '#38bdf8', '#e2e8f0'] },
  independencia: { motif: 'flags', colors: ['#22c55e', '#facc15', '#2563eb', '#22c55e', '#facc15'] },
  halloween: { motif: 'bulbs', colors: ['#f97316', '#a855f7', '#84cc16', '#fde047'] },
};

function utcDay(y: number, m: number, d: number): number {
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function easterDay(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utcDay(year, month, day);
}

function nthWeekday(year: number, month: number, weekday: number, nth: number): number {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const offset = (weekday - firstDow + 7) % 7;
  return utcDay(year, month, 1 + offset + (nth - 1) * 7);
}

function inWindow(curDay: number, curHour: number, startDay: number, endDay: number): boolean {
  return (curDay >= startDay && curDay < endDay) || (curDay === endDay && curHour < 12);
}

export function seasonalThemeAt(now: Date = new Date()): SeasonalThemeId | null {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Manaus',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now);
  const v: Record<string, number> = {};
  for (const part of parts) v[part.type] = Number(part.value);

  const day = utcDay(v.year, v.month, v.day);
  const hour = v.hour;
  const easter = easterDay(v.year);
  const mothers = nthWeekday(v.year, 5, 0, 2);
  const fathers = nthWeekday(v.year, 8, 0, 2);

  if (v.month === 12 && v.day >= 1 && (v.day < 26 || (v.day === 26 && hour < 12))) return 'natal';
  if ((v.month === 12 && v.day >= 28) || (v.month === 1 && (v.day < 2 || (v.day === 2 && hour < 12)))) return 'ano-novo';
  if (inWindow(day, hour, easter - 51, easter - 46)) return 'carnaval';
  if (inWindow(day, hour, easter - 2, easter + 1)) return 'pascoa';
  if (inWindow(day, hour, mothers - 1, mothers + 1)) return 'dia-das-maes';
  if (inWindow(day, hour, utcDay(v.year, 6, 11), utcDay(v.year, 6, 13))) return 'dia-dos-namorados';
  if (inWindow(day, hour, utcDay(v.year, 6, 15), utcDay(v.year, 6, 30))) return 'sao-joao';
  if (inWindow(day, hour, fathers - 1, fathers + 1)) return 'dia-dos-pais';
  if (inWindow(day, hour, utcDay(v.year, 9, 5), utcDay(v.year, 9, 8))) return 'independencia';
  if (inWindow(day, hour, utcDay(v.year, 10, 28), utcDay(v.year, 11, 1))) return 'halloween';
  return null;
}
