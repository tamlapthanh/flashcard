/*
 * The deck chips of the admin's deck-access screen. A user's choice is either an explicit list of deck ids or null, which means
 * "every deck" (no limit). The chip model shows null as the "All decks" chip plus every deck, so a tap on a deck clears the limit.
 */

/** The id of the "every deck" chip (no deck is called like this: ids are LCT's own). */
export const ALL_DECKS = 'all';

export type DeckChoice = string[] | null;

/** The chips ticked for a choice: "all" first when the user is not limited, then every deck that still exists. */
export function deckChips(choice: DeckChoice, deckIds: string[]): string[] {
  if (choice === null) return [ALL_DECKS, ...deckIds];
  return deckIds.filter((id) => choice.includes(id));
}

/** The choice a set of chips means. All decks ticked (or the "all" chip) is the same as no limit; none ticked is a real choice. */
export function choiceFromChips(chips: string[], deckIds: string[]): DeckChoice {
  if (chips.includes(ALL_DECKS)) return null;
  const picked = deckIds.filter((id) => chips.includes(id));
  if (deckIds.length > 0 && picked.length === deckIds.length) return null;
  return picked;
}

/** Both choices mean the same thing (order does not matter). */
export function sameChoice(a: DeckChoice, b: DeckChoice): boolean {
  if (a === null || b === null) return a === b;
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}
