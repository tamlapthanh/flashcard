import { describe, expect, it } from 'vitest';
import { dueFirst } from '../src/lib/dueOrder';

const card = (id: string) => ({ id });

describe('dueFirst', () => {
  it('leaves the order alone when nothing is due', () => {
    const cards = [card('a'), card('b'), card('c')];
    expect(dueFirst(cards, new Map())).toEqual(cards);
  });

  it('puts the due words first, the earliest due date first', () => {
    const cards = [card('a'), card('b'), card('c'), card('d')];
    const due = new Map([
      ['c', '2026-12-02'],
      ['a', '2026-12-05']
    ]);
    expect(dueFirst(cards, due).map((c) => c.id)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('keeps the order of the words that are not due', () => {
    const cards = [card('a'), card('b'), card('c'), card('d')];
    expect(dueFirst(cards, new Map([['c', '2026-12-02']])).map((c) => c.id)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('ignores a due id that is not in the run', () => {
    const cards = [card('a'), card('b')];
    expect(dueFirst(cards, new Map([['zzz', '2026-12-02']])).map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('does not change the list it is given', () => {
    const cards = [card('a'), card('b')];
    dueFirst(cards, new Map([['b', '2026-12-02']]));
    expect(cards.map((c) => c.id)).toEqual(['a', 'b']);
  });
});
