import React, { useId } from 'react';
export function invalidFieldClass(base: string, invalid: boolean): string {
  return invalid ? base + ' !border-rose-500 !ring-1 !ring-rose-500/50 focus:!border-rose-500 focus:!ring-rose-500' : base;
}
export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} role="alert" className="mt-1 text-xs font-medium text-rose-300">{message}</p> : null;
}
export function useFieldErrorId() { return useId(); }
