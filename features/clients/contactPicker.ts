import { Capacitor, registerPlugin } from '@capacitor/core';
import { normalizePickedPhone } from './normalizePickedPhone';
export type PickedContact = { name: string; phone: string };
type NativeResult = { cancelled?: boolean; name?: string; phone?: string };
const native = registerPlugin<{ pickPhone(): Promise<NativeResult> }>('CapitalFlowContactPicker');
type WebPicker = { select(properties: string[], options: {multiple: boolean}): Promise<Array<{name?:string[];tel?:string[]}>> };
let picking = false;

export async function pickPhoneContact(): Promise<PickedContact | null> {
  if (picking) return null;
  picking=true;
  try {
    let name='', phone: string | null=null;
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform()==='android') {
      const result=await native.pickPhone();
      if (result.cancelled) return null;
      name=typeof result.name==='string'?result.name.trim():'';
      phone=normalizePickedPhone(result.phone);
    } else {
      const picker=typeof navigator==='undefined'?undefined:(navigator as Navigator & {contacts?:WebPicker}).contacts;
      if (!picker || typeof picker.select!=='function') throw new Error('A agenda não está disponível neste navegador. Digite ou cole o telefone no campo WhatsApp.');
      const rows=await picker.select(['name','tel'],{multiple:false});
      if (!rows.length) return null;
      name=typeof rows[0].name?.[0]==='string'?rows[0].name[0].trim():'';
      phone=(rows[0].tel??[]).map(normalizePickedPhone).find((value):value is string=>value!==null)??null;
    }
    if (!phone) throw new Error('O contato não possui um telefone brasileiro válido com DDD. Digite o número manualmente.');
    return {name:name.slice(0,160),phone};
  } catch (error) {
    if (error instanceof Error && error.name==='AbortError') return null;
    throw error;
  } finally { picking=false; }
}
