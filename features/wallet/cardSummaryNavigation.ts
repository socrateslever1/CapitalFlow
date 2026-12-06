export const getCardSummaryDestination = (cardId: string) =>
  `cartoes?card=${encodeURIComponent(cardId)}`;

export const getCardsForDisplay = <T extends { id: string }>(
  cards: T[],
  requestedCardId: string | null,
) => {
  if (!requestedCardId) return cards;
  const requestedCard = cards.find(card => card.id === requestedCardId);
  return requestedCard
    ? [requestedCard, ...cards.filter(card => card.id !== requestedCardId)]
    : cards;
};

/** Stable across balance updates and API reordering; selection never changes the ring. */
export const getCardCarouselOrder = <T extends { id: string }>(cards: readonly T[], anchor: string | null): T[] => {
  const ordered = [...new Map(cards.map(card => [card.id, card])).values()].sort((a, b) => a.id.localeCompare(b.id));
  return getCardsForDisplay(ordered, anchor);
};

export const getNextCarouselCardId = (cards: readonly { id: string }[], selectedId: string | null, step: number): string | null => {
  if (!cards.length) return null;
  const index = cards.findIndex(card => card.id === selectedId);
  if (index < 0) return cards[0].id;
  return cards[((index + step) % cards.length + cards.length) % cards.length].id;
};
