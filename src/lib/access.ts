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

/** The deck names a user may use: null = every deck, [] = none; an id that is no longer in the dictionary stays as the id. */
export function deckAccessNames(decks: DeckChoice, names: Map<string, string>): string[] | null {
  return decks === null ? null : decks.map((id) => names.get(id) ?? id);
}

/** The decks a user may use: the global defaults minus the ones taken away, plus the extras. null = every deck. */
export function effectiveDeckIds(allIds: string[], defaults: string[], decks: DeckChoice, off: string[]): string[] | null {
  if (decks === null) return null;
  const excluded = new Set(off);
  const chosen = new Set([...defaults, ...decks]);
  const known = allIds.filter((id) => chosen.has(id) && !excluded.has(id));
  // an id that is no longer in the dictionary stays visible, as it did before (it never matches a real deck)
  const stale = [...chosen].filter((id) => !allIds.includes(id) && !excluded.has(id));
  return [...known, ...stale];
}

/** The chips ticked in the editor: the defaults not taken away, plus the extras (null = every deck). */
export function selectedDeckIds(allIds: string[], defaults: string[], decks: DeckChoice, off: string[]): string[] {
  if (decks === null) return [...allIds];
  const excluded = new Set(off);
  return allIds.filter((id) => (defaults.includes(id) ? !excluded.has(id) : decks.includes(id)));
}

/** Turns the ticked chips into what is stored: extra decks (null = every deck) and the defaults taken away. */
export function splitSelection(selected: string[], defaults: string[], allIds: string[]): { decks: DeckChoice; defaultDecksOff: string[] } {
  const chosen = new Set(selected);
  if (allIds.length > 0 && allIds.every((id) => chosen.has(id))) return { decks: null, defaultDecksOff: [] };
  const extras = allIds.filter((id) => chosen.has(id) && !defaults.includes(id));
  for (const id of chosen) if (!allIds.includes(id) && !defaults.includes(id)) extras.push(id); // an old id, kept as before
  return { decks: extras, defaultDecksOff: defaults.filter((id) => !chosen.has(id)) };
}
