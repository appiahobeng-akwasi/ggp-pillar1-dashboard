// The chart views (decision 87): each view leads with its charts, each chart says in words what
// it shows (a label, or the numbers beside it), and the exact numbers are one click away.
import { expect, test } from '@playwright/test';
import { addMilestone, addReadiness, createAccount, removeTestRecords, signIn, signInAdmin } from './helpers';

// Records of this file's own: milestone MS-895 and readiness assessment RD-895.
test.afterEach(removeTestRecords);

test('Executive (decisions 115 and 130): per reform, the share completed, the overdue count and an eight-stage track that names its stages', async ({ page }) => {
  await signIn(page, await createAccount('chartexec', { role: 'viewer_internal' }));
  await page.goto('/executive');
  for (const reform of ['RA1', 'RA2', 'RA3']) {
    const card = page.locator(`[data-reform="${reform}"]`);
    await expect(card.locator('[data-count="overdue"]')).toHaveText(/^\d+ overdue$/);
    await expect(card.locator('.stage-track li')).toHaveCount(8);
    // The bar says its share in words, and the count beside it gives the numbers. (The reform's
    // own bar: its workstreams have bars of their own underneath, decision 145.)
    const bar = card.locator('.xp-mid');
    await expect(bar.getByRole('img', { name: /% of milestones completed|No milestones yet/ }).or(bar.getByText('No milestones yet'))).toBeVisible();
    await expect(card.locator('.xp-count strong')).toHaveText(/^\d+ \/ \d+$/);
    await expect(card.getByRole('list', { name: new RegExp(`Pathway stages for ${reform}`) })).toBeVisible();
  }
  // Each reform's icon suits it (decision 146): a coin for finance, an umbrella for insurance, a sprout for the value chains.
  for (const [reform, icon] of Object.entries({ RA1: 'coin', RA2: 'umbrella', RA3: 'sprout' })) {
    await expect(page.locator(`[data-reform="${reform}"] .reform-chip svg`)).toHaveAttribute('data-icon', icon);
  }
  // The quality chart says what it shows, with the numbers in a table for screen readers.
  const quality = page.getByRole('img', { name: /quality/i });
  await expect(quality).toBeVisible();
  await expect(quality.locator('g text')).toHaveText(['100', '80', '60', '40', '20', '0']);
});

test('Portfolio, Risks and Governance lead with their charts', async ({ page }) => {
  // A readiness assessment for the gauges, and an overdue item with no owner for the bottleneck chart.
  await addReadiness('RD-895', 'RA1', { political_commitment: 'high', institutional_ownership: 'high', technical_readiness: 'medium', financial_readiness: 'medium', stakeholder_alignment: 'medium', implementation_capacity: 'medium' });
  await addMilestone('MS-895', 'RA1', null);
  await signIn(page, await createAccount('chartviews', { role: 'viewer_internal' }));
  await page.goto('/portfolio');
  // Readiness is shown as a proposed method until question 12 is settled.
  await expect(page.getByTestId('readiness-gauges')).toContainText('Proposed method, not confirmed');

  await page.goto('/risks');
  await expect(page.getByTestId('risk-levels')).toHaveAttribute('aria-label', /Open risks by level: \d+ high, \d+ medium, \d+ low\./);
  await page.goto('/risks?tab=bottlenecks');
  // The bottleneck table is behind "Show the numbers" and opens on request.
  const numbers = page.getByTestId('bottlenecks-owner-numbers');
  await expect(numbers.getByRole('table')).toBeHidden();
  await numbers.getByText('Show the numbers').click();
  await expect(numbers.getByRole('table')).toBeVisible();

  await page.goto('/governance');
  await expect(page.getByTestId('follow-ups-overdue')).toContainText(/\d+/);
});

test('MERL shows progress to the Year 1 target only when it can be worked out', async ({ page }) => {
  await signIn(page, await createAccount('chartmerl', { role: 'viewer_internal' }));
  await page.goto('/merl');
  // Indicators with a numeric baseline, target and value get a bar; text such as "TBC" never shows as a number.
  await expect(page.getByTestId('progress').first()).toContainText('of the way to the Year 1 target');
  await expect(page.getByTestId('indicators')).not.toContainText('NaN');
});

test('the data quality pages show the score and pass rate as rings', async ({ page }) => {
  await signInAdmin(page, await createAccount('chartdq', { role: 'programme_admin' }));
  await page.goto('/admin/data-quality');
  await expect(page.getByTestId('figures').getByRole('img').first()).toHaveAttribute('aria-label', /.+/);
  await page.goto('/my-data-quality');
  await expect(page.getByTestId('pass-rate')).toBeVisible();
});
