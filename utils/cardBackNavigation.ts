/** Local card layers are separate from modal and route history. */
type CardBackEntry = { priority: number; back: () => boolean };
export function createCardBackRegistry() {
  const entries = new Set<CardBackEntry>();
  return {
    register(back: () => boolean, priority = 0): () => void {
      const entry = { back, priority };
      entries.add(entry);
      return () => { entries.delete(entry); };
    },
    request(): boolean {
      // A child card or action panel wins over its enclosing group, independent
      // of React's parent/child effect order. Most recently registered wins ties.
      const ordered = [...entries].reverse().sort((a, b) => b.priority - a.priority);
      for (const entry of ordered) {
        if (entries.has(entry) && entry.back()) return true;
      }
      return false;
    },
  };
}
const registry = createCardBackRegistry();
export const registerCardBack = registry.register;
export const requestCardBack = registry.request;
