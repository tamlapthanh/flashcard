/*
 * "Study today": the New words a user has started today, kept on this device per user (the server has no record of when a word
 * stopped being New). A word counts once, the first time it is answered Again or Learned while it was still New, in any run.
 * Another device keeps its own count, so studying on two devices the same day can give a few more New words than the setting.
 */

const KEY = (user: string): string => `flashmobile.newToday.${user}`;

interface Saved {
  day: string;
  ids: string[];
}

function read(user: string, today: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY(user)) ?? 'null') as Saved | null;
    return saved && saved.day === today && Array.isArray(saved.ids) ? saved.ids.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** How many New words this user has started today (another day's list counts as none). */
export function newStartedToday(user: string, today: string): number {
  return read(user, today).length;
}

/** Notes that a New word was started today; a word already noted is not counted twice. */
export function noteNewWord(user: string, wordId: string, today: string): void {
  const ids = read(user, today);
  if (ids.includes(wordId)) return;
  try {
    localStorage.setItem(KEY(user), JSON.stringify({ day: today, ids: [...ids, wordId] } satisfies Saved));
  } catch {
    /* storage unavailable: the count simply stays where it was */
  }
}

/** The New words still to give today: the daily number less those already started, never below 0. */
export function newWordsLeft(perDay: number, startedToday: number): number {
  return Math.max(0, perDay - startedToday);
}
