/** Classify one gesture using release displacement in CSS pixels, not move event count. */
export const CARD_GESTURE_SLOP = 8;
export type CardSwipe = 'tap' | 'next' | 'previous' | 'picker' | 'cancel';

export function classifyCardSwipe(dx: number, dy: number): CardSwipe {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return 'cancel';
  const x = Math.abs(dx), y = Math.abs(dy);
  if (x >= 28 && x >= y * 1.15) return dx < 0 ? 'next' : 'previous';
  if (dy >= 60 && y >= x * 1.15) return 'picker';
  return Math.hypot(dx, dy) < CARD_GESTURE_SLOP ? 'tap' : 'cancel';
}
