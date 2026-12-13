import { useLayoutEffect, useRef } from 'react';

/** Each committed profile/form transition invalidates pending native picker results,
 * including A → B → A and unmount. Never use a profile ID alone as the token. */
export function useContactSelectionScope(key: string) {
  const token = useRef(Symbol());
  useLayoutEffect(() => {
    token.current = Symbol();
    return () => { token.current = Symbol(); };
  }, [key]);
  return token;
}
