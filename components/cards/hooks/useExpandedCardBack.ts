import { useLayoutEffect, useRef, type RefObject } from 'react';
import { registerCardBack } from '../../../utils/cardBackNavigation';

/** Ignore retained cards inside the hidden dashboard or hidden mobile tabs. */
export function useExpandedCardBack<T extends HTMLElement>(
  expanded: boolean,
  elementRef: RefObject<T | null>,
  onBack: () => void,
  priority = 0,
) {
  const latest = useRef(onBack);
  latest.current = onBack;
  useLayoutEffect(() => {
    if (!expanded) return;
    return registerCardBack(() => {
      const element = elementRef.current;
      if (!element?.isConnected || element.getClientRects().length === 0 ||
          window.getComputedStyle(element).visibility !== 'visible') return false;
      latest.current();
      return true;
    }, priority);
  }, [expanded, elementRef, priority]);
}
