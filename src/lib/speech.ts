/*
 * Reads a word aloud. First choice: the natural voice the server uses (an MP3) - ElevenLabs or Google, whichever the admin
 * picked. Where a word's MP3 comes from, in this order:
 *   1. this deck's cache in the browser (Cache Storage: one cache per provider, choice and deck) - instant, works offline;
 *   2. the cache of ANOTHER deck that already has the same word (copied into this deck) - never fetched twice;
 *   3. a voice file published for the app (VITE_VOICES_URL, the `voices/` folder: <deck>/<word>.mp3 listed in index.json) - one recording
 *      per word for every server voice (ElevenLabs or Google, whichever made it);
 *   4. the server, which uses its own memory, a file on its disk, or finally the provider (the only paid step).
 * Whatever is found is kept in this deck's cache. When there is no natural voice (no server voice, asleep, out of credits, the
 * Settings switch is off) the device's own Japanese voice (Web Speech API) reads it.
 * `voiceSource` always says where the last word came from, so the screen can show it.
 * Only the word itself is read: the kana reading when there is one, otherwise the headword.
 * Vietnamese (speakVietnamese, the word list's auto play) goes the same way, with the same provider and speed; its recordings are kept under `vi:<text>`.
 */
import { ref } from 'vue';
import { fetchSpeech, loadMe, me, type ServerVoiceSource, type VoiceProvider } from '../api';
import { settings } from '../settings';

const CACHE_PREFIX = 'flashmobile-speech-v5:'; // + <provider>:<voice version>:<deck>; bump the number when the cache layout changes, so old recordings are not replayed
const LEGACY_PREFIX = 'flashmobile-speech-v4:'; // the layout before the provider/version key: every entry there is an ElevenLabs recording

/** The cache space of the voice the server uses now: a different provider (or a new admin choice) never sees the old files. */
const voiceScope = (): string => `${me.voiceProvider}:${me.voiceVersion || '0'}`;
const cacheName = (deck: string): string => `${CACHE_PREFIX}${voiceScope()}:${deck || '_'}`;
/** The same word in an older choice of voice is useless: only the caches of the current provider/version are searched. */
const otherDeckPrefix = (): string => `${CACHE_PREFIX}${voiceScope()}:`;

/** browser = this deck's cache, browser-other = another deck's cache, file = shipped with the app, the rest = what the server said, device = the phone's own voice. */
export type VoiceSource = 'browser' | 'browser-other' | 'file' | ServerVoiceSource | 'device';

/** Where a word first came from, kept with its entry in the browser's cache (a word got there from a saved file, the server, ...). */
export type VoiceOrigin = 'file' | ServerVoiceSource;
const ORIGINS: readonly string[] = ['file', 'elevenlabs', 'google', 'server-memory', 'server-file', 'server'];
const originOf = (response: Response): VoiceOrigin | undefined => {
  const value = response.headers.get('x-voice-origin');
  return value && ORIGINS.includes(value) ? (value as VoiceOrigin) : undefined;
};
/* The MP3 a cached word was fetched from (a shipped file only: server recordings have no URL). It is kept as a plain header in the
   cache entry, so DevTools (Application > Cache Storage > the entry > Headers) says which host a word came from, even long after. */
const voiceUrlOf = (response: Response): string | undefined => response.headers.get('x-voice-url') ?? undefined;

/** The source of the word that was spoken last (a new object every time, so the same source twice is still noticed). `origin` is
    set when the word came out of the browser's cache: where it was fetched from in the first place (e.g. fetched ahead by auto play). */
export const voiceSource = ref<{ source: VoiceSource; origin?: VoiceOrigin; n: number } | null>(null);
let announced = 0;
const announce = (source: VoiceSource, origin?: VoiceOrigin): void => {
  voiceSource.value = { source, origin, n: ++announced };
};

export function canSpeak(): boolean {
  return typeof window !== 'undefined' && ('speechSynthesis' in window || typeof Audio !== 'undefined');
}

let current = 0; // bumped by every speak/stop, so a late answer of an older request never plays
let audio: HTMLAudioElement | null = null;
let audioUrl: string | null = null;

function release(): void {
  audio?.pause();
  audio = null;
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = null;
}

/* ---- the voice files published for the app ---- */

type VoiceIndex = Record<string, Record<string, string>>; // deck -> word -> path under the voices base
let voiceIndex: Promise<VoiceIndex> | null = null;
/* Where the MP3s are published: a host of their own (VITE_VOICES_URL, the `voices/` folder deployed as the `tango-voices`
   Worker) or, when it is not set, the app's own public/voices. The value is baked in at build time. */
const voicesBase = (): string => {
  const url = String(import.meta.env.VITE_VOICES_URL ?? '').trim();
  return url ? `${url.replace(/\/+$/, '')}/` : `${import.meta.env.BASE_URL ?? '/'}voices/`;
};
/* One folder and one index.json for every server voice: a word recorded by ElevenLabs is what the Google voice plays too. */
function loadVoiceIndex(): Promise<VoiceIndex> {
  let pending = voiceIndex;
  if (!pending) {
    pending = fetch(`${voicesBase()}index.json`)
      .then((res) => (res.ok ? (res.json() as Promise<{ decks?: VoiceIndex }>) : { decks: {} }))
      .then((json) => (json && typeof json.decks === 'object' && json.decks ? json.decks : {}))
      .catch(() => ({})); // no index (not deployed, offline, or the dev server answered with a page): nothing is shipped
    voiceIndex = pending;
  }
  return pending;
}

async function shippedFile(text: string, deck: string): Promise<{ blob: Blob; url: string } | null> {
  if (me.voiceProvider === 'device') return null; // the phone's own voice: no MP3 at all
  const decks = await loadVoiceIndex();
  const rel = decks[deck]?.[text] ?? Object.values(decks).map((words) => words[text]).find(Boolean); // the same word of another deck will do
  if (!rel) return null;
  const source = `${voicesBase()}${rel.split('/').map(encodeURIComponent).join('/')}`;
  // Absolute, so the cache entry names the host even when the relative fallback (the app's own public/voices) is used.
  const url = typeof location === 'undefined' ? source : new URL(source, location.href).href;
  try {
    const res = await fetch(source);
    return res.ok ? { blob: await res.blob(), url } : null;
  } catch {
    return null;
  }
}

/* ---- the browser's cache, one per deck ---- */

const entryUrl = (text: string, deck?: string): string => `/speech/${encodeURIComponent(text)}${deck === undefined ? '' : `?deck=${encodeURIComponent(deck)}`}`;

async function remember(store: Cache | null, key: Request, blob: Blob, origin?: VoiceOrigin, url?: string): Promise<void> {
  const headers: Record<string, string> = { 'content-type': 'audio/mpeg' };
  if (origin) headers['x-voice-origin'] = origin;
  if (url) headers['x-voice-url'] = url;
  await store?.put(key, new Response(blob, { headers })).catch(() => undefined);
}

/* The admin test option; the switch is only shown to an admin, and the server ignores it for anybody else, so it counts only for one. */
const skipCache = (): boolean => settings.skipVoiceCache && me.admin;

/* The same word in another deck's cache of the CURRENT voice (a search by address only, whatever the deck): a few milliseconds, no download.
   Only the caches of this provider and this choice are searched; an old voice's files are ignored. */
async function otherDeck(text: string): Promise<Response | undefined> {
  if (typeof caches === 'undefined') return undefined;
  const request = new Request(entryUrl(text));
  const prefix = otherDeckPrefix();
  for (const name of await caches.keys()) {
    if (!name.startsWith(prefix)) continue;
    const hit = await (await caches.open(name)).match(request, { ignoreSearch: true });
    if (hit) return hit;
  }
  return undefined;
}

/* Upgrading from the old cache (v4): those files are ElevenLabs recordings, made before a provider could be chosen. They are
   copied into the new cache instead of being paid for again. Only used while ElevenLabs is the active voice. */
async function legacySpeech(text: string, deck: string): Promise<{ hit: Response; own: boolean } | null> {
  if (me.voiceProvider !== 'elevenlabs' || typeof caches === 'undefined') return null;
  const own = `${LEGACY_PREFIX}${deck || '_'}`;
  const names = (await caches.keys()).filter((name) => name.startsWith(LEGACY_PREFIX));
  const ordered = names.includes(own) ? [own, ...names.filter((name) => name !== own)] : names;
  const request = new Request(entryUrl(text));
  for (const name of ordered) {
    const hit = await (await caches.open(name)).match(request, { ignoreSearch: true });
    if (hit) return { hit, own: name === own };
  }
  return null;
}

/* The server may answer with another voice than the one the app thought was active (Google's monthly limit moves it to
   ElevenLabs). Take the one that really answered, so the audio is filed under the right provider/version. */
function applyServedVoice(served: { provider?: VoiceProvider; version?: string }): boolean {
  if (!served.provider) return false;
  const changed = served.provider !== me.voiceProvider || (served.version !== undefined && served.version !== me.voiceVersion);
  if (changed) {
    me.voiceProvider = served.provider;
    if (served.version !== undefined) me.voiceVersion = served.version;
  }
  return changed;
}

type Lang = 'ja' | 'vi';

async function cachedSpeech(spoken: string, deck: string, save = true, lang: Lang = 'ja'): Promise<{ blob: Blob; source: VoiceSource; origin?: VoiceOrigin }> {
  const text = lang === 'vi' ? `vi:${spoken}` : spoken; // the name of the recording in every cache and in the voice files (the server's speechKey)
  if (!me.ready) await loadMe(); // which voice (and which cache) before anything is looked up
  if (me.voiceProvider === 'device') throw new Error('the phone voice is active'); // no server call, no cache
  // admin test option "no voice cache": no browser cache, no shipped file, no server cache or file; nothing is stored either
  if (skipCache()) {
    const served = await fetchSpeech(spoken, deck, false, true, lang);
    applyServedVoice(served);
    return { blob: served.blob, source: served.source };
  }
  const hasCaches = typeof caches !== 'undefined';
  const key = new Request(entryUrl(text, deck));
  const store = hasCaches ? await caches.open(cacheName(deck)).catch(() => null) : null;

  const own = await store?.match(key);
  if (own) return { blob: await own.blob(), source: 'browser', origin: originOf(own) };

  const legacy = await legacySpeech(text, deck);
  if (legacy) {
    const blob = await legacy.hit.blob();
    const origin = originOf(legacy.hit);
    await remember(store, key, blob, origin, voiceUrlOf(legacy.hit));
    return { blob, source: legacy.own ? 'browser' : 'browser-other', origin };
  }

  const other = await otherDeck(text);
  if (other) {
    const blob = await other.blob();
    const origin = originOf(other);
    await remember(store, key, blob, origin, voiceUrlOf(other));
    return { blob, source: 'browser-other', origin };
  }

  const file = await shippedFile(text, deck);
  if (file) {
    await remember(store, key, file.blob, 'file', file.url);
    return { blob: file.blob, source: 'file' };
  }

  const served = await fetchSpeech(spoken, deck, save, false, lang);
  // another voice may have answered (Google's limit): file it under that one, never under the one the app expected
  const moved = applyServedVoice(served);
  const target = moved && hasCaches ? await caches.open(cacheName(deck)).catch(() => null) : store;
  await remember(target, key, served.blob, served.source);
  return { blob: served.blob, source: served.source };
}

/* The sound device sleeps when nothing played for a while (and a Bluetooth one takes a moment to wake): the start of the first word is then
   swallowed. After a pause a quarter second of silence is played first, so the device is awake when the word begins. */
const IDLE_MS = 4000;
const WAKE_MS = 250;
let lastSoundAt = 0;
let silenceUrl = '';
function silence(): string {
  if (silenceUrl) return silenceUrl;
  const samples = 8000 * (WAKE_MS / 1000); // 8 kHz, 16 bit, mono
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string): void => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 16000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples * 2, true);
  silenceUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
  return silenceUrl;
}
function wakeOutput(): Promise<void> {
  if (Date.now() - lastSoundAt < IDLE_MS) return Promise.resolve();
  return new Promise((resolve) => {
    const quiet = new Audio(silence());
    const done = (): void => resolve();
    quiet.onended = done;
    quiet.onerror = done;
    setTimeout(done, WAKE_MS + 300); // never wait longer than this
    quiet.play().catch(done);
  });
}

function speakWithDevice(text: string, onEnd?: () => void, lang: Lang = 'ja', onNoVoice?: () => void): void {
  if (!('speechSynthesis' in window)) {
    if (lang === 'vi') onNoVoice?.();
    onEnd?.();
    return;
  }
  // Vietnamese without a Vietnamese voice: another language's would only make noise of it. A list of voices that is still empty says nothing, so it is tried then.
  if (lang === 'vi' && !deviceVoice('vi') && window.speechSynthesis.getVoices().length > 0) {
    onNoVoice?.();
    onEnd?.();
    return;
  }
  announce('device');
  window.speechSynthesis.cancel();
  const id = current;
  // Speaking in the same instant as cancel() makes some browsers (Chrome) swallow the start of the word: wait a moment.
  setTimeout(() => {
    if (id === current) speakNow(text, onEnd, lang);
  }, 80);
}

const VI_RATE = 0.8; // the device's Vietnamese voice: a little slower than normal (1); the server voices have their speed in the voice settings
let utterance: SpeechSynthesisUtterance | null = null; // kept here: Chrome may drop one nobody holds, and its end is then never told
function speakNow(text: string, onEnd?: () => void, lang: Lang = 'ja'): void {
  utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang === 'vi' ? 'vi-VN' : 'ja-JP';
  if (lang === 'vi') utterance.rate = VI_RATE;
  const voice = deviceVoice(lang);
  if (voice) utterance.voice = voice;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utterance);
}

const deviceVoice = (lang: Lang): SpeechSynthesisVoice | undefined => window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang));

/** Call it in a tap: iOS lets the device voice speak later on its own only after it was used once by a tap. It also makes the browser load its list of voices. */
export function unlockDeviceVoice(): void {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.getVoices();
  const quiet = new SpeechSynthesisUtterance(' ');
  quiet.volume = 0;
  window.speechSynthesis.speak(quiet);
}

/** `deck` is the name of the deck the word is studied in; without it the word is kept in a common cache. `save` false: the server
    plays the word without keeping a file of it (the browser's own cache still keeps it). */
export function speakJapanese(text: string, onEnd?: () => void, deck = '', save = true): void {
  speak(text, 'ja', deck, save, onEnd);
}

/** Reads a Vietnamese text with the voice of the settings, or the device's own when there is none. `onNoVoice`: the device has no Vietnamese voice
    either, so nothing is read (`onEnd` still follows). */
export function speakVietnamese(text: string, onEnd?: () => void, deck = '', save = true, onNoVoice?: () => void): void {
  speak(text, 'vi', deck, save, onEnd, onNoVoice);
}

function speak(text: string, lang: Lang, deck: string, save: boolean, onEnd?: () => void, onNoVoice?: () => void): void {
  const id = ++current;
  stopOutput();
  if (!text) {
    onEnd?.();
    return;
  }
  if (typeof Audio === 'undefined') {
    speakWithDevice(text, onEnd, lang, onNoVoice);
    return;
  }
  void cachedSpeech(text, deck, save, lang).then(
    ({ blob, source, origin }) => {
      if (id !== current) return; // stopped or replaced while the voice was loading
      announce(source, origin); // known as soon as the file is in hand (a failing player below then says "device" instead)
      audioUrl = URL.createObjectURL(blob);
      const player = new Audio(audioUrl);
      audio = player;
      player.preload = 'auto';
      player.onended = () => {
        lastSoundAt = Date.now();
        onEnd?.();
      };
      player.onerror = () => {
        release();
        if (id === current) speakWithDevice(text, onEnd, lang, onNoVoice);
      };
      void wakeOutput().then(() => {
        if (id !== current || audio !== player) return; // stopped or replaced while the device woke up
        lastSoundAt = Date.now();
        player.play().catch(() => {
          release();
          if (id === current) speakWithDevice(text, onEnd, lang, onNoVoice);
        });
      });
    },
    () => {
      if (id === current) speakWithDevice(text, onEnd, lang, onNoVoice); // no ElevenLabs voice available: device voice instead
    }
  );
}

/** Gets a word ready (into the browser's cache) without playing it, so it starts at once when its turn comes. */
export function prefetchSpeech(text: string, deck = '', save = true, lang: Lang = 'ja'): void {
  if (!text || typeof Audio === 'undefined') return;
  if (!me.ready) return; // wait for /api/voice: the phone voice must not fetch anything
  if (me.voiceProvider === 'device') return; // nothing is fetched for the phone's own voice
  if (skipCache()) return; // nothing is kept, so fetching ahead would only spend credits for a sound that is thrown away
  void cachedSpeech(text, deck, save, lang).catch(() => undefined);
}

function stopOutput(): void {
  release();
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

export function stopSpeaking(): void {
  current++;
  stopOutput();
}

/** Deletes every voice kept in this browser (all providers and versions). Used when the admin switches voice: the old recordings must not play again. */
export async function clearSpeechCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith('flashmobile-speech-')).map((name) => caches.delete(name)));
}
