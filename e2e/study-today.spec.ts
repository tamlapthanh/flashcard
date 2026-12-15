import type { APIRequestContext } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { apiLogin, apiPutSettings, expect, openSignedIn, resetSettings, test } from './fixtures';

/*
 * "Study today" (SRS on, New words a day > 0), against the real server: the due words of every deck, then today's New words.
 * The New words started today are counted on the device, so the card shows one fewer after one is answered.
 * Cleanup: the answered word goes back to New and the settings back to nothing saved.
 */

interface Card {
  id: string;
  headword: string;
}

async function apiGet<T>(request: APIRequestContext, token: string, path: string): Promise<T> {
  const res = await request.fetch(`${API_URL}${path}`, { headers: { authorization: `Bearer ${token}` } });
  expect(res.ok(), `GET ${path} answered ${res.status()}`).toBeTruthy();
  return (await res.json()) as T;
}

const localDay = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test('"Study today" gives the due words, then the new words of the day, and counts the new words started', async ({ page, request }) => {
  test.slow();
  const alice = await apiLogin(request, 'alice');
  // what the run will hold: the server's own lists for today
  const today = await apiGet<{ total: number; cards: Card[]; fresh: Card[] }>(request, alice, `/api/srs/today?today=${localDay()}&new=5`);
  expect(today.fresh.length, 'enough New words').toBe(5);
  const first = today.cards[0] ?? today.fresh[0]!;
  try {
    expect(await apiPutSettings(request, 'alice', { srsEnabled: true, newPerDay: 5 })).toBe(200);
    await openSignedIn(page, request, 'alice');

    const card = page.getByTestId('review-card');
    await expect(card).toBeVisible();
    await expect(card).toContainText('Study today');
    await expect(page.getByTestId('today-new')).toContainText('5 new');

    await card.locator('.deckhit').click();
    await expect(page.getByRole('button', { name: 'Learned', exact: true })).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('.counter')).toContainText(`1 / ${today.cards.length + 5}`);
    await expect(page.locator('.wordbody')).toContainText(first.headword);

    await page.getByRole('button', { name: 'Learned', exact: true }).click();
    await expect(page.locator('.counter')).toContainText(`2 / ${today.cards.length + 5}`);

    // back on the deck screen: a New word answered today is one fewer to give (a due word changes nothing)
    await page.goto('/#/');
    await expect(page.getByTestId('today-new')).toContainText(today.cards.length ? '5 new' : '4 new');
  } finally {
    await request
      .fetch(`${API_URL}/api/progress`, { method: 'POST', headers: { authorization: `Bearer ${alice}` }, data: { wordId: first.id, result: 'new', at: new Date().toISOString() } })
      .catch(() => undefined);
    await resetSettings(request, 'alice');
  }
});

test('with New words a day off, the card is "Review today" again and shows only when something is due', async ({ page, request }) => {
  test.slow();
  const alice = await apiLogin(request, 'alice');
  const today = await apiGet<{ total: number }>(request, alice, `/api/srs/today?today=${localDay()}`);
  try {
    expect(await apiPutSettings(request, 'alice', { srsEnabled: true, newPerDay: 0 })).toBe(200);
    await openSignedIn(page, request, 'alice');
    await expect(page.locator('.deck').first()).toBeVisible();
    if (today.total > 0) await expect(page.getByTestId('review-card')).toContainText('Review today');
    else await expect(page.getByTestId('review-card')).toHaveCount(0);
    await expect(page.getByTestId('today-new')).toHaveCount(0);
  } finally {
    await resetSettings(request, 'alice');
  }
});
