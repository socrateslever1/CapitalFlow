import { useEffect, useRef, useState } from 'react';
import { pickPhoneContact, type PickedContact } from './contactPicker';

export function useContactPicker(scope: string, onSelected: (contact: PickedContact)=>void) {
  const [isPicking,setIsPicking]=useState(false);
  const [contactError,setContactError]=useState('');
  const current=useRef({scope,onSelected});
  current.current={scope,onSelected};
  const generation=useRef(0);
  const pending=useRef(false);
  useEffect(()=>{
    generation.current++;
    setContactError('');
    setIsPicking(false);
    return ()=>{generation.current++;};
  },[scope]);
  const pickContact=async()=>{
    if (pending.current) return;
    pending.current=true;
    const epoch=generation.current;
    const requestedScope=scope;
    const valid=()=>generation.current===epoch&&current.current.scope===requestedScope;
    setContactError(''); setIsPicking(true);
    try {
      const contact=await pickPhoneContact();
      if (contact&&valid()) current.current.onSelected(contact);
    } catch (error) {
      if (valid()) {
        const message=error instanceof Error?error.message:'';
        setContactError(message && /agenda|telefone|contato|número|navegador/i.test(message)?message:'Não foi possível abrir a agenda. Digite ou cole o telefone manualmente.');
      }
    } finally {
      pending.current=false;
      if (valid()) setIsPicking(false);
    }
  };
  return {pickContact,isPicking,contactError};
}
