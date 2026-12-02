/*
 * Puts the words whose SRS review is due first in a study run, the earliest due date first. Everything else keeps the order
 * it already had (the shuffled run, or the word list order), so this only moves the due words to the front.
 */
export function dueFirst<T extends { id: string }>(cards: T[], due: Map<string, string>): T[] {
  if (due.size === 0) return cards;
  const rank = (card: T): number => (due.has(card.id) ? 0 : 1);
  const when = (card: T): string => due.get(card.id) ?? '';
  return [...cards].sort((a, b) => rank(a) - rank(b) || when(a).localeCompare(when(b)));
}
