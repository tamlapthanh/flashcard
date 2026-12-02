import type { APIRequestContext } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { apiLogin, apiPutSettings, deckCard, expect, openSignedIn, resetSettings, smallDeck, test } from './fixtures';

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
    await expect(page.getByRole('button', { name: 'Learned' })).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('.wordbody')).toContainText(word.headword);
  } finally {
    await apiCall(request, alice, 'POST', '/api/progress', { wordId: word.id, result: 'new', at: new Date().toISOString(), today: undefined }).catch(() => undefined);
    await resetSettings(request, 'alice');
  }
});
