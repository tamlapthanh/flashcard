import type { Page } from '@playwright/test';
import { apiDeck, apiDecks, apiPutSettings, apiSettings, counter, deckCard, expect, openSignedIn, resetSettings, smallDeck, serverVoice, startStudy, test, type DeckInfo } from './fixtures';

// The first test of a run waits for Vite's cold start (the page itself can take 30-40 s on a busy machine).
test.describe.configure({ timeout: 90_000 });

/* Auto play: front for N seconds, answer side for M seconds, next card; browsing only, nothing is graded. bob is used, with short
   times and the voice off so the tests are quick and quiet; every test leaves bob with nothing saved. */
const play = (page: Page) => page.getByRole('button', { name: /^(Auto play|Pause auto play)$/ });
/* Auto play lives in the fan of the speaker button: open it, then tap the option. */
const tapPlay = async (page: Page) => {
  const menu = page.getByRole('button', { name: 'Auto play options' });
  // the fan can still be open from the last tap (choosing an option does not close it): a second tap on the button would close it
  if ((await menu.getAttribute('aria-expanded')) !== 'true') await menu.click();
  await play(page).click();
};
const pause = (page: Page) => page.getByRole('button', { name: 'Pause auto play' });
const headword = async (page: Page): Promise<string> => ((await page.locator('.wordbody').innerText()).split('\n')[0] ?? '').trim();

test.describe('auto play', () => {
  let deck: DeckInfo;

  test.beforeEach(async ({ page, request }) => {
    // A small deck: the 1,455-card Kanji book makes the first load of a run too slow (15-45 s on a busy machine).
    const small = await smallDeck(request, 'bob', 3);
    test.skip(!small, 'needs at least three new/learning cards');
    deck = small!;
    await apiPutSettings(request, 'bob', { autoFrontSec: 1, autoBackSec: 1, autoSpeak: false });
    await openSignedIn(page, request, 'bob');
    await startStudy(page, deck);
  });

  test.afterEach(async ({ request }) => {
    await resetSettings(request, 'bob');
  });

  test('the play button starts it, the cards change by themselves, the pause button stops it', async ({ page }) => {
    const first = await headword(page);
    await expect(play(page)).toHaveAttribute('aria-pressed', 'false');
    await tapPlay(page);
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => headword(page), { timeout: 12_000 }).not.toBe(first); // moved on to another card

    await pause(page).click();
    await expect(play(page)).toHaveAttribute('aria-pressed', 'false');
    const stopped = await headword(page);
    await page.waitForTimeout(2800); // longer than a whole front + answer cycle
    expect(await headword(page)).toBe(stopped); // really stopped
  });

  test('the A key plays and pauses', async ({ page }) => {
    await page.keyboard.press('a');
    await expect(pause(page)).toBeVisible();
    await page.keyboard.press('a');
    await expect(play(page)).toBeVisible();
  });

  test('a browse key, the word list or a tap on the card stops it', async ({ page }) => {
    await tapPlay(page);
    await expect(pause(page)).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(play(page)).toBeVisible();

    await tapPlay(page);
    await expect(pause(page)).toBeVisible();
    await counter(page).click(); // opens the word list
    await expect(play(page)).toBeVisible();
    await page.keyboard.press('Escape');
    // on a phone the word list is a tab of its own (bottom bar): Escape does not leave it, the Study tab does
    const studyTab = page.getByRole('tab', { name: 'Study' });
    if (await studyTab.isVisible()) await studyTab.click();

    await tapPlay(page);
    await expect(pause(page)).toBeVisible();
    await page.locator('.wordarea').click({ position: { x: 10, y: 10 } });
    // The tap folds the fans, so the play option is gone from the screen: check the run itself stopped (the card stays put).
    const stoppedAt = (await counter(page).innerText()).trim();
    await page.waitForTimeout(2800); // longer than a whole front + answer cycle
    expect((await counter(page).innerText()).trim()).toBe(stoppedAt);
  });

  test('it only browses: nothing is graded on the server', async ({ page, request }) => {
    const before = (await apiDeck(request, 'bob', deck.id)).counts;
    const position = (await counter(page).innerText()).trim();
    await tapPlay(page);
    // until at least one card has gone by (a fixed wait could end before the first on a busy machine)
    await expect.poll(async () => (await counter(page).innerText()).trim(), { timeout: 15_000 }).not.toBe(position);
    await pause(page).click();
    expect((await apiDeck(request, 'bob', deck.id)).counts).toEqual(before);
    const after = (await counter(page).innerText()).trim();
    expect(after).not.toBe(position); // the counter follows the browsing: "n" is the card on screen
    expect(after.split('/')[1]!.trim()).toBe(position.split('/')[1]!.trim()); // the total of the run stays
  });

});

test.describe('auto play in the word list grid', () => {
  let deck: DeckInfo;

  test.beforeEach(async ({ page, request }) => {
    // A small deck is enough for this test and much faster to load than the 1455-card Kanji book.
    const smallest = await smallDeck(request, 'bob', 3);
    test.skip(!smallest, 'needs a deck with at least three new/learning cards');
    deck = smallest!;
    await apiPutSettings(request, 'bob', { listAutoSec: 1 }); // one second per word: the test only waits for one move
    await openSignedIn(page, request, 'bob');
    await startStudy(page, deck);
  });

  test.afterEach(async ({ request }) => {
    await resetSettings(request, 'bob');
  });

  /* The word list has an auto play of its own (the ▶ in its top-right corner): it opens the popup of one word at a time
     and only moves on, one word every "Wait per word in the word list". A second tap stops it and the popup stays on the
     word it reached. */
  test('it moves the popup on by itself and stops where it is', async ({ page }) => {
    await counter(page).click(); // on a phone this switches to the Words tab; on a wide window it opens the sheet
    const auto = page.locator('.autobtn');
    await expect(auto).toHaveAttribute('aria-pressed', 'false');
    const shown = page.locator('.rows.kgrid .ktile.show');
    const wordOnScreen = () => shown.getAttribute('data-wid');

    await auto.click();
    await expect(auto).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.rows.kgrid.auto')).toHaveCount(1);
    await expect(shown).toHaveCount(1);
    const first = await wordOnScreen();
    await expect.poll(wordOnScreen, { timeout: 8_000 }).not.toBe(first); // the popup moved on to another word

    await auto.click(); // pause
    await expect(auto).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.rows.kgrid.auto')).toHaveCount(0);
    const stopped = await wordOnScreen();
    await page.waitForTimeout(2500); // longer than the one second per word
    expect(await wordOnScreen()).toBe(stopped); // really stopped, and the popup stays on that word
  });
});

test.describe('auto play in the word list with sound', () => {
  test.afterEach(async ({ request }) => {
    await resetSettings(request, 'bob');
  });

  test('reads the Sino-Vietnamese reading, then the meaning, then moves on; the speaker button silences it', async ({ page, request }) => {
    const deck = await smallDeck(request, 'bob', 3);
    test.skip(!deck, 'needs a deck with at least three new/learning cards');
    await apiPutSettings(request, 'bob', { listAutoSec: 1 });
    // a device voice that only writes down what it is told to read; each text takes 900 ms, so a reading and its meaning take longer than the wait of 1 s
    await page.addInitScript(() => {
      const said: { text: string; lang: string; rate: number; word: string | null }[] = [];
      let timer: ReturnType<typeof setTimeout> | undefined;
      class Utterance {
        lang = '';
        volume = 1;
        rate = 1;
        onend?: () => void;
        constructor(public text: string) {}
      }
      const synth = {
        getVoices: () => [{ lang: 'ja-JP' }, { lang: 'vi-VN' }],
        cancel: () => clearTimeout(timer),
        speak: (u: Utterance) => {
          if (!u.text.trim()) return;
          said.push({ text: u.text, lang: u.lang, rate: u.rate, word: document.querySelector('.ktile.show')?.getAttribute('data-wid') ?? null });
          timer = setTimeout(() => u.onend?.(), 900);
        }
      };
      Object.defineProperty(window, 'speechSynthesis', { value: synth });
      Object.assign(window, { SpeechSynthesisUtterance: Utterance, said });
    });
    const said = () => page.evaluate(() => (window as unknown as { said: { text: string; lang: string; rate: number; word: string | null }[] }).said);
    await openSignedIn(page, request, 'bob');
    await deckCard(page, deck!).locator('.deck-tile').click();
    await expect(page.locator('.rows.kgrid .ktile').first()).toBeVisible();

    const sound = page.locator('.soundbtn');
    await expect(sound).toHaveAttribute('aria-pressed', 'false'); // silent unless asked for
    await sound.click();
    await expect(sound).toHaveAttribute('aria-pressed', 'true');
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-sound.png` });
    await page.locator('.autobtn').click();

    // what the popups of the first words say: the reading in capitals (if any), then the meaning
    const words = await page.locator('.rows.kgrid .ktile').evaluateAll((tiles) =>
      tiles.slice(0, 3).map((x) => ({ id: x.getAttribute('data-wid'), hv: x.querySelector('.khv b')?.textContent?.toLowerCase() ?? '', meaning: x.querySelector('.khm')?.textContent ?? '' }))
    );
    const lastOf = async () => (await said()).some((x) => x.word === words[2]!.id);
    await expect.poll(lastOf, { timeout: 15_000 }).toBe(true);
    const all = await said();
    expect(all.every((x) => x.lang === 'vi-VN' && x.rate === 0.8)).toBe(true); // nothing in Japanese, a little slower than normal
    for (const w of words.slice(0, 2)) {
      const texts = all.filter((x) => x.word === w.id).map((x) => x.text); // read while this word was on screen: the list waited for it
      expect(texts.length).toBe(w.hv && w.hv !== w.meaning.toLowerCase() ? 2 : 1);
      if (w.hv) expect(texts[0]).toBe(w.hv);
    }
    expect(words.some((w) => w.hv)).toBe(true);

    await sound.click(); // off while it runs: silent, but the list goes on
    const count = (await said()).length;
    const word = () => page.locator('.ktile.show').getAttribute('data-wid');
    const at = await word();
    await expect.poll(word, { timeout: 8_000 }).not.toBe(at);
    expect((await said()).length).toBe(count);
    await expect(page.locator('.autobtn')).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('auto play in the word list of a long deck', () => {
  test.afterEach(async ({ request }) => {
    await resetSettings(request, 'bob');
  });

  test('the list stays still until the last word on screen, then the next row goes to the top', async ({ page, request }) => {
    const deck = (await apiDecks(request, 'bob')).filter((d) => d.total > 100).sort((a, b) => a.total - b.total)[0];
    test.skip(!deck, 'needs a deck longer than the screen');
    await apiPutSettings(request, 'bob', { listAutoSec: 1 });
    await openSignedIn(page, request, 'bob');
    await deckCard(page, deck!).locator('.deck-tile').click();
    const rows = page.locator('.rows.kgrid');
    const tiles = rows.locator('.ktile');
    await expect(tiles.first()).toBeVisible();
    await page.waitForTimeout(600); // the sheet has slid in
    const state = () =>
      rows.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const all = [...el.querySelectorAll('.ktile')];
        const at = all.findIndex((x) => x.classList.contains('show'));
        const whole = all.filter((x) => x.getBoundingClientRect().top >= box.top - 1 && x.getBoundingClientRect().bottom <= box.bottom + 1);
        return { at, top: el.scrollTop, last: all.indexOf(whole.at(-1)!), offset: at < 0 ? 0 : all[at]!.getBoundingClientRect().top - box.top };
      });
    const { last } = await state();
    expect(last).toBeGreaterThan(8);
    await tiles.nth(last - 2).tap(); // auto play carries on from the tapped word
    await page.locator('.autobtn').click();

    await expect.poll(async () => (await state()).at, { timeout: 8_000, intervals: [100] }).toBe(last);
    expect((await state()).top).toBe(0); // still the same screen on its last word
    await expect.poll(async () => (await state()).at, { timeout: 8_000, intervals: [100] }).toBe(last + 1);
    const next = await state();
    expect(next.top).toBeGreaterThan(0);
    expect(Math.abs(next.offset)).toBeLessThanOrEqual(2); // the new row is the first one
    await expect.poll(async () => (await state()).at, { timeout: 8_000, intervals: [100] }).toBe(last + 2);
    await page.waitForTimeout(300); // past the settling on a whole row
    expect(Math.abs((await state()).top - next.top)).toBeLessThanOrEqual(1); // and the list is still again
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  });
});

test.describe('auto play: one pass, then it stops', () => {
  test('after every card was shown once it stops and says so', async ({ page, request }) => {
    const small = await smallDeck(request, 'bob', 2);
    test.skip(!small, 'needs at least two new/learning cards');
    await apiPutSettings(request, 'bob', { autoFrontSec: 1, autoBackSec: 1, autoSpeak: false });
    // a run of only two cards: a whole pass takes about four seconds
    await page.route('**/api/cards?*', async (route) => {
      const res = await route.fetch();
      const body = (await res.json()) as { total: number; cards: unknown[] };
      await route.fulfill({ response: res, json: { ...body, total: 2, cards: body.cards.slice(0, 2) } });
    });
    await openSignedIn(page, request, 'bob');
    await startStudy(page, small!);
    await expect(counter(page)).toContainText('/ 2');
    await tapPlay(page);
    await expect(page.getByText('Auto play finished')).toBeVisible({ timeout: 15_000 });
    await expect(play(page)).toHaveAttribute('aria-pressed', 'false');
    await resetSettings(request, 'bob');
  });
});

test.describe('auto play settings', () => {
  test.afterEach(async ({ request }) => {
    await resetSettings(request, 'bob');
  });

  test('the times and the voice switch are in Settings, saved with the user, and kept within 1 to 30 seconds', async ({ page, request }) => {
    await openSignedIn(page, request, 'bob');
    await page.goto('/#/settings');
    await page.locator('.sechead').filter({ hasText: 'Auto play' }).click();
    const front = page.getByTestId('auto-front');
    const back = page.getByTestId('auto-back');
    await expect(front).toHaveText('2 s'); // defaults: 2 s on the front, 2 s on the answer, 2 s per word in the word list
    await expect(back).toHaveText('2 s');
    await expect(page.getByTestId('list-auto')).toHaveText('2 s');

    await page.getByRole('button', { name: 'Front side +' }).click();
    await expect(front).toHaveText('3 s');
    await page.getByRole('button', { name: 'Answer side −' }).click();
    await expect(back).toHaveText('1 s');
    await expect.poll(async () => (await apiSettings(request, 'bob')).settings?.autoFrontSec, { timeout: 10_000 }).toBe(3);
    expect((await apiSettings(request, 'bob')).settings?.autoBackSec).toBe(1);

    const voice = page.getByRole('checkbox', { name: 'Read the word aloud' });
    await expect(voice).toBeChecked();
    await voice.click({ force: true });
    await expect.poll(async () => (await apiSettings(request, 'bob')).settings?.autoSpeak, { timeout: 10_000 }).toBe(false);

    // the limits: the minus button is disabled at 1 s, the plus button at 30 s
    await apiPutSettings(request, 'bob', { autoFrontSec: 1, autoBackSec: 30 });
    await page.reload();
    await page.locator('.sechead').filter({ hasText: 'Auto play' }).click();
    await expect(page.getByRole('button', { name: 'Front side −' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Answer side +' })).toBeDisabled();
  });

  test('values outside the limits are clamped when the app loads them', async ({ page, request }) => {
    await apiPutSettings(request, 'bob', { autoFrontSec: 999, autoBackSec: -5 });
    await openSignedIn(page, request, 'bob');
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('flashmobile.settings:bob') ?? '{}') as { autoFrontSec?: number; autoBackSec?: number }), { timeout: 10_000 })
      .toMatchObject({ autoFrontSec: 30, autoBackSec: 1 });
  });
});

/* "Save voice files": with the switch off, auto play asks the server for each word with save=0 (the server plays it but keeps no file);
   with it on (the default) there is no such parameter. The speaker button is not affected. The server is stubbed: no real voice. */
test.describe('auto play: save voice files', () => {
  let deck: DeckInfo;
  let speechUrls: string[];

  test.beforeEach(async ({ page, request }) => {
    const small = await smallDeck(request, 'bob', 3);
    test.skip(!small, 'needs at least three new/learning cards');
    deck = small!;
    speechUrls = [];
    await page.route('**/api/speech*', async (route) => {
      speechUrls.push(route.request().url());
      await route.fulfill({ status: 404, json: { error: 'speech is not enabled' } }); // the device voice takes over
    });
    await serverVoice(page); // otherwise the app is on the device voice and never asks /api/speech
  });

  test.afterEach(async ({ request }) => {
    await resetSettings(request, 'bob');
  });

  async function runAutoPlay(page: Page, request: import('@playwright/test').APIRequestContext, autoSaveVoice: boolean): Promise<void> {
    await apiPutSettings(request, 'bob', { autoFrontSec: 1, autoBackSec: 1, autoSpeak: true, autoSaveVoice });
    await openSignedIn(page, request, 'bob');
    await startStudy(page, deck);
    test.skip(!(await page.locator('.speak').isVisible()), 'the speaker button only shows when the browser can speak');
    await tapPlay(page);
    await expect.poll(() => speechUrls.length, { timeout: 15_000 }).toBeGreaterThan(0);
    await pause(page).click();
  }

  test('switched off: every word auto play asks for carries save=0', async ({ page, request }) => {
    await runAutoPlay(page, request, false);
    expect(speechUrls.every((u) => new URL(u).searchParams.get('save') === '0')).toBe(true);
  });

  test('switched on (the default): no save parameter, so the server keeps its files as before', async ({ page, request }) => {
    await runAutoPlay(page, request, true);
    expect(speechUrls.every((u) => !new URL(u).searchParams.has('save'))).toBe(true);
  });
});
