import type { APIRequestContext } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { apiLogin, expect, openSignedIn, smallDeck, test } from './fixtures';

/*
 * "Mixed-up words", against the real server: a finished test where one word was taken for another puts the two on the Statistics
 * screen; the practice asks about both, each time with the other on offer, and shows the word picked by mistake next to the right one.
 */
async function apiCall<T = unknown>(request: APIRequestContext, token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, data?: unknown): Promise<T> {
  const res = await request.fetch(`${API_URL}${path}`, { method, headers: { authorization: `Bearer ${token}` }, data });
  expect(res.ok(), `${method} ${path} answered ${res.status()}`).toBeTruthy();
  return (await res.json()) as T;
}
interface Word {
  id: string;
  headword: string;
  meaning: string;
  lang: string;
}

test('two words mixed up in a test are listed and practised against each other', async ({ page, request }) => {
  test.slow();
  const alice = await apiLogin(request, 'alice');
  const deck = await smallDeck(request, 'alice', 8);
  expect(deck, 'a deck with enough words').toBeTruthy();
  const { cards } = await apiCall<{ cards: Word[] }>(request, alice, 'GET', `/api/cards?deck=${encodeURIComponent(deck!.id)}`);
  // words whose meanings cannot be taken for one another (the practice leaves out a pair that means the same)
  const words: Word[] = [];
  for (const c of cards) if (words.every((w) => w.headword !== c.headword && !w.meaning.includes(c.meaning) && !c.meaning.includes(w.meaning))) words.push(c);
  const [a, b, c] = words as [Word, Word, Word];
  const before = new Set((await apiCall<{ sessions: { sessionId: string }[] }>(request, alice, 'GET', '/api/tests?limit=100')).sessions.map((s) => s.sessionId));
  const id = `mixup-${Date.now()}`;
  try {
    const at = (s: number): string => new Date(Date.now() - 60_000 + s * 1000).toISOString();
    await apiCall(request, alice, 'POST', '/api/tests', { sessionId: id, at: at(0), deckId: deck!.id, tags: [], mode: 'meaning', questions: [{ wordId: a.id, kind: 'meaning', options: [a.id, b.id, c.id] }] });
    await apiCall(request, alice, 'PUT', `/api/tests/${id}/answers/0`, { pickedId: b.id, at: at(1) });
    await apiCall(request, alice, 'POST', `/api/tests/${id}/finish`, { at: at(2) });

    await openSignedIn(page, request, 'alice');
    await page.goto('/#/stats');
    const card = page.getByTestId('stats-mixups');
    const row = card.locator('.pairline').filter({ has: page.getByText(a.headword, { exact: true }) }).filter({ has: page.getByText(b.headword, { exact: true }) });
    await expect(row).toContainText('1× · Meaning');
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'test-results/mixups-stats.png' });

    await page.getByTestId('stats-mixups-practice').click();
    await expect(page).toHaveURL(/#\/test$/);
    // until the question about one of the two comes up, skip the pairs other tests left behind
    const word = page.locator('.qword');
    for (let i = 0; i < 20; i++) {
      await expect(page.locator('.opt').first()).toBeVisible();
      const shown = (await word.count()) ? (await word.textContent())!.trim() : '';
      if (shown === a.headword || shown === b.headword) break;
      await page.getByRole('button', { name: 'Skip' }).click();
      await page.locator('.feedback .v-btn').last().click();
    }
    const asked = (await word.textContent())!.trim() === a.headword ? a : b;
    const other = asked === a ? b : a;
    const first = other.meaning.split('\n')[0]!.trim().slice(0, 40);
    await page.locator('.opt').filter({ hasText: first }).first().click();
    await expect(page.locator('.feedback')).toContainText(asked.headword);
    await expect(page.getByTestId('test-picked')).toContainText(other.headword);
    await page.screenshot({ path: 'test-results/mixups-feedback.png' });
  } finally {
    const { sessions } = await apiCall<{ sessions: { sessionId: string }[] }>(request, alice, 'GET', '/api/tests?limit=100');
    for (const s of sessions) if (!before.has(s.sessionId)) await apiCall(request, alice, 'DELETE', `/api/tests/${s.sessionId}`);
  }
});
