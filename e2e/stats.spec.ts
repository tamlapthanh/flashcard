import type { APIRequestContext } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { apiLogin, apiPutSettings, expect, openSignedIn, resetSettings, smallDeck, test } from './fixtures';

/*
 * The Statistics screen, against the real server: two answers through the API, then the menu > Statistics shows them in
 * today's numbers, the streak, today's square of the activity grid and the review forecast. Other specs answer as alice too
 * (the log of the shared server cannot be cleared), so the numbers are compared with what the server said before.
 */

interface Stats {
  today: string;
  days: { day: string; again: number; learned: number; skip: number }[];
  streak: { current: number; best: number };
}

async function apiCall<T = unknown>(request: APIRequestContext, token: string, method: 'GET' | 'POST', path: string, data?: unknown): Promise<T> {
  const res = await request.fetch(`${API_URL}${path}`, { method, headers: { authorization: `Bearer ${token}` }, data });
  expect(res.ok(), `${method} ${path} answered ${res.status()}`).toBeTruthy();
  return (await res.json()) as T;
}

const localDay = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test('the statistics screen shows today\'s answers, the streak, the activity and the reviews coming up', async ({ page, request }) => {
  test.slow();
  const alice = await apiLogin(request, 'alice');
  const deck = await smallDeck(request, 'alice', 2);
  expect(deck, 'a deck with words').toBeTruthy();
  const { cards } = await apiCall<{ cards: { id: string }[] }>(request, alice, 'GET', `/api/cards?deck=${encodeURIComponent(deck!.id)}&status=new,learning`);
  const words = cards.slice(0, 2);
  const offset = -new Date().getTimezoneOffset();
  const statsNow = () => apiCall<Stats>(request, alice, 'GET', `/api/stats?today=${localDay()}&offset=${offset}`);
  const todayCards = (s: Stats) => s.days.filter((d) => d.day === s.today).reduce((n, d) => n + d.again + d.learned + d.skip, 0);

  try {
    const before = todayCards(await statsNow());
    const now = new Date().toISOString();
    await apiCall(request, alice, 'POST', '/api/progress', { wordId: words[0]!.id, result: 'learned', at: now, today: localDay() });
    await apiCall(request, alice, 'POST', '/api/progress', { wordId: words[1]!.id, result: 'again', at: now, today: localDay() });
    const after = await statsNow();
    expect(todayCards(after)).toBe(before + 2);
    expect(after.streak.current).toBeGreaterThanOrEqual(1);
    expect(await apiPutSettings(request, 'alice', { srsEnabled: true })).toBe(200);

    await openSignedIn(page, request, 'alice');
    await page.getByRole('button', { name: 'Open the menu' }).click();
    await page.getByTestId('nav-stats').click();
    await expect(page).toHaveURL(/#\/stats$/);

    await expect(page.getByTestId('stats-today')).toContainText(String(before + 2));
    await expect(page.getByTestId('stats-streak')).toContainText(String(after.streak.current));
    await expect(page.locator('.week .cell.today')).not.toHaveClass(/\bl0\b/); // today's square is coloured
    // both words come back tomorrow (Learned: 1 day, Again: 1 day), so tomorrow's bar counts at least 2
    const tomorrow = page.getByTestId('stats-forecast').locator('.barcol').nth(1);
    expect(Number(await tomorrow.locator('.bnum').textContent())).toBeGreaterThanOrEqual(2);
  } finally {
    for (const w of words) await apiCall(request, alice, 'POST', '/api/progress', { wordId: w.id, result: 'new', at: new Date().toISOString() }).catch(() => undefined);
    await resetSettings(request, 'alice');
  }
});

test('an admin sees the statistics of another user in a sheet (Users screen, Everybody tab); a regular user cannot', async ({ page, request }) => {
  test.slow();
  const bob = await apiLogin(request, 'bob');
  const deck = await smallDeck(request, 'bob', 1);
  expect(deck, 'a deck bob may study').toBeTruthy();
  const { cards } = await apiCall<{ cards: { id: string }[] }>(request, bob, 'GET', `/api/cards?deck=${encodeURIComponent(deck!.id)}&status=new,learning`);
  const word = cards[0]!;
  const offset = -new Date().getTimezoneOffset();

  try {
    await apiCall(request, bob, 'POST', '/api/progress', { wordId: word.id, result: 'learned', at: new Date().toISOString(), today: localDay() });
    const own = await apiCall<Stats>(request, bob, 'GET', `/api/stats?today=${localDay()}&offset=${offset}`);
    const bobToday = own.days.filter((d) => d.day === own.today).reduce((n, d) => n + d.again + d.learned + d.skip, 0);
    // bob may not read alice's numbers, nor the overview
    const refused = await request.fetch(`${API_URL}/api/stats?user=alice`, { headers: { authorization: `Bearer ${bob}` } });
    expect(refused.status()).toBe(403);
    expect((await request.fetch(`${API_URL}/api/stats/users`, { headers: { authorization: `Bearer ${bob}` } })).status()).toBe(403);

    await openSignedIn(page, request, 'alice'); // the e2e admin
    await page.getByRole('button', { name: 'Open the menu' }).click();
    await page.getByTestId('nav-users').click();
    // the Users screen: the chart button opens a sheet from the bottom, the list stays
    await page.getByTestId('user-stats-bob').click();
    const sheet = page.getByTestId('stats-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('bob');
    await expect(sheet.getByTestId('stats-today')).toContainText(String(bobToday));
    await expect(page).toHaveURL(/#\/users$/);
    await page.getByTestId('stats-sheet-close').click();
    await expect(sheet).toHaveCount(0);

    // the Statistics screen: "Everybody" lists bob; his line opens the same sheet
    await page.getByRole('button', { name: 'Open the menu' }).click();
    await page.getByTestId('nav-stats').click();
    await page.getByTestId('stats-tab-all').click();
    const line = page.getByTestId('overview-row-bob');
    await expect(line).toBeVisible();
    await expect(line).toContainText('Today'); // studied today
    await line.click();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('stats-today')).toContainText(String(bobToday));
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
  } finally {
    await apiCall(request, bob, 'POST', '/api/progress', { wordId: word.id, result: 'new', at: new Date().toISOString() }).catch(() => undefined);
  }
});
