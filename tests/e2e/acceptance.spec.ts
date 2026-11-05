// Acceptance criteria (decision 110): a decision-gate milestone says what "done" means. Without
// it rule Q25 says so (it costs score, it does not block); once approved it is stored on the item.
import { expect, test } from '@playwright/test';
import { approveAsSecondAdmin, createAccount, prepareMilestone, query, signInAdmin } from './helpers';

let planned: string | null = null;
test.beforeEach(async () => {
  [{ planned }] = (await query<{ planned: string | null }>("select planned_date::text as planned from milestones where milestone_id = 'MS-008'")) as [{ planned: string | null }];
});
test.afterEach(async () => {
  await query("update milestones set is_decision_gate = false, acceptance_criteria = null, planned_date = $1 where milestone_id = 'MS-008'", [planned]);
  await query("delete from schedule_changes where object_type = 'milestone' and object_id = 'MS-008' and submission_id is null");
});

test('a decision-gate milestone is asked for its acceptance criteria, and they go through approval', async ({ page }) => {
  const email = await createAccount('accadmin', { role: 'programme_admin' });
  // Owned by this admin and not yet due, so only the acceptance criteria are missing.
  await prepareMilestone('MS-008', email, { status: 'not_started', planned_date: '2027-03-31', is_decision_gate: true, acceptance_criteria: null });
  await signInAdmin(page, email);
  await page.goto('/items/milestone/MS-008');

  // Sent without criteria: the card names the gap on the field.
  await page.getByLabel('Next action').fill('Send the reviewed draft to the minister');
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.locator('[data-hint-for="acceptance_criteria"]')).toContainText('Say what must be true for this to count as done');

  await page.getByLabel('Acceptance criteria (what must be true for this to count as done)').fill('Decree signed by the minister and published in the Journal officiel.');
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByTestId('sent')).toBeVisible();

  const [submission] = await query<{ id: string }>(
    `select s.submission_id::text as id from submissions s join app_users u on u.user_id = s.submitted_by
      where u.email = $1 and s.status = 'proposed' order by s.created_at desc limit 1`,
    [email],
  );
  await approveAsSecondAdmin(submission!.id);
  const [stored] = await query<{ acceptance_criteria: string }>("select acceptance_criteria from milestones where milestone_id = 'MS-008'");
  expect(stored!.acceptance_criteria).toBe('Decree signed by the minister and published in the Journal officiel.');
});
