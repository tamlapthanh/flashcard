import { API_URL } from '../playwright.config';
import { apiLogin, expect, openSignedIn, resetSettings, test } from './fixtures';

/*
 * The card that suggests turning on spaced repetition (SRS is off by default). "Turn on" switches the setting (synced to the
 * server) and the "Study today" card takes its place; "Later" hides it on this device. Cleanup: settings back to nothing saved.
 */

test('"Turn on" switches SRS on for the user, and "Study today" shows instead', async ({ page, request }) => {
  test.slow();
  await resetSettings(request, 'alice');
  const alice = await apiLogin(request, 'alice');
  try {
    await openSignedIn(page, request, 'alice');
    const prompt = page.getByTestId('srs-prompt');
    await expect(prompt).toBeVisible();
    await expect(prompt).toContainText('Review on a schedule');
    await expect(prompt).toContainText('10 new words'); // the default New words a day
    await expect(page.getByTestId('review-card')).toHaveCount(0); // SRS off: no review card yet

    await page.getByTestId('srs-prompt-on').click();
    await expect(prompt).toHaveCount(0);
    await expect(page.getByTestId('review-card')).toContainText('Study today');

    // the setting reached the server (pushed about a second after the change)
    await expect
      .poll(async () => {
        const res = await request.fetch(`${API_URL}/api/settings`, { headers: { authorization: `Bearer ${alice}` } });
        return ((await res.json()) as { settings: { srsEnabled?: boolean } | null }).settings?.srsEnabled;
      })
      .toBe(true);
  } finally {
    await resetSettings(request, 'alice');
  }
});

test('"Later" hides the card on this device, also after a reload', async ({ page, request }) => {
  await resetSettings(request, 'alice');
  await openSignedIn(page, request, 'alice');
  const prompt = page.getByTestId('srs-prompt');
  await expect(prompt).toBeVisible();
  await page.getByTestId('srs-prompt-later').click();
  await expect(prompt).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.deck').first()).toBeVisible();
  await expect(prompt).toHaveCount(0);
});
