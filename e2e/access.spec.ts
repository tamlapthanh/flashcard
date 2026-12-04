import { expect, openSignedIn, test } from './fixtures';

/*
 * User access on the users screen: the key button opens the slide-over (a bottom sheet on a phone, a right drawer on a wide
 * screen). The list and the access are stubbed so the shared e2e users are not changed. What is checked: the current choices,
 * saving the whole choice, and the "discard the changes?" guard.
 */
test.describe('user access (admin only)', () => {
  test.setTimeout(120_000); // the first test of a run compiles the new screens on a cold Vite

  test('opens from a row and saves the decks, functions and voices', async ({ page, request }) => {
    await page.route('**/api/me', (route) => route.fulfill({ json: { user: 'alice', admin: true, manageUsers: true } }));
    await page.route('**/api/users', (route) =>
      route.fulfill({
        json: {
          users: [
            { user: 'bob', locked: false, lastLoginAt: null },
            { user: 'carol', locked: false, lastLoginAt: null }
          ],
          admins: ['alice']
        }
      })
    );
    const sent: { decks: string[] | null; features: { chooseVoice?: boolean }; voices: string[] }[] = [];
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
            { user: 'bob', admin: false, decks: ['mnn'], features: {}, voices: [] },
            { user: 'carol', admin: false, decks: [], features: { chooseVoice: true }, voices: ['google'] }
          ]
        }
      })
    );
    await page.route('**/api/access/*', async (route) => {
      const body = route.request().postDataJSON() as { decks: string[] | null; features: { chooseVoice?: boolean }; voices: string[] };
      sent.push(body);
      const user = new URL(route.request().url()).pathname.split('/').pop()!;
      await route.fulfill({ json: { user, access: body } });
    });

    await openSignedIn(page, request, 'alice');
    await page.goto('/#/users');
    await page.getByTestId('user-access-bob').click();

    // the phone uses the bottom sheet; the editor shows bob's current choice
    await expect(page.getByTestId('access-sheet')).toBeVisible();
    await expect(page.locator('.euser')).toHaveText('bob');
    await expect(page.getByTestId('access-all-decks')).not.toHaveClass(/all-on/);
    const deckChip = (name: string) => page.getByTestId('access-decks').locator('.v-chip').filter({ hasText: name });
    await expect(deckChip('Minna')).toHaveClass(/chosen/);
    await expect(deckChip('N4')).not.toHaveClass(/chosen/);
    const voiceChip = (name: string) => page.locator('.voicechips .v-chip').filter({ hasText: name });
    await expect(page.locator('.voicechips .v-chip')).toHaveCount(3); // ElevenLabs, Google, Device
    await expect(voiceChip('Device')).toHaveClass(/voice-on/); // selected by default
    await expect(voiceChip('ElevenLabs')).not.toHaveClass(/voice-on/);
    await expect(voiceChip('Google')).not.toHaveClass(/voice-on/);
    await expect(page.getByText(/The device voice is always available/)).toBeVisible();

    // tick the second deck (together they are every deck) and grant ElevenLabs + Google; device stays
    await deckChip('N4').click();
    await expect(page.getByTestId('access-all-decks')).toHaveClass(/all-on/);
    await voiceChip('ElevenLabs').click();
    await voiceChip('Google').click();
    await expect(page.locator('.voicechips .v-chip.voice-on')).toHaveCount(3);
    await page.getByTestId('access-save').click();
    await expect.poll(() => sent).toEqual([{ decks: null, features: { chooseVoice: true }, voices: ['elevenlabs', 'google', 'device'] }]);
    await expect(page.getByTestId('access-sheet').getByText('Saved')).toBeVisible();

    // the "All decks" chip toggles: a second tap clears every deck; another one selects them all again
    await page.getByTestId('access-all-decks').click();
    await expect(page.getByTestId('access-all-decks')).not.toHaveClass(/all-on/);
    await expect(page.locator('.allrow .state')).toHaveText('No deck');
    await page.getByTestId('access-all-decks').click();
    await expect(page.getByTestId('access-all-decks')).toHaveClass(/all-on/);
    await expect(page.locator('.allrow .state')).toHaveText('Every deck');

    // a new change, then close: the panel asks before dropping it
    await deckChip('N4').click(); // deselect N4: only Minna remains
    await page.getByTestId('access-close').click();
    await expect(page.locator('.confirm')).toContainText('Discard the changes?');
    await page.locator('.confirm').getByRole('button', { name: 'Keep editing' }).click();
    await expect(page.locator('.confirm')).toHaveCount(0);
    await page.getByTestId('access-save').click();
    await expect.poll(() => sent.at(-1)).toEqual({ decks: ['mnn'], features: { chooseVoice: true }, voices: ['elevenlabs', 'google', 'device'] });
    await page.getByTestId('access-close').click();
    await expect(page.getByTestId('access-sheet')).not.toBeVisible();

    // the default of a user with no deck: the panel opens with nothing chosen
    await page.getByTestId('user-access-carol').click();
    await expect(page.getByTestId('access-sheet')).toBeVisible();
    await expect(page.locator('.allrow .state')).toHaveText('No deck');
    await expect(deckChip('Minna')).not.toHaveClass(/chosen/);
    await expect(deckChip('N4')).not.toHaveClass(/chosen/);
    await page.getByTestId('access-close').click();
    await expect(page.getByTestId('access-sheet')).not.toBeVisible();
  });

  test('sets a default voice for one person, and clears it when that voice is removed', async ({ page, request }) => {
    await page.route('**/api/me', (route) => route.fulfill({ json: { user: 'alice', admin: true, manageUsers: true } }));
    await page.route('**/api/users', (route) =>
      route.fulfill({
        json: {
          users: [{ user: 'bob', locked: false, lastLoginAt: null }],
          admins: ['alice']
        }
      })
    );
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
            { user: 'bob', admin: false, decks: [], features: { defaultVoice: 'google' }, voices: ['google'] }
          ]
        }
      })
    );
    const sent: { decks: string[] | null; features: { chooseVoice?: boolean; defaultVoice?: string }; voices: string[] }[] = [];
    await page.route('**/api/access/*', async (route) => {
      const body = route.request().postDataJSON() as { decks: string[] | null; features: { chooseVoice?: boolean; defaultVoice?: string }; voices: string[] };
      sent.push(body);
      return route.fulfill({ json: { user: 'bob', access: body } });
    });

    await openSignedIn(page, request, 'alice');
    await page.goto('/#/users');
    await page.getByTestId('user-access-bob').click();
    await expect(page.getByTestId('access-default-google')).toHaveClass(/chosen/);
    await expect(page.getByTestId('access-default-app')).not.toHaveClass(/chosen/);

    // removing the granted provider clears the per-person default back to "use the app default"
    await page.locator('.voicechips .v-chip').filter({ hasText: 'Google' }).click();
    await expect(page.getByTestId('access-default-app')).toHaveClass(/chosen/);
    await page.getByTestId('access-save').click();
    await expect.poll(() => sent.at(-1)).toEqual({ decks: [], features: { chooseVoice: true }, voices: ['device'] });
  });

  test('the default decks: one can be taken away for one person', async ({ page, request }) => {
    await page.route('**/api/me', (route) => route.fulfill({ json: { user: 'alice', admin: true, manageUsers: true } }));
    await page.route('**/api/users', (route) =>
      route.fulfill({
        json: {
          users: [
            { user: 'bob', locked: false, lastLoginAt: null },
            { user: 'carol', locked: false, lastLoginAt: null }
          ],
          admins: ['alice']
        }
      })
    );
    await page.route('**/api/access', (route) =>
      route.fulfill({
        json: {
          decks: [
            { id: 'mnn', name: 'Minna' },
            { id: 'n4', name: 'N4' }
          ],
          defaultDecks: ['mnn'],
          voices: ['elevenlabs', 'google', 'device'],
          users: [
            { user: 'alice', admin: true, decks: null, features: {}, voices: [] },
            { user: 'bob', admin: false, decks: [], features: {}, voices: [] },
            { user: 'carol', admin: false, decks: [], features: { defaultDecksOff: ['mnn'] }, voices: [] }
          ]
        }
      })
    );
    const sent: { decks: string[] | null; features: { chooseVoice?: boolean; defaultDecksOff?: string[] }; voices: string[] }[] = [];
    await page.route('**/api/access/*', async (route) => {
      const url = new URL(route.request().url());
      const body = route.request().postDataJSON() as { decks: string[] | null; features: { chooseVoice?: boolean; defaultDecksOff?: string[] }; voices: string[] };
      sent.push(body);
      return route.fulfill({ json: { user: url.pathname.split('/').pop()!, access: body } });
    });

    await openSignedIn(page, request, 'alice');
    await page.goto('/#/users');
    await page.getByTestId('user-access-bob').click();
    const deckChip = (name: string) => page.getByTestId('access-decks').locator('.v-chip').filter({ hasText: name });

    // the default starts ticked and marked; the other deck is extra
    await expect(deckChip('Minna')).toHaveClass(/chosen/);
    await expect(deckChip('Minna')).toHaveClass(/defaultdeck/);
    await expect(deckChip('N4')).not.toHaveClass(/chosen/);
    await expect(page.locator('.allrow .state')).toHaveText('1 deck');

    // take the default away for this person, and give another deck instead
    await deckChip('Minna').click();
    await expect(page.locator('.allrow .state')).toHaveText('No deck');
    await deckChip('N4').click();
    await expect(page.locator('.allrow .state')).toHaveText('1 deck');
    await page.getByTestId('access-save').click();
    await expect.poll(() => sent.at(-1)).toEqual({
      decks: ['n4'],
      features: { chooseVoice: true, defaultDecksOff: ['mnn'] },
      voices: ['device']
    });

    // back to the defaults, then the explicit every-deck mode
    await page.getByTestId('access-use-defaults').click();
    await expect(page.locator('.allrow .state')).toHaveText('1 deck');
    await expect(deckChip('Minna')).toHaveClass(/chosen/);
    await page.getByTestId('access-save').click();
    await expect.poll(() => sent.at(-1)).toEqual({ decks: [], features: { chooseVoice: true }, voices: ['device'] });

    await page.getByTestId('access-all-decks').click();
    await expect(page.locator('.allrow .state')).toHaveText('Every deck');
    await page.getByTestId('access-save').click();
    await expect.poll(() => sent.at(-1)).toEqual({ decks: null, features: { chooseVoice: true }, voices: ['device'] });

    // another person who took the default away sees no deck
    await page.getByTestId('access-close').click();
    await page.getByTestId('user-access-carol').click();
    await expect(page.locator('.allrow .state')).toHaveText('No deck');
    await expect(deckChip('Minna')).not.toHaveClass(/chosen/);
    await expect(deckChip('N4')).not.toHaveClass(/chosen/);
    await page.getByTestId('access-close').click();
  });

  test('a regular user is sent to the users screen, which only shows the admin alert', async ({ page, request }) => {
    await openSignedIn(page, request, 'bob');
    await page.goto('/#/tests/access');
    await expect(page).toHaveURL(/#\/users$/);
    await expect(page.getByText('Only an admin can see the results.')).toBeVisible();
    await expect(page.getByTestId('user-access-bob')).toHaveCount(0);
  });
});
