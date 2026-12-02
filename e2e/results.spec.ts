import type { APIRequestContext } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { apiLogin, expect, openSignedIn, smallDeck, test } from './fixtures';

/*
 * The admin results screens, against the real server: a paper made by the admin (alice), one attempt by alice and one by
 * bob, then the three views of /tests/results (by test, by person, the matrix) and one attempt opened in full.
 *
 * The data is made through the API: the admin screens read every attempt of every user, which the app alone cannot build
 * quickly (two logins, two attempts, a handful of answers). Cleanup deletes both attempts and the paper, so the shared
 * in-memory e2e server is as before for the other specs.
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
  const res = await request.fetch(`${API_URL}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
    data
  });
  expect(res.ok(), `${method} ${path} answered ${res.status()}`).toBeTruthy();
  return (await res.json()) as T;
}

/* Deletes quietly: a cleanup failure must not hide the assertion that failed before it. */
async function apiDelete(request: APIRequestContext, token: string, path: string): Promise<void> {
  try {
    await request.delete(`${API_URL}${path}`, { headers: { authorization: `Bearer ${token}` } });
  } catch {
    /* the test already reported what mattered */
  }
}

test.describe('results: the admin sees every test and every person', () => {
  test('by test, by person, the matrix, and one attempt in full', async ({ page, request }) => {
    test.slow(); // two attempts over the API, then two screens over the Vite dev server

    const alice = await apiLogin(request, 'alice');
    const bob = await apiLogin(request, 'bob');
    const deck = await smallDeck(request, 'alice', 8);
    expect(deck, 'a deck with enough words for four questions').toBeTruthy();

    // four words of that deck, used as the one right answer and the four options of every question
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
    const paperId = `e2e-results-${stamp}`;
    const title = `E2E results ${stamp}`;
    const aliceRun = `${paperId}-al`;
    const bobRun = `${paperId}-bo`;

    try {
      await apiCall(request, alice, 'POST', '/api/papers', {
        paperId,
        title,
        sources: [{ deckId: deck!.id, tags: [] }],
        mode: 'meaning',
        questions
      });

      // alice: one right, one wrong, one skipped, one left undone
      await apiCall(request, alice, 'POST', `/api/papers/${paperId}/start`, { sessionId: aliceRun });
      await apiCall(request, alice, 'PUT', `/api/tests/${aliceRun}/answers/0`, { pickedId: words[0].id });
      await apiCall(request, alice, 'PUT', `/api/tests/${aliceRun}/answers/1`, { pickedId: words[2].id });
      await apiCall(request, alice, 'PUT', `/api/tests/${aliceRun}/answers/2`, { pickedId: null });
      await apiCall(request, alice, 'POST', `/api/tests/${aliceRun}/finish`, {});

      // bob: three right, the last one wrong
      await apiCall(request, bob, 'POST', `/api/papers/${paperId}/start`, { sessionId: bobRun });
      for (let n = 0; n < 3; n++) await apiCall(request, bob, 'PUT', `/api/tests/${bobRun}/answers/${n}`, { pickedId: words[n].id });
      await apiCall(request, bob, 'PUT', `/api/tests/${bobRun}/answers/3`, { pickedId: words[1].id });
      await apiCall(request, bob, 'POST', `/api/tests/${bobRun}/finish`, {});

      await openSignedIn(page, request, 'alice');

      /* ---- all tests: the paper and its figures ---- */
      await page.goto('/#/tests/results');
      await expect(page.locator('.ttl')).toHaveText('Results · all tests');
      await expect(page.locator('.tr').filter({ hasText: title })).toBeVisible();
      await expect(page.locator('.tile.t-people .n')).toHaveText('2');
      const row = page.locator('.tr').filter({ hasText: title });
      await expect(row).toContainText('2'); // attempts
      await expect(row).toContainText('50%'); // (1 + 3) / (2 × 4)

      /* ---- one test: people and questions ---- */
      await row.click();
      await expect(page.locator('.paper-card.head')).toContainText(title);
      await expect(page.locator('.row.person')).toHaveCount(2);

      // alice's attempt in full: what she got wrong and what she picked
      const aliceCard = page.locator('.row.person').filter({ hasText: 'alice' });
      await aliceCard.getByRole('button', { name: /Every attempt/ }).click();
      await aliceCard.locator('.attempt').first().click();
      await expect(page.locator('.sheet')).toBeVisible();
      await expect(page.locator('.sheet .arow')).toHaveCount(4);
      await expect(page.locator('.sheet .arow.ok')).toHaveCount(1);
      await expect(page.locator('.sheet .arow.bad')).toHaveCount(2); // one wrong, one skipped
      await expect(page.locator('.sheet .arow.todo')).toHaveCount(1); // never reached
      await expect(page.locator('.sheet .arow.bad').filter({ hasText: 'picked' })).toHaveCount(2);
      await expect(page.locator('.sheet .arow.bad').filter({ hasText: 'No answer' })).toHaveCount(1);
      await page.getByRole('button', { name: 'Close' }).click();

      // every question, one box per word, tinted by how often it was answered right
      await page.getByRole('button', { name: /Questions \(4\)/ }).click();
      await expect(page.locator('.qlist .qrow')).toHaveCount(4);
      await expect(page.locator('.qlist .qrow.q-good')).toHaveCount(1); // 2/2
      await expect(page.locator('.qlist .qrow.q-mid')).toHaveCount(2); // 1/2, one of them skipped by alice
      await expect(page.locator('.qlist .qrow.q-low')).toHaveCount(1); // 0/1, bob only
      await expect(page.locator('.qlist .qrow').filter({ hasText: 'skipped 1' })).toHaveCount(1);

      /* ---- by person: one row each, opening into their attempts ---- */
      await page.goto('/#/tests/results');
      await page.getByRole('button', { name: 'By person' }).click();
      await expect(page.locator('.tr.ppl')).toHaveCount(2);
      const aliceRow = page.locator('.tr.ppl').filter({ hasText: 'alice' });
      await expect(aliceRow).toContainText('1/4');
      await aliceRow.click();
      await expect(aliceRow).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator('.ppl-detail .ppl-attempt')).toHaveCount(1);
      await page.locator('.ppl-detail .ppl-attempt').first().click(); // opens the results of that test
      await expect(page.locator('.paper-card.head')).toContainText(title);

      /* ---- the matrix: one row per person, one column per test ---- */
      await page.goto('/#/tests/results');
      await page.getByRole('button', { name: 'Matrix' }).click();
      const matrix = page.locator('.mx tbody tr');
      await expect(matrix).toHaveCount(2);
      await expect(matrix.filter({ hasText: 'bob' })).toContainText('3/4'); // best score, 75%
      await expect(matrix.filter({ hasText: 'alice' })).toContainText('1/4');
    } finally {
      await apiDelete(request, alice, `/api/tests/${aliceRun}`);
      await apiDelete(request, bob, `/api/tests/${bobRun}`);
      await apiDelete(request, alice, `/api/papers/${paperId}`);
    }
  });

  test('a regular user is told the results are for the admin only', async ({ page, request }) => {
    await openSignedIn(page, request, 'bob');
    await page.goto('/#/tests/results');
    await expect(page.getByText('Only an admin can see the results.')).toBeVisible();
  });
});
