import { expect, test as base, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { API_URL, USERS } from '../playwright.config';

/* E2E_SLOW=6 runs the browser 6 times slower (CPU), like a busy machine: a test that only passes on a fast one fails here.
   Use it with --repeat-each to check a flaky test. */
const SLOW = Number(process.env.E2E_SLOW ?? 0);
const test = base.extend({
  page: async ({ page }, use) => {
    if (SLOW > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: SLOW });
    await use(page);
  }
});

export type User = keyof typeof USERS;

export interface DeckInfo {
  id: string;
  name: string;
  total: number;
  counts: { new: number; learning: number; learned: number; skipped: number };
  tags: { tag: string; count: number }[];
}

/* The server limits /api/login to 10 per minute, so each user logs in once per run and the token is reused. */
const tokens = new Map<User, string>();

/* A user with no access row gets the global default decks; the e2e server has no defaults and no rows. Give bob every deck
   once, like an admin would in the Users screen, so the study/UI specs have a deck to work with. */
let accessGranted: Promise<void> | null = null;
async function grantEveryDeck(request: APIRequestContext): Promise<void> {
  accessGranted ??= (async () => {
    const admin = await apiLogin(request, 'alice');
    const res = await request.put(`${API_URL}/api/access/bob`, {
      headers: { authorization: `Bearer ${admin}` },
      data: { decks: null, features: {}, voices: [] }
    });
    expect(res.ok(), `granting bob every deck answered ${res.status()}`).toBeTruthy();
  })();
  return accessGranted;
}

/** Logs in through the API (faster than the form; the form has its own spec). */
export async function apiLogin(request: APIRequestContext, user: User): Promise<string> {
  const cached = tokens.get(user);
  if (cached) return cached;
  const res = await request.post(`${API_URL}/api/login`, { data: { username: user, password: USERS[user] } });
  expect(res.ok(), `login of ${user} answered ${res.status()}`).toBeTruthy();
  const token = ((await res.json()) as { token: string }).token;
  tokens.set(user, token);
  if (user !== 'alice') await grantEveryDeck(request);
  return token;
}

export async function apiDecks(request: APIRequestContext, user: User): Promise<DeckInfo[]> {
  const token = await apiLogin(request, user);
  const res = await request.get(`${API_URL}/api/decks`, { headers: { authorization: `Bearer ${token}` } });
  return ((await res.json()) as { decks: DeckInfo[] }).decks;
}

/** One deck's current counts for a user. */
export async function apiDeck(request: APIRequestContext, user: User, id: string): Promise<DeckInfo> {
  return (await apiDecks(request, user)).find((d) => d.id === id)!;
}

/** The deck with the most new + learning cards among decks of at most `maxTotal` cards: studying it does not run dry after a
    test or two. The 1,455-card Kanji book (1.2 MB) can take 15-45 s to load on a busy machine, so most specs stay under 800
    cards; the dedicated heavy-deck test asks for the biggest deck itself. */
export async function richestDeck(request: APIRequestContext, user: User, maxTotal = 800): Promise<DeckInfo | undefined> {
  const open = (d: DeckInfo): number => d.counts.new + d.counts.learning;
  const decks = await apiDecks(request, user);
  const light = decks.filter((d) => d.total <= maxTotal);
  return (light.length ? light : decks).sort((a, b) => open(b) - open(a))[0];
}

/** The smallest deck with at least `min` new + learning cards. The 1,455-card Kanji book can take 15-45 s to load on a busy
    machine (its card list is 1.2 MB), so tests that only need a handful of words pick a small deck instead. */
export async function smallDeck(request: APIRequestContext, user: User, min: number): Promise<DeckInfo | undefined> {
  return (await apiDecks(request, user))
    .filter((d) => d.counts.new + d.counts.learning >= min)
    .sort((a, b) => a.total - b.total)[0];
}

export const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Opens the app already signed in as `user` (the session is seeded into localStorage before the app loads). */
export async function openSignedIn(page: Page, request: APIRequestContext, user: User): Promise<void> {
  const token = await apiLogin(request, user);
  await page.addInitScript(([t, u]) => localStorage.setItem('flashmobile.auth', JSON.stringify({ token: t, user: u })), [token, user]);
  await page.goto('/');
}

/** The "n / total" button on the study card. */
export const counter = (page: Page) => page.getByRole('button', { name: 'Show the word list' }).filter({ hasText: /\d+\s*\/\s*\d+/ });

/** The letter(s) on a deck's tile (same rule as src/lib/deckMark.ts): a JLPT level when the name has one, else the first character. */
export function tileMark(name: string): string {
  const level = /(?:^|[^A-Za-z0-9])N[1-5](?![A-Za-z0-9])/i.exec(name);
  if (level) return level[0].replace(/^[^A-Za-z]/, '').toUpperCase();
  return (Array.from(name.trim())[0] ?? '札').toUpperCase();
}

/** The e2e server has no voice key, so it answers "device" and the app reads with the phone's own voice, never asking
    /api/speech. Tests about the server voice call this before opening the app: ElevenLabs, no voice change yet (the browser
    cache is then `flashmobile-speech-v5:elevenlabs:0:<deck>`). */
export async function serverVoice(page: Page): Promise<void> {
  await page.route('**/api/voice', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { provider: 'elevenlabs', updatedAt: '', available: ['elevenlabs', 'device'] } })
      : route.continue()
  );
}

/** The e2e server makes only alice an admin; tests of admin-only parts of Settings (Choose Voice, Handwriting) answer /api/me
    so they can run as bob too. */
export async function asAdmin(page: Page, user = 'bob'): Promise<void> {
  // on the browser context, not the page: a test may open Settings in a second tab
  await page.context().route('**/api/me', (route) => route.fulfill({ json: { user, admin: true } }));
}

/** The word list is a grid of squares (.ktile in .rows.kgrid). Checks it: as many column tracks as --kcols (chosen by the script),
    and the squares square, of one size, at least 76px (MIN_TILE of WordListSheet). */
export async function gridIsSquare(page: Page): Promise<void> {
  const grid = page.locator('.rows.kgrid');
  await expect(grid.locator('.ktile').first()).toBeVisible();
  const kcols = () => grid.evaluate((el) => Number(getComputedStyle(el).getPropertyValue('--kcols')));
  await expect.poll(kcols).toBeGreaterThan(0);
  const tracks = await grid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  expect(tracks).toBe(await kcols());
  const tiles = grid.locator('.ktile');
  const first = (await tiles.first().boundingBox())!;
  expect(Math.abs(first.width - first.height)).toBeLessThan(2); // square
  expect(first.width).toBeGreaterThanOrEqual(75);
  if ((await tiles.count()) > 1) expect(Math.abs((await tiles.nth(1).boundingBox())!.width - first.width)).toBeLessThan(1); // one size for all
}

/** The squares at the left and right edge of the grid with the widest labels: `show` opens the label of one, which must be wholly inside the list.
    Returns how many of them would be cut off if they were simply centred on their square. */
export async function edgeLabelsInside(page: Page, show: (tile: Locator) => Promise<void>): Promise<number> {
  const grid = page.locator('.rows.kgrid');
  const picks = await grid.evaluate((el) => {
    const cols = Number(getComputedStyle(el).getPropertyValue('--kcols'));
    const all = [...el.querySelectorAll<HTMLElement>('.ktile')].map((tile, i) => {
      const label = tile.querySelector<HTMLElement>('.khv');
      if (!label) return { i, w: 0, side: i % cols };
      label.style.display = 'block';
      const w = label.offsetWidth;
      label.style.display = '';
      return { i, w, side: i % cols };
    });
    const widest = (side: number) => all.filter((x) => x.side === side).sort((a, b) => b.w - a.w).slice(0, 4);
    return [...widest(0), ...widest(cols - 1)];
  });
  let wide = 0;
  for (const { i, w } of picks) {
    const tile = grid.locator('.ktile').nth(i);
    await tile.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500); // the list settles on a whole row
    await show(tile);
    const label = tile.locator('.khv');
    await expect(label).toBeVisible();
    const l = (await label.boundingBox())!;
    const box = (await grid.boundingBox())!;
    const sq = (await tile.boundingBox())!;
    const middle = sq.x + sq.width / 2;
    if (middle - w / 2 < box.x || middle + w / 2 > box.x + box.width) wide++;
    expect(l.x, `left edge, square ${i}`).toBeGreaterThanOrEqual(box.x);
    expect(l.x + l.width, `right edge, square ${i}`).toBeLessThanOrEqual(box.x + box.width);
    expect(l.y, `top, square ${i}`).toBeGreaterThanOrEqual(box.y);
    expect(l.y + l.height, `bottom, square ${i}`).toBeLessThanOrEqual(box.y + box.height);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${page.viewportSize()!.width}-${i}.png` });
  }
  return wide;
}

/** The deck card on the deck screen (found by its text; a tap on it studies the deck, the tile and the tag button inside it have their own).
    A deck with progress has a "Reset" button between its name and its card count (DeckView .resetmini). */
export const deckCard = (page: Page, deck: DeckInfo) =>
  page.locator('.deck').filter({ hasText: new RegExp(`${escapeRegex(deck.name)}\\s*(?:Reset\\s*)?\\d+ cards`) });

/** The user's saved settings on the server (what the Google Sheet holds in production). */
export async function apiSettings(request: APIRequestContext, user: User): Promise<{ settings: Record<string, unknown> | null; updatedAt: string | null }> {
  const token = await apiLogin(request, user);
  const res = await request.get(`${API_URL}/api/settings`, { headers: { authorization: `Bearer ${token}` } });
  expect(res.ok()).toBeTruthy();
  return res.json();
}

export async function apiPutSettings(request: APIRequestContext, user: User, settings: unknown): Promise<number> {
  const token = await apiLogin(request, user);
  return (await request.put(`${API_URL}/api/settings`, { headers: { authorization: `Bearer ${token}` }, data: { settings } })).status();
}

/** Back to "nothing saved": the next page load of this user starts from the defaults. */
export const resetSettings = (request: APIRequestContext, user: User): Promise<number> => apiPutSettings(request, user, {});

/** Deck screen -> tap the deck (it is studied at once) -> study screen with the first card showing. */
export async function startStudy(page: Page, deck: DeckInfo): Promise<void> {
  await deckCard(page, deck).click();
  // A big deck (the 1455-card Kanji book) can take 20-30 s to load on a busy machine: far more than the default 5 s of expect.
  await expect(page.getByRole('button', { name: 'Learned', exact: true })).toBeVisible({ timeout: 45_000 });
}

/** Waits for the CSS transitions running in an element (a section unfolding, a card turning) to end. */
export async function standsStill(target: Locator): Promise<void> {
  await target.evaluate((el) =>
    Promise.all(el.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition).map((a) => a.finished.catch(() => undefined))).then(() => undefined)
  );
}

/** Opens the Details of the card on screen (ArrowUp) and waits until it stands still. After browsing, the previous card is still in
    the page while it slides away (then the new one slides in), and the card itself turns over: reading or clicking `.detail` before
    that finds the wrong word, or a box that is still moving. */
export async function openDetails(page: Page): Promise<void> {
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.detail:not([class*="slide-"])')).toHaveCount(1);
  await standsStill(page.locator('.flipper'));
}

/** The tag button of a deck's card (it opens the sheet where the tags of that deck are chosen). */
export const tagButton = (page: Page, deck: DeckInfo) => page.getByRole('button', { name: `Tags of ${deck.name}` });

export { expect, test };
