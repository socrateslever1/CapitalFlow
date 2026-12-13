/** Only normalize explicitly selected Brazilian phone numbers; never invent digits. */
export function normalizePickedPhone(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 80 || !/^[\d\s()+.-]+$/.test(raw)) return null;
  let digits=raw.replace(/\D/g,'');
  if (digits.startsWith('55') && (digits.length===12 || digits.length===13)) digits=digits.slice(2);
  else if (raw.trim().startsWith('+')) return null;
  if (!/^[1-9]\d{9,10}$/.test(digits)) return null;
  return '('+digits.slice(0,2)+') '+digits.slice(2,-4)+'-'+digits.slice(-4);
}
