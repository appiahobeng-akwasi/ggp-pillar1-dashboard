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

// The menu's logo is on every page, so on a slow line it must cost nothing until it is seen
// (decision 41): a phone's menu is closed, and each page there has 150 KB for everything.
test("the menu's logo is not fetched on a phone until the menu opens; a narrow menu shows the round mark", async ({ browser }) => {
  const account = await createAccount('cvmenu', { role: 'viewer_internal' });
  const signInContext = await browser.newContext();
  await signIn(await signInContext.newPage(), account);
  const cookies = await signInContext.cookies();
  await signInContext.close();
  // Each width starts in a browser that has fetched nothing yet: one that holds the logo already
  // shows it at once, at no cost, and would prove nothing. Help has no logo of its own.
  const open = async (width: number, height: number) => {
    const context = await browser.newContext({ viewport: { width, height } });
    await context.addCookies(cookies);
    const page = await context.newPage();
    await page.goto('/help', { waitUntil: 'load' });
    const logo = page.locator('#menu .brand-logo img');
    const shown = () => logo.evaluate((img) => ({ width: (img as HTMLImageElement).naturalWidth, file: (img as HTMLImageElement).currentSrc.replace(/^.*\//, '') }));
    const fetched = () => page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((name) => name.includes('/brand/')).map((name) => name.replace(/^.*\//, '')));
    return { context, page, logo, shown, fetched };
  };

  // A phone: the menu is closed. Nothing of the logo is fetched, and none of it is inside the page.
  const phone = await open(375, 812);
  await expect(phone.logo).toBeHidden();
  expect(await phone.fetched()).toEqual([]);
  expect((await phone.shown()).width).toBe(0);
  expect(await phone.page.content()).not.toContain('data:image/');
  // Opening the menu fetches it and shows it.
  await phone.page.locator('a[href="#menu"]').click();
  await expect(phone.logo).toBeVisible();
  await expect.poll(async () => (await phone.shown()).width).toBe(504);
  expect(await phone.fetched()).toEqual(['croissance-verte.webp']);
  await phone.context.close();

  // A tablet: the menu is narrowed to icons and shows the round mark alone, and fetches only that.
  const tablet = await open(900, 900);
  await expect(tablet.logo).toBeVisible();
  await expect.poll(async () => (await tablet.shown()).width).toBe(142);
  expect((await tablet.shown()).file).toBe('croissance-verte-mark.webp');
  expect(await tablet.fetched()).toEqual(['croissance-verte-mark.webp']);
  await tablet.context.close();

  // A wide screen: the whole logo.
  const wide = await open(1400, 900);
  await expect(wide.logo).toBeVisible();
  await expect.poll(async () => (await wide.shown()).width).toBe(504);
  expect(await wide.fetched()).toEqual(['croissance-verte.webp']);
  await wide.context.close();
});
