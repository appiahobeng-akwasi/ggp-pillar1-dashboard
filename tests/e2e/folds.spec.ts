// Folding sections (decision 120): the viewer folds a section away and opens it again; the choice
// is remembered for that page; Expand all and Collapse all work without JavaScript; sample data
// stays labelled on a folded Executive card.
import { expect, test } from '@playwright/test';
import { createAccount, sampleData, signIn } from './helpers';

test('a folded section stays folded on that page, and Expand all / Collapse all work', async ({ page }) => {
  await signIn(page, await createAccount('folder', { role: 'viewer_internal' }));
  await page.goto('/pathway?reform=RA1');
  const delivery = page.locator('details[data-fold="ra1-delivery"]');
  const stages = page.locator('details[data-fold="ra1-stages"]');
  await expect(delivery).toHaveAttribute('open', '');
  await expect(stages).toHaveAttribute('open', '');

  // Fold one away: remembered after a reload; the other stays open.
  await delivery.locator('> summary').click();
  await expect(delivery).not.toHaveAttribute('open');
  // The choice is saved when the browser fires the toggle event, a moment after the click.
  await expect.poll(() => page.evaluate(() => document.cookie)).toContain('folds=ra1-delivery');
  await page.reload();
  await expect(delivery).not.toHaveAttribute('open');
  await expect(stages).toHaveAttribute('open', '');
  // The closed section still says what is in it.
  await expect(delivery.locator('> summary')).toContainText('Workstreams, deliverables, activities and milestones');

  // Collapse all, then Expand all: plain links, remembered for the page.
  await page.getByTestId('fold-all').getByRole('link', { name: 'Collapse all' }).click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA1$/);
  await expect(page.locator('details[data-fold][open]')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('details[data-fold][open]')).toHaveCount(0);
  await page.getByTestId('fold-all').getByRole('link', { name: 'Expand all' }).click();
  await expect(page.locator('details[data-fold]:not([open])')).toHaveCount(0);

  // Another page keeps its own choices.
  await page.goto('/portfolio');
  await expect(page.locator('details[data-fold]:not([open])')).toHaveCount(0);
});

test('a folded Executive panel keeps its Sample label, and the headline figures stay in the tiles', async ({ page }) => {
  // A sample left by a run that was stopped is removed first; a load that fails is a failure.
  await sampleData('remove');
  await sampleData('load');
  try {
    await signIn(page, await createAccount('folder2', { role: 'viewer_internal' }));
    await page.goto('/executive');
    const panel = page.locator('details[data-fold="exec-progress"]');
    await panel.locator('> summary').click();
    await expect(page.locator('[data-reform="RA1"]')).toBeHidden();
    await expect(panel.locator('> summary')).toContainText('Sample');
    await expect(page.locator('[data-tile="overdue"] dd')).toHaveText(/^\d+$/);
  } finally {
    await sampleData('remove').catch(() => undefined);
  }
});

test('sections fold without JavaScript', async ({ browser }) => {
  const email = await createAccount('folder3', { role: 'viewer_internal' });
  const withJs = await (await browser.newContext()).newPage();
  await signIn(withJs, email);
  const cookies = await withJs.context().cookies();
  const context = await browser.newContext({ javaScriptEnabled: false });
  await context.addCookies(cookies);
  const page = await context.newPage();
  await page.goto('/merl?tab=breakdowns');
  const first = page.locator('details[data-fold]').first();
  await expect(first).toHaveAttribute('open', '');
  await first.locator('> summary').click();
  await expect(first).not.toHaveAttribute('open');
  await context.close();
});
