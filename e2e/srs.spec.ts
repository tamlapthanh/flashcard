import type { APIRequestContext } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { apiDecks, apiLogin, apiPutSettings, deckCard, expect, openSignedIn, resetSettings, smallDeck, test } from './fixtures';

/*
 * Spaced repetition, against the real server. A word is reviewed with a past local day through the API (so it is due now),
 * then the deck screen shows it as due and the study run starts with it. The setting is turned on through the API too.
 * Cleanup: the word goes back to New and the settings back to nothing saved, so the shared in-memory server is as before.
 */

interface Card {
  id: string;
  headword: string;
  progress: { status: string };
}

async function apiCall<T = unknown>(request: APIRequestContext, token: string, method: 'GET' | 'POST' | 'PUT', path: string, data?: unknown): Promise<T> {
  const res = await request.fetch(`${API_URL}${path}`, { method, headers: { authorization: `Bearer ${token}` }, data });
  expect(res.ok(), `${method} ${path} answered ${res.status()}`).toBeTruthy();
  return (await res.json()) as T;
}

test('a word due today comes first, and its deck says how many are due', async ({ page, request }) => {
  test.slow(); // a study run on the Vite dev server, after the API setup

  const alice = await apiLogin(request, 'alice');
  const deck = await smallDeck(request, 'alice', 6);
  expect(deck, 'a deck with enough words').toBeTruthy();
  const found = await apiCall<{ cards: Card[] }>(
    request,
    alice,
    'GET',
    `/api/cards?deck=${encodeURIComponent(deck!.id)}&status=new,learning,learned,skipped`
  );
  const word = found.cards[0]!;
  const setupAt = '2026-12-02T01:00:00.000Z';

  try {
    // learned on 2020-01-01: its review was due on 2020-01-02, so it is due now
    await apiCall(request, alice, 'POST', '/api/progress', { wordId: word.id, result: 'learned', at: setupAt, today: '2020-01-01' });
    expect(await apiPutSettings(request, 'alice', { srsEnabled: true })).toBe(200);

    await openSignedIn(page, request, 'alice');
    const card = deckCard(page, deck!);
    await expect(card).toBeVisible();
    await expect(card.locator('.stn.due')).toContainText('1'); // only this word was reviewed with a past day

    // the run starts on the due word, although the default status filter leaves "learned" out
    await card.click();
    await expect(page.getByRole('button', { name: 'Learned', exact: true })).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('.wordbody')).toContainText(word.headword);
  } finally {
    await apiCall(request, alice, 'POST', '/api/progress', { wordId: word.id, result: 'new', at: new Date().toISOString(), today: undefined }).catch(() => undefined);
    await resetSettings(request, 'alice');
  }
});

test('"Review today" studies the due words of every deck in one run, earliest due first', async ({ page, request }) => {
  test.slow();

  const alice = await apiLogin(request, 'alice');
  // two decks when there are two (the run then mixes decks), otherwise two words of one deck
  const decks = (await apiDecks(request, 'alice')).filter((d) => d.total >= 2).sort((a, b) => a.total - b.total).slice(0, 2);
  expect(decks.length, 'a deck with words').toBeGreaterThan(0);
  const cardsOf = async (deckId: string) =>
    (await apiCall<{ cards: Card[] }>(request, alice, 'GET', `/api/cards?deck=${encodeURIComponent(deckId)}&status=new,learning,learned,skipped`)).cards;
  const first = (await cardsOf(decks[0]!.id))[0]!;
  const second = decks[1] ? (await cardsOf(decks[1].id))[0]! : (await cardsOf(decks[0]!.id))[1]!;
  const words = [first, second];

  try {
    // the second word was learned earlier, so its review is due first
    await apiCall(request, alice, 'POST', '/api/progress', { wordId: second.id, result: 'learned', at: '2026-12-02T01:00:00.000Z', today: '2020-01-01' });
    await apiCall(request, alice, 'POST', '/api/progress', { wordId: first.id, result: 'learned', at: '2026-12-02T01:00:01.000Z', today: '2020-01-05' });
    expect(await apiPutSettings(request, 'alice', { srsEnabled: true, newPerDay: 0 })).toBe(200);

    await openSignedIn(page, request, 'alice');
    const review = page.locator('.deck.review');
    await expect(review).toBeVisible();
    await expect(review).toContainText('Review today');
    await expect(review.locator('.stn.due')).toContainText('2 due');

    await review.locator('.deckhit').click();
    await expect(page.getByRole('button', { name: 'Learned', exact: true })).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('.wordbody')).toContainText(second.headword);
    await expect(page.locator('.counter')).toContainText('1 / 2');
    if (decks[1]) await expect(page.locator('.act-test')).toHaveCount(0); // a run over two decks has no Test button

    // both learned again today: due later, so the card is gone from the deck screen
    await page.getByRole('button', { name: 'Learned', exact: true }).click();
    await expect(page.locator('.wordbody')).toContainText(first.headword);
    await page.getByRole('button', { name: 'Learned', exact: true }).click();
    await expect(page.getByRole('button', { name: /Back to decks/i })).toBeVisible();
    await page.getByRole('button', { name: /Back to decks/i }).click();
    await expect(page.locator('.deck').first()).toBeVisible();
    await expect(page.locator('.deck.review')).toHaveCount(0);
  } finally {
    for (const w of words) await apiCall(request, alice, 'POST', '/api/progress', { wordId: w.id, result: 'new', at: new Date().toISOString() }).catch(() => undefined);
    await resetSettings(request, 'alice');
  }
});
