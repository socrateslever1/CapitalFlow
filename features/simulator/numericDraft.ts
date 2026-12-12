/** Keep editing text separate from numeric calculation. An empty draft is never rendered as zero. */
export function normalizeNumericDraft(raw: string, previous: string, integer = false): string {
  const text = raw.trim();
  if (text === '') return '';
  if (integer ? !/^\d+$/.test(text) : !/^\d*(?:[.,]\d*)?$/.test(text)) return previous;
  const normalized = text.replace(/^0+(?=\d)/, '');
  return /^[.,]/.test(normalized) ? '0' + normalized : normalized;
}

export function numericDraftValue(text: string): number {
  return text === '' ? 0 : Number(text.replace(',', '.'));
}
