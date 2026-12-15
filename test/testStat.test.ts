import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { api } from '../src/api';
import { TEST_STAT_DELAY_MS, testStatText, useTestStatLine } from '../src/lib/testStat';
import { settings } from '../src/settings';

const stat = (wordId: string, answered: number, correct: number, skipped = 0) => ({ wordId, taken: answered, answered, correct, skipped });

beforeEach(() => {
  settings.language = 'en';
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the "tested N times" line', () => {
  it('counts a skipped question apart from the wrong ones, and says nothing for a word never answered', () => {
    expect(testStatText(stat('a', 5, 2, 1))).toBe('Tested 5 times · 2 wrong · 1 skipped');
    expect(testStatText(stat('a', 3, 3))).toBe('Tested 3 times · 0 wrong');
    expect(testStatText({ ...stat('a', 0, 0), taken: 2 })).toBe('');
    expect(testStatText(null)).toBe('');
  });

  it('asks once per word, not for a word only passed over, and never shows the line of another word', async () => {
    const ask = vi.spyOn(api, 'wordTestStats').mockImplementation(async ([id]) => (id === 'c' ? [] : [stat(id!, 2, 1)]));
    const scope = effectScope();
    const id = ref<string | null>('a');
    const line = scope.run(() => useTestStatLine(() => id.value))!;
    id.value = 'b'; // the pointer moved on at once
    await nextTick();
    await vi.advanceTimersByTimeAsync(TEST_STAT_DELAY_MS);
    expect(ask.mock.calls).toEqual([[['b']]]);
    expect(line.value).toBe('Tested 2 times · 1 wrong');

    id.value = 'c';
    await nextTick();
    expect(line.value).toBe('');
    await vi.advanceTimersByTimeAsync(TEST_STAT_DELAY_MS);
    expect(line.value).toBe('');

    id.value = 'b'; // known already: shown at once, not asked again
    await nextTick();
    expect(line.value).toBe('Tested 2 times · 1 wrong');
    await vi.advanceTimersByTimeAsync(TEST_STAT_DELAY_MS);
    expect(ask).toHaveBeenCalledTimes(2);
    scope.stop();
  });

  it('stays out when the server cannot be reached, and asks again the next time', async () => {
    const ask = vi.spyOn(api, 'wordTestStats').mockRejectedValueOnce(new Error('offline')).mockResolvedValue([stat('a', 1, 0)]);
    const scope = effectScope();
    const id = ref<string | null>('a');
    const line = scope.run(() => useTestStatLine(() => id.value))!;
    await vi.advanceTimersByTimeAsync(TEST_STAT_DELAY_MS);
    expect(line.value).toBe('');
    id.value = null;
    await nextTick();
    id.value = 'a';
    await nextTick();
    await vi.advanceTimersByTimeAsync(TEST_STAT_DELAY_MS);
    expect(line.value).toBe('Tested 1 times · 1 wrong');
    expect(ask).toHaveBeenCalledTimes(2);
    scope.stop();
  });
});
