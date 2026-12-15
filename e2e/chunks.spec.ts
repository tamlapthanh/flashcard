import { expect, openSignedIn, test } from './fixtures';

/*
 * Screens loaded on demand (router.ts): when a screen's file is gone (an open page of an old build after a deploy),
 * the app reloads once to the new build at that screen, and does not reload forever when the file stays missing.
 */
for (const { name, failures, opens } of [
  { name: 'a missing screen file: the app reloads once and opens the screen', failures: 1, opens: true },
  { name: 'a screen file that stays missing does not reload in a loop', failures: Infinity, opens: false }
]) {
  test(name, async ({ page, request }) => {
    test.slow();
    await openSignedIn(page, request, 'alice');
    let asked = 0;
    await page.route(/\/views\/StatsView\.vue(\?t=\d+)?$/, (route) => (++asked <= failures ? route.abort() : route.continue()));
    let loads = 0;
    page.on('load', () => loads++);
    await page.evaluate(() => (window.location.hash = '/stats'));
    await expect.poll(() => asked, { timeout: 30_000 }).toBe(2);
    if (opens) {
      await expect.poll(() => page.evaluate(() => sessionStorage.getItem('flashmobile.chunkReload')), { timeout: 30_000 }).toBeNull();
    } else {
      await page.waitForTimeout(3000); // time for a loop to show itself
      expect(asked).toBe(2);
    }
    expect(loads).toBe(1);
    expect(page.url()).toContain('#/stats');
  });
}
