import { apiPutSettings, apiSettings, expect, test } from './fixtures';

test.describe('login', () => {
  test('wrong password shows an error and stays on the login screen', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Username').fill('alice');
    await page.getByLabel('Password', { exact: true }).fill('wrong');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toContainText('Wrong username or password');
    await expect(page).toHaveURL(/#\/login/);
  });

  test('correct password opens the deck screen and sign out returns to login', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Username').fill('alice');
    await page.getByLabel('Password', { exact: true }).fill('pw1');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('.deck').first()).toBeVisible(); // the deck screen

    await page.getByRole('button', { name: 'Open the menu' }).click();
    await expect(page.getByText(/alice/)).toBeVisible();
    await page.getByText('Sign out').click();
    await expect(page).toHaveURL(/#\/login/);
  });

  test('a signed-out visitor is redirected from /study to login', async ({ page }) => {
    await page.goto('/#/study');
    await expect(page).toHaveURL(/#\/login/);
  });

  test('the login screen can be read in Vietnamese or English', async ({ page }) => {
    await page.goto('/#/login');
    await page.getByRole('button', { name: 'Tiếng Việt' }).click();
    await expect(page.getByLabel('Tên đăng nhập')).toBeVisible();
    await expect(page.getByTestId('login-submit')).toHaveText('Đăng nhập');
    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.getByTestId('login-submit')).toHaveText('Sign in');
  });

  test('the language chosen at login becomes the account language', async ({ page, request }) => {
    await apiPutSettings(request, 'bob', { language: 'en' }); // bob's saved language is English
    await page.goto('/#/login');
    await page.getByRole('button', { name: 'Tiếng Việt' }).click();
    await page.getByLabel('Tên đăng nhập').fill('bob');
    await page.getByLabel('Mật khẩu', { exact: true }).fill('pw2');
    await page.getByTestId('login-submit').click();
    await expect(page).not.toHaveURL(/#\/login/);
    await expect(page.getByRole('button', { name: 'Mở menu' })).toBeVisible(); // the app itself is in Vietnamese
    await expect.poll(async () => (await apiSettings(request, 'bob')).settings?.language, { timeout: 15_000 }).toBe('vi');
    await apiPutSettings(request, 'bob', {}); // leave bob as the other specs expect
  });

  test('a new person can create an account and is signed in at once', async ({ page }) => {
    const name = `new${Date.now().toString(36)}`; // unique in this run, a valid lower-case login name
    await page.goto('/#/login');
    await expect(page.getByTestId('login-switch')).toHaveText('Create an account');
    await page.getByTestId('login-switch').click();
    await expect(page.getByTestId('login-submit')).toHaveText('Create account');
    await expect(page.getByText(/6–200 characters/)).toBeVisible();
    await page.getByLabel('Username').fill(name);
    await page.getByLabel('Password', { exact: true }).fill('secret1');
    await page.getByTestId('login-submit').click();
    // signed in: the app leaves the login screen; the e2e server has no default decks for a new person
    await expect(page).not.toHaveURL(/#\/login/);
    await expect(page.getByText('No deck is available to you. Ask the admin for access.')).toBeVisible();
  });
});
