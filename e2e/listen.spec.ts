import type { Page } from '@playwright/test';
import { meaningLabel } from '../src/lib/quiz';
import type { LightCard } from '../src/types';
import { apiDeck, apiPutSettings, deckCard, escapeRegex, expect, openSignedIn, resetSettings, richestDeck, startStudy, test } from './fixtures';

/*
 * Studying by ear (views/ListenView.vue): the Listen button of the study screen turns the run into "hear the word, pick its meaning".
 * A right pick is Learned on the server, "I do not know" is Again; the flip-cards button goes back to the same run. With the setting
 * on, a deck opens straight on the listening screen. Cleanup: settings back to nothing saved.
 */

/** The word being asked: the first of the run, as this device saved it (the listening screen does not show it before the answer). */
async function askedCard(page: Page): Promise<LightCard> {
  let found: LightCard | null = null;
  await expect
    .poll(async () => {
      found = await page.evaluate(() => {
        const run = JSON.parse(localStorage.getItem('flashmobile.run.alice') ?? 'null') as { queue: string[]; cards: LightCard[] } | null;
        return run?.cards.find((c) => c.id === run.queue[0]) ?? null;
      });
      return found !== null;
    })
    .toBe(true);
  return found!;
}

test('the Listen button studies the run by ear: a right pick is Learned, "I do not know" is Again', async ({ page, request }) => {
  test.slow();
  const deck = await richestDeck(request, 'alice');
  test.skip(!deck || deck.counts.new + deck.counts.learning < 3, 'too few words to study in the local data');
  await resetSettings(request, 'alice');
  try {
    await openSignedIn(page, request, 'alice');
    await startStudy(page, deck!);
    await page.getByTestId('study-listen').click();
    await expect(page.getByTestId('listen-page')).toBeVisible();
    const options = page.getByTestId('listen-option');
    await expect(options.first()).toBeVisible({ timeout: 15_000 });
    expect(await options.count()).toBeGreaterThanOrEqual(3);

    // the right meaning
    const card = await askedCard(page);
    const learnedBefore = (await apiDeck(request, 'alice', deck!.id)).counts.learned;
    await options.filter({ has: page.locator('.otext', { hasText: new RegExp(`^${escapeRegex(meaningLabel(card))}$`) }) }).click();
    const feedback = page.getByTestId('listen-feedback');
    await expect(feedback).toContainText('Correct');
    await expect(feedback).toContainText(card.headword);
    await expect(feedback).toContainText('Counted as Learned');
    await page.getByTestId('listen-next').click();
    await expect.poll(async () => (await apiDeck(request, 'alice', deck!.id)).counts.learned, { timeout: 15_000 }).toBe(learnedBefore + 1);

    // "I do not know": the answer is shown and the word counts as Again
    await expect(feedback).toHaveCount(0);
    await page.getByTestId('listen-dont-know').click();
    await expect(feedback).toContainText('The answer');
    await expect(feedback).toContainText('Counted as Again');
    await expect(options.locator('.mark')).toHaveCount(1); // only the right answer is marked
    await page.getByTestId('listen-next').click();

    // back to flip cards: the same run goes on
    await page.getByTestId('listen-to-cards').click();
    await expect(page.getByRole('button', { name: 'Learned' })).toBeVisible();
    await expect(page.getByTestId('listen-page')).toHaveCount(0);
  } finally {
    await resetSettings(request, 'alice');
  }
});

test('with "Study by ear" on, a deck opens on the listening screen', async ({ page, request }) => {
  test.slow();
  const deck = await richestDeck(request, 'alice');
  test.skip(!deck || deck.counts.new + deck.counts.learning < 3, 'too few words to study in the local data');
  await apiPutSettings(request, 'alice', { studyListen: true });
  try {
    await openSignedIn(page, request, 'alice');
    await deckCard(page, deck!).click();
    await expect(page.getByTestId('listen-page')).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId('listen-option').first()).toBeVisible({ timeout: 15_000 });
  } finally {
    await resetSettings(request, 'alice');
  }
});
