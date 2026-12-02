/* The admin's "By person" view of every test: one row per person, built from the results of each paper. Pure, so it is tested. */
import type { PaperInfo, PaperResult } from '../types';

export interface PersonAttempt {
  paperId: string;
  title: string;
  at: string;
  status: 'open' | 'done';
  correct: number;
  total: number;
  answered: number;
}

export interface PersonRow {
  userId: string;
  papers: number; // distinct papers attempted
  attempts: number;
  finished: number; // attempts marked done
  average: number | null; // mean of each finished attempt's percentage, rounded
  best: { percent: number; correct: number; total: number; title: string; at: string } | null;
  last: string | null; // latest attempt, finished or not
  items: PersonAttempt[]; // newest first
}

export type PersonSort = 'average' | 'attempts' | 'name';

/* results: paperId -> every attempt of every person (what the admin screen already fetches). */
export function personRows(papers: PaperInfo[], results: Map<string, PaperResult[]>, sort: PersonSort = 'average'): PersonRow[] {
  const byPerson = new Map<string, { percents: number[]; papers: Set<string>; attempts: PersonAttempt[]; finished: number; best: PersonRow['best']; last: string | null }>();

  for (const paper of papers) {
    for (const r of results.get(paper.paperId) ?? []) {
      let p = byPerson.get(r.userId);
      if (!p) {
        p = { percents: [], papers: new Set(), attempts: [], finished: 0, best: null, last: null };
        byPerson.set(r.userId, p);
      }
      const total = Math.max(paper.total, 1);
      p.papers.add(paper.paperId);
      p.attempts.push({ paperId: paper.paperId, title: paper.title, at: r.at, status: r.status, correct: r.correct, total, answered: r.answered });
      if (p.last === null || r.at > p.last) p.last = r.at;
      if (r.status !== 'done') continue;
      p.finished++;
      const percent = (100 * r.correct) / total;
      p.percents.push(percent);
      if (!p.best || percent > p.best.percent) p.best = { percent, correct: r.correct, total, title: paper.title, at: r.at };
    }
  }

  const rows = [...byPerson].map(([userId, p]) => ({
    userId,
    papers: p.papers.size,
    attempts: p.attempts.length,
    finished: p.finished,
    average: p.percents.length ? Math.round(p.percents.reduce((sum, x) => sum + x, 0) / p.percents.length) : null,
    best: p.best,
    last: p.last,
    items: [...p.attempts].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
  }));

  if (sort === 'name') return rows.sort((a, b) => a.userId.localeCompare(b.userId));
  if (sort === 'attempts') return rows.sort((a, b) => b.attempts - a.attempts || a.userId.localeCompare(b.userId));
  return rows.sort((a, b) => (b.average ?? -1) - (a.average ?? -1) || b.finished - a.finished || a.userId.localeCompare(b.userId));
}
