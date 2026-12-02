import { describe, expect, it } from 'vitest';
import { personRows } from '../src/lib/results';
import type { PaperInfo, PaperResult } from '../src/types';

const paper = (paperId: string, title: string, total: number, at: string): PaperInfo =>
  ({ paperId, title, total, at, createdBy: 'admin', deckId: 'd', sources: [], mode: 'mixed', nListen: 0, nMeaning: total, nReading: 0, attempts: 0, done: 0, bestCorrect: null, latest: null }) as PaperInfo;

const result = (userId: string, at: string, status: 'open' | 'done', correct: number, total: number, answered = total): PaperResult =>
  ({ userId, sessionId: `${userId}-${at}`, at, status, total, finishedAt: status === 'done' ? at : null, answered, correct }) as PaperResult;

const A = paper('a', 'Paper A', 10, '2026-11-01T00:00:00.000Z');
const B = paper('b', 'Paper B', 20, '2026-11-02T00:00:00.000Z');

const results = new Map<string, PaperResult[]>([
  [
    'a',
    [
      result('alice', '2026-11-03T00:00:00.000Z', 'done', 8, 10), // 80%
      result('alice', '2026-11-04T00:00:00.000Z', 'open', 5, 10, 5), // not averaged
      result('bob', '2026-11-03T00:00:00.000Z', 'done', 5, 10) // 50%
    ]
  ],
  [
    'b',
    [
      result('alice', '2026-11-05T00:00:00.000Z', 'done', 10, 20), // 50%
      result('bob', '2026-11-06T00:00:00.000Z', 'done', 20, 20) // 100%
    ]
  ]
]);

describe('personRows', () => {
  it('folds every attempt of a person: distinct papers, attempts, finished ones, average and best', () => {
    const rows = personRows([A, B], results, 'average');
    expect(rows.map((r) => r.userId)).toEqual(['bob', 'alice']); // 75% before 65%
    const alice = rows.find((r) => r.userId === 'alice')!;
    expect(alice).toMatchObject({ papers: 2, attempts: 3, finished: 2, average: 65, last: '2026-11-05T00:00:00.000Z' });
    expect(alice.best).toMatchObject({ title: 'Paper A', correct: 8, total: 10, percent: 80 });
    const bob = rows.find((r) => r.userId === 'bob')!;
    expect(bob).toMatchObject({ papers: 2, attempts: 2, finished: 2, average: 75 });
    expect(bob.best).toMatchObject({ title: 'Paper B', correct: 20, total: 20, percent: 100 });
  });

  it('does not let an unfinished attempt into the average but keeps it in the attempts and the last time', () => {
    const rows = personRows([A], new Map([['a', [result('alice', '2026-11-09T00:00:00.000Z', 'open', 0, 10, 0)]]]));
    expect(rows[0]).toMatchObject({ attempts: 1, finished: 0, average: null, best: null, last: '2026-11-09T00:00:00.000Z' });
    expect(rows[0]!.items[0]).toMatchObject({ status: 'open', correct: 0, total: 10, answered: 0 });
  });

  it('sorts by attempts or by name', () => {
    expect(personRows([A, B], results, 'attempts').map((r) => r.userId)).toEqual(['alice', 'bob']);
    expect(personRows([A, B], results, 'name').map((r) => r.userId)).toEqual(['alice', 'bob']);
  });

  it('lists the attempts newest first and leaves out people with no attempt', () => {
    const rows = personRows([A, B], results, 'name');
    expect(rows.map((r) => r.userId)).toEqual(['alice', 'bob']); // carol has no result
    expect(rows[0]!.items.map((i) => i.at)).toEqual(['2026-11-05T00:00:00.000Z', '2026-11-04T00:00:00.000Z', '2026-11-03T00:00:00.000Z']);
    expect(personRows([], new Map())).toEqual([]);
  });
});
