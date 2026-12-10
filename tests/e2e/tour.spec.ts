// The getting-started tour and the user guide (decision 174): a new person is pointed to the tour,
// steps through it, finishes it and can download the guide in both languages.
import { expect, test } from '@playwright/test';
import { createAccount, signIn, signInFullScreen } from './helpers';

test('a new contributor takes the tour, finishes it and downloads the user guide', async ({ page }) => {
  await signIn(page, await createAccount('tour', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] }));
  await page.goto('/my-items');
  await expect(page.getByTestId('getting-started')).toContainText('Take the tour of the dashboard');
  await page.getByTestId('nav-help').getByRole('link', { name: 'Tour' }).click();

  // The first step has the narrated video, which waits to be played.
  await expect(page.getByTestId('tour')).toHaveAttribute('data-step', 'welcome');
  await expect(page.getByTestId('tour-video').locator('video')).toHaveAttribute('preload', 'none');
  expect((await page.request.get('/tour/tour-en.mp4', { headers: { range: 'bytes=0-99' } })).ok()).toBe(true);
  expect((await page.request.get('/tour/tour-en.vtt')).ok()).toBe(true);

  // A contributor's tour has sending, not approving.
  await page.getByTestId('tour-next').click();
  await expect(page.getByTestId('tour-progress')).toHaveText(/^Step 2 of \d+$/);
  const steps = await page.locator('nav[aria-label="Steps of the tour"] li').count();
  for (let i = 2; i < steps; i++) await page.getByTestId('tour-next').click();
  await expect(page.getByTestId('tour')).toHaveAttribute('data-step', 'finish');
  await expect(page.getByTestId('tour-guides').getByRole('link')).toHaveCount(2);
  await page.goto('/start?step=approvals');
  await expect(page.getByTestId('tour')).toHaveAttribute('data-step', 'welcome');

  // The home page is the step after the welcome (decisions 193 and 200).
  await page.goto('/start?step=home');
  await expect(page.getByTestId('tour')).toHaveAttribute('data-step', 'home');
  await expect(page.getByTestId('tour')).toContainText('Home: find anything');
  expect((await page.request.get('/tour/en/home.jpg')).ok()).toBe(true);

  // Installing the dashboard as an app has its own step, with the guide's picture of how.
  await page.goto('/start?step=install');
  await expect(page.getByTestId('tour')).toHaveAttribute('data-step', 'install');
  await expect(page.getByTestId('tour')).toContainText('Install it on your phone or computer');
  expect((await page.request.get('/tour/en/install.jpg')).ok()).toBe(true);

  // Finishing clears the reminder, and the guide stays under Help.
  await page.goto('/start?step=finish');
  await page.getByTestId('tour-finish').click();
  await expect(page.getByTestId('tour-finished')).toBeVisible();
  await expect(page.getByTestId('getting-started')).not.toContainText('Take the tour');
  await page.getByTestId('nav-help').getByRole('link', { name: 'User guide' }).click();
  await expect(page.getByTestId('guide-quick-html')).toBeVisible();
  await expect(page.getByTestId('guide-pdf-note')).toBeVisible();
  for (const lang of ['en', 'fr']) {
    const href = await page.getByTestId(`guide-${lang}`).getAttribute('href');
    const file = await page.request.get(href!);
    expect(file.ok()).toBe(true);
    expect(file.headers()['content-type']).toContain('pdf');
  }
});

test('the tour in French', async ({ page }) => {
  await signIn(page, await createAccount('tourfr', { role: 'viewer_internal' }));
  await page.goto('/start');
  await page.locator('header form button', { hasText: 'FR' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Prise en main');
  await expect(page.getByTestId('tour-video').locator('track')).toHaveAttribute('srclang', 'fr');
  await expect(page.getByTestId('tour-progress')).toHaveText(/^Étape 1 sur \d+$/);
});

test('first-time full-screen landing on Executive shows the tour strip and dismisses cleanly (decision 225)', async ({ page }) => {
  await signInFullScreen(page, await createAccount('tourstrip', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] }));
  await expect(page).toHaveURL(/\/executive$/);
  const strip = page.getByTestId('first-run-tour');
  await expect(strip).toBeVisible();
  await expect(strip.getByRole('link', { name: 'Start the tour' })).toHaveAttribute('href', '/start');
  await strip.getByRole('button', { name: 'Not now' }).click();
  await expect(page).toHaveURL(/\/executive$/);
  await expect(page.getByTestId('first-run-tour')).toHaveCount(0);
});
