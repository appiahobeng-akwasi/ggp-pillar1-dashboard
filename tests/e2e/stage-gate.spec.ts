// Stage gates (decision 109): the five checks in the stage panel, and a go, hold or stop decision
// sent through the gate and someone else's approval, after which the check is met.
import { expect, test } from '@playwright/test';
import { approveAsSecondAdmin, chooseApprover, createAccount, query, signIn, signInAdmin } from './helpers';

// The decisions made here would change the counts other views' tests expect.
test.afterAll(async () => {
  await query(
    "delete from decisions where decision_id in (select l.decision_id from decision_links l where l.object_type = 'reform_stage' and l.object_id = 'PT-003') and summary like 'Stage gate, %'",
  );
});

test('an admin records a gate decision for a stage; once approved, the checklist shows it', async ({ page }) => {
  const email = await createAccount('gateadmin', { role: 'programme_admin' });
  await signInAdmin(page, email);
  await page.goto('/pathway?reform=RA1&stage=PT-003');

  const gate = page.getByTestId('stage-gate');
  await expect(gate.locator('li[data-check]')).toHaveCount(5);
  await expect(gate.getByTestId('gate-met')).toContainText(/\d of 5 met/);
  await expect(gate.locator('li[data-check="evidence"]')).toContainText('Evidence for this stage is validated');

  // No choice: refused, with the reason.
  await gate.locator('.gate-form summary').click();
  await chooseApprover(gate);
  await gate.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByTestId('stage-gate')).toContainText('Choose go, hold or stop.');

  await page.getByTestId('stage-gate').getByLabel(/^Go/).check();
  await page.getByTestId('stage-gate').getByLabel('Who decided').fill('Steering Committee');
  await page.getByTestId('stage-gate').getByLabel('Why').fill('The technical design was validated by the ministry.');
  await chooseApprover(page.getByTestId('stage-gate'));
  await page.getByTestId('stage-gate').getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByTestId('gate-sent')).toBeVisible();

  const [submission] = await query<{ id: string }>(
    `select s.submission_id::text as id from submissions s join app_users u on u.user_id = s.submitted_by
      where u.email = $1 and s.status = 'proposed' order by s.created_at desc limit 1`,
    [email],
  );
  await approveAsSecondAdmin(submission!.id);

  await page.goto('/pathway?reform=RA1&stage=PT-003');
  const decision = page.getByTestId('stage-gate').locator('li[data-check="decision"]');
  await expect(decision).toHaveAttribute('data-met', 'true');
  await expect(decision).toContainText('Go,');
  await expect(page.getByTestId('stage-gate').locator('.gate-form summary')).toHaveText('Record a new gate decision');

  // The decision is an ordinary decision: it is in the decision log, linked to RA1.
  const [logged] = await query<{ decision_type: string; status: string; reforms: string[] }>(
    `select d.decision_type, d.status, array_agg(l.object_id order by l.object_id) filter (where l.object_type = 'reform') as reforms
       from decisions d join decision_links l using (decision_id)
      where d.decision_id = (select l2.decision_id from decision_links l2 join decisions d2 using (decision_id)
                              where l2.object_type = 'reform_stage' and l2.object_id = 'PT-003' order by d2.created_at desc limit 1)
      group by d.decision_type, d.status`,
  );
  expect(logged).toEqual({ decision_type: 'continue', status: 'implemented', reforms: ['RA1'] });
});

test('contributors see the checklist but cannot record a gate decision', async ({ page }) => {
  await signIn(page, await createAccount('gateworker', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] }));
  await page.goto('/pathway?reform=RA1&stage=PT-003');
  await expect(page.getByTestId('stage-gate').locator('li[data-check]')).toHaveCount(5);
  await expect(page.getByTestId('gate-form')).toHaveCount(0);
});

test('government counterparts do not see the stage gate (it counts risks and decisions they cannot see)', async ({ page }) => {
  await signIn(page, await createAccount('gatecp', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] }));
  await page.goto('/pathway?reform=RA1&stage=PT-003');
  await expect(page.getByTestId('stage-facts')).toBeVisible();
  await expect(page.getByTestId('stage-gate')).toHaveCount(0);
});
