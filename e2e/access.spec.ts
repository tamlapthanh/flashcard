import { expect, openSignedIn, test } from './fixtures';

/*
 * The admin's user-access screen, with the server's answers replaced by routes: the list itself comes from the real server in
 * production, and changing a real user in the shared e2e server would follow every later spec. What is checked here is the
 * screen: the admin's row is only read, the chips say which decks and which voices a person has, saving sends the whole
 * choice, and a regular user only gets the lock note.
 */
test.describe('user access (admin only)', () => {
  test('picks the decks, the functions and the voices of a person, and saves them', async ({ page, request }) => {
    await openSignedIn(page, request, 'alice');

    const users = [
      { user: 'alice', admin: true, decks: null, features: {}, voices: [] },
      { user: 'bob', admin: false, decks: ['mnn'], features: {}, voices: [] },
      { user: 'carol', admin: false, decks: null, features: { chooseVoice: true }, voices: ['google'] }
    ];
    const sent: { decks: string[] | null; features: { chooseVoice?: boolean }; voices: string[] }[] = [];
    await page.route('**/api/access', (route) =>
      route.fulfill({
        json: {
          decks: [
            { id: 'mnn', name: 'Minna' },
            { id: 'n4', name: 'N4' }
          ],
          voices: ['elevenlabs', 'google', 'device'],
          users
        }
      })
    );
    await page.route('**/api/access/*', async (route) => {
      const body = route.request().postDataJSON() as { decks: string[] | null; features: { chooseVoice?: boolean }; voices: string[] };
      sent.push(body);
      const user = new URL(route.request().url()).pathname.split('/').pop()!;
      await route.fulfill({ json: { user, access: body } });
    });

    // it is a section of Settings now (admin only), opened in place; /#/tests/access still works as a direct link
    await page.goto('/#/settings');
    await page.getByTestId('access-section').click();
    await expect(page.locator('.ucard').first()).toBeVisible();
    const bob = page.locator('.ucard').filter({ hasText: 'bob' });
    const carol = page.locator('.ucard').filter({ hasText: 'carol' });
    const alice = page.locator('.ucard').filter({ hasText: 'alice' });
    const chip = (card: typeof bob, name: string) => card.locator('.deckchips .v-chip').filter({ hasText: name });
    const voiceChip = (card: typeof bob, name: string) => card.locator('.voicechips .v-chip').filter({ hasText: name });

    // the admin row has no chips at all
    await expect(alice.getByText('An admin always sees every deck.')).toBeVisible();
    await expect(alice.locator('.deckchips')).toHaveCount(0);
    await expect(alice.locator('.voicechips')).toHaveCount(0);

    // bob: one deck of two, no function; carol: no deck limit, may pick a voice, Google ticked
    await expect(bob.locator('.ustate')).toHaveText('1 deck');
    await expect(chip(bob, 'Minna')).toHaveClass(/v-chip--selected/);
    await expect(chip(bob, 'N4')).not.toHaveClass(/v-chip--selected/);
    await expect(bob.locator('.voicechips')).toHaveCount(0);
    await expect(carol.locator('.ustate')).toHaveText('Every deck');
    await expect(carol.locator('.allchip')).toHaveClass(/all-on/);
    await expect(voiceChip(carol, 'Google')).toHaveClass(/voice-on/);

    // bob: tick the second deck (the two of them are every deck, so "not limited"), and let him choose a voice
    await chip(bob, 'N4').click();
    await expect(bob.locator('.ustate')).toHaveText('Every deck');
    await bob.getByRole('checkbox', { name: 'Choose a voice' }).click({ force: true }); // every voice starts ticked
    await expect(bob.locator('.voicechips .v-chip')).toHaveCount(3);
    await bob.getByRole('button', { name: 'Save' }).click();
    await expect.poll(() => sent).toEqual([{ decks: null, features: { chooseVoice: true }, voices: ['elevenlabs', 'google', 'device'] }]);
    await expect(bob.getByText('Saved')).toBeVisible();

    // carol: one more voice, save the explicit list
    await voiceChip(carol, 'ElevenLabs').click();
    await expect(voiceChip(carol, 'ElevenLabs')).toHaveClass(/voice-on/);
    await carol.getByRole('button', { name: 'Save' }).click();
    await expect.poll(() => sent.at(-1)).toEqual({ decks: null, features: { chooseVoice: true }, voices: ['google', 'elevenlabs'] });
  });

  test('a regular user only gets the lock note', async ({ page, request }) => {
    await openSignedIn(page, request, 'bob');
    await page.goto('/#/tests/access');
    await expect(page.getByText('Only an admin can see the results.')).toBeVisible();
    await expect(page.locator('.ucard')).toHaveCount(0);
  });
});
