import { useCallback, useSyncExternalStore } from 'react';
import { businessDateInManaus } from '../../../utils/businessDate';

/**
 * Mês escolhido na Carteira, compartilhado entre Visão geral, Contas e Pagar.
 * Fica só nesta aba do navegador (sessionStorage) e volta ao mês atual quando não há valor salvo.
 */
const STORAGE_KEY = 'capitalflow:wallet-selected-month';
const listeners = new Set<() => void>();
let selected: string | null = null;

const readStored = () => {
  try { return window.sessionStorage.getItem(STORAGE_KEY); } catch { return null; }
};

const currentMonth = () => businessDateInManaus().slice(0, 7);

const getSnapshot = () => {
  if (selected === null) {
    const stored = typeof window === 'undefined' ? null : readStored();
    selected = stored && /^\d{4}-(0[1-9]|1[0-2])$/.test(stored) ? stored : currentMonth();
  }
  return selected;
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const setWalletSelectedMonth = (month: string) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month === selected) return;
  selected = month;
  try { window.sessionStorage.setItem(STORAGE_KEY, month); } catch { /* sem armazenamento: só nesta tela */ }
  listeners.forEach(listener => listener());
};

export const useWalletSelectedMonth = (): [string, (month: string) => void] => {
  const month = useSyncExternalStore(subscribe, getSnapshot, currentMonth);
  const setMonth = useCallback((next: string) => setWalletSelectedMonth(next), []);
  return [month, setMonth];
};
