import { api, localDay, prefetchDetails } from '../api';
import { auth } from '../auth';
import { StudySession } from '../session';
import { settings } from '../settings';
import { setActiveSession, type PendingStart } from '../store';
import type { StudyStatus } from '../types';
import { clearDetails, ensureDetails } from './cardDetail';
import { listOrder } from './cardOrder';
import { dueFirst } from './dueOrder';
import { newStartedToday, newWordsLeft } from './newToday';

const ALL_STATUSES: StudyStatus[] = ['new', 'learning', 'learned', 'skipped'];

/* Quietly keeps this deck on the device (its whole list and the detail of its cards), so it can be studied without the server later. */
async function keepForOffline(deckId: string, ids: string[]): Promise<void> {
  try {
    const all = await api.cards({ deck: deckId, tags: [], status: ALL_STATUSES });
    await prefetchDetails(all.cards.length ? all.cards.map((c) => c.id) : ids);
  } catch {
    /* offline or asleep: nothing to keep */
  }
}

/*
 * Loads a deck for studying: its cards of the status filter and of the tags remembered for it, then the full detail of the first cards (so they are
 * complete when the first card shows). Runs on the study screen, behind its loading screen. Resolves to 'run' when a run was built (it is the active
 * session now) or to 'finished' when there is nothing left to study (the active session is cleared: the "Deck finished" screen shows). Throws when the
 * cards cannot be loaded.
 */
export async function loadDeckRun(p: PendingStart): Promise<'run' | 'finished'> {
  if (p.review) return loadReviewRun(p);
  if (p.hard) return loadHardRun(p);
  // SRS on: the words of this deck whose review is due today. A due word is usually Learned already, so it joins the run even
  // when the status filter leaves "learned" out (the server's due list already leaves out New and Skipped words).
  const due = new Map<string, string>();
  if (settings.srsEnabled && !p.wordIds) {
    try {
      for (const d of await api.srsDue(p.deckId)) due.set(d.id, d.dueOn);
    } catch {
      /* offline or the server is asleep: no due words, study in the usual order */
    }
  }
  // An empty filter means every status (the deck screen's "no chip ticked"), so it stays empty.
  const statuses = due.size > 0 && p.statuses.length > 0 ? [...new Set([...p.statuses, 'learned' as const])] : p.statuses;
  const found = await api.cards({ deck: p.deckId, tags: p.wordIds ? [] : p.tags, status: p.wordIds ? ALL_STATUSES : statuses });
  const matchesFilter = (status: StudyStatus): boolean => p.statuses.length === 0 || p.statuses.includes(status);
  const picked = p.wordIds
    ? found.cards.filter((c) => p.wordIds!.includes(c.id))
    : found.cards.filter((c) => matchesFilter(c.progress.status) || due.has(c.id));
  const cards = settings.studyInOrder ? listOrder(picked) : picked; // the server sends them shuffled
  if (cards.length === 0) {
    setActiveSession(null);
    return 'finished';
  }
  // The due words come first (earliest due date first); everything else keeps the order above.
  const ordered = dueFirst(cards, due);
  clearDetails();
  await ensureDetails(ordered.slice(0, 7).map((c) => c.id));
  setActiveSession(new StudySession(ordered, { reverse: settings.direction === 'reverse', showReading: settings.showReading, deckName: p.deckName, tags: p.tags }));
  void keepForOffline(p.deckId, ordered.map((c) => c.id));
  return 'run';
}

/*
 * "Review today" / "Study today": one run with the due words of every deck (the server sends them earliest due first, with their
 * cards), then what is left of today's New words (Settings > New words a day; counted on this device, see newToday.ts), in word
 * list order. Online only: the lists are worked out by the server. Grading works as in a deck run (the same progress queue), and
 * the cards keep their own deckId. Resolves to 'finished' when there is nothing to study.
 */
async function loadReviewRun(p: PendingStart): Promise<'run' | 'finished'> {
  const left = newWordsLeft(settings.newPerDay, newStartedToday(auth.user, localDay()));
  const { cards, due, fresh = [] } = await api.srsToday(left);
  if (cards.length + fresh.length === 0) {
    setActiveSession(null);
    return 'finished';
  }
  const ordered = [...dueFirst(cards, new Map(due.map((d) => [d.id, d.dueOn]))), ...fresh];
  clearDetails();
  await ensureDetails(ordered.slice(0, 7).map((c) => c.id));
  setActiveSession(new StudySession(ordered, { reverse: settings.direction === 'reverse', showReading: settings.showReading, deckName: p.deckName, tags: [] }));
  void prefetchDetails(ordered.map((c) => c.id)).catch(() => undefined);
  return 'run';
}

/* "Hard words": one run with the words the user keeps forgetting, hardest first (the server's order). Online only. */
async function loadHardRun(p: PendingStart): Promise<'run' | 'finished'> {
  const { cards } = await api.hardWords();
  if (cards.length === 0) {
    setActiveSession(null);
    return 'finished';
  }
  clearDetails();
  await ensureDetails(cards.slice(0, 7).map((c) => c.id));
  setActiveSession(new StudySession(cards, { reverse: settings.direction === 'reverse', showReading: settings.showReading, deckName: p.deckName, tags: [] }));
  void prefetchDetails(cards.map((c) => c.id)).catch(() => undefined);
  return 'run';
}
