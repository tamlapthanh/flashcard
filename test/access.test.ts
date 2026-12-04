import { describe, expect, it } from 'vitest';
import { ALL_DECKS, choiceFromChips, deckAccessNames, deckChips, effectiveDeckIds, sameChoice, selectedDeckIds, splitSelection } from '../src/lib/access';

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

  it('shows the deck names of a user, keeping ids that are no longer known', () => {
    const names = new Map([
      ['mnn', 'Minna'],
      ['n4', 'N4']
    ]);
    expect(deckAccessNames(null, names)).toBeNull();
    expect(deckAccessNames([], names)).toEqual([]);
    expect(deckAccessNames(['mnn', 'n4'], names)).toEqual(['Minna', 'N4']);
    expect(deckAccessNames(['mnn', 'old'], names)).toEqual(['Minna', 'old']);
  });
});

describe('the global default decks', () => {
  it('adds the defaults to the extra decks, in dictionary order', () => {
    expect(effectiveDeckIds(decks, [], [], [])).toEqual([]);
    expect(effectiveDeckIds(decks, ['mnn'], [], [])).toEqual(['mnn']);
    expect(effectiveDeckIds(decks, ['mnn'], ['n4'], [])).toEqual(['mnn', 'n4']);
    expect(effectiveDeckIds(decks, ['mnn'], ['kanji', 'n4'], [])).toEqual(['mnn', 'n4', 'kanji']);
  });

  it('honours "every deck" and keeps ids no longer in the dictionary', () => {
    expect(effectiveDeckIds(decks, ['mnn'], null, ['mnn'])).toBeNull();
    expect(effectiveDeckIds(decks, ['mnn'], ['old'], [])).toEqual(['mnn', 'old']);
  });

  it('takes a default away for one user, even when it was also an extra', () => {
    expect(effectiveDeckIds(decks, ['mnn'], [], ['mnn'])).toEqual([]);
    expect(effectiveDeckIds(decks, ['mnn'], ['mnn', 'n4'], ['mnn'])).toEqual(['n4']);
    expect(effectiveDeckIds(decks, ['mnn', 'n4'], ['kanji'], ['mnn'])).toEqual(['n4', 'kanji']);
  });

  it('shows the ticked chips from the stored pair', () => {
    expect(selectedDeckIds(decks, ['mnn'], null, [])).toEqual(decks);
    expect(selectedDeckIds(decks, ['mnn'], [], [])).toEqual(['mnn']);
    expect(selectedDeckIds(decks, ['mnn'], [], ['mnn'])).toEqual([]);
    expect(selectedDeckIds(decks, ['mnn'], ['n4'], ['mnn'])).toEqual(['n4']);
  });

  it('splits a ticked set into extras and taken-away defaults', () => {
    expect(splitSelection(decks, ['mnn'], decks)).toEqual({ decks: null, defaultDecksOff: [] });
    expect(splitSelection([], ['mnn', 'n4'], decks)).toEqual({ decks: [], defaultDecksOff: ['mnn', 'n4'] });
    expect(splitSelection(['n4'], ['mnn'], decks)).toEqual({ decks: ['n4'], defaultDecksOff: ['mnn'] });
    expect(splitSelection(['mnn', 'kanji'], ['mnn'], decks)).toEqual({ decks: ['kanji'], defaultDecksOff: [] });
    expect(splitSelection(['old'], [], decks)).toEqual({ decks: ['old'], defaultDecksOff: [] });
  });
});
