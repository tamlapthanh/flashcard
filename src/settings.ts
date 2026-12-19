import { reactive, watch } from 'vue';
import { auth } from './auth';
import { defaultCardStyles, loadCardStyles, type CardTextStyles } from './cardText';
import { LISTEN_ASKS, type ListenAsk } from './lib/listenQuiz';

export type Language = 'en' | 'vi';
/** A voice the user may pick (when the admin allows it); null = use whatever voice the admin set for everybody. */
export type ChosenVoice = 'elevenlabs' | 'google' | 'device';
/** The four looks of the app: the original light theme, Midnight Teal (dark), Soft Mint and Ocean Blue (two more light themes). */
export type Theme = 'light' | 'dark' | 'soft-mint' | 'ocean-blue';

/** The daily goals offered in Settings (cards a day); 0 = no goal. */
export const DAILY_GOALS = [0, 10, 20, 30, 50, 100];
/** The New words a day offered in Settings for "Study today" (SRS on); 0 = only the due words. */
export const NEW_PER_DAY = [0, 5, 10, 15, 20, 30];

export interface Settings {
  cardText: CardTextStyles; // size (px) and colour of every text on the card (see cardText.ts); an old fontScale is migrated once
  showReading: boolean; // show the reading on the front by default
  theme: Theme; // Vuetify theme name; an old `dark` boolean is read once as light/dark
  language: Language; // language of the app's own text (card data stays as written in LCT)
  showMeaning: boolean; // show the Vietnamese meaning on the answer side (Japanese -> Vietnamese mode)
  showHanViet: boolean; // show the Sino-Vietnamese (Hán Việt) reading
  showEnglish: boolean; // show the English meaning under the Vietnamese one
  showTooltips: boolean; // web only: a small label when the mouse is over a button
  direction: 'forward' | 'reverse'; // forward = Japanese -> Vietnamese, reverse = Vietnamese -> Japanese
  studyInOrder: boolean; // false = a run is in random order, true = in the order of the word list (see lib/cardOrder.ts)
  srsEnabled: boolean; // spaced repetition: due words come first and the deck shows how many are due (the schedule is kept either way)
  dailyGoal: number; // cards to answer each day (0 = no goal); the deck screen shows today's progress towards it
  newPerDay: number; // SRS on: New words "Study today" adds after the due words each day (0 = only the due words: "Review today")
  studyListen: boolean; // a run is studied on the Listen screen, picking each answer from four (views/ListenView.vue); false = flip cards
  listenAsk: ListenAsk; // what the Listen screen asks: hear -> meaning, hear -> word, or meaning -> word (lib/listenQuiz.ts)
  autoFrontSec: number; // auto play: seconds the front of a card stays
  autoBackSec: number; // auto play: seconds the answer side stays
  listAutoSec: number; // auto play in the word list's kanji grid: seconds each word's popup stays before the next word
  listAutoSpeak: boolean; // auto play in the word list's kanji grid: read the Sino-Vietnamese reading, then the Vietnamese meaning (this device only, not synced)
  autoSpeak: boolean; // auto play: read the word aloud
  autoSaveVoice: boolean; // auto play: let the server keep the spoken words as files (only a local run with SPEECH_SAVE_DIR saves anything)
  strokeStrictness: 'strict' | 'normal' | 'loose'; // handwriting practice: how strictly a stroke is checked (this device only, not synced)
  skipVoiceCache: boolean; // admin test option: never use a cached voice (browser, shipped file, server), always ask the selected provider (this device only, not synced; costs credits)
  testInstantCheck: boolean; // test: true = each answer is marked right or wrong at once, false = nothing is shown until the test is finished (kept per user, synced)
  voice: ChosenVoice | null; // the user's own voice when the admin allows it; null = the admin's voice
}

/* The `tolerance` of the stroke check for each strictness (1 = the default; higher forgives more). */
export const STROKE_TOLERANCE: Record<Settings['strokeStrictness'], number> = { strict: 0.8, normal: 1, loose: 1.4 };

export const AUTO_MIN_SEC = 1;
export const AUTO_MAX_SEC = 30;
const autoSec = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? Math.min(AUTO_MAX_SEC, Math.max(AUTO_MIN_SEC, Math.round(value))) : fallback);

const KEY = 'flashmobile.settings';

/* One copy per user: two people signing in on the same browser must not inherit each other's settings. Without login
   (a server with AUTH=off) the plain key is used. */
export const settingsKey = (user: string): string => (user ? `${KEY}:${user}` : KEY);

function defaults(): Settings {
  // English is the default everywhere; a person can switch to Vietnamese in Settings or on the login screen.
  return { cardText: defaultCardStyles(), showReading: false, theme: 'light', language: 'en', showMeaning: true, showHanViet: true, showEnglish: false, showTooltips: true, direction: 'forward', studyInOrder: false, srsEnabled: false, dailyGoal: 0, newPerDay: 10, studyListen: false, listenAsk: 'meaning', autoFrontSec: 2, autoBackSec: 2, listAutoSec: 2, listAutoSpeak: false, autoSpeak: true, autoSaveVoice: true, strokeStrictness: 'normal', skipVoiceCache: false, testInstantCheck: true, voice: null };
}

/* Any saved / received shape -> valid Settings (unknown keys dropped, bad values replaced by defaults). */
export function normalizeSettings(input: unknown, tooltips = true, strictness: Settings['strokeStrictness'] = 'normal', skipCache = false, listSpeak = false): Settings {
  const base = defaults();
  const raw = (input && typeof input === 'object' ? input : {}) as Partial<Settings> & { fontScale?: number; dark?: unknown };
  const theme: Theme =
    raw.theme === 'light' || raw.theme === 'dark' || raw.theme === 'soft-mint' || raw.theme === 'ocean-blue'
      ? raw.theme
      : typeof raw.dark === 'boolean'
        ? raw.dark
          ? 'dark'
          : 'light'
        : base.theme;
  return {
    cardText: loadCardStyles(raw.cardText, typeof raw.fontScale === 'number' ? Math.min(2.5, Math.max(0.8, raw.fontScale)) : undefined),
    showReading: typeof raw.showReading === 'boolean' ? raw.showReading : base.showReading,
    theme,
    language: raw.language === 'vi' || raw.language === 'en' ? raw.language : base.language,
    showMeaning: typeof raw.showMeaning === 'boolean' ? raw.showMeaning : base.showMeaning,
    showHanViet: typeof raw.showHanViet === 'boolean' ? raw.showHanViet : base.showHanViet,
    showEnglish: typeof raw.showEnglish === 'boolean' ? raw.showEnglish : base.showEnglish,
    showTooltips: typeof raw.showTooltips === 'boolean' ? raw.showTooltips : tooltips,
    direction: raw.direction === 'reverse' ? 'reverse' : 'forward',
    studyInOrder: typeof raw.studyInOrder === 'boolean' ? raw.studyInOrder : base.studyInOrder,
    srsEnabled: typeof raw.srsEnabled === 'boolean' ? raw.srsEnabled : base.srsEnabled,
    dailyGoal: DAILY_GOALS.includes(raw.dailyGoal as number) ? (raw.dailyGoal as number) : base.dailyGoal,
    newPerDay: NEW_PER_DAY.includes(raw.newPerDay as number) ? (raw.newPerDay as number) : base.newPerDay,
    studyListen: typeof raw.studyListen === 'boolean' ? raw.studyListen : base.studyListen,
    listenAsk: LISTEN_ASKS.includes(raw.listenAsk as ListenAsk) ? (raw.listenAsk as ListenAsk) : base.listenAsk,
    autoFrontSec: autoSec(raw.autoFrontSec, base.autoFrontSec),
    autoBackSec: autoSec(raw.autoBackSec, base.autoBackSec),
    listAutoSec: autoSec(raw.listAutoSec, base.listAutoSec),
    listAutoSpeak: typeof raw.listAutoSpeak === 'boolean' ? raw.listAutoSpeak : listSpeak,
    autoSpeak: typeof raw.autoSpeak === 'boolean' ? raw.autoSpeak : base.autoSpeak,
    autoSaveVoice: typeof raw.autoSaveVoice === 'boolean' ? raw.autoSaveVoice : base.autoSaveVoice,
    strokeStrictness: raw.strokeStrictness === 'strict' || raw.strokeStrictness === 'normal' || raw.strokeStrictness === 'loose' ? raw.strokeStrictness : strictness,
    skipVoiceCache: typeof raw.skipVoiceCache === 'boolean' ? raw.skipVoiceCache : skipCache,
    testInstantCheck: typeof raw.testInstantCheck === 'boolean' ? raw.testInstantCheck : base.testInstantCheck,
    voice: raw.voice === 'elevenlabs' || raw.voice === 'google' || raw.voice === 'device' ? raw.voice : null
  };
}

/* This device's copy for a user, or null when it has never saved settings for them. */
function read(user: string): Settings | null {
  try {
    const raw = localStorage.getItem(settingsKey(user));
    return raw === null ? null : normalizeSettings(JSON.parse(raw));
  } catch {
    return null;
  }
}

export const settings = reactive<Settings>(read(auth.user) ?? defaults());

watch(
  settings,
  (value) => {
    try {
      localStorage.setItem(settingsKey(auth.user), JSON.stringify(value));
    } catch {
      /* ignore */
    }
  },
  { deep: true }
);

/** Replaces the settings with this device's copy for the signed-in user (the defaults when it has none). Returns whether a
    copy existed. Called when the user changes, so a new user never starts from the previous one's copy. */
export function loadSettingsForCurrentUser(): boolean {
  const own = read(auth.user);
  Object.assign(settings, own ?? defaults());
  return own !== null;
}

/* What goes to the server: everything except the per-device settings (the web-only tooltip switch, the stroke strictness, the sound of the word list's auto play and the admin "no voice cache" test option). */
export function syncPayload(value: Settings): Omit<Settings, 'showTooltips' | 'strokeStrictness' | 'skipVoiceCache' | 'listAutoSpeak'> {
  const { showTooltips: _tooltips, strokeStrictness: _strictness, skipVoiceCache: _skip, listAutoSpeak: _listSpeak, ...rest } = JSON.parse(JSON.stringify(value)) as Settings;
  return rest;
}

/* Replace the settings with what the server holds (the local tooltip switch, stroke strictness, word list sound and "no voice cache" option are kept). */
export function applyRemoteSettings(remote: unknown): void {
  Object.assign(settings, normalizeSettings(remote, settings.showTooltips, settings.strokeStrictness, settings.skipVoiceCache, settings.listAutoSpeak));
}
