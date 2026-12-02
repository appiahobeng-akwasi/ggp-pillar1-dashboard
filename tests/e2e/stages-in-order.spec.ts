// Stages in order (decision 191): a stage that cannot start yet says why in its panel, and
// "Mark stage as complete" on a stage whose checklist is not met hits a snag that lists, in words,
// what is still missing. The refusal comes from the gate (rules B18 and B19), so nothing is sent.
import { expect, test } from '@playwright/test';
import { chooseApprover, createAccount, query, signInAdmin } from './helpers';

type Stage = { id: string; status: string };

test('a locked stage says why, and marking a stage complete before its checklist is met hits a snag', async ({ page }) => {
  const stages = await query<Stage>(
    `select s.stage_record_id as id, s.status from reform_stages s join pathway_stages ps on ps.code = s.stage
      where s.reform_id = 'RA1' order by ps.sort_order`,
  );
  const reached = stages.reduce((at, s, i) => (s.status !== 'not_started' ? i : at), -1);
  const current = stages.findIndex((s) => s.status !== 'complete');
  test.skip(current < 0, 'every RA1 stage is complete');
  const email = await createAccount('pathadmin', { role: 'programme_admin' });
  await signInAdmin(page, email);

  // A stage after the furthest one reached, with a stage before it open, is locked.
  const lockedAt = stages.findIndex((s, i) => i > reached && s.status === 'not_started' && stages.slice(0, i).some((b) => b.status !== 'complete'));
  if (lockedAt >= 0) {
    await page.goto(`/pathway?reform=RA1&stage=${stages[lockedAt]!.id}`);
    await expect(page.locator(`[data-reform="RA1"] .stepper [data-stage]`).nth(lockedAt)).toHaveClass(/step-locked/);
    await expect(page.getByTestId('stage-locked')).toContainText(`Locked. Stage ${lockedAt + 1} can start once the stages before it are complete.`);
  }

  // The first stage not complete: its checklist is open in the seed (its evidence is not
  // validated), so marking it complete is refused, and the snag says what is missing.
  await page.goto(`/pathway?reform=RA1&stage=${stages[current]!.id}`);
  const moveOn = page.getByTestId('move-on');
  await expect(moveOn.getByTestId('path-needs').locator('li')).not.toHaveCount(0);
  const runsBefore = await query<{ n: number }>("select count(*)::int as n from dq_runs where outcome = 'reject'");
  await chooseApprover(moveOn);
  await moveOn.getByTestId('mark-complete').click();
  const snag = page.getByTestId('path-snag');
  await expect(snag).toBeVisible();
  await expect(snag).toContainText(`Stage ${current + 1} cannot be marked complete yet`);
  await expect(snag.locator('li[data-need]')).not.toHaveCount(0);
  // The refusal was the gate's, and every gate attempt is logged (CLAUDE.md rule 5).
  const runsAfter = await query<{ n: number }>("select count(*)::int as n from dq_runs where outcome = 'reject'");
  expect(runsAfter[0]!.n).toBeGreaterThan(runsBefore[0]!.n);
  const [sent] = await query<{ n: number }>(
    `select count(*)::int as n from submissions s join app_users u on u.user_id = s.submitted_by where u.email = $1 and s.status = 'proposed'`,
    [email],
  );
  expect(sent!.n).toBe(0);
});
