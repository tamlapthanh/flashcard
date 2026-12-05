import { describe, expect, it } from 'vitest';
import type { StatsDay } from '../src/types';
import { heatmap, overviewRow, periodSum, shiftDay, sortOverview } from '../src/lib/stats';

const day = (d: string, learned: number, again = 0, skip = 0): StatsDay => ({ day: d, again, learned, skip });

describe('statistics', () => {
  it('moves a day across months and years', () => {
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('adds up the answers of the last n days, today included', () => {
    const days = [day('2026-11-28', 5), day('2026-11-29', 3, 1), day('2026-12-05', 2, 2), day('2026-12-06', 9)];
    expect(periodSum(days, '2026-12-05', 1)).toEqual({ cards: 4, learned: 2, share: 50 });
    expect(periodSum(days, '2026-12-05', 7)).toEqual({ cards: 8, learned: 5, share: 63 }); // from 2026-11-29; the 6th is after today
    expect(periodSum([], '2026-12-05', 30)).toEqual({ cards: 0, learned: 0, share: 0 });
  });

  it('lays the activity out in weeks from Monday, the last column being this week', () => {
    // 2026-12-05 is a Saturday
    const grid = heatmap([day('2026-12-01', 2), day('2026-12-05', 8), day('2026-11-23', 1)], '2026-12-05', 2);
    expect(grid).toHaveLength(2);
    expect(grid[0]![0]!.day).toBe('2026-11-23'); // a Monday
    expect(grid[1]!.map((c) => c.day)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(grid[1]![6]).toMatchObject({ future: true, cards: 0, level: 0 });
    expect(grid[1]![5]).toMatchObject({ cards: 8, level: 4 });
    expect(grid[1]![1]).toMatchObject({ cards: 2, level: 1 });
    expect(grid[0]![0]).toMatchObject({ cards: 1, level: 1 }); // a small day still shows
    expect(grid[0]![1]).toMatchObject({ cards: 0, level: 0 });
  });
});

describe('the overview of everybody', () => {
  const user = (name: string, days: StatsDay[], current = 0, due = 0) => ({ user: name, admin: false, locked: false, lastLoginAt: null, days, streak: { current, best: current }, due });

  it('works out the last day, the periods and the share Learned of one user', () => {
    const row = overviewRow(user('bob', [day('2026-11-10', 4), day('2026-12-01', 1, 1), day('2026-12-03', 2, 0, 2)], 1, 5), '2026-12-05');
    expect(row).toMatchObject({ lastDay: '2026-12-03', daysAgo: 2, today: 0, week: 6, month: 10, share: 70, streak: 1, due: 5 });
    expect(overviewRow(user('new', []), '2026-12-05')).toMatchObject({ lastDay: null, daysAgo: null, month: 0, share: null });
  });

  it('sorts by the longest idle (never studied first), by the last 7 days, or by name', () => {
    const rows = [
      overviewRow(user('carol', [day('2026-12-05', 3)]), '2026-12-05'),
      overviewRow(user('al', [day('2026-11-20', 1)]), '2026-12-05'),
      overviewRow(user('zed', []), '2026-12-05'),
      overviewRow(user('bo', [day('2026-12-04', 9)]), '2026-12-05')
    ];
    expect(sortOverview(rows, 'idle').map((r) => r.user)).toEqual(['zed', 'al', 'bo', 'carol']);
    expect(sortOverview(rows, 'week').map((r) => r.user)).toEqual(['bo', 'carol', 'al', 'zed']);
    expect(sortOverview(rows, 'name').map((r) => r.user)).toEqual(['al', 'bo', 'carol', 'zed']);
  });
});
