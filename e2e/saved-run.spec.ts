import { API_URL } from '../playwright.config';
import { apiLogin, expect, openSignedIn, smallDeck, startStudy, test } from './fixtures';

/*
 * The study run saved on the device (so a reload brings it back) must never show to the wrong person:
 * - another user signing in on the same page (no reload) sees their own run, not the previous user's;
 * - a run whose deck the admin has taken away since is dropped when the study screen opens again.
 */

test('signing in as another user does not show the previous user\'s study run', async ({ page, request }) => {
  test.slow();
  const deck = await smallDeck(request, 'alice', 2);
  expect(deck).toBeTruthy();
  await openSignedIn(page, request, 'alice');
  await startStudy(page, deck!);
  const word = (await page.locator('.wordbody').textContent())?.trim() ?? '';
  expect(word).not.toBe('');

  // sign out and sign in as bob on the same page
  await page.getByRole('button', { name: 'Open the menu' }).click();
  await page.getByText('Sign out').click();
  await page.getByLabel('Username').fill('bob');
  await page.getByLabel('Password', { exact: true }).fill('pw2');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByLabel('Username')).toHaveCount(0);

  await page.goto('/#/study');
  await expect(page.getByRole('button', { name: 'Learned', exact: true })).toHaveCount(0); // no run of alice's
  await expect(page.getByRole('button', { name: 'Back to the word you were studying' })).toHaveCount(0);
});

test('a saved run of a deck taken away is dropped when the study screen opens again', async ({ page, request }) => {
  test.slow();
  const admin = await apiLogin(request, 'alice');
  const deck = await smallDeck(request, 'bob', 2);
  expect(deck).toBeTruthy();
  const setBob = (decks: string[] | null) =>
    request.put(`${API_URL}/api/access/bob`, { headers: { authorization: `Bearer ${admin}` }, data: { decks, features: {}, voices: [] } });

  try {
    await openSignedIn(page, request, 'bob');
    await startStudy(page, deck!);

    expect((await setBob([])).ok()).toBeTruthy(); // the e2e server has no default decks: bob now has none
    await page.reload();
    await expect(page.getByRole('button', { name: 'Learned', exact: true })).toHaveCount(0);
    await expect(page.locator('.wordbody')).toHaveCount(0);
  } finally {
    await setBob(null); // every deck again, as the other specs expect
  }
});
