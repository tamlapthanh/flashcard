import { expect, openSignedIn, richestDeck, startStudy, test } from './fixtures';

/*
 * The kanji sheet lists the other kanji with the same radical. The list is read when the folded section is opened
 * (GET /api/kanji/same-radical) and every character opens its own kanji. The dictionary is only read, never written.
 */
test('a kanji sheet lists the other kanji sharing its radical', async ({ page, request }) => {
  test.slow(); // browsing cards until one has a kanji row, then the sheet

  const deck = await richestDeck(request, 'alice');
  test.skip(!deck || deck.counts.new + deck.counts.learning === 0, 'no new/learning cards in the local data');
  await openSignedIn(page, request, 'alice');
  await startStudy(page, deck!);

  const rows = page.locator('.hvp');
  let found = false;
  for (let i = 0; i < 20 && !found; i++) {
    await page.keyboard.press('ArrowUp'); // Details
    found = await rows.first().waitFor({ timeout: 1500 }).then(() => true, () => false);
    if (!found) await page.keyboard.press('ArrowRight'); // next card
  }
  test.skip(!found, 'no card with kanji in the first 20 cards of the local data');

  await rows.first().locator('button.k').click(); // the kanji itself opens the stroke-order sheet
  const sheet = page.locator('.kanji');
  await expect(sheet).toBeVisible();

  const toggle = sheet.locator('.same .hint-toggle'); // "Kanji with the 糸 radical": the radical itself is in the title
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  // The list arrives from the server: at least one other character (the real dictionary has hundreds for common radicals).
  const chips = sheet.locator('.sharegrid .kshare');
  await expect(chips.first()).toBeVisible({ timeout: 15_000 });
  expect(await chips.count()).toBeGreaterThan(0);

  // Tapping one opens that kanji in the small popup (KanjiPopup, whose card is .kp; the main sheet is .sheet).
  await chips.first().click();
  await expect(page.locator('.kp')).toBeVisible();
});
