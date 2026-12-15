import type { APIRequestContext, Page } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { meaningLabel } from '../src/lib/quiz';
import type { LightCard } from '../src/types';
import { apiDeck, apiDecks, apiLogin, apiPutSettings, apiSettings, deckCard, escapeRegex, expect, openSignedIn, resetSettings, richestDeck, startStudy, test } from './fixtures';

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
    await expect(page.getByRole('button', { name: 'Learned', exact: true })).toBeVisible();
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

test('the switch on top changes the question: hear -> word, meaning -> word; the choice is kept and synced', async ({ page, request }) => {
  test.slow();
  const deck = (await apiDecks(request, 'alice')).find((d) => /JLPT/.test(d.name) && d.counts.new > 3) ?? (await richestDeck(request, 'alice')); // words, not single kanji
  test.skip(!deck || deck.counts.new < 3, 'too few words to study in the local data');
  await apiPutSettings(request, 'alice', { studyListen: true });
  const option = (word: string) => page.getByTestId('listen-option').filter({ has: page.locator('.otext', { hasText: new RegExp(`^${escapeRegex(word)}$`) }) });
  try {
    await openSignedIn(page, request, 'alice');
    await deckCard(page, deck!).click();
    await expect(page.getByTestId('listen-option').first()).toBeVisible({ timeout: 45_000 });
    const ask = page.getByTestId('listen-ask');
    expect(await ask.evaluate((el) => [...el.children].every((b) => b.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1 && b.scrollWidth <= b.clientWidth))).toBe(true); // all three fit a phone

    // the same word, asked the other way at once
    const card = await askedCard(page);
    await ask.getByRole('button', { name: 'Hear → word' }).click();
    await expect(option(card.headword)).toHaveCount(1);
    await ask.getByRole('button', { name: 'Meaning → word' }).click();
    await expect(page.getByTestId('listen-meaning')).toHaveText(meaningLabel(card));
    await expect(page.getByTestId('listen-play')).toHaveCount(0);
    await option(card.headword).click();
    await expect(page.getByTestId('listen-feedback')).toContainText('Counted as Learned');

    // changed while the answer shows: the answer stays, the next word is asked the new way
    await ask.getByRole('button', { name: 'Hear → meaning' }).click();
    await expect(page.getByTestId('listen-feedback')).toBeVisible();
    await page.getByTestId('listen-next').click();
    await expect.poll(async () => (await askedCard(page)).id).not.toBe(card.id); // the run is saved a moment after the screen moves on
    const next = await askedCard(page);
    await expect(option(meaningLabel(next))).toHaveCount(1);

    await ask.getByRole('button', { name: 'Meaning → word' }).click();
    await expect.poll(async () => (await apiSettings(request, 'alice')).settings?.listenAsk, { timeout: 10_000 }).toBe('recall');
    await page.reload();
    await expect(page.getByTestId('listen-meaning')).toBeVisible({ timeout: 45_000 });
  } finally {
    await resetSettings(request, 'alice');
  }
});

/* The two short runs of the deck screen, by ear. Both may hold a single word, so the wrong meanings must come from the words' decks. */
async function grade(request: APIRequestContext, wordId: string, result: 'again' | 'learned' | 'new', at: string, today?: string): Promise<void> {
  const token = await apiLogin(request, 'alice');
  const res = await request.post(`${API_URL}/api/progress`, { headers: { authorization: `Bearer ${token}` }, data: { wordId, result, at, today } });
  expect(res.ok(), `grading ${wordId} answered ${res.status()}`).toBeTruthy();
}

async function newWords(request: APIRequestContext, deckId: string): Promise<LightCard[]> {
  const token = await apiLogin(request, 'alice');
  const res = await request.get(`${API_URL}/api/cards?deck=${encodeURIComponent(deckId)}&status=new`, { headers: { authorization: `Bearer ${token}` } });
  return ((await res.json()) as { cards: LightCard[] }).cards;
}

const rightOption = (page: Page, card: LightCard) => page.getByTestId('listen-option').filter({ has: page.locator('.otext', { hasText: new RegExp(`^${escapeRegex(meaningLabel(card))}$`) }) });

test('"Review today" by ear: the due words of two decks, earliest due first; a right pick moves the review on', async ({ page, request }) => {
  test.slow();
  const decks = (await apiDecks(request, 'alice')).filter((d) => d.counts.new > 0).sort((a, b) => a.total - b.total).slice(0, 2);
  test.skip(decks.length < 2, 'needs two decks with new words');
  const later = (await newWords(request, decks[0]!.id))[0]!;
  const earlier = (await newWords(request, decks[1]!.id)).find((w) => w.id !== later.id)!;
  try {
    await grade(request, earlier.id, 'learned', '2026-12-02T01:00:00.000Z', '2020-01-01');
    await grade(request, later.id, 'learned', '2026-12-02T01:00:01.000Z', '2020-01-05');
    expect(await apiPutSettings(request, 'alice', { srsEnabled: true, newPerDay: 0, studyListen: true })).toBe(200);
    await openSignedIn(page, request, 'alice');
    await page.locator('.deck.review .deckhit').click();

    for (const word of [earlier, later]) {
      await expect(rightOption(page, word)).toBeVisible({ timeout: 45_000 });
      await expect(page.getByTestId('listen-option')).toHaveCount(4); // only two words in the run: the others come from the decks
      await rightOption(page, word).click();
      await expect(page.getByTestId('listen-feedback')).toContainText(word.headword);
      await expect(page.getByTestId('listen-feedback')).toContainText('Counted as Learned');
      await page.getByTestId('listen-next').click();
    }

    // the end of the run is the usual screen, and nothing is due any more
    await page.getByRole('button', { name: /Back to decks/i }).click();
    await expect(page.locator('.deck').first()).toBeVisible();
    await expect(page.locator('.deck.review')).toHaveCount(0);
  } finally {
    for (const w of [later, earlier]) await grade(request, w.id, 'new', new Date().toISOString()).catch(() => undefined);
    await resetSettings(request, 'alice');
  }
});

test('"Hard words" by ear: one word is enough, even while its deck is still loading; "I do not know" brings it back', async ({ page, request }) => {
  test.slow();
  const deck = await richestDeck(request, 'alice');
  test.skip(!deck, 'no deck to study');
  const word = (await newWords(request, deck!.id))[0]!;
  try {
    for (let i = 0; i < 6; i++) await grade(request, word.id, 'again', new Date(Date.now() - (6 - i) * 60_000).toISOString());
    await apiPutSettings(request, 'alice', { studyListen: true });
    await openSignedIn(page, request, 'alice');
    await expect(page.getByTestId('hard-card')).toBeVisible();
    // a slow server: the words of the deck (the wrong meanings) arrive late
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/cards?**', async (route) => {
      await held;
      await route.continue();
    });
    await page.getByTestId('hard-card').locator('.deckhit').click();
    await expect(page.getByTestId('listen-page')).toBeVisible({ timeout: 45_000 });
    const asked = await askedCard(page);
    const alone = await page.evaluate(() => (JSON.parse(localStorage.getItem('flashmobile.run.alice')!) as { cards: unknown[] }).cards.length === 1);
    if (alone) await expect(page.getByTestId('listen-loading')).toBeVisible(); // not "too few words"
    await expect(page.getByTestId('listen-few')).toHaveCount(0);
    release();
    expect(asked.id).toBe(word.id); // the word missed most comes first
    await expect(rightOption(page, word)).toBeVisible({ timeout: 45_000 });

    await page.getByTestId('listen-dont-know').click();
    await expect(page.getByTestId('listen-feedback')).toContainText(word.headword);
    await page.getByTestId('listen-next').click();
    if (alone) {
      // the only word: asked again at once, and a right answer ends the run
      await expect(page.getByTestId('listen-feedback')).toHaveCount(0);
      await rightOption(page, word).click();
      await expect(page.getByTestId('listen-feedback')).toContainText('Counted as Learned');
      await page.getByTestId('listen-next').click();
      await expect(page.getByRole('button', { name: /Back to decks/i })).toBeVisible();
    }
  } finally {
    await grade(request, word.id, 'new', new Date().toISOString()).catch(() => undefined);
    await resetSettings(request, 'alice');
  }
});
