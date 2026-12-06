import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newStartedToday, newWordsLeft, noteNewWord } from '../src/lib/newToday';

beforeEach(() => {
  const map = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k)
  });
});

describe('new words started today', () => {
  it('counts each word once, per user and per day', () => {
    expect(newStartedToday('alice', '2026-12-06')).toBe(0);
    noteNewWord('alice', 'w1', '2026-12-06');
    noteNewWord('alice', 'w1', '2026-12-06'); // Again, then Learned: still one word
    noteNewWord('alice', 'w2', '2026-12-06');
    noteNewWord('bob', 'w3', '2026-12-06');
    expect(newStartedToday('alice', '2026-12-06')).toBe(2);
    expect(newStartedToday('bob', '2026-12-06')).toBe(1);
    expect(newStartedToday('alice', '2026-12-07')).toBe(0); // a new day starts from none
    noteNewWord('alice', 'w9', '2026-12-07');
    expect(newStartedToday('alice', '2026-12-07')).toBe(1);
    expect(newStartedToday('alice', '2026-12-06')).toBe(0); // the old day's list was replaced
  });

  it('a damaged entry counts as none', () => {
    localStorage.setItem('flashmobile.newToday.alice', '{oops');
    expect(newStartedToday('alice', '2026-12-06')).toBe(0);
    noteNewWord('alice', 'w1', '2026-12-06');
    expect(newStartedToday('alice', '2026-12-06')).toBe(1);
  });

  it('what is left is never below zero', () => {
    expect(newWordsLeft(10, 3)).toBe(7);
    expect(newWordsLeft(10, 12)).toBe(0);
    expect(newWordsLeft(0, 0)).toBe(0);
  });
});
