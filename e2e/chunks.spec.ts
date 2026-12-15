import type { Page } from '@playwright/test';
import { expect, openSignedIn, test } from './fixtures';

/*
 * Screens loaded on demand (lib/chunkReload.ts): when a screen's file is gone (an open page of an old build after a deploy),
 * the app reloads once to the new build at that screen. If the file is still missing it stops there with an error and a
 * Retry button, never an empty page or a loop of reloads.
 */

/** Refuse the file of the Statistics screen `times` times; `restore` lets it through from then on. */
async function breakStats(page: Page, times: number): Promise<{ restore: () => void }> {
  let left = times;
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (!pathname.endsWith('/views/StatsView.vue') || left <= 0) return route.fallback();
    left--;
    return route.abort();
  });
  return { restore: () => (left = 0) };
}

function countLoads(page: Page): () => number {
  let loads = 0;
  page.on('load', () => loads++);
  return () => loads;
}

const flag = (page: Page) => page.evaluate(() => sessionStorage.getItem('flashmobile.chunkReload'));
const openStats = (page: Page) => page.evaluate(() => void (window.location.hash = '/stats'));

async function expectStats(page: Page): Promise<void> {
  await expect(page.getByTestId('stats-today')).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/#\/stats$/);
  await expect(page.getByTestId('screen-load-error')).toHaveCount(0);
  expect(await flag(page)).toBeNull();
}

test('a missing screen file: the app reloads once and opens the screen', async ({ page, request }) => {
  test.slow();
  await openSignedIn(page, request, 'alice');
  await breakStats(page, 1);
  const loads = countLoads(page);
  await openStats(page);
  await expectStats(page);
  expect(loads()).toBe(1);
});

test('a file that stays missing: an error instead of an empty page, no loop; another screen keeps the flag; Retry opens it', async ({ page, request }) => {
  test.slow();
  await openSignedIn(page, request, 'alice');
  const stats = await breakStats(page, Infinity);
  const loads = countLoads(page);
  const error = page.getByTestId('screen-load-error');
  await openStats(page);
  await expect(error).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3000); // time for a loop to show itself
  expect(loads()).toBe(1);

  // the menu still works; a screen that opens does not clear the flag of the one that failed
  await page.getByRole('button', { name: 'Open the menu' }).click();
  await page.locator('.v-navigation-drawer').getByText('Decks', { exact: true }).click();
  await expect(error).toHaveCount(0);
  await expect(page).toHaveURL(/#\/$/);
  expect(await flag(page)).toBe('/stats');

  // asked again from a working screen: the error, not a dead click
  await openStats(page);
  await expect(error).toBeVisible({ timeout: 30_000 });
  expect(loads()).toBe(1);

  stats.restore();
  await page.getByTestId('screen-load-retry').click();
  await expectStats(page);
});

test('back online: the screen that failed is tried again by itself', async ({ page, request }) => {
  test.slow();
  await openSignedIn(page, request, 'alice');
  const stats = await breakStats(page, Infinity);
  await openStats(page);
  await expect(page.getByTestId('screen-load-error')).toBeVisible({ timeout: 30_000 });
  stats.restore();
  await page.evaluate(() => void window.dispatchEvent(new Event('online')));
  await expectStats(page);
});
