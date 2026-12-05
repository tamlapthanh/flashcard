/*
 * The numbers of the Statistics screen, worked out from GET /api/stats (the study log per local day). Pure functions.
 */
import type { StatsDay, StatsUser } from '../types';

/** A day as YYYY-MM-DD, moved by `n` days (calendar days, no clock involved). */
export function shiftDay(day: string, n: number): string {
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const total = (d: StatsDay): number => d.again + d.learned + d.skip;

/** The answers of the `n` days ending today (today included): how many cards, and the share that was Learned (0-100, rounded). */
export function periodSum(days: StatsDay[], today: string, n: number): { cards: number; learned: number; share: number } {
  const from = shiftDay(today, -(n - 1));
  let cards = 0;
  let learned = 0;
  for (const d of days) {
    if (d.day < from || d.day > today) continue;
    cards += total(d);
    learned += d.learned;
  }
  return { cards, learned, share: cards ? Math.round((100 * learned) / cards) : 0 };
}

export interface HeatCell {
  day: string;
  cards: number;
  /** 0 = nothing, 1-4 = more and more (quartiles of the busiest day shown). */
  level: 0 | 1 | 2 | 3 | 4;
  /** After today: an empty slot at the end of the current week. */
  future: boolean;
}

/**
 * The activity grid: `weeks` columns, Monday to Sunday in each, the last column being the current week.
 * The level is a share of the busiest day in the grid, so one big day does not leave every other day blank.
 */
export function heatmap(days: StatsDay[], today: string, weeks: number): HeatCell[][] {
  const byDay = new Map(days.map((d) => [d.day, total(d)]));
  const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7; // Monday 0 ... Sunday 6
  const start = shiftDay(today, -weekday - 7 * (weeks - 1));
  const columns: HeatCell[][] = [];
  let max = 0;
  for (let w = 0; w < weeks; w++) {
    const col: HeatCell[] = [];
    for (let i = 0; i < 7; i++) {
      const day = shiftDay(start, w * 7 + i);
      const future = day > today;
      const cards = future ? 0 : (byDay.get(day) ?? 0);
      max = Math.max(max, cards);
      col.push({ day, cards, level: 0, future });
    }
    columns.push(col);
  }
  for (const col of columns) {
    for (const c of col) {
      if (c.cards > 0) c.level = Math.min(4, Math.max(1, Math.ceil((4 * c.cards) / max))) as HeatCell['level'];
    }
  }
  return columns;
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86_400_000);

export interface OverviewRow {
  user: string;
  admin: boolean;
  locked: boolean;
  /** The last day with an answer in the time read (null: none), and how many days ago that was. */
  lastDay: string | null;
  daysAgo: number | null;
  today: number;
  week: number;
  month: number;
  /** Share Learned of the answers of the last 30 days (null: no answer). */
  share: number | null;
  streak: number;
  due: number;
}

/** One line of the admin's "Everybody" table. */
export function overviewRow(u: StatsUser, today: string): OverviewRow {
  const lastDay = u.days.filter((d) => d.again + d.learned + d.skip > 0).map((d) => d.day).sort().pop() ?? null;
  const month = periodSum(u.days, today, 30);
  return {
    user: u.user,
    admin: u.admin,
    locked: u.locked,
    lastDay,
    daysAgo: lastDay ? daysBetween(lastDay, today) : null,
    today: periodSum(u.days, today, 1).cards,
    week: periodSum(u.days, today, 7).cards,
    month: month.cards,
    share: month.cards ? month.share : null,
    streak: u.streak.current,
    due: u.due
  };
}

export type OverviewSort = 'idle' | 'week' | 'name';

/** 'idle': who has not studied for the longest first (never = first of all); 'week': the busiest of the last 7 days first. */
export function sortOverview(rows: OverviewRow[], by: OverviewSort): OverviewRow[] {
  const name = (a: OverviewRow, b: OverviewRow): number => a.user.localeCompare(b.user);
  const idle = (r: OverviewRow): number => r.daysAgo ?? Number.MAX_SAFE_INTEGER;
  return [...rows].sort((a, b) => (by === 'idle' ? idle(b) - idle(a) || name(a, b) : by === 'week' ? b.week - a.week || name(a, b) : name(a, b)));
}
