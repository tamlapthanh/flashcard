import { apiDecks, counter, deckCard, edgeLabelsInside, expect, gridIsSquare, openDetails, openSignedIn, richestDeck, startStudy, test, type DeckInfo } from './fixtures';
import type { Page } from '@playwright/test';

/* Desktop only (project "desktop-chromium": a real mouse, hover, a wide window). The phone project skips this file. */
let deck: DeckInfo;

test.beforeEach(async ({ page, request }) => {
  const richest = await richestDeck(request, 'alice');
  test.skip(!richest || richest.counts.new + richest.counts.learning === 0, 'no new/learning cards in the local data');
  deck = richest!;
  await openSignedIn(page, request, 'alice');
});

/** Browses until the details of a card list at least `min` kanji (each is a button.k in a .hvp row); leaves the details open. */
async function findCardWithKanji(page: Page, min: number): Promise<number> {
  for (let i = 0; i < 40; i++) {
    await openDetails(page); // details
    const found = await page
      .locator('.hvp button.k')
      .first()
      .waitFor({ timeout: 1200 })
      .then(() => true, () => false);
    if (found && (await page.locator('.hvp button.k').count()) >= min) return page.locator('.hvp button.k').count();
    await page.keyboard.press('ArrowRight'); // closes the details and moves on
  }
  return 0;
}

test.describe('mouse hover on the buttons', () => {
  test('a main (green) button turns light green and sinks (dark ink keeps the label readable)', async ({ page }) => {
    await startStudy(page, deck);
    const learned = page.getByRole('button', { name: 'Learned', exact: true });
    await learned.hover();
    await expect(learned).toHaveCSS('background-color', 'rgb(155, 227, 95)');
    await expect(learned).toHaveCSS('color', 'rgb(28, 46, 29)'); // #1C2E1D: AA dark ink on the light green (white would be 2.5:1)
    await page.mouse.move(5, 400);
    await expect(learned).not.toHaveCSS('background-color', 'rgb(155, 227, 95)');
  });

  test('the round buttons inside the card turn pale mint', async ({ page }) => {
    await startStudy(page, deck);
    const eye = page.locator('.eye4:not(.speak)'); // the speaker button is an .eye4 too
    await eye.hover();
    await expect(eye).toHaveCSS('background-color', 'rgb(212, 245, 194)');
  });
});

test.describe('mouse drag on the card', () => {
  test.beforeEach(async ({ page }) => {
    await startStudy(page, deck);
  });

  const centerOf = async (page: Page): Promise<{ x: number; y: number }> => {
    const box = (await page.locator('.wordbody').boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  test('a horizontal drag over the front changes the word instead of selecting its text', async ({ page }) => {
    const before = (await counter(page).innerText()).trim();
    const total = Number(/\/\s*(\d+)/.exec(before)![1]);
    test.skip(total < 2, 'needs two words in the run');
    const body = page.locator('.wordbody');
    expect(await body.evaluate((el) => getComputedStyle(el).userSelect)).toBe('none');
    const at = await centerOf(page);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x - 200, at.y, { steps: 8 }); // left = next
    await page.mouse.up();
    await expect(counter(page)).toHaveText(new RegExp(`^\\s*2\\s*/\\s*${total}\\s*$`));
    expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('');
  });

  test('a short drag is not a tap: it neither browses nor opens the Details', async ({ page }) => {
    const before = (await counter(page).innerText()).trim();
    const at = await centerOf(page);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x - 24, at.y, { steps: 4 });
    await page.mouse.up();
    await expect(counter(page)).toHaveText(before);
    await expect(page.locator('.flipper')).not.toHaveClass(/\bback\b/);
  });

  test('dragging over text on the Details selects it and does not change the word', async ({ page }) => {
    const text = page.locator('.detail .bm').first();
    let box: { x: number; y: number; width: number; height: number } | null = null;
    for (let i = 0; i < 20 && !box; i++) {
      await openDetails(page); // open the Details of this card
      box = await text.waitFor({ timeout: 1200 }).then(() => text.boundingBox(), () => null);
      if (!box) await page.keyboard.press('ArrowRight'); // next card; the Details stay open for the next one that has them
    }
    test.skip(!box, 'no card with Details in the first 20 cards');
    if (!box) return;
    await expect(page.locator('.flipper')).toHaveClass(/\bback\b/);
    expect(await text.evaluate((el) => getComputedStyle(el).userSelect)).toBe('text');
    const before = (await counter(page).innerText()).trim();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + 4, y);
    await page.mouse.down();
    await page.mouse.move(box.x + 4 + 220, y, { steps: 10 }); // >70px: would browse without the selection guard
    await page.mouse.up();
    await expect(counter(page)).toHaveText(before);
    expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).not.toBe('');
    await expect(page.locator('.flipper')).toHaveClass(/\bback\b/); // the drag did not also close the Details
  });
});

test.describe('word list on a wide window', () => {
  test.beforeEach(async ({ page }) => {
    await startStudy(page, deck);
  });

  /* The word list is a grid of squares (.ktile in .rows.kgrid), one per word. */
  const open = async (page: Page): Promise<void> => {
    await counter(page).click();
    await expect(page.locator('.rows.kgrid .ktile').first()).toBeVisible();
  };

  test('at every window width the squares stay square, of one size, and fill the width of the list', async ({ page }) => {
    await open(page);
    const grid = page.locator('.rows.kgrid');
    for (const width of [1000, 1250, 1700, 2300]) {
      await page.setViewportSize({ width, height: 900 });
      await gridIsSquare(page);
      // one row of squares (and the 1px gaps) spans the inner width of the list: no empty band on the right
      const { inner, used } = await grid.evaluate((el) => {
        const cs = getComputedStyle(el);
        const cols = Number(cs.getPropertyValue('--kcols'));
        const size = (el.querySelector('.ktile') as HTMLElement).getBoundingClientRect().width;
        return { inner: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), used: cols * size + (cols - 1) };
      });
      expect(Math.abs(inner - used)).toBeLessThan(2); // the square size is rounded down to 0.01px
    }
  });

  test('the label shown on hover at the left or right edge is not cut off', async ({ page }) => {
    await open(page);
    await edgeLabelsInside(page, (tile) => tile.hover());
  });

  test('auto play starts at the word that was clicked, although the mouse has left it', async ({ page }) => {
    await open(page);
    const tiles = page.locator('.ktile');
    const id = await tiles.nth(2).getAttribute('data-wid');
    await tiles.nth(2).click();
    await page.mouse.move(5, 5, { steps: 5 }); // away from the square: its popup closes
    await page.locator('.autobtn').click();
    await expect(page.locator('.ktile.show')).toHaveAttribute('data-wid', id!);
  });

  test('a click on a square marks it as the one looked at last (another background)', async ({ page }) => {
    await open(page);
    const tiles = page.locator('.ktile');
    test.skip((await tiles.count()) < 2, 'needs two words');
    await tiles.nth(1).click();
    await expect(tiles.nth(1)).toHaveClass(/\bseen\b/);
    await expect(tiles.nth(0)).not.toHaveClass(/\bseen\b/);
  });

  test('the deck name and "N cards" are on the top line; the magnifier shows the search box and the options gear', async ({ page }) => {
    await open(page);
    const sheet = await page.locator('.sheet').boundingBox();
    const head = page.locator('.deckhead');
    await expect(head.locator('.dname')).toHaveText(deck.name);
    await expect(head.locator('.dcount').first()).toHaveText(/^\d+ cards$/);
    const box = await head.boundingBox();
    expect(box!.y - sheet!.y).toBeLessThan(20); // level with the grip and the magnifier
    const search = page.getByPlaceholder('Search a word');
    await expect(search).toHaveCount(0); // hidden from the start, on the web too
    await page.getByRole('button', { name: 'Search a word', exact: true }).click();
    await expect(search).toBeVisible();
    await expect(page.getByRole('button', { name: 'Search options' })).toBeVisible();
  });

  /* A kanji opened from the radical section of a word's details is a sheet of its own, over the word list: the pointer moves onto that
     sheet, not onto the page behind the list, so the word behind it (and the kanji) must stay. */
  test('a kanji opened from the radical list stays open while the mouse moves', async ({ page }) => {
    test.slow();
    await open(page);
    const tiles = page.locator('.rows.kgrid .ktile');
    const count = await tiles.count();
    let index = -1;
    for (let i = 0; i < count && index < 0; i++) {
      const word = await tiles.nth(i).evaluate((el) => el.childNodes[0]?.textContent ?? '');
      if (/[㐀-鿿]/.test(word)) index = i;
    }
    test.skip(index < 0, 'no kanji word in this run');

    await tiles.nth(index).click(); // with a mouse, one click opens the word's details
    const popup = page.locator('.relpop');
    await expect(popup).toBeVisible();
    const section = popup.locator('.same .hint-toggle').first(); // one section for each radical of the word's kanji
    await expect(section).toBeVisible({ timeout: 15_000 });
    await section.click();
    const chips = popup.locator('.sharegrid .kshare');
    await expect(chips.first()).toBeVisible({ timeout: 15_000 });
    await chips.first().click();
    await expect(page.locator('.kp')).toBeVisible({ timeout: 15_000 });

    await page.mouse.move(5, 5); // onto the sheet on top, away from the square
    await page.waitForTimeout(400); // longer than the 180 ms grace of the word list
    await expect(page.locator('.kp')).toBeVisible();
    await expect(popup).toBeVisible();
  });
});

test.describe('kanji of a word side by side', () => {
  test.beforeEach(async ({ page }) => {
    await startStudy(page, deck);
  });

  test('every kanji is a column, with no chips, the first one in the left half', async ({ page }) => {
    const n = await findCardWithKanji(page, 2);
    test.skip(n < 2, 'no card with two kanji in the first 40 cards of the local data');
    await page.locator('.hvp button.k').first().click();
    const multi = page.locator('.multi');
    await expect(multi).toBeVisible();
    await expect(multi.locator('.kanji')).toHaveCount(n);
    await expect(page.locator('.sheet .v-chip-group')).toHaveCount(0);
    const fit = Math.max(1, Math.min(4, Math.floor(1700 / 400)));
    const cols = Math.ceil(n / Math.ceil(n / fit));
    const tracks = await multi.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    expect(tracks).toBe(cols);
    const [sheet, first] = await Promise.all([page.locator('.sheet').boundingBox(), multi.locator('.kanji').first().boundingBox()]);
    expect(first!.x).toBeLessThan(sheet!.x + sheet!.width / 2); // the first kanji is in the left half; each kanji is centred in its own column (max 520px), so it is not at the very edge
  });

  test('the last stroke of every kanji turns black after it is drawn', async ({ page }) => {
    const n = await findCardWithKanji(page, 1);
    test.skip(n < 1, 'no card with a kanji in the first 40 cards of the local data');
    await page.locator('.hvp button.k').first().click();
    await expect(page.locator('.kanji svg.big').first()).toBeVisible();
    await expect.poll(() => page.locator('.kanji .stroke.current').count(), { timeout: 25_000 }).toBe(0);
  });

  test('on a low window the sheet stays inside the screen and scrolls (the kanji are not shrunk)', async ({ page }) => {
    // The details of a kanji are long now (stroke strip, memory hint, component graph): the sheet scrolls instead of the kanji shrinking.
    // the low window first, then the card: closing and opening the details again could land on another card (with one kanji)
    await page.setViewportSize({ width: 1700, height: 360 }); // the compact sheet fits in 520px now, so use a window it cannot fit in
    const n = await findCardWithKanji(page, 2);
    test.skip(n < 2, 'no card with two kanji in the first 40 cards of the local data');
    await page.locator('.hvp button.k').first().click();
    const sheet = page.locator('.sheet');
    await expect(page.locator('.multi')).toBeVisible();
    await expect.poll(() => sheet.evaluate((el) => el.scrollHeight - el.clientHeight), { timeout: 5000 }).toBeGreaterThan(1); // it scrolls
    const box = await sheet.boundingBox();
    expect(box!.height).toBeLessThanOrEqual(360 * 0.95 + 1); // never taller than 95% of the window
    const zoom = Number(await page.locator('.multi').evaluate((el) => getComputedStyle(el).zoom));
    expect(zoom).toBe(1);
  });

  test('a narrow window (under 800px) goes back to one kanji at a time with chips', async ({ page }) => {
    // the narrow window first, then the card: closing and opening the details again can land on another card (with one kanji: no chips)
    await page.setViewportSize({ width: 700, height: 900 });
    const n = await findCardWithKanji(page, 2);
    test.skip(n < 2, 'no card with two kanji in the first 40 cards of the local data');
    await page.locator('.hvp button.k').first().click();
    await expect(page.locator('.sheet .v-chip-group')).toBeVisible();
    await expect(page.locator('.multi')).toHaveCount(0);
  });
});

test.describe('the heaviest deck', () => {
  test('the 1,455-card Kanji book still loads into a study run', async ({ page, request }) => {
    test.setTimeout(180_000); // its card list is 1.2 MB and can take 15-45 s to arrive on a busy machine
    const big = (await apiDecks(request, 'alice')).sort((a, b) => b.total - a.total)[0];
    test.skip(!big || big.total < 1000, 'the local data has no deck with over a thousand cards');
    // The other specs study lighter decks (a big one slows the whole run down); this is the one check that the big deck still loads.
    await deckCard(page, big!).click();
    await expect(page.getByRole('button', { name: 'Learned', exact: true })).toBeVisible({ timeout: 120_000 });
    // The run holds the cards of the filter (new + learning), which can be a couple fewer than the deck's total.
    await expect(counter(page)).toContainText(/\/ 1\d{3}/);
  });
});

test.describe('the floating context button', () => {
  test('fans out the run actions and the way to the other screens, hides on a phone, and leaves for the screen picked', async ({ page }) => {
    await startStudy(page, deck);
    const button = page.getByRole('button', { name: 'Actions' });
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'false');

    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    const pills = page.locator('.ctxfan .ctxopt');
    await expect(pills).toHaveCount(8); // Again, Learned, Skip, Test, Word list, Decks, Tests, Settings
    for (const label of ['Again', 'Learned', 'Skip', 'Test', 'Word list', 'Decks', 'Tests', 'Settings']) {
      await expect(page.locator('.ctxfan').getByRole('button', { name: label, exact: true })).toBeVisible();
    }

    // a phone does not show it: the actions stay in the top bar and in the bottom tab bar
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.ctxfan')).toHaveCount(0);
    await page.setViewportSize({ width: 1700, height: 900 });
    await expect(button).toBeVisible();

    // picking a screen leaves the study run for that screen
    await button.click();
    await page.locator('.ctxfan .ctxopt').filter({ hasText: 'Settings' }).click();
    await expect(page).toHaveURL(/#\/settings$/);
  });
});

test.describe('the same margins on every screen', () => {
  test('decks start 6px from the left edge; settings and the "no study session" page start 12px', async ({ page }) => {
    const left = async (selector: string): Promise<number> => (await page.locator(selector).first().boundingBox())!.x;
    await expect(page.locator('.deck').first()).toBeVisible();
    expect(await left('.deck')).toBeCloseTo(6, 0); // the deck cards run almost to the edge (the same 6px as the gap between two cards)
    await page.evaluate(() => (location.hash = '#/settings'));
    await expect(page.locator('.sechead').first()).toBeVisible();
    expect(await left('.sechead')).toBeCloseTo(12, 0);
    await page.evaluate(() => (location.hash = '#/study'));
    await expect(page.getByRole('button', { name: 'Choose a deck' }).or(page.getByText('Deck finished').first())).toBeVisible();
    const info = page.locator('.infodeck');
    if (await info.count()) expect(await left('.infodeck')).toBeCloseTo(12, 0);
  });
});

test.describe('the Hán Việt → On hint on a wide screen', () => {
  test('the Details show the pair and its rule', async ({ page }) => {
    await startStudy(page, deck);
    const hint = page.locator('.detail .hvon').filter({ has: page.locator('.hvon-rule') }).first();
    let found = false;
    for (let i = 0; i < 40 && !found; i++) {
      await openDetails(page);
      found = await hint.waitFor({ timeout: 1200 }).then(() => true, () => false);
      if (!found) await page.keyboard.press('ArrowRight');
    }
    test.skip(!found, 'no card with both a Hán Việt and an On reading in the first 40 cards');
    await expect(hint).toBeVisible();
    await expect(hint.locator('.hvon-rule').first()).toBeVisible();

    // Both views fill the whole width of the screen and never scroll sideways.
    await hint.locator('.hvon-guidebtn').first().click();
    const guide = page.locator('.hvg');
    await expect(guide).toBeVisible();
    const fullWidth = async () => {
      const box = await guide.boundingBox();
      const viewport = page.viewportSize()!;
      expect(box!.width).toBeGreaterThan(viewport.width - 24);
    };
    await fullWidth();
    await guide.getByRole('button', { name: /Learn all sound rules/i }).click();
    await expect(guide.locator('.hvg-rules')).toBeVisible();
    await expect(guide).toHaveClass(/wide/);
    expect(await guide.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await fullWidth();
    await guide.locator('.hvg-back').click();
    await guide.getByRole('button', { name: 'Close' }).click();
    await expect(guide).toBeHidden();
  });
});

test.describe('users on a wide screen', () => {
  test('the access panel comes up from the bottom, full width', async ({ page }) => {
    test.setTimeout(120_000); // the first visit to the new screen compiles it on a cold Vite
    await page.goto('/#/users');
    await expect(page.getByTestId('users-add')).toBeVisible();
    await page.getByTestId('user-access-bob').click();
    const panel = page.locator('.accessdrawer');
    await expect(panel).toBeVisible();
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeLessThan(50);
    expect(box.width).toBeGreaterThan(1500);
    expect(box.y).toBeGreaterThan(50);
    const viewport = page.viewportSize()!;
    expect(viewport.height - (box.y + box.height)).toBeLessThan(5); // the panel touches the bottom
    await page.getByTestId('access-close').click();
    await expect(panel).not.toBeVisible();
  });
});
