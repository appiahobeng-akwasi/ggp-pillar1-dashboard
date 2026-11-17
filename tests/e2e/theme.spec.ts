// Light and dark (decision 129): white by default, dark on request, remembered on this device,
// and the switch works signed out and without JavaScript.
import { expect, test } from '@playwright/test';
import { createAccount, signIn } from './helpers';

const background = (page: import('@playwright/test').Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('the site is white until someone switches to dark; the choice follows them from page to page', async ({ page }) => {
  await signIn(page, await createAccount('theme1', { role: 'viewer_internal' }));
  await page.goto('/executive');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
  expect(await background(page)).toBe('rgb(255, 255, 255)');

  await page.getByRole('banner').getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page).toHaveURL(/\/executive$/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await background(page)).toBe('rgb(14, 19, 17)');
  // Text stays readable: the page's text colour is light on the dark page.
  expect(await page.evaluate(() => getComputedStyle(document.body).color)).toBe('rgb(231, 236, 232)');

  await page.goto('/risks');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('banner').getByRole('button', { name: 'Switch to light mode' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
  expect(await background(page)).toBe('rgb(255, 255, 255)');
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
