// Build step 10 acceptance: the Executive and Pathway views, the sample RA1 structure (spec 13.2
// when real data is missing), counterparts' limited view, and the Slow 3G budget (spec 13.3,
// decision 41).
import { expect, test } from '@playwright/test';
import { createAccount, sampleData, signIn } from './helpers';

test('the Executive view: a card per reform, programme-wide milestones apart, data as of, the trend', async ({ page }) => {
  const viewer = await createAccount('exviewer', { role: 'viewer_internal' });
  await signIn(page, viewer);
  await expect(page).toHaveURL(/\/executive$/);
  for (const reform of ['RA1', 'RA2', 'RA3']) await expect(page.locator(`[data-reform="${reform}"]`)).toBeVisible();
  await expect(page.locator('[data-reform="RA1"]')).toContainText('Open high risks');
  await expect(page.getByTestId('as-of')).toContainText('items have not been confirmed for over 30 days');
  await expect(page.getByRole('heading', { name: 'Programme-wide milestones' })).toBeVisible();
  await expect(page.getByRole('heading', { name: "Escalations at level 3 (Programme Director's list)" })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Quality score of updates, by month' })).toBeVisible();
  await page.locator('[data-reform="RA2"]').getByRole('link', { name: 'See the pathway' }).click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA2$/);
});

test('the Pathway view: eight stages per reform, the drill down, and filters', async ({ page }) => {
  const viewer = await createAccount('pwviewer', { role: 'viewer_internal' });
  await signIn(page, viewer);
  await page.goto('/pathway?reform=RA1');
  await expect(page.locator('[data-reform="RA1"] .stage')).toHaveCount(8);
  await expect(page.locator('[data-reform="RA2"]')).toHaveCount(0);
  await expect(page.locator('[data-reform="programme"]')).toHaveCount(0);

  await page.goto('/pathway');
  await expect(page.locator('[data-reform="programme"]')).toBeVisible();
  await page.getByLabel('Reform', { exact: true }).selectOption('RA3');
  await page.getByLabel('Status', { exact: true }).selectOption('complete');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/reform=RA3/);
  const items = page.locator('[data-reform="RA3"] [data-item]');
  const count = await items.count();
  for (let i = 0; i < count; i++) await expect(items.nth(i).locator('.rag')).toHaveText('Blue');
});

test('the sample RA1 structure shows end to end, labelled Sample everywhere, and is removed cleanly', async ({ page }) => {
  await sampleData('load');
  try {
    const viewer = await createAccount('smviewer', { role: 'viewer_internal' });
    await signIn(page, viewer);
    await page.goto('/pathway?reform=RA1');
    const ra1 = page.locator('[data-reform="RA1"]');
    await expect(ra1.locator('.notice')).toContainText('sample workstreams (placeholders)');
    await expect(ra1.locator('details.level > summary').filter({ hasText: 'Workstream' })).toHaveCount(2);
    for (const id of ['DL-RA1-001', 'AC-RA1-0001', 'MS-901']) await expect(ra1).toContainText(id);
    await expect(ra1.locator('[data-item="MS-901"]')).toContainText('Owner: Sample owner A');
    await expect(ra1.locator('[data-item="MS-901"] .sample')).toHaveText('Sample');
    await expect(page.locator('[data-reform="RA1"] .sample').first()).toBeVisible();
    await page.goto('/executive');
    await expect(page.locator('[data-reform="RA1"] .sample')).toHaveText('Sample');
    await page.goto('/items/milestone/MS-901');
    await expect(page.getByRole('heading', { level: 1 }).locator('.sample')).toHaveText('Sample');
  } finally {
    await sampleData('remove');
  }
  await page.goto('/pathway?reform=RA1');
  await expect(page.locator('[data-reform="RA1"]')).not.toContainText('MS-901');
});

test('a government counterpart sees their reform only, without risks or decisions', async ({ page }) => {
  const counterpart = await createAccount('excounterpart', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] });
  await signIn(page, counterpart);
  await page.goto('/executive');
  await expect(page.locator('[data-reform]')).toHaveCount(1);
  await expect(page.locator('[data-reform="RA1"]')).not.toContainText('Open high risks');
  await expect(page.locator('main')).toContainText('Risks and decisions are not shown to government counterparts.');
});

test.describe('on a phone over Slow 3G (decision 41)', () => {
  // My items as a reform lead's "My reforms": the hero ring and a full table (docs/08 v0.2).
  for (const path of ['/executive', '/pathway', '/portfolio', '/risks', '/merl', '/governance', '/my-items?tab=reforms']) {
    test(`${path} is usable within 8 seconds, under 150 KB, with only the shared shortcut script`, async ({ browser }) => {
      const viewer = path.startsWith('/my-items')
        ? await createAccount('3gmyitems', { role: 'reform_lead', scope: ['RA1', 'RA2', 'RA3'].map((reformId) => ({ reformId, canApprove: true })) })
        : await createAccount(`3g${path.slice(1, 4)}`, { role: 'viewer_internal' });
      const signInContext = await browser.newContext();
      await signIn(await signInContext.newPage(), viewer);
      const cookies = await signInContext.cookies();
      await signInContext.close();

      const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      await context.addCookies(cookies);
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      // Chrome DevTools' "Slow 3G": 2 s latency, 400 kbit/s each way.
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 2000, downloadThroughput: 50_000, uploadThroughput: 50_000 });
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

      await page.goto(path, { waitUntil: 'load', timeout: 30_000 });
      const measured = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
        const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
        return {
          loadMs: nav.loadEventEnd - nav.startTime,
          bytes: nav.transferSize + resources.reduce((sum, r) => sum + r.transferSize, 0),
          // The one shared script (decision 70): module scripts the page loads, and their size.
          scripts: [...document.scripts].filter((s) => s.type !== 'application/json').length,
          scriptBytes: resources.filter((r) => r.initiatorType === 'script').reduce((sum, r) => sum + r.transferSize, 0),
        };
      });
      console.log(`${path} on Slow 3G: ${Math.round(measured.loadMs)} ms, ${Math.round(measured.bytes / 1024)} KB, ${measured.scripts} script (${measured.scriptBytes} bytes)`);
      expect(measured.loadMs).toBeLessThan(8000);
      expect(measured.bytes).toBeLessThan(150 * 1024);
      expect(measured.scripts).toBeLessThanOrEqual(1);
      expect(measured.scriptBytes).toBeLessThan(2 * 1024);
      await context.close();
    });
  }
});
