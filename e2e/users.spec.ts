import type { Page } from '@playwright/test';
import { expect, openSignedIn, test } from './fixtures';

/*
 * The admin's user screens: the menu item, the list (counters, search, filters, last login), the create and edit pages with
 * the lock/delete side cards. The API is stubbed so a test does not change the users of the shared e2e server.
 */
interface Row {
  user: string;
  locked: boolean;
  lastLoginAt: string | null;
}

async function stubUsers(page: Page, start: Row[]): Promise<{
  list: Row[];
  created: { user: string; password: string }[];
  patched: { user: string; body: Record<string, unknown> }[];
  deleted: string[];
  defaultsSaved: { decks: string[] }[];
}> {
  const list = [...start];
  const created: { user: string; password: string }[] = [];
  const patched: { user: string; body: Record<string, unknown> }[] = [];
  const deleted: string[] = [];
  const defaultsSaved: { decks: string[] }[] = [];

  await page.route('**/api/me', (route) => route.fulfill({ json: { user: 'alice', admin: true, manageUsers: true } }));
  await page.route('**/api/default-decks', (route) => {
    const body = route.request().postDataJSON() as { decks: string[] };
    defaultsSaved.push(body);
    return route.fulfill({ json: { defaultDecks: body.decks } });
  });
  await page.route('**/api/access', (route) =>
    route.fulfill({
      json: {
        decks: [
          { id: 'mnn', name: 'Minna' },
          { id: 'n4', name: 'N4' }
        ],
        defaultDecks: [],
        voices: ['elevenlabs', 'google', 'device'],
        users: [
          { user: 'alice', admin: true, decks: null, features: {}, voices: [] },
          { user: 'bob', admin: false, decks: ['mnn'], features: { chooseVoice: true, defaultVoice: 'elevenlabs' }, voices: ['elevenlabs'] },
          { user: 'carol', admin: false, decks: [], features: {}, voices: [] }
        ]
      }
    })
  );
  await page.route('**/api/users', async (route) => {
    const method = route.request().method();
    if (method === 'GET') return route.fulfill({ json: { users: list, admins: ['alice'] } });
    if (method === 'POST') {
      const body = route.request().postDataJSON() as { user: string; password: string };
      created.push(body);
      const next = { user: body.user, locked: false, lastLoginAt: null };
      list.push(next);
      return route.fulfill({ status: 201, json: { user: next.user, locked: false } });
    }
    return route.continue();
  });
  await page.route('**/api/users/*', async (route) => {
    const method = route.request().method();
    const name = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop()!);
    const row = list.find((u) => u.user === name);
    if (method === 'PATCH') {
      const body = route.request().postDataJSON() as { user?: string; password?: string; locked?: boolean };
      patched.push({ user: name, body });
      if (!row) return route.fulfill({ status: 404, json: { error: 'no such user' } });
      if (body.user) row.user = body.user;
      if (body.locked !== undefined) row.locked = body.locked;
      return route.fulfill({ json: { user: row.user, locked: row.locked } });
    }
    if (method === 'DELETE') {
      deleted.push(name);
      const at = list.findIndex((u) => u.user === name);
      if (at >= 0) list.splice(at, 1);
      return route.fulfill({ json: { ok: true } });
    }
    return route.continue();
  });
  return { list, created, patched, deleted, defaultsSaved };
}

const confirmDialog = (page: Page) => page.locator('.confirm');

test.describe('users (admin only)', () => {
  test.setTimeout(120_000); // the first test of a run compiles the new screens on a cold Vite

  test('the menu item opens the list with counters, search, filters and last login', async ({ page, request }) => {
    await stubUsers(page, [
      { user: 'bob', locked: false, lastLoginAt: new Date().toISOString() },
      { user: 'carol', locked: true, lastLoginAt: null }
    ]);
    await openSignedIn(page, request, 'alice');

    await page.getByRole('button', { name: 'Open the menu' }).click();
    await page.getByTestId('nav-users').click();
    await expect(page).toHaveURL(/#\/users$/);
    await expect(page.getByTestId('users-add')).toBeVisible();
    await expect(page.getByTestId('voice-section')).toBeVisible(); // the voice editor is inline on this screen
    await expect(page.getByTestId('users-list-title')).toContainText('User list');

    // the counts live on the filter chips, with no separate counter cards
    await expect(page.getByTestId('users-filter-all')).toContainText('All 2');
    await expect(page.getByTestId('users-filter-active')).toContainText('Active 1');
    await expect(page.getByTestId('users-filter-locked')).toContainText('Locked 1');
    await expect(page.locator('.urow').filter({ hasText: 'bob' })).toContainText('Today,');
    await expect(page.locator('.urow').filter({ hasText: 'carol' })).toContainText('Never logged in');
    await expect(page.getByTestId('user-row-bob').locator('.uname .unum')).toHaveText('1');
    await expect(page.getByTestId('user-row-carol').locator('.uname .unum')).toHaveText('2');
    await expect(page.getByTestId('user-row-bob').locator('.udecks')).toHaveText('Minna');
    await expect(page.getByTestId('user-row-carol').locator('.udecks')).toHaveText('No deck');
    await expect(page.getByTestId('user-row-bob').locator('.uvoices .v-chip')).toHaveText(['ElevenLabs', 'Device']);
    await expect(page.getByTestId('user-row-carol').locator('.uvoices .v-chip')).toHaveText(['Device']);
    await expect(page.getByTestId('user-row-bob').locator('.uvoices .v-chip').filter({ hasText: 'ElevenLabs' })).toHaveClass(/voice-default/);
    await expect(page.getByTestId('user-row-bob').locator('.uvoices .v-chip').filter({ hasText: 'Device' })).not.toHaveClass(/voice-default/);

    // search
    await page.getByRole('textbox', { name: 'Search by login name…' }).fill('car');
    await expect(page.getByTestId('user-row-bob')).toHaveCount(0);
    await expect(page.getByTestId('user-row-carol')).toBeVisible();
    await page.getByRole('textbox', { name: 'Search by login name…' }).fill('');

    // filters
    await page.getByTestId('users-filter-locked').click();
    await expect(page.getByTestId('user-row-bob')).toHaveCount(0);
    await expect(page.getByTestId('user-row-carol')).toBeVisible();
    await page.getByTestId('users-filter-active').click();
    await expect(page.getByTestId('user-row-bob')).toBeVisible();
    await expect(page.getByTestId('user-row-carol')).toHaveCount(0);
    await page.getByTestId('users-filter-all').click();
    await expect(page.locator('.urow')).toHaveCount(2);
    await expect(page.locator('.foot')).toContainText('Showing 2 / 2 users');

    // the name is the account link: it opens the edit-account popup
    await page.getByTestId('user-name-bob').click();
    await expect(page.getByTestId('edit-account-dialog')).toBeVisible();
  });

  test('the user name popup renames the account', async ({ page, request }) => {
    const stub = await stubUsers(page, [{ user: 'bob', locked: false, lastLoginAt: null }]);
    await openSignedIn(page, request, 'alice');
    await page.goto('/#/users');
    await page.getByTestId('user-name-bob').click();
    const dialog = page.getByTestId('edit-account-dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Login name').fill('bobby');
    await dialog.getByTestId('edit-account-save').click();
    await expect.poll(() => stub.patched).toEqual([{ user: 'bob', body: { user: 'bobby' } }]);
    await expect(dialog).not.toBeVisible();
    await expect(page).toHaveURL(/#\/users\?saved=bobby$/);
    await expect(page.getByTestId('user-row-bobby')).toBeVisible();
  });

  test('sets the decks every normal user gets by default', async ({ page, request }) => {
    const stub = await stubUsers(page, [{ user: 'carol', locked: false, lastLoginAt: null }]);
    await openSignedIn(page, request, 'alice');
    await page.goto('/#/users');
    await expect(page.getByTestId('users-defaults')).toBeVisible();
    await expect(page.getByTestId('user-row-carol').locator('.udecks')).toHaveText('No deck');

    await page.getByTestId('default-deck-mnn').click();
    await expect(page.locator('.defcount')).toHaveText('1 deck');
    await page.getByTestId('users-defaults-save').click();
    await expect.poll(() => stub.defaultsSaved).toEqual([{ decks: ['mnn'] }]);
    await expect(page.getByTestId('user-row-carol').locator('.udecks')).toHaveText('Minna');

    await page.getByTestId('default-deck-mnn').click();
    await page.getByTestId('users-defaults-save').click();
    await expect.poll(() => stub.defaultsSaved.at(-1)).toEqual({ decks: [] });
    await expect(page.getByTestId('user-row-carol').locator('.udecks')).toHaveText('No deck');
  });

  test('creates, renames, locks, unlocks and deletes a person', async ({ page, request }) => {
    const stub = await stubUsers(page, [{ user: 'bob', locked: false, lastLoginAt: null }]);
    await openSignedIn(page, request, 'alice');
    await page.goto('/#/users');
    await page.getByTestId('users-add').click();
    await expect(page).toHaveURL(/#\/users\/new$/);

    // one password field, no confirmation field
    const form = page.locator('.formcard');
    await form.getByLabel('Login name').fill('Dave');
    await form.getByLabel('Password', { exact: true }).fill('secret1');
    await expect(form.getByLabel('Repeat the password')).toHaveCount(0);
    await page.getByTestId('user-save').click();
    await expect.poll(() => stub.created).toEqual([{ user: 'dave', password: 'secret1' }]);
    await expect(page).toHaveURL(/#\/users\?saved=dave$/);
    await expect(page.getByText('Saved dave.')).toBeVisible();
    await expect(page.getByTestId('user-edit-dave')).toBeVisible();

    // rename: leave the password empty, the warning explains that the data moves with the name
    await page.getByTestId('user-edit-dave').click();
    await expect(page).toHaveURL(/#\/users\/dave$/);
    const edit = page.locator('.formcard');
    await edit.getByLabel('Login name').fill('david');
    await expect(page.getByText(/Renaming moves all of this person’s progress/)).toBeVisible();
    await page.getByTestId('user-save').click();
    await expect.poll(() => stub.patched).toEqual([{ user: 'dave', body: { user: 'david' } }]);
    await expect(page).toHaveURL(/#\/users\?saved=david$/);
    await expect(page.getByTestId('user-edit-david')).toBeVisible();

    // lock and unlock from the side card
    await page.getByTestId('user-edit-david').click();
    await page.getByTestId('user-lock').click();
    await expect(confirmDialog(page)).toContainText('david');
    await confirmDialog(page).getByRole('button', { name: 'Lock' }).click();
    await expect.poll(() => stub.patched.at(-1)).toEqual({ user: 'david', body: { locked: true } });
    await expect(page.getByText('Account is locked')).toBeVisible();
    await page.getByTestId('user-lock').click();
    await confirmDialog(page).getByRole('button', { name: 'Unlock' }).click();
    await expect.poll(() => stub.patched.at(-1)).toEqual({ user: 'david', body: { locked: false } });
    await expect(page.getByText('Account is active')).toBeVisible();

    // delete: only the login, with a confirm dialog
    await page.getByTestId('user-delete').click();
    await expect(confirmDialog(page)).toContainText('Only the login is removed');
    await confirmDialog(page).getByRole('button', { name: 'Delete' }).click();
    await expect.poll(() => stub.deleted).toEqual(['david']);
    await expect(page).toHaveURL(/#\/users\?deleted=1$/);
    await expect(page.getByText('The login was removed. The learning data stays.')).toBeVisible();
    await expect(page.getByTestId('user-edit-david')).toHaveCount(0);
  });

  test('a regular user does not see the menu item, and the page itself says admin only', async ({ page, request }) => {
    await openSignedIn(page, request, 'bob');
    await page.getByRole('button', { name: 'Open the menu' }).click();
    await expect(page.getByTestId('nav-users')).toHaveCount(0);
    await page.evaluate(() => (location.hash = '#/users'));
    await expect(page.getByText('Only an admin can see the results.')).toBeVisible();
    await expect(page.getByTestId('users-add')).toHaveCount(0);
  });

  test('a locked account is told why the login failed', async ({ page }) => {
    await page.route('**/api/login', (route) => route.fulfill({ status: 403, json: { error: 'account is locked' } }));
    await page.goto('/#/login');
    await page.getByLabel('Username').fill('bob');
    await page.getByLabel('Password', { exact: true }).fill('pw2');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toContainText('That account is locked');
  });
});
