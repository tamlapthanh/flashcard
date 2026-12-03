import type { APIRequestContext } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { apiLogin, expect, openSignedIn, smallDeck, test } from './fixtures';

/*
 * Deleting a paper (a test an admin made) deletes everything made from it: every attempt of every user, with the answers,
 * not only the paper. Someone taking it is not pushed out mid-test, but a refresh shows nothing of it any more: the test
 * cannot be continued and the paper is gone from the Tests screen.
 */
interface Card {
  id: string;
  headword: string;
  meaning: string;
}

async function apiCall<T = unknown>(
  request: APIRequestContext,
  token: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  data?: unknown
): Promise<T> {
  const res = await request.fetch(`${API_URL}${path}`, { method, headers: { authorization: `Bearer ${token}` }, data });
  expect(res.ok(), `${method} ${path} answered ${res.status()}`).toBeTruthy();
  return (await res.json()) as T;
}

async function apiDelete(request: APIRequestContext, token: string, path: string): Promise<void> {
  try {
    await request.delete(`${API_URL}${path}`, { headers: { authorization: `Bearer ${token}` } });
  } catch {
    /* the test already reported what mattered */
  }
}

test('deleting a paper takes every attempt of it, and a refresh shows none of it', async ({ page, request }) => {
  test.slow(); // a paper and an attempt over the API, then the test screen over the Vite dev server

  const alice = await apiLogin(request, 'alice');
  const bob = await apiLogin(request, 'bob');
  const deck = await smallDeck(request, 'alice', 8);
  expect(deck, 'a deck with at least four words').toBeTruthy();
  const found = await apiCall<{ cards: Card[] }>(
    request,
    alice,
    'GET',
    `/api/cards?deck=${encodeURIComponent(deck!.id)}&status=new,learning,learned,skipped`
  );
  expect(found.cards.length).toBeGreaterThanOrEqual(4);
  const words = found.cards.slice(0, 4);
  const options = words.map((w) => w.id);
  const questions = words.map((w) => ({ wordId: w.id, kind: 'meaning' as const, options }));

  const stamp = Date.now();
  const paperId = `e2e-del-${stamp}`;
  const title = `E2E delete ${stamp}`;
  const bobRun = `${paperId}-bo`;

  try {
    await apiCall(request, alice, 'POST', '/api/papers', {
      paperId,
      title,
      sources: [{ deckId: deck!.id, tags: [] }],
      mode: 'meaning',
      questions
    });
    await apiCall(request, bob, 'POST', `/api/papers/${paperId}/start`, { sessionId: bobRun });

    // bob starts the attempt from the Tests screen and is on the question
    await openSignedIn(page, request, 'bob');
    await page.goto('/#/tests');
    const card = page.locator('.paperrow').filter({ hasText: title });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(/#\/test$/);
    await expect(page.locator('.qcard')).toBeVisible({ timeout: 20_000 });

    // the admin deletes the paper while bob is taking it
    await apiCall(request, alice, 'DELETE', `/api/papers/${paperId}`);

    // bob refreshes: the test is gone (there is no test to come back to), and so are the paper and its attempt
    await page.reload();
    await expect(page).toHaveURL(/#\/$/);
    await page.goto('/#/tests');
    await expect(page.getByText(title)).toHaveCount(0);
    const { sessions } = await apiCall<{ sessions: { sessionId: string }[] }>(request, bob, 'GET', '/api/tests');
    expect(sessions.some((s) => s.sessionId === bobRun)).toBe(false);
    const { papers } = await apiCall<{ papers: { paperId: string }[] }>(request, bob, 'GET', '/api/papers');
    expect(papers.some((p) => p.paperId === paperId)).toBe(false);
  } finally {
    await apiDelete(request, alice, `/api/papers/${paperId}`);
    await apiDelete(request, bob, `/api/tests/${bobRun}`);
  }
});
