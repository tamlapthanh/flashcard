import type { APIRequestContext } from '@playwright/test';
import { API_URL } from '../playwright.config';
import type { LightCard } from '../src/types';
import { apiLogin, deckCard, expect, openDetails, openSignedIn, smallDeck, startStudy, test } from './fixtures';

/*
 * "Tested 3 times · 1 wrong · 1 skipped" (lib/testStat.ts): in the Details of a study card and in the word popup of a deck's word list.
 * The finished tests are made through the API and deleted at the end, so the shared server is as before for the other specs.
 */
async function call(request: APIRequestContext, token: string, method: string, path: string, data?: unknown): Promise<unknown> {
  const res = await request.fetch(`${API_URL}${path}`, { method, headers: { authorization: `Bearer ${token}` }, data });
  expect(res.ok(), `${method} ${path} answered ${res.status()}`).toBeTruthy();
  return res.json();
}

test('a tested word says how often it was tested and how it went, on its card and in the word list', async ({ page, request }) => {
  test.slow();
  const deck = await smallDeck(request, 'bob', 4);
  test.skip(!deck, 'needs a deck with four words to study');
  const token = await apiLogin(request, 'bob');
  const sessionId = `e2e-stat-${Date.now()}`;
  try {
    await openSignedIn(page, request, 'bob');
    await startStudy(page, deck!);
    const run = await page.evaluate(() => JSON.parse(localStorage.getItem('flashmobile.run.bob') ?? 'null') as { queue: string[]; cards: LightCard[] });
    const word = run.cards.find((c) => c.id === run.queue[0])!;
    const others = run.cards.filter((c) => c.id !== word.id).slice(0, 3).map((c) => c.id);
    const options = [word.id, ...others];
    // the word three times (right, wrong, skipped) in one finished test
    await call(request, token, 'POST', '/api/tests', { sessionId, at: new Date().toISOString(), deckId: deck!.id, tags: [], mode: 'meaning', questions: [0, 1, 2].map(() => ({ wordId: word.id, kind: 'meaning', options })) });
    for (const [n, pickedId] of [word.id, others[0], null].entries()) await call(request, token, 'PUT', `/api/tests/${sessionId}/answers/${n}`, { pickedId });

    // an unfinished test does not count
    const stats = async () => ((await call(request, token, 'GET', `/api/tests/word-stats?ids=${word.id}`)) as { stats: unknown[] }).stats.length;
    expect(await stats()).toBe(0);
    await call(request, token, 'POST', `/api/tests/${sessionId}/finish`, {});

    await openDetails(page);
    await expect(page.locator('.detail').getByTestId('test-stat')).toContainText('Tested 3 times · 1 wrong · 1 skipped');

    await page.goto('/');
    await deckCard(page, deck!).locator('.deck-tile').click();
    const tiles = page.locator('.rows.kgrid .ktile');
    await expect(tiles.first()).toBeVisible();
    const index = await tiles.evaluateAll((els, w) => els.findIndex((el) => el.childNodes[0]?.textContent?.trim() === w), word.headword);
    expect(index).toBeGreaterThanOrEqual(0);
    await tiles.nth(index).click(); // a touch screen: the first tap shows the label, the second opens the details
    await tiles.nth(index).click();
    await expect(page.locator('.relpop').getByTestId('test-stat')).toContainText('Tested 3 times · 1 wrong · 1 skipped');
  } finally {
    await request.delete(`${API_URL}/api/tests/${sessionId}`, { headers: { authorization: `Bearer ${token}` } });
  }
});
