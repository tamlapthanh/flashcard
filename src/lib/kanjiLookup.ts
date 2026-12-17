/*
 * One place that loads kanji records for the hint. api.kanji already caches on this device; this adds a
 * memory cache and an in-flight map so the study card, the word popup and the test feedback never ask
 * the same characters twice at the same time.
 */
import { api } from '../api';
import type { KanjiInfo } from '../types';
import { hanCharsOf } from './hanvietOn';

const cache = new Map<string, KanjiInfo[]>();
const inflight = new Map<string, Promise<KanjiInfo[]>>();

export function loadKanji(chars: string): Promise<KanjiInfo[]> {
  const key = hanCharsOf(chars);
  if (!key) return Promise.resolve([]);

  const saved = cache.get(key);
  if (saved) return Promise.resolve(saved);

  const pending = inflight.get(key);
  if (pending) return pending;

  const request = api.kanji(key).then(
    (records) => {
      cache.set(key, records);
      inflight.delete(key);
      return records;
    },
    (error: unknown) => {
      inflight.delete(key);
      throw error;
    }
  );
  inflight.set(key, request);
  return request;
}

/** What a kanji means, shown beside its Sino-Vietnamese sound: Vietnamese first, English when there is none. */
export function kanjiMeaning(k: KanjiInfo): string {
  const list = k.MeaningsVi.length ? k.MeaningsVi : k.MeaningsEn;
  return list.slice(0, 2).join('; ');
}

/** Used by the unit tests; the app never needs it. */
export function clearKanjiCache(): void {
  cache.clear();
  inflight.clear();
}
