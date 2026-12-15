/*
 * "Tested 5 times · 2 wrong · 1 skipped": how often the word being looked at was asked in finished tests. Shown in the Details of the
 * study card and in the word popup of the word lists. Read from the server when the word is opened; each place keeps what it read while
 * it is on screen (a test is taken on a screen of its own, so coming back reads again). Offline the line stays out.
 */
import { computed, onScopeDispose, ref, watch } from 'vue';
import { api } from '../api';
import { t } from '../i18n';
import type { WordTestStat } from '../types';

/** With a mouse the popup follows the pointer over the word list: a word only passed over is not asked about. */
export const TEST_STAT_DELAY_MS = 250;

/** The line for a word, '' when it was never answered in a finished test. A skipped question is not counted as wrong. */
export function testStatText(stat: WordTestStat | null): string {
  if (!stat || stat.answered === 0) return '';
  const wrong = Math.max(0, stat.answered - stat.correct - stat.skipped);
  return t('detail.testLine', { n: stat.answered, wrong }) + (stat.skipped ? ` · ${t('detail.testSkipped', { n: stat.skipped })}` : '');
}

/** `wordId`: the word being looked at, or null when there is none. */
export function useTestStatLine(wordId: () => string | null | undefined) {
  const known = new Map<string, WordTestStat | null>();
  const stat = ref<WordTestStat | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let current: string | null = null;

  async function read(id: string): Promise<void> {
    try {
      const [found] = await api.wordTestStats([id]);
      known.set(id, found ?? null);
      if (current === id) stat.value = found ?? null;
    } catch {
      /* offline or the server is asleep: the line stays out */
    }
  }
  watch(
    wordId,
    (id) => {
      clearTimeout(timer);
      current = id ?? null;
      stat.value = id ? (known.get(id) ?? null) : null;
      if (id && !known.has(id)) timer = setTimeout(() => void read(id), TEST_STAT_DELAY_MS);
    },
    { immediate: true }
  );
  onScopeDispose(() => {
    clearTimeout(timer);
    current = null;
  });
  return computed(() => testStatText(stat.value));
}
