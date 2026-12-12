import { useState } from 'react';
import { normalizeNumericDraft, numericDraftValue } from './numericDraft';

/** Retain decimals and empty strings while typing; convert only for calculation. */
export function useNumericDraft(initial = '', integer = false) {
  const [draft, setDraft] = useState(initial);
  const change = (raw: string) => setDraft(previous => normalizeNumericDraft(raw, previous, integer));
  const assign = (value: number) => setDraft(Number.isFinite(value) ? String(value) : '');
  return [numericDraftValue(draft), assign, draft, change] as const;
}
