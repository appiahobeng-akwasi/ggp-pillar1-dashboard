// Delivery actions and planned dates under control (decision 107): row actions in the Pathway
// table, a new planned date only with a reason and someone else's approval, the original plan kept
// and the change recorded, and the exception queue for leads and admins.
import { expect, test } from '@playwright/test';
import { addMilestone, approveAsSecondAdmin, chooseApprover, createAccount, query, removeTestRecords, sendForApproval, signIn, signInAdmin } from './helpers';

// Milestones of this file's own: MS-840 to MS-843.
test.afterEach(removeTestRecords);

// Today in Kinshasa (UTC+1), plus n days.
const inDays = (n: number) => new Date(Date.now() + 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);

test('assign an owner and request a new date from the Pathway row; approval keeps the original plan and records why', async ({ page }) => {
  const email = await createAccount('schedadmin', { role: 'programme_admin' });
  // No named owner, only the institution the source recorded, and planned for 15 Sept 2026.
  await addMilestone('MS-840', 'RA2', null, { status: 'not_started', planned_date: '2026-09-15', owner_text: 'ARCA' });
  await signInAdmin(page, email);

  // The row says who the source recorded, and offers the actions this admin may take.
  await page.goto('/pathway?reform=RA2');
  const row = page.locator('tr[data-item="MS-840"]');
  await expect(row.locator('[data-owner]')).toContainText('Assign owner');
  await expect(row.locator('[data-owner]')).toContainText('Recorded as: ARCA');
  await row.locator('.row-menu summary').click();
  await expect(row.locator('.row-menu')).toContainText('Review item');
  await row.getByRole('link', { name: 'Request a new date' }).click();

  // The card opens on the planned date, in its own section.
  await expect(page).toHaveURL(/\/items\/milestone\/MS-840\?focus=plan$/);
  await expect(page.getByLabel('New planned date')).toBeFocused();
  await page.getByLabel('New planned date').fill('2027-02-15');
  await page.getByLabel('Person who updates this').selectOption({ label: 'E2E schedadmin' });

  // No reason: refused, and the card says why.
  await chooseApprover(page);
  await sendForApproval(page);
  // The point shows as soon as the date is typed (decision 207), so wait for the server's answer itself.
  await expect(page.locator('#card-status')).toContainText('Not sent yet');
  await expect(page.locator('[data-hint-for="date_change_reason"]')).toContainText('The planned date changes, so say why');

  await page.getByLabel('Why the plan changes').fill('The central bank asked for a second review of the draft.');
  await page.getByLabel('What it affects (other items, decisions, the next stage)').fill('Validation moves to Q1 2027.');
  await page.getByLabel('Next action').fill('Send the revised draft to the central bank');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toBeVisible();

  const [submission] = await query<{ id: string }>(
    `select s.submission_id::text as id from submissions s join app_users u on u.user_id = s.submitted_by
      where u.email = $1 and s.status = 'proposed' order by s.created_at desc limit 1`,
    [email],
  );
  await approveAsSecondAdmin(submission!.id);

  await page.goto('/items/milestone/MS-840');
  await expect(page.getByTestId('baseline')).toContainText('15 Sept 2026');
  await expect(page.getByTestId('baseline')).toContainText('moved by 153 days');
  const changes = page.getByTestId('plan-changes');
  await expect(changes).toContainText('15 Feb 2027');
  await expect(changes).toContainText('Why: The central bank asked for a second review of the draft.');
  await expect(changes).toContainText('Affects: Validation moves to Q1 2027.');
  await expect(changes).toContainText('approved by E2E approver-');

  // 153 days past the original plan is beyond the reform lead's tolerance (decision 108).
  await expect(page.getByTestId('tolerance')).toHaveAttribute('data-tolerance', 'director');
  await expect(page.getByTestId('tolerance')).toContainText('Programme Director to decide');
  await page.goto('/pathway?reform=RA2');
  await expect(page.locator('tr[data-item="MS-840"] [data-tolerance="director"]')).toContainText(/^\+\d+ days$/);
});

test('the exception queue: leads and admins see items with no named owner, beyond tolerance and overdue; contributors do not', async ({ page, browser }) => {
  // Three items of this test's own: one with no named owner (the longest overdue, so it leads its
  // list), one with an owner months past its original plan (beyond tolerance), and one with an
  // owner a few days late (overdue, within tolerance).
  const owner = await createAccount('excowner', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  await addMilestone('MS-841', 'RA1', null, { status: 'not_started', planned_date: '2026-08-05', owner_text: 'ANAT / MINAGRI' });
  await addMilestone('MS-842', 'RA1', owner, { status: 'delayed', planned_date: '2026-09-15' });
  await addMilestone('MS-843', 'RA1', owner, { status: 'delayed', planned_date: inDays(-5) });
  await signInAdmin(page, await createAccount('excadmin', { role: 'programme_admin' }));
  await page.goto('/my-items');
  await page.getByRole('link', { name: /Exceptions/ }).click();
  await expect(page).toHaveURL(/tab=exceptions/);
  const queue = page.getByTestId('exceptions');
  const unassigned = queue.locator('[data-exception="no-owner"] tr[data-item="MS-841"]');
  await expect(unassigned).toBeVisible();
  await expect(unassigned).toContainText('Recorded as: ANAT / MINAGRI');
  await expect(unassigned.locator('[data-owner] a')).toHaveText('Assign owner');
  // An item with a named owner is not in the "no owner" list.
  await expect(queue.locator('[data-exception="no-owner"] tr[data-item="MS-842"]')).toHaveCount(0);
  // Beyond tolerance: each row carries its band; the rule is stated above the table.
  const beyond = queue.locator('[data-exception="beyond"]');
  await expect(beyond).toContainText('Up to 30 days past the original plan, the owner manages it');
  await expect(beyond.locator('tr[data-item="MS-842"] [data-tolerance]')).toBeVisible();
  await expect(beyond.locator('tr[data-item="MS-843"]')).toHaveCount(0);
  // Overdue but within tolerance: listed apart, with no band.
  const overdue = queue.locator('[data-exception="overdue"]');
  await expect(overdue.locator('tr[data-item="MS-843"]')).toBeVisible();
  await expect(overdue.locator('tr[data-item="MS-842"]')).toHaveCount(0);
  await expect(overdue.locator('[data-tolerance]')).toHaveCount(0);

  const context = await browser.newContext();
  const other = await context.newPage();
  await signIn(other, await createAccount('excworker', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] }));
  await other.goto('/my-items');
  await expect(other.getByRole('link', { name: /Exceptions/ })).toHaveCount(0);
  await context.close();
});
