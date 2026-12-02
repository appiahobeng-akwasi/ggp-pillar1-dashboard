// The programme's logo, Croissance Verte | RDC (decision 186), on the sign-in page, Executive and the home page,
// in both languages, on a white card in the dark theme, and on the executive report.
import { expect, test } from '@playwright/test';
import { createAccount, signIn } from './helpers';

test('the sign-in page shows the logo, described in the reader\'s language', async ({ page }) => {
  await page.goto('/sign-in');
  const logo = page.getByTestId('programme-logo').locator('img');
  await expect(logo).toHaveAttribute('src', '/brand/croissance-verte.webp');
  await expect(logo).toHaveAttribute('alt', 'Croissance Verte RDC logo');
  expect(await logo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.locator('.lang-switch button[value="fr"]').click();
  await expect(page.getByTestId('programme-logo').locator('img')).toHaveAttribute('alt', 'Logo Croissance Verte RDC');
});

test('in the dark theme the logo sits on a white card', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/sign-in');
  const background = await page.getByTestId('programme-logo').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(background).toBe('rgb(255, 255, 255)');
});

test('Executive and the executive report carry the logo', async ({ page }) => {
  await signIn(page, await createAccount('cvlogo', { role: 'viewer_internal' }));
  await page.goto('/executive');
  await expect(page.getByTestId('programme-logo')).toBeVisible();
  // The programme's logo is the only mark: no leaf before the page title.
  await expect(page.locator('.report-heading svg')).toHaveCount(0);
  // At tablet width the title keeps the full width: no column is left over for an icon.
  await page.setViewportSize({ width: 900, height: 900 });
  const title = page.locator('.report-heading h1');
  expect((await title.boundingBox())!.height).toBeLessThan(100);
  expect((await title.boundingBox())!.width).toBeGreaterThan(300);
  await page.goto('/reports/executive');
  await expect(page.locator('.xreport .cv-logo img')).toBeVisible();
  await expect(page.locator('.xreport .gov-strip')).toHaveCount(0);
});

test('the home page carries the logo on its white card, in the green band, in either theme (decision 193)', async ({ page }) => {
  await signIn(page, await createAccount('cvhome', { role: 'viewer_internal' }));
  await page.goto('/home');
  const logo = page.getByTestId('home-hero').getByTestId('programme-logo');
  await expect(logo.locator('img')).toHaveAttribute('src', '/brand/croissance-verte.webp');
  expect(await logo.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await logo.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
});
