// The Executive view (decision 130): tiles, each reform's share of milestones completed, delivery
// by reform with programme-wide milestones in their own row, what needs attention, and filters.
import { expect, test } from '@playwright/test';
import { addDecision, addMilestone, addRisk, createAccount, query, removeTestRecords, signIn } from './helpers';

// Records of this file's own: milestones MS-890 and MS-891, risks RK-890 and RK-891, decisions
// DC-890 and DC-891.
test.afterEach(removeTestRecords);

const OPEN = "m.archived_at is null and m.status not in ('complete', 'cancelled')";

test('the tiles and the delivery table give the same figures as the records', async ({ page }) => {
  // Two programme-wide milestones, one completed and one overdue, so their row has figures of
  // its own; a high risk and a decision waiting, so those tiles count something.
  await addMilestone('MS-890', null, null, { status: 'complete', planned_date: '2026-09-15', actual_date: '2026-09-15' });
  await addMilestone('MS-891', null, null, { status: 'delayed', planned_date: '2026-09-15' });
  await addRisk('RK-890', ['RA1']);
  await addDecision('DC-890', ['RA1', 'RA2']);
  await signIn(page, await createAccount('execfig', { role: 'viewer_internal' }));
  await page.goto('/executive');
  const [n] = await query<{ total: number; completed: number; overdue: number; due: number; programme_completed: number; ra1_total: number; ra1_completed: number; risks: number; decisions: number }>(
    `select (select count(*)::int from milestones m where m.archived_at is null and m.status <> 'cancelled') as total,
            (select count(*)::int from milestones m where m.archived_at is null and m.status = 'complete') as completed,
            (select count(*)::int from milestones m where ${OPEN} and m.planned_date < current_date) as overdue,
            (select count(*)::int from milestones m where ${OPEN} and m.planned_date between current_date and current_date + 30) as due,
            (select count(*)::int from milestones m where m.archived_at is null and m.status = 'complete' and m.reform_id is null) as programme_completed,
            (select count(*)::int from milestones m where m.archived_at is null and m.status <> 'cancelled' and m.reform_id = 'RA1') as ra1_total,
            (select count(*)::int from milestones m where m.archived_at is null and m.status = 'complete' and m.reform_id = 'RA1') as ra1_completed,
            (select count(*)::int from risks where status <> 'closed' and inherent_score >= 15) as risks,
            (select count(*)::int from decisions where status = 'open') as decisions`,
  );
  const tile = (name: string) => page.locator(`[data-tile="${name}"] dd`);
  await expect(tile('reforms')).toHaveText('3');
  await expect(tile('overdue')).toHaveText(String(n!.overdue));
  await expect(tile('due')).toHaveText(String(n!.due));
  await expect(tile('risks')).toHaveText(String(n!.risks));
  // Decisions are counted once each, however many reforms they are linked to (CLAUDE.md).
  await expect(tile('decisions')).toHaveText(String(n!.decisions));
  await expect(page.locator('[data-tile="overall"]')).toContainText(`${n!.completed} of ${n!.total} milestones completed`);
  await expect(page.locator('[data-tile="overall"]').getByRole('img')).toHaveAttribute('aria-label', `${Math.round((100 * n!.completed) / n!.total)}% of milestones completed`);

  // Programme-wide milestones have their own row; they are never counted under a reform.
  const table = page.getByTestId('delivery-by-reform');
  await expect(table.locator('tr[data-row="programme"] th')).toHaveText('Programme-wide');
  expect(n!.programme_completed).toBeGreaterThan(0);
  expect(n!.risks).toBeGreaterThan(0);
  expect(n!.decisions).toBeGreaterThan(0);
  await expect(table.locator('tr[data-row="programme"] td').nth(2)).toHaveText(String(n!.programme_completed));
  await expect(table.locator('tr[data-row="RA1"] td').nth(2)).toHaveText(String(n!.ra1_completed));
  await expect(page.locator('[data-reform="RA1"] .xp-count strong')).toHaveText(`${n!.ra1_completed} / ${n!.ra1_total}`);
  await expect(table.locator('tr[data-row="total"] td').nth(1)).toHaveText(String(n!.overdue));
  await expect(table.locator('tr[data-row="total"] td').nth(2)).toHaveText(String(n!.completed));
});

test('what needs attention: open high risks and pending decisions, each a link to its record', async ({ page }) => {
  // A high risk (5 by 5, so no risk scores higher), one well under the line (10) and a decision waiting.
  const high = await addRisk('RK-890', ['RA1'], { likelihood: 5, impact: 5 });
  const medium = await addRisk('RK-891', ['RA1'], { likelihood: 2, impact: 5 });
  const waiting = await addDecision('DC-890', ['RA1']);
  await signIn(page, await createAccount('execatt', { role: 'viewer_internal' }));
  await page.goto('/executive');
  const [risk] = await query<{ risk_id: string; description: string }>("select risk_id, description from risks where status <> 'closed' and inherent_score >= 15 order by inherent_score desc, risk_id limit 1");
  const risks = page.getByTestId('attention-risks');
  await expect(risks.locator('tbody tr').first()).toContainText(risk!.description);
  await expect(risks).toContainText(high.description);
  // A risk scoring under 15 is not a high risk.
  await expect(risks).not.toContainText(medium.description);
  // No more than five of each; the rest are one link away.
  expect(await risks.locator('tbody tr').count()).toBeLessThanOrEqual(5);
  const decisions = page.getByTestId('attention-decisions');
  expect(await decisions.locator('tbody tr').count()).toBeLessThanOrEqual(5);
  await expect(decisions).toContainText(waiting.summary);
  await expect(decisions.getByRole('link', { name: waiting.id })).toHaveAttribute('href', `/governance?decision=${waiting.id}`);
  await risks.getByRole('link', { name: risk!.risk_id }).click();
  await expect(page).toHaveURL(new RegExp(`/risks\\?risk=${risk!.risk_id}$`));
});

test('filters narrow the figures; a choice that was not offered is ignored', async ({ page }) => {
  // A decision waiting in each of two reforms, so the reform filter has something to leave out.
  const inRa2 = await addDecision('DC-890', ['RA2']);
  const inRa1 = await addDecision('DC-891', ['RA1']);
  await signIn(page, await createAccount('execfil', { role: 'viewer_internal' }));
  await page.goto('/executive');
  await expect(page.getByTestId('attention-decisions')).toContainText(inRa1.summary);
  const filters = page.getByTestId('exec-filters');
  await filters.locator('select[name="reform"]').selectOption('RA2');
  await filters.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/reform=RA2/);
  await expect(page.locator('[data-reform]')).toHaveCount(1);
  await expect(page.locator('[data-reform="RA2"]')).toBeVisible();
  await expect(page.locator('[data-tile="reforms"] dd')).toHaveText('1');
  const table = page.getByTestId('delivery-by-reform');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  // A programme-wide milestone belongs to no reform, so a reform filter leaves that row out.
  await expect(table.locator('tr[data-row="programme"]')).toHaveCount(0);
  await expect(page.getByTestId('exec-filter-note')).toContainText('not filtered');
  // Every risk and decision listed is linked to the chosen reform.
  await expect(page.getByTestId('attention-decisions')).toContainText(inRa2.summary);
  await expect(page.getByTestId('attention-decisions')).not.toContainText(inRa1.summary);
  for (const cell of await page.getByTestId('attention-decisions').locator('tbody td:nth-child(3)').allTextContents()) expect(cell).toContain('RA2');
  // The programme-wide list below is not filtered.
  await expect(page.getByRole('heading', { name: 'Programme-wide milestones' })).toBeVisible();

  await filters.getByRole('link', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(/\/executive$/);
  await expect(page.locator('[data-reform]')).toHaveCount(3);

  // A stage: only the reforms in it now.
  const [inStage] = await query<{ n: number }>("select count(distinct reform_id)::int as n from reform_stages where stage = 'consultation' and status in ('in_progress', 'blocked')");
  await page.goto('/executive?stage=consultation');
  await expect(page.locator('[data-reform]')).toHaveCount(inStage!.n);

  await page.goto("/executive?reform=RA9&stage=%3Cscript%3E&owner=nobody&period=2026-Q9&status=x");
  await expect(page.locator('[data-reform]')).toHaveCount(3);
  await expect(page.getByTestId('exec-filter-note')).toHaveCount(0);
});

test('the Executive view in French, and on a phone without sideways scrolling', async ({ page }) => {
  await signIn(page, await createAccount('execfr', { role: 'viewer_internal' }));
  await page.goto('/executive');
  await page.getByRole('banner').getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.getByTestId('exec-tiles')).toContainText('Réformes suivies');
  await expect(page.getByRole('heading', { name: /Avancement des réformes/ })).toBeVisible();
  await expect(page.getByTestId('delivery-by-reform')).toContainText('Ensemble du programme');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/executive');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
