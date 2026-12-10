// End-to-end acceptance for PR 4: Last 30 days review summary, log retention setting,
// self-service sign-in history on /account, and "What we record and why" on /help
// (decisions 219 and 220). Runs in CI against local Supabase only.
import { expect, test } from '@playwright/test';
import { createAccount, query, signIn, signInAdmin } from './helpers';

test.afterAll(async () => {
  // Always restore log_retention to its 24-month default (decision 223).
  await query("update log_retention set access_events_keep_months = 24 where setting_key = 'default'");
});

test('super admin sees Last 30 days summary, updates and clears log retention, and sees the change in Changes', async ({ browser }) => {
  const superAdmin = await createAccount('retsuper', { role: 'super_admin' });
  const page = await (await browser.newContext()).newPage();
  await signInAdmin(page, superAdmin);

  await page.goto('/admin/activity');

  // Last 30 days summary box is visible with linked counts and flags area.
  const review = page.getByTestId('activity-review');
  await expect(review).toBeVisible();
  await expect(review.getByRole('heading', { name: 'Last 30 days' })).toBeVisible();
  await expect(review.getByTestId('review-stat-sign-ins')).toBeVisible();
  await expect(review.getByTestId('review-coverage')).toBeVisible();
  await expect(review.getByTestId('review-flags')).toBeVisible();
  await expect(review.getByTestId('review-flags')).toHaveAttribute('data-coverage', 'clean');

  // Clicking a summary figure opens the filtered Sign-ins tab.
  await review.getByTestId('review-stat-sign-ins').click();
  await expect(page).toHaveURL(/tab=sign_ins/);
  await expect(page).toHaveURL(/event=sign_in/);

  // Return to /admin/activity and verify 24-month default, then update to 12 months.
  await page.goto('/admin/activity');
  const retention = page.getByTestId('log-retention');
  await expect(retention.getByTestId('retention-status')).toContainText('older than 24 months');

  const form = retention.getByTestId('retention-form');
  await form.locator('input[name="access_events_keep_months"]').fill('12');
  await form.getByRole('button', { name: 'Save' }).click();

  await expect(page).toHaveURL(/retention=saved/);
  await expect(retention.getByTestId('retention-saved')).toBeVisible();
  await expect(retention.getByTestId('retention-status')).toContainText('older than 12 months');

  // Verify the change was audited on the Changes tab.
  await page.goto('/admin/activity?table=log_retention');
  await expect(page.getByTestId('activity-changes')).toContainText('access_events_keep_months');

  // Clear retention to blank ("keep everything"), then restore to 24 months.
  await page.getByTestId('retention-form').locator('input[name="access_events_keep_months"]').fill('');
  await page.getByTestId('retention-form').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('retention-status')).toContainText('kept indefinitely');

  await page.getByTestId('retention-form').locator('input[name="access_events_keep_months"]').fill('24');
  await page.getByTestId('retention-form').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('retention-status')).toContainText('older than 24 months');
});

test('programme admin sees log retention read-only and cannot POST a change', async ({ browser }) => {
  const progAdmin = await createAccount('retprog', { role: 'programme_admin' });
  const page = await (await browser.newContext()).newPage();
  await signInAdmin(page, progAdmin);

  await page.goto('/admin/activity');
  await expect(page.getByTestId('activity-review')).toBeVisible();
  await expect(page.getByTestId('retention-form')).toHaveCount(0);
  await expect(page.getByTestId('retention-readonly')).toBeVisible();

  const res = await page.request.post('/admin/activity', {
    form: { access_events_keep_months: '6' },
  });
  expect(res.status()).toBe(403);
});

test('a user sees their own recent sign-in on /account and the recording notice on /help in EN and FR at 320 px', async ({ browser }) => {
  const contrib = await createAccount('histcontrib', {
    role: 'contributor',
    scope: [{ reformId: 'RA1', canApprove: false }],
  });
  const page = await (await browser.newContext()).newPage();
  await signIn(page, contrib);

  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/account');
  const history = page.getByTestId('sign-in-history');
  await expect(history).toBeVisible();
  await expect(history.locator('tr[data-event-type="sign_in"]').first()).toBeVisible();
  const accountOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(accountOverflow).toBeLessThanOrEqual(0);

  // Help page shows "What we record and why" in English and French without overflow at 320 px.
  await page.goto('/help');
  const recording = page.getByTestId('help-recording');
  await expect(recording.getByRole('heading', { name: 'What we record and why' })).toBeVisible();
  await expect(recording).toContainText('not for staff performance monitoring');
  await expect(recording.getByRole('link', { name: 'My account' })).toHaveAttribute('href', '/account');
  const helpOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(helpOverflow).toBeLessThanOrEqual(0);

  await page.request.post('/api/lang', { form: { lang: 'fr', return_to: '/help' } });
  await page.goto('/help');
  await expect(page.getByTestId('help-recording').getByRole('heading', { name: 'Ce que nous enregistrons et pourquoi' })).toBeVisible();
});
