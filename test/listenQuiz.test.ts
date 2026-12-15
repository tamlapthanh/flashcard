import { describe, expect, it } from 'vitest';
import { listenQuestion, mergePool } from '../src/lib/listenQuiz';
import type { LightCard } from '../src/types';

let nextId = 1;
const card = (over: Partial<LightCard> = {}): LightCard => ({
  id: `w${nextId++}`,
  deckId: 'd',
  lang: 'ja',
  headword: 'x',
  reading: null,
  pos: null,
  meaning: 'm',
  hanviet: null,
  example: null,
  exampleVi: null,
  tags: [],
  progress: { status: 'new', correct: 0, wrong: 0, lastReviewed: null },
  furigana: null,
  pitchMorae: null,
  ...over
});
const words = ['犬|いぬ|con chó', '猫|ねこ|con mèo', '鳥|とり|con chim', '魚|さかな|con cá', '馬|うま|con ngựa', '牛|うし|con bò'];
const deck = (): LightCard[] => words.map((w, i) => {
  const [headword, reading, meaning] = w.split('|') as [string, string, string];
  return card({ id: `a${i}`, headword: headword + headword, reading, meaning }); // two kanji: can be heard
});
function seeded(seed = 7): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('studying by ear', () => {
  it('reads the word and offers its meaning among other meanings of the pool, once each', () => {
    const pool = deck();
    const q = listenQuestion(pool[0]!, pool, 'meaning', seeded())!;
    expect(q).toMatchObject({ heard: true, pick: 'meaning' });
    expect(q.options).toHaveLength(4);
    expect(q.options[q.answerIndex]).toEqual({ id: 'a0', label: 'con chó' });
    expect(new Set(q.options.map((o) => o.label)).size).toBe(4);
  });

  it('shows a word that cannot be heard (a single kanji) written, with the same choice of meanings', () => {
    const pool = deck();
    const single = card({ headword: '犬', reading: 'いぬ', meaning: 'chó (kanji)' });
    const q = listenQuestion(single, [...pool, single], 'meaning', seeded())!;
    expect(q).toMatchObject({ heard: false, pick: 'meaning' });
    expect(q.options[q.answerIndex]!.label).toBe('chó (kanji)');
  });

  it('hear -> word: the written words are the options, none that sounds the same and no word twice', () => {
    const pool = deck();
    const same = card({ headword: '別別', reading: 'いぬ', meaning: 'khác' }); // sounds like the answer
    const twice = card({ headword: '猫猫', reading: 'ねこ', meaning: 'mèo (bộ khác)' }); // the same word from another deck
    for (let seed = 1; seed <= 20; seed++) {
      const q = listenQuestion(pool[0]!, [...pool, same, twice], 'word', seeded(seed))!;
      expect(q).toMatchObject({ heard: true, pick: 'word' });
      expect(q.options[q.answerIndex]).toEqual({ id: 'a0', label: '犬犬' });
      expect(q.options.map((o) => o.label)).not.toContain('別別');
      expect(new Set(q.options.map((o) => o.label)).size).toBe(q.options.length);
    }
  });

  it('meaning -> word: nothing is heard, and no other option has the same meaning', () => {
    const pool = deck();
    const synonym = card({ headword: '狗狗', reading: 'く', meaning: 'con chó' });
    for (let seed = 1; seed <= 20; seed++) {
      const q = listenQuestion(pool[0]!, [...pool, synonym], 'recall', seeded(seed))!;
      expect(q).toMatchObject({ heard: false, pick: 'word' });
      expect(q.options[q.answerIndex]!.label).toBe('犬犬');
      expect(q.options.map((o) => o.label)).not.toContain('狗狗');
    }
  });

  it('hear -> word for a word that cannot be heard asks from its meaning', () => {
    const single = card({ headword: '犬', reading: 'いぬ', meaning: 'chó (kanji)' });
    expect(listenQuestion(single, [...deck(), single], 'word', seeded())).toMatchObject({ heard: false, pick: 'word' });
  });

  it('has no question when the pool has fewer than two other meanings (a run of one or two words)', () => {
    const pool = deck().slice(0, 2);
    expect(listenQuestion(pool[0]!, pool)).toBeNull();
    expect(listenQuestion(pool[0]!, [...pool, card({ meaning: 'con chó' })])).toBeNull(); // the same meaning is no wrong answer
  });

  it('merges the run and the decks loaded for the wrong answers, each card once, the run first', () => {
    const run = deck().slice(0, 2);
    const merged = mergePool(run, deck());
    expect(merged.map((c) => c.id)).toEqual(['a0', 'a1', 'a2', 'a3', 'a4', 'a5']);
    expect(merged[0]).toBe(run[0]);
  });
});
