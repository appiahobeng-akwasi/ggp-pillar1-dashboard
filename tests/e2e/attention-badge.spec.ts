// A folded section or folder with things that need attention shows a red count (decision 170).
import { expect, test } from '@playwright/test';
import { addInstrument, addMilestone, addWorkstream, createAccount, query, removeTestRecords, signIn } from './helpers';

test.afterEach(removeTestRecords);

test('a folded Executive panel shows how many overdue milestones it holds; open, the badge goes', async ({ page }) => {
  await addMilestone('MS-897', 'RA2', null); // due 15 Sept 2026: overdue
  await signIn(page, await createAccount('badgeexec', { role: 'viewer_internal' }));
  await page.goto('/executive');
  const panel = page.getByTestId('milestone-lists').locator('details.fold');
  const badge = panel.locator('> summary .fold-badge');
  // Open: what the badge would count is in view, so it is hidden.
  await expect(panel).toHaveAttribute('open', '');
  await expect(badge).toBeHidden();
  const overdue = await page.locator('table.xp-ms').getByText(/days? late/).count();
  expect(overdue).toBeGreaterThan(0);

  await panel.locator('> summary').click();
  await expect(panel).not.toHaveAttribute('open', '');
  await expect(badge).toBeVisible();
  const shown = Number(await badge.getAttribute('data-count'));
  expect(shown).toBeGreaterThanOrEqual(overdue);
  await expect(badge.locator('[aria-hidden="true"]')).toHaveText(shown > 99 ? '99+' : String(shown));
  // Screen readers hear it in words, one or many.
  await expect(badge.locator('.visually-hidden')).toHaveText(shown === 1 ? '1 needs your attention' : `${shown} need your attention`);
  // The badge is red with white figures, like a phone's app badge.
  const colour = await badge.evaluate((el) => getComputedStyle(el).color);
  expect(colour).toBe('rgb(255, 255, 255)');

  // Reopened, it goes again.
  await panel.locator('> summary').click();
  await expect(badge).toBeHidden();
});

test('a closed instrument folder on Pathway shows its overdue items; a folder with none shows no badge', async ({ page }) => {
  const ws = await addWorkstream('WS-RA2-89', 'RA2');
  const late = await addInstrument('DL-RA2-890', ws.id);
  const fine = await addInstrument('DL-RA2-891', ws.id);
  await addMilestone('MS-898', 'RA2', null, { deliverable_id: late.id });
  await addMilestone('MS-899', 'RA2', null, { deliverable_id: late.id, planned_date: '2026-10-01' });
  await addMilestone('MS-896', 'RA2', null, { deliverable_id: fine.id, planned_date: '2027-12-31' });
  await signIn(page, await createAccount('badgepath', { role: 'viewer_internal' }));
  await page.goto('/pathway?reform=RA2');
  const folder = (id: string) => page.locator('details.group-inner', { has: page.locator('.group-id', { hasText: id }) });
  await expect(folder(late.id)).not.toHaveAttribute('open', '');
  await expect(folder(late.id).locator('> summary .fold-badge')).toHaveAttribute('data-count', '2');
  await expect(folder(late.id).locator('> summary .fold-badge')).toBeVisible();
  await expect(folder(fine.id).locator('.fold-badge')).toHaveCount(0);
  // The workstream folder above them counts the same two, and is open, so its badge is hidden.
  const group = page.locator('details.group:not(.group-inner)', { has: page.locator('.group-id', { hasText: ws.id }) });
  await expect(group.locator('> summary .fold-badge')).toHaveAttribute('data-count', '2');
  await expect(group.locator('> summary .fold-badge')).toBeHidden();
  await folder(late.id).locator('> summary').click();
  await expect(folder(late.id).locator('> summary .fold-badge')).toBeHidden();
});

test('an item both blocked and overdue counts once on the Bottlenecks badge and tab', async ({ page }) => {
  await addMilestone('MS-895', 'RA2', null, { blocker: 'Waiting for the ministry to sign' }); // overdue and blocked
  await signIn(page, await createAccount('badgerisk', { role: 'viewer_internal' }));
  await page.goto('/risks?tab=bottlenecks&reform=RA2');
  const [stuck] = await query<{ n: number }>(
    `select count(*)::int as n from v_delivery_flags
      where reform_id = 'RA2' and status not in ('complete', 'cancelled') and (nullif(trim(blocker), '') is not null or days_overdue > 0)`,
  );
  expect(stuck!.n).toBeGreaterThan(0);
  const badge = page.locator('.bottleneck-card details.fold').first().locator('> summary .fold-badge');
  await expect(badge).toHaveAttribute('data-count', String(stuck!.n));
  await expect(page.locator('a[data-tab="bottlenecks"] .tab-pill')).toHaveText(String(stuck!.n));
});
