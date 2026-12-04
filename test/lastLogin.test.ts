import { describe, expect, it } from 'vitest';
import { describeLastLogin } from '../src/lib/lastLogin';

/* All times are local; the ISO strings below are built from local dates so the test is not timezone-dependent. */
const at = (y: number, m: number, d: number, h: number, min: number): Date => new Date(y, m - 1, d, h, min);
const now = at(2026, 12, 4, 15, 0);

const iso = (d: Date): string => d.toISOString();
const time = (d: Date): string => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

describe('the last-login line', () => {
  it('says never for a missing or damaged time', () => {
    expect(describeLastLogin(null, now, 'en-GB')).toEqual({ kind: 'never' });
    expect(describeLastLogin(undefined, now, 'en-GB')).toEqual({ kind: 'never' });
    expect(describeLastLogin('not a date', now, 'en-GB')).toEqual({ kind: 'never' });
  });

  it('uses the time for today and yesterday', () => {
    expect(describeLastLogin(iso(at(2026, 12, 4, 9, 12)), now, 'en-GB')).toEqual({ kind: 'today', time: time(at(2026, 12, 4, 9, 12)) });
    expect(describeLastLogin(iso(at(2026, 12, 3, 17, 40)), now, 'en-GB')).toEqual({ kind: 'yesterday', time: time(at(2026, 12, 3, 17, 40)) });
  });

  it('counts the days for the rest of the week, and then shows the date', () => {
    expect(describeLastLogin(iso(at(2026, 12, 2, 8, 5)), now, 'en-GB')).toEqual({ kind: 'days', days: 2 });
    expect(describeLastLogin(iso(at(2026, 11, 29, 8, 5)), now, 'en-GB')).toEqual({ kind: 'days', days: 5 });
    expect(describeLastLogin(iso(at(2026, 11, 28, 8, 5)), now, 'en-GB')).toEqual({ kind: 'days', days: 6 });
    expect(describeLastLogin(iso(at(2026, 11, 27, 8, 5)), now, 'en-GB')).toEqual({
      kind: 'date',
      date: at(2026, 11, 27, 8, 5).toLocaleDateString('en-GB')
    });
  });

  it('treats a clock that is ahead as today', () => {
    expect(describeLastLogin(iso(at(2026, 12, 4, 18, 0)), now, 'en-GB').kind).toBe('today');
  });
});
