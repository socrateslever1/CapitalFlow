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

export const getNextCarouselCardId = (cards: readonly { id: string }[], selectedId: string | null, step: number): string | null => {
  if (!cards.length) return null;
  const index = cards.findIndex(card => card.id === selectedId);
  if (index < 0) return cards[0].id;
  return cards[((index + step) % cards.length + cards.length) % cards.length].id;
};
