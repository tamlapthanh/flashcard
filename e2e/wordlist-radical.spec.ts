import { deckCard, expect, openSignedIn, smallDeck, test } from './fixtures';

/*
 * A word picked in the word list (the grid of squares of a deck) opens its details; the details also carry the word's kanji
 * by radical ("Chữ có bộ 金"), read from the dictionary only when a section is opened. A kana-only word has no section.
 */
test('a word picked in the word list shows its kanji by radical', async ({ page, request }) => {
  test.slow();

  const deck = await smallDeck(request, 'bob', 1);
  test.skip(!deck, 'needs a deck with at least one new/learning card');
  await openSignedIn(page, request, 'bob');
  await deckCard(page, deck!).locator('.deck-tile').click();
  await expect(page.locator('.rows.kgrid .ktile').first()).toBeVisible();

  // a square whose word holds a kanji (its text is the first child node; the label under it is the popup)
  const tiles = page.locator('.rows.kgrid .ktile');
  const count = await tiles.count();
  let index = -1;
  for (let i = 0; i < count && index < 0; i++) {
    const word = await tiles.nth(i).evaluate((el) => el.childNodes[0]?.textContent ?? '');
    if (/[㐀-鿿]/.test(word)) index = i;
  }
  test.skip(index < 0, 'no kanji word in this deck');

  // a touch screen: the first tap shows the word's label, the second one opens its details
  await tiles.nth(index).click();
  await tiles.nth(index).click();
  const popup = page.locator('.relpop');
  await expect(popup).toBeVisible();

  // Sino-Viet: one row per kanji of the word (sound and meaning), as on the card; the kanji opens its own popup over the details.
  const rows = popup.getByTestId('sino-viet').locator('.hvp');
  await expect(rows.first()).toBeVisible({ timeout: 15_000 });
  await expect(rows.first().locator('.hm')).toHaveText(/\S/);
  await rows.first().locator('button.k').click();
  const kanjiPopup = page.locator('.kp');
  await expect(kanjiPopup).toBeVisible({ timeout: 15_000 });
  await kanjiPopup.getByRole('button', { name: 'Close' }).click();
  await expect(kanjiPopup).toBeHidden();
  await expect(popup).toBeVisible();

  // The same popup carries the Hán Việt → On hint (when the word's kanji has both readings in the dictionary).
  const hint = popup.locator('.hvon');
  const hasHint = await hint.waitFor({ timeout: 15_000 }).then(() => true, () => false);
  test.skip(!hasHint, 'the word has no kanji with both readings in the dictionary');
  await expect(hint.locator('.hvon-hv')).toBeVisible();

  // The guide opens from the end of a row and closes without taking the word popup down with it.
  const guideBtn = popup.locator('.hvon-guidebtn').first();
  await expect(guideBtn).toBeVisible();
  await guideBtn.click();
  const guide = page.locator('.hvg');
  await expect(guide).toBeVisible();
  await expect(guide.locator('.hvg-onrow').first()).toBeVisible();
  await guide.getByRole('button', { name: /Learn all sound rules/i }).click();
  await expect(guide.locator('.hvg-rules')).toBeVisible();
  await guide.locator('.hvg-back').click();
  await expect(guide.locator('.hvg-onrow').first()).toBeVisible();
  await expect(guide.locator('.hvg-rules')).toHaveCount(0);
  await guide.getByRole('button', { name: 'Close' }).click();
  await expect(guide).toBeHidden();
  await expect(popup).toBeVisible();

  const section = popup.locator('.same .hint-toggle').first(); // "Kanji with the 金 radical": the radical itself is in the title; one section for each radical of the word
  await expect(section).toBeVisible({ timeout: 15_000 });
  await expect(section).toHaveAttribute('aria-expanded', 'false');
  await section.click();
  await expect(section).toHaveAttribute('aria-expanded', 'true');

  const chips = popup.locator('.sharegrid .kshare');
  await expect(chips.first()).toBeVisible({ timeout: 15_000 });
  expect(await chips.count()).toBeGreaterThan(0);

  // a character opens its own kanji in the small popup (the details stay open behind it)
  await chips.first().click();
  await expect(page.locator('.kp')).toBeVisible({ timeout: 15_000 });
});
