/*
 * The strokes this person often writes wrong, per kanji, learned from the handwriting practice (components/StrokePractice.vue) and kept
 * on this device only, one list per signed-in user. A stroke refused in a writing counts once, however many tries it took; written right
 * at the first try and without help it goes down by one. From OFTEN misses on, the practice warns when that stroke is next and the
 * kanji is listed in Statistics.
 */
import { computed, ref, watch } from 'vue';
import { auth } from '../auth';

export type MissReason = 'direction' | 'shape' | 'position' | 'short' | 'long' | 'order';
export const MISS_REASONS: MissReason[] = ['direction', 'shape', 'position', 'short', 'long', 'order'];
export interface StrokeMiss {
  n: number; // misses not yet made good
  reason: MissReason; // why the last one was refused
  at: string; // when (ISO time)
}
type Misses = Record<string, Record<string, StrokeMiss>>; // kanji -> stroke (0 = the first) -> miss

export const OFTEN = 2;
const MOST = 4; // a stroke missed many times does not need more clean writings than this to be forgotten
const key = (): string => `flashmobile.strokeMisses.${auth.user}`;

/** What was saved, without anything that is not a miss (a damaged or hand-edited copy). */
export function cleanMisses(raw: unknown): Misses {
  const out: Misses = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [literal, strokes] of Object.entries(raw)) {
    if (!strokes || typeof strokes !== 'object') continue;
    for (const [index, value] of Object.entries(strokes as Record<string, unknown>)) {
      const m = value as Partial<StrokeMiss> | null;
      if (!/^\d+$/.test(index) || !m || !Number.isInteger(m.n) || m.n! < 1 || !MISS_REASONS.includes(m.reason as MissReason)) continue;
      (out[literal] ??= {})[index] = { n: Math.min(MOST, m.n!), reason: m.reason as MissReason, at: typeof m.at === 'string' ? m.at : '' };
    }
  }
  return out;
}

function read(): Misses {
  try {
    return cleanMisses(JSON.parse(localStorage.getItem(key()) ?? '{}'));
  } catch {
    return {};
  }
}

const misses = ref<Misses>(read());

function write(next: Misses): void {
  misses.value = next;
  try {
    localStorage.setItem(key(), JSON.stringify(next));
  } catch {
    /* storage full or unavailable: remembered until the app is closed */
  }
}

/** The stroke was refused at least once in this writing. */
export function strokeMissed(literal: string, index: number, reason: MissReason): void {
  const all = read(); // another tab may have written since
  const was = all[literal]?.[index];
  write({ ...all, [literal]: { ...all[literal], [index]: { n: Math.min(MOST, (was?.n ?? 0) + 1), reason, at: new Date().toISOString() } } });
}

/** The stroke was right at the first try, from memory. */
export function strokeRight(literal: string, index: number): void {
  const all = read();
  const was = all[literal]?.[index];
  if (!was) return;
  const { [index]: _gone, ...others } = all[literal]!;
  const strokes = was.n > 1 ? { ...others, [index]: { ...was, n: was.n - 1 } } : others;
  const { [literal]: _kanji, ...rest } = all;
  write(Object.keys(strokes).length ? { ...rest, [literal]: strokes } : rest);
}

/** Why this stroke is often refused, or null when it is not one of the often missed ones. */
export function oftenMissed(literal: string, index: number): MissReason | null {
  const m = misses.value[literal]?.[index];
  return m && m.n >= OFTEN ? m.reason : null;
}

/** The kanji with strokes often missed, the most missed first (the latest first among equals). */
export const missedKanji = computed(() =>
  Object.entries(misses.value)
    .map(([literal, strokes]) => ({
      literal,
      strokes: Object.entries(strokes)
        .filter(([, m]) => m.n >= OFTEN)
        .map(([index, m]) => ({ index: Number(index), ...m }))
        .sort((a, b) => a.index - b.index)
    }))
    .filter((k) => k.strokes.length > 0)
    .sort((a, b) => {
      const total = (k: typeof a): number => k.strokes.reduce((n, s) => n + s.n, 0);
      const last = (k: typeof a): string => k.strokes.reduce((at, s) => (s.at > at ? s.at : at), '');
      return total(b) - total(a) || (last(a) < last(b) ? 1 : -1);
    })
);

watch(() => auth.user, () => (misses.value = read()), { flush: 'sync' }); // somebody else signed in: their own list
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => (e.key === key() || e.key === null) && (misses.value = read()));
