import { describe, expect, it } from 'vitest';
import { ALL_DECKS, choiceFromChips, deckChips, sameChoice } from '../src/lib/access';

const decks = ['mnn', 'n4', 'kanji'];

describe('deck access chips', () => {
  it('shows every deck when the user is not limited', () => {
    expect(deckChips(null, decks)).toEqual([ALL_DECKS, 'mnn', 'n4', 'kanji']);
  });

  it('shows only the listed decks', () => {
    expect(deckChips(['n4'], decks)).toEqual(['n4']);
    expect(deckChips([], decks)).toEqual([]);
  });

  it('forgets a deck that no longer exists', () => {
    expect(deckChips(['old', 'mnn'], decks)).toEqual(['mnn']);
  });

  it('reads the all chip as no limit, and every deck ticked as no limit too', () => {
    expect(choiceFromChips([ALL_DECKS, 'mnn'], decks)).toBeNull();
    expect(choiceFromChips(['mnn', 'n4', 'kanji'], decks)).toBeNull();
  });

  it('keeps a real list, and an empty one', () => {
    expect(choiceFromChips(['mnn', 'kanji'], decks)).toEqual(['mnn', 'kanji']);
    expect(choiceFromChips([], decks)).toEqual([]);
    expect(choiceFromChips([], [])).toEqual([]);
  });

  it('compares choices without caring about order', () => {
    expect(sameChoice(['mnn', 'n4'], ['n4', 'mnn'])).toBe(true);
    expect(sameChoice(null, null)).toBe(true);
    expect(sameChoice(null, ['mnn'])).toBe(false);
    expect(sameChoice([], null)).toBe(false);
    expect(sameChoice(['mnn'], ['mnn', 'n4'])).toBe(false);
  });
});
