import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k)
});
const { auth } = await import('../src/auth');
const { cleanMisses, missedKanji, oftenMissed, strokeMissed, strokeRight } = await import('../src/lib/strokeMisses');

beforeEach(() => {
  store.clear();
  auth.user = 'nobody';
  auth.user = 'alice'; // reads the (empty) list again
});

describe('strokes often written wrong', () => {
  it('a stroke counts as often missed from the second writing, with the last reason', () => {
    strokeMissed('木', 1, 'shape');
    expect(oftenMissed('木', 1)).toBeNull();
    expect(missedKanji.value).toEqual([]);
    strokeMissed('木', 1, 'direction');
    expect(oftenMissed('木', 1)).toBe('direction');
    expect(oftenMissed('木', 0)).toBeNull();
    expect(missedKanji.value.map((k) => [k.literal, k.strokes.map((s) => s.index)])).toEqual([['木', [1]]]);
  });

  it('written right it goes down and is forgotten, however often it was missed', () => {
    for (let i = 0; i < 9; i++) strokeMissed('木', 1, 'shape');
    for (let i = 0; i < 3; i++) strokeRight('木', 1);
    expect(missedKanji.value).toEqual([]);
    strokeRight('木', 1);
    strokeRight('木', 1);
    expect(store.get('flashmobile.strokeMisses.alice')).toBe('{}');
  });

  it('lists the most missed kanji first', () => {
    for (let i = 0; i < 2; i++) strokeMissed('木', 1, 'shape');
    for (let i = 0; i < 2; i++) for (const s of [3, 0]) strokeMissed('水', s, 'short');
    expect(missedKanji.value.map((k) => [k.literal, k.strokes.map((s) => s.index)])).toEqual([['水', [0, 3]], ['木', [1]]]);
  });

  it('keeps one list per user', () => {
    for (let i = 0; i < 2; i++) strokeMissed('木', 1, 'shape');
    auth.user = 'bob';
    expect(missedKanji.value).toEqual([]);
    auth.user = 'alice';
    expect(oftenMissed('木', 1)).toBe('shape');
  });

  it('drops what is damaged in the saved copy', () => {
    expect(cleanMisses({ 木: { 1: { n: 2, reason: 'shape', at: 'x' }, 2: { n: 2, reason: 'nope' }, a: { n: 1, reason: 'shape' }, 3: null }, 水: 5 })).toEqual({ 木: { 1: { n: 2, reason: 'shape', at: 'x' } } });
    expect(cleanMisses([1])).toEqual({});
    expect(cleanMisses(null)).toEqual({});
  });
});
