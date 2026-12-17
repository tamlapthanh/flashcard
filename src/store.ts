/* State that outlives a route change. */
import { ref, shallowRef, watch } from 'vue';
import { auth } from './auth';
import { StudySession, type RunSnapshot } from './session';
import type { QuizKind, QuizMode, QuizPair } from './lib/quiz';
import type { StudyStatus } from './types';

/*
 * The study run built on the deck screen and read by the study screen. It is also written to this device (per user), so a
 * reload of the page - or the browser closing - brings the same run back (the "Deck finished" screen included), as it
 * already does on a phone that keeps the app in memory.
 */
const RUN_KEY = (user = auth.user): string => `flashmobile.run.${user}`;

function loadRun(): StudySession | null {
  if (!auth.user) return null;
  try {
    const snap = JSON.parse(localStorage.getItem(RUN_KEY()) ?? 'null') as RunSnapshot | null;
    return snap && snap.v === 1 && Array.isArray(snap.cards) && Array.isArray(snap.queue) ? StudySession.fromSnapshot(snap) : null;
  } catch {
    return null;
  }
}

export const activeSession = shallowRef<StudySession | null>(loadRun());

let saveTimer: ReturnType<typeof setTimeout> | undefined;
/* Writes the current run (a moment after the last change). Too big for the storage, or no storage: the run simply is not kept.
   The key is taken now, so a write still waiting when the user changes goes to the user it belongs to. */
export function saveRun(): void {
  clearTimeout(saveTimer);
  const key = RUN_KEY();
  if (!auth.user) return;
  saveTimer = setTimeout(() => {
    try {
      const run = activeSession.value;
      if (run) localStorage.setItem(key, JSON.stringify(run.snapshot()));
      else localStorage.removeItem(key);
    } catch {
      /* not remembered */
    }
    saveTimer = undefined;
  }, 300);
}

/* The deck screen only says which deck to study; the study screen loads its cards behind a loading screen (views/StudyLoadView.vue). */
export interface PendingStart {
  deckId: string;
  deckName: string;
  tags: string[];
  statuses: StudyStatus[];
  /** Study only these words (the ones missed in a test), whatever their status. */
  wordIds?: string[];
  /** "Review today": the due words of every deck (deckId is then empty; tags, statuses and wordIds are ignored). */
  review?: boolean;
  /** "Hard words": the words of every deck the user keeps forgetting (same as `review` otherwise). */
  hard?: boolean;
}
export const pendingStart = shallowRef<PendingStart | null>(null);

/* Same for a test: the deck screen (or the list of past tests) only says what to test, the test screen loads the cards and builds the questions.
   `wordIds` limits the test to those words (testing again the words missed); the wrong answers still come from the whole deck. */
export interface PendingTest {
  deckId: string;
  deckName: string;
  tags: string[];
  statuses: StudyStatus[]; // empty: every word of the deck
  count: number;
  kinds?: QuizMode; // default: both kinds
  kindList?: QuizKind[]; // a choice of kinds (any of the three); wins over `kinds` when the questions are drawn, `kinds` is then what is stored
  /** Continue this unfinished test (the rest of the fields only say which deck it is). */
  resumeId?: string;
  wordIds?: string[];
  /** Practise these pairs of mixed-up words (lib/quiz.ts buildPairQuiz); everything else about what to ask is then ignored. */
  pairs?: QuizPair[];
  /** With `pairs`: the decks their words are in, the only ones loaded (the test itself is stored as one over several decks). */
  pairDecks?: string[];
}
export const pendingTest = shallowRef<PendingTest | null>(null);

/* Another user signs in (or the user signs out) without the page reloading: the run shown is that user's own saved run, never
   the previous user's. A write of the old user's run still waiting is done now, under the old user's key. */
watch(
  () => auth.user,
  (_user, previous) => {
    if (saveTimer !== undefined && previous) {
      clearTimeout(saveTimer);
      try {
        const run = activeSession.value;
        if (run) localStorage.setItem(RUN_KEY(previous), JSON.stringify(run.snapshot()));
        else localStorage.removeItem(RUN_KEY(previous));
      } catch {
        /* not remembered */
      }
    }
    saveTimer = undefined;
    activeSession.value = loadRun();
  }
);

export function setActiveSession(run: StudySession | null): void {
  activeSession.value = run;
  saveRun();
}

/* Focus mode of the study screen: the top bar is hidden so the card gets the whole screen (on a phone the browser goes full screen too).
   Remembered on this device only. */
const FOCUS_KEY = 'flashmobile.focus';
function readFocus(): boolean {
  try {
    return localStorage.getItem(FOCUS_KEY) === '1';
  } catch {
    return false;
  }
}
export const focusMode = ref(readFocus());
export function setFocusMode(on: boolean): void {
  focusMode.value = on;
  try {
    localStorage.setItem(FOCUS_KEY, on ? '1' : '0');
  } catch {
    /* not remembered */
  }
  // Browser full screen only on touch devices (it needs a tap, which this is; a desktop keeps its window). Not available everywhere (iOS Safari): ignored.
  try {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    if (on) void document.documentElement.requestFullscreen?.().catch(() => undefined);
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  } catch {
    /* no full screen */
  }
}

/* The navigation menu (opened by the ☰ button of every top bar, drawn in App.vue). */
export const menuOpen = ref(false);
