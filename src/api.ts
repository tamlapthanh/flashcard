/*
 * The only place that talks to the server. Calls carry the login token (and the static key, for a server without
 * login). A 401 on any call other than login means the session ended: the user is signed out and sent to the login screen.
 * Study results go through a persistent queue so nothing is lost when the server is asleep or the phone is offline.
 */
import { reactive } from 'vue';
import { auth, clearSession, setSession } from './auth';
import { t } from './i18n';
import { isOfflineFailure, readCached, withCache, writeCached } from './lib/apiCache';
import type { CardDetail, Deck, KanjiInfo, LightCard, LookupResult, PaperAttemptDetail, PaperCreateBody, PaperInfo, PaperQuestionStat, PaperResult, SrsDue, StatsInfo, StatsUser, StudyResult, TestAnswerDetail, TestCreateBody, TestSessionInfo, UserAccessBody, UserAccessInfo, UserPatch, UsersInfo, WordTestStat } from './types';

/** The user's calendar day (the server schedules by it, so a review at night is not pushed to the next night). */
export function localDay(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
const KEY = import.meta.env.VITE_API_KEY ?? '';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

function authHeaders(): Record<string, string> {
  return { ...(KEY ? { 'x-api-key': KEY } : {}), ...(auth.token ? { authorization: `Bearer ${auth.token}` } : {}) };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      ...init,
      // content-type only with a body: the server answers 400 to a DELETE (or any call) that says "JSON" and sends nothing
      headers: { ...(init?.body ? { 'content-type': 'application/json' } : {}), ...authHeaders(), ...init?.headers }
    });
  } catch {
    throw new ApiError(t('api.conn'), 0);
  }
  if (res.status === 401 && path !== '/api/login') clearSession();
  if (!res.ok) throw new ApiError(t('api.server', { status: res.status }), res.status);
  return (await res.json()) as T;
}

/* The answer of a GET, kept on this device and used when the server cannot be reached (lib/apiCache.ts). */
const cached = <T>(key: string, live: () => Promise<T>): Promise<T> =>
  withCache(auth.user, key, live, (e) => (e instanceof ApiError ? e.status : 0));

const ALL_STATUSES = ['new', 'learning', 'learned', 'skipped'];
const cardsKey = (p: { deck: string; tags: string[]; status: string[] }): string => `cards:${p.deck}|${p.tags.join(',')}|${p.status.join(',')}`;

/* Offline and this exact list was never loaded: build it from the copy of the whole deck, with the results still waiting in the queue
   applied (a word learned offline is learned here too). */
function filterCopy(all: { total: number; cards: LightCard[] }, p: { tags: string[]; status: string[] }): { total: number; cards: LightCard[] } {
  const pending = new Map<string, StudyResult>(readQueue(auth.user).map((q) => [q.wordId, q.result]));
  const cards = all.cards
    .map((c) => {
      const r = pending.get(c.id);
      return r ? { ...c, progress: { ...c.progress, status: (r === 'learned' ? 'learned' : r === 'skip' ? 'skipped' : r === 'new' ? 'new' : 'learning') as LightCard['progress']['status'] } } : c;
    })
    .filter((c) => (!p.tags.length || c.tags.some((tag) => p.tags.includes(tag))) && (!p.status.length || p.status.includes(c.progress.status)));
  return { total: cards.length, cards };
}

async function cardsFor(params: { deck: string; tags: string[]; status: string[] }): Promise<{ total: number; cards: LightCard[] }> {
  const q = new URLSearchParams({ deck: params.deck });
  if (params.tags.length) q.set('tags', params.tags.join(','));
  if (params.status.length) q.set('status', params.status.join(','));
  try {
    return await cached(cardsKey(params), () => request<{ total: number; cards: LightCard[] }>('/api/cards?' + q.toString()));
  } catch (e) {
    if (!(e instanceof ApiError) || !isOfflineFailure(e.status)) throw e;
    const all = await readCached<{ total: number; cards: LightCard[] }>(auth.user, cardsKey({ deck: params.deck, tags: [], status: ALL_STATUSES }));
    if (!all) throw e;
    return filterCopy(all, params);
  }
}

/* Warms the on-device copy of the details of many cards (a deck studied once online can then be studied offline).
   Gentle on purpose: the server allows about 240 calls a minute and the study screen needs its share, so cards already kept are skipped,
   one batch goes out every `gapMs` (about 20 a minute), and it stops at the first failure (a 429 included). */
export async function prefetchDetails(ids: string[], batch = 30, gapMs = 3000): Promise<void> {
  const user = auth.user;
  const missing: string[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const part = ids.slice(i, i + 50);
    const have = await Promise.all(part.map((id) => readCached(user, 'detail:' + id)));
    part.forEach((id, k) => have[k] === undefined && missing.push(id));
  }
  for (let i = 0; i < missing.length; i += batch) {
    if (auth.user !== user || (typeof navigator !== 'undefined' && navigator.onLine === false)) return; // signed out or switched user, or gone offline
    try {
      await api.cardDetails(missing.slice(i, i + batch));
    } catch {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, gapMs));
  }
}

export const api = {
  /** Resolves with the user name; a wrong name or password rejects with status 401. */
  login: async (username: string, password: string): Promise<string> => {
    const r = await request<{ token: string; user: string }>('/api/login', { method: 'POST', body: JSON.stringify({ username, password }) });
    // Results still queued stay with the user who answered them (one queue per user): they go out when that user signs in again.
    setSession(r.token, r.user);
    return r.user;
  },
  /** Creates a normal account from the login screen and signs it in. It has no access row: the default decks/voice only. */
  register: async (username: string, password: string): Promise<string> => {
    const r = await request<{ token: string; user: string }>('/api/register', { method: 'POST', body: JSON.stringify({ username, password }) });
    setSession(r.token, r.user);
    return r.user;
  },
  // localDay in the URL: the "due today" counts are right on the first load of a new day (the cached copy is only for offline)
  decks: () => cached('decks', () => request<{ decks: Deck[] }>(`/api/decks?today=${localDay()}`)).then((r) => r.decks),
  cards: (params: { deck: string; tags: string[]; status: string[] }) => cardsFor(params),
  /** Puts the words of a deck that are in those statuses back to New. Online only (not queued): rejects when the server cannot be reached. */
  resetDeck: (deck: string, statuses: string[], srs = false) =>
    request<{ reset: number }>('/api/progress/reset', { method: 'POST', body: JSON.stringify({ deck, statuses, srs }) }).then((r) => r.reset),
  /** The words of a deck whose SRS review is due (earliest first), for putting them first in the study run. */
  srsDue: (deck: string) =>
    request<{ due: SrsDue[]; today: string }>(`/api/srs/due?deck=${encodeURIComponent(deck)}&today=${localDay()}`).then((r) => r.due),
  /** Personal statistics (an admin may name another user): the study log per day of this device's clock, the streak, the reviews of the next 7 days. Online only. */
  stats: (user?: string) =>
    request<StatsInfo>(`/api/stats?today=${localDay()}&offset=${-new Date().getTimezoneOffset()}${user ? '&user=' + encodeURIComponent(user) : ''}`),
  /** Admin: everybody's statistics at once (the last 90 days per user), for the "Everybody" table. Online only. */
  statsUsers: () => request<{ today: string; from: string; users: StatsUser[] }>(`/api/stats/users?today=${localDay()}&offset=${-new Date().getTimezoneOffset()}`),
  /** "Hard words": the words of every deck the user keeps forgetting, hardest first, with their cards (at most 200). Online only. */
  hardWords: () => request<{ total: number; cards: LightCard[] }>('/api/hard'),
  /** "Review today": the due words of every deck the user may use (earliest first) with their cards; `total` counts them all (the cards stop at 200). */
  srsToday: (newWords = 0) =>
    request<{ today: string; total: number; due: SrsDue[]; cards: LightCard[]; fresh?: LightCard[] }>(
      `/api/srs/today?today=${localDay()}${newWords > 0 ? `&new=${newWords}` : ''}`
    ),
  /** The heavy part (furigana, pitch, kanji, note) of up to 30 cards. Each card is also kept on its own, so any mix of ids can be rebuilt offline. */
  cardDetails: async (ids: string[]): Promise<CardDetail[]> => {
    try {
      const { details } = await request<{ details: CardDetail[] }>('/api/cards/detail?ids=' + encodeURIComponent(ids.join(',')));
      for (const d of details) void writeCached(auth.user, 'detail:' + d.id, d);
      return details;
    } catch (e) {
      if (!(e instanceof ApiError) || !isOfflineFailure(e.status)) throw e;
      const found = (await Promise.all(ids.map((id) => readCached<CardDetail>(auth.user, 'detail:' + id)))).filter((d): d is CardDetail => !!d);
      if (found.length === 0) throw e;
      return found;
    }
  },
  /** Kanji records (with parts) for the given characters. */
  kanji: (chars: string) => cached('kanji:' + chars, () => request<{ kanji: KanjiInfo[] }>('/api/kanji?chars=' + encodeURIComponent(chars))).then((r) => r.kanji),
  /** The other kanji of the dictionary sharing this radical (common ones first; the kanji itself is left out). */
  kanjiSameRadical: (radical: string) =>
    request<{ radical: string; literals: string[] }>('/api/kanji/same-radical?radical=' + encodeURIComponent(radical)).then((r) => r.literals),
  lookup: (headword: string, reading: string | null) => {
    const q = new URLSearchParams({ headword });
    if (reading) q.set('reading', reading);
    return cached('lookup:' + q.toString(), () => request<LookupResult>('/api/lookup?' + q.toString()));
  },
  /** The user's saved app settings (null when none yet). */
  getSettings: () => request<{ settings: Record<string, unknown> | null; updatedAt: string | null }>('/api/settings'),
  putSettings: (settings: unknown) => request<{ updatedAt: string }>('/api/settings', { method: 'PUT', body: JSON.stringify({ settings }) }),
  /** The user's tests, newest first (`status` limits them to the open or the done ones). Never cached: they live in the database and are read from there. */
  tests: (before?: string, status?: 'open' | 'done') => {
    const q = new URLSearchParams();
    if (before) q.set('before', before);
    if (status) q.set('status', status);
    return request<{ sessions: TestSessionInfo[] }>('/api/tests' + (q.size ? `?${q}` : '')).then((r) => r.sessions);
  },
  /** The words of a deck whose latest answer in a finished test was right: a new test leaves them out. */
  correctTestWords: (deckId: string) => request<{ wordIds: string[] }>(`/api/tests/correct?deck=${encodeURIComponent(deckId)}`).then((r) => r.wordIds),
  /** How often the signed-in user met these words in finished tests, and how it went. Never cached: the tests change. */
  wordTestStats: (ids: string[]) => request<{ stats: WordTestStat[] }>(`/api/tests/word-stats?ids=${encodeURIComponent(ids.join(','))}`).then((r) => r.stats),
  /** Every question of one test, answered or not. */
  testAnswers: (sessionId: string) => request<{ answers: TestAnswerDetail[] }>(`/api/tests/${encodeURIComponent(sessionId)}`).then((r) => r.answers),
  deleteTest: (sessionId: string) => request<{ ok: boolean }>(`/api/tests/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),
  /** Who is signed in, whether they are an admin, and whether this server can manage normal users (the server checks again on every call). */
  me: () => request<{ user: string; admin: boolean; manageUsers: boolean }>('/api/me'),
  /** Admin: every user with what they may use (decks, features, voices), plus every deck and voice mode. */
  access: () => request<UserAccessInfo>('/api/access'),
  /** Admin: sets one user's permissions (decks null = every deck, otherwise extra decks; defaultDecksOff removes defaults). */
  setAccess: (user: string, access: UserAccessBody) =>
    request<{ user: string; access: UserAccessBody }>(`/api/access/${encodeURIComponent(user)}`, { method: 'PUT', body: JSON.stringify(access) }),
  /** Admin: the decks every normal user gets unless their own access row removes them. [] turns the defaults off. */
  setDefaultDecks: (decks: string[]) =>
    request<{ defaultDecks: string[] }>('/api/default-decks', { method: 'PUT', body: JSON.stringify({ decks }) }),
  /** Admin: the normal login users (admins stay in the server's environment) and the admin names, for the note. */
  users: () => request<UsersInfo>('/api/users'),
  /** Admin: creates a normal user. */
  createUser: (user: string, password: string) =>
    request<{ user: string; locked: boolean }>('/api/users', { method: 'POST', body: JSON.stringify({ user, password }) }),
  /** Admin: renames, resets the password and/or locks one user. */
  updateUser: (user: string, patch: UserPatch) =>
    request<{ user: string; locked: boolean }>(`/api/users/${encodeURIComponent(user)}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  /** Admin: removes only the login row (the learning data stays). */
  deleteUser: (user: string) => request<{ ok: boolean }>(`/api/users/${encodeURIComponent(user)}`, { method: 'DELETE' }),
  /** Every paper (a test an admin made), newest first, with what this user did with it. */
  papers: () => request<{ papers: PaperInfo[] }>('/api/papers').then((r) => r.papers),
  /** Admin: saves a paper whole. */
  createPaper: (body: PaperCreateBody) => request<{ saved: number }>('/api/papers', { method: 'POST', body: JSON.stringify(body) }),
  /** A new test of the user's own from the paper (any number of times). Continue and score it like any test. */
  startPaper: (paperId: string, sessionId: string) =>
    request<{ sessionId: string }>(`/api/papers/${encodeURIComponent(paperId)}/start`, { method: 'POST', body: JSON.stringify({ sessionId, at: new Date().toISOString() }) }),
  /** Admin: every attempt of every user. */
  paperResults: (paperId: string) => request<{ results: PaperResult[] }>(`/api/papers/${encodeURIComponent(paperId)}/results`).then((r) => r.results),
  /** Admin: one attempt in full, question by question (the words that person missed and what they picked). */
  paperAttempt: (paperId: string, sessionId: string) =>
    request<PaperAttemptDetail>(`/api/papers/${encodeURIComponent(paperId)}/attempts/${encodeURIComponent(sessionId)}`),
  /** Admin: per question of the paper, how many attempts answered it, got it right, skipped it. */
  paperStats: (paperId: string) => request<{ questions: PaperQuestionStat[] }>(`/api/papers/${encodeURIComponent(paperId)}/stats`).then((r) => r.questions),
  /** Admin: deletes the paper only; attempts already made stay. */
  deletePaper: (paperId: string) => request<{ ok: boolean }>(`/api/papers/${encodeURIComponent(paperId)}`, { method: 'DELETE' }),
  /** Admin: how much of the ElevenLabs credits this period is used (the server reads the account; it costs no credits). */
  speechUsage: () => request<{ used: number; limit: number; percent: number; resetAt: string | null; tier: string | null }>('/api/speech/usage'),
  /** The voice that plays for this user, which ones are available, and whether they may pick one (and among which). */
  voice: () => request<{ provider: VoiceMode; updatedAt: string; available: VoiceMode[]; choose: boolean; voices: VoiceMode[] }>('/api/voice'),
  /** Admin: the voices and models each provider offers, plus the settings in use (metadata only: no characters spent). */
  voiceOptions: () => request<VoiceOptions>('/api/voice/options'),
  /** Admin: picks the voice for everybody, or one provider's voice/model/speed. Returns the whole settings. */
  updateVoice: (patch: { provider?: VoiceMode; elevenlabs?: Partial<VoiceConfig['elevenlabs']>; google?: Partial<VoiceConfig['google']> }) =>
    request<VoiceConfig>('/api/voice', { method: 'PUT', body: JSON.stringify(patch) }),
  /** Admin: Google characters counted by the server this month (`month` is YYYY-MM); `stored` false means memory only (no D1). */
  voiceUsage: () => request<{ used: number; limit: number; percent: number; month: string; stored: boolean; error: string | null }>('/api/voice/usage'),
  /** Admin: picks the voice for everybody. */
  setVoiceProvider: (provider: VoiceMode) => request<VoiceConfig>('/api/voice', { method: 'PUT', body: JSON.stringify({ provider }) }),
  /** Free servers sleep: ping /health first so the UI can say "waking up". */
  health: () => request<{ ok: boolean; saveVoice?: boolean }>('/health')
};

/* What the server can do, learned from /health: saveVoice = it keeps spoken words as files (a local run with SPEECH_SAVE_DIR).
   False until the server has answered (or when it never does), so the "Save voice files" option stays hidden unless it is really there. */
export const serverInfo = reactive({ saveVoice: false });
export async function loadServerInfo(): Promise<void> {
  try {
    serverInfo.saveVoice = (await api.health()).saveVoice === true;
  } catch {
    /* server asleep or offline: the option stays hidden */
  }
}

/* Whether the signed-in user is an admin (makes papers, sees everyone's results). Only decides what the app shows: the server decides what is allowed.
   False until the server has answered, and again when it cannot be reached. */
/* `ready`: the server has answered (or there is nobody signed in): a screen that is only for admins waits for it, so a reload does not take the admin for somebody else.
   The voice fields say which provider the server uses; the browser keeps a separate voice cache per provider and per `voiceVersion`
   (the time the admin last changed the choice), so switching never replays the old voice. Defaults to ElevenLabs until the server answers. */
export const me = reactive({
  admin: false,
  /** This server has a user store (D1 or the local one), so the admin's user screen exists. */
  manageUsers: false,
  ready: false,
  voiceProvider: 'elevenlabs' as VoiceMode,
  voiceVersion: '',
  voiceAvailable: ['elevenlabs'] as VoiceMode[],
  /** A normal user the admin lets pick their own voice, among `voiceChoices`. */
  voiceChoose: false,
  voiceChoices: [] as VoiceMode[]
});
export async function loadMe(): Promise<void> {
  if (!auth.token && import.meta.env.VITE_LOGIN !== 'false') {
    me.admin = false;
    me.manageUsers = false;
    me.voiceChoose = false;
    me.voiceChoices = [];
    me.ready = true;
    return;
  }
  // Another user (or nobody) may be signed in while the server answers: no admin screens or voice picker until it says so
  // (a failed call must not keep the previous user's admin rights on this device).
  me.admin = false;
  me.manageUsers = false;
  me.voiceChoose = false;
  me.voiceChoices = [];
  try {
    const [who, voice] = await Promise.all([api.me(), api.voice().catch(() => null)]);
    me.admin = who.admin === true;
    me.manageUsers = who.manageUsers === true;
    if (voice) {
      me.voiceProvider = voice.provider;
      me.voiceVersion = voice.updatedAt;
      me.voiceAvailable = voice.available;
      me.voiceChoose = voice.choose === true;
      me.voiceChoices = voice.voices ?? [];
    }
  } catch {
    /* asleep or offline: not an admin until it answers */
  } finally {
    me.ready = true;
  }
}

/* Where the server got a spoken word from (its x-voice-source header): a paid call to ElevenLabs or Google, its memory, or a file on its disk. */
export type VoiceProvider = 'elevenlabs' | 'google';
/** A server provider, or the phone's own voice (no server call, no cache). */
export type VoiceMode = VoiceProvider | 'device';
export type ServerVoiceSource = VoiceProvider | 'server-memory' | 'server-file' | 'server';

/* The admin's voice settings (what the server keeps in app_config) and the voices each provider offers. */
export interface VoiceConfig {
  provider: VoiceMode;
  elevenlabs: { voice: string; model: string; speed: number };
  google: { voice: string };
  updatedAt: string;
}
export interface VoiceOption {
  id: string;
  name: string;
  detail?: string;
  previewUrl?: string | null;
  /** ElevenLabs only: a voice of this account (cloned/generated/professional), not a premade one. */
  mine?: boolean;
}
export interface VoiceOptions {
  current: VoiceConfig;
  elevenlabs: { voices: VoiceOption[]; models: VoiceOption[] };
  google: { voices: VoiceOption[] };
}

/* The spoken word as an MP3 (the voice the server picked) and where it came from. `provider`/`version` say which voice really
   answered: the server may switch from Google to ElevenLabs at Google's monthly limit, and the app files the audio under that one. */
/* `save` false asks the server not to keep a file of this word (it still plays files it already has). */
/* `fresh` true (admin only; the server ignores it for anybody else) skips the server's caches and the browser's HTTP cache: always a paid call. */
export async function fetchSpeech(text: string, deck = '', save = true, fresh = false, lang: 'ja' | 'vi' = 'ja'): Promise<{ blob: Blob; source: ServerVoiceSource; provider?: VoiceProvider; version?: string }> {
  let res: Response;
  try {
    const query = `text=${encodeURIComponent(text)}${deck ? `&deck=${encodeURIComponent(deck)}` : ''}${save ? '' : '&save=0'}${fresh ? '&fresh=1' : ''}${lang === 'vi' ? '&lang=vi' : ''}&v=${encodeURIComponent(`${me.voiceProvider}:${me.voiceVersion}`)}`; // v: the server ignores it; the browser keeps an answer for a year by its address, so another voice needs another one
    res = await fetch(`${BASE}/api/speech?${query}`, { headers: authHeaders(), ...(fresh ? { cache: 'no-store' as const } : {}) });
  } catch {
    throw new ApiError(t('api.conn'), 0);
  }
  if (res.status === 401) clearSession();
  if (!res.ok) throw new ApiError(t('api.server', { status: res.status }), res.status);
  const header = res.headers.get('x-voice-source');
  const source: ServerVoiceSource = header === 'elevenlabs' || header === 'google' || header === 'server-memory' || header === 'server-file' ? header : 'server'; // an older server sends none
  const providerHeader = res.headers.get('x-voice-provider');
  const provider: VoiceProvider | undefined = providerHeader === 'elevenlabs' || providerHeader === 'google' ? providerHeader : undefined;
  const version = res.headers.get('x-voice-version') ?? undefined;
  return { blob: await res.blob(), source, provider, version };
}

/* A short sample with one provider's settings (admin only). The server caches it by settings, so the same one twice is free. */
export interface VoicePreviewInput {
  provider: VoiceProvider;
  text?: string;
  voice?: string;
  model?: string;
  speed?: number;
}
export async function fetchVoicePreview(input: VoicePreviewInput): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/voice/preview`, {
      method: 'POST',
      headers: { ...authHeaders(), 'content-type': 'application/json' },
      body: JSON.stringify(input),
      cache: 'no-store'
    });
  } catch {
    throw new ApiError(t('api.conn'), 0);
  }
  if (res.status === 401) clearSession();
  if (!res.ok) throw new ApiError(t('api.server', { status: res.status }), res.status);
  return res.blob();
}

/* ---- result queue ---- */

interface QueuedResult {
  wordId: string;
  result: StudyResult;
  at: string;
  /** The local day of the answer, so a result sent later still schedules the SRS review from the day it was given. */
  today?: string;
}

/* One queue per user, like the test queue below: a result answered by one user is never sent with the token of another
   who signs in later on the same device. */
const QUEUE_KEY = (user: string): string => `flashmobile.queue.${user}`;
/** The old queue shared by every user of the device (before 2026-12-05). */
const LEGACY_QUEUE_KEY = 'flashmobile.queue';
let flushing = false;

function readQueue(user: string): QueuedResult[] {
  try {
    const list = JSON.parse(localStorage.getItem(QUEUE_KEY(user)) ?? '[]') as unknown;
    return Array.isArray(list) ? (list as QueuedResult[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(user: string, queue: QueuedResult[]): void {
  try {
    if (queue.length === 0) localStorage.removeItem(QUEUE_KEY(user));
    else localStorage.setItem(QUEUE_KEY(user), JSON.stringify(queue));
  } catch {
    /* storage unavailable: results still go out while the page stays open */
  }
}

/* The old shared queue is handed to the user signed in when this version first runs (the one who was answering when the app
   updated). With nobody signed in it cannot be told whose it is, so it is dropped rather than sent under the wrong account. */
function adoptLegacyQueue(): void {
  try {
    const raw = localStorage.getItem(LEGACY_QUEUE_KEY);
    if (raw === null) return;
    if (!auth.user) {
      localStorage.removeItem(LEGACY_QUEUE_KEY);
      return;
    }
    const old = JSON.parse(raw) as unknown;
    if (Array.isArray(old) && old.length > 0) writeQueue(auth.user, [...(old as QueuedResult[]), ...readQueue(auth.user)]);
    localStorage.removeItem(LEGACY_QUEUE_KEY);
  } catch {
    /* storage unavailable or damaged: nothing to adopt */
  }
}

export function pendingResults(): number {
  adoptLegacyQueue();
  return readQueue(auth.user).length;
}

/* Queue a result and try to send everything now. Resolves true when the queue is empty. */
export async function submitResult(wordId: string, result: StudyResult): Promise<boolean> {
  adoptLegacyQueue();
  const user = auth.user;
  writeQueue(user, [...readQueue(user), { wordId, result, at: new Date().toISOString(), today: localDay() }]);
  return flushResults();
}

export async function flushResults(): Promise<boolean> {
  if (flushing) return false;
  flushing = true;
  adoptLegacyQueue();
  // The queue of the user signed in now; it stops as soon as somebody else signs in (their own flush sends their queue).
  const user = auth.user;
  try {
    for (;;) {
      if (auth.user !== user) return false;
      const [next] = readQueue(user);
      if (!next) return true;
      try {
        await request('/api/progress', { method: 'POST', body: JSON.stringify(next) });
      } catch (e) {
        // A result the server will never accept (a bad or damaged entry: 400), a word that no longer exists (404), or one whose deck the
        // admin has since taken away (403) would block the queue forever: drop it. Anything else (asleep, offline): keep and retry later.
        if (e instanceof ApiError && (e.status === 400 || e.status === 403 || e.status === 404)) {
          writeQueue(user, readQueue(user).slice(1));
          continue;
        }
        return false;
      }
      writeQueue(user, readQueue(user).slice(1));
    }
  } finally {
    flushing = false;
    if (auth.user !== user && auth.user) void flushResults(); // somebody else signed in meanwhile: send their queue now
  }
}

/* ---- tests ----
   A test is saved on the server (D1) whole when it is made, each answer as it is given, and it is marked done at the end, so an unfinished test can
   be continued from any device. The database is the only place tests are kept: this queue only holds what could not be sent yet (server asleep, no
   signal), in order, and drops each step as soon as it is sent. One queue per user. */

export type TestOp =
  | { op: 'create'; body: TestCreateBody }
  | { op: 'answer'; sessionId: string; n: number; pickedId: string | null; at: string }
  | { op: 'finish'; sessionId: string; at: string };

const TEST_QUEUE_KEY = (user: string = auth.user): string => `flashmobile.testQueue.${user ?? ''}`;
let flushingTests = false;

function readTestQueue(user: string = auth.user): TestOp[] {
  try {
    const list = JSON.parse(localStorage.getItem(TEST_QUEUE_KEY(user)) ?? '[]') as unknown;
    return Array.isArray(list) ? (list as TestOp[]).filter((o) => o && typeof o === 'object' && 'op' in o) : []; // an older shape of the queue is dropped
  } catch {
    return [];
  }
}

function writeTestQueue(queue: TestOp[], user: string = auth.user): void {
  try {
    if (queue.length === 0) localStorage.removeItem(TEST_QUEUE_KEY(user));
    else localStorage.setItem(TEST_QUEUE_KEY(user), JSON.stringify(queue));
  } catch {
    /* storage unavailable: the steps still go out while the page stays open */
  }
}

export function pendingTests(): number {
  return readTestQueue().length;
}

const sendTestOp = (o: TestOp): Promise<unknown> => {
  const id = (sessionId: string): string => encodeURIComponent(sessionId);
  if (o.op === 'create') return request('/api/tests', { method: 'POST', body: JSON.stringify(o.body) });
  if (o.op === 'answer') return request(`/api/tests/${id(o.sessionId)}/answers/${o.n}`, { method: 'PUT', body: JSON.stringify({ pickedId: o.pickedId, at: o.at }) });
  return request(`/api/tests/${id(o.sessionId)}/finish`, { method: 'POST', body: JSON.stringify({ at: o.at }) });
};

/* Queue a step of a test and try to send everything now. Resolves true when nothing is left waiting. */
export function queueTestOp(o: TestOp): Promise<boolean> {
  writeTestQueue([...readTestQueue(), o]);
  return flushTests();
}

export async function flushTests(): Promise<boolean> {
  if (flushingTests) return false; // the running loop reads the queue again after each step, so a step added meanwhile is sent too
  flushingTests = true;
  // Read and trim the queue of the user who started this run, even if somebody else signs in while a step is on its way.
  const user = auth.user;
  try {
    for (;;) {
      if (auth.user !== user) return false;
      const [next] = readTestQueue(user);
      if (!next) return true;
      try {
        await sendTestOp(next);
      } catch (e) {
        // A step the server will never accept (a word or deck that no longer exists, or a deck the admin has since taken away: 403)
        // would block the queue forever: drop it. Anything else (asleep, offline): keep and retry later.
        if (e instanceof ApiError && (e.status === 400 || e.status === 403 || e.status === 404)) {
          writeTestQueue(readTestQueue(user).slice(1), user);
          continue;
        }
        return false;
      }
      writeTestQueue(readTestQueue(user).slice(1), user);
    }
  } finally {
    flushingTests = false;
    if (auth.user !== user && auth.user) void flushTests(); // somebody else signed in meanwhile: send their queue now
  }
}
