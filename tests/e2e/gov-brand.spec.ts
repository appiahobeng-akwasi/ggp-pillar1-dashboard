// The government's logo (decision 182): on the sign-in page and Executive, in colour on a light
// page and in white in the dark theme (the charte forbids the coloured emblem on dark), with only
// the image in use downloaded; on the executive report in white.
import { expect, test } from '@playwright/test';
import { createAccount, signIn } from './helpers';

test('the sign-in page shows the logo in colour, and only the colour emblem is downloaded', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  await page.goto('/sign-in');
  const logo = page.getByTestId('gov-lockup');
  await expect(logo.getByRole('img', { name: 'République démocratique du Congo, le Gouvernement: Green Growth Programme' })).toBeVisible();
  await expect(logo.locator('.gov-title')).toHaveText('Green GrowthProgramme');
  const emblem = logo.locator('img.gov-emblem');
  await expect.poll(() => emblem.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  // At least 53 px tall on screen (charte p. 23).
  expect((await emblem.boundingBox())!.height).toBeGreaterThanOrEqual(53);
  expect(asked).toContain('/brand/gov-emblem.webp');
  expect(asked).not.toContain('/brand/gov-emblem-white.webp');

  // In French, the programme's French name.
  await page.locator('.lang-switch button[value="fr"]').first().click();
  await expect(page.getByTestId('gov-lockup').locator('.gov-title')).toHaveText('Programme decroissance verte');
});

test('in the dark theme the logo turns white; Executive and the report carry it too', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/sign-in');
  const content = await page.getByTestId('gov-lockup').locator('img.gov-emblem').evaluate((img) => getComputedStyle(img).content);
  expect(content).toContain('/brand/gov-emblem-white.webp');
  await page.emulateMedia({ colorScheme: 'light' });

  await signIn(page, await createAccount('govbrand', { role: 'viewer_internal' }));
  await page.goto('/executive');
  await expect(page.getByTestId('gov-lockup')).toBeVisible();
  await page.goto('/reports/executive');
  await expect(page.locator('.xreport .gov-lockup.gov-white')).toBeVisible();
  await expect(page.locator('.xreport .gov-strip')).toHaveCount(1);
});
