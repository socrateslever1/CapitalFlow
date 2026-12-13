import { Capacitor, registerPlugin } from '@capacitor/core';
import { maskPhone } from './formatters';

type ContactSelection = { name?: string; phone?: string; cancelled?: boolean };
type WebContact = { name?: string[]; tel?: string[] };
type ContactNavigator = Navigator & {
  contacts?: { select: (properties: string[], options: { multiple: boolean }) => Promise<WebContact[]> };
};
const native = registerPlugin<{ pick: () => Promise<ContactSelection> }>('ContactPicker');
let pending = false;

/** Only a phone selected by the user is returned. No address book is uploaded. */
export function selectedBrazilianPhone(value: string): string | null {
  let digits = value.replace(/\D/g, '');
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) digits = digits.slice(2);
  return /^[1-9]\d{9,10}$/.test(digits) ? maskPhone(digits) : null;
}

export async function pickPhoneContact(): Promise<{ name: string; phone: string } | null> {
  if (pending) return null;
  pending = true;
  try {
    let name = '';
    let numbers: string[] = [];
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      const result = await native.pick();
      if (result.cancelled) return null;
      name = result.name ?? '';
      numbers = result.phone ? [result.phone] : [];
    } else {
      const contacts = typeof navigator !== 'undefined' ? (navigator as ContactNavigator).contacts : undefined;
      if (!contacts?.select) throw new Error('A agenda não está disponível neste navegador. Digite ou cole o WhatsApp manualmente.');
      const result = await contacts.select(['name', 'tel'], { multiple: false });
      if (!result.length) return null;
      name = result[0].name?.[0] ?? '';
      numbers = result[0].tel ?? [];
    }
    const phone = numbers.map(selectedBrazilianPhone).find((number): number is string => number !== null);
    if (!phone) throw new Error('O contato não contém um número brasileiro com DDD válido.');
    return { name: name.trim(), phone };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return null;
    if (error instanceof Error && /agenda não está disponível|DDD válido/.test(error.message)) throw error;
    throw new Error('Não foi possível acessar a agenda. Digite ou cole o WhatsApp manualmente.');
  } finally {
    pending = false;
  }
}
