import type { APIRequestContext } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { apiLogin, apiPutSettings, expect, openSignedIn, resetSettings, smallDeck, test } from './fixtures';

/*
 * "Hard words" and the daily goal, against the real server. Answers go through the API; cleanup puts the words back to New
 * (a New word is never hard) and the settings back to nothing saved.
 */

async function apiCall<T = unknown>(request: APIRequestContext, token: string, method: 'GET' | 'POST', path: string, data?: unknown): Promise<T> {
  const res = await request.fetch(`${API_URL}${path}`, { method, headers: { authorization: `Bearer ${token}` }, data });
  expect(res.ok(), `${method} ${path} answered ${res.status()}`).toBeTruthy();
  return (await res.json()) as T;
}

const localDay = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function someWords(request: APIRequestContext, token: string, n: number): Promise<{ id: string; headword: string }[]> {
  const deck = await smallDeck(request, 'alice', n);
  expect(deck, 'a deck with enough words').toBeTruthy();
  const { cards } = await apiCall<{ cards: { id: string; headword: string }[] }>(request, token, 'GET', `/api/cards?deck=${encodeURIComponent(deck!.id)}&status=new`);
  return cards.slice(0, n);
}

test('a word forgotten again and again shows under "Hard words", which studies it, and in the statistics', async ({ page, request }) => {
  test.slow();
  const alice = await apiLogin(request, 'alice');
  const [word] = await someWords(request, alice, 1);
  try {
    // forgotten 6 times: the hardest word of all
    for (let i = 0; i < 6; i++) {
      await apiCall(request, alice, 'POST', '/api/progress', { wordId: word!.id, result: 'again', at: new Date(Date.now() - (6 - i) * 60_000).toISOString(), today: localDay() });
    }
    await openSignedIn(page, request, 'alice');
    const card = page.getByTestId('hard-card');
    await expect(card).toBeVisible();
    await expect(card).toContainText('Hard words');

    await card.locator('.deckhit').click();
    await expect(page.getByRole('button', { name: 'Learned', exact: true })).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('.wordbody')).toContainText(word!.headword);

    await page.goto('/#/stats');
    const list = page.getByTestId('stats-hard');
    await expect(list).toContainText(word!.headword);
    await expect(list).toContainText('missed 6');
    await page.getByTestId('stats-hard-study').click();
    await expect(page.getByRole('button', { name: 'Learned', exact: true })).toBeVisible({ timeout: 45_000 });
  } finally {
    await apiCall(request, alice, 'POST', '/api/progress', { wordId: word!.id, result: 'new', at: new Date().toISOString() }).catch(() => undefined);
  }
});

test('the daily goal (Settings) shows today\'s progress on the deck screen', async ({ page, request }) => {
  test.slow();
  const alice = await apiLogin(request, 'alice');
  const words = await someWords(request, alice, 2);
  const offset = -new Date().getTimezoneOffset();
  try {
    for (const w of words) await apiCall(request, alice, 'POST', '/api/progress', { wordId: w.id, result: 'learned', at: new Date().toISOString(), today: localDay() });
    const stats = await apiCall<{ today: string; days: { day: string; again: number; learned: number; skip: number }[] }>(request, alice, 'GET', `/api/stats?today=${localDay()}&offset=${offset}`);
    const today = stats.days.filter((d) => d.day === stats.today).reduce((n, d) => n + d.again + d.learned + d.skip, 0);
    expect(await apiPutSettings(request, 'alice', { dailyGoal: 100 })).toBe(200);

    await openSignedIn(page, request, 'alice');
    const bar = page.getByTestId('daily-goal-bar');
    await expect(bar).toContainText(`${today} / 100`);

    // change it in Settings: the deck screen follows
    await page.goto('/#/settings');
    await page.getByRole('button', { name: /Display/ }).click(); // the section starts folded
    await page.getByTestId('daily-goal').getByRole('button', { name: '20', exact: true }).click();
    await page.goto('/#/');
    await expect(bar).toContainText(`${today} / 20`);
  } finally {
    for (const w of words) await apiCall(request, alice, 'POST', '/api/progress', { wordId: w.id, result: 'new', at: new Date().toISOString() }).catch(() => undefined);
    await resetSettings(request, 'alice');
  }
});
