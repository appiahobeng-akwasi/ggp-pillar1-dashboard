// Light and dark (decisions 129 and 134): the site follows the device until someone chooses, then
// keeps that choice on this device; the switch works signed out and without JavaScript; printing
// is always light.
import { expect, test } from '@playwright/test';
import { createAccount, signIn } from './helpers';

const background = (page: import('@playwright/test').Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('on a light device the site is white until someone switches to dark; the choice follows them from page to page', async ({ page }) => {
  await signIn(page, await createAccount('theme1', { role: 'viewer_internal' }));
  await page.goto('/executive');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
  expect(await background(page)).toBe('rgb(255, 255, 255)');

  await page.getByRole('banner').getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page).toHaveURL(/\/executive$/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await background(page)).toBe('rgb(13, 17, 27)');
  // Text stays readable: the page's text colour is light on the dark page.
  expect(await page.evaluate(() => getComputedStyle(document.body).color)).toBe('rgb(231, 235, 243)');

  await page.goto('/risks');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('banner').getByRole('button', { name: 'Switch to light mode' }).click();
  // Light is now a saved choice, not just the device's setting.
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await background(page)).toBe('rgb(255, 255, 255)');
});

test.describe('on a device set to dark (decision 134)', () => {
  test.use({ colorScheme: 'dark' });

  test('the site is dark with no choice saved and offers light; a saved choice of light then wins over the device', async ({ page }) => {
    await signIn(page, await createAccount('theme3', { role: 'viewer_internal' }));
    await page.goto('/executive');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
    expect(await background(page)).toBe('rgb(13, 17, 27)');
    expect(await page.evaluate(() => getComputedStyle(document.body).color)).toBe('rgb(231, 235, 243)');
    // Only the button for the other theme is shown, and only it is read out.
    const banner = page.getByRole('banner');
    await expect(banner.getByRole('button', { name: 'Switch to light mode' })).toBeVisible();
    await expect(banner.getByRole('button', { name: 'Switch to dark mode' })).toHaveCount(0);

    await banner.getByRole('button', { name: 'Switch to light mode' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(await background(page)).toBe('rgb(255, 255, 255)');
    await page.goto('/pathway');
    expect(await background(page)).toBe('rgb(255, 255, 255)');
    await expect(page.getByRole('banner').getByRole('button', { name: 'Switch to dark mode' })).toBeVisible();
  });

  test('the sign-in page follows the device too, before anyone has signed in', async ({ page }) => {
    await page.goto('/sign-in');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
    expect(await background(page)).toBe('rgb(13, 17, 27)');
  });
});

test('a page printed from the dark theme prints dark text on white', async ({ page, context }) => {
  await signIn(page, await createAccount('theme4', { role: 'viewer_internal' }));
  await context.addCookies([{ name: 'theme', value: 'dark', url: page.url() }]);
  await page.goto('/executive');
  expect(await background(page)).toBe('rgb(13, 17, 27)');
  await page.emulateMedia({ media: 'print' });
  expect(await background(page)).toBe('rgb(255, 255, 255)');
  expect(await page.evaluate(() => getComputedStyle(document.body).color)).toBe('rgb(34, 43, 58)');
});

test('the switch speaks French, and keeps the filters of the page it was used on', async ({ page }) => {
  await signIn(page, await createAccount('theme2', { role: 'viewer_internal' }));
  await page.goto('/executive?reform=RA2');
  await page.getByRole('banner').getByRole('button', { name: 'FR', exact: true }).click();
  await page.getByRole('banner').getByRole('button', { name: 'Passer au mode sombre' }).click();
  await expect(page).toHaveURL(/\/executive\?reform=RA2$/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('the switch works signed out and without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const cookie = (await context.cookies()).find((c) => c.name === 'theme');
  expect(cookie?.value).toBe('dark');
  expect(cookie?.httpOnly).toBe(true);
  await context.close();
});

test('anything that is not light or dark is refused, and cannot send the reader elsewhere', async ({ request }) => {
  const bad = await request.post('/api/theme', { form: { theme: 'neon', return_to: '/executive' }, maxRedirects: 0 });
  expect(bad.status()).toBe(400);
  const away = await request.post('/api/theme', { form: { theme: 'dark', return_to: 'https://example.com/' }, maxRedirects: 0 });
  expect(away.status()).toBe(303);
  expect(away.headers()['location']).not.toContain('example.com');
});
